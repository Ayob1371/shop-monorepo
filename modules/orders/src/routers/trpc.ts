// Orders module: re-export از هسته تا این ماژول از همان tRPC instance
// (و همان superjson transformer) بقیه‌ی اپ استفاده کند — نه یک instance جدا.
import { router, publicProcedure, protectedProcedure } from '@shop/core';

export { router, publicProcedure };

/**
 * authedProcedure: فقط لاگین‌بودن کافی است، بدون Permission خاص.
 * معادل protectedProcedure هسته — با instance مشترک.
 */
export const authedProcedure = protectedProcedure;
