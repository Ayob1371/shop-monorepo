// ابزارهای پاکسازی و parse از کلاینت Prisma موازی قدیمی منتقل شدند (C2)
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function deepSanitize<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => deepSanitize(v)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(k)) continue;
      out[k] = deepSanitize(v);
    }
    return out as T;
  }
  return value;
}

export function parseDynamicAttributes<T = Record<string, unknown>>(json: unknown): T {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) {
    return {} as T;
  }
  return deepSanitize(json) as T;
}
