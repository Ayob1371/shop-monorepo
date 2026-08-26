import { PrismaClient, Prisma } from '@prisma/client';
import { CreatePurchaseInvoiceInput, PurchaseInvoiceDTO } from '../domain/types';
import { SupplierNotFoundError, WarehouseNotFoundError, DuplicateInvoiceError } from '../domain/errors';
import { PurchasingMapper } from '../infrastructure/mappers';

export class PurchasingService {
  constructor(private readonly prisma: PrismaClient) {}

  async createPurchaseInvoice(input: CreatePurchaseInvoiceInput): Promise<PurchaseInvoiceDTO> {
    const { invoiceNumber, supplierId, warehouseId, date, description, items } = input;

    // محاسبه مبلغ کل فاکتور با دقت بالا
    let totalAmount = new Prisma.Decimal(0);
    for (const item of items) {
      totalAmount = totalAmount.plus(new Prisma.Decimal(item.quantity).times(item.unitPrice));
    }

    const invoice = await this.prisma.$transaction(async (tx) => {
      // ۱. اعتبارسنجی تامین‌کننده
      const supplier = await tx.supplier.findUnique({ where: { id: supplierId } });
      if (!supplier) throw new SupplierNotFoundError(supplierId);

      // ۲. اعتبارسنجی انبار
      const warehouse = await tx.warehouse.findUnique({ where: { id: warehouseId } });
      if (!warehouse) throw new WarehouseNotFoundError(warehouseId);

      // ۳. بررسی تکراری نبودن شماره فاکتور
      const existingInvoice = await tx.purchaseInvoice.findUnique({ where: { invoiceNumber } });
      if (existingInvoice) throw new DuplicateInvoiceError(invoiceNumber);

      // ۴. ثبت فاکتور خرید و ردیف‌های آن
      const createdInvoice = await tx.purchaseInvoice.create({
        data: {
          invoiceNumber,
          supplierId,
          warehouseId,
          date,
          description,
          totalAmount,
          status: 'POSTED',
          items: {
            create: items.map(item => ({
              ingredientId: item.ingredientId,
              shopId: warehouse.shopId,
              warehouseId,
              quantity: new Prisma.Decimal(item.quantity),
              unitPrice: new Prisma.Decimal(item.unitPrice),
              totalPrice: new Prisma.Decimal(item.quantity).times(item.unitPrice),
            }))
          }
        },
        include: { items: true }
      });

      // ۵. ورود خودکار به انبار و محاسبه WAV (میانگین وزنی)
      for (const item of items) {
        const incomingQty = new Prisma.Decimal(item.quantity);
        const warehouse = await tx.warehouse.findUnique({ where: { id: warehouseId } });
        if (!warehouse) throw new Error("Warehouse not found");
        const incomingPrice = new Prisma.Decimal(item.unitPrice);

        // جستجوی موجودی فعلی کالا در این انبار
        const stock = await tx.stock.findFirst({
          where: { 
            ingredientId: item.ingredientId,
              shopId: warehouse.shopId, 
            warehouseId: warehouseId 
          }
        });

        if (stock) {
          // بروزرسانی موجودی با فرمول WAV
          const currentQty = stock.quantity;
          const currentAvgCost = stock.avgCost;
          const currentTotalValue = currentQty.times(currentAvgCost);
          const incomingTotalValue = incomingQty.times(incomingPrice);
          const newTotalQty = currentQty.plus(incomingQty);
          const newAvgCost = currentTotalValue.plus(incomingTotalValue).div(newTotalQty);

          await tx.stock.update({
            where: { id: stock.id },
            data: {
              quantity: newTotalQty,
              avgCost: newAvgCost,
            }
          });
        } else {
          // ایجاد رکورد جدید برای انبار
          await tx.stock.create({
            data: {
              ingredientId: item.ingredientId,
              shopId: warehouse.shopId,
              warehouseId: warehouseId,
              quantity: incomingQty,
              avgCost: incomingPrice,
            }
          });
        }

        // ثبت لاگ حرکت انبار
        await tx.stockMovementLog.create({
          data: {
            ingredientId: item.ingredientId,
              shopId: warehouse.shopId,
            warehouseId: warehouseId,
            quantity: incomingQty,
            type: 'PURCHASE_RECEIPT',
            referenceId: createdInvoice.id,
          }
        });
      }

      return createdInvoice;
    });

    return PurchasingMapper.toPurchaseInvoiceDTO(invoice);
  }
}
