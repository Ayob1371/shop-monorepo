import { Supplier, PurchaseInvoice, PurchaseInvoiceItem } from '@prisma/client';
import { SupplierDTO, PurchaseInvoiceDTO, PurchaseInvoiceItemDTO } from '../domain/types';

export class PurchasingMapper {
  static toSupplierDTO(supplier: Supplier): SupplierDTO {
    return {
      id: supplier.id,
      name: supplier.name,
      phone: supplier.phone,
      address: supplier.address,
      isActive: supplier.isActive,
    };
  }

  static toPurchaseInvoiceItemDTO(item: PurchaseInvoiceItem): PurchaseInvoiceItemDTO {
    return {
      id: item.id,
      ingredientId: item.ingredientId,
      warehouseId: item.warehouseId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      totalPrice: item.totalPrice,
    };
  }

  static toPurchaseInvoiceDTO(invoice: PurchaseInvoice & { items: PurchaseInvoiceItem[] }): PurchaseInvoiceDTO {
    return {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      supplierId: invoice.supplierId,
      warehouseId: invoice.warehouseId,
      date: invoice.date,
      totalAmount: invoice.totalAmount,
      status: invoice.status,
      description: invoice.description,
      items: invoice.items.map(this.toPurchaseInvoiceItemDTO),
    };
  }
}
