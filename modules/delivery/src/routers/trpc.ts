// Delivery module: re-export از هسته تا این ماژول از همان tRPC instance
// (و همان superjson transformer) بقیه‌ی اپ استفاده کند.
// Fix: کانتکست محلی قبلی ctx.userId را چک می‌کرد که در کانتکست واقعی
// (@shop/core) اصلاً وجود ندارد — یعنی همه‌ی endpoint ها همیشه UNAUTHORIZED بودند.
import { router, publicProcedure, protectedProcedure } from '@shop/core';

export { router, publicProcedure };

/**
 * authedProcedure: فقط لاگین‌بودن کافی است، بدون Permission خاص.
 */
export const authedProcedure = protectedProcedure;
