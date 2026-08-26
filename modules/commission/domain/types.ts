// Interfaces & Types
export interface SettlementResult {
  orderId: string;
  shopId: string;
  totalAmount: number;
  commissionAmount: number;
  sellerShare: number;
}

export interface ProcessPaymentInput {
  orderId: string;
  shopId: string;
  totalAmount: number;
}
