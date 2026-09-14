import { PrismaClient, Prisma } from '@prisma/client';
import { CreateCustomerInput, CreateReviewInput, CustomerDTO, ReviewDTO } from '../domain/types';
import { DomainError, DuplicateReviewError, InvalidRatingError, CustomerNotFoundError } from '../domain/errors';

/**
 * اعتبارسنجی مشترک امتیاز: باید عدد صحیح مثبت باشد.
 * (SPEND منفی است و از مسیر متفاوتی با InsufficientPointsError عبور می‌کند — فیچر آینده)
 */
function assertValidPoints(points: number): void {
  if (!Number.isInteger(points) || points <= 0) {
    throw new InvalidRatingError(); // placeholder تا InvalidPointsError فاز بعد اضافه شود
  }
}
import { CrmMapper } from '../infrastructure/mappers';

export class CrmService {
  constructor(private readonly prisma: PrismaClient) {}

  async createCustomer(input: CreateCustomerInput, shopId: string): Promise<CustomerDTO> {
    // تولید کد دعوت تصادفی
    const referralCode = `${input.name.slice(0, 3).toUpperCase()}-${Math.random().toString(36).substring(2, 8)}`;
    
    try {
      const customer = await this.prisma.customer.create({
        data: {
          shopId,
          name: input.name,
          phone: input.phone,
          email: input.email,
          referralCode,
        },
      });

      return CrmMapper.toCustomerDTO(customer);
    } catch (error) {
      // phone در دیتابیس @unique سراسری است؛ تا فاز اسکیما (shopId + compound unique)
      // تلفن تکراری = تعارض واقعی است و باید 409 برسد نه 500
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DomainError('A customer with this phone already exists.', 'DUPLICATE_PHONE');
      }
      throw error;
    }
  }

  async submitReview(input: CreateReviewInput, shopId?: string | null): Promise<ReviewDTO> {
    // ولیدیشن امتیاز (۱ تا ۵)
    if (input.rating < 1 || input.rating > 5) {
      throw new InvalidRatingError();
    }

    // NOTE: مدل Review هنوز shopId ندارد (فاز اسکیما). فعلاً حداقلِ ممکن:
    // محصول باید وجود داشته باشد و اگر shopId در دسترس بود، متعلق به همان فروشگاه باشد.
    // Product.shopId در اسکیما nullable است؛ null به‌عنوان «بدون فروشگاه» پذیرفته می‌شود.
    const product = await this.prisma.product.findUnique({
      where: { id: input.productId },
      select: { id: true, shopId: true },
    });
    if (!product || (shopId && product.shopId && product.shopId !== shopId)) {
      throw new DomainError('Product not found in this shop.', 'PRODUCT_NOT_FOUND');
    }

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        // ثبت نظر — بدون اعطای امتیاز. پاداش ۵۰ امتیازی فقط باید هنگام
        // APPROVE توسط مدیر اعطا شود (متد approveReview)؛ در غیر این صورت
        // ساخت اکانت‌های متعدد = چاپ بی‌پایان امتیاز (حفره‌ی اقتصادی).
        // TODO(feat): approveReview/rejectReview + اعطای REVIEW_BONUS در approve
        const review = await tx.review.create({
          data: {
            shopId: shopId ?? null,
            customerId: input.customerId,
            productId: input.productId,
            rating: input.rating,
            comment: input.comment,
            status: 'PENDING', // نظرات ابتدا نیاز به تایید مدیر دارند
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
    assertValidPoints(points);

    await this.prisma.$transaction(async (tx) => {
      // وجود مشتری را صریح چک می‌کنیم تا P2025 خام به 500 تبدیل نشود
      const customer = await tx.customer.findUnique({ where: { id: customerId }, select: { id: true } });
      if (!customer) throw new CustomerNotFoundError(customerId);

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
