import { CustomerTier, LoyaltyTxType, ReviewStatus, Prisma } from '@prisma/client';

export interface CustomerDTO {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  loyaltyPoints: number;
  walletBalance: Prisma.Decimal;
  tier: CustomerTier;
  referralCode: string;
}

export interface LoyaltyTransactionDTO {
  id: string;
  customerId: string;
  points: number;
  type: LoyaltyTxType;
  orderId: string | null;
  description: string | null;
}

export interface ReviewDTO {
  id: string;
  customerId: string;
  productId: string;
  rating: number;
  comment: string | null;
  status: ReviewStatus;
}

export interface CreateCustomerInput {
  name: string;
  phone: string;
  email?: string;
}

export interface CreateReviewInput {
  customerId: string;
  productId: string;
  rating: number;
  comment?: string;
}
