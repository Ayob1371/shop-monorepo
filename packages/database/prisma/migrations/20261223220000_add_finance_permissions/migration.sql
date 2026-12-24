-- Add dedicated tenant finance permissions.
-- Existing roles receive access only through the explicit RBAC matrix.
ALTER TYPE "Permission" ADD VALUE IF NOT EXISTS 'FINANCE_READ';
ALTER TYPE "Permission" ADD VALUE IF NOT EXISTS 'FINANCE_WRITE';
