# Sales return and refund-line accounting design

## Status

Design decision for the next implementation slice. This document does not enable automatic sales-return posting. The current schema does not yet retain enough immutable, item-level tax and discount evidence to calculate a legally and financially reliable credit note.

## Existing facts verified in the current branch

- `OrderItem` stores `orderId`, `productId`, integer `quantity`, `unitPrice`, and `discount`; the new nullable item snapshot columns are `taxCode`, `taxRate`, `subtotalAmount`, `taxAmount`, and `totalAmount`. NULL means the source writer did not capture verified evidence.
- `Order` stores header `subtotal`, `tax`, `total`, `currencyCode`, and nullable `amountUnit`.
- `ORDER_FINALIZED` is written atomically with order finalization and now emits event version 2 with item tax and monetary snapshot fields. Missing item evidence is emitted as explicit NULL; it is never reconstructed from the order-level tax total.
- `RefundAllocation` links a refund to a payment allocation and stores only an amount and amount unit. It does not identify returned order items or quantities.
- `RefundSettlementAccountingService` deliberately journals only the treasury/receivable settlement leg. It must not be treated as a sales-return, tax-reversal, inventory, or COGS document.

## Non-negotiable invariants

1. A cash refund is not proof that physical goods were returned. A refund may be a goodwill payment, price adjustment, service failure compensation, or payment correction. A return document must therefore be explicit and separate from the payment refund.
2. Every return line must reference an item from the original completed order in the same shop.
3. Returned quantity, including prior accepted returns, must never exceed the original sold quantity.
4. A return must carry the original denomination and currency. Unknown or mismatched legacy units fail closed.
5. The return's line totals must reconcile exactly to the credit-note total. No silent rounding or inferred tax rate is permitted.
6. Tax reversal must use the original line's recorded tax treatment and the tax rules applicable to that sale. The current order-item schema is insufficient to reconstruct this reliably.
7. Repeated API calls must return the same document for the same idempotency key and payload; reusing the key with a different payload must fail with an idempotency conflict.
8. Tenant isolation must be enforced in every read and relation, not only in the final voucher creation.
9. Inventory and COGS reversal are separate effects. A financial credit note must not silently restock an item that was consumed, damaged, non-stock, or not physically received.

## Request-stage pricing boundary

The first request endpoint reserves item quantities and creates a REQUESTED operational document only. Its header and line monetary fields are nullable and remain NULL at this stage. This is intentional: the current finalized-sale event does not carry per-line tax evidence, so a request must not fabricate a credit-note total, tax reversal, or price snapshot. A later pricing/approval step must consume verified immutable sale-line evidence before populating monetary fields or creating any accounting voucher.

## Proposed data contract

Introduce an explicit return document (names may be aligned with repository conventions during implementation):

- Header: `shopId`, `orderId`, `sourceRefundId?`, `status`, `currencyCode`, `amountUnit`, `idempotencyKey`, `requestHash`, actor and timestamps.
- Lines: `orderItemId`, returned `quantity`, original unit price snapshot, original discount allocation snapshot, original tax code/rate and tax amount snapshot, returned net/subtotal/discount/tax/total amounts, and amount unit.
- The line must preserve enough original-sale evidence to explain the calculation later; it must not rely on mutable product or menu data.
- The return header total must equal the sum of line totals and, when tied to a cash refund, the explicitly allocated refund amount. Partial returns may be supported, but every amount and quantity must reconcile.

The persistence and event contract now exists. Order-creation and pricing writers must populate these nullable columns from verified pricing calculations before the credit-note workflow can consume them. Existing historical orders and any new orders whose line evidence remains NULL are ineligible for automatic tax reversal until manually audited.

## Writer readiness gate

The new columns and event version 2 are a persistence contract, not proof that every order writer now populates them. Before credit-note generation is enabled, each order creation, edit, and discount path must be audited and updated to write a self-consistent item snapshot in the same transaction as the order change. At minimum:

- `subtotalAmount` must equal the recorded quantity/price/discount calculation for that line under the configured pricing policy.
- `taxCode`, `taxRate`, and `taxAmount` must come from the actual tax decision used for that sale; zero-rated/exempt treatment must be explicit rather than represented by missing evidence.
- `totalAmount` must reconcile to the line subtotal and tax under the documented rounding policy.
- The sum of item subtotals and taxes must reconcile to the order header totals before finalization; otherwise finalization must fail closed or the order must remain marked as legacy/unpriced.
- Manual order-level discounts must be allocated explicitly to lines and audited; they must not silently mutate only the order header while leaving stale item snapshots.

Until these writer-side conditions are met, event version 2 may legitimately contain NULL item evidence and must not be used to calculate a credit note.

## Transaction and concurrency plan

1. Create a return request with validated line identities and quantities.
2. In a serializable transaction, read the completed order and its immutable sale snapshot, then aggregate accepted/completed prior return quantities per order item.
3. Reject foreign-shop lines, missing source lines, non-positive quantities, quantity over-return, unsupported currency/unit, and arithmetic mismatches.
4. Persist the return header and lines atomically with a versioned `ORDER_RETURN_REQUESTED` domain event.
5. On approval/receipt, transition state conditionally and emit an immutable `ORDER_RETURN_ACCEPTED` event in the same transaction.
6. Generate a DRAFT credit-note voucher idempotently from the accepted event. Do not auto-post it.
7. Resolve return, tax, and inventory mappings only when their evidence and policy are configured. Missing mappings fail closed.
8. Handle physical inventory receipt separately, with explicit disposition (restock, damaged, waste, no-stock/service). Only restockable returned goods may increase available inventory.
9. Keep refund settlement and sales-return accounting as separate vouchers linked to the same refund/return references. This avoids conflating the cash leg with revenue/tax reversal.

## Implementation order

- [x] Add nullable per-line tax and monetary snapshot columns and emit them in immutable finalized-sale event version 2; existing/unpopulated line writers remain NULL and are not eligible for automatic tax reversal.
- [x] Add tenant-scoped return header/line schema and migration.
- [x] Add serializable quantity-only return-request service with quantity reservation and idempotency; monetary fields remain NULL pending verified sale-line tax evidence.
- [ ] Add approval/receipt transition and immutable accepted-return event.
- [ ] Add credit-note DRAFT generation with revenue/returns and tax reversal mappings.
- [ ] Add inventory disposition workflow and COGS reversal only when recipe/stock cost evidence exists.
- [ ] Add router permissions, audit trail, tests for concurrency, tenant isolation, duplicate requests, over-return, unit mismatch, tax mismatch, and idempotent voucher generation.

## Explicitly out of scope until evidence exists

- Prorating order-level tax across lines using a guessed tax rate.
- Assuming every payment refund means goods were returned.
- Restocking all refunded items automatically.
- Reversing COGS using current product cost instead of the original sale's cost snapshot.
- Automatically posting generated vouchers.
