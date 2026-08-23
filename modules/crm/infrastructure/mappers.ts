import { Customer, LoyaltyTransaction, Review } from '@prisma/client';
import { CustomerDTO, LoyaltyTransactionDTO, ReviewDTO } from '../domain/types';

export class CrmMapper {
  static toCustomerDTO(customer: Customer): CustomerDTO {
    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      loyaltyPoints: customer.loyaltyPoints,
      walletBalance: customer.walletBalance,
      tier: customer.tier,
      referralCode: customer.referralCode,
    };
  }

  static toLoyaltyTransactionDTO(tx: LoyaltyTransaction): LoyaltyTransactionDTO {
    return {
      id: tx.id,
      customerId: tx.customerId,
      points: tx.points,
      type: tx.type,
      orderId: tx.orderId,
      description: tx.description,
    };
  }

  static toReviewDTO(review: Review): ReviewDTO {
    return {
      id: review.id,
      customerId: review.customerId,
      productId: review.productId,
      rating: review.rating,
      comment: review.comment,
      status: review.status,
    };
  }
}
