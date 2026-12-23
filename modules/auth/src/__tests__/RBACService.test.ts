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
