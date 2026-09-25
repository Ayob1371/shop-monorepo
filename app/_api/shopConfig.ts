import type { ShopConfigContract } from './contracts';

/**
 * Shop-wide operational settings — the mock of the future
 * shop.getConfig / admin.updateShopConfig procedures. Lives in @api as
 * a SERVER-SAFE vanilla store (no React) because the data layers of
 * pos/dine-in consume it inside server-evaluated graphs — the @ui door
 * is client-heavy and must never be pulled into those graphs. Consumed
 * by POS (surcharge rate + grace), reservation (deposit + hold grace)
 * and the admin panel (editor + audit trail). Every change lands in
 * the local audit trail (backend-v2 writes the real AuditLog — v2
 * DECISION on file).
 */
export interface ConfigChangeRecord {
  field: keyof ShopConfigContract;
  from: number;
  to: number;
  atISO: string;
}

const DEFAULTS: ShopConfigContract = {
  surchargeRate: 50_000,
  depositAmount: 100_000,
  holdGraceMinutes: 30,
  surchargeGraceMinutes: 60,
};

let current: ShopConfigContract = DEFAULTS;
const audit: ConfigChangeRecord[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function subscribeConfig(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getShopConfig(): ShopConfigContract {
  return current;
}

/** Stable server snapshot. */
export function getServerShopConfig(): ShopConfigContract {
  return DEFAULTS;
}

/** Validated patch — non-finite/negative values are rejected. Returns the applied changes. */
export function updateShopConfig(
  patch: Partial<ShopConfigContract>,
): ConfigChangeRecord[] {
  const changes: ConfigChangeRecord[] = [];
  for (const key of Object.keys(patch) as (keyof ShopConfigContract)[]) {
    const to = patch[key];
    if (typeof to !== 'number' || Number.isFinite(to) === false || to < 0) continue;
    const from = current[key];
    if (to === from) continue;
    changes.push({ field: key, from, to, atISO: new Date().toISOString() });
  }
  if (changes.length === 0) return changes;
  current = { ...current, ...patch };
  audit.push(...changes);
  emit();
  return changes;
}

export function getConfigAudit(): readonly ConfigChangeRecord[] {
  return audit;
}
