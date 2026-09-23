import type { ShopConfigContract } from '@contracts';

/**
 * Shop-wide operational settings — the mock of the future shop.getConfig
 * procedure. Lives in shared because BOTH operational modules consume it
 * (POS: surcharge rate; reservation: deposit + hold grace) and the admin
 * panel will store-ify it. The @contracts import is types-only and
 * one-directional; shared still never imports feature modules.
 */
export const SHOP_CONFIG: ShopConfigContract = {
  surchargeRate: 50_000,
  depositAmount: 100_000,
  holdGraceMinutes: 30,
};
