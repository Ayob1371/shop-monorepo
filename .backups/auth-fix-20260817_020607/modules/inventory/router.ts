import { z } from 'zod';
import { router, publicProcedure } from '@shop/core';
import { inventoryQueue } from './queue';
import { prisma } from '@shop/database'; // اضافه شدن ایمپورت پرادیسما برای خواندن وضعیت از دیتابیس

export const inventoryRouter = router({
  // TODO [SECURITY RISK]: این یک ریسک امنیتی باز است! تا زمانی که سیستم احراز هویت پیاده‌سازی نشده، هرکسی می‌تواند موجودی را دستکاری کند. حتماً به protectedProcedure تغییر دهید.
  enqueueOrderDeduction: publicProcedure
    .input(
      z.object({
        menuItemId: z.string().uuid(),
        quantityOrdered: z.number().int().min(1), // اصلاح اعتبارسنجی: فقط اعداد صحیح
        kitchenWarehouseId: z.string().uuid(),
        referenceId: z.string().uuid(),
      })
    )
    .mutation(async ({ input }) => {
      const job = await inventoryQueue.add('deduct-stock', input, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        // پاک‌سازی خودکار جاب از Redis برای جلوگیری از پر شدن حافظه
        removeOnComplete: { age: 3600, count: 1000 }, // پاک کردن جاب‌های موفق بعد از ۱ ساعت یا رسیدن به ۱۰۰۰ جاب
        removeOnFail: { age: 86400, count: 5000 },    // پاک کردن جاب‌های ناموفق بعد از ۲۴ ساعت
      });

      return { 
        success: true, 
        jobId: job.id, 
        message: "Order queued for inventory deduction." 
      };
    }),

  // TODO [SECURITY RISK]: این endpoint هم باید protectedProcedure شود.
  getDeductionStatus: publicProcedure
    .input(z.object({ referenceId: z.string().uuid() })) // تغییر ورودی از jobId به referenceId
    .query(async ({ input }) => {
      // خواندن وضعیت نهایی مستقیم از دیتابیس (منبع حقیقت)
      const order = await prisma.order.findUnique({
        where: { id: input.referenceId },
        select: { status: true, failureReason: true },
      });

      if (!order) {
        return { status: 'not_found' as const };
      }

      // مپ کردن وضعیت دیتابیس به پاسخ API
      if (order.status === 'DEDUCTED') {
        return { status: 'completed' as const };
      }

      if (order.status === 'DEDUCTION_FAILED') {
        return { 
          status: 'failed' as const, 
          reason: order.failureReason || 'Unknown error' 
        };
      }

      // اگر وضعیت PENDING بود یعنی هنوز در صف پردازش است
      return { status: 'pending' as const };
    }),
});
