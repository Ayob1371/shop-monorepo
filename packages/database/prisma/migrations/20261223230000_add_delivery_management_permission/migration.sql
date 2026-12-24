-- Dedicated permission for changing tenant delivery configuration.
ALTER TYPE "Permission" ADD VALUE IF NOT EXISTS 'DELIVERY_MANAGE';
