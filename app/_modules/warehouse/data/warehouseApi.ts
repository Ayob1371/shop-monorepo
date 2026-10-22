/**
 * لایه داده انبار — نمای عملیاتی روی inventory واقعی بک‌اند.
 * روی نبودِ دسترسی/سرور، authorized:false برمی‌گرداند و صفحه راهنما نشان می‌دهد.
 */
import { trpcClient } from '@api';

export interface StockRow {
  id: string;
  ingredient: string;
  uom: string;
  warehouse: string;
  quantity: number;
  minAlert: number;
  avgCost: number;
  low: boolean;
}

export interface MovementRow {
  id: string;
  ingredientId: string;
  quantity: number;
  type: string;
  referenceId: string | null;
  createdAtISO: string;
}

export interface IngredientOption {
  id: string;
  name: string;
  uom: string;
}

export interface WarehouseOption {
  id: string;
  name: string;
}

export interface WarehouseOverview {
  stocks: StockRow[];
  movements: MovementRow[];
  ingredients: IngredientOption[];
  warehouses: WarehouseOption[];
}

export type WarehouseAccess =
  | { authorized: true }
  | { authorized: false; reason: 'NO_SESSION' | 'FORBIDDEN' | 'OFFLINE' };

const TYPE_FA: Record<string, string> = {
  IN: 'ورود',
  OUT: 'خروج',
  WASTE: 'ضایعات',
  TRANSFER: 'انتقال',
};

export function moveTypeFa(type: string): string {
  return TYPE_FA[type] ?? type;
}

export async function fetchOverview(): Promise<{ access: WarehouseAccess; data: WarehouseOverview | null }> {
  try {
    const [overview, ingredients] = await Promise.all([
      trpcClient.aram.warehouse.overview.query(),
      trpcClient.aram.warehouse.ingredients.query(),
    ]);
    return {
      access: { authorized: true },
      data: {
        stocks: overview.stocks.map((s) => ({
          id: s.id,
          ingredient: s.ingredient,
          uom: s.uom,
          warehouse: s.warehouse,
          quantity: s.quantity,
          minAlert: s.minAlert,
          avgCost: s.avgCost,
          low: s.low,
        })),
        movements: overview.movements.map((m) => ({
          id: m.id,
          ingredientId: m.ingredientId,
          quantity: m.quantity,
          type: m.type,
          referenceId: m.referenceId,
          createdAtISO: m.createdAt.toISOString(),
        })),
        ingredients: ingredients.ingredients,
        warehouses: ingredients.warehouses,
      },
    };
  } catch (error) {
    return { access: mapAccess(error), data: null };
  }
}

export async function submitMove(input: {
  ingredientId: string;
  warehouseId: string;
  quantity: number;
  type: 'IN' | 'OUT' | 'WASTE' | 'TRANSFER';
  note?: string;
}): Promise<{ ok: boolean; message: string }> {
  try {
    await trpcClient.aram.warehouse.move.mutate(input);
    return { ok: true, message: 'حرکت موجودی ثبت شد' };
  } catch (error) {
    if (typeof error === 'object' && error !== null) {
      const data = (error as { data?: { message?: unknown } }).data;
      if (typeof data?.message === 'string') return { ok: false, message: data.message };
    }
    return { ok: false, message: 'ثبت حرکت ناموفق بود' };
  }
}

function mapAccess(error: unknown): WarehouseAccess {
  if (typeof error === 'object' && error !== null) {
    const code = (error as { data?: { code?: unknown } }).data?.code;
    if (code === 'UNAUTHORIZED') return { authorized: false, reason: 'NO_SESSION' };
    if (code === 'FORBIDDEN') return { authorized: false, reason: 'FORBIDDEN' };
  }
  return { authorized: false, reason: 'OFFLINE' };
}
