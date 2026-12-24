/**
 * Tenant authorization helpers shared by request context and tRPC guards.
 * A global legacy role is never promoted into tenant staff access.
 */
export function resolveTenantRole(membershipRole: string | null, globalRole: string): string {
  if (globalRole === 'SUPER_ADMIN') return 'SUPER_ADMIN';
  if (!membershipRole) return 'CUSTOMER';
  if (membershipRole === 'OWNER') return 'ADMIN';
  if (membershipRole === 'VIEWER') return 'CUSTOMER';
  switch (membershipRole) {
    case 'ADMIN':
    case 'MANAGER':
    case 'INVENTORY_MANAGER':
    case 'CASHIER':
    case 'WAITER':
    case 'KITCHEN':
    case 'SUPPORT':
      return membershipRole;
    default:
      return 'CUSTOMER';
  }
}

export function hasTenantAccess(input: {
  shopId: string | null;
  membershipId: string | null;
  role: string;
}): boolean {
  return Boolean(input.shopId && (input.membershipId || input.role === 'SUPER_ADMIN'));
}
