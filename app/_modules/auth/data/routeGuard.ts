/**
 * Which staff surface allows which role — the single source of truth for
 * route guarding, shared by BOTH consumers:
 *   1. middleware.ts (edge runtime) — the hard door, cookie-based
 *   2. StaffGate (client) — the friendly UX layer on top of the real session
 * Plain string unions on purpose: the middleware must not pull client or
 * Prisma runtime dependencies. Values mirror packages/core RBAC roles.
 */

const ALL_STAFF_ROLES = [
  'ADMIN',
  'SUPER_ADMIN',
  'MANAGER',
  'CASHIER',
  'WAITER',
  'KITCHEN',
  'SUPPORT',
  'INVENTORY_MANAGER',
] as const;

export const STAFF_ROUTE_ROLES: Record<string, string[]> = {
  // The workspace is the staff landing page; individual modules keep their
  // narrower role rules below.
  '/dashboard': [...ALL_STAFF_ROLES],
  '/admin': ['ADMIN', 'SUPER_ADMIN', 'MANAGER'],
  '/accounting': ['ADMIN', 'SUPER_ADMIN', 'MANAGER'],
  '/pos': ['CASHIER', 'MANAGER', 'ADMIN', 'SUPER_ADMIN'],
  '/kitchen': ['KITCHEN', 'WAITER', 'MANAGER', 'ADMIN', 'SUPER_ADMIN'],
  '/inventory': ['INVENTORY_MANAGER', 'MANAGER', 'ADMIN', 'SUPER_ADMIN'],
  // operational surfaces shared by every staff role
  '/shifts': [...ALL_STAFF_ROLES],
  '/staff': ['ADMIN', 'SUPER_ADMIN', 'MANAGER'],
};

/** Resolves the guard rule for a request path, or null for public paths. */
export function guardForPath(pathname: string): { prefix: string; roles: string[] } | null {
  for (const [prefix, roles] of Object.entries(STAFF_ROUTE_ROLES)) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return { prefix, roles };
    }
  }
  return null;
}
