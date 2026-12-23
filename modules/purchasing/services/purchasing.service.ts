import { PrismaClient, Prisma } from '@prisma/client';
import { CreatePurchaseInvoiceInput, PurchaseInvoiceDTO } from '../domain/types';
import { SupplierNotFoundError, WarehouseNotFoundError, DuplicateInvoiceError, IngredientNotFoundError } from '../domain/errors';
import { PurchasingMapper } from '../infrastructure/mappers';

export class PurchasingService {
  constructor(private readonly prisma: PrismaClient) {}

  async createPurchaseInvoice(input: CreatePurchaseInvoiceInput, shopId: string): Promise<PurchaseInvoiceDTO> {
    const { invoiceNumber, supplierId, warehouseId, date, description, items } = input;

    // محاسبه مبلغ کل فاکتور با دقت بالا
    let totalAmount = new Prisma.Decimal(0);
    for (const item of items) {
      totalAmount = totalAmount.plus(new Prisma.Decimal(item.quantity).times(item.unitPrice));
    }

    // Fix: سطح ایزولاسیون Serializable تا محاسبه‌ی WAV (میانگین وزنی هزینه)
    // در فاکتورهای همزمان دچار lost update نشود — الگوی هماهنگ با ماژول orders
    const invoice = await this.prisma.$transaction(async (tx) => {
      // ۱. اعتبارسنجی تامین‌کننده
      // Tenant boundary: supplier must belong to the active shop. Legacy global
      // suppliers (shopId = null) are intentionally not accepted for new invoices.
      const supplier = await tx.supplier.findFirst({
        where: { id: supplierId, shopId },
        select: { id: true },
      });
      if (!supplier) throw new SupplierNotFoundError(supplierId);

      // ۲. اعتبارسنجی انبار + گارد مستأجری: انبار باید متعلق به فروشگاه کاربر باشد
      // (عدم تطابق هم NOT_FOUND گزارش می‌شود تا وجود انبار سایر مستأجرها لو نرود)
      const warehouse = await tx.warehouse.findUnique({ where: { id: warehouseId } });
      if (!warehouse || warehouse.shopId !== shopId) throw new WarehouseNotFoundError(warehouseId);

      // ۲.۵ گارد مستأجری مواد اولیه: همه باید موجود و متعلق به همین فروشگاه باشند
      const ingredientIds = items.map((i) => i.ingredientId);
      const foundIngredients = await tx.ingredient.findMany({
        where: { id: { in: ingredientIds }, shopId },
        select: { id: true },
      });
      const foundIngredientIds = new Set(foundIngredients.map((i) => i.id));
      const missingIngredient = ingredientIds.find((id) => !foundIngredientIds.has(id));
      if (missingIngredient) throw new IngredientNotFoundError(missingIngredient);

      // ۳. بررسی تکراری نبودن شماره فاکتور
      const existingInvoice = await tx.purchaseInvoice.findUnique({ where: { invoiceNumber } });
      if (existingInvoice) throw new DuplicateInvoiceError(invoiceNumber);

      // ۴. ثبت فاکتور خرید و ردیف‌های آن
      const createdInvoice = await tx.purchaseInvoice.create({
        data: {
          invoiceNumber,
          supplierId,
          warehouseId,
          date,
          description,
          totalAmount,
          status: 'POSTED',
          items: {
            create: items.map(item => ({
              ingredientId: item.ingredientId,
              shopId: warehouse.shopId,
              warehouseId,
              quantity: new Prisma.Decimal(item.quantity),
              unitPrice: new Prisma.Decimal(item.unitPrice),
              totalPrice: new Prisma.Decimal(item.quantity).times(item.unitPrice),
            }))
          }
        },
        include: { items: true }
      });

      // ۵. ورود خودکار به انبار و محاسبه WAV (میانگین وزنی)
      for (const item of items) {
        const incomingQty = new Prisma.Decimal(item.quantity);
        // Fix: کوئری تکراری warehouse حذف شد — متغیر بیرونی از قبل
        // fetch و گارد مستأجری شده بود و اینجا با shadowing آن را می‌پوشاند
        const incomingPrice = new Prisma.Decimal(item.unitPrice);

        // جستجوی موجودی فعلی کالا در این انبار
        const stock = await tx.stock.findFirst({
          where: { 
            ingredientId: item.ingredientId,
              shopId: warehouse.shopId, 
            warehouseId: warehouseId 
          }
        });

        if (stock) {
          // بروزرسانی موجودی با فرمول WAV
          const currentQty = stock.quantity;
          const currentAvgCost = stock.avgCost;
          const currentTotalValue = currentQty.times(currentAvgCost);
          const incomingTotalValue = incomingQty.times(incomingPrice);
          const newTotalQty = currentQty.plus(incomingQty);
          const newAvgCost = currentTotalValue.plus(incomingTotalValue).div(newTotalQty);

          await tx.stock.update({
            where: { id: stock.id },
            data: {
              quantity: newTotalQty,
              avgCost: newAvgCost,
            }
          });
        } else {
          // ایجاد رکورد جدید برای انبار
          await tx.stock.create({
            data: {
              ingredientId: item.ingredientId,
              shopId: warehouse.shopId,
              warehouseId: warehouseId,
              quantity: incomingQty,
              avgCost: incomingPrice,
            }
          });
        }

        // ثبت لاگ حرکت انبار
        await tx.stockMovementLog.create({
          data: {
            ingredientId: item.ingredientId,
              shopId: warehouse.shopId,
            warehouseId: warehouseId,
            quantity: incomingQty,
            type: 'PURCHASE_RECEIPT',
            referenceId: createdInvoice.id,
          }
        });
      }

      return createdInvoice;
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 15000,
    });

    return PurchasingMapper.toPurchaseInvoiceDTO(invoice);
  }
}
