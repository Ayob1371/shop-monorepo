// Interfaces & Types
export interface SettlementResult {
  orderId: string;
  shopId: string;
  totalAmount: number;
  commissionAmount: number;
  sellerShare: number;
  voucherNo: string;
}

export interface ProcessPaymentInput {
  orderId: string;
  shopId: string;
}
