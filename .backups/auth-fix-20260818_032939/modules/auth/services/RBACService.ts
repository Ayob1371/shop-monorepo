import { Permission, SystemRole } from '@prisma/client';
import { getRolePermissions } from '../domain/roles';
import { ForbiddenError } from '../domain/errors';
import type { Scope } from '../domain/permissions';

const ROLE_HIERARCHY: Record<SystemRole, number> = {
  SUPER_ADMIN: 100,
  MANAGER: 80,
  INVENTORY_MANAGER: 50,
  CASHIER: 30,
  CUSTOMER: 10,
};

export class RBACService {
  static hasPermission(role: SystemRole, requiredPermission: Permission): boolean {
    return getRolePermissions(role).has(requiredPermission);
  }

  // Now checks array of allowed warehouses
  static hasScope(userWarehouseIds: string[], resourceWarehouseId: string | undefined): boolean {
    if (userWarehouseIds.length === 0) return false;
    if (!resourceWarehouseId) return false; // Must specify a warehouse
    return userWarehouseIds.includes(resourceWarehouseId);
  }

  static enforcePermission(role: SystemRole, requiredPermission: Permission): void {
    if (!this.hasPermission(role, requiredPermission)) {
      throw new ForbiddenError(`Missing permission: ${requiredPermission}`);
    }
  }

  static enforceScope(userWarehouseIds: string[], resourceScope: Scope): void {
    if (!this.hasScope(userWarehouseIds, resourceScope.warehouseId)) {
      throw new ForbiddenError('Warehouse scope violation');
    }
  }

  static enforceImpersonationHierarchy(impersonatorRole: SystemRole, targetRole: SystemRole): void {
    if (ROLE_HIERARCHY[impersonatorRole] <= ROLE_HIERARCHY[targetRole]) {
      throw new ForbiddenError('Cannot impersonate a user with equal or higher role privileges.');
    }
  }
}
