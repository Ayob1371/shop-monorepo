// ابزارهای فرمت‌دهی فارسی — مشترک بین همه‌ی ماژول‌های فرانت
export function toFa(value: number | string): string {
  return Number(value).toLocaleString('fa-IR');
}

export function toman(value: number): string {
  return `${toFa(value)} تومان`;
}
