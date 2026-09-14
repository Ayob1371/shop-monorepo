// ==========================================================
// DOMAIN: Safe parsing of legacy warehouseIds (JSON string column)
// ==========================================================

/**
 * تا زمان مهاجرت ستون warehouseIds به آرایه‌ی واقعی Prisma، مقدار در
 * دیتابیس یک رشته‌ی JSON است. اگر مقدار خراب/غیر-JSON باشد نباید لاگین
 * یا هیچ endpoint دیگری crash کند — خروجی امن: آرایه‌ی خالی.
 */
export function parseWarehouseIds(raw: string | string[] | null | undefined): string[] {
  if (!raw) return [];
  // اسکیمای جدید: warehouseIds آرایه‌ی واقعی است؛ ورودی رشته‌ای (JSON legacy) هم پذیرفته می‌شود
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === 'string');
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}
