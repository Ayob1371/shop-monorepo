import { PrismaClient, Prisma } from '@prisma/client';
import { CreateCustomerInput, CreateReviewInput, CustomerDTO, ReviewDTO } from '../domain/types';
import { DuplicateReviewError, InvalidRatingError, CustomerNotFoundError } from '../domain/errors';
import { CrmMapper } from '../infrastructure/mappers';

export class CrmService {
  constructor(private readonly prisma: PrismaClient) {}

  async createCustomer(input: CreateCustomerInput): Promise<CustomerDTO> {
    // تولید کد دعوت تصادفی
    const referralCode = `${input.name.slice(0, 3).toUpperCase()}-${Math.random().toString(36).substring(2, 8)}`;
    
    const customer = await this.prisma.customer.create({
      data: {
        name: input.name,
        phone: input.phone,
        email: input.email,
        referralCode,
      },
    });

    return CrmMapper.toCustomerDTO(customer);
  }

  async submitReview(input: CreateReviewInput): Promise<ReviewDTO> {
    // ولیدیشن امتیاز (۱ تا ۵)
    if (input.rating < 1 || input.rating > 5) {
      throw new InvalidRatingError();
    }

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        // ۱. ثبت نظر در دیتابیس
        const review = await tx.review.create({
          data: {
            customerId: input.customerId,
            productId: input.productId,
            rating: input.rating,
            comment: input.comment,
            status: 'PENDING', // نظرات ابتدا نیاز به تایید مدیر دارند
          },
        });

        // ۲. اعطای خودکار امتیاز پاداش برای ثبت نظر
        const BONUS_POINTS = 50;
        await tx.loyaltyTransaction.create({
          data: {
            customerId: input.customerId,
            points: BONUS_POINTS,
            type: 'REVIEW_BONUS',
            description: `Bonus for reviewing product ${input.productId}`,
          },
        });

        // ۳. افزایش ایمن امتیاز مشتری
        await tx.customer.update({
          where: { id: input.customerId },
          data: {
            loyaltyPoints: { increment: BONUS_POINTS },
          },
        });

        return review;
      });

      return CrmMapper.toReviewDTO(result);
    } catch (error) {
      // ترجمه خطاهای دیتابیس به خطاهای دامنه
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DuplicateReviewError();
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new CustomerNotFoundError(input.customerId);
      }
      throw error;
    }
  }

  async earnPoints(customerId: string, points: number, orderId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.loyaltyTransaction.create({
        data: {
          customerId,
          points,
          type: 'EARN',
          orderId,
          description: `Points earned from order ${orderId}`,
        },
      });

      await tx.customer.update({
        where: { id: customerId },
        data: {
          loyaltyPoints: { increment: points },
        },
      });
    });
  }
}
