import { Prisma } from '@prisma/client';

export interface SalesAnalyticsDTO {
  totalRevenue: Prisma.Decimal;
  orderCount: number;
  avgOrderValue: Prisma.Decimal;
}

export interface ShiftPerformanceDTO {
  shiftId: string;
  cashierId: string;
  orderCount: number;
  totalRevenue: Prisma.Decimal;
  openedAt: Date;
  closedAt: Date | null;
}

export interface ProductSalesDTO {
  productId: string;
  productName: string;
  quantitySold: number;
  totalRevenue: Prisma.Decimal;
}

export interface DateRangeInput {
  startDate: Date;
  endDate: Date;
}
