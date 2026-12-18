export enum OrderStatus {
  DRAFT = 'DRAFT',
  HELD = 'HELD',
  PENDING = 'PENDING',
  PREPARING = 'PREPARING',
  READY = 'READY',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentStatus {
  UNPAID = 'UNPAID',
  PARTIALLY_PAID = 'PARTIALLY_PAID',
  PAID = 'PAID',
  REFUNDED = 'REFUNDED',
}

export enum ReservationStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  SEATED = 'SEATED',
  NO_SHOW = 'NO_SHOW',
  CANCELLED = 'CANCELLED',
}

export enum ShiftStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
}

/** Input/display unit retained for audit; shift float columns are canonical Rial. */
export type ShiftAmountUnit = 'RIAL' | 'TOMAN';

export interface OrderItem {
  id?: string;
  productId: string;
  menuItemId?: string;
  productVariantId?: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  notes?: string;
}

export interface Order {
  id: string;
  shiftId: string;
  tableId?: string;
  items: OrderItem[];
  subtotal: number;
  tax: number;
  total: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface Reservation {
  id: string;
  tableId: string;
  customerId: string;
  startTime: Date;
  endTime: Date;
  status: ReservationStatus;
  depositAmount: number;
  gracePeriodEndsAt: Date;
}

export interface Shift {
  id: string;
  cashierId: string;
  status: ShiftStatus;
  amountUnit: ShiftAmountUnit | null;
  /** Canonical Rial. */
  openingFloat: number;
  /** Canonical Rial. */
  closingFloat?: number;
  openedAt: Date;
  closedAt?: Date;
}

export interface OrderEvent {
  eventName: 'ORDER_FINALIZED' | 'ORDER_CANCELLED' | 'RESERVATION_NO_SHOW';
  payload: unknown;
  timestamp: Date;
}
