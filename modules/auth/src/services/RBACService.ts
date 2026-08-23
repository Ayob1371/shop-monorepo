import { Permission, SystemRole } from '@prisma/client';
import { getRolePermissions } from '../domain/roles';

// Fix: تغییر تایپ Scope به یک آبجکت تا با trpc.ts همخوانی داشته باشد
type Scope = { warehouseId?: string };

const ROLE_HIERARCHY: Record<SystemRole, number> = {
  INVENTORY_MANAGER: 20,
  ADMIN: 100,
  MANAGER: 50,
  CASHIER: 10,
  WAITER: 10,
  SUPER_ADMIN: 1000,
};

const GLOBAL_SCOPE_ROLES: ReadonlySet<SystemRole> = new Set(['SUPER_ADMIN', 'MANAGER']);

export class RBACService {
  static hasPermission(role: SystemRole, requiredPermission: Permission): boolean {
    const permissions = getRolePermissions(role);
    if (permissions.has(Permission.ALL_PERMISSIONS)) return true;
    return permissions.has(requiredPermission);
  }

  static enforcePermission(role: SystemRole, requiredPermission: Permission): void {
    if (!this.hasPermission(role, requiredPermission)) {
      throw new Error('FORBIDDEN: Insufficient permissions');
    }
  }

  static enforceScope(role: SystemRole, userWarehouseIds: string[], resourceScope: Scope): void {
    // Fix: بررسی صحت دسترسی به انبار مشخص
    if (resourceScope.warehouseId && !userWarehouseIds.includes(resourceScope.warehouseId) && !GLOBAL_SCOPE_ROLES.has(role)) {
      throw new Error('FORBIDDEN: Access denied to this warehouse');
    }
  }

  static enforceImpersonationHierarchy(impersonatorRole: SystemRole, targetRole: SystemRole): void {
    if (ROLE_HIERARCHY[impersonatorRole] <= ROLE_HIERARCHY[targetRole]) {
      throw new Error('FORBIDDEN: Cannot impersonate equal or higher role');
    }
  }
}
