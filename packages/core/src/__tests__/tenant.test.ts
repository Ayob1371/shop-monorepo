import { describe, expect, it } from 'vitest';
import { hasTenantAccess, resolveTenantRole } from '../tenant';

describe('tenant membership authorization helpers', () => {
  it('maps owner membership to the existing admin permission matrix', () => {
    expect(resolveTenantRole('OWNER', 'CUSTOMER')).toBe('ADMIN');
  });

  it('uses the membership role instead of a legacy global staff role', () => {
    expect(resolveTenantRole('CASHIER', 'MANAGER')).toBe('CASHIER');
    expect(resolveTenantRole(null, 'MANAGER')).toBe('CUSTOMER');
  });

  it('does not grant viewer permissions or unknown membership roles', () => {
    expect(resolveTenantRole('VIEWER', 'ADMIN')).toBe('CUSTOMER');
    expect(resolveTenantRole('UNKNOWN', 'ADMIN')).toBe('CUSTOMER');
  });

  it('preserves the explicit platform super-admin role', () => {
    expect(resolveTenantRole(null, 'SUPER_ADMIN')).toBe('SUPER_ADMIN');
  });

  it('requires a selected shop and active membership, except platform super-admin', () => {
    expect(hasTenantAccess({ shopId: 'shop-a', membershipId: 'm-a', role: 'CASHIER' })).toBe(true);
    expect(hasTenantAccess({ shopId: 'shop-a', membershipId: null, role: 'MANAGER' })).toBe(false);
    expect(hasTenantAccess({ shopId: null, membershipId: 'm-a', role: 'CASHIER' })).toBe(false);
    expect(hasTenantAccess({ shopId: 'shop-a', membershipId: null, role: 'SUPER_ADMIN' })).toBe(true);
    expect(hasTenantAccess({ shopId: null, membershipId: null, role: 'SUPER_ADMIN' })).toBe(false);
  });
});
