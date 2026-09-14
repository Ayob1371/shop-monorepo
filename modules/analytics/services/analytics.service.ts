import { PrismaClient, Prisma } from '@prisma/client';
import { DateRangeInput, SalesAnalyticsDTO, ShiftPerformanceDTO, ProductSalesDTO } from '../domain/types';
import { InvalidDateRangeError } from '../domain/errors';

export class AnalyticsService {
  constructor(private readonly prisma: PrismaClient) {}

  async getSalesAnalytics(input: DateRangeInput, shopId: string): Promise<SalesAnalyticsDTO> {
    if (input.startDate > input.endDate) {
      throw new InvalidDateRangeError();
    }

    // Fix: اسکوپ مستأجری — درآمد فقط سفارش‌های همین فروشگاه
    const result = await this.prisma.order.aggregate({
      _sum: {
        total: true,
      },
      _count: {
        id: true,
      },
      where: {
        shopId,
        createdAt: {
          gte: input.startDate,
          lte: input.endDate,
        },
      },
    });

    const totalRevenue = result._sum.total || new Prisma.Decimal(0);
    const orderCount = result._count.id || 0;
    const avgOrderValue = orderCount > 0 ? totalRevenue.div(orderCount) : new Prisma.Decimal(0);

    return {
      totalRevenue,
      orderCount,
      avgOrderValue,
    };
  }

  async getShiftPerformance(input: DateRangeInput): Promise<ShiftPerformanceDTO[]> {
    if (input.startDate > input.endDate) {
      throw new InvalidDateRangeError();
    }
    // NOTE (tenancy): مدل Shift هنوز shopId ندارد (فاز اسکیما) — این گزارش
    // فعلاً شیفت‌های همه‌ی مستأجرها را برمی‌گرداند و تا اسکیمای جدید نباید
    // برای مستأجرهای واقعی در دسترس باشد. پس از افزودن shopId: where { shopId }.
    // TODO(schema): Shift.shopId + این متد shopId بگیرد

    const shifts = await this.prisma.shift.findMany({
      where: {
        openedAt: {
          gte: input.startDate,
          lte: input.endDate,
        },
      },
      include: {
        orders: {
          select: { total: true },
        },
      },
    });

    return shifts.map(shift => {
      const orderCount = shift.orders.length;
      const totalRevenue = shift.orders.reduce(
        (sum, order) => sum.plus(order.total), 
        new Prisma.Decimal(0)
      );
      
      return {
        shiftId: shift.id,
        cashierId: shift.cashierId,
        orderCount,
        totalRevenue,
        openedAt: shift.openedAt,
        closedAt: shift.closedAt,
      };
    });
  }

  async getTopProducts(input: DateRangeInput, limit: number = 5, shopId?: string): Promise<ProductSalesDTO[]> {
    if (input.startDate > input.endDate) {
      throw new InvalidDateRangeError();
    }

    // استخراج ردیف‌های سفارش در بازه زمانی — با اسکوپ مستأجری (C1)
    // NOTE: Order.shopId در اسکیما nullable است؛ رکوردهای بدون فروشگاه (legacy/seed)
    // در گزارش هر مستأجر ظاهر نمی‌شوند.
    const orderItems = await this.prisma.orderItem.findMany({
      where: {
        order: {
          ...(shopId ? { shopId } : {}),
          createdAt: { gte: input.startDate, lte: input.endDate },
        },
      },
      select: {
        productId: true,
        quantity: true,
        unitPrice: true,
      },
    });

    // تجمیع در حافظه — برای دیتاست کوچک تا متوسط کافی است؛
    // TODO(perf): با رشد داده به groupBy SQL روی PostgreSQL مهاجرت شود
    const productMap = new Map<string, { quantity: number; revenue: Prisma.Decimal }>();
    
    for (const item of orderItems) {
      const existing = productMap.get(item.productId) || { quantity: 0, revenue: new Prisma.Decimal(0) };
      existing.quantity += item.quantity;
      existing.revenue = existing.revenue.plus(new Prisma.Decimal(item.unitPrice).times(item.quantity));
      productMap.set(item.productId, existing);
    }

    // استخراج نام محصولات
    const productIds = Array.from(productMap.keys());
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true },
    });
    const productNameMap = new Map(products.map(p => [p.id, p.name]));

    const result: ProductSalesDTO[] = Array.from(productMap.entries()).map(([productId, data]) => ({
      productId,
      productName: productNameMap.get(productId) || 'Unknown Product',
      quantitySold: data.quantity,
      totalRevenue: data.revenue,
    }));

    // مرتب‌سازی بر اساس بیشترین فروش و اعمال محدودیت
    return result.sort((a, b) => b.quantitySold - a.quantitySold).slice(0, limit);
  }
}
