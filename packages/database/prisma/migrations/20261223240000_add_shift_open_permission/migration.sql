-- Restrict opening a cashier shift to explicitly authorized tenant roles.
ALTER TYPE "Permission" ADD VALUE IF NOT EXISTS 'SHIFT_OPEN';
