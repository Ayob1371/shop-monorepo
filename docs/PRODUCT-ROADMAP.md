function content(value) {
    const iterate =
      typeof value === "string" ? undefined : value?.[iteratorKey];
    if (typeof iterate !== "function") {
      return emitBlock(value);
    }

    // Reuse the method from a potentially stateful getter, with its original
    // receiver. The for-of loop closes the iterator if the host rejects a block.
    const blocks = { [iteratorKey]: () => apply(iterate, value, []) };
    for (const block of blocks) {
      emitBlock(block);
    }
  }

### 11.15 Financial services and ledger tenant-safety audit

Scope inspected on branch `docs/accounting-phase-1-audit` at the audit baseline immediately after commit `0df5b129c0fb0039218ec07af411dc114c69c465`:
- `modules/core-finance/services/finance.service.ts`
- `modules/core-finance/services/financial-accounts.service.ts`
- `modules/core-finance/services/payment-settlement-accounting.service.ts`
- `modules/core-finance/services/refund-settlement-accounting.service.ts`
- `modules/core-finance/routers/finance.router.ts`
- `modules/core-finance/routers/financial-accounts.router.ts`
- `modules/core-finance/routers/accounting-mappings.router.ts`
- `modules/payments/services/payments.service.ts`
- `modules/payments/routers/payments.router.ts`
- relevant Prisma models and finance/payment unit tests.

#### A) Confirmed controls already present

1. **Router authorization:** finance reads and mutations inspected use explicit `scopedProcedure` permissions (`finance:accounts:read/manage`, `finance:settings:read/manage`); payment routes use `payments:create/read/refund`. Each tenant-sensitive handler obtains shopId from the authenticated context and rejects a missing shopId. No client-supplied shopId is used by these routes.
2. **Chart accounts:** `FinanceService.createVoucher` resolves every account code using `shopId`, active/postable status and non-archived state before creating ledger entries. `getAccountLedger` first resolves the account with both accountId and shopId. Posting-account lists are shop-scoped.
3. **Financial accounts:** list/create/deactivate operations are shop-scoped. When a chart account is linked, creation verifies that it belongs to the same shop and is an active, postable ASSET. Deactivation checks pending payments before disabling the account.
4. **Payment intent:** `PaymentsService.createIntent` checks the destination FinancialAccount by id + shopId + currency, checks an optional Order by id + shopId, and validates currency/amount-unit consistency. Payment idempotency is tenant-scoped and request-hash checked. Payment and initial allocation are created in one serializable transaction.
5. **Manual capture:** the payment is loaded by id + shopId; destination account is revalidated by id + shopId + active status + currency. Payment capture and its idempotent treasury receipt are written in one transaction. Replays validate that the existing treasury movement matches the payment.
6. **Payment/refund journal drafts:** settlement services require captured/completed lifecycle states, verified IRR amount unit, exact allocation totals, same-shop completed orders, a posted sale voucher, a matching posted treasury movement, and valid same-shop account mappings before requesting a draft voucher. Refund settlement intentionally records only the treasury leg; it does not pretend to reverse sales, tax, inventory or COGS.
7. **Voucher lifecycle:** voucher creation checks balanced double-entry totals, non-zero single-sided lines, integer-safe amounts and account eligibility. Source metadata is all-or-nothing; tenant-scoped idempotency is checked and concurrent unique-key collisions are handled. Posting checks voucher ownership, state, amount unit, balance and an open fiscal period. Reversal requires a posted original, reason, eligible date/period and creates opposite entries.
8. **Fiscal controls:** fiscal-year/period reads and mutations are shop-scoped. Creation validates date ranges, period numbering, overlap and containment; reopening requires a reason and checks overlapping open periods.

#### B) Schema-level tenant-integrity gaps confirmed

The service checks above are valuable application-layer controls, but several Prisma relations still rely on a plain id FK rather than a composite tenant-aware FK. This means the database does not independently guarantee that both sides belong to the same shop if a future service, script, worker or direct database write bypasses the current checks.

1. `JournalVoucher.shopId` remains nullable; `LedgerEntry.voucher` references only `voucherId` and `LedgerEntry.account` references only `accountId`. There is no database composite constraint proving that a ledger account belongs to the same shop as its voucher. `postVoucher` validates the voucher's shop and balanced totals, but does not re-load and independently validate each entry's account ownership before posting. Treat legacy/corrupt cross-tenant ledger rows as a high-priority integrity risk to investigate.
2. `JournalVoucher.fiscalPeriod` references only `fiscalPeriodId`, although FiscalPeriod is tenant-owned. Current posting logic selects the period by shopId before assigning it; the schema itself does not enforce the same-shop relationship.
3. `FinancialAccount.chartOfAccount` references only `chartOfAccountId`. Current create flow checks shop ownership, but database integrity does not enforce the same shop.
4. `Payment.financialAccount` references only `financialAccountId`. Current intent/capture services check shop ownership, but the FK is not composite.
5. `PaymentAllocation.order` references only `orderId`. The payment relation is composite by shopId, while the order relation is not. Current intent/capture and settlement paths perform same-shop checks; the schema remains weaker than the service contract.
6. `TreasuryMovement.fromAccount/toAccount` reference FinancialAccount by id only. Current capture/refund settlement checks validate expected account IDs and shop context, but the database does not enforce tenant alignment.
7. `SettlementLine` references Settlement, Payment and Refund by simple IDs, despite carrying shopId. Its parent/child tenant alignment needs explicit schema and service review before settlement import/reconciliation is treated as production-ready.
8. `FinancialAccount.deactivate` checks pending payments, but other lifecycle dependencies (posted payment history, treasury movements, settlement history, default mappings) need a documented policy. Historical references should generally be retained and accounts deactivated, not deleted.

These are schema-integrity gaps, not proof that a cross-tenant write or data leak has occurred. Existing service-level checks reduce exposure, but do not replace database constraints and cross-tenant integration tests.

#### C) Test evidence and remaining blind spots

- Core-finance has focused unit tests for voucher creation/posting/reversal, account ledger, fiscal lifecycle, financial accounts, sale journalization, payment settlement, refund settlement and account mappings.
- Payment module has a substantial service test suite. The inspected tests exercise idempotency, allocation, amount-unit and lifecycle scenarios.
- The account-ledger test explicitly verifies that an account belonging to another shop is rejected before ledger queries execute.
- Settlement tests verify exact allocation, posted sale voucher, treasury movement matching and rejection of incomplete/mismatched cases.
- The tests inspected are service-level mocks. They do not prove that PostgreSQL composite foreign keys reject cross-tenant relations, and they do not replace end-to-end tests against two real shops.
- The current service review did not complete a full audit of all settlement import/reconciliation paths, all payment provider adapters, every direct service caller, or every query in finance reporting. These remain open.

#### D) Prioritized follow-up

**P0 — before production SaaS onboarding**
- Add explicit validation during voucher posting that every LedgerEntry account belongs to the voucher's shop, and that any fiscal period and branch belong to that same shop.
- Build a data inventory for existing ledger/payment/treasury relationships and identify any cross-shop or orphaned references before designing migrations.
- Add database composite unique/FK constraints where tenant-owned parents are related: JournalVoucher–LedgerEntry–ChartOfAccount, JournalVoucher–FiscalPeriod, FinancialAccount–ChartOfAccount, Payment–FinancialAccount, PaymentAllocation–Order, TreasuryMovement–FinancialAccount, and SettlementLine–Settlement/Payment/Refund.
- Add PostgreSQL integration tests using Shop A and Shop B. Attempt each cross-tenant relation in both directions and assert the database rejects it; retain positive same-tenant cases.
- Verify every mutation and query is protected by the correct fine-grained permission, not only authentication or shop membership.

**P1 — accounting correctness and operations**
- Review whether `JournalVoucher.shopId` can become non-null for all new records and define a safe legacy backfill policy.
- Review voucher sequence generation: current voucher numbers use timestamp + random suffix and a global unique field; decide whether the final numbering contract should be deterministic, human-readable and tenant/period scoped via VoucherSequence.
- Audit settlement import, matching, fee recognition, disputes, partial settlement and reconciliation against provider statements.
- Define complete refund accounting: cash/treasury leg, sales return, discounts, tax, inventory disposition and COGS must be separate, traceable and idempotent where applicable.
- Define deactivation rules for FinancialAccount when historical or posted transactions exist.

**P2 — test maturity**
- Add real-database integration and end-to-end tests for retries, duplicate provider callbacks, partial captures/refunds, concurrency and cross-tenant attacks.
- Measure branch coverage and assertions for the financial/payment modules; current file counts alone are not a coverage metric.

#### E) Audit conclusion

The financial/payment domain already has meaningful application-level tenant checks, scoped permissions, idempotency, amount-unit safeguards and draft/post/reversal controls. The most important gap is that several critical Prisma relations do not encode tenant equality at the database layer, and voucher posting does not independently verify every ledger account's tenant ownership. No production code or schema was changed during this audit step; only this roadmap section was added. The next audit step is to trace the inventory, purchasing and recipe deduction services against their parent-child tenant relationships, then return to the financial schema remediation plan after the full Phase 00 inventory is complete.


### 11.16 Inventory, recipes and purchasing tenant-safety audit

Scope inspected:
- `modules/inventory/router.ts`, `modules/inventory/worker.ts`, `modules/inventory/services/StockDeductionService.ts`
- `modules/catalog/src/services/RecipeService.ts`, `modules/catalog/src/routers/catalogRouter.ts`
- `modules/purchasing/services/purchasing.service.ts`, `modules/purchasing/routers/purchasing.router.ts`
- Prisma models: Order/OrderItem, MenuItem/Recipe/RecipeRevision/RecipeRevisionIngredient, Warehouse/Ingredient/Stock/StockMovementLog/InventoryDeduction/InventoryDeductionLine, Supplier/PurchaseInvoice/PurchaseInvoiceItem.

#### A) Inventory deduction — controls confirmed

1. The inventory router checks that the referenced order belongs to the authenticated user's shop before enqueueing. It also checks shop context when reporting deduction status.
2. The worker does not trust item/menu/quantity values from the queue payload. It reloads the order and authoritative order items from the database using `referenceId + shopId + status=PENDING`.
3. All order-line deductions and the final order status transition to `DEDUCTED` occur in one database transaction. A failure rolls back the transaction; terminal job failures update only the still-PENDING order belonging to the same shop.
4. `StockDeductionService` verifies that the OrderItem belongs to the supplied order and that its parent order belongs to the same shop. It separately verifies MenuItem ownership and warehouse ownership; when the order has a branch, the warehouse must be assigned to that branch.
5. The selected recipe revision is read with its ingredients. Each ingredient must belong to the same shop and must have validated normalized base quantity, unit snapshot, conversion factor and conversion-rule version.
6. An immutable `InventoryDeduction` and ingredient snapshot lines are created before stock writes in the same transaction. Stock decrement is conditional on sufficient quantity and scoped by shop, ingredient and warehouse. A movement log is written for each consumed ingredient.
7. `orderItemId` is globally unique on InventoryDeduction, providing a durable per-order-line idempotency guard. Existing records are checked against shopId and orderId before being treated as already deducted.
8. The catalog router exposes recipe reads/writes through `scopedProcedure('catalog:read/write')`. Recipe update validates the variant's shop, verifies that its menu item belongs to the shop, checks all ingredient IDs against the same shop, and uses an expected-version compare-and-swap before switching the active revision.

#### B) Inventory and recipe schema integrity gaps

1. `Stock` contains shopId, ingredientId and warehouseId, but its relations to Ingredient and Warehouse use plain IDs. The schema does not enforce that the ingredient and warehouse belong to Stock.shopId. There is also no unique constraint on `[shopId, ingredientId, warehouseId]` in the inspected model; duplicate stock rows for the same shop/ingredient/warehouse combination are therefore not prevented by this model-level unique key.
2. `StockMovementLog` stores shopId but its Ingredient relation is by ingredientId only; warehouseId and sourceWarehouseId are not tenant-aware relations in the model.
3. `Recipe` and `RecipeRevision` do not carry shopId. Their relationships to MenuItem/Recipe are plain ID relations. `RecipeIngredient` and `RecipeRevisionIngredient` connect recipe/revision and ingredient through simple IDs, not composite tenant keys.
4. `InventoryDeduction` carries shopId and orderId, but its OrderItem and RecipeRevision relations use simple IDs. `InventoryDeductionLine` carries no shopId of its own; its deduction, revisionIngredient and ingredient links are simple IDs. Application checks exist, but the database does not fully enforce same-tenant lineage.
5. The current deduction service verifies ingredient ownership and warehouse ownership before writing, which is an important safeguard. It does not replace database-level constraints for future writers, maintenance scripts or direct SQL.

#### C) Purchasing workflow — findings

1. The purchasing router uses `protectedProcedure`, not a dedicated purchasing permission. Authentication and shop presence are checked, but the inspected route does not enforce a specific `purchasing:read/create/manage` capability.
2. `createSupplier` explicitly creates a Supplier without shopId and comments that suppliers are currently global. The Supplier model itself allows nullable shopId. This is a product-level global-vs-tenant decision, not a fully implemented tenant-owned supplier directory.
3. `createPurchaseInvoice` loads Supplier by id only and does not check whether a non-null supplier.shopId matches the current shop. A shop-owned supplier from another tenant could therefore pass this service-level lookup if its ID is supplied. This is a confirmed application-layer gap.
4. Warehouse lookup is followed by a shopId comparison; ingredient IDs are loaded with the authenticated shopId. Stock lookups and writes include the warehouse's shopId.
5. `PurchaseInvoice` has no shopId column; invoiceNumber is globally unique. Its Supplier and Warehouse relations are simple ID FKs. `PurchaseInvoiceItem` also has no shopId column in the inspected Prisma model; its purchaseInvoice, ingredient and warehouse relations are simple IDs.
6. The service marks each newly created purchase invoice `POSTED` immediately and updates stock quantities, weighted-average cost and stock movement logs inside one serializable transaction. This gives atomicity for the current flow, but there is no visible draft → approval → receipt/posting lifecycle in this service.
7. The service checks invoiceNumber for duplicates before create, and the database global unique key is the final guard. No idempotency key/request hash is present for purchase creation, so a client retry after an uncertain response needs a deliberate duplicate/reconciliation policy.
8. The service's nested PurchaseInvoiceItem create payload currently includes a `shopId` property, while the inspected Prisma PurchaseInvoiceItem model has no such field. This source/schema contract discrepancy must be reconciled and confirmed against the exact generated-client/typecheck scope before any purchasing refactor.
9. No purchasing-specific test directory or purchasing service test file was present in the inspected module tree. Inventory has worker, snapshot, queue, concurrency and warehouse-branch tests, but these do not cover the purchasing invoice workflow.

#### D) Prioritized follow-up

**P0 — before production SaaS**
- Replace auth-only purchasing and inventory mutations with explicit permissions and verify server-side authorization for supplier management, purchase creation, stock deduction enqueue and status visibility.
- Define supplier ownership explicitly: global platform supplier, tenant-owned supplier, or a supported shared supplier model. Until then, reject a supplier with a non-null shopId that differs from the current shop.
- Add composite tenant-aware constraints for Stock→Ingredient/Warehouse, StockMovementLog→Ingredient/Warehouse, Recipe/Revision→MenuItem/Recipe, RecipeIngredient/RecipeRevisionIngredient→Ingredient, InventoryDeduction→OrderItem/RecipeRevision and InventoryDeductionLine→Ingredient/RevisionIngredient.
- Add a unique key for Stock at the chosen inventory grain (likely shopId + ingredientId + warehouseId), after duplicate-row inventory and cleanup plan.
- Ensure PurchaseInvoice and PurchaseInvoiceItem have an explicit tenant ownership model and tenant-safe references; do not rely on warehouse ownership alone as the only indirect source of tenant identity.
- Add two-shop negative integration tests for every inventory and purchasing relation, plus positive same-shop cases.

**P1 — workflow and accounting completeness**
- Design purchase invoice states and permissions (draft, submit/approve if required, receive/post, cancel/reverse) before expanding the workflow. Preserve immutable posted purchase evidence.
- Define idempotency for purchase creation and stock receipt; retries must not add stock twice.
- Define how purchase receipt updates inventory valuation and how the resulting payable, inventory, tax and supplier-balance documents enter the accounting ledger. Current stock updates do not themselves create accounting vouchers.
- Confirm whether recipe read helpers that accept only recipeId are used outside the scoped router; any externally reachable call must resolve and enforce tenant context.

**P2 — test maturity**
- Add PurchasingService tests for foreign supplier, foreign warehouse, foreign ingredient, duplicate/retried invoice, stock creation/update, weighted-average cost and transaction rollback.
- Expand inventory integration tests to assert database-level cross-tenant FK rejection and duplicate-stock prevention, not only service-level guards.
- Verify that queue enqueue and order finalization cannot permanently diverge; the already-recorded transactional-outbox gap remains open.

#### E) Audit conclusion

Inventory deduction has stronger runtime safeguards than the earlier module-level scan suggested: authoritative order reload, transactional all-line deduction, immutable recipe snapshots, conditional stock decrement and per-order-line idempotency are present. The main risks are weaker schema-level tenant guarantees and the purchasing path's auth-only permission model and supplier ownership gap. Purchasing is currently a compact immediate-posting workflow rather than a full procurement lifecycle. No executable code or schema was changed in this audit step; only this roadmap section was added.
