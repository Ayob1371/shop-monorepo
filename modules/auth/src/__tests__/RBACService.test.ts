import { describe, expect, it } from 'vitest';
import { RBACService } from '../services/RBACService';

describe('RBACService warehouse scope', () => {
  it('does not grant a tenant manager implicit access to every warehouse', () => {
    expect(() =>
      RBACService.enforceScope('MANAGER', [], { warehouseId: 'warehouse-shop-b' })
    ).toThrow('Access denied to this warehouse');
  });

  it('allows a manager only when the requested warehouse is in the assigned allow-list', () => {
    expect(() =>
      RBACService.enforceScope('MANAGER', ['warehouse-shop-a'], {
        warehouseId: 'warehouse-shop-a',
      })
    ).not.toThrow();

    expect(() =>
      RBACService.enforceScope('MANAGER', ['warehouse-shop-a'], {
        warehouseId: 'warehouse-shop-b',
      })
    ).toThrow('Access denied to this warehouse');
  });

  it('preserves the explicit platform super-admin warehouse bypass', () => {
    expect(() =>
      RBACService.enforceScope('SUPER_ADMIN', [], { warehouseId: 'platform-managed-warehouse' })
    ).not.toThrow();
  });

  it('does not require warehouse scope when the procedure has no warehouse target', () => {
    expect(() => RBACService.enforceScope('MANAGER', [], {})).not.toThrow();
  });
});

describe('RBACService finance permissions', () => {
  it('allows managers to read and write tenant finance data', () => {
    expect(RBACService.hasPermission('MANAGER', 'FINANCE_READ')).toBe(true);
    expect(RBACService.hasPermission('MANAGER', 'FINANCE_WRITE')).toBe(true);
  });

  it('denies finance access to support and cashier roles', () => {
    expect(RBACService.hasPermission('SUPPORT', 'FINANCE_READ')).toBe(false);
    expect(RBACService.hasPermission('SUPPORT', 'FINANCE_WRITE')).toBe(false);
    expect(RBACService.hasPermission('CASHIER', 'FINANCE_READ')).toBe(false);
    expect(RBACService.hasPermission('CASHIER', 'FINANCE_WRITE')).toBe(false);
  });

  it('grants all finance permissions to shop admins and platform super admins', () => {
    expect(RBACService.hasPermission('ADMIN', 'FINANCE_READ')).toBe(true);
    expect(RBACService.hasPermission('ADMIN', 'FINANCE_WRITE')).toBe(true);
    expect(RBACService.hasPermission('SUPER_ADMIN', 'FINANCE_READ')).toBe(true);
    expect(RBACService.hasPermission('SUPER_ADMIN', 'FINANCE_WRITE')).toBe(true);
  });
});

describe('RBACService delivery permissions', () => {
  it('allows tenant managers to manage delivery configuration', () => {
    expect(RBACService.hasPermission('MANAGER', 'DELIVERY_MANAGE')).toBe(true);
  });

  it('denies delivery configuration management to support and cashier roles', () => {
    expect(RBACService.hasPermission('SUPPORT', 'DELIVERY_MANAGE')).toBe(false);
    expect(RBACService.hasPermission('CASHIER', 'DELIVERY_MANAGE')).toBe(false);
  });

  it('grants delivery management to shop admins and platform super admins', () => {
    expect(RBACService.hasPermission('ADMIN', 'DELIVERY_MANAGE')).toBe(true);
    expect(RBACService.hasPermission('SUPER_ADMIN', 'DELIVERY_MANAGE')).toBe(true);
  });
});

describe('RBACService shift permissions', () => {
  it('allows cashiers and managers to open shifts', () => {
    expect(RBACService.hasPermission('CASHIER', 'SHIFT_OPEN')).toBe(true);
    expect(RBACService.hasPermission('MANAGER', 'SHIFT_OPEN')).toBe(true);
  });

  it('denies shift opening to waiter, kitchen, support and inventory roles', () => {
    expect(RBACService.hasPermission('WAITER', 'SHIFT_OPEN')).toBe(false);
    expect(RBACService.hasPermission('KITCHEN', 'SHIFT_OPEN')).toBe(false);
    expect(RBACService.hasPermission('SUPPORT', 'SHIFT_OPEN')).toBe(false);
    expect(RBACService.hasPermission('INVENTORY_MANAGER', 'SHIFT_OPEN')).toBe(false);
  });

  it('allows shop admins and platform super admins to open shifts', () => {
    expect(RBACService.hasPermission('ADMIN', 'SHIFT_OPEN')).toBe(true);
    expect(RBACService.hasPermission('SUPER_ADMIN', 'SHIFT_OPEN')).toBe(true);
  });
});
