import { PurchaseStatus, Prisma } from '@prisma/client';

export interface SupplierDTO {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  isActive: boolean;
}

export interface PurchaseInvoiceItemDTO {
  id: string;
  ingredientId: string;
  warehouseId: string;
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  totalPrice: Prisma.Decimal;
}

export interface PurchaseInvoiceDTO {
  id: string;
  invoiceNumber: string;
  supplierId: string;
  warehouseId: string;
  date: Date;
  totalAmount: Prisma.Decimal;
  status: PurchaseStatus;
  description: string | null;
  items: PurchaseInvoiceItemDTO[];
}

export interface CreatePurchaseInvoiceInput {
  invoiceNumber: string;
  supplierId: string;
  warehouseId: string;
  date: Date;
  description?: string;
  items: Array<{
    ingredientId: string;
    quantity: number;
    unitPrice: number;
  }>;
}
