import { SystemRole, Permission } from '@prisma/client';

const ROLE_PERMISSION_MATRIX: Record<SystemRole, Permission[]> = {
  INVENTORY_MANAGER: [Permission.INVENTORY_READ, Permission.INVENTORY_ADJUST, Permission.INVENTORY_MANAGE_SUPPLIER],
  ADMIN: [Permission.ALL_PERMISSIONS],
  MANAGER: [Permission.READ, Permission.WRITE, Permission.DELETE, Permission.MANAGE_USERS],
  CASHIER: [Permission.INVENTORY_READ, Permission.ORDERS_CREATE],
  WAITER: [Permission.READ, Permission.ORDERS_CREATE],
  SUPER_ADMIN: [Permission.ALL_PERMISSIONS],
  // مشتری: بدون دسترسی عملیاتی — endpoint های عمومی با publicProcedure سرو می‌شوند
  CUSTOMER: [],
};

export function getRolePermissions(role: SystemRole): Set<Permission> {
  return new Set(ROLE_PERMISSION_MATRIX[role] || []);
}
