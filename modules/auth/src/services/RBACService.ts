import { Permission, SystemRole } from '@prisma/client';
import { getRolePermissions } from '../domain/roles';
import { ForbiddenError } from '../domain/errors';

// Fix: تغییر تایپ Scope به یک آبجکت تا با trpc.ts همخوانی داشته باشد
type Scope = { warehouseId?: string };

const ROLE_HIERARCHY: Record<SystemRole, number> = {
  INVENTORY_MANAGER: 20,
  ADMIN: 100,
  MANAGER: 50,
  CASHIER: 10,
  WAITER: 10,
  KITCHEN: 10,
  SUPPORT: 10,
  SUPER_ADMIN: 1000,
  CUSTOMER: 0,
};

// A tenant-local MANAGER must not inherit cross-warehouse access from a global role.
// Only the explicitly platform-wide SUPER_ADMIN retains this legacy bypass.
const GLOBAL_SCOPE_ROLES: ReadonlySet<SystemRole> = new Set(['SUPER_ADMIN']);

export class RBACService {
  static hasPermission(role: SystemRole, requiredPermission: Permission): boolean {
    const permissions = getRolePermissions(role);
    if (permissions.has(Permission.ALL_PERMISSIONS)) return true;
    return permissions.has(requiredPermission);
  }

  // Fix: قبلاً Error معمولی throw می‌شد که در mapAuthErrorToTRPC به 500
  // تبدیل می‌شد. ForbiddenError تایپ‌شده است و به 403 مپ می‌شود.
  static enforcePermission(role: SystemRole, requiredPermission: Permission): void {
    if (!this.hasPermission(role, requiredPermission)) {
      throw new ForbiddenError(`Missing permission: ${requiredPermission}`);
    }
  }

  static enforceScope(role: SystemRole, userWarehouseIds: string[], resourceScope: Scope): void {
    // Fix: بررسی صحت دسترسی به انبار مشخص
    if (resourceScope.warehouseId && !userWarehouseIds.includes(resourceScope.warehouseId) && !GLOBAL_SCOPE_ROLES.has(role)) {
      throw new ForbiddenError('Access denied to this warehouse');
    }
  }

  static enforceImpersonationHierarchy(impersonatorRole: SystemRole, targetRole: SystemRole): void {
    if (ROLE_HIERARCHY[impersonatorRole] <= ROLE_HIERARCHY[targetRole]) {
      throw new ForbiddenError('Cannot impersonate equal or higher role');
    }
  }
}
