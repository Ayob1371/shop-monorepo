-- Bring the deployed PostgreSQL enum in line with the current Prisma schema.
-- These roles already exist in the application schema and RBAC matrix.
ALTER TYPE "SystemRole" ADD VALUE IF NOT EXISTS 'KITCHEN';
ALTER TYPE "SystemRole" ADD VALUE IF NOT EXISTS 'SUPPORT';
