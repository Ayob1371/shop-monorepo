/**
 * The canonical role → landing route map. After a successful login the
 * user lands on their OWN surface (the owner's request: no more typing
 * URLs). The backend SystemRole values are the truth — mirrored here as
 * a union so a new backend role surfaces as a compile error in this map.
 * WAITER → /kitchen is the closest service surface until v2 adds a
 * waiter-specific view; documented, deliberate.
 */
export type StaffRole =
  | 'ADMIN'
  | 'SUPER_ADMIN'
  | 'MANAGER'
  | 'CASHIER'
  | 'WAITER'
  | 'KITCHEN'
  | 'SUPPORT'
  | 'INVENTORY_MANAGER';

const ROLE_LANDING: Record<StaffRole, string> = {
  ADMIN: '/admin',
  SUPER_ADMIN: '/admin',
  MANAGER: '/admin',
  CASHIER: '/pos',
  WAITER: '/kitchen',
  KITCHEN: '/kitchen',
  SUPPORT: '/support',
  INVENTORY_MANAGER: '/inventory',
};

/** CUSTOMER (and anything unknown) always lands on the storefront. */
export function roleLanding(role: string): string {
  return ROLE_LANDING[role as StaffRole] ?? '/';
}

/** Operational roles — the ones the route guards protect. */
export const STAFF_ROLES: readonly StaffRole[] = [
  'ADMIN',
  'SUPER_ADMIN',
  'MANAGER',
  'CASHIER',
  'WAITER',
  'INVENTORY_MANAGER',
];

export function isStaffRole(role: string): boolean {
  return STAFF_ROLES.includes(role as StaffRole);
}
