// ==========================================================
// CORE: RBAC matrix — single source of truth
// ==========================================================
// این ماتریس قبلاً در ماژول auth بود؛ به هسته منتقل شد تا scopedProcedure
// هسته بتواند بدون وابستگی چرخه‌ای (core→auth) نقش‌ها را بررسی کند.
// RBACService ماژول auth هم از همین از طریق re-export استفاده می‌کند.
import { Permission, SystemRole } from '@prisma/client';

const ROLE_PERMISSION_MATRIX: Record<SystemRole, Permission[]> = {
  INVENTORY_MANAGER: [Permission.INVENTORY_READ, Permission.INVENTORY_ADJUST, Permission.INVENTORY_MANAGE_SUPPLIER],
  ADMIN: [Permission.ALL_PERMISSIONS],
  MANAGER: [
    Permission.READ, Permission.WRITE, Permission.DELETE, Permission.MANAGE_USERS,
    Permission.PAYMENTS_READ, Permission.PAYMENTS_CREATE, Permission.PAYMENTS_REFUND,
    Permission.FINANCIAL_ACCOUNTS_READ, Permission.FINANCIAL_ACCOUNTS_MANAGE,
  ],
  CASHIER: [
    Permission.INVENTORY_READ, Permission.ORDERS_CREATE,
    Permission.PAYMENTS_READ, Permission.PAYMENTS_CREATE,
    Permission.FINANCIAL_ACCOUNTS_READ,
  ],
  WAITER: [Permission.READ, Permission.ORDERS_CREATE],
  KITCHEN: [Permission.READ],
  SUPPORT: [Permission.READ, Permission.WRITE],
  SUPER_ADMIN: [Permission.ALL_PERMISSIONS],
  CUSTOMER: [],
};

export function getRolePermissions(role: SystemRole): Set<Permission> {
  return new Set(ROLE_PERMISSION_MATRIX[role] || []);
}

// نگاشت scopeهای رشته‌ای دوران mock به Permissionهای واقعی —
 // این mapping تنها نقطه‌ی برجای‌مانده از قرارداد قدیمی است و
// ماژول‌های catalog/analytics هنوز با رشته صدا می‌زنند.
export const SCOPE_TO_PERMISSION: Record<string, Permission> = {
  'catalog:read': Permission.READ,
  'catalog:write': Permission.WRITE,
  'analytics:read': Permission.READ,
  'payments:read': Permission.PAYMENTS_READ,
  'payments:create': Permission.PAYMENTS_CREATE,
  'payments:refund': Permission.PAYMENTS_REFUND,
  'finance:accounts:read': Permission.FINANCIAL_ACCOUNTS_READ,
  'finance:accounts:manage': Permission.FINANCIAL_ACCOUNTS_MANAGE,
  'finance:settings:read': Permission.FINANCIAL_ACCOUNTS_READ,
  'finance:settings:manage': Permission.FINANCIAL_ACCOUNTS_MANAGE,
};
