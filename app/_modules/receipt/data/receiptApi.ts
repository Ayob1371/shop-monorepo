/**
 * لایه داده فاکتور چاپ — سفارش را از دو منبع می‌خواند:
 * ۱) بک‌اند واقعی (aram.receipt.byOrder) اگر سفارش زنده ثبت شده باشد
 * ۲) تاریخچه محلی مهمان (orders module) برای سفارش‌های دمو
 */
import { trpcClient } from '@api';
import { getOrderById } from '@orders';
import { convertAmountUnitForDisplay, type AmountUnit } from '../../../../modules/core-finance/domain/amount-unit';

export interface ReceiptLine {
  name: string;
  quantity: number;
  unitPrice: number;
  notes?: string | null;
}

export interface ReceiptData {
  id: string;
  createdAtISO: string;
  lines: ReceiptLine[];
  subtotal: number;
  tax: number;
  total: number;
  /** Unit in which the order snapshot was persisted; null means legacy ambiguity. */
  amountUnit: AmountUnit | null;
  /** Current shop-wide display preference, falling back to the explicit source unit. */
  displayAmountUnit: AmountUnit | null;
  tableLabel: string | null;
  address: string | null;
  paymentMethod: string;
  customerName: string | null;
  customerPhone: string | null;
  source: 'LIVE' | 'LOCAL';
}

const PAYMENT_FA: Record<string, string> = {
  online: 'پرداخت آنلاین',
  pos: 'کارتی/نقدی در صندوق',
  wallet: 'کیف پول',
  CASH: 'نقدی',
  CARD: 'کارت',
};

export function paymentFa(method: string): string {
  return PAYMENT_FA[method] ?? method;
}

export async function fetchReceipt(orderId: string): Promise<ReceiptData | null> {
  // ۱) بک‌اند زنده
  try {
    const r = await trpcClient.aram.receipt.byOrder.query({ orderId });
    if (r) {
      return {
        id: r.id,
        createdAtISO: r.createdAt.toISOString(),
        lines: r.items.map((i) => ({ name: i.name, quantity: i.quantity, unitPrice: i.unitPrice, notes: i.notes })),
        subtotal: r.subtotal,
        tax: r.tax,
        total: r.total,
        amountUnit: r.amountUnit,
        displayAmountUnit: r.displayAmountUnit,
        tableLabel: r.tableId,
        address: r.deliveryAddress,
        paymentMethod: r.paymentStatus === 'PAID' ? 'پرداخت‌شده (روش پرداخت ثبت نشده)' : r.paymentStatus === 'PARTIALLY_PAID' ? 'پرداخت جزئی' : r.paymentStatus === 'REFUNDED' ? 'مسترد شده' : 'پرداخت نشده',
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        source: 'LIVE',
      };
    }
  } catch {
    /* سرور زنده نیست — ادامه با محلی */
  }

  // ۲) تاریخچه محلی مهمان
  const local = getOrderById(orderId);
  if (local) {
    const subtotal = local.lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
    const tax = Math.round(subtotal * 0.09);
    return {
      id: local.id,
      createdAtISO: local.createdAtISO,
      lines: local.lines.map((line) => ({
        name: line.nameFa,
        quantity: line.quantity,
        unitPrice: line.price,
      })),
      subtotal,
      tax,
      total: subtotal + tax,
      amountUnit: null,
      displayAmountUnit: null,
      tableLabel: local.channel === 'dine-in' ? local.address.label : null,
      address: local.channel === 'delivery' ? local.address.label : null,
      paymentMethod: local.paymentMethod,
      customerName: null,
      customerPhone: null,
      source: 'LOCAL',
    };
  }

  return null;
}

// ── چاپ مستقیم ESC/POS (WebUSB) ─────────────────────────────

/**
 * تایپ‌های WebUSB — در DOM lib پیش‌فرض تایپ‌اسکریپت نیستند (W3C draft).
 * شکل واقعی API کروم؛ فقط بخش‌هایی که استفاده می‌کنیم.
 */
interface UsbEndpoint {
  endpointNumber: number;
  direction: 'in' | 'out';
}
interface UsbAlternate {
  interfaceClass: number;
  endpoints: UsbEndpoint[];
}
interface UsbInterface {
  interfaceNumber: number;
  alternates: UsbAlternate[];
}
interface UsbConfiguration {
  interfaces: UsbInterface[];
}
interface UsbDevice {
  productName: string | null;
  configuration: UsbConfiguration | null;
  open(): Promise<void>;
  selectConfiguration(n: number): Promise<void>;
  claimInterface(n: number): Promise<void>;
  transferOut(endpoint: number, data: BufferSource): Promise<unknown>;
}
type NavigatorWithUsb = Navigator & { usb?: { requestDevice(o: { filters: { classCode: number }[] }): Promise<UsbDevice> } };

const USB_CLASS_PRINTER = 7;

export interface PrinterConnection {
  deviceName: string;
  print: (bytes: Uint8Array) => Promise<void>;
}

/** اتصال به پرینتر حرارتی USB — کروم/اندروید و کروم دسکتاپ */
export async function connectThermalPrinter(): Promise<PrinterConnection> {
  const usb = (navigator as NavigatorWithUsb).usb;
  if (!usb) throw new Error('مرورگر از WebUSB پشتیبانی نمی‌کند — از Chrome استفاده کنید');
  const device = await usb.requestDevice({
    filters: [{ classCode: USB_CLASS_PRINTER }],
  });
  await device.open();
  const config = device.configuration ?? (await device.selectConfiguration(1), device.configuration);
  if (!config) throw new Error('پیکربندی پرینتر خوانده نشد');
  const iface = config.interfaces.find((i) =>
    i.alternates.some((a) => a.interfaceClass === USB_CLASS_PRINTER)
  );
  if (!iface) throw new Error('این دستگاه پرینتر شناخته نشد');
  const alternate = iface.alternates.find((a) => a.interfaceClass === USB_CLASS_PRINTER)!;
  await device.claimInterface(iface.interfaceNumber);
  const endpointOut = alternate.endpoints.find((e) => e.direction === 'out')?.endpointNumber ?? 1;

  return {
    deviceName: device.productName ?? 'پرینتر حرارتی',
    print: async (bytes: Uint8Array) => {
      // تکه‌تکه می‌فرستیم — بافر بعضی پرینترها کوچک است
      const chunk = 512;
      for (let offset = 0; offset < bytes.length; offset += chunk) {
        await device.transferOut(endpointOut, bytes.slice(offset, offset + chunk));
      }
    },
  };
}

/** ساخت بایت‌های ESC/POS از داده فاکتور (متن لاتین + ارقام — فارسی از چاپ مرورگر) */
export function buildEscPosReceipt(receipt: ReceiptData): Uint8Array {
  const bytes: number[] = [];
  const push = (...b: number[]) => bytes.push(...b);
  const text = (s: string) => {
    // فقط ASCII امن؛ فارسی از مسیر چاپ مرورگر می‌رود
    const clean = s.replace(/[^\x20-\x7E]/g, '');
    for (const ch of clean) bytes.push(ch.charCodeAt(0));
  };
  const line = () => {
    text('-'.repeat(42));
    push(10);
  };
  const row = (left: string, right: string) => {
    const pad = Math.max(1, 42 - left.length - right.length);
    text(left + ' '.repeat(pad) + right);
    push(10);
  };

  push(0x1b, 0x40); // ESC @ — init
  push(0x1b, 0x61, 0x01); // center
  text('ARAM RESTAURANT'); push(10);
  text('Traditional Restaurant'); push(10);
  push(0x1b, 0x61, 0x00); // left
  line();

  row('ORDER', receipt.id);
  row('DATE', new Date(receipt.createdAtISO).toISOString().slice(0, 16).replace('T', ' '));
  row('TYPE', receipt.tableLabel ? `TABLE ${receipt.tableLabel}` : 'DELIVERY');
  row('UNIT', receipt.amountUnit === 'RIAL' ? 'RIAL' : receipt.amountUnit === 'TOMAN' ? 'TOMAN' : 'UNKNOWN');
  line();

  for (const item of receipt.lines) {
    row(`${item.quantity}x ${item.name.replace(/[^\x20-\x7E]/g, '').slice(0, 24)}`, item.unitPrice.toLocaleString('en-US'));
    if (item.notes) row('  note', item.notes.replace(/[^\x20-\x7E]/g, '').slice(0, 30));
  }

  line();
  row('SUBTOTAL', receipt.subtotal.toLocaleString('en-US'));
  row('TAX 9%', receipt.tax.toLocaleString('en-US'));
  push(0x1b, 0x21, 0x30); // double height+width
  row('TOTAL', `${receipt.total.toLocaleString('en-US')} ${receipt.amountUnit === 'RIAL' ? 'IRR' : receipt.amountUnit === 'TOMAN' ? 'TOMAN' : 'UNKNOWN'}`);
  push(0x1b, 0x21, 0x00);
  line();
  text('Track: /orders'); push(10);
  text('Merci — see you in the courtyard!'); push(10, 10, 10);
  push(0x1d, 0x56, 0x42, 0x00); // GS V B — partial cut

  return new Uint8Array(bytes);
}

/** Build a presentation-only copy for a requested invoice unit. */
export function toReceiptDisplayUnit(
  receipt: ReceiptData,
  targetUnit: AmountUnit,
): ReceiptData | null {
  if (receipt.amountUnit === null) return null;
  const convert = (amount: number) =>
    convertAmountUnitForDisplay(amount, receipt.amountUnit, targetUnit);
  const subtotal = convert(receipt.subtotal);
  const tax = convert(receipt.tax);
  const total = convert(receipt.total);
  const lines = receipt.lines.map((line) => ({ ...line, unitPrice: convert(line.unitPrice) }));
  if (subtotal === null || tax === null || total === null || lines.some((line) => line.unitPrice === null)) {
    return null;
  }
  return {
    ...receipt,
    subtotal,
    tax,
    total,
    amountUnit: targetUnit,
    displayAmountUnit: targetUnit,
    lines: lines.map((line) => ({ ...line, unitPrice: line.unitPrice as number })),
  };
}
