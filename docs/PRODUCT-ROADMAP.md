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


### 11.17 CRM, loyalty, coupons, ratings and support tenant-safety audit

Scope inspected:
- `modules/crm/routers/crm.router.ts`, `modules/crm/services/crm.service.ts`, CRM domain types and mappers.
- `server/aram/aramRouter.ts` customer-facing ratings, club, coupon and support routes, plus staff inbox/reply/resolve operations.
- Prisma models: Customer, LoyaltyTransaction, Review, Rating, VipSubscription, Coupon, CouponRedemption, ContestEntry, SupportTicket and TicketReply.
- The UI directory structure for `app/_modules/club` and `app/_modules/support` was located; component-level UI/data-fallback audit remains open.

#### A) CRM service and router findings

1. CRM `createCustomer` uses authenticated `ctx.user.shopId` and writes it to Customer. The router uses `protectedProcedure`, however, rather than a dedicated CRM permission. The service relies on the database unique error for duplicate phone handling.
2. The schema unique key is `[shopId, phone]`, not a global unique phone key. Because shopId is nullable, PostgreSQL's ordinary NULL-distinct uniqueness semantics can allow multiple legacy/global rows with the same phone. The service comment still describes the old global-unique behavior and is stale.
3. `submitReview` verifies that the Product exists and rejects a Product with a different non-null shopId. It does not load or validate the supplied Customer against the same shop, and it accepts a null-shop Product when a shop context is present. A caller can therefore attempt to attach a review to a customer from another tenant unless another schema/runtime constraint prevents it. Review has shopId, but Customer/Product relations are plain ID FKs; database tenant equality is not enforced.
4. `earnPoints(customerId, points, orderId)` validates positive integer points but does not check that the order exists, belongs to the same shop/customer, is completed/paid, or that the customer and order share a tenant. It creates a LoyaltyTransaction and increments the Customer balance in one transaction, but there is no visible idempotency key/unique constraint for the earning event. Repeated calls can award points repeatedly.
5. The CRM service has no inspected dedicated test suite. Its exported earning method is not exposed by the inspected CRM router, but remains callable by other internal code; every caller must be audited.

#### B) Public ARAM loyalty and coupon routes — high-risk findings

1. Public customer registration, status, points earning, spin and coupon routes identify customers by phone alone. Customer lookup helpers use `findFirst({ phone })` without shopId. With multiple shops, the selected customer can be ambiguous and data may be read or changed across tenant boundaries.
2. `club.earn` accepts phone, orderId and amount from the client. It checks for an existing EARN transaction by orderId only, calculates points from the client-supplied amount, and does not verify that the order belongs to the same shop/customer or is paid/completed. The duplicate check is not backed by a tenant-scoped unique event key and is not atomic with the write; concurrent requests can race.
3. `awardPoints` also finds Customer by phone only, then writes a loyalty transaction and increments balance. Its transaction batches the two writes, but it does not bind the operation to a resolved tenant or verified order/approved review.
4. `club.spin` uses globally unique `[phone, weekKey]` contest participation. The coupon and loyalty reward it creates are global models with no shopId. The uniqueness and prize rules cannot represent independent per-shop campaigns.
5. `club.coupons` returns all active coupons globally. `applyCoupon` trusts the client-supplied subtotal, validates global coupon state, increments usedCount separately from redemption creation, and swallows redemption-write failures. Concurrent redemptions can exceed usageLimit; an accepted discount is not bound to a server-priced order and atomic reservation/consumption.
6. VIP eligibility also resolves Customer through phone only. There is no explicit shop/campaign context, so VIP status can be interpreted globally.

#### C) Ratings and reviews

1. Public `ratings.submit` accepts targetType/targetId, stars, name and phone without resolving the target to a shop. A phone + target pair is used as an informal edit key, but it is not tenant-scoped and has no authentication/ownership proof.
2. Public `summary` and `latest` query ratings by target type/ID only. Since Rating has no shopId and targetId is polymorphic, the server cannot enforce target ownership or tenant filtering at the database layer.
3. Rating defaults to APPROVED, so public submissions can become visible immediately; the separate CRM Review model defaults to PENDING. These are two distinct moderation paths and should be unified or have explicit policy.
4. The CRM Review unique key is `[customerId, productId]`; it prevents one customer from reviewing the same product more than once globally, not once per tenant. It also does not include shopId.

#### D) Support ticket ownership and staff authorization

1. Public `support.create` creates a ticket from client-provided name/phone/orderRef and stores no shopId or customerId. The schema likewise has no shopId/customerId.
2. Public `myTickets` lists tickets using phone alone. Phone is not proof of ownership; anyone who knows another person's phone can query their tickets and replies.
3. Public `reply` accepts ticketId and client-supplied author enum (STAFF or CUSTOMER). A public caller can claim STAFF. It inserts the reply and may reopen the ticket; no customer identity or verification token is required.
4. Public `rate` can rate any resolved ticket by ticketId without proving ticket ownership. It then attempts to create a public Rating.
5. Staff `inbox` reads all tenants' tickets using generic READ permission; `staffReply` and `resolve` use generic WRITE permission and ticketId only. There is no shopId filter or dedicated support permission in the inspected handlers.
6. TicketReply is owned by SupportTicket through a simple FK; because SupportTicket has no shop/customer ownership, replies inherit no verifiable tenant boundary.

#### E) Schema and cross-module consequences

- Customer has nullable shopId and unique `[shopId, phone]`; Order.customerId and Review.customerId are simple ID relations. Customer phone should be a contact attribute, not a tenant identity or authentication credential.
- LoyaltyTransaction and VipSubscription inherit Customer ownership in principle but do not carry shopId or an immutable source-event tenant key. LoyaltyTransaction.orderId is not a relation to Order in the inspected schema.
- Coupon, CouponRedemption, ContestEntry and Rating are global/polymorphic models with no tenant ownership. CouponRedemption.phone is not linked to a verified Customer; orderId is not a relation to Order.
- SupportTicket has neither shopId nor customerId; TicketReply only references ticketId.
- These gaps prevent database-enforced tenant isolation and robust customer ownership. They are not proof that an incident occurred, but the public read/write paths are materially unsafe for a multi-tenant SaaS.

#### F) Prioritized follow-up

**P0 — block public SaaS exposure until fixed**
- Resolve tenant from a trusted source (verified domain, signed QR/tenant token, authenticated customer session or one-time verification), never from phone alone or a client-selected shopId.
- Require server-side ownership proof for ticket reads/replies/ratings and remove the client-controlled STAFF author field. Staff operations must use authenticated staff identity and dedicated support permissions.
- Make all staff inbox/reply/resolve queries shop-scoped and permission-specific; platform-wide support access must be an explicit separate administrative capability with audit.
- Recalculate discounts from server-side order/cart pricing; reserve and consume coupon capacity atomically in one transaction and persist redemption failure rather than swallowing it.
- Derive loyalty points from a verified, same-shop, paid/completed order on the server. Add an idempotent source-event key and atomic duplicate protection.
- Validate Review.customerId, Product.shopId and Review.shopId as one tenant before create; reject null/global products for tenant operations unless explicitly modeled as shared catalog.
- Disable or tightly gate public customer-ticket and loyalty endpoints until identity/tenant binding is implemented.

**P1 — schema and product decisions**
- Decide whether Customer is tenant-owned or a global identity with explicit ShopCustomer membership. For a multi-shop SaaS, prefer a global identity plus tenant membership/consent/profile separation rather than ambiguous phone-only findFirst.
- Add tenant-safe references for Order→Customer, Review→Customer/Product, LoyaltyTransaction→Customer and verified source Order.
- Add shopId/campaignId to Coupon and ContestEntry as appropriate; define global platform campaigns as a distinct explicit scope.
- Add shop/customer identity and ownership to SupportTicket, with replies inheriting the ticket's tenant. Add verified customer ownership token/session model.
- Add target resolution/tenant ownership for Rating, or consolidate Rating into the moderated Review model.
- Define phone uniqueness semantics for NULL/global legacy records and backfill before enforcing new constraints.

**P2 — tests and UI audit**
- Add two-shop integration tests for customer lookup, review creation, loyalty earning, VIP status, coupon listing/redemption, contest participation, ticket reads/replies and staff inbox actions.
- Test authorization negatives: arbitrary phone, foreign customer/order/product/ticket IDs, forged STAFF author, replayed loyalty/coupon requests and concurrent coupon redemption.
- Audit `app/_modules/club` and `app/_modules/support` components/data for mock/fallback data, hard-coded tenant assumptions, client-trusted prices and phone-only identity flows.

#### G) Audit conclusion

The CRM module has a basic authenticated customer-create path and useful domain mapping, but it is not yet a complete tenant-safe CRM. The largest exposure is the public ARAM layer: customer identity and ticket access are based on phone or opaque IDs without proof of ownership; loyalty/coupon calculations trust client data; and staff ticket operations are not tenant-scoped. The support and loyalty features must be redesigned around trusted tenant resolution and verified customer identity before production SaaS exposure. No executable code or schema was changed during this audit step; only this roadmap section was added.


#### H) Club and support UI/data adapter audit

The following UI/data files were inspected:
- `app/_modules/club/data/clubApi.ts`, `ClubView.tsx`, `LuckWheel.tsx`
- `app/_modules/support/data/supportApi.ts`, `SupportView.tsx`

1. Club UI has explicit demo coupon and review arrays. On network/backend errors, it returns these demo records as normal list content without a visible LIVE/DEMO state for coupons/reviews.
2. Club registration silently falls back to a locally generated GOLD membership with 120 points and a one-year subscription when the server call fails. The page then renders this as a member card; the `source` field exists in the client model but is not visibly communicated to the customer. This can falsely imply that a real server-side membership/subscription exists.
3. Club wheel fallback generates a local prize and stores it in localStorage. It is not authoritative, but the UI presents the prize similarly to a server-confirmed result. The local spin key is not customer-scoped (one browser-wide key per week), while the server's uniqueness is phone/week global.
4. Club coupon fallback validates demo coupons locally and can return a successful discount result without server redemption. `applyCoupon` also passes the client subtotal and phone to the server. A frontend-only accepted discount must never be treated as a final payable amount.
5. Club `submitRating` returns a success-like response with message "saved (demo mode)" after any server error. The UI shows the result in the success area, even though no durable review was stored. This must be changed to a clearly failed/pending offline draft state, not success.
6. Support UI retrieves tickets by a typed phone number and persists that phone in localStorage as a convenience. This matches the backend's insecure phone-only lookup and can expose another person's ticket history if a phone is entered or shared.
7. Support local fallback stores new drafts in localStorage and returns a user-facing message that clearly says demo/local mode. However, the page merges live and local tickets without a strong source indicator, and local replies/ratings are not queued for safe server synchronization.
8. The club and support screens are tailored to a single named restaurant ("آرام") and contain hard-coded promotional copy, thresholds, prize names and default menu item ID `m1`. These should become tenant configuration/content, not shared SaaS behavior.
9. Club UI does not display the `source: LIVE | DEMO` field even though the adapter tracks it. Support does not have a verified customer login/OTP or ticket access token flow.

UI conclusion: the screens are functional product prototypes, but several offline/demo fallbacks can be confused with real server-side membership, coupon redemption, prize and review outcomes. Before production, every write action must clearly distinguish confirmed, pending/offline and failed states; demo data must be explicitly labeled and disabled for production tenants unless intentionally enabled as preview mode.


### 11.18 Cross-platform Router, middleware and RBAC coverage audit

Audit baseline: `f99770ee1947e0c18e857d94c0621a231a719322`. Inspected the central router, core tRPC middleware and context, core RBAC mapping, auth router middleware, and all registered module router files including the large ARAM router. This is a source-level authorization inventory; it is not a penetration test and does not prove that an exploit has occurred.

#### A) Registered route groups and observed middleware

| Router group | Procedures / operation families | Middleware observed | Tenant guard observed | Assessment |
|---|---|---|---|---|
| auth | login, register | public | Public by design; login/register validate credentials/input | Expected public entry points. |
| auth | changePassword, logout, me | authed | Current user/session identity | Authentication-only is appropriate for self-service, subject to session/audit tests. |
| auth | impersonate | auth-module protected procedure with `ROLES_ASSIGN` | Target user is loaded by ID; hierarchy is checked | High privilege; add explicit tenant/platform boundary, mandatory audit, reason and negative tests. |
| catalog | createProduct, getProduct, getRecipe, updateRecipe | scoped `catalog:write/read` | Uses context shopId in service calls | Middleware is present, but scope aliases resolve to generic READ/WRITE rather than catalog-specific permissions. |
| orders | calculateTotals | public | Calculation uses client-supplied line values; no persistence | Public quote calculation only; never treat its result as authoritative price. |
| orders | finalizeOrder, createReservation, openShift, closeShift, applyManualDiscount | authed only | Handlers require shopId and pass it to services | P0 authorization gap: authenticated customer/low-privilege staff can reach sensitive operational mutations unless service-level role checks exist. No such router permission gate is present. |
| delivery | validateLocation, updateRadius | authed only | Requires shopId; updateRadius comment says DeliveryConfig is still global | P0/P1: dedicated delivery permission is absent; configuration tenant model is incomplete. |
| inventory | enqueueOrderDeduction, getDeductionStatus | core protected (= authed) | Order lookup is filtered by context shopId | Tenant lookup exists, but inventory-specific permission and warehouse assignment scope are not enforced in this router. |
| purchasing | createSupplier, createPurchaseInvoice | core protected (= authed) | Requires shopId; supplier creation is global; invoice service checks some resources | No purchasing permission. Supplier global-vs-tenant contract and cross-shop supplier validation remain open (see 11.16). |
| CRM | createCustomer, submitReview | core protected (= authed) | Requires shopId and passes it to service | No CRM-specific permission; review customer/product same-tenant checks remain open (see 11.17). |
| analytics | sales, shift and top-product reads | scoped `analytics:read` | Requires context shopId and passes it to service | Alias maps to generic READ; role access is broader than an analytics-specific capability. |
| payments | create/capture, refund request/completion, read | scoped payments:create/read/refund | Requires context shopId and services use shopId | Fine-grained permission family exists; continue schema-level tenant FK and integration work in 11.15. |
| finance | fiscal years/periods, returns, journal drafts/vouchers, posting/reversal, reports, account ledger, settings | scoped finance:accounts/settings read/manage | Requires context shopId in handlers/services | Permission gate exists, but accounts/settings are combined and do not distinguish sensitive posting/reversal/period reopening from ordinary management. |
| financial accounts | list/create/deactivate | scoped finance:accounts read/manage | Service receives authenticated shopId | Permission exists; consider separate account lifecycle capability and audit policy. |
| accounting mappings | roles/list/set/clear | scoped finance:accounts read/manage | Service receives authenticated shopId | Permission exists, but mapping changes share broad finance manage permission. |
| ARAM public | menu/hero, customer order submission/status, ratings, club, coupon, customer support | public | Several endpoints have no trusted tenant/customer ownership binding | P0: public routes with writes or personal data must be individually classified; see 11.17. |
| ARAM staff/operations | kitchen/POS/stock/shift/order operations, staff and support management | mixed: authed, sectionGate, OPS_STAFF, generic READ/WRITE, INVENTORY_READ/ADJUST, MANAGE_USERS | Some checks use role/section; multiple handlers lack shop-scoped record filters | P0: section visibility is not a substitute for resource authorization and tenant filtering. Review each mutation/query independently. |

#### B) Middleware and RBAC design findings

1. **Core authentication is not authorization.** `packages/core/src/trpc.ts` defines `protectedProcedure = authedProcedure`. It only proves a user is authenticated. Any router importing this core alias without an additional permission middleware is authentication-only.
2. **The auth package has a separate permission-aware function.** `modules/auth/src/routers/trpc.ts` exports a function `protectedProcedure(requiredPermission, scopeGetter?)` that calls RBACService and optionally enforces warehouse scope. It is not the same API as the core alias. This naming collision makes accidental omission easy; use unambiguous names such as `authenticatedProcedure` and `requirePermission(permission)` during a later controlled refactor.
3. **Scope aliases collapse domain permissions.** In `packages/core/src/rbac.ts`, `catalog:read` and `analytics:read` both map to generic `Permission.READ`; catalog write maps to generic `WRITE`. MANAGER and SUPPORT receive generic READ/WRITE in the role matrix. Consequently, those roles inherit catalog and analytics capabilities through these aliases, even though no domain-specific catalog/analytics grant is declared. This is a least-privilege failure.
4. **Role matrix is incomplete/inconsistent with router domains.** The matrix defines inventory-specific permissions for INVENTORY_MANAGER, but core inventory and purchasing/CRM/delivery/orders routers do not consistently require those permissions. MANAGER, WAITER, CASHIER and SUPPORT reach some mutations simply by being authenticated. A permission matrix is not effective unless every sensitive resolver enforces it.
5. **Warehouse scope helper is not globally applied.** The auth-specific protected procedure can check warehouseIds when a scopeGetter is supplied, but the inspected inventory router uses core protectedProcedure and does not pass a warehouse scope. ARAM sectionGate checks UI section assignment, not warehouse/resource ownership.
6. **Context tenant resolution does not verify membership in the host-selected shop.** `packages/core/src/context.ts` resolves a Shop from the request Host, loads the authenticated user and their shop memberships, then assigns `ctx.user.shopId = shop?.id ?? user.shops[0]?.id`. When a host resolves to a shop, the code does not verify that the authenticated user is a member of that shop before assigning its ID. Since many resolvers trust ctx.user.shopId, this is a critical tenant-boundary defect to fix before multi-tenant production. Domain resolution is not proof of user membership.
7. **Platform/global administration needs an explicit boundary.** ARAM staff list and some staff/support operations use broad role permissions and queries without an evident shop filter. Define separate platform-admin capabilities versus tenant-admin capabilities; never infer platform-wide access from generic READ/WRITE or ADMIN labels alone.
8. **Public endpoints require a deliberate public-data contract.** Public read-only menu/config endpoints may be intentional, but public order creation, order status lookup, ratings, loyalty, coupon and support actions must bind the request to a verified tenant and, where applicable, verified customer/order ownership. Opaque IDs and phone numbers are not authorization credentials.

#### C) Priority remediation register

**P0 — block multi-tenant production until addressed**
- Fix context tenant binding: when Host resolves a shop, verify that the authenticated user is an active member of that exact shop (or an explicitly authorized platform actor). Reject mismatches; do not silently substitute the host shop. Add two-shop tests proving a user from Shop A cannot access Shop B by changing Host.
- Replace authentication-only middleware on sensitive order mutations (finalize, reservation creation, shift open/close, manual discount), inventory enqueue, purchasing, CRM, delivery configuration and ARAM staff mutations with explicit permissions. Add service-level authorization where services can be called outside tRPC.
- Replace generic catalog/analytics aliases with domain-specific Permission enum values and least-privilege role grants. Audit every role against every query/mutation, including negative tests.
- Tenant-scope all ARAM staff/support queries and mutations; verify ownership of ticket/order/shift/warehouse/stock records. Separate platform-wide access and log it.
- Disable or restrict unsafe public ARAM writes and personal-data reads until tenant/customer verification is in place (details in 11.17).
- Add explicit warehouseId membership/assignment checks to every warehouse-scoped operation; do not rely on sectionGate or frontend navigation.

**P1 — permission model and operational controls**
- Split finance permissions into read, voucher create, voucher post, voucher reverse, fiscal-period close/reopen, return approve/receive, account management and accounting-settings management.
- Define dedicated permissions for orders, reservations, shifts, discounts, delivery, purchasing, CRM, support, staff administration, catalog and analytics.
- Rename middleware exports to distinguish authentication-only from permission-enforcing procedures; remove the ambiguous core `protectedProcedure` name only in a coordinated migration.
- Add an authorization inventory test that enumerates all registered tRPC procedures and fails CI when a mutation lacks an explicit public/authenticated/permission policy annotation.
- Record actor, tenant, permission-sensitive action, resource ID, reason and request correlation ID for high-impact actions including impersonation, discounts, shift close, refunds, voucher posting/reversal and staff changes.

**P2 — verification and governance**
- Build a role × procedure matrix for all roles (including CUSTOMER, SUPPORT, WAITER, CASHIER, KITCHEN, INVENTORY_MANAGER, MANAGER, ADMIN and SUPER_ADMIN), and review it with product owners.
- Add PostgreSQL integration tests for cross-tenant Host mismatch, foreign resource IDs, warehouse assignment violations, role escalation, impersonation hierarchy and concurrent sensitive operations.
- Add periodic permission review and tenant-boundary regression checks to release criteria.

#### D) Audit conclusion and evidence boundary

The router inventory confirms that payments and finance have explicit scoped middleware, while several operational domains still rely on authentication-only middleware. Catalog and analytics use a scope wrapper, but their scope strings collapse into generic READ/WRITE permissions. The most severe newly identified issue is the missing membership check between the Host-resolved tenant and the authenticated user's shop memberships in core context creation. ARAM additionally mixes public endpoints, role permission helpers and section gates; those controls do not consistently provide tenant/resource ownership.

This section records code-level findings and remediation priorities only. No production code, permissions or schema were changed in this audit step. The next Phase 00 work is to inspect every remaining ARAM procedure's exact tenant/resource predicates and every direct service caller, then complete the seed/environment and UI demo-data audit before closing Phase 00.


### 11.19 ARAM operational router: procedure-by-procedure tenant and resource audit

Audit baseline: `05c4e3c27508b262f34262615354f20cc3361b3f`. Inspected the complete 1,741-line `server/aram/aramRouter.ts`, including middleware helpers and the public, kitchen, POS, ratings, club, coupon, support, staff, warehouse, receipt, pulse and spaces route groups. This section distinguishes controls that are present from missing controls; it is a static code audit, not a live exploit test.

#### A) Controls that are present and should be preserved

- Kitchen board, advance and cancel explicitly filter orders by `ctx.user.shopId`; advance uses a conditional status update and writes an audit record.
- POS catalog, order creation, order list, mark-paid, discount, finalize and shift operations generally require a non-null shopId and filter the target menu/order/shift by that shop.
- POS order creation re-reads menu prices from the database, validates all menu items belong to the same shop, requires consistent amount units, and writes the order/audit record in a transaction.
- Cashier shift close checks the shift belongs to the current cashier and shop, verifies the amount unit, and performs a conditional tenant-scoped update.
- Public dine-in order creation derives the tenant from menu items, rejects mixed-shop or global/null-shop menu items, reads prices from the database, and queues stock deduction against the derived shop's kitchen warehouse. This is safer than accepting a client-supplied shopId.
- POS card/online payment marking is deliberately disabled until a real payment provider is integrated; only cash is accepted by the current handler.
- Manual discount rejects amounts above subtotal and prevents changes after payment/completion/cancellation.

These controls are valuable but do not repair the missing host-to-membership check in core context creation (11.18), nor do they establish role-level permission for every staff action.

#### B) Critical findings: public access and data disclosure

| Route | Current behavior | Risk / required control |
|---|---|---|
| `menu.list` | Public query reads all MenuItem rows without a shop/active/public filter. | Cross-tenant catalog disclosure and possible inactive/draft menu exposure. Resolve tenant from verified domain/QR token and filter by shop plus published/active state. |
| `dineIn.status` | Public query accepts an order ID and returns status, payment status, table, total and creation time. | An order ID is a locator, not proof of customer ownership. Require a signed opaque tracking token or verified customer/session; return only minimal status. |
| `receipt.byOrder` | Public query accepts order ID and returns item lines, prices, total, table/address and customer name/phone. | P0 personal and commercial data disclosure. Require a signed receipt token or authenticated same-shop/customer ownership; redact customer phone/address where not essential. |
| `pulse` | Any authenticated user can read global counts for tickets, pending/today orders and low stock; SQL has no shop predicate. | Cross-tenant operational intelligence disclosure. Require a staff permission and apply shopId to all counts and raw SQL. |
| `spaces.list` | Public query reads all CourtyardSpace rows; table has no tenant predicate in this route. | Shared/global content contract is ambiguous. If spaces are tenant-specific, bind to trusted tenant; otherwise explicitly model them as platform-wide public content. |
| `ratings.submit/summary/latest` | Public submit accepts arbitrary targetType/targetId; summary/latest are global target queries. | Target IDs are not resolved to a tenant or verified entity; ratings can be attached to unrelated targets and cross-tenant aggregates may be exposed. Resolve target ownership and apply moderation/tenant scope. |

#### C) Public customer flows: identity and tenant binding gaps

- `dineIn.submit` safely derives a single shop from the selected menu items, but does not validate that an optional `tableId` exists, is active, and belongs to that same shop. A guest can submit against an arbitrary table identifier. Validate table ownership and dine-in availability inside the order transaction.
- Dine-in rate limiting uses an in-memory Map keyed by IP. It resets per process and is not shared across instances; it is not a reliable abuse-control boundary in a horizontally scaled SaaS deployment. Move to a shared rate limiter and add abuse monitoring.
- Loyalty `register/status/earn/spin`, coupon listing/application and VIP status remain phone-based/global, with client-provided orderId/amount and no verified same-shop paid-order ownership. These are covered in detail in 11.17 and remain P0.
- Public support `create/myTickets/reply/rate` has no verified customer identity or ticket ownership proof. The public reply endpoint lets the caller choose `author: STAFF`; remove client control of author and separate authenticated staff replies from customer replies. Ticket rating must require a verified ticket-owner capability.
- Public support ticket creation accepts optional phone/name/orderRef but does not bind ticket to a trusted tenant or verify the referenced order. Add shopId, customer identity and optional validated order relation.

#### D) Staff and administrative scope: P0 privilege escalation / cross-tenant control

- `staff.list/customers/loginAudit/activity` query users, customer accounts and login records globally; no shop membership predicate is applied.
- `staff.create` accepts role values including `ADMIN` and `SUPER_ADMIN` from the request and creates a user without binding it to the caller's shop membership. A manager with MANAGE_USERS may therefore be able to create a platform-level role unless a separate global guard exists outside this router. Remove ADMIN/SUPER_ADMIN from tenant staff creation; reserve platform roles for a separate, audited platform-admin workflow.
- `staff.resetPassword/update/remove/setAccess/setActive` load or mutate target users by userId alone. They do not prove the target belongs to the caller's tenant or that the caller may manage that target role. Add target membership checks and role hierarchy checks to every operation.
- `staff.remove` can delete any target user that is not a shop owner; the last-manager check is global, not tenant-specific. Replace hard delete with a tenant-scoped deactivation workflow and block cross-tenant or privileged-target changes.
- `staff.customers` and activity/login audit routes expose global customer and staff activity. Apply tenant scope and explicit customer-data/audit permissions; platform-wide reporting must use separate platform permissions and audit.
- `MANAGE_USERS` itself is a broad permission. It does not distinguish staff read, invite/create, password reset, role assignment, deactivation, audit viewing or customer-data access.

#### E) Warehouse operations: unscoped reads and resource mutations

- `warehouse.overview` reads Stock with related Ingredient/Warehouse, movement logs and warehouses without any shopId filter; it can expose stock and movement history across tenants.
- `warehouse.ingredients` similarly reads ingredients and warehouses globally.
- `warehouse.move` uses ingredientId + warehouseId without verifying both resources belong to `ctx.user.shopId`; an existing Stock row can be incremented/decremented without a tenant predicate. New stock and movement records use `ctx.user.shopId ?? 'aram-main'`, which reintroduces a legacy fallback tenant instead of rejecting a missing tenant.
- The movement sign logic treats every type except IN as a negative movement; TRANSFER is not modeled as an atomic source+destination transfer, and WASTE/OUT/TRANSFER share the same arithmetic. This is an inventory integrity issue in addition to authorization.
- `INV_GATE` checks a section assignment, not a warehouse permission or membership in the specific warehouse. Use a dedicated inventory permission plus an explicit warehouseIds assignment check and tenant ownership validation.

#### F) POS / kitchen role controls and remaining operational risks

- `OPS_STAFF` is defined but is not used by the inspected route groups. `KITCHEN_GATE`, `POS_GATE` and `INV_GATE` rely on section membership and exclude CUSTOMER, but do not enforce action-specific permissions.
- Kitchen users with the kitchen section can call both advance and cancel. Cancel is a consequential order mutation and should have a dedicated cancel permission, reason requirement, and policy for paid/started orders.
- POS section access covers create, mark-paid, manual discount, finalize, shift open and shift close. These should be separate capabilities; in particular discount and shift close require stronger permissions and audit/reconciliation controls than ordinary POS access.
- `shiftClose` checks the shift belongs to the cashier, which is good; however it does not calculate/reconcile all cash movements in this route and does not create a closing reconciliation record. Continue with the financial workflow audit before treating shift close as production-complete.
- `menu.adminList/setPriceUnit` use MANAGE_USERS rather than catalog/price-management permissions. The item lookup is shop-scoped, but the permission is semantically over-broad.

#### G) Priority remediation register

**P0 — block multi-tenant production**
1. Secure public order tracking and receipt endpoints with signed capabilities or authenticated same-customer ownership; do not authorize by orderId alone.
2. Tenant-scope `pulse`, warehouse overview/ingredients/move, staff/customer/audit endpoints and every public catalog/space/rating query according to an explicit public-data contract.
3. Enforce tenant membership for every staff target user; prevent tenant managers from creating ADMIN/SUPER_ADMIN or modifying/deleting users outside their tenant.
4. Remove the public `author=STAFF` input and require staff authentication + support permission for staff replies/resolution.
5. Validate tableId against the derived shop on public dine-in submission.
6. Remove `aram-main` tenant fallback from warehouse writes; fail closed if shopId is missing.
7. Replace phone/orderId/client subtotal loyalty and coupon trust with verified identity, server-calculated order totals, same-shop paid/completed order checks and atomic idempotency (see 11.17).

**P1 — domain permission model and integrity**
- Replace section-only gates with domain permissions for kitchen view/advance/cancel; POS order create, cash settlement, discount, finalize, shift open/close; inventory read/adjust/transfer; staff read/create/reset/role-change/deactivate; support read/reply/resolve; catalog read/price change.
- Add a dedicated platform-admin workflow for global staff, global customer and global audit operations.
- Implement warehouse transfer as one atomic transaction with source/destination validation, balanced movement records and idempotency.
- Use shared rate limiting for public order creation and customer-facing write endpoints.
- Ensure all public catalog and rating queries have tenant and publication/moderation filters.

**P2 — tests and observability**
- Add two-tenant integration tests for menu, order tracking, receipt, pulse, warehouse reads/writes, staff management, support tickets and rating targets.
- Add role-negative tests for CASHIER, KITCHEN, WAITER, INVENTORY_MANAGER, MANAGER, SUPPORT, ADMIN and SUPER_ADMIN.
- Add audit assertions for every sensitive mutation, including actor, tenant, target, reason and request correlation ID.
- Add concurrency/retry tests for cash settlement, discount, order state transitions, warehouse movements and rate-limit behavior.

#### H) Scope and next audit work

This inspection found multiple high-risk routes in the ARAM router, but did not change production code. POS and kitchen tenant filters are materially better than several global administrative/public routes; they still need action-specific permission enforcement. Next, inspect the seed files, environment/configuration, migration history and all remaining UI adapters for demo/local fallbacks, then consolidate the final Phase 00 gap matrix. Do not start new product feature implementation until that inventory is complete.


### 11.20 Seed, environment, test-surface and UI demo-data audit

Audit baseline: `a5bbdf2443bda516f3cb8f6a1fe798ecadcead62`. Inspected the tracked root seed, environment example, local Compose file, root/database package scripts, Vitest configuration, Next config, relevant UI adapters and the POS/kitchen/shift/admin entry components. This is a repository inspection only; no environment secret values or production data were accessed.

#### A) Seed data and migration safety

- Root `seed.ts` creates fixed IDs for a unit of measure, chicken ingredient, menu item and recipe. It includes a literal `shopId: "seed-shop-id"` for Ingredient, while the MenuItem creation omits shopId; the recipe is attached by menuItemId. This does not form a coherent tenant-owned demo dataset and can fail FK/tenant invariants or create globally visible legacy records depending on schema constraints.
- Seed upserts use empty `update: {}`, so rerunning does not reconcile changed seed values or repair an existing partial dataset.
- Root package scripts and `packages/database/package.json` do not expose a documented seed command. No explicit `prisma.seed` configuration was found in the inspected package manifests. Confirm whether the root seed is intentionally dormant; do not wire it into production migration/deploy automatically.
- The root seed uses production-shaped Prisma models and stable IDs but does not check an explicit development/test environment. If executed against the wrong DATABASE_URL, it can write into the wrong database. Add a fail-closed environment guard, require an explicit opt-in flag and tenant fixture, and separate development/test seeds from production bootstrap.
- Global UOM seed may be valid shared reference data, but its global ownership and lifecycle should be explicit; tenant-owned Ingredient/MenuItem/Recipe rows must be created under one real fixture Shop and linked consistently.

#### B) Environment and local runtime

- The tracked `.env.local-runtime.example` explicitly labels its values local-only and uses loopback-bound PostgreSQL/Redis ports from `docker-compose.local-runtime.yml`. This is a useful local safety baseline.
- The example contains a static development JWT secret and database password. These are acceptable only as disposable local examples; never reuse them in shared environments. Startup should reject known example/default values outside development.
- Compose publishes PostgreSQL and Redis only on `127.0.0.1`, with health checks and persistent named volumes. This reduces accidental network exposure for the local profile.
- `.gitignore` excludes `.env` and `.env.local`; the tree scan found the local-runtime example but no tracked real `.env` file, private key or PEM credential. This is not a proof that no secret has ever appeared in Git history or in external deployment settings; run secret scanning/history review before release.
- The local Compose profile is not a production deployment specification: no production TLS/reverse proxy, backups/restore, secret manager, resource limits, network segmentation, monitoring or disaster-recovery policy is defined here.
- Root `dev` starts the web process on `0.0.0.0`; `dev:local` binds to loopback. Keep the distinction documented and do not expose the generic development server directly to the public internet.

#### C) Test coverage and CI blind spots

- `vitest.config.ts` includes only `modules/**/__tests__/**/*.test.ts`; app/UI tests, route-level integration tests and end-to-end browser tests are not included by the default `pnpm test` command.
- Current CI runs dependency install, Prisma generate, clean PostgreSQL migrations, TypeScript typecheck and Vitest unit tests. It does not run Next production build, lint, browser tests, live Redis worker integration or multi-tenant HTTP/tRPC integration suites.
- Root script `lint` uses `next lint` while the repository uses Next 16; verify compatibility and replace with the supported ESLint command/config as a separate task rather than assuming lint currently runs.
- The seed, environment and UI findings below are not covered by the current CI test surface. Add CI checks for seed environment guards, no-demo production mode, tenant fixtures and the build/lint commands.

#### D) UI adapters and visible demo/local state

| UI area | Current implementation observed | Production readiness |
|---|---|---|
| Home menu | `useMenuItems` requests `aram.menu.list` but initializes from `MENU_ITEMS`; on error it silently retains local demo data. | Must show loading/error and explicit LIVE/DEMO state; never silently present fallback catalog as live. |
| POS | `PosView` unconditionally calls `seedDemoSessions` and `seedDemoHolds` after mount. POS order store contains demo seed data and mock audit badges. | Demo fixtures are part of normal component startup; disable behind explicit demo/dev flag and isolate from live order state. |
| Kitchen | Kitchen store contains demo tickets and the board exposes a simulate/refresh action; server board polling silently tolerates errors. | Add source state and separate simulation controls; on server failure do not make mock tickets look live. |
| Shifts | `ShiftsView` unconditionally calls `seedDemoShifts`; local open/close/reconciliation state is used by the visible shift screen. | Must use live shift APIs as the sole production source and block local-only close confirmations from appearing authoritative. |
| Admin dashboard | `AdminView` calls `seedAdminDemo`; its KPIs derive from local POS/session/hold stores and purchase data is documented as mock seed. | Revenue, margin, purchase and order KPIs must be hidden or clearly labeled DEMO until backed by tenant-scoped server queries. |
| Orders | Guest order store persists in localStorage and tracking timers can be accelerated with a demo query parameter. | Keep simulation explicit and prevent local status from being confused with authoritative server order state. |
| Receipt | API tries live `aram.receipt.byOrder`, then silently falls back to local order history; data type has LIVE/LOCAL source but UI source indicator needs confirmation. | Require visible source and avoid presenting locally synthesized tax/amount-unit values as a fiscal receipt. |
| Reservation | `useSpaces` starts with curated local defaults and fetches server rows afterward; reservation holds remain a local mock store. | Clearly separate public descriptive defaults from real reservations; do not represent local holds as confirmed bookings. |
| Club | LocalStorage member/spin/coupon fallbacks; demo coupon can return success-like discount when server fails; ratings may show local demo data. | Must fail closed for reward, discount and points; no client-only success on production checkout. |
| Support | On API failure, tickets are stored locally; live and local tickets are combined in the returned list. | Label local drafts distinctly; do not claim a ticket has reached support until server acknowledges it. |
| Warehouse | UI adapter calls live overview/ingredients and movement endpoints; backend tenant/warehouse scope gaps are recorded in 11.19. | Do not enable live inventory actions until server scope and movement integrity are fixed. |
| Accounting | Main view uses real finance tRPC queries/mutations and surfaces query/mutation errors; no equivalent demo fallback was found in the inspected view. | Stronger source posture; still depends on finance authorization and lifecycle gaps from 11.15/11.18. |

#### E) Recommended production data-source contract

1. Every data adapter must expose an explicit source state: `LIVE`, `DEMO`, `LOCAL_DRAFT`, `OFFLINE_CACHED` or `ERROR`; source must be visible wherever the user could make an operational or financial decision.
2. Demo data may only load when an explicit development/demo configuration is enabled by the server, not merely because a request failed.
3. Production mutations for payment, discount, stock movement, order completion, shift close, loyalty, coupon and support submission must fail closed when the server is unavailable. Local draft is allowed only for explicitly offline-safe workflows and must remain unconfirmed until server reconciliation.
4. Financial and inventory dashboards must never compute business KPIs from demo stores or local browser state. Empty/unknown is safer than fabricated precision.
5. The production tenant identity must be resolved by trusted server context; client localStorage, phone number, route params and browser-only state are not tenant authorization.

#### F) Phase 00 remaining checklist update

Completed:
- Full static inspection of the ARAM router and high-risk public/admin/warehouse paths (11.19).
- Root seed, local environment example, Compose profile, package scripts, test include pattern and Next config inspected.
- Main operational UI adapters for Home, POS, Kitchen, Shifts, Admin, Orders, Receipt, Reservation, Club, Support, Warehouse and Accounting inspected for live/demo/local behavior.

Still outstanding:
- Inspect all remaining page-level UI routes and adapters not included in the targeted sample, including auth/session, customer cart/checkout, delivery, reservation write flow, printing, staff settings and reports.
- Inspect every Prisma migration and seed/bootstrap entrypoint for tenant ownership, destructive behavior and production guards.
- Verify deployment secrets policy, backups, restore drills, TLS, logging/monitoring and production runtime topology; repository templates alone cannot prove deployment safety.
- Add a complete UI route × data source × permission × tenant matrix and finalize the product capability matrix.
- Run or add build/lint and targeted integration tests; current CI success does not cover these areas.

No production code, database schema, credentials or seed execution were changed by this audit. Continue Phase 00 inventory before feature implementation.


### 11.21 Prisma migration history, tenant constraints and schema compatibility audit

Audit baseline: `fc0c3226cdc0059d896353552f06ddac8ac0d48b`. Inspected all 24 tracked `packages/database/prisma/migrations/*/migration.sql` files in chronological order, `packages/database/prisma/schema.prisma`, and `packages/database/prisma/migrations/migration_lock.toml`. No database was modified by this inspection.

#### A) Migration inventory and execution posture

- The migration history contains 24 files: the initial schema, the reservation overlap constraint, accounting foundation, payments foundation, financial-account defaults, order currency guard, explicit amount-unit additions, refund allocations, accounting mappings, sales returns/tax snapshots/receipts, catalog identity, recipe revisions, inventory deduction/idempotency/snapshots, and branch assignment to warehouse/order/voucher.
- The migration lock declares `provider = "postgresql"`; this agrees with the Prisma datasource and PostgreSQL-specific SQL used by the migrations.
- The migrations are predominantly additive. The inspected SQL contains no `DROP TABLE`, `DROP COLUMN`, `UPDATE` or `DELETE` data rewrite, and no `SET NOT NULL` operation. The one explicit `DROP` is a guarded `DROP CONSTRAINT IF EXISTS reservation_overlap_exclude` before recreating that exclusion constraint.
- Several migrations deliberately preserve uncertainty: legacy Order currency, menu/order/shift/payment/voucher amount units, order-item tax snapshots, recipe revision pointers and inventory deduction snapshots remain NULL where historical evidence is unavailable. This is safer than silently assigning a guessed unit or fabricated history.
- There are no general-purpose down migrations or rollback scripts. Prisma migrations should be treated as forward-only; operational recovery requires a tested backup/restore or a separately reviewed corrective migration.
- DDL is not universally rerunnable: most migrations use unguarded CREATE TYPE/TABLE/INDEX and ADD COLUMN/CONSTRAINT statements. This is normal for Prisma's one-time migration ledger, but operators must not rerun SQL manually after a partial deployment without checking `_prisma_migrations` and actual catalog state.
- Indexes are generally created without `CONCURRENTLY`; several ALTER TABLE statements acquire PostgreSQL locks. The current schema is modest, but production rollout needs table-size/lock-duration review, maintenance windows where appropriate, and a migration timeout/rollback plan.
- `btree_gist` is installed with `CREATE EXTENSION IF NOT EXISTS`. Deployment roles therefore need the required extension privilege or the extension must be provisioned by infrastructure before migration.

#### B) Positive database controls observed

1. Accounting settings, branches, fiscal years/periods, voucher sequences, financial accounts, payments, refunds, settlements and treasury movements use non-null shopId for newly introduced tenant-owned records and RESTRICT deletion from Shop.
2. FiscalPeriod → FiscalYear and VoucherSequence → FiscalPeriod use composite shop-aware foreign keys. Branch assignment to Warehouse, Order and JournalVoucher also uses composite (shopId, branchId) → Branch(shopId, id) references.
3. Payments introduce multiple tenant-aware composite foreign keys, including PaymentAttempt → Payment, Refund → Payment, PaymentAllocation → Order, RefundAllocation → Refund/PaymentAllocation, and SettlementLine/TreasuryMovement → their tenant-owned parents/accounts.
4. SalesReturn is linked to Order using (shopId, orderId); SalesReturnLine links to its parent return using shopId + returnId + orderId and to OrderItem using orderId + orderItemId. These are valuable integrity constraints beyond application-only checks.
5. The migration history adds idempotency keys and positive-amount/check constraints to payment/refund/treasury entities, a one-source constraint to SettlementLine, non-overlapping fiscal date ranges, and an active-default uniqueness rule for financial accounts.
6. Warehouse/Order/JournalVoucher branch fields are nullable, preserving legacy rows while preventing a newly assigned branch from belonging to another shop.

#### C) P0/P1 tenant-integrity and immutability gaps

1. **JournalVoucher → FiscalPeriod:** the migration adds a simple `fiscalPeriodId` FK, not a composite (shopId, fiscalPeriodId) FK. A voucher can therefore be linked at database level to another shop's period if a writer bypasses service checks.
2. **LedgerEntry → JournalVoucher/ChartOfAccount:** LedgerEntry carries no shopId and both FKs are simple IDs. The database does not guarantee that its voucher and account belong to the same tenant. This aligns with the gap already recorded in 11.15 and should be treated as P0 for a multi-tenant ledger.
3. **FinancialAccount → ChartOfAccount and Payment → FinancialAccount:** the SQL adds both simple Prisma-compatible FKs and additional composite tenant-aware FKs. The Prisma schema models the simple relations but does not model those extra composite constraints. They protect the live database, but a future Prisma migration diff may report drift or attempt to remove/recreate constraints; establish an explicit policy and verify every generated migration before applying it.
4. **SettlementLine → Settlement/Payment/Refund and TreasuryMovement → FinancialAccount:** the same pattern exists: extra composite SQL constraints strengthen tenant isolation, while the Prisma relation declarations still show simple-ID relations. Confirm generated migration behavior and keep a schema-to-database constraint test.
5. **InventoryDeduction:** it stores shopId and orderId, but its only order-line FK is `orderItemId → OrderItem(id)`; there is no FK for orderId and no composite constraint tying shopId/orderId/orderItemId to the same Order. A direct writer could create a mismatched lineage record. Add a tenant-aware relational design or database-level validation after checking legacy data.
6. **InventoryDeductionLine:** deduction, revision ingredient and ingredient references are simple IDs. The database does not independently prove that the ingredient/revision ingredient belongs to the deduction's shop or selected recipe revision.
7. **OrderItem catalog identity:** menuItemId and productVariantId use simple ID FKs. The database does not ensure the selected menu item/variant belongs to the same shop as the parent Order. Existing service checks are useful but not a substitute for an enforceable relational contract.
8. **Recipe revision immutability:** the migration describes append-only recipe revision storage, but it does not add a database trigger preventing UPDATE/DELETE on RecipeRevision or RecipeRevisionIngredient. The immutable behavior is therefore not guaranteed by this migration itself. Either enforce it at database level (with a deliberate correction for legitimate retention/maintenance) or document and test the application-only boundary.
9. **Inventory snapshot immutability:** triggers reject UPDATE/DELETE on InventoryDeduction and InventoryDeductionLine, which is a strong audit safeguard. They do not define a TRUNCATE guard; production DB roles must not have table-owner/superuser privileges, and the threat model should state this limitation. The trigger also intentionally makes FK cascade deletion of deduction lines fail; verify that no cleanup process expects parent deletion.
10. **Reservation overlap:** the exclusion constraint is based on tableId and tsrange(startTime,endTime), not shopId. It prevents overlaps for a reused tableId across tenants as well as within a tenant; confirm table IDs are globally unique and add a same-shop relational ownership check for Reservation.tableId. The migration does not add a startTime < endTime check.
11. **Legacy/global uniqueness:** the initial schema keeps some global unique keys, including JournalVoucher.voucherNo, PurchaseInvoice.invoiceNumber and User.email. ChartOfAccount and Customer use shopId composite unique keys, but nullable legacy shopId permits multiple NULL-key rows under PostgreSQL NULL semantics. Decide explicitly which records are platform-global versus tenant-owned before tightening these contracts.
12. **Provider reference uniqueness:** PaymentAttempt(provider, providerReference) and Refund(providerReference) are global unique indexes rather than tenant-scoped/provider-normalized keys. Confirm the provider guarantees global uniqueness and namespace behavior; otherwise scope/normalize these constraints to avoid unrelated tenant/provider collisions.

#### D) Amount units, defaults and data preservation

- AmountUnit is introduced as RIAL/TOMAN and added as nullable fields to ShopAccountingSettings, MenuItem, Order, Shift, Payment, PaymentAllocation, Refund, TreasuryMovement and JournalVoucher. Existing rows are intentionally not backfilled.
- Order.currencyCode is nullable and explicitly left unset for legacy rows; SalesReturn requires currencyCode and AmountUnit for new return records. Do not infer either from UI formatting or old defaults.
- Payment/Refund and other exact monetary columns use NUMERIC/DECIMAL with positive-value checks where applicable. The migration history does not silently convert legacy DECIMAL values or change their interpretation.
- Accounting defaults such as IRR, Asia/Tehran, JALALI and HALF_UP are defaults for newly created settings, not evidence that every legacy row has those semantics.
- The audit found no migration data rewrite or fallback to `aram-main`; the known `aram-main` fallback is an application/router concern already documented in 11.19, not a migration backfill.
- No migration makes the legacy nullable tenant fields (for example Order.shopId, JournalVoucher.shopId, ChartOfAccount.shopId, Reservation.shopId or Shift.shopId) non-null. That avoids a destructive blanket assignment, but means these legacy/global-capable models still need an explicit tenant ownership and backfill policy.

#### E) Schema compatibility and release checks

- The PostgreSQL migration lock and datasource provider agree. The current CI run for this exact audit baseline successfully executes the clean-database migration workflow, Prisma generation, typecheck and unit tests; this proves clean-install compatibility for the tested commit, not zero-downtime safety, production data compatibility or cross-tenant correctness.
- Several SQL-only composite constraints are intentionally stronger than the visible Prisma relation declarations. Add a repeatable catalog-level assertion test for these constraints and inspect `prisma migrate diff` output before every future migration; do not blindly apply a generated diff that drops these extra protections.
- Verify that every SQL check, partial unique index, exclusion constraint, trigger and function remains present after a clean install and after a representative upgrade from a populated prior schema.
- Validate migration behavior on a copy of representative legacy data, including NULL tenant IDs, NULL amount units, old global voucher numbers, duplicated candidate stock rows and historical reservations.
- Add a deployment preflight that checks PostgreSQL version, btree_gist availability/privilege, migration lock/provider, pending migration count, database backup freshness and available disk/lock budget.

#### F) Prioritized remediation

**P0 — before production multi-tenant accounting/inventory**
- Add same-shop database integrity for JournalVoucher–FiscalPeriod and LedgerEntry–Voucher–ChartOfAccount.
- Add a database-enforced tenant/order/order-item lineage for InventoryDeduction and tenant-consistent lineage for InventoryDeductionLine.
- Enforce same-shop ownership for OrderItem menu/variant identity, either by a relational schema change or a rigorously tested trigger/constraint design.
- Resolve Reservation table ownership and overlap scope; add a valid time-range constraint.
- Add PostgreSQL integration tests that attempt cross-tenant references for every critical relationship and assert database rejection.

**P1 — before expanding operational workflows**
- Reconcile SQL-only composite constraints with Prisma schema/migration-diff policy, and add drift tests.
- Decide whether RecipeRevision is truly immutable; enforce append-only semantics if that is the intended invariant.
- Review global uniqueness for voucher numbers, purchase invoice numbers and provider references; define tenant/platform namespace deliberately.
- Test trigger behavior, including cascades and privileged maintenance operations.
- Define legacy NULL shopId/currency/amount-unit remediation without guessing historical facts.

**P2 — operational hardening**
- Test lock duration and migration execution against production-sized copies; review non-concurrent index builds and extension provisioning.
- Create documented backup/restore and failed-migration recovery procedures; do not rely on manual reruns.
- Add pre-deploy and post-deploy catalog checks for constraints, indexes, triggers and extension presence.

#### G) Phase 00 checklist update

Completed:
- All 24 migration SQL files inspected in chronological order.
- Prisma schema and PostgreSQL migration lock inspected.
- Destructive operations, data rewrites, nullable-to-non-null changes, tenant-aware FKs, unique indexes, defaults/backfills, extension requirements and trigger behavior reviewed.
- Migration findings and P0/P1/P2 remediation list consolidated here.

Still outstanding:
- Inspect remaining UI routes/adapters (auth/session, cart/checkout, delivery, reservation writes, printing, staff settings and reports).
- Inspect all remaining seed/bootstrap paths and add a safe execution contract.
- Verify deployment secret handling, TLS, backups/restore, monitoring and runtime topology.
- Build the final route × data source × permission × tenant matrix and capability gap matrix.
- Run targeted PostgreSQL integration tests for tenant FK rejection, migration upgrade from representative legacy data, trigger immutability and migration lock behavior.
- Run or add production build/lint and UI/E2E coverage not present in the current CI workflow.

**Phase 00 remains open.** No production schema or application code was changed by this migration audit; only this roadmap document is being updated. Do not resume product feature implementation until the remaining inventory and release-readiness evidence are complete.


### 11.22 Remaining UI routes and adapters: auth/session, checkout, delivery, reservation, print and staff

Audit baseline: `cdefce0643cbfd48397b9471f8eff6c303638c62`. Inspected the remaining route guards/session transport, customer cart/checkout/order history, GPS address adapter, dine-in holds and table registry, reservation booking sheet, staff API adapter/view, print gallery, delivery rating, accounting/dashboard/print page entrypoints and admin analytics data. This was a static source review; no live customer data or production mutation was performed.

#### A) Authentication and route protection

1. The auth transport stores the token through `tokenStore`, hydrates the user through `auth.me`, clears an unauthorized token and models checking/authenticated/guest states. Login and registration both fetch the full session after receiving a token.
2. On session bootstrap, every error from `fetchSessionUser` is caught and converted to guest. This fails closed for UI access, but conflates network outage/server failure with a genuinely absent/expired session and provides no retry state.
3. Logout has a state synchronization edge case: `authApi.logout` clears the token in `finally`, but rethrows a network error; `useSession.logout` calls `setState(guest)` only after that promise resolves. A failed revoke can therefore leave the in-memory session and `aram_role` cookie appearing authenticated after the token has been cleared.
4. `aram_role` is a JavaScript-writable cookie, and middleware trusts its value to decide whether a staff page is allowed. A user can forge this cookie to bypass the middleware's role-based page redirect. This cookie must be treated as a navigation hint only, never as authorization; every protected data read and mutation must validate the signed server session and permission independently.
5. The route-role map includes `/accounting`, but the middleware matcher omits it. The accounting page currently wraps its content in StaffGate, so there is a client-side session/role check, but it does not receive the middleware hard redirect.
6. `/print/tables` is not in the middleware matcher and its page does not wrap PrintGallery in StaffGate. The page exposes QR/barcode identifiers for all configured physical tables; decide whether this is intentionally public or should be staff-only.
7. StaffGate is a client-side UX layer. It is not a substitute for server-side authorization. Confirm all page data is fetched through protected procedures and that no sensitive server-rendered payload is emitted before the gate runs.

#### B) Customer cart, checkout and order tracking

1. The cart is an in-memory browser store; it is not persisted or synchronized with a server cart. Its item names, images and prices are client state and must never be treated as authoritative order values.
2. Checkout currently invokes `aram.dineIn.submit` for both dine-in and delivery. The call passes tableId only for dine-in and sends no delivery address/coordinates, delivery mode or guest-count context. The response is used only for orderId.
3. Every checkout API error is swallowed and the UI still creates a local order through `placeOrder`, clears the cart and displays the successful completion screen. This makes an offline or rejected request look like a confirmed order. The local order total is calculated from client-side cart prices; selected online/POS payment method is stored locally, not confirmed by the Payments module.
4. No Payment intent/capture is created from this checkout flow. The online and POS choices are presented to the customer, but the inspected path does not connect them to a real provider or a verified terminal transaction. The confirmation text must not imply payment or server acceptance.
5. The order history and tracker are based on `shop_orders` in localStorage. Tracking milestones are generated from elapsed time, not kitchen/order status events. The `?fast=1` query parameter accelerates this simulated journey. This is a demo tracker, not live order tracking.
6. The checkout async handler has no visible in-flight guard in the inspected implementation. Add a server idempotency key and client busy/duplicate-submit protection before enabling real order placement.
7. The GPS address flow requests browser permission, then sends exact coordinates to the public Nominatim reverse-geocoding endpoint from the browser. Disclose this third-party coordinate transfer, respect provider usage policy/rate limits, and consider a controlled server proxy. A manual address remains unverified until delivery coverage/address validation exists.

#### C) Reservation and dine-in holds

1. `SpaceSheet.confirmReservation` only calls the in-memory `createHold` registry. It does not call a reservation API or persist the booking to the database. The UI then displays a success confirmation and a hold expiry.
2. `ReserveView` unconditionally calls `seedDemoHolds`, which inserts sample guest names/phone fragments and fake active holds. The displayed occupied/available state can therefore be fictional.
3. The selected guest count is only UI state; it is not passed to `createHold` or persisted. The selected time slot is converted into a local timestamp, and the deposit is shown as a note but no payment/deposit transaction is performed.
4. `useSpaces` starts with curated local geometry/content and silently keeps it when the API fails. Server rows only override known local IDs; this is acceptable as a presentation fallback only if availability and booking state are separately server-authoritative and visibly labeled.
5. Phone input is not normalized/validated in the booking sheet. Add server-side validation, availability locking, expiry semantics, idempotency, rate limits and same-shop ownership before calling this a bookable reservation feature.

#### D) Staff, print and reporting surfaces

1. The staff adapter calls live tRPC endpoints and does not synthesize staff records on failure; it maps authorization and offline failures to explicit access states. This is a better source posture than several customer-facing adapters.
2. The staff view requests staff, login audit and customer lists together. Backend global tenant-scope concerns for staff/customer/audit endpoints are already recorded in 11.19; UI-side hiding cannot repair those server boundaries.
3. The print gallery generates QR and CODE128 assets from the static `DINE_IN_TABLES` registry. It is a useful print utility, but does not prove that the corresponding table IDs are active, tenant-owned or backed by live availability.
4. No dedicated reports route/module is present in the inspected `app/` route tree. Admin analytics still derive figures from POS/session/hold browser stores and hard-coded mock purchases (as already recorded in 11.20). Do not present these as accounting or management reports.
5. The inspected delivery path has GPS/manual address capture but no complete delivery service adapter for service area, delivery fee, courier assignment, status events or proof of delivery. The backend delivery permission/config gaps remain in 11.18/11.19.

#### E) Priority remediation

**P0 — before customer-facing production checkout/reservations**
- Remove the success-like local fallback after a failed order submission. A failed server request must show a retryable error or an explicitly labeled local draft; it must never become a confirmed order.
- Separate dine-in and delivery create-order contracts. Send validated server-owned menu identifiers/quantities and the appropriate table or delivery data; calculate price/tax/discount exclusively on the server.
- Connect checkout to Payment intent and verified capture/provider callbacks, or keep unsupported payment choices disabled and accurately labeled.
- Replace local-only order tracking with server-authoritative status events; retain simulation only behind an explicit demo flag.
- Replace in-memory reservation holds and seeded demo guests with a tenant-scoped reservation API and database-backed availability/expiry/duplicate protection.
- Treat `aram_role` as a non-authoritative hint; enforce server session + shop membership + permission on every protected endpoint. Add tests proving a forged role cookie cannot access protected data.
- Decide and enforce whether print QR/barcode pages are public or staff-only.

**P1 — correctness and privacy**
- Fix logout state synchronization on revoke/network failure and distinguish session expiry from temporary API outage during bootstrap.
- Add checkout in-flight state, idempotency, retry-safe confirmation and server reconciliation before clearing the cart.
- Disclose third-party reverse geocoding and enforce Nominatim usage/rate policies; validate delivery coverage and address completeness server-side.
- Persist reservation guest count, selected slot, deposit status and contact details with explicit consent/retention rules.
- Add an explicit LIVE/DEMO/LOCAL_DRAFT/ERROR indicator to every fallback-capable customer and staff surface.

**P2 — product completeness**
- Add a dedicated reports module with tenant-scoped server queries and accounting-backed figures.
- Complete delivery operations: zones, fees, ETA, dispatch, courier lifecycle and delivery proof.
- Add route-level UI tests for guest/staff roles, forged cookies, failed API requests, duplicate checkout, reservation concurrency and offline recovery.

#### F) Phase 00 checklist update

Completed:
- Static audit of auth transport, session lifecycle, route role map, middleware matcher and StaffGate.
- Static audit of cart, checkout, local order history/tracking, GPS address capture and delivery rating.
- Static audit of reservation space/booking flow, dine-in hold registry and print QR/barcode route.
- Static audit of staff data adapter/view, accounting/dashboard entrypoints and admin analytics source.

Still outstanding:
- Inspect any remaining UI adapters and route components not yet covered, then consolidate the full route × source × permission × tenant matrix.
- Inspect all remaining seed/bootstrap paths and document a safe development/test-only execution contract.
- Verify deployment secrets, TLS, backups/restore, monitoring and runtime topology.
- Add PostgreSQL cross-tenant integration tests, UI/E2E checkout/reservation tests, production build and lint.
- Finalize capability matrix and P0/P1/P2 implementation sequence; Phase 00 is not closed.

No production code, credentials, database records or external customer data were changed during this audit. Product feature implementation remains paused pending completion of Phase 00.


### 11.23 Seed/bootstrap safety, tenant fixtures and deployment-operability audit

Audit baseline: `176e014862c982374ca4255ee0407fcfad1ca781`. Inspected `seed.ts`, `seed-admin.ts`, `scripts/ops-3-seed.mts`, `scripts/seed-aram-demo.mts`, root and database package scripts, relevant Prisma model definitions, local Compose/environment example, CI workflow, deployment architecture blueprint and the repository tree for seed/backup/deploy artifacts. No seed was executed and no database was modified.

#### A) Root seed and Prisma integration

1. Root `seed.ts` creates fixed global UOM records, an Ingredient with `shopId = seed-shop-id`, a MenuItem without shopId and a Recipe without the now-required `shopId`. The seed does not create the referenced Shop or guarantee a consistent tenant graph. The Recipe create payload is incompatible with the current Prisma schema because Recipe.shopId is required; this path is expected to fail when it reaches recipe creation unless the schema/client differs from the inspected revision.
2. All upserts use `update: {}`; rerunning the seed does not reconcile changed fixture fields and can leave stale fixture data. Fixed IDs are not namespaced by environment or tenant.
3. Root `package.json` and `packages/database/package.json` do not expose a documented seed command, and the inspected manifests contain no `prisma.seed` configuration. The root seed therefore has no clear supported invocation/ownership contract.
4. No environment guard prevents a developer from pointing these scripts at a shared or production DATABASE_URL.

#### B) Admin and ARAM demo account seeds

1. `seed-admin.ts` creates/updates `admin@shop.local` with a hard-coded password `Admin@12345`, then prints the credential. This is a critical unsafe default if the script is run against any shared environment. The user is assigned SUPER_ADMIN and is linked as owner of `main.local`; no environment guard or secret injection is required.
2. `scripts/seed-aram-demo.mts` falls back to fixed admin/customer passwords when ADMIN_PASS/DEMO_PASS are absent. It upserts existing users by email while overwriting password and role (including setting the admin role), and prints the administrator mobile number. It creates global users and does not create or attach them to a tenant Shop membership in the inspected code.
3. These scripts are demo/bootstrap helpers, not safe production provisioning. Production first-admin creation must be a one-time, audited, invitation/secret-based process with forced credential rotation and no default password.
4. Demo identities and seeded contact details must be clearly separated from real customer records and must not be loaded in production.

#### C) Operational demo seed integrity

1. `scripts/ops-3-seed.mts` hardcodes `SHOP = 'aram-main'` but does not create or verify that Shop exists.
2. It creates/updates MenuItem rows without setting shopId, while Ingredient and Warehouse rows are assigned to `aram-main`. This yields a mixed global/tenant catalog and weakens tenant ownership assumptions.
3. It creates Recipe without the required Recipe.shopId and reads/writes RecipeIngredient using globally unique item/ingredient IDs. Against the inspected current Prisma schema, the Recipe create payload is incomplete and is expected to fail.
4. The seed uses global IDs such as m1, ing-rice and wh-kitchen; it can collide with real records or another tenant's fixtures. It updates stock quantities to fixed demo values, which could overwrite real inventory if pointed at a non-disposable database.
5. The demo order creation is guarded by a global `prisma.order.count() === 0`; one existing order in any tenant suppresses demo order creation for all shops. The guard is not tenant-specific and the multi-step script is not wrapped in a single transaction.
6. Recipe ingredient upserts do not consistently reconcile parent recipe ownership/relations; stock and order fixture creation should be rebuilt around a known tenant and branch fixture with deterministic, isolated IDs.

#### D) Local environment and deployment readiness

1. `.env.local-runtime.example` explicitly labels its PostgreSQL password and JWT secret local-only. Compose binds PostgreSQL and Redis to loopback, uses health checks and named volumes; this is a reasonable local development baseline, not a production topology.
2. The deployment offline-first document is an architecture blueprint and explicitly says it is not implemented. It does not constitute a deployable artifact, backup automation or a tested recovery procedure.
3. The repository tree contains no tracked production Dockerfile, production Compose/Kubernetes/Helm configuration, reverse-proxy/TLS configuration, backup/restore scripts or infrastructure-as-code deployment stack. This is an absence in the inspected tree, not proof that no external deployment environment exists.
4. The CI workflow provisions PostgreSQL and Redis, deploys migrations to a clean database, generates Prisma Client, typechecks and runs Vitest. It does not execute any seed script, production build, lint, browser/E2E test, populated-database migration upgrade or backup/restore test.
5. The CI run for the audit baseline `176e014862c982374ca4255ee0407fcfad1ca781` completed successfully: run `49963766666`, job `typecheck + test + migration`. This confirms the configured clean-database migration, typecheck and unit-test steps only; it does not validate seed scripts or deployment readiness.

#### E) Required remediation

**P0 — before any shared/prod database use**
- Disable/remove hard-coded admin credentials and fixed-password fallbacks; add strict environment guards that refuse production/shared DATABASE_URL values for demo seeds.
- Separate production bootstrap from demo data. Provision the first owner/admin through a one-time secure workflow, audit the action, force password rotation and never print secrets.
- Repair root seed tenant graph: create/find an explicit disposable Shop, attach all tenant-owned records to it, and satisfy current required Recipe.shopId. Verify every FK and tenant relation.
- Repair `ops-3-seed.mts`: require an explicit tenant ID, verify the Shop, use tenant-scoped unique fixture IDs, assign MenuItem/Recipe/Ingredient/Warehouse consistently, and refuse to modify existing non-demo inventory.
- Never allow demo seed to run against production or an unknown database. Add a positive opt-in flag and a database identity confirmation.

**P1 — before a team/shared staging environment**
- Add documented package scripts and Prisma seed configuration (or a single explicit seed runner) with separate `seed:reference`, `seed:demo`, and `bootstrap:admin` semantics.
- Make seeds deterministic, tenant-scoped, transaction-safe where possible, repeatable, and explicit about which fixture fields are updated. Add tests for first run, rerun, partial failure and two-tenant isolation.
- Remove hard-coded phone numbers and passwords from source; use clearly synthetic non-routable fixture values and secrets supplied through the environment only.
- Make operational fixture guards tenant-scoped rather than global counts; do not overwrite stock quantities on rerun unless the target is explicitly a disposable demo database.

**P2 — production operations**
- Define production deployment topology, supported OS/runtime, reverse proxy/TLS, secret manager, resource limits, health checks, logging and monitoring.
- Implement encrypted automated backups, retention policy, off-host copy and scheduled restore drills with documented RPO/RTO.
- Add a populated-database migration upgrade job and production-build/lint/E2E checks to CI; keep production secrets out of CI logs.
- Create release/preflight checklist: environment identity, migration status, backup freshness, schema compatibility, disk/lock budget and post-deploy health.

#### F) Phase 00 checklist update

Completed:
- Inspected all seed/bootstrap entrypoints found in the repository tree.
- Compared seed payloads against current Shop, Ingredient, MenuItem and Recipe schema requirements.
- Reviewed local-only environment and Compose boundaries.
- Reviewed deployment blueprint and searched repository tree for executable deploy/backup artifacts.
- Confirmed exact-baseline CI run and its actual job steps.

Still outstanding:
- Inspect any final UI/data adapters not yet covered and consolidate the route × source × permission × tenant matrix.
- Repair or replace unsafe/incompatible seed scripts, then add automated seed tests; do not run current scripts on a shared database.
- Decide production topology and implement deployment, secrets, TLS, backup/restore and monitoring.
- Add populated-data migration upgrade, production build, lint and UI/E2E tests.
- Finalize capability gap matrix and close Phase 00 only when each P0 item has an owner and testable acceptance criteria.

**Phase 00 remains open.** No seed was executed, no account was created, no production data was touched, and no deployment configuration was changed. The audit only updated this roadmap document.


### 11.24 Final UI route × data-source × backend × tenant/RBAC capability matrix

Audit baseline: `6a1ec9352e4290deaf6a2ce5bfc3bb1aa9d3f440`. The recursive Git tree was read at this exact commit (651 paths; 167 TypeScript/TSX files under `app/`). Route entrypoints and a targeted batch of remaining adapters/views were inspected, including admin, inventory, kitchen, login, shifts, staff, support, home menu, club, dine-in holds, receipt, orders, reservation, POS and cart address handling. This is a static source audit; no production requests, customer records or mutations were performed.

#### A) Consolidated capability matrix

Legend: **LIVE** = server-backed path exists; **DEMO** = seeded/mock source or success-like fallback; **LOCAL** = browser/in-memory state; **ERROR** = explicit failure/access state. “UI exists” does not mean production-ready.

| Area / route | UI capability | Data source | Backend/API | Tenant + RBAC posture | UI/E2E tests | Assessment / priority |
|---|---|---|---|---|---|---|
| Storefront / `/` | Menu, product details, content and navigation exist | LIVE menu request with silent local menu fallback; other content may be local | `aram.menu.list` | Public route; backend menu publication/tenant filtering must be enforced server-side; earlier audit found public menu listing without shop/active filters | No UI/E2E suite found | UI exists, incomplete; P0 distinguish live vs fallback and enforce published tenant catalog |
| Authentication / `/login` | Login/register/session/change-password/logout UI exists | LIVE session transport | `auth.login/register/me/logout/changePassword` | Cookie role hint is forgeable; middleware/StaffGate are UX guards, not authorization; host→shop membership gap remains P0 | No browser tests found | UI and API exist, incomplete; P0 server session + shop membership + permission |
| Dashboard / `/dashboard` | Staff workspace navigation exists | Navigation shell; links to module pages | No dedicated dashboard business API evidenced | Protected by StaffGate and middleware route policy; server APIs still own authorization | No UI/E2E tests found | UI exists, incomplete; P1 verify each destination and role matrix |
| Admin / `/admin` | Store settings, menu price-unit manager, spaces/orders/content and analytics views | LIVE settings/menu calls mixed with seeded/local KPIs and mock purchasing | Some `aram.*` procedures exist | StaffGate and route roles; sensitive operations must use granular server permission and tenant checks; known MANAGE_USERS overreach remains | No UI/E2E tests found | UI exists, incomplete; P0 remove demo KPIs from production, P1 domain RBAC |
| POS / `/pos` | Order list, entry, discounts, cash marking and finalization | LIVE polling API plus demo session/order seed in the wider view | `aram.pos.list/markPaid/discount/finalize` | Route role guard; earlier router audit found shop filters and transaction/audit controls on core mutations, but generic/broad permission scope remains | Unit coverage exists for server services; no browser suite | Core exists, incomplete; P0 reconcile demo state and enforce cashier-specific permissions |
| Kitchen / `/kitchen` | Live board, advance/cancel and manual refresh | LIVE polling every 10 seconds; silent request failure; legacy demo store/simulated-ticket path remains in module | `aram.kitchen.board/advance/cancel` | Route role guard; earlier audit found shop scoping and audit records for core actions; fine-grained kitchen permission remains incomplete | No UI/E2E tests found | Core exists, incomplete; P1 visible stale/offline/error state and eliminate production simulation |
| Shifts / `/shifts` | Open/close form, reconciliation preview and history UI | LOCAL in-memory store; `seedDemoShifts()` runs on mount | Shift service exists in backend, but inspected view does not call it | Route is allowed to all staff roles; actual open/close UI mutations do not reach backend; permission must be role-specific | Backend tests exist; no UI/E2E tests | UI exists, critical operational gap; P0 replace local mutations with tenant-scoped server calls and amount-unit-safe reconciliation |
| Inventory / `/inventory` | Stock overview, movements and IN/OUT/WASTE/TRANSFER form | LIVE tRPC; explicit NO_SESSION/FORBIDDEN/OFFLINE state | `aram.warehouse.overview/ingredients/move` | StaffGate + route roles; backend global-scope, warehouse ownership and atomic transfer gaps already found in 11.19 | Backend inventory tests exist; no UI/E2E tests | UI/API exist, incomplete; P0 tenant/warehouse isolation, P1 atomic transfer and granular permission |
| Staff / `/staff` | Staff, audit and customer administration UI | LIVE adapter with explicit access/error states | Staff, login-audit and customer procedures | Page guard exists; backend userId-only mutation and global list risks remain from 11.19 | No UI/E2E tests found | UI/API exist, incomplete; P0 tenant-scope every list/target and prevent role escalation |
| Support / `/support` | Public ticket creation, lookup by phone, replies and rating | LIVE API plus localStorage draft fallback; create failure returns `ok: true` and success-like message | `aram.support.create/myTickets/reply/rate` | Page is public; phone is a lookup credential, not strong identity proof. Must rate-limit, normalize/verify phone and scope ticket ownership on server | No UI/E2E tests found | UI/API exist, incomplete; P0 remove success-like fallback and protect ticket disclosure/replies |
| Club / `/club` | Member registration, points, spin, coupons and reviews | LIVE + LOCAL/DEMO fallback; demo membership awards points, demo spin/coupon/review paths can appear successful | `aram.club.*`, `aram.ratings.*` | Public/customer surface; phone-only identity and arbitrary rating target require server verification and tenant/resource scope | No UI/E2E tests found | UI/API exist, incomplete; P0 no demo rewards/coupons as real; secure member identity and coupon/order linkage |
| Reservation / `/reserve` | Space catalogue, booking sheet, guest count and deposit display | LIVE space metadata merged with local defaults; holds and confirmation are LOCAL; demo holds are seeded | `aram.spaces.list`; no booking mutation used by inspected sheet | Public route; booking ownership, table/shop relation, concurrency and deposit must be server-owned | No UI/E2E tests found | UI exists, booking not production-backed; P0 database reservation API, availability lock and idempotency |
| Dine-in / table QR | Table context, QR and hold registry | LOCAL static table registry and in-memory holds | Public `aram.dineIn.submit/status` exist, but inspected reservation hold flow does not call them | Public endpoints have tenant/table validation and disclosure risks from 11.19 | No UI/E2E tests found | Incomplete; P0 validate table belongs to tenant and secure status/receipt lookup |
| Cart / `/cart` | Cart and checkout UI | LOCAL in-memory cart; local order fallback after request failure | Checkout calls `aram.dineIn.submit`; no Payment intent/capture in inspected flow | Customer/public; server must recalculate catalog, tax and total, enforce tenant and idempotency | No UI/E2E tests found | Incomplete; P0 fail closed on rejected order and separate delivery contract |
| Delivery | Address capture and rating fragments only; no dedicated delivery route/module found in recursive tree | Browser geolocation + direct Nominatim reverse-geocode; order history remains LOCAL | Delivery backend package exists, but complete customer-facing zones/fees/dispatch/status adapter not evidenced | Delivery config and permission gaps remain in 11.18/11.19; location transfer needs disclosure | No UI/E2E tests found | Major capability gap; P0 secure tenant delivery policy, P1 full courier lifecycle |
| Orders / `/orders` | Customer order history and tracker | LOCAL localStorage; timestamps simulate progress | No live customer status subscription evidenced | Public/customer route; order IDs must not expose another customer's data | No UI/E2E tests found | Demo/local only; P0 server-authoritative tracking and authenticated/unguessable ownership |
| Receipt / `/receipt/[orderId]` | Printable invoice and thermal USB print | LIVE receipt query with LOCAL order-history fallback | `aram.receipt.byOrder` | Public orderId lookup exposes customer/contact/line data unless ownership/token checks are enforced; P0 finding already recorded in 11.19 | No UI/E2E tests found | UI/API exist, incomplete; P0 secure receipt lookup and label local receipt as draft |
| Print tables / `/print/tables` | QR/barcode print gallery | LOCAL static table registry | No live table lookup evidenced | Route is outside middleware matcher and lacks StaffGate per 11.22; public-vs-staff decision unresolved | No UI/E2E tests found | UI exists, access policy unresolved; P0 decide and enforce intended exposure |
| Accounting / `/accounting` | Accounting screens and finance operations | LIVE finance tRPC; errors surfaced rather than silently replaced with demo values | `modules/core-finance` routers/services | StaffGate; finance scoped procedures exist, but voucher/ledger cross-tenant DB constraints and posting permission split gaps remain | Extensive backend unit tests; no UI/E2E tests | Foundation exists, incomplete; P0 ledger tenant integrity and posting lifecycle |
| Reports / analytics | Admin KPI fragments only; no dedicated reports route/module found in `app/` | LOCAL/DEMO calculations and mock purchases | Analytics backend exists | Backend tenant filtering is mixed; direct service calls must require shop scope | Backend analytics tests exist; no UI/E2E tests | Dedicated reporting capability absent; P1 tenant-scoped accounting-backed reporting |
| Workspace/shared UI | Shared layout, navigation, controls and design primitives | Mostly presentation/config | No business API ownership | Shared UI must not become authorization boundary | No UI/E2E tests found | UI foundation exists; P2 accessibility and component coverage |
| API/health | tRPC transport and health endpoint | LIVE dependency checks | `/api/trpc`, `/api/health` | Health is operational metadata; never expose secrets or tenant data | Health route unit tests exist | Foundation exists; P1 production readiness and live dependency integration |

#### B) Additional concrete findings from this pass

1. **Shift UI is not connected to its backend service.** `ShiftsView` seeds a local sample shift on mount and calls local `openShift/previewClose/closeShift`. The backend ShiftService is therefore not the source of truth for this page. Its displayed discrepancy map is explicitly mock-only. Treat shift closing as unavailable for production until the UI is moved to server mutations and a stable amount-unit contract is enforced.
2. **Support create failure is success-shaped.** `createTicket` stores a local draft after any API error and returns `ok: true`. The UI can therefore tell the guest a ticket was registered when the server never accepted it. The message mentions demo mode, but the result contract still marks success. Separate `LIVE_CREATED`, `LOCAL_DRAFT` and `ERROR` outcomes; never merge local drafts into the authoritative ticket list without a source label.
3. **Club fallback can fabricate business value.** Registration awards demo points and creates a local membership; offline spin can award points or a prize; coupon lookup and review submission have demo fallbacks. These must be explicit preview-only behavior and must never affect order totals, entitlements, rewards liability or real customer claims.
4. **Kitchen and POS source state is ambiguous.** Both have server-backed polling adapters, but silent catches can leave stale data visible. POS still has demo stores/seeds in the broader view; kitchen retains a seeded store and simulated ticket generator even though the live hook starts with server rows. Add a visible source/freshness/error state and disable demo actions outside an explicit development flag.
5. **Home menu and reservation catalogue silently retain local defaults.** This is acceptable for visual preview only; availability, prices, published status, table occupancy and reservation confirmation must not inherit that fallback.
6. **Warehouse adapter is better fail-closed at the UI boundary**, because it distinguishes unauthorized, forbidden and offline states. This does not resolve the backend tenant/resource scope defects already identified.
7. **Receipt source is explicitly typed LIVE/LOCAL**, but local receipt totals are recomputed from local client prices and a fixed tax assumption. It is not a fiscal invoice and must be marked as a local/demo copy. The LIVE receipt endpoint remains a P0 disclosure surface until order ownership is enforced.
8. **No dedicated delivery or reports route exists** in the inspected recursive `app/` tree. Existing backend modules or admin fragments do not equal complete user-facing capabilities.
9. **Test posture:** the configured Vitest CI does not include UI/browser/E2E tests. Backend unit/integration tests found in the repository do not prove route access, source fallback behavior, checkout, reservation concurrency or forged-cookie rejection.

#### C) Source-state contract required across all UI modules

Every adapter and view that can show fallback data must expose one explicit state: `LIVE`, `DEMO`, `LOCAL_DRAFT`, `OFFLINE_CACHED` or `ERROR`, plus `lastSyncedAt`/freshness where relevant. Do not silently combine LIVE and DEMO records into a single list. Mutations with financial, stock, order, booking, support-ticket, coupon or loyalty effects must fail closed when the server is unavailable; an offline draft may be retained only if visibly labeled and never represented as committed.

#### D) Prioritized acceptance criteria

**P0 — before any customer-facing production pilot**
- Verify tenant membership in server context; every public and staff query/mutation must scope by tenant and resource ownership.
- Remove all success-like local fallback from checkout, reservation, support ticket creation, payment, stock and loyalty mutations.
- Connect shift open/close to backend ShiftService; validate amount units and reconcile against actual captured cash allocations/refunds.
- Secure public menu, dine-in status, receipt, support tickets, club identity/coupons/ratings and print-table access against cross-tenant and unauthorized lookup.
- Disable demo seeds, simulated tickets, demo coupons/rewards and mock KPIs by default in production; enforce an explicit development-only flag.
- Separate delivery order creation from dine-in and implement server-owned address/zone/fee validation.
- Add negative tests for tenant A reading/updating tenant B data, forged role cookie, anonymous receipt/status access, duplicate checkout/reservation and server failure during mutation.

**P1 — before paid SaaS onboarding**
- Complete granular RBAC for POS, kitchen, inventory, shifts, support, club, finance and staff administration.
- Add a dedicated reports surface backed by tenant-scoped accounting/analytics services.
- Complete delivery zones, fees, ETA, dispatch, courier status and proof of delivery.
- Add visible source/freshness indicators and stale/offline retry UX to every live polling adapter.
- Add UI/E2E coverage for guest/staff roles, local fallback isolation, failed API paths, checkout, reservations, shift reconciliation and thermal printing.

**P2 — product quality**
- Standardize route-level loading/empty/error states, accessibility and RTL/LTR behavior.
- Add visual regression and component interaction coverage for shared UI and module shells.
- Consolidate duplicated local/demo stores after server contracts are stable; do not perform broad refactors before acceptance tests exist.

#### E) Phase 00 checklist update

Completed in this pass:
- Recursive route inventory at the exact audit baseline: 651 tracked paths, 167 app TypeScript/TSX files.
- Remaining route entrypoints and selected UI adapters/views reviewed in bounded batches.
- Consolidated route × source × backend × tenant/RBAC × test × priority matrix recorded in this section.
- Confirmed latest exact-head CI run #486: run `49964399143`, job `typecheck + test + migration`; install, Prisma generation, clean PostgreSQL migrations, typecheck and unit tests all completed successfully.

Still outstanding:
- Final review of any route adapters not covered by the targeted batches and validation of server-side support/club/shift contracts.
- Execute targeted PostgreSQL negative tenant tests and UI/E2E tests for the P0 acceptance criteria.
- Repair or replace unsafe seeds and add seed-specific tests; do not execute current demo seeds on shared or production databases.
- Implement and test production deployment, secret management, TLS, backups/restore, monitoring and recovery.
- Add production build/lint, populated-database migration-upgrade and backup/restore jobs to CI.
- Assign an owner and executable acceptance test to every P0 item before Phase 00 can close.

**Phase 00 remains open.** This section records an audit and a prioritized acceptance contract only. No product code, database, seed, customer record, credential or deployment configuration was changed.


### 11.25 Backend contract verification: support, loyalty, public tracking and shift lifecycle

Audit baseline: `d38068eab2f2535a43f84f4ddcf9918217dd6cc7`. The ARAM router source and `modules/orders/src/services/ShiftService.ts` were read directly. This pass validates backend behavior behind the UI findings in 11.24; it does not execute endpoints or touch records.

#### A) Support ticket authorization and tenant scope — P0

1. `support.create` is public and inserts a ticket from caller-supplied name/phone/subject/message/orderRef. No verified customer identity, order ownership check, tenant/shop assignment or visible rate limit is enforced in this procedure.
2. `support.myTickets` is public and returns up to 20 tickets by exact phone number. A phone number alone is not proof of possession; there is no OTP/session proof in this flow. Anyone who knows or guesses a number can retrieve ticket messages and replies.
3. `support.reply` is public and accepts caller-supplied `author: 'STAFF' | 'CUSTOMER'`; a public caller can submit a reply labeled STAFF. It also updates the ticket by ticketId without verifying ticket ownership or customer identity.
4. `support.rate` is public and updates a ticket by ticketId after checking only that it is RESOLVED. It does not verify that the caller owns the ticket.
5. Staff `inbox` uses generic READ permission and queries tickets globally; `staffReply` and `resolve` use generic WRITE permission and update by ticketId without an explicit tenant predicate in the inspected procedures.
6. Required correction: customer ticket access must use a verified one-time code or authenticated customer identity bound to the ticket; public input must never choose STAFF author; staff actions must derive author from server context and scope ticket by authorized shop/assignment; every mutation must create an audit event and use rate limiting.

#### B) Loyalty, coupons and ratings — P0

1. Club registration/status resolve Customer by phone alone. The flow has no proof that the caller controls that phone number. Loyalty points, VIP subscription, referral code and recent transactions are therefore exposed to anyone who can submit the phone.
2. `club.earn` accepts phone, orderId and amount from a public caller. Although duplicate EARN orderId is checked, the procedure does not establish that the order belongs to that customer, that it is paid/completed, or that the submitted amount equals a server-owned order total. It can therefore award points based on caller-provided facts.
3. `club.spin` is public and keyed by phone/week; this limits repeated spins per phone but does not authenticate the phone owner. Coupon prize creation is not explicitly shop-scoped in the inspected path.
4. `club.coupons` and `club.applyCoupon` query global coupon records. Coupon redemption increments usage count before order completion and is not visibly tied atomically to a server-owned order/tenant. VIP eligibility again relies on a supplied phone number.
5. `ratings.submit` is public and accepts arbitrary targetType/targetId plus optional name/phone/orderId. The procedure does not prove that the target belongs to the current tenant or that the caller purchased/used the target. Existing-review matching by phone does not establish identity.
6. Required correction: verify customer identity; award points only from a server-side paid-order event; bind coupon reservation/redemption to tenant + order + customer in a transaction; scope coupon/reward campaigns by shop; validate rating target ownership and eligible purchase/experience server-side; add anti-abuse limits.

#### C) Public order status — P0

1. `dineIn.status` is public and takes an orderId. It selects a reduced field set (status, paymentStatus, tableId, total and createdAt), which is safer than returning the full receipt, but it does not verify a customer-bound tracking token or order ownership. An orderId therefore acts as the only access credential.
2. The public status response must require an unguessable, revocable tracking token or verified customer proof, and must avoid exposing table/financial fields unless strictly required for the tracking experience.

#### D) Shift lifecycle — P0

1. The UI in 11.24 mutates only a local in-memory store and seeds sample shifts; it is not connected to the backend ShiftService.
2. Backend `ShiftService.openShift` converts the opening float to canonical Rial and enforces at most one open shift per cashier within a shop.
3. Backend `ShiftService.closeShift` validates shop ownership, cashier ownership and matching amount unit, but then deliberately throws `SHIFT_RECONCILIATION_NOT_READY` for every close attempt because PaymentAllocation/Refund amount-unit consistency is not yet verified.
4. Consequently, the current shift-close workflow is not production-usable even through the backend legacy route. Do not reconnect the UI and declare completion until payment/refund unit lineage and cash reconciliation are implemented and covered by tests.

#### E) Updated release blockers

**P0**
- Remove public staff-author impersonation in support replies; require verified ticket ownership for lookup, reply and rating; tenant-scope staff inbox/reply/resolve.
- Authenticate customer phone ownership before club status, registration, spin, VIP eligibility and support-ticket retrieval.
- Move loyalty accrual to a trusted paid-order event; prevent caller-supplied amount/orderId from minting points.
- Make coupon issuance/redemption shop-scoped, transaction-safe and tied to a validated order.
- Validate rating target ownership and public order tracking credentials.
- Keep shift close disabled until canonical amount-unit reconciliation is complete; connect the UI only after that contract is ready.

No product implementation or database mutation was performed in this backend verification.


### 11.26 Release engineering, health checks and test-harness safety audit

Audit baseline: `6d8c16e31968964f637cbcf1f1f82ae76800d6db`. Inspected the CI workflow, package scripts, Vitest configuration, health endpoint and its tests, middleware, local Compose/environment example, `.gitignore`, deployment blueprint and operational/E2E seed scripts. No scripts were executed and no credentials were used.

#### A) CI and automated test coverage

1. The current GitHub Actions workflow provisions PostgreSQL 16 and Redis 7, installs dependencies, generates Prisma Client, applies migrations to a clean database, runs TypeScript typecheck and Vitest. The latest verified run for the audit baseline was run `50080629197` / job `154400091099`, completed successfully.
2. The workflow does not run `next build`, lint, browser/UI E2E tests, seed safety tests, populated-database migration upgrades, backup/restore drills, dependency vulnerability scanning or container/image build checks.
3. Vitest includes only `modules/**/__tests__/**/*.test.ts` in Node environment. UI route tests and browser interaction tests are outside its configured discovery surface.
4. The root package defines `build: next build` and `lint: next lint`, but neither command is executed by CI. The compatibility and successful execution of the lint command are therefore unverified; do not treat the existence of a script as evidence of a passing lint stage.
5. CI's clean migration test proves a new empty PostgreSQL database can accept the current migration chain on the tested commit. It does not prove upgrade safety for populated legacy data, online migration lock safety, rollback/recovery or production runtime behavior.

#### B) Health endpoint and local runtime

1. `GET /api/health` independently probes PostgreSQL and Redis and returns HTTP 200 only when both respond; otherwise it returns 503 with only `ok/unavailable` dependency states. The tests verify healthy, database-down and Redis-down cases, and assert connection details are not exposed in the JSON response. This is a useful readiness baseline.
2. The health route creates a short-lived Redis connection and falls back to `redis://127.0.0.1:6379` when `REDIS_URL` is absent. In a misconfigured deployment this can probe an unintended local Redis instance instead of failing because required configuration is missing. Production should require explicit configuration and distinguish configuration error from dependency outage.
3. The endpoint checks connectivity only. It does not verify that the inventory worker is consuming jobs, migrations are current, the queue is making progress, disk space is sufficient, backups are recent or the application can perform a representative transaction. Readiness and deeper operational monitoring must remain separate.
4. Local Compose binds PostgreSQL and Redis to loopback, persists data in named volumes and defines health checks. Its database password is a development fixture; the file is explicitly local-runtime configuration and is not a production deployment topology.
5. The deployment document remains an architecture blueprint. It specifies Solo/LAN/Cloud+Edge profiles and operational acceptance scenarios, but the repository tree has no corresponding production deployment stack, TLS/reverse-proxy configuration, automated backup/restore implementation or infrastructure-as-code evidence.

#### C) Middleware and security headers

1. Middleware reads the JavaScript-writable `aram_role` cookie and uses it to redirect staff pages. Its own comment states that real enforcement belongs in tRPC. This cookie is forgeable and must never authorize data or mutations; the P0 server-side session/shop membership/RBAC findings from 11.18, 11.22 and 11.24 remain release blockers.
2. The matcher covers dashboard, admin, POS, kitchen, inventory, shifts and staff only. It omits accounting, support, print and other protected/intended staff routes. Accounting currently has a client-side StaffGate, but client gates do not replace server authorization. Each route's intended public/staff policy must be explicit and all data APIs independently protected.
3. Next config adds X-Content-Type-Options, X-Frame-Options, Referrer-Policy and Permissions-Policy. No Content-Security-Policy, HSTS, secure cookie/session transport policy or centralized request/security headers policy was evidenced in the inspected config. HSTS should be enabled at the TLS termination layer after HTTPS deployment is established.
4. `.gitignore` excludes `.env` and `.env.local`, but does not use a broad pattern for all environment variants such as `.env.production` or `.env.staging`. Only `.env.local-runtime.example` was observed in the tracked tree; this is a preventive repository hygiene gap, not evidence that a real production secret is currently committed.

#### D) Critical test harness and operational script risk — P0

1. `scripts/e2e-users.mts` contains embedded administrator/test-user credentials and a fixed user identifier, then performs password reset, phone-number update, account creation, account deletion and customer/staff listing against `http://127.0.0.1:3000`. It has no disposable-database identity check, environment guard, transaction rollback or confirmation gate in the inspected source.
2. This script is not referenced by the package scripts or CI workflow, but its presence makes accidental execution against a developer's currently running application dangerous. Do not execute it. Remove embedded credentials/identifiers, replace it with isolated fixture factories and a disposable test database, and require an explicit opt-in plus a database identity assertion before any destructive integration test.
3. The seed scripts reviewed in 11.23 contain fixed credentials/password fallbacks and tenant/data integrity problems. This pass confirms the current root seed helpers still require remediation; no script should be run against a shared or production database.
4. Credential strings in repository scripts are treated as exposed test secrets. If any were ever reused outside disposable local environments, rotate them and review relevant access logs; do not assume a value is safe merely because it appears in a test script.

#### E) Required acceptance criteria

**P0 — before external pilot**
- Remove/rotate embedded credentials and identifiers from test/seed scripts; add a hard database identity allowlist and explicit disposable-test guard for destructive scripts.
- Make every staff/customer API enforce signed session, verified shop membership, tenant/resource ownership and domain permission regardless of middleware cookie.
- Ensure readiness cannot silently target fallback localhost services in production; fail on missing required configuration.
- Add tests for forged role cookies, anonymous access to protected routes/APIs, cross-tenant resource IDs and destructive-script refusal against non-test databases.
- Disable current seed/E2E scripts until their environment and tenant-safety contracts are repaired.

**P1 — before paid SaaS onboarding**
- Add CI stages for production build, verified lint, UI/E2E, seed first-run/rerun/partial-failure, populated migration upgrade and dependency security checks.
- Add worker/queue liveness, backup freshness, disk and migration-version signals to operational monitoring.
- Define and implement HTTPS/TLS termination, HSTS, CSP, secure session cookies, secret injection/rotation and deployment rollback/recovery.
- Implement encrypted backups, off-host retention and scheduled restore drills with measured RPO/RTO.

**P2 — operational maturity**
- Build reproducible versioned images/installers for Solo, LAN and Cloud+Edge.
- Add staged deployment, migration preflight, health gates, post-deploy smoke tests and release artifact provenance.
- Add load/concurrency tests for checkout, inventory deduction, payment idempotency, reporting and multi-tenant isolation.

#### F) Phase 00 evidence and remaining closure gates

Completed in this pass:
- Latest baseline CI job and exact step list verified.
- Health endpoint and its unit tests inspected.
- Middleware matcher and security header configuration inspected.
- Local Compose, environment example, ignore rules and deployment blueprint reviewed.
- Destructive E2E helper and seed-script risks documented without executing them.

Still outstanding before Phase 00 can close:
- Final route/API authorization inventory and P0 tenant-membership remediation design with testable acceptance tests.
- A safe, disposable, tenant-correct seed and integration-test harness.
- A verified build/lint/UI-E2E and populated-migration CI pipeline.
- Production topology, TLS/secrets, monitoring, backup/restore and recovery implementation or an explicitly scoped pilot deployment plan.
- P0 owners and executable acceptance evidence for each release blocker.

**Phase 00 remains open.** This section is an audit record only. No code behavior, database, account, seed, deployment resource or customer record was modified.


### 11.27 P0 security remediation design and executable acceptance matrix

Audit baseline: `a6a35251d04b8d22d98a9ead1afc43091ef38a61`. This section converts previously identified release blockers into explicit security invariants and tests. It is a design/verification record only; no application behavior, database, seed or credential was changed.

#### A) Tenant context: verified membership is mandatory — P0

Direct inspection of `packages/core/src/context.ts` confirms:
1. The request Host is resolved to a Shop by domain.
2. The authenticated user query loads `shops` with `take: 1`, without filtering that relation to the Host-resolved Shop.
3. The returned `user.shopId` is `shop?.id ?? user.shops[0]?.id ?? null`. Therefore, when a host resolves to a Shop, that Shop ID is assigned to the user context without checking that the user is a member of it.
4. The context must instead distinguish requested tenant from authorized tenant. For authenticated requests, resolve an explicit membership relation for the exact host Shop and reject/deny the request when it is absent. Never select an arbitrary first membership as a substitute for a requested tenant. Define a separate, explicit platform-admin cross-tenant workflow with audit and narrowly scoped capabilities; do not infer it from a global role string.
5. Public procedures may resolve a public Shop for published catalog use, but must not receive an authenticated staff identity or access private tenant resources merely because a Host header names a Shop.

Acceptance tests:
- User A with membership only in Shop A, request Host for Shop B: context must not contain authorized Shop B membership; all protected reads and writes must be denied.
- User A with memberships in A and B, Host A: active tenant must be A; Host B: active tenant may be B only if the membership is active and authorized.
- Unknown Host, missing Host, forged `aram_role` cookie and valid JWT without membership: no protected tenant access.
- Platform administrator cross-tenant action: explicit permission, reason, audit event and target Shop are all required.
- Repeat negative tests for tRPC procedures and direct service entrypoints; middleware redirects are not an authorization test.

#### B) Public identifiers are not credentials — P0

The following public flows require a possession proof or unguessable scoped token, not merely a phone number or record ID:
- Support ticket lookup/reply/rating: ticket-bound verification token or authenticated customer session; staff author is derived exclusively from server context.
- Order status and receipt: high-entropy, revocable, purpose-limited token bound to one order and tenant; minimize exposed fields and rate-limit attempts.
- Club membership and coupon operations: verified phone ownership or authenticated customer identity; coupon and reward operations bound to Shop + customer + eligible order.
- Reservation lookup/changes: verified customer ownership and tenant-scoped reservation identifier.
- Public menu and table endpoints: only published/active records for the resolved public Shop; no global record enumeration.

Acceptance tests:
- Knowing another customer's phone, ticket ID, order ID, reservation ID or coupon code alone never grants private data or mutation access.
- A token for Shop A/order A cannot read Shop B/order B; revoked/expired tokens fail.
- A public support caller cannot create a STAFF-authored reply, resolve a ticket or rate another customer's ticket.
- Loyalty points cannot be minted using caller-supplied amount/orderId; points originate from a verified paid-order event and are idempotent under duplicate delivery.
- Coupon reservation/redemption and order completion are atomic, tenant-scoped and safe under concurrent duplicate requests.

#### C) Financial and inventory invariants — P0

- Shift close remains disabled until PaymentAllocation and Refund amounts have a verified canonical unit, complete lineage and reconciliation rules. A test must prove that mixed, NULL or ambiguous units prevent closing; valid reconciled cash/card/refund totals must balance before a future close operation is enabled.
- Ledger posting must reject cross-tenant voucher, fiscal-period and chart-of-account references at both service and database integrity layers.
- Inventory deduction must prove the Order, OrderItem, RecipeRevision and Ingredient all belong to the same Shop and selected branch where applicable. Duplicate job delivery must not double-deduct; a crash between order commit and enqueue must be recovered by a transactional outbox.
- Sales return/refund must create the correct reversal/tax/COGS/stock effects exactly once and retain immutable source snapshots.
- Checkout must never turn a failed server request into a locally simulated confirmed order or payment.

Acceptance tests:
- Cross-tenant foreign-key and service-level negative tests for every financial/inventory relationship.
- Duplicate, out-of-order, timeout and retry tests for order finalization, outbox delivery, deduction, payment capture/refund, voucher posting and return settlement.
- Amount-unit tests for RIAL/TOMAN conversions, NULL legacy values, rounding and reconciliation boundaries.
- Two concurrent shift-close attempts cannot both succeed; no close succeeds while reconciliation contract is incomplete.

#### D) Unsafe test and seed scripts — P0

Direct inspection of `scripts/e2e-users.mts` confirms embedded mobile/password values and a fixed user UUID, followed by password reset, phone update, user creation/deletion and staff/customer listing against a local HTTP endpoint. This is a destructive integration script, not a safe test fixture. It must not be executed in its current form.

Required guard contract before any destructive test runner exists:
1. Require an explicit opt-in environment flag.
2. Require a dedicated test database name/identity and reject production/staging/shared hosts and URLs.
3. Use generated disposable identities and unique fixture namespace; never embed real-looking personal identifiers or reusable credentials.
4. Run against an isolated database created for the test and destroy only that database after success/failure.
5. Ensure cleanup is scoped to fixture IDs created by the current run; never delete by broad role/phone predicates.
6. CI must prove the runner refuses a production-like URL, a shared database and a missing opt-in flag before proving its positive test path.

All existing demo/admin seeds remain disabled for shared and production databases until their tenant graph, credential injection, idempotency and environment guards are repaired. No seed command was run during this audit.

#### E) Evidence correction: Recipe tenant field

The current Prisma schema fetched at this audit baseline defines `Recipe` with `menuItemId` and relation to `MenuItem`, but does not define a `Recipe.shopId` field. Earlier wording in 11.23 that describes `Recipe.shopId` as required is not supported by this schema snapshot and must not be used as an implementation assumption. The actual invariant to verify is that Recipe ownership is derived consistently from its MenuItem and that MenuItem itself is tenant-owned; a future schema change must be designed against the current schema and migration history, not the stale claim.

#### F) P0 implementation order and exit gates

1. **Tenant identity and membership:** context contract, membership model/query, platform-admin exception, and two-tenant negative tests.
2. **Resource authorization:** support, receipt/tracking, club/coupon, reservation and public catalog ownership/verification.
3. **Financial/inventory lineage:** database constraints, service checks, outbox and idempotency tests; keep unsafe shift close disabled until reconciled.
4. **Safe test harness:** quarantine destructive scripts, replace credentials with isolated fixture generation and database identity guards.
5. **Release pipeline:** run production build, verified lint, browser E2E, seed tests, populated migration upgrade and tenant-security suite on every PR.

Phase 00 cannot close merely because these requirements are documented. Each P0 invariant must have an implementation owner, a failing-before/passing-after automated test, and evidence from CI on the exact final commit. Until then, production multi-tenant pilot remains blocked.

No product code, schema, migration, account, credential, seed, customer data or deployment resource was modified in this section.


### 11.28 Tenant-isolation test suite: repository baseline and implementation blueprint

Audit baseline: `759e231642521315c01aaac3b008edc625185227`. Re-inspected `packages/core/src/context.ts`, `packages/core/src/trpc.ts`, the Prisma `User`/tenant relations and the complete tracked test-file inventory from the current branch. This is a static audit and test design; no test was executed and no application or database code was changed.

#### A) Confirmed baseline

1. `createContext` resolves a Shop from the request Host, then authenticates the bearer token and validates Session expiry/revocation plus `tokenVersion`.
2. The user query selects `shops: { select: { id: true }, take: 1 }` without constraining the relation to the Host-resolved Shop.
3. The context assigns `shopId: shop?.id ?? user.shops[0]?.id ?? null`. Therefore the Host-resolved Shop can become the authenticated user's active shop without proving membership in that exact Shop.
4. The current Prisma `User` model exposes `shops Shop[]` as an implicit many-to-many relation. In the inspected schema there is no explicit membership entity with active/suspended status, per-shop role, invitation state or membership audit fields. Do not write tests that assume those capabilities already exist.
5. `authedProcedure` checks only that `ctx.user` exists. `protectedProcedure` is an alias of `authedProcedure`; neither validates tenant membership. `scopedProcedure` adds role-permission checks but relies on the context's tenant identity being correct.
6. The complete tracked test inventory contains no dedicated `packages/core` context/auth tenant test file. Existing tests are concentrated in core-finance, inventory, orders, payments, analytics and runtime. This means the central request-context boundary currently lacks a dedicated regression suite in the tracked test tree.

#### B) Required test layers

**Layer 1 — request context integration (P0)**
- Use a disposable PostgreSQL database and real Prisma relations; do not rely only on a mocked Prisma response.
- Create two isolated Shops (A/B), a user linked only to A, a second user linked to both, valid Sessions and signed tokens.
- Assert user A + Host A yields authorized A; user A + Host B yields no authorized B context and protected access is denied.
- Assert a multi-shop user may select only a Shop to which the user is actually linked.
- Assert unknown Host, malformed Host, missing/localhost Host, expired/revoked Session and mismatched tokenVersion cannot produce protected tenant access.
- Verify public unauthenticated requests can resolve a public Shop without acquiring a staff identity.
- Host parsing must be tested with ports, case normalization, trailing dots, forwarded-host headers and untrusted host values according to the eventual trusted-proxy policy. Never trust arbitrary forwarded-host headers by default.

**Layer 2 — tRPC authorization regression (P0)**
- Build a minimal protected test router with one read and one mutation using `authedProcedure`, `protectedProcedure` and `scopedProcedure`.
- Prove all protected procedures deny user A on Host B before any resolver reads or mutates tenant B data.
- Prove a valid role permission does not bypass tenant membership.
- Prove missing/unknown tenant context fails closed; no fallback to first Shop membership or a global default tenant.
- Prove a forged `aram_role` cookie without a valid server session cannot authenticate a request.
- Prove direct service functions that accept shopId either derive it from trusted context or validate ownership; tests must not stop at middleware/page guards.

**Layer 3 — resource ownership and database integrity (P0)**
- For every tenant-owned aggregate, create A/B fixtures and test cross-tenant IDs for both read and mutation paths: Order/OrderItem, MenuItem/Recipe, Warehouse/Ingredient/Stock, Reservation/table, Payment/FinancialAccount, Voucher/FiscalPeriod/ChartOfAccount, Support ticket, receipt and loyalty/coupon.
- Assert database constraints reject cross-tenant foreign-key combinations where the relational design promises that invariant.
- Where the schema currently lacks a tenant-aware FK, record a failing integration test as a known gap rather than replacing it with a mocked passing test.
- Test NULL legacy tenant IDs explicitly; do not silently assign them to A or B.

#### C) Membership model decision required before implementation

The implicit `User.shops` many-to-many relation cannot represent per-shop role, membership lifecycle, invitation/approval, suspension, audit metadata or a deterministic active-shop choice. Before implementing tenant-context enforcement, decide whether to replace/augment it with an explicit membership model (for example `ShopMembership`) and define:
- unique user + shop membership;
- membership status and activation/revocation timestamps;
- tenant-specific role/permission source and precedence relative to global SystemRole;
- owner transfer and last-owner protection;
- platform-admin cross-tenant access as a separate audited capability;
- migration/backfill policy for existing implicit join rows, preserving every current association without guessing roles or status;
- compatibility period and removal plan for the implicit relation.

Do not add a new membership table or migration until these decisions and a populated-database migration test are reviewed. A schema-only addition without context enforcement does not close the security gap.

#### D) Test suite acceptance and CI gates

A tenant-isolation suite is accepted only when:
1. At least one failing-before/passing-after test demonstrates the current Host A/user A → Host B access bug is closed.
2. Negative cases cover tRPC reads, writes and direct service entrypoints.
3. Two-tenant resource tests exercise both application predicates and database constraints.
4. Tests run against PostgreSQL in CI with isolated fixture cleanup and no production credentials.
5. The exact commit SHA has a completed successful CI run containing this suite.
6. No test depends on a local demo seed, fixed personal phone/password, globally reused IDs or an implicit `aram-main` tenant.

**Current status:** blueprint complete; executable tenant-context suite not yet present; membership-model decision not yet made; no implementation owner has been assigned. Phase 00 remains open and the SaaS multi-tenant pilot remains blocked.

No code, schema, migration, test data, seed, credentials or external deployment resource was changed in this section.


### 11.29 ShopMembership: schema and tenant-role design decision record

Audit baseline: `aecaaa083da3dd73082d2f7f62f5ac686af2dffc`. Directly re-inspected the current branch versions of `packages/database/prisma/schema.prisma`, `packages/core/src/context.ts`, `packages/core/src/trpc.ts` and `packages/core/src/rbac.ts`. This section records a design decision and its unresolved choices only; it does not change application code, Prisma schema, migrations or tests.

#### A) Current identity and role model

1. `User.shops Shop[]` is currently an implicit many-to-many association. It records association only; it has no first-class membership ID, lifecycle status, invitation/activation/revocation metadata, per-shop role or membership audit trail.
2. `Shop.ownerId` separately identifies one owner. The current schema does not require that owner to have an explicit row in the implicit `User.shops` relation.
3. `User.role` is a single global `SystemRole` enum value. Existing values are `INVENTORY_MANAGER`, `ADMIN`, `MANAGER`, `CASHIER`, `WAITER`, `KITCHEN`, `SUPPORT`, `SUPER_ADMIN` and `CUSTOMER`.
4. `packages/core/src/rbac.ts` maps that global role directly to permissions. `ADMIN` and `SUPER_ADMIN` receive `ALL_PERMISSIONS`; the other roles receive fixed permission sets. No tenant dimension is included in this matrix.
5. `authedProcedure` verifies authentication only; `protectedProcedure` is its alias. `scopedProcedure` checks permissions derived from `ctx.user.role`, but does not independently prove membership in the Shop resolved from Host.
6. `createContext` currently resolves Host → Shop, fetches one arbitrary `user.shops` row with `take: 1`, and sets `user.shopId` to the Host Shop when one exists. It does not constrain the membership lookup to that Shop. This is the primary P0 context defect.

#### B) Recommended target model — design direction, not migration approval

Adopt an explicit `ShopMembership` join entity as the authoritative tenant membership record. It should contain, at minimum:

- `id`: stable primary key.
- `userId`, `shopId`: required foreign keys and a unique constraint on the pair.
- `status`: explicit lifecycle state (at least invited/pending, active, suspended and revoked, with allowed transitions defined before implementation).
- `createdAt`, `updatedAt`, `activatedAt`, `revokedAt`: lifecycle timestamps; nullable timestamps must agree with status through service validation and, where practical, database constraints.
- `invitedByUserId` (nullable): actor responsible for invitation, with a deliberate deletion/reference policy.
- Tenant-role assignment: required for staff memberships, but its exact representation is **not approved yet**. Do not silently reuse global `User.role` as a tenant role or add an unreviewed enum. Decide whether to use a constrained tenant-role enum, a role-definition/assignment relation, or a permission-grant model after inspecting all role consumers and the intended custom-role roadmap.
- Indexes for `(shopId, status)` and `(userId, status)`, plus unique `(userId, shopId)`.

The membership row, not Host and not the user's first association, must authorize the active tenant. For an authenticated request to a Shop Host, context resolution must load the exact `(userId, hostShopId)` membership and require `status=ACTIVE`. Missing, suspended or revoked membership must fail closed before protected resolvers execute. A user with multiple active memberships may access only the Shop selected by the trusted request host or an explicit, separately validated tenant-selection mechanism.

#### C) Role separation and owner/platform policy — decisions still required

1. Treat the existing `User.role` as a legacy global identity/compatibility field during migration, not as proof of tenant membership and not as the long-term source of tenant staff permissions.
2. Tenant staff permissions must be resolved from the active ShopMembership (and any approved tenant role definition), with Shop scope included in every authorization decision. A role in Shop A must confer no permissions in Shop B.
3. `SUPER_ADMIN` must not automatically inherit ordinary tenant access merely because of its global enum value. Cross-tenant platform operations require a separate explicit capability, target Shop, reason and immutable audit record.
4. Define how `Shop.ownerId` maps to membership. Recommended invariant: every Shop owner has an active owner-capable membership for that same Shop; ownership transfer is atomic and cannot leave a Shop without a valid owner. The exact owner role and last-owner policy remain to be specified.
5. Define treatment of `CUSTOMER`: customer identity should not become staff membership by default. Customer access to orders/loyalty must use customer ownership or a separately verified customer identity contract.
6. Inventory and branch/warehouse scopes remain additional resource constraints; membership role alone must not grant access to every warehouse or branch.

#### D) Backfill and compatibility policy

- Preserve every existing implicit User↔Shop join row exactly; do not drop or recreate the relation before a verified row-count and pair-by-pair reconciliation.
- Do not infer membership status, tenant role, invitation state or activation timestamp from the presence of a join row. The old relation proves association only. Any default status/role mapping requires an explicit, reviewed business rule and a report of ambiguous records.
- Reconcile `Shop.ownerId` against the old association rows. Missing owner associations must be surfaced as migration exceptions for an explicit resolution path; do not silently manufacture a role.
- Use a staged migration: add the explicit table and dual-read/verification path; backfill with deterministic IDs or generated IDs while preserving all pairs; compare old/new associations; switch context and authorization to the explicit relation; then remove the implicit relation only in a later, separately reviewed migration.
- Before production rollout, test the migration against a populated PostgreSQL snapshot containing single-shop users, multi-shop users, owners missing from the join relation, inactive users, duplicate/edge records and legacy NULL tenant data. Verify rollback/restore procedures; migration is not approved based only on clean-database CI.
- Do not execute destructive seeds or `scripts/e2e-users.mts` for this work.

#### E) Required implementation and acceptance sequence

1. Complete role-consumer impact inventory across auth, middleware, tRPC routers, direct services, staff UI, seed scripts and tests; identify every read/write of `User.role`, `user.shopId`, `user.shops` and `Shop.ownerId`.
2. Approve the tenant-role representation, membership lifecycle transitions, owner transfer/last-owner policy, platform-admin workflow and legacy compatibility period.
3. Implement schema + populated-data migration only after the above decisions; preserve implicit associations and verify old/new pair parity.
4. Change context to require exact active membership for the resolved Host Shop; remove arbitrary `take: 1` fallback. Public Shop resolution remains separate from authenticated staff membership.
5. Make authorization tenant-aware and ensure every protected tRPC and direct service entrypoint denies missing/foreign/suspended membership before data access.
6. Add real-PostgreSQL tests for user A on Host B, multi-shop host selection, suspended/revoked memberships, owner invariants, role isolation between shops and explicit platform-admin audit. Include failing-before/passing-after proof and run the suite in CI for the exact commit.
7. Retire implicit relation and global role-based tenant authorization only after usage inventory and compatibility gates pass.

**Decision status:** explicit `ShopMembership` is the recommended architecture direction; exact tenant-role representation, status transition rules, owner-role mapping, platform-admin capability model and backfill defaults remain unapproved. No Prisma model, migration, application code or test was changed in this step. Phase 00 remains open and production multi-tenant onboarding remains blocked until the P0 acceptance evidence exists.


### 11.30 ShopMembership impact inventory — identity, roles, ownership and UI guards

Audit baseline: `019559bc46db9c6b4a2cbc9ead02e470cb4886ad`. This pass directly inspected the current branch versions of the Prisma User/Session/Shop schema, core context and tRPC policy, core RBAC matrix, auth module procedures/services, root router, middleware, routeGuard, StaffGate and session bootstrap. This is an initial dependency inventory, not a claim that every repository call site has been exhaustively enumerated. No runtime code, schema, migration or test was changed.

#### A) Identity and tenant association dependencies

| Surface | Current dependency | Required migration impact |
|---|---|---|
| Prisma `User.shops` | Implicit many-to-many relation, queried by context with `take: 1` | Replace reads with exact active ShopMembership lookup; preserve old join pairs during staged migration |
| `createContext` | Resolves Host → Shop, then assigns Host Shop ID to user without membership validation; if no Shop, falls back to first `user.shops` row | Separate requested Shop from authorized membership; remove arbitrary first-shop fallback; deny protected access when exact membership is absent |
| `ContextUser.shopId` | Single nullable active-shop value consumed by existing routers/services | Keep as a derived, trusted request-context value during compatibility; never accept it from client input |
| `ContextUser.role` | Global `User.role` copied into every request context | Introduce a tenant-effective role/permission result derived from the active membership; preserve a distinct platform capability context |
| `User.warehouseIds` | Global string array copied into ContextUser and JWT; auth RBAC uses it for warehouse scope | Must become tenant-aware or be validated against the active Shop and warehouse ownership; do not copy one Shop's warehouse grants into another Shop |
| `User.sections` / `sectionsManaged` | Global per-user operational section assignment fields | Audit every section gate and move/derive these assignments at the tenant membership or tenant-role layer; never treat global assignment as cross-shop authority |
| `User.active` | Global account active flag checked by login | Keep as account-level disable switch; membership status remains a separate per-Shop lifecycle |
| `Session` | Session belongs to User, not a Shop; token contains global role/warehouse claims | Continue authenticating the person at session level, but resolve tenant membership and effective permissions from current database state on each request; stale role claims must not authorize a Shop |
| `Shop.ownerId` | Separate required owner→User relation; not the same relation as implicit `User.shops` | Reconcile owners explicitly; ensure owner membership invariant and atomic ownership transfer; do not assume ownerId already creates a membership row |

#### B) Role and permission dependencies

1. Prisma `SystemRole` is global and currently contains: `INVENTORY_MANAGER`, `ADMIN`, `MANAGER`, `CASHIER`, `WAITER`, `KITCHEN`, `SUPPORT`, `SUPER_ADMIN`, `CUSTOMER`.
2. Prisma `Permission` currently contains inventory permissions, `ORDERS_CREATE`, `ROLES_ASSIGN`, generic `READ/WRITE/DELETE/MANAGE_USERS`, payment permissions, financial-account permissions and `ALL_PERMISSIONS`.
3. `packages/core/src/rbac.ts` is the actual shared role→permission matrix. `ADMIN` and `SUPER_ADMIN` both receive `ALL_PERMISSIONS`; the remaining roles receive static global permission sets. `scopedProcedure(scope)` maps a string scope to Permission and evaluates this global role matrix.
4. `modules/auth/src/domain/roles.ts` re-exports the core matrix. `modules/auth/src/services/RBACService.ts` uses it for permission checks and has a separate role hierarchy for impersonation.
5. Auth module `protectedProcedure(permission, scopeGetter)` applies the same global role permissions plus a warehouse check. Its `GLOBAL_SCOPE_ROLES` set currently exempts `SUPER_ADMIN` and `MANAGER` from the warehouse-ID check. This is a warehouse-scope shortcut, not a sufficient platform-admin or tenant-membership policy.
6. `authRouter.login` and `authRouter.me` expose the global role; session creation signs the global role and warehouse IDs into the token. `impersonate` checks the global role hierarchy, creates a session for the target user and records an audit event. These flows need an explicit design for selected Shop and actor/target tenant context; do not let a global role claim substitute for membership.
7. The client route guard uses the global role to decide which staff surfaces to display. This is navigation/UX only and must remain subordinate to server-side membership and permission checks.

#### C) Owner and platform-admin implications

- Current `Shop.ownerId` is a required foreign key to User, while `User.shops` is a separate implicit many-to-many association. Therefore ownership and membership are distinct schema relationships today.
- The migration must inventory every Shop owner and compare the owner to the implicit membership pairs. Missing owner pairs must be reported and resolved deliberately.
- Proposed invariant for the target design: each Shop has exactly one designated owner at the Shop model level, and that person has an active owner-capable ShopMembership for that same Shop. Ownership transfer must update ownership and membership role atomically and preserve an audit record.
- Do not infer platform-admin status from `ADMIN` or `SUPER_ADMIN` alone. The global enum and current `ALL_PERMISSIONS` mapping are too broad to safely define cross-tenant access. Platform operations require a separate explicit capability and audited target-Shop selection.
- Decide whether impersonation is user-wide or Shop-scoped. A Shop-scoped impersonation must record actor, target user, target Shop, reason, expiry and the effective permission boundary; it must not silently inherit the actor's cross-Shop access.

#### D) UI and middleware findings

1. `useSession` writes `aram_role` to a JavaScript-managed cookie from the session user's global role. The cookie is not HttpOnly and is client-controlled.
2. `middleware.ts` reads this cookie to gate route navigation; it does not validate the JWT or ShopMembership. A forged cookie can influence the edge redirect decision, but must never grant API/data access.
3. `StaffGate` performs a second client-side check using the validated session user's global role. It is still a UI gate, not a security boundary.
4. `routeGuard.ts` has hard-coded global-role allowlists for dashboard, admin, accounting, POS, kitchen, inventory, shifts and staff. When tenant roles are introduced, this mapping must use a safe, server-hydrated tenant capability projection or remain a coarse UX-only role grouping; it must not become the source of authorization.
5. `middleware.ts` matcher currently lists dashboard/admin/POS/kitchen/inventory/shifts/staff. Accounting appears in routeGuard but is not included in the middleware matcher in the inspected file; preserve this as a separate route-coverage issue rather than assuming the new membership model fixes it.

#### E) Decisions required before schema implementation

1. **Tenant role representation:** choose between a constrained tenant-role enum, tenant RoleDefinition + membership assignment, or permission grants. The global SystemRole enum should not be copied blindly into every tenant. Evaluate whether custom roles are an MVP requirement or a later capability.
2. **Permission precedence:** define the exact rule for membership role, explicit grants/denials, branch/warehouse scope and platform capability. Prefer deny-by-default; no implicit union with global User.role.
3. **Warehouse/section grants:** decide whether to create membership-scoped assignment tables or derive them from role and branch configuration. Existing global User.warehouseIds/sections cannot be assumed tenant-safe.
4. **Owner lifecycle:** define owner membership creation, transfer, suspension, deletion protection and last-owner invariants.
5. **Platform operations:** define a separate capability model, approval/reason requirements and immutable audit schema.
6. **Session semantics:** decide how active Shop is selected for multi-Shop users (trusted host first, explicit switch only with an active membership), how switching is recorded, and how role/membership changes invalidate or refresh cached claims.
7. **Customer/staff separation:** CUSTOMER registration must not create staff membership; customer access remains tied to verified customer/order ownership.
8. **Compatibility:** specify how old APIs that expect one `user.role`, `shopId`, `warehouseIds` and `sections` will receive a tenant-effective projection during a staged transition.

#### F) Recommended next audit and implementation gates

- Continue a file-by-file call-site inventory for direct reads of `ctx.user.role`, `ctx.user.shopId`, `ctx.user.warehouseIds`, `ctx.user.sections`, `ctx.user.sectionsManaged`, `prisma.user.*`, `user.shops` and `shop.ownerId`. The GitHub code-search index did not return usable matches for the branch-specific queries in this pass, so this inventory is intentionally limited to directly fetched files and previously documented router audits.
- Fetch and inspect all role-sensitive procedures and section/warehouse gates in the ARAM router, inventory, purchasing, CRM, delivery, analytics, finance, payments and staff management before freezing the compatibility adapter.
- Add a read-only pre-migration report for: implicit User↔Shop pair counts, Shop owners missing a pair, users linked to multiple Shops, role distribution, warehouse IDs not belonging to a user's Shop, and section assignments. Report exceptions; do not auto-correct them.
- Only after decisions are approved, write the schema/migration plan and populated-database fixture. Then implement exact membership enforcement and failing-before/passing-after tests.

**Impact assessment:** the change is broader than replacing `user.shops` with a join model. It affects global role semantics, warehouse and section scope, session claims, impersonation, owner lifecycle and client route guards. Therefore the next work remains design/impact inventory, not a blind Prisma migration. Phase 00 remains open; no implementation is approved by this audit section.


### 11.31 — Tenant-membership consumers: ARAM, staff administration and domain routers

**Audit baseline:** `7b3336d63e150f910922bc74545fcc1e5e14ba7f`. Read-only inspection of `server/router.ts`, `server/aram/aramRouter.ts` (1,741 lines), inventory/purchasing/CRM/delivery/payments routers and selected services, finance routers, and the staff UI data adapter. This is a focused call-site pass, not an exhaustive repository-wide search. No runtime, schema, migration or test files changed.

#### A) ARAM section gates and role-derived access

1. The ARAM-local `requirePermission(permission)` wraps `authedProcedure`, reads `ctx.user.role`, and evaluates `getRolePermissions(role)`. This duplicates the global role→permission policy rather than using a tenant-effective membership capability. Its `MANAGE_USERS`, generic `READ/WRITE`, `INVENTORY_READ` and `INVENTORY_ADJUST` gates inherit the same global-role dependency.
2. `OPS_STAFF` and `sectionGate` use the global `ctx.user.role`; `hasSection` separately reads `User.sections`, `sectionsManaged` and `active` by user ID. Default section access is hard-coded by global role. Thus the operational gate combines global account role with global user-level section assignments, not ShopMembership-scoped grants.
3. A user who works in multiple Shops cannot currently express different section grants per Shop through these fields. The future adapter must resolve effective section capabilities for the selected Shop and preserve the account-level `active` check separately from membership status.
4. Several operational ARAM reads and mutations do explicitly scope Orders/MenuItems/Shifts/Warehouses using `ctx.user.shopId` (including kitchen board/transitions, POS catalog/order creation, payment marking, manual discounts, completion and shifts). These are useful tenant predicates, but their safety still depends on the unresolved Host→Shop membership validation in core context. Audit events in these paths record the actor user ID.

#### B) Staff administration remains global-user administration

1. `staff.list`, `staff.customers`, `staff.loginAudit` and `staff.activity` query users/audits without a selected-Shop predicate. `staff.list` includes global `warehouseIds`, `sections` and `sectionsManaged`.
2. `staff.create` creates a global User with a global SystemRole and no Shop membership assignment. Its mobile uniqueness check is global.
3. `resetPassword`, `update`, `setAccess` and `setActive` target a User by ID alone; they do not prove that the target belongs to the caller's Shop. `remove` also targets a global User; it blocks Shop owners but its “last manager” count is global, not per Shop.
4. `setAccess` writes global `User.sections` / `sectionsManaged`; `setActive` writes global account `active` and increments `tokenVersion`. These have different intended semantics and must not be collapsed into membership status.
5. `activity` joins audit rows using user ID and mobile/email keys and returns user-wide counts. `loginAudit` is a global login history. A Shop-scoped staff console will need explicit policy for global identity/security data versus Shop-specific work activity.
6. The staff UI adapter calls these ARAM endpoints and exposes global SystemRole names plus global section assignments. It is a client projection, not an independent authorization boundary.

#### C) Domain router comparison

| Area | Observed request gate and tenant handling | Membership migration impact |
|---|---|---|
| Inventory | `protectedProcedure`; requires `ctx.user.shopId`; checks reference Order by both ID and shopId before enqueue; status lookup is also Shop-filtered. | Replace authentication-only gate with tenant membership + inventory capability; retain resource predicates. |
| Purchasing | `protectedProcedure`; requires shopId. Purchase service validates Warehouse and Ingredient ownership against shopId. Supplier model is explicitly global/no shopId; purchase invoice number lookup is global unique. | Define supplier tenancy/shared-catalog policy; apply tenant capability; review global invoice-number namespace. |
| CRM | `protectedProcedure`; requires shopId for createCustomer/review. Customer is created with shopId; review product ownership permits nullable product.shopId. | Tenant permission required; reconcile schema's composite customer uniqueness with stale service comment claiming global phone uniqueness; Review has no shopId in the inspected service comment/schema audit. |
| Delivery | Uses a module-local `authedProcedure`; validates presence of shopId. Router comment says updateRadius still needs Shop-scoped config and a dedicated DELIVERY_MANAGE permission. | Add membership-derived delivery capability; verify service config ownership and decide legacy/global config handling. |
| Payments | Uses fine-grained `scopedProcedure` permissions (`payments:create`, `payments:refund`, `payments:read`) and passes required shopId into service methods. Service queries Payment/Refund/TreasuryMovement/Order with shopId predicates in inspected flows. | Preserve fine-grained capabilities but resolve them from active membership, not global User.role; retain Shop predicates and test direct service calls. |
| Finance | Uses `scopedProcedure` for finance read/manage operations and passes required shopId into service methods. | Tenant-effective finance permissions needed; later split high-impact actions such as post/reverse/period close from generic manage if the permission model requires it. |
| Financial accounts / mappings | Uses scoped finance read/manage and Shop-bound service calls. | Same membership-derived finance capability dependency. |

#### D) Specific design and consistency issues to carry forward

- Global staff mutations are a major migration blocker: changing only context.role will not scope target User records, staff lists, section assignments, manager-count invariants or audit views.
- Decide whether staff membership is created by invitation/activation within a Shop, whether one User can hold different tenant roles, and how an owner/manager can manage only memberships in the active Shop.
- Keep account disable (`User.active`), per-Shop membership status, and section/warehouse grants as three distinct policy dimensions.
- Keep platform support/admin operations separate from tenant staff management. The current ARAM `MANAGE_USERS` gate is global-role-derived and cannot itself authorize cross-Shop administration.
- Purchasing Supplier and invoice-number namespace, CRM Customer phone uniqueness/comment drift, and nullable Product ownership require explicit domain decisions before a tenant migration.
- Delivery's local tRPC wrapper and mixed module packaging should be checked against the shared core context; this pass confirms the router requires shopId but does not establish membership validation inside the module.

#### E) Next audit gates

1. Inspect the remaining ARAM public endpoints and the exact `KITCHEN_GATE` / `POS_GATE` declarations against the earlier public-data disclosure findings; this section only records their role/section and tenant dependencies.
2. Inspect inventory worker/queue and warehouse movement services for direct service entry points and tenant ownership checks; router checks alone are insufficient.
3. Inspect delivery module's local `trpc.ts` and service constructors to establish whether it shares core context and how legacy config rows are selected.
4. Build a complete inventory of all `prisma.user` and `ctx.user` identity/role/section/warehouse call sites from the branch tree, then map each to a future membership-aware adapter.
5. Do not implement schema changes until role representation, staff lifecycle, global-vs-tenant customer/supplier identity, and platform-admin boundaries are approved.

**Impact assessment:** tenant membership changes the meaning of ARAM staff management and operational section gates, not merely the authentication context. Finance and payments already have stronger explicit Shop-scoped service contracts, while inventory/purchasing/CRM/delivery still rely on authentication-only procedures plus varying Shop predicates. Phase 00 remains an audit/design phase; no implementation is approved by this section.


### 11.32 — Inventory worker, queue lifecycle and remaining ARAM warehouse tenant gaps

**Audit baseline:** `2d16c0334f9221d9e795bc7c2c2b79f41a2e9768`. Read-only inspection of `modules/inventory/router.ts`, `queue.ts`, `worker.ts`, `StockDeductionService.ts`, `worker-entry.ts`, Delivery router/services, and ARAM warehouse procedures. No runtime, schema, migration or test files changed.

#### A) Inventory API and asynchronous worker

1. Both inventory router endpoints use core `protectedProcedure`, which is authentication-only in the current core implementation; they require `ctx.user.shopId` and scope the referenced Order by both ID and Shop. This is a useful resource check, but it is not a substitute for a membership-derived inventory permission.
2. The enqueue API places the validated context `shopId` into the BullMQ job payload. It configures three attempts and exponential backoff. Queue/Redis connection creation is lazy; importing the router does not open a network connection. The queue module defaults to localhost Redis when `REDIS_URL` is absent, so deployment configuration still must fail safely rather than silently relying on a local Redis instance.
3. Worker processing reloads the authoritative Order from the database using `id + shopId + status=PENDING`; it does not trust order lines from the queue payload. It processes all order items inside one Prisma transaction and marks the order DEDUCTED only after all item deductions complete.
4. Worker error handling distinguishes business errors (insufficient stock, missing recipe, invalid quantity and explicit unrecoverable errors) from retryable system errors. After terminal failure it updates only the matching `id + shopId + PENDING` Order to DEDUCTION_FAILED. Concurrent duplicate P2002 is treated as retryable, with the intended retry observing the completed state.
5. `StockDeductionService` verifies OrderItem through its parent Order Shop, verifies MenuItem by `id + shopId`, verifies Warehouse by `id + shopId` and optional branch, checks recipe ingredient ownership against the same Shop, and updates Stock with `ingredientId + warehouseId + shopId` and sufficient quantity. Deduction snapshot and movement writes occur in the caller's transaction.
6. The inspected worker and service paths therefore have stronger internal tenant predicates than the router's authentication gate alone. The worker is a trusted internal process, not a user authorization boundary; the queue producer and payload provenance remain important. Direct invocation tests should verify that a forged/mismatched Shop or Warehouse cannot produce cross-tenant stock movement.
7. Worker concurrency is five and lock duration is 60 seconds; transaction timeout is 30 seconds. Operational review should test long-running deductions, lock expiry, duplicate delivery, worker crash/restart and terminal failure state consistency.

#### B) ARAM warehouse operations remain a high-priority tenant boundary

1. `warehouse.overview` is behind `INV_GATE` but its Stock, StockMovementLog and Warehouse queries have no `shopId` predicate. It returns warehouse names, ingredient quantities, average costs and recent movement references across the rows selected by the global query.
2. `warehouse.move` looks up Stock by `ingredientId + warehouseId` without verifying that the Ingredient and Warehouse belong to `ctx.user.shopId`. Existing Stock is updated by record ID. New Stock uses `ctx.user.shopId ?? 'aram-main'`, which is an unsafe fixed-tenant fallback and can create a row outside the authenticated Shop context.
3. `TRANSFER` is currently treated as a negative movement exactly like OUT/WASTE; the inspected procedure does not perform a paired source/destination transfer or atomic two-warehouse movement. This is a domain correctness issue in addition to tenant isolation.
4. These findings are consistent with the earlier ARAM operational audit; this pass reconfirms the exact warehouse query and write behavior. Do not run these mutations as a test against shared data.

#### C) Delivery tenant configuration clarification

1. Delivery's local `trpc.ts` re-exports core router/publicProcedure and aliases `authedProcedure = protectedProcedure`; it shares the core request context rather than defining a separate identity context.
2. The router's `validateLocation` and `updateRadius` endpoints only require authentication plus a non-null `ctx.user.shopId`. There is no dedicated delivery permission in this router.
3. The current `DeliveryZoneService` does filter DeliveryConfig by `shopId` for reads and updates, and creates new config with the supplied Shop ID. This corrects the earlier uncertainty: the inspected service is tenant-filtered, although the router remains authentication-only and the source comment about DeliveryConfig lacking shopId is stale relative to the service/schema behavior.
4. The service is constructed with Prisma at module scope and accepts Shop ID as an argument. Any future direct service entry point must preserve that explicit Shop ID contract.

#### D) Decisions and next checks

- Keep queue payload Shop ID as an immutable producer-derived scope, but validate the order/warehouse/item ownership again inside the worker transaction (already partly implemented).
- Add negative tests for cross-Shop order, menu item, ingredient, warehouse and stock; duplicate jobs; worker retries; terminal failure; and concurrent stock depletion.
- Replace ARAM warehouse procedures with Shop-scoped queries and atomic transfer semantics only after the inventory permission and transfer domain contracts are approved.
- Remove the `aram-main` fallback; missing Shop context must fail closed.
- Reconcile Redis configuration/health behavior so production cannot accidentally fall back to localhost.
- Inspect remaining ARAM stock, ingredient and movement mutations plus all worker entry points before calling the inventory tenant audit complete.

**Impact assessment:** the dedicated inventory worker/service path has explicit Shop predicates across the key deduction lineage, while the legacy ARAM warehouse screen still exposes global reads and cross-tenant write risk. Delivery uses shared core context and Shop-filtered configuration service, but currently grants access based on authentication rather than a delivery-specific capability. Phase 00 remains open; no implementation is authorized by this audit entry.


### 11.33 — ARAM public API, global identity gates and remaining operational tenant boundaries

**Audit baseline:** `f009cc537cf8977f9c54195ab4c5d67b9b55c8fa`. Read-only inspection of the complete `server/aram/aramRouter.ts` (1,741 lines), with focused checks of kitchen/POS/shift, public menu/dine-in, ratings, club, support, staff and warehouse procedures. No runtime, schema, migration or test files changed.

#### A) Global role and section gates are not tenant membership authorization

1. `OPS_STAFF` rejects only global `CUSTOMER`; `sectionGate` derives access from global `ctx.user.role` and calls `hasSection(userId, role, section)`.
2. `hasSection` reads global `User.sections`, `sectionsManaged` and `active` by user ID. If explicit sections are not managed, defaults come from the global SystemRole. Neither the role nor the section assignment is scoped to the Host-resolved Shop.
3. `requirePermission` likewise maps global `ctx.user.role` through the shared global role→permission matrix. Thus ARAM's `MANAGE_USERS`, generic READ/WRITE and inventory gates remain global-role checks, not membership-derived Shop capabilities.
4. The previously audited kitchen/POS/shift paths generally do enforce explicit `shopId` predicates on Orders, MenuItems and Shifts, and kitchen status changes use conditional updates plus audit records. This is a positive resource-scoping layer, but it does not repair the unresolved context-level Host→Shop membership validation or global section/role policy.
5. Required migration: resolve active ShopMembership first, derive tenant role/permissions/sections from that membership, keep account-level `User.active` distinct, and preserve per-resource Shop predicates. Add negative tests for a staff member with access to Shop A requesting Shop B, including kitchen, POS, shift and inventory gates.

#### B) Public menu and guest-order APIs

1. `menu.list` returns all MenuItems without Shop, active, publication or visibility predicates. In a multi-tenant catalog this can expose other Shops' products and prices; public catalog reads must resolve an explicit public Shop and filter to published/active rows.
2. `dineIn.submit` has a useful safeguard: it requires every submitted MenuItem to have a non-null Shop ID and all items to belong to exactly one Shop, then stores that Shop ID on the Order. It also checks amount-unit consistency and obtains prices from the database.
3. However, the supplied `tableId` is persisted without validating that the table belongs to the resolved Shop or is active/available. A guest can therefore attach an order to a foreign or invalid table identifier. Validate table ownership and eligibility before order creation.
4. The in-memory IP limiter is process-local; it does not coordinate across replicas/restarts and is not a durable abuse-control boundary. Replace with shared rate limiting before public production traffic.
5. `dineIn.status` returns a limited set of order fields, but possession of an order ID alone is the only lookup condition. Treat the identifier as a locator, not proof of customer ownership; use a scoped, unguessable guest tracking token or authenticated ownership check.

#### C) Public receipt, dashboard pulse and public spaces

1. `receipt.byOrder` is public and loads by order ID alone. It returns line items, prices, totals, table/delivery address, customer name and phone. This remains a high-severity disclosure surface; require a short-lived/scoped receipt token or authorized session before returning personal/order details.
2. `pulse` requires authentication but runs global counts for support tickets, pending orders, today's orders and low-stock rows; the raw SQL low-stock count has no Shop predicate. It also returns the global role. Authentication alone does not make these metrics tenant-safe; each aggregate must use the active Shop scope and a relevant capability.
3. `spaces.list` is public and returns all `CourtyardSpace` rows, while save/photo mutations use global `MANAGE_USERS` and update by ID alone. The model has no demonstrated Shop ownership in this router. Decide whether these are intentionally platform-wide public assets or Shop-owned reservation resources; if Shop-owned, add ownership and publication filtering before enabling multi-tenant use.

#### D) Ratings, loyalty, coupons and support remain globally addressable

1. Public ratings accept arbitrary `targetType/targetId` and optional caller-supplied name, phone and orderId; the inspected mutation does not verify that the target belongs to the caller's Shop or that the order is owned by that customer. Public summary/latest queries also lack Shop ownership filtering. Validate target ownership and order/customer relationship, and constrain reads to public approved targets.
2. Club registration/status are keyed by phone alone. Status returns customer identity, points, tier, referral code, order count and recent loyalty transactions. A phone number is not an authentication factor; expose membership details only after phone verification or a secure account session.
3. `club.earn` accepts caller-supplied phone, orderId and amount; its duplicate lookup is by orderId and type globally, while the points award helper resolves Customer by phone only. It does not verify a completed, paid order, matching customer, Shop or authoritative order total. Points must be computed from the persisted eligible order/payment state in a tenant-scoped idempotent transaction.
4. `club.spin` accepts an arbitrary phone and can create global coupon/contest records; awardPoints again looks up customer by phone alone. Coupon listing and validation are global; `applyCoupon` increments usedCount separately from redemption and is vulnerable to concurrent over-redemption unless usage is reserved/updated conditionally in a transaction. VIP eligibility is also phone-only.
5. Public support `myTickets` returns tickets and replies for a supplied phone without proving phone ownership. Public `reply` accepts caller-controlled `author: 'STAFF'`, allowing a guest to create a staff-attributed reply; ticket rating also updates by ticket ID alone. Staff inbox/reply/resolve use global READ/WRITE permissions and unscoped ticket queries, not Shop-specific authorization.
6. Required design: tenant ownership for customer-facing records where appropriate; verified customer identity; signed, scoped recovery/tracking tokens; authoritative order/payment validation; conditional coupon redemption; and Shop-scoped staff support operations. Keep truly global platform coupons/spaces separate from tenant resources by explicit model/policy rather than accidental unscoped queries.

#### E) Staff and inventory confirmations

1. The staff endpoints reconfirm the prior 11.30–11.31 findings: user list/create/update/reset/remove/section assignment/account lock and login/audit views are global-user operations. Target users are addressed by user ID without proving active-Shop membership. `User.active` is account-wide, and section grants are global.
2. `warehouse.overview` and `warehouse.ingredients` query Stock, movements, Warehouse and Ingredient without Shop filters. `warehouse.move` selects Stock by ingredient+warehouse only, updates it by row ID, and creates new Stock/MovementLog using `ctx.user.shopId ?? 'aram-main'`. The fallback can create records under a fixed tenant when request scope is missing.
3. `warehouse.move` maps every type except IN to a negative stock adjustment. In particular TRANSFER is not a paired source/destination transfer; WASTE and OUT share the same stock arithmetic without a distinct reason/approval contract. The mutation is not wrapped in one transaction with verified Ingredient/Warehouse/Stock ownership, sufficient-quantity condition and audit lineage.
4. No test or mutation was run against shared data. These are source-level findings and should be verified with isolated negative tests after the tenant and inventory contracts are approved.

#### F) Prioritized acceptance gates

- **P0:** secure public receipt and support ticket retrieval/reply; remove caller-controlled STAFF attribution; tenant-scope pulse, public menu, ratings, staff support and warehouse reads/writes; validate dine-in table ownership; remove `aram-main` fallback; verify customer phone/order before loyalty awards.
- **P1:** introduce tenant-effective role/section/permission resolution; transactional conditional coupon redemption; atomic warehouse transfer and explicit waste workflow; shared rate limiting; explicit Shop ownership/publication policy for spaces and public catalog.
- **P2:** two-Shop integration tests for public catalog/order/table/receipt/ratings/club/support; staff cross-Shop negative tests; concurrent coupon and stock-movement tests; production-safe observability for denied cross-tenant access.

**Impact assessment:** kitchen/POS order operations contain several explicit Shop predicates, but ARAM's global identity gates and public endpoints remain the dominant multi-tenant risks. The largest newly confirmed exposure surfaces are public receipt detail, public support impersonation/retrieval, phone-only loyalty access/awards, global dashboard aggregates and global warehouse operations. Phase 00 remains an audit/design phase; no implementation is authorized by this section.


### 11.34 — Cross-module authorization consumers: shared auth adapter, finance, analytics, CRM, purchasing and payments

**Audit baseline:** `06a905fbfc55392a38a2a99cbd241974462618ad`. Read-only re-inspection of `packages/core/src/context.ts`, `packages/core/src/trpc.ts`, `packages/core/src/rbac.ts`, `modules/auth/src/routers/trpc.ts`, analytics, finance, financial-account and accounting-mapping routers, CRM, purchasing, payments and inventory routers/services. GitHub code-search returned no indexed matches for the broad `ctx.user.*` queries, so this entry is a targeted file-level review, not a claim of exhaustive repository-wide call-site enumeration. No runtime, schema, migration or test files changed.

#### A) Shared authentication and authorization adapters

1. Core `createContext` still resolves Host→Shop and independently loads the authenticated User's first Shop relation (`take: 1`), then sets `shopId: shop?.id ?? user.shops[0]?.id ?? null`. It does not prove that the authenticated User has an active relationship with the exact Host Shop. This is the primary tenant identity blocker.
2. Core `authedProcedure` validates only that `ctx.user` exists. Core `protectedProcedure` is an alias of `authedProcedure`; it does not enforce a Permission or warehouse scope. Therefore any router importing core `protectedProcedure` must add its own effective tenant capability checks.
3. Core `scopedProcedure` evaluates the global `ctx.user.role` using the global role→permission matrix. It is stronger than authentication-only access, but still does not resolve role or permission from a selected ShopMembership.
4. Auth module's separate `protectedProcedure(permission, scopeGetter)` adapter also reads the global role and global `warehouseIds`. It calls `RBACService.enforcePermission` and `enforceScope`, but neither check establishes membership in the Host Shop.
5. `RBACService.GLOBAL_SCOPE_ROLES` exempts both `SUPER_ADMIN` and ordinary `MANAGER` from warehouse-ID scope checks. This is a significant policy shortcut: a tenant manager receives global warehouse-scope bypass under this adapter. Platform-wide authority must not be inferred from a tenant manager role; platform support should be a separate audited capability.
6. The core role matrix gives ADMIN and SUPER_ADMIN `ALL_PERMISSIONS`; MANAGER receives generic READ/WRITE/DELETE/MANAGE_USERS plus payment and finance permissions. This global matrix cannot express different privileges for the same person in different Shops and makes generic permissions too broad for sensitive finance and staff operations.

#### B) Module-by-module impact confirmed in current branch

| Module | Observed router contract | Tenant migration requirement |
|---|---|---|
| Analytics | All three routes use core `scopedProcedure('analytics:read')` and require `ctx.user.shopId`; service methods for sales and shifts require Shop ID. `getTopProducts` service accepts optional Shop ID and conditionally omits its Shop predicate. | Resolve analytics permission from active membership; make Shop ID mandatory in service contract and retain it in every query, including direct service calls. |
| Finance | Finance routes use core scoped procedures for finance read/manage and pass required Shop ID to service calls for fiscal periods, returns, voucher drafts/post/reversal, settlement drafts and reports. | Preserve explicit Shop-scoped service contracts; split high-impact posting, reversal, period close/reopen and return approval into deliberate tenant capabilities rather than broad finance manage if role design requires it. |
| Financial accounts / mappings | Both routers use scoped finance read/manage and pass required Shop ID to service methods. | Same membership-derived capability dependency; verify referenced ChartOfAccount belongs to the same Shop in service and database invariants. |
| CRM | Uses core authentication-only `protectedProcedure`; checks non-null Shop ID then passes it to createCustomer/review service methods. | Add tenant CRM capabilities; preserve Shop predicates inside service and review target ownership; direct service calls must not accept untrusted arbitrary Shop scope. |
| Purchasing | Uses core authentication-only `protectedProcedure`; requires Shop ID for invoice creation. Supplier creation writes a global Supplier because Supplier has no Shop ID. | Define global supplier directory vs tenant supplier relationship explicitly; protect supplier create/link/update and prevent cross-Shop invoice/warehouse references. |
| Payments | Uses core scoped procedures with payments:create/read/refund; requires Shop ID and passes actor ID to service methods. | Preserve fine-grained capabilities, resolve them from active membership, and verify actor membership/ownership in service-level mutation paths. |
| Inventory | Uses core authentication-only `protectedProcedure`; requires Shop ID and validates Order by ID+Shop before queue enqueue/status. | Add tenant inventory capability; retain the queue/worker's authoritative Shop predicates and test direct/forged calls. |

#### C) Additional implementation implications

1. `analyticsService.getTopProducts` is the clearest reviewed example where the Router currently supplies Shop ID but the service API permits omission. Tighten the service contract before exposing it through other callers.
2. Finance and payments have relatively mature explicit Shop ID plumbing compared with CRM, purchasing and inventory authorization gates. They should be migrated by replacing the identity/capability source, not by removing existing resource-level Shop predicates.
3. Supplier is intentionally modeled as global in the purchasing router comment, while PurchaseInvoice creation is Shop-scoped. Decide whether a global Supplier is a shared catalog entity with a tenant-owned Supplier relationship, or whether Supplier itself becomes tenant-owned; do not silently reinterpret existing rows.
4. Generic `MANAGE_USERS` and generic READ/WRITE should not be treated as sufficient authorization for staff identity, finance posting, refunds, inventory adjustment or platform administration. Introduce explicit domain capabilities and audit the actor, target Shop, target resource and reason for privileged actions.
5. The branch's current code-search index did not return results for broad `ctx.user.role`, `ctx.user.shopId`, `ctx.user.warehouseIds`, `ctx.user.sections` or `prisma.user.findUnique` queries. The file-level inventory therefore remains incomplete until a reliable local/repository-wide search is run against the exact branch.

#### D) Acceptance gates before any membership migration

- Context integration tests prove user A cannot access Host Shop B, even if the user has a different first Shop relation or a global role with broad permissions.
- Auth-module protected procedures deny cross-Shop requests before resource resolver execution; MANAGER no longer bypasses tenant warehouse scope.
- Finance, payments, analytics, CRM, purchasing and inventory tests cover both positive same-Shop and negative cross-Shop reads/writes.
- Direct service contracts require explicit tenant scope where data is tenant-owned; optional Shop ID must not silently widen queries.
- Supplier ownership/shared-directory policy, tenant finance capability matrix and platform-admin separation are approved before schema changes.
- The complete role/warehouse/section call-site inventory is produced using a reliable exact-branch search; failed/empty GitHub search results are not counted as proof that no call sites exist.

**Impact assessment:** Finance and payments already carry Shop ID through most reviewed service calls, while CRM, purchasing and inventory still use authentication-only gates. Across all modules, however, authorization remains anchored to the global User role and context Shop resolution still lacks exact membership validation. Phase 00 remains open; no implementation is authorized by this audit entry.


### 11.35 — Warehouse assignment, section grants, session claims and platform impersonation

**Audit baseline:** `4f38ad61c8513637c97ee821ca9b9c7129a01e15`. Read-only inspection of the Prisma User/Warehouse/Stock/StockMovementLog models, core request context, auth RBAC/warehouse scope helpers, authRouter session and impersonation flows, staff and warehouse UI adapters, middleware/routeGuard/StaffGate, and the warehouse-branch integration test. This is a focused audit of the identified consumers, not yet a mechanically exhaustive repository-wide call-site inventory. No runtime, schema, migration or test files changed.

#### A) Warehouse assignments are global string IDs, not tenant-bound memberships

1. Prisma `User.warehouseIds` is a global `String[]` with no relation or foreign key to Warehouse and no Shop/Branch key. `Warehouse` has `shopId` and optional `branchId`, but no relation to a user assignment. The database therefore cannot guarantee that a user's assigned warehouse belongs to the active Shop or that the warehouse still exists.
2. Core context loads the raw `warehouseIds` array and copies it into every authenticated request context, independent of the Host-resolved Shop. The auth JWT also includes the same global warehouse IDs at session creation and impersonation.
3. Auth `protectedProcedure(permission, scopeGetter)` parses the context's warehouse IDs and delegates to `RBACService.enforceScope`. That check only tests string inclusion; it does not query Warehouse ownership or compare its Shop to the active tenant.
4. `RBACService.GLOBAL_SCOPE_ROLES` contains both `SUPER_ADMIN` and `MANAGER`, so either role bypasses the warehouse membership check. The bypass is not tied to an explicit platform capability, target Shop, reason or audit record. A tenant MANAGER should not receive implicit cross-warehouse/platform scope.
5. `modules/inventory/__tests__/warehouse-branch-assignment.integration.test.ts` tests warehouse→branch same-Shop assignment and legacy null branch behavior. It does not test User→Warehouse assignment, membership lifecycle, a warehouse belonging to another Shop, or a forged/stale warehouse ID.
6. Required design: replace global user warehouse IDs with ShopMembership-scoped warehouse grants (or an explicit membership-scope relation); enforce both active membership and Warehouse.shopId equality on every request/service; define branch inheritance and legacy unassigned warehouse policy; remove manager bypass; audit exceptional platform access.

#### B) Section assignments and staff UI are also global

1. Prisma `User.sections` and `User.sectionsManaged` are global fields. `hasSection` reads them by user ID and falls back to a role-default section list derived from global `User.role`. Neither explicit nor default section access is Shop-specific.
2. ARAM staff endpoints list users and mutate section access by global User ID. The staff UI's `effectiveSections` repeats the same role-default logic client-side; it is a presentation projection, not an authorization boundary.
3. `staff.create` creates a global User with a global role and does not create a Shop membership. `setAccess` writes global sections; `setActive` changes account-wide `User.active` and increments global `tokenVersion`. These are distinct lifecycle dimensions: account disable, Shop membership status, and Shop-specific section grants must remain separate.
4. The staff UI allows role selection including ADMIN and SUPER_ADMIN and displays role-default sections. This is not a tenant-role model and can lead operators to believe that assigning a global role is equivalent to granting a specific Shop role.
5. Required design: staff management must operate on a ShopMembership ID or (userId, activeShopId) pair, never a bare global user ID for tenant-scoped role/section changes. Separate identity administration (email/mobile/password/account disable) from tenant employment, role, warehouse and section grants.

#### C) Session and impersonation claims need tenant-aware semantics

1. Auth `startSession` signs the global User role and warehouseIds into the JWT. Core context re-fetches the current User role and warehouseIds from the database, which reduces stale-claim reliance for these context fields, but still has no active Shop membership resolution.
2. `auth.me` returns global role and warehouseIds. Login/register responses expose the same global role and warehouse assignment. The client session model and route gates consequently represent global account role, not a selected Shop capability set.
3. `auth.impersonate` checks only global role hierarchy, loads the target user by ID, creates a session for the target, records an audit event with actor and target, and signs the target's global role/warehouse IDs. The inspected flow does not require the actor to select/authorize a target Shop, prove that the actor has platform-level impersonation authority, or bind the impersonation to a Shop-scoped reason/policy.
4. The existing audit record is a positive control, but it does not by itself authorize cross-tenant impersonation. Platform support should use a separate platform capability, explicit target Shop, reason, time-bounded session, clear impersonation banner, and immutable audit of actor/target/tenant/actions.
5. The client writes `aram_role` as a JavaScript-managed cookie; middleware and `StaffGate` use global role allowlists for navigation. The code comments correctly describe middleware as a UI/surface gate and state that real enforcement is in tRPC. A forged cookie can alter redirects or surface visibility, but must never grant API/data access. Keep these gates explicitly non-authoritative.
6. `middleware.ts` matcher includes dashboard/admin/POS/kitchen/inventory/shifts/staff but not accounting, despite route guard definitions including accounting. This is a route-coverage inconsistency, not a substitute for backend authorization.

#### D) Required policy decisions and acceptance tests

- Decide the tenant role representation and its relationship to section/warehouse grants; a user may hold different roles and scopes in different Shops.
- Decide whether a Shop owner has implicit all-warehouse/all-section scope or explicit grants, and define safe owner transfer/revocation invariants.
- Define platform SUPER_ADMIN capabilities separately from tenant ADMIN/MANAGER. Do not encode platform scope as a role-based warehouse bypass.
- Model warehouse grants with referential integrity to a Shop-owned Warehouse; reject nonexistent, stale, cross-Shop and cross-branch IDs.
- Model section grants per membership and validate section names against the tenant's enabled operational areas.
- Test user A assigned to warehouse A cannot query/mutate warehouse B even when both IDs are forged into a token or legacy array; test MANAGER receives no implicit cross-Shop bypass.
- Test section access independently for two Shops for the same user; revoke/suspend one membership without affecting the other; account disable remains global and invalidates sessions.
- Test impersonation actor capability, target membership, selected Shop, reason, expiry, audit actor/target and prevention of role escalation.
- Treat route middleware and client StaffGate as UX only; backend tRPC and service/database checks must independently deny unauthorized access.

**Impact assessment:** warehouse and section authorization are both attached to the global User record and lack database-enforced tenant ownership. Session and impersonation flows carry global claims, while UI route gates mirror those claims but are explicitly non-authoritative. The ShopMembership migration must therefore include staff lifecycle, warehouse grants, section grants and platform impersonation policy—not only a new membership table. Phase 00 remains open; no implementation is authorized by this audit entry.


### 11.36 — Proposed target authorization model: ShopMembership, tenant roles and scoped grants

**Audit baseline:** current branch at `4af5122ac2e8050b0cbeeda1f67459ce97ac709f`. Inspected `Shop.ownerId`, implicit `User.shops`, `User.role/warehouseIds/sections/sectionsManaged/active`, `Branch`, `Warehouse`, core RBAC matrix, auth procedures, auth session/impersonation, and ARAM staff CRUD. This entry is a proposed design contract for review, not an approved migration plan. No runtime/schema/migration/test code changed.

#### 1) Separate four independent identity and authorization dimensions

- **Global account (User):** identity, login credentials, email/mobile, global account enabled/disabled, tokenVersion. `User.active=false` disables the entire account and revokes all sessions. It must not be used to suspend employment in only one Shop.
- **Shop membership:** the relationship between one User and one Shop, with its own lifecycle (INVITED, ACTIVE, SUSPENDED, REVOKED), invitation/activation/revocation timestamps and actor references. One User may have multiple independent memberships.
- **Tenant authorization:** a role and optional explicit permission overrides attached to that membership. The same User can be OWNER in one Shop, MANAGER in another, and STAFF in a third. Global `User.role` must no longer be the source of tenant permissions.
- **Platform authorization:** capabilities for operating the SaaS platform across tenants. This is not a Shop membership and must not be inferred from a tenant ADMIN/MANAGER role.

#### 2) Proposed logical entities and constraints

**ShopMembership**
- `id`, `userId`, `shopId`, `status`, `tenantRole`, `createdAt`, `updatedAt`, `invitedAt`, `activatedAt`, `suspendedAt`, `revokedAt`, `invitedByUserId`, `activatedByUserId`, `revokedByUserId`.
- Unique constraint on `(userId, shopId)`; indexes for `(shopId, status)` and `(userId, status)`.
- Only ACTIVE membership can authorize normal tenant requests. INVITED/SUSPENDED/REVOKED must be denied regardless of a valid global login session.
- Keep membership history/audit; reactivation changes status and actor/timestamps rather than creating ambiguous duplicate memberships.

**TenantRole (proposed initial fixed roles)**
- OWNER: full authority within exactly one Shop, including ownership and membership administration; cannot access another Shop merely by being an owner.
- ADMIN: broad operational/configuration authority within the Shop; cannot transfer ownership or exercise platform capabilities.
- MANAGER: delegated operational authority within the Shop; no implicit cross-Shop or global warehouse bypass; sensitive finance, refunds, role assignment and destructive actions may require explicit permissions.
- STAFF: minimum baseline; permissions/sections granted for the person's actual duties.
- CUSTOMER is not a tenant staff role. Public customers remain global identities or customer profiles and receive no staff membership merely by registering.
- Whether to allow custom tenant roles is intentionally deferred. Start with a small fixed role set plus explicit permission grants/overrides; avoid reusing global `SystemRole` as tenant role.

**MembershipWarehouseGrant**
- Join membership to Warehouse; unique `(membershipId, warehouseId)`; foreign keys must ensure the warehouse belongs to the same Shop as the membership.
- A tenant role may grant all warehouses within that Shop only where explicitly defined by policy (e.g. OWNER); do not implement this as a global role bypass.
- Branch restriction, if required, should be represented explicitly (e.g. membership branch grants) or derived only from the assigned warehouses' validated branch. Never accept a client-provided warehouse ID without verifying its Shop and membership grant.

**MembershipSectionGrant**
- Join membership to a canonical section key (initially kitchen, pos, inventory; extend only from a server-controlled registry). Unique `(membershipId, sectionKey)`.
- Role defaults are server-side policy defaults; explicit grants/denials must be stored per membership, not on User. Decide and document precedence before migration. Recommended precedence: platform capability for platform-only operations; otherwise active membership required; explicit membership denial overrides role default; explicit grant can add an allowed capability but cannot exceed a role's ceiling.
- Avoid client-side `effectiveSections` as an authorization source; it may only render the effective permissions returned by the server.

**PlatformAccess / PlatformRole**
- Separate platform role/capability assignment from tenant role. Initial capabilities should be narrowly named (e.g. tenant support read, tenant support impersonate, platform billing/admin) and assigned to a small controlled set of accounts.
- Platform operators do not become members of every Shop. Every cross-tenant operation must specify target Shop, required capability, reason/ticket, expiry where relevant, and immutable audit evidence.

#### 3) Owner invariants and lifecycle

- Every Shop must have exactly one authoritative `ownerId`; that owner must have one ACTIVE OWNER-capable ShopMembership for the same Shop.
- Shop creation and initial owner membership creation must occur in one database transaction.
- Ownership transfer must be atomic: verify current owner authority, verify target is eligible, update `Shop.ownerId`, demote/revoke prior owner's OWNER membership as policy dictates, activate/promote target OWNER membership, and write audit event in one transaction. Never leave a Shop ownerless or with two effective owners.
- Owner cannot be removed, suspended or have the final ownership capability revoked until ownership is transferred. Staff removal means membership revocation, not deletion of the global User.
- Shop closure/suspension is separate from owner/member status and blocks tenant access according to Shop lifecycle policy.

#### 4) Request authorization contract

1. Validate token and live Session; validate global User exists, is globally active, and tokenVersion matches.
2. Resolve tenant from trusted Host/domain (or another server-validated tenant selector). Never accept arbitrary shopId from client input as the authority for request scope.
3. For ordinary tenant operations, require exact ACTIVE `(userId, resolvedShopId)` membership. Do not use `user.shops[0]` or any first-membership fallback.
4. Resolve tenantRole, permission set, section grants and warehouse/branch scope from that membership. Check resource ownership by both resource ID and resolved Shop in the same query/transaction.
5. A platform operation follows a separate procedure: validate platform capability, explicit target Shop, reason, and audit; do not silently bypass tenant checks through SUPER_ADMIN or MANAGER.
6. Return a server-derived effective authorization context; never trust role/section/warehouse claims from client cookies or JWT as the final authority. Cache only with membership/permission version invalidation rules.

#### 5) Session and tenant switching policy

- A global login session may be used across multiple Shops, but each request must independently resolve and validate the exact Shop membership. Host changes must not carry authorization from the previous Shop.
- If a user explicitly switches Shops inside one dashboard, the server must validate the destination membership and issue/update a server-controlled active tenant context; the client cannot simply set `shopId`.
- Session may record last/active Shop for UX and audit, but this value is not sufficient authorization. Re-check membership status on each request or use a rigorously invalidated cache.
- Membership suspension/revocation should invalidate that membership's effective access immediately without disabling the user's other Shop memberships. Global account disable/password reset may revoke all sessions.

#### 6) Migration and compatibility strategy (not yet approved)

- Preserve all existing implicit `User.shops` pairs as candidate memberships; do not assume every pair is active staff or assign a role solely from the global role.
- For each Shop, reconcile `Shop.ownerId` and ensure the owner pair exists; flag missing, duplicate/ambiguous and inconsistent pairs for manual resolution.
- Existing global `User.role`, `warehouseIds`, `sections`, and `sectionsManaged` are ambiguous across tenants. Do not copy the same global grants into every Shop. Build a per-Shop reconciliation report and require explicit mapping/approval for each existing staff assignment.
- Keep `User.active` as account-wide status. Do not translate it into membership status without review.
- Use staged migration: inventory and backup; candidate membership backfill; owner reconciliation; per-Shop role/grant mapping; dual-read comparison; tenant isolation tests; controlled cutover; remove legacy reads only after parity and rollback criteria are met.
- Compatibility projection of legacy `User.role` may be retained temporarily for customer/global account classification and old UI, but it must not authorize tenant operations during/after cutover.

#### 7) Required acceptance matrix before implementation

- Same user has different roles in Shop A and Shop B; requests on each Host resolve only that Shop's active membership.
- User with no membership, invited, suspended or revoked membership is denied even with a valid session and forged `aram_role` cookie.
- Warehouse A cannot be read or mutated from Shop B; forged IDs, stale IDs and cross-branch IDs are denied.
- Section access in one Shop does not leak into another; role defaults and explicit grants/denials follow the documented precedence.
- Shop owner has required membership; transfer is atomic; previous owner loses owner powers; final owner cannot be removed accidentally.
- Manager in Shop A cannot bypass warehouse checks or access Shop B; tenant ADMIN cannot perform platform operations.
- Platform support impersonation requires explicit capability, target Shop, reason, expiry, clear actor/target audit and no privilege escalation.
- Suspending one membership does not affect other memberships; global account disable blocks all sessions and all Shops.
- Every sensitive mutation records actor, target Shop, target entity, action, reason and timestamp.

**Proposed decision status:** suitable as the target model for detailed design, but not yet approved for schema implementation. Open decisions: custom roles vs fixed roles; explicit deny representation; branch grants vs warehouse-derived branch access; platform capability granularity; invitation acceptance and owner-transfer UX; customer identity separation; exact Shop lifecycle states. Phase 00 remains open until these decisions and legacy-data reconciliation rules are approved.


### 11.37 — Proposed tenant role and capability matrix: role templates, section grants and platform authority

**Design baseline:** follows the ShopMembership target model in 11.36 and the current RBAC/consumer findings in 11.29–11.35. This is a policy proposal for review, not an approved permission catalogue or implementation specification. No runtime code, Prisma schema, migration, seed, test or UI file was changed in this step.

#### 1) Authorization dimensions: do not collapse role, job profile and resource scope

The target authorization decision should evaluate four independent dimensions:

1. **Tenant role (ShopMembership.tenantRole):** establishes the maximum authority within one Shop. Proposed fixed roles: OWNER, ADMIN, MANAGER and STAFF.
2. **Job profile / duty template:** describes operational work (CASHIER, WAITER, KITCHEN, SUPPORT, INVENTORY_MANAGER). These are not global SystemRole values and must not independently grant access. A profile is a reusable capability-default bundle bounded by the tenant role.
3. **Section and resource grants:** MembershipSectionGrant controls operational surfaces such as POS, kitchen, inventory, accounting and support; MembershipWarehouseGrant limits warehouse resources. Neither overrides membership status, Shop ownership checks or the role's maximum capability ceiling.
4. **Platform authority:** separately assigned SaaS capabilities. Platform authority is not a tenant role, not a Shop membership and not a warehouse-scope bypass.

Proposed effective-permission rule: the global account and session must be valid; the user must have an ACTIVE membership for the resolved Shop; the tenant role must permit the capability; required section and warehouse grants must be present; and the target resource must belong to that Shop. Platform-only operations use a separate capability check with explicit target Shop and audit context.

#### 2) Proposed tenant-role authority matrix

Legend: **Full** = proposed default authority within the Shop, subject to ownership/resource invariants; **Manage** = may administer the domain but cannot transfer ownership or grant authority above their own ceiling; **Limited** = only explicitly delegated capabilities; **No** = denied by default. These defaults require product-owner approval.

| Capability domain | OWNER | ADMIN | MANAGER | STAFF |
|---|---|---|---|---|
| Shop profile, branches and operational settings | Full | Manage | Limited | No |
| Membership invitations and routine staff administration | Full | Manage, bounded by own ceiling | Delegated only | No |
| Assign/revoke sensitive roles and grants | Full, audited | Limited; never OWNER or above own ceiling | No by default | No |
| Ownership transfer / authoritative owner change | Full, protected workflow | No | No | No |
| POS and order operations | Full | Manage | Manage | Granted duties only |
| Kitchen and preparation operations | Full | Manage | Manage | Granted duties only |
| Menu, recipe and pricing configuration | Full | Manage | Delegated only | No by default |
| Inventory and warehouse operations | Full | Manage | Granted resource scope | Granted duties and warehouses only |
| Purchasing and supplier operations | Full | Manage | Delegated only | No by default |
| Accounting setup, chart of accounts and fiscal periods | Full | Manage, subject to controls | Read/limited only if approved | No by default |
| Financial reports and balances | Full | Manage | Explicit read capability | No by default |
| Voucher post/reverse and period close/reopen | Full with audit and controls | Explicit capability; not implied by ADMIN | No by default | No |
| Payment capture, refund and settlement | Full subject to lifecycle | Explicit per action | Explicit narrow capability | Only permitted cashier actions |
| Payroll and employee-sensitive records | Full, restricted and audited | Explicit; not implied by staff administration | No by default | No |
| Bulk customer, employee or financial export | Full, purpose/audit controlled | Explicit per data class | No by default | No |
| Audit log access | Full | Read/manage within Shop | Limited read if delegated | No |
| Platform billing, platform configuration and cross-tenant support | No, absent separate platform assignment | No | No | No |

**Boundary:** OWNER is powerful only inside the owned Shop. ADMIN is not equivalent to OWNER and must not automatically inherit every sensitive financial, privacy or ownership capability. MANAGER is never a global-scope role.

#### 3) Job profiles are capability bundles, not authorization roles

The following is a proposed starting point. Profiles should be tenant-scoped assignments or server-controlled templates, never inferred from legacy User.role. Every profile remains bounded by the tenant role and explicit resource grants.

| Job profile | Typical section grants | Candidate capabilities | Explicit exclusions by default |
|---|---|---|---|
| CASHIER | POS; optionally receipts | Open assigned register/shift, create orders, accept enabled payment methods, print receipts, view own shift totals | Chart-of-account changes, voucher posting, refunds/voids above policy limits, payroll, bulk export |
| WAITER | Dine-in/order service; optionally POS read | Create/update permitted table orders, send orders to kitchen, view assigned tables and order status | Cash drawer close, refund, inventory adjustment, financial reports |
| KITCHEN | Kitchen | View preparation queue, advance permitted preparation states, record allowed item availability | Customer financial data, payment/refund, menu price changes, unrestricted stock adjustment |
| SUPPORT | Support | View/respond to Shop support tickets and minimum context needed for a ticket | Impersonation, cross-Shop access, unrestricted export, payment/refund or account administration |
| INVENTORY_MANAGER | Inventory; warehouse grants | View stock, receive/transfer/adjust/count stock where separately permitted | Financial-account management, voucher posting, payroll, ungranted warehouses |
| PURCHASING_OPERATOR (future) | Purchasing; inventory receive | Draft purchase requests/orders and receive approved goods in assigned warehouses | Global supplier policy changes, invoice approval/posting where separation applies |
| ACCOUNTING_OPERATOR (future) | Accounting | Prepare vouchers and view permitted ledgers/reports | Posting/reversal/period close unless separately granted |
| ACCOUNTING_APPROVER (future) | Accounting | Approve/post eligible vouchers and periods within delegated limits | Creating and approving the same sensitive transaction where dual control applies |

A person may have multiple profiles in one Shop, but combining profiles must not silently increase the tenant-role ceiling. High-risk workflows may require a second authorized actor.

#### 4) Proposed capability catalogue and scope keys

Use stable server-defined capability identifiers, reconciled with the existing Permission enum before adoption. Names below are illustrative, not approved final identifiers.

- **Shop and membership:** shop:settings:read/manage; membership:read/invite/suspend/revoke; membership:role:assign; membership:grant:manage; shop:ownership:transfer.
- **POS and orders:** pos:read; pos:order:create/update; pos:discount:apply/override; pos:shift:open/close; pos:payment:cash:capture; pos:payment:card:capture; pos:refund:request/approve; pos:order:void.
- **Kitchen and menu:** kitchen:queue:read; kitchen:order:advance; menu:read/manage; recipe:read/manage; menu:price:manage.
- **Inventory and purchasing:** inventory:read/receive/transfer/adjust/count; inventory:waste:record; warehouse:grant:manage; purchasing:read/draft/approve/post; supplier:manage.
- **Finance and payments:** finance:reports:read; finance:accounts:read/manage; finance:voucher:draft/post/reverse; finance:period:close/reopen; payments:intent:create; payments:capture:manual; payments:refund:request/approve; payments:settlement:reconcile.
- **People, privacy and exports:** staff:profile:read/manage; payroll:read/manage; data:customer:export; data:staff:export; data:finance:export; audit:read.
- **Platform-only examples:** platform:tenant:support:read; platform:tenant:impersonate; platform:billing:manage; platform:configuration:manage. Tenant roles and job profiles must never grant these.

A capability string alone is insufficient: evaluate Shop ID, section key, warehouse/branch, record ownership and action-specific conditions.

#### 5) Section grants versus warehouse grants

MembershipSectionGrant answers: "May this membership enter/use this operational section in this Shop?" Candidate canonical keys include dashboard, pos, dine_in, kitchen, orders, inventory, warehouse, purchasing, accounting, reports, staff, support and reservations. Final keys must be reconciled with actual routes/modules and enabled Shop features.

MembershipWarehouseGrant answers: "Which Warehouse resources may this membership operate on?" It must be tenant-consistent with the membership's Shop and replace global string arrays as the authority. Branch restrictions must be explicit or derived from validated assigned warehouses under an approved rule.

Section access does not imply every capability in that section. Accounting-section access does not automatically permit voucher posting, refund approval, payroll or financial export. Inventory-section access does not imply every warehouse or stock-adjustment permission.

#### 6) High-risk actions require action-specific policy

The following remain unresolved and require explicit approval:

- **Discounts:** maximum percentage/amount by role, per-order ceiling, item/category restrictions, manager override and reason/audit requirements.
- **Refunds and voids:** distinguish request, approval and execution; define thresholds, partial refunds, original-method restrictions and whether a different actor must approve.
- **Cash drawer:** distinguish open, cash-in/out, close, variance acknowledgement and reopening; define approval and linkage to shift/payment evidence.
- **Financial posting:** separate draft, submit, approve, post and reverse; require balanced entries, source linkage, open fiscal period and immutable audit. Consider maker-checker for high-value/manual vouchers.
- **Payroll:** separate employee profile from salary, bank details, payslip and payroll execution; enforce least privilege.
- **Exports:** separate read from bulk export; classify customer, employee and financial data; require reason, audit, limits and possibly step-up authentication.
- **Membership administration:** prevent an administrator/manager from assigning a role, section, warehouse or capability above their own delegation ceiling. Tenant grants can never create platform capabilities.
- **Ownership:** dedicated atomic workflow, not a normal role edit; require current-owner verification, target acceptance, audit and last-owner protection.

Until thresholds and workflows are approved, default to deny sensitive operations rather than infer broad permission from OWNER/ADMIN/MANAGER labels.

#### 7) Platform Super Admin is a separate security plane

The legacy global SUPER_ADMIN value must not translate into tenant OWNER/ADMIN or automatically bypass tenant resource scope. A platform operator receives only explicitly assigned platform capabilities. Every tenant support/impersonation action requires:

- authenticated platform actor with the exact capability;
- explicit target Shop and, where applicable, target membership/resource;
- reason or support-ticket reference;
- short expiry and revocation path for elevated/impersonated sessions;
- clear UI indication of support/impersonation mode;
- immutable audit containing actor, target Shop, target user, capability, reason, start/end and sensitive actions;
- no privilege escalation beyond the target user's effective tenant permissions unless a separately named and approved break-glass capability exists.

A break-glass workflow, if required, must be rare, time-limited, separately approved and reviewed. It must not be a blanket SUPER_ADMIN exemption in warehouse or tenant authorization helpers.

#### 8) Proposed permission precedence and evaluation order

1. Reject invalid/revoked session, globally disabled account or stale token version.
2. Resolve Shop from trusted tenant routing and require exact ACTIVE ShopMembership.
3. Resolve the membership tenant role and its approved capability ceiling.
4. Evaluate the action capability and any required job-profile default; profiles may add only capabilities allowed by the role ceiling.
5. If section-gated, require the relevant enabled section grant.
6. If warehouse/branch-scoped, require a valid membership grant and verify resource ownership in the same Shop.
7. Apply record-level conditions, amount/discount limits, approval separation, state transition and idempotency.
8. Record audit evidence for sensitive reads/actions and all high-impact mutations.
9. Platform-only operations evaluate the separate platform capability with target Shop, reason, expiry and audit; they must not silently satisfy tenant permissions.

Recommended precedence: explicit deny overrides a role/profile default; explicit allow may add only a capability below the tenant role ceiling; no grant overrides membership status, Shop ownership, resource scope, approval requirements or platform separation. Whether to persist explicit-deny rows or derive deny from absence remains open.

#### 9) Acceptance matrix before implementation

- STAFF + CASHIER can perform permitted POS actions but cannot read accounting reports, export customer lists or approve refunds.
- STAFF + KITCHEN can operate the kitchen queue but cannot access the POS cash drawer or warehouse adjustments.
- INVENTORY_MANAGER is limited to explicitly granted warehouses; forged, stale and foreign-Shop warehouse IDs are rejected.
- WAITER operates only assigned tables/orders under the approved table/branch policy.
- SUPPORT cannot impersonate or cross Shops without separate platform capability and audited target-Shop workflow.
- MANAGER can perform delegated operations but cannot bypass warehouse scope, grant OWNER/ADMIN or use platform capabilities.
- ADMIN cannot transfer ownership or automatically post/reverse vouchers, approve every refund, view payroll or export every dataset.
- OWNER can administer only their Shop and cannot access platform billing/configuration or another Shop by virtue of ownership.
- Maker-checker controls reject the same actor completing both steps when policy requires distinct actors.
- Explicit section denial, suspended/revoked membership and disabled account deny access before resolver/service data access.
- Every high-risk capability is tested through router and direct service entrypoints; UI visibility is not enforcement evidence.
- Platform support is denied without target Shop, reason, expiry and audit; tenant roles never satisfy platform capability checks.

#### 10) Open decisions and recommended review order

1. Approve/revise the four-layer separation: tenant role, job profile, section grant and warehouse grant.
2. Approve fixed initial tenant roles and whether custom role definitions are deferred beyond MVP.
3. Approve the canonical section registry and exact existing route/module mapping.
4. Decide whether job profiles are persisted assignments, grant templates or onboarding presets; avoid a second competing authorization source.
5. Define discount/refund/void/cash-drawer thresholds and maker-checker rules.
6. Define financial posting, payroll and data-export privilege boundaries.
7. Decide whether explicit deny is persisted and specify cache/version invalidation.
8. Define platform capability assignment, break-glass and impersonation audit policy.
9. Map every existing Permission enum value and legacy SystemRole to the proposed catalogue; do not infer mapping from similar names alone.

**Proposed decision status:** this matrix is a structured starting proposal, not an approved RBAC policy. Financial thresholds, refunds, payroll, export, membership delegation, custom roles, explicit-deny storage and platform break-glass remain unresolved. Do not implement the matrix or migrate legacy roles until the product owner reviews and approves it. Phase 00 remains open.



## 11.38 — Current RBAC inventory mapped against the proposed tenant role/capability model

**Status: repository-backed audit; target mapping is proposed, not approved for implementation.** This section records the exact RBAC definitions and representative authorization call sites inspected on `docs/accounting-phase-1-audit`. It does not claim a complete repository-wide call-site inventory: GitHub code search did not return usable results, so uninspected files must still be searched before Phase 00 sign-off.

### 11.38.1 — Authoritative current role and permission definitions

The current Prisma `SystemRole` enum contains exactly these nine values:

| Current SystemRole | Initial interpretation against 11.37 | Audit note |
|---|---|---|
| `ADMIN` | Candidate tenant administrator | Currently receives `ALL_PERMISSIONS`; no tenant membership boundary in the role matrix. |
| `MANAGER` | Candidate tenant manager | Currently receives broad generic, user-management, payment and financial-account permissions; also bypasses warehouse scope checks. |
| `INVENTORY_MANAGER` | Candidate inventory job profile / restricted staff role | Currently a global SystemRole, not a per-Shop job profile. |
| `CASHIER` | Candidate cashier job profile | Currently a global SystemRole. |
| `WAITER` | Candidate waiter job profile | Currently a global SystemRole. |
| `KITCHEN` | Candidate kitchen job profile | Currently a global SystemRole. |
| `SUPPORT` | Ambiguous: tenant support vs platform support | Currently a global SystemRole; must not be assumed to mean cross-tenant platform support. |
| `SUPER_ADMIN` | Candidate platform authority only | Currently receives `ALL_PERMISSIONS` through the same tenant RBAC matrix and bypasses warehouse scope. |
| `CUSTOMER` | Customer identity, not staff role | Receives no permissions in the current matrix. |

Important mismatches with 11.37:
- Proposed tenant roles `OWNER`, `ADMIN`, `MANAGER`, `STAFF` are not the current enum. In particular, there is no current `OWNER` or `STAFF` role.
- The current enum has no distinct PlatformAccess/PlatformRole model. `SUPER_ADMIN` is still a `SystemRole` and shares the tenant permission evaluator.
- Job-like values (`CASHIER`, `WAITER`, `KITCHEN`, `SUPPORT`, `INVENTORY_MANAGER`) are encoded as global roles rather than membership-scoped job profiles.
- `CUSTOMER` is mixed into the same enum as staff and administrator roles.

### 11.38.2 — Complete Permission enum vs current role matrix

The Prisma `Permission` enum contains 15 values. The core matrix in `packages/core/src/rbac.ts` assigns them as follows:

| Permission | ADMIN | SUPER_ADMIN | MANAGER | INVENTORY_MANAGER | CASHIER | WAITER | KITCHEN | SUPPORT | CUSTOMER |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `INVENTORY_READ` | ALL | ALL | — | ✓ | ✓ | — | — | — | — |
| `INVENTORY_ADJUST` | ALL | ALL | — | ✓ | — | — | — | — | — |
| `INVENTORY_MANAGE_SUPPLIER` | ALL | ALL | — | ✓ | — | — | — | — | — |
| `ORDERS_CREATE` | ALL | ALL | — | — | ✓ | ✓ | — | — | — |
| `ROLES_ASSIGN` | ALL | ALL | — | — | — | — | — | — | — |
| `READ` | ALL | ALL | ✓ | — | — | ✓ | ✓ | ✓ | — |
| `WRITE` | ALL | ALL | ✓ | — | — | — | — | ✓ | — |
| `DELETE` | ALL | ALL | ✓ | — | — | — | — | — | — |
| `MANAGE_USERS` | ALL | ALL | ✓ | — | — | — | — | — | — |
| `PAYMENTS_READ` | ALL | ALL | ✓ | — | ✓ | — | — | — | — |
| `PAYMENTS_CREATE` | ALL | ALL | ✓ | — | ✓ | — | — | — | — |
| `PAYMENTS_REFUND` | ALL | ALL | ✓ | — | — | — | — | — | — |
| `FINANCIAL_ACCOUNTS_READ` | ALL | ALL | ✓ | — | ✓ | — | — | — | — |
| `FINANCIAL_ACCOUNTS_MANAGE` | ALL | ALL | ✓ | — | — | — | — | — | — |
| `ALL_PERMISSIONS` | ✓ | ✓ | — | — | — | — | — | — | — |

`ALL` means the role receives `ALL_PERMISSIONS`, and `RBACService.hasPermission` treats that as satisfying every permission. It is not a separate least-privilege grant.

Observed implications:
- `ADMIN` and `SUPER_ADMIN` are indistinguishable at the permission-matrix level.
- `MANAGER` has `DELETE`, `MANAGE_USERS`, payment refund and financial-account management in addition to generic read/write.
- `ROLES_ASSIGN` exists in the enum but is not explicitly assigned by the core role matrix. Its actual use and whether it is checked anywhere remain to be exhaustively verified.
- There are no dedicated permissions in this enum for voucher posting/reversal, fiscal-period close/reopen, payroll, export, discount ceilings, cash drawer actions, section access, branch access or membership lifecycle. Some of these operations currently sit behind broad generic or finance scopes.

### 11.38.3 — Scope aliases and authorization entry points

The core `SCOPE_TO_PERMISSION` mapping currently translates:
- `catalog:read` and `analytics:read` → `READ`
- `catalog:write` → `WRITE`
- `payments:read/create/refund` → their matching payment permissions
- `finance:accounts:read/manage` and `finance:settings:read/manage` → financial-account read/manage permissions.

Consequences:
- Catalog and analytics read access are not separate capabilities; they collapse to generic `READ`.
- Catalog write collapses to generic `WRITE`, which is also granted to `MANAGER` and `SUPPORT`.
- Finance account scopes and finance settings scopes share the same two permissions.
- Fine-grained distinctions proposed in 11.37 cannot be expressed by the current Permission enum.

The inspected entry points show three materially different contracts:
1. `packages/core/src/trpc.ts`: `authedProcedure` authenticates; `protectedProcedure` is an alias of it. `scopedProcedure(scope)` translates a string scope and checks the global `ctx.user.role` against the core matrix.
2. `modules/auth/src/routers/trpc.ts`: the auth module wraps core `protectedProcedure` with a Permission check and optional warehouse check using global `ctx.user.role` and `ctx.user.warehouseIds`. This is a second API with the same name but a different signature/meaning.
3. `server/aram/aramRouter.ts`: defines a local `requirePermission` helper using the same global role matrix; representative checks use generic `MANAGE_USERS`, `READ`, `WRITE`, `INVENTORY_READ` and `INVENTORY_ADJUST`.

The following inspected router families use the indicated patterns:
- Analytics: `analytics:read` through core `scopedProcedure`.
- Catalog: `catalog:read/write` through its scoped procedure wrapper.
- Core finance and financial accounts/mappings: `finance:accounts:read/manage`; fiscal-year/period changes, returns, voucher creation/reversal/posting and account management share the broad manage scope.
- Payments: distinct `payments:create`, `payments:refund` and `payments:read` scopes.
- CRM, inventory, purchasing and parts of the orders/delivery surface use auth-only `protectedProcedure` or other patterns; these do not automatically enforce a Permission merely by being named protected.
- The inspected finance router therefore has a more explicit permission gate than the inspected CRM/inventory/purchasing routers, but all still rely on the global user role and the correctness of downstream shop scoping.

### 11.38.4 — Warehouse and tenant boundary mismatch confirmed in code

The inspected `RBACService.enforceScope` skips warehouse membership checks for both `SUPER_ADMIN` and `MANAGER` via `GLOBAL_SCOPE_ROLES`. The same service otherwise compares a requested warehouse ID to the global `User.warehouseIds` list.

The inspected Prisma schema confirms:
- `User.role`, `User.warehouseIds`, `User.sections` and `User.sectionsManaged` are global user fields.
- `User.shops` is an implicit many-to-many relation to Shop; no explicit `ShopMembership` model is present in the inspected schema.
- `Shop.ownerId` identifies an owner User, but the schema has no explicit owner membership record/invariant.
- `Warehouse` has a required `shopId`; the global `User.warehouseIds` field itself has no relational Shop-bound grant.
- The inspected `createContext` resolves Shop from Host but selects an arbitrary first related Shop for the user (`take: 1`) and sets `shopId` to the Host Shop without verifying that the user belongs to it. This confirms the previously documented context/membership gap; it is not fixed by the role matrix.

### 11.38.5 — Proposed conceptual migration map (not an implementation instruction)

| Current construct | Proposed target from 11.37 | Required treatment before implementation |
|---|---|---|
| `ADMIN` | Tenant `ADMIN` | Remove global authority assumption; map only after per-Shop membership and capability policy are approved. |
| `MANAGER` | Tenant `MANAGER` plus optional job profile | Remove warehouse bypass; split generic write/delete/user-management/payment/finance rights into explicit capabilities. |
| `INVENTORY_MANAGER` | `STAFF` + inventory job profile + warehouse grants | Do not migrate as a global role; reconcile each Shop and warehouse assignment. |
| `CASHIER` | `STAFF` + cashier job profile + section/branch grants | Separate POS actions from payment/refund/financial-account capabilities. |
| `WAITER` | `STAFF` + waiter job profile + section grants | Define order/table/service actions explicitly. |
| `KITCHEN` | `STAFF` + kitchen job profile + kitchen section grant | Define kitchen state-transition capabilities separately from generic READ. |
| `SUPPORT` | Undecided: tenant support job profile or platform support capability | Must not be mapped until tenant vs platform meaning is established. |
| `SUPER_ADMIN` | Separate PlatformAccess/PlatformRole | Do not create an ordinary tenant membership or reuse `ALL_PERMISSIONS`; require target Shop, reason, expiry and audit. |
| `CUSTOMER` | Customer identity/customer membership model | Keep outside staff role hierarchy. |
| `ROLES_ASSIGN` | Membership delegation/role assignment capability | Determine whether it is unused, legacy or enforced; define who may grant which role/capability. |
| `READ/WRITE/DELETE/MANAGE_USERS` | Domain-specific capability catalogue | No blind one-to-one migration; inspect every consumer and narrow by module/action/resource. |
| `ALL_PERMISSIONS` | No direct tenant equivalent | Replace with bounded role templates and explicit platform-only authority; never silently preserve universal access. |

No automatic migration of global roles, warehouse IDs or section arrays to every Shop is safe. Each existing user-to-Shop association and each resource grant needs reconciliation. The current schema and matrix do not provide enough evidence to infer a user's intended tenant role from a global role alone.

### 11.38.6 — Remaining verification work

- Complete repository-wide inventory of every `Permission.*`, `SystemRole`, `scopedProcedure`, auth-module `protectedProcedure`, local permission helper and direct role comparison. Current GitHub code-search response was incomplete/empty; use a complete local checkout or another exhaustive tree/blob scan before claiming closure.
- Trace each permission consumer into its service and prove that every resource lookup/update is constrained by the resolved Shop (and branch/warehouse where relevant).
- Inspect all staff creation, role assignment, section assignment, warehouse assignment, impersonation and session/JWT claim paths.
- Confirm whether `ROLES_ASSIGN` is used and whether any role or permission is assigned from client-controlled input.
- Produce a row-level mapping from each real call site to a proposed capability, required Shop scope, resource scope, audit requirement and negative test.
- Add explicit acceptance tests for two-Shop isolation, Manager warehouse isolation, role escalation, staff membership suspension, platform access expiry and sensitive finance operations after the target policy is approved.

### 11.38.7 — Phase 00 decision status

**Confirmed from inspected source:** current global role enum, current Permission enum and role matrix, scope aliases, three authorization entry-point patterns, Manager/Super Admin warehouse bypass, global user-level warehouse/section fields, implicit User↔Shop relation and Host-context membership gap.

**Still proposed / undecided:** final mapping of old roles to tenant roles/job profiles, exact capability catalogue, Support meaning, role delegation, PlatformAccess design, custom roles, explicit deny semantics and all migration rules.

**Implementation gate:** no schema, runtime, seed, API or test change is authorized by this audit section. Keep Phase 00 open until exhaustive call-site review, tenant-policy decisions and acceptance criteria are complete.


## 11.39 — Authorization consumer inventory: API routers, staff administration, sessions and client-side role gates

**Status: source-backed consumer map for the inspected files; not yet a certified exhaustive inventory.** This section extends 11.38 from the role/permission definitions to their concrete consumers. Paths and line numbers refer to the inspected branch snapshot; line numbers may move in later commits.

### 11.39.1 — API consumer matrix

| Surface / source | Current guard observed | Shop/resource scope observed | Capability gap / required follow-up |
|---|---|---|---|
| `modules/analytics/routers/analytics.router.ts` | Core `scopedProcedure('analytics:read')` | Requires `ctx.user.shopId`; passes Shop ID to service methods | `analytics:read` collapses to generic `READ`; inspect every service query, especially optional Shop filters such as top-products. |
| `modules/catalog/src/routers/catalogRouter.ts` | `catalog:read/write` scoped procedures | Passes `ctx.user.shopId` to catalog/recipe services | Scopes collapse to generic `READ/WRITE`; verify nested variant/recipe IDs cannot cross Shops. |
| `modules/core-finance/routers/finance.router.ts` | Finance read/manage scopes | Requires Shop ID and passes it to fiscal, return, voucher and report services | Voucher post/reverse, fiscal-period status and sales-return approval share broad `finance:accounts:manage`; split high-risk capabilities and test each resource lookup. |
| `modules/core-finance/routers/financial-accounts.router.ts` | Finance account read/manage | Requires Shop ID for list/create/deactivate | Read/manage distinction exists, but create/deactivate share broad manage; verify linked payments, ledger accounts and default-account invariants at service layer. |
| `modules/core-finance/routers/accounting-mappings.router.ts` | Finance account read/manage | Shop-scoped router pattern observed | Mapping edits use the same broad finance manage scope; validate account and mapping Shop ownership in every service operation. |
| `modules/payments/routers/payments.router.ts` | Distinct payments create/read/refund scopes | Requires Shop ID and passes it into payment service operations | Better action separation than legacy modules; still requires negative tests for foreign Payment/Refund IDs, idempotency and actor audit. |
| `modules/crm/routers/crm.router.ts` | Core auth-only `protectedProcedure` | Requires Shop ID before customer/review service calls | No explicit domain permission at router boundary; decide customer/review capabilities and verify target customer/order ownership. |
| `modules/inventory/router.ts` | Core auth-only `protectedProcedure` | Requires Shop ID; order lookup is constrained by ID + Shop; deduction status includes Shop ID | No explicit inventory action capability at router boundary; trace worker/service authorization and warehouse ownership for all queue payloads. |
| `modules/purchasing/routers/purchasing.router.ts` | Core auth-only `protectedProcedure` | Purchase invoice requires Shop ID; Supplier model is documented in code as not Shop-scoped | Supplier creation/listing is a global-data risk until ownership policy/schema is resolved; invoice must validate warehouse belongs to the same Shop. |
| `modules/orders/src/routers/ordersRouter.ts` | Module-local `authedProcedure`, alias of core auth-only procedure | Finalize, reservation, shift and discount operations require Shop ID and pass it to services | No specific order/shift/discount capabilities at the router boundary; discount and shift-close need separate financial/operational authority and audit. |
| `modules/delivery/src/routers/delivery.router.ts` | Module-local auth-only procedure | Location validation uses Shop ID; delivery-radius mutation has a code comment noting DeliveryConfig lacks Shop ID and is currently global | Delivery configuration is not yet safely tenant-owned; add Shop ownership and a dedicated delivery-management capability before enabling broad staff access. |
| `server/aram/aramRouter.ts` | Local `requirePermission` helper over global role matrix; also auth-only and section helpers | Staff/admin endpoints frequently query or mutate by global `userId`; section values are global User fields | Critical legacy surface: generic `MANAGE_USERS/READ/WRITE/INVENTORY_*`, global staff operations, role mutation and cross-Shop data exposure need route-by-route remediation. |
| `modules/auth/src/routers/authRouter.ts` | Auth-only routes; impersonation uses `protectedProcedure(Permission.ROLES_ASSIGN)` | Target user is loaded by global user ID; session/JWT contains global role and warehouse IDs | Impersonation lacks the proposed target-Shop/reason/expiry/platform-access contract; token claims are not tenant membership grants. |

### 11.39.2 — Detailed staff and role administration findings

The inspected `server/aram/aramRouter.ts` staff operations are guarded by the global `MANAGE_USERS` permission:
- Staff list queries all non-CUSTOMER users and selects global role, warehouse IDs, sections, section-management flag and account active state.
- Staff creation creates a global User and accepts a role from the enum values `CASHIER`, `WAITER`, `KITCHEN`, `SUPPORT`, `INVENTORY_MANAGER`, `MANAGER`, `ADMIN` and `SUPER_ADMIN`; the inspected route does not create a ShopMembership.
- Reset-password, update, remove and activity operations identify the target by global user ID.
- `setAccess` writes global `User.sections` and `sectionsManaged`; it does not create a membership-scoped section grant.
- `setActive` changes global `User.active`, so it is account-wide rather than Shop membership suspension.
- Role-sensitive protection prevents removal of the last active ADMIN/SUPER_ADMIN/MANAGER candidate in one inspected path, but this is not an ownership-transfer invariant and is not tied to a specific Shop.
- The staff client adapter in `app/_modules/staff/data/staffApi.ts` mirrors these global role/section fields and accepts global role values. Its section-default calculation is a client projection, not an authorization boundary.

Required target split:
1. Account lifecycle: global User active/disabled, password reset and session revocation.
2. Shop staff lifecycle: invite, activate, suspend, revoke ShopMembership.
3. Tenant authority: tenant role and delegated capabilities, constrained by the acting member's grant ceiling.
4. Resource grants: Shop-scoped section and warehouse assignments.
5. Platform authority: separately authorized support/impersonation with explicit target Shop, reason, expiry and immutable audit.

### 11.39.3 — Session, identity and impersonation consumers

The inspected `authRouter.ts`:
- Starts sessions with global `role`, `warehouseIds` and `tokenVersion` claims.
- Returns global role and warehouse IDs in login/register and `me` responses.
- Uses `Permission.ROLES_ASSIGN` to gate impersonation, then checks a global role hierarchy and loads the target user by ID.
- Returns the target's global role and warehouse IDs in the impersonation result.

The inspected core `context.ts` re-fetches the User's current role and warehouse IDs, which is preferable to trusting stale token claims for those fields; however, it still does not prove an ACTIVE membership in the Host-resolved Shop. A valid global session must not be treated as proof of tenant membership.

The middleware and client role-landing helpers are navigation/UX mechanisms:
- `middleware.ts` reads the `aram_role` cookie to make routing decisions; it is client-controlled and must never authorize API access.
- `app/_modules/auth/data/roleLanding.ts` maps global role strings to landing paths and identifies staff roles; this must become a UI projection of the resolved active Shop membership.
- `StaffGate` and route guards may hide or redirect screens, but server procedures and service/resource checks remain the security boundary.

### 11.39.4 — Authorization classification for remediation

| Classification | Current observed examples | Required disposition |
|---|---|---|
| Explicit action capability exists | Payments create/read/refund; finance read/manage; catalog read/write | Retain the distinction only as a starting point; split high-impact actions and bind evaluation to ACTIVE ShopMembership. |
| Authenticated but no explicit domain capability | CRM, inventory, purchasing, orders and delivery procedures inspected | Define the minimum action capabilities; do not infer that login implies staff authority. |
| Generic global permission | `READ`, `WRITE`, `DELETE`, `MANAGE_USERS`, `INVENTORY_*` in legacy router | Replace with domain/action/resource capabilities; scope every operation to Shop and resource ownership. |
| Global identity field used as tenant authority | `User.role`, `warehouseIds`, `sections`, `sectionsManaged` | Move effective tenant role and resource grants to membership-scoped records; preserve account-wide identity separately. |
| UI-only gate | `aram_role` cookie, role landing and staff route gates | Keep for navigation only; no authorization decisions may depend on these values. |
| Platform-like action mixed with tenant RBAC | Global impersonation and SUPER_ADMIN role | Move to separate platform access policy with target, reason, expiry, audit and restricted actions. |

### 11.39.5 — Concrete negative-test inventory to add after policy approval

1. User has a valid session but no membership in the Host-resolved Shop → all tenant procedures deny.
2. User has ACTIVE membership in Shop A but requests Shop B resource IDs → deny for read, update, delete and mutation paths.
3. Manager in Shop A requests a warehouse in Shop B → deny; no global Manager bypass.
4. Staff member with kitchen section only invokes POS, finance, payroll or staff-management mutation → deny unless separately granted.
5. Cashier invokes refund, voucher posting, fiscal-period reopen or financial-account deactivation → deny unless explicit capability is granted.
6. Staff administrator creates or edits a user in another Shop → deny; cannot assign a role/capability above their own grant ceiling.
7. Membership is suspended/revoked while the global session remains valid → next request denies tenant access.
8. User account is disabled → all sessions are rejected independently of membership status.
9. Impersonation without platform capability, target Shop, reason or unexpired access → deny and audit the attempt.
10. Forged `aram_role` cookie or stale client role → no change to server authorization outcome.
11. Supplier, delivery configuration, section and warehouse IDs from another Shop → deny.
12. Finance high-impact actions are independently checked and audited: voucher post/reverse, fiscal close/reopen, refund completion, settlement and account deactivation.

### 11.39.6 — Coverage boundary and remaining audit work

The current audit inspected the complete Git tree (447 blobs; 308 TypeScript/TSX/JavaScript/Prisma source files) and the listed high-risk auth, router, staff, middleware and finance files. GitHub's repository code-search connector returned zero results for the tested authorization terms, so it cannot be used as evidence that no additional consumers exist. The inspected file set is therefore a structured, source-backed inventory, **not yet a proven exhaustive line-by-line scan of all 308 source files**.

Still required before Phase 00 can close:
- Complete lexical scan of all source blobs for role/permission imports, aliases, direct role comparisons, user/warehouse/section fields and client-supplied role values.
- Inspect every match in context, including service calls and nested resource lookups; classify false positives and indirect wrappers.
- Verify public procedures separately: public access may be intentional, but tenant resolution, ownership, tracking-token proof, rate limiting and data minimization must be explicit.
- Produce a final call-site register with file, procedure, guard, required capability, tenant predicate, resource predicate, audit event and test ID.
- Reconcile the register against the approved capability catalogue and tenant membership decisions.

### 11.39.7 — Phase 00 status

**Newly confirmed:** concrete API guard patterns across analytics, catalog, finance, payments, CRM, inventory, purchasing, orders and delivery; global staff management and role assignment behavior; global session/JWT claims; global impersonation; UI role gates; global staff section assignments.

**Not yet proven:** that every authorization consumer in all 308 source files has been found; that every service query is Shop-safe; that all public procedures have intentional exposure; and that all client-supplied role/section values are harmless.

**Implementation gate remains closed:** no schema, runtime, API, seed or test changes are authorized by this documentation audit. Phase 00 remains open.


## 11.40 — Consolidated authorization call-site register and resource-ownership verification

**Status: expanded source-backed register for the inspected router/service/schema set; not a certified exhaustive scan of every source file.** This pass rechecked the latest branch tree (447 blobs; 308 TypeScript/TSX/JavaScript/Prisma source files), fetched the current router and service implementations listed below, and compared code behavior against the current Prisma schema. The repository code-search connector again returned zero matches for authorization terms; zero search results are not evidence of zero consumers.

### 11.40.1 — Consolidated call-site register

| Source / operation family | Procedure / guard actually observed | Tenant/resource evidence in implementation | Audit disposition |
|---|---|---|---|
| `packages/core/src/trpc.ts` | `authedProcedure`; `protectedProcedure` is an alias; `scopedProcedure(scope)` maps a string scope to the global role matrix | The middleware checks authentication and global `ctx.user.role`; it does not itself require an active Shop membership or a non-null Shop ID | Critical shared boundary. A route using `protectedProcedure` gets authentication only, not a Permission check. A route using `scopedProcedure` gets a global-role Permission check, not tenant membership validation. |
| `packages/core/src/context.ts` | Shared request context | Host-resolved Shop is assigned to context without proving membership; current implementation also retains `user.shops[0]` fallback; user warehouse IDs remain global | P0 tenant-context gap already recorded in 11.38–11.39; all tenant routes inherit this trust boundary. |
| `modules/analytics/routers/analytics.router.ts` and `analytics.service.ts` | `scopedProcedure('analytics:read')` | Router requires Shop ID and passes it to all three inspected service calls. `getTopProducts` service parameter is optional and omits the Shop predicate when absent; router currently supplies it | Current route path is scoped; service contract remains fail-open if reused without Shop ID. Keep mandatory Shop scope in service/API contract and test direct service use. |
| `modules/catalog/src/routers/catalogRouter.ts`, `CatalogService.ts`, `RecipeService.ts` | Catalog read/write scopes through core `scopedProcedure` | Product lookup uses `shopId ?? undefined`; product creation loads Category by global ID; recipe lookup loads Variant by ID and only rejects cross-Shop when a non-null Shop ID is supplied. `getRecipeDetails(recipeId)` itself loads by ID only | Review exact Shop-required precondition at router and service boundaries. Global Category appears intentional/shared in current schema but has no explicit ownership policy. Recipe-by-ID helper must not be exposed to tenant callers without a Shop-bound ownership check. |
| `modules/core-finance/routers/finance.router.ts` | `finance:accounts:read/manage` | Router requires Shop ID and passes it with resource IDs to service operations; voucher post/reverse, period status changes, returns and settlement-draft actions share the broad manage scope | Shop-aware route pattern is present, but capability granularity remains insufficient for high-impact actions. Verify every nested service lookup by ID + Shop and retain actor/audit evidence. |
| `financial-accounts.router.ts`, `accounting-mappings.router.ts` | Finance read/manage scopes | Explicit Shop ID is passed to list/create/deactivate and mapping operations | Scope is tenant-aware at the service call boundary; account, chart-of-account and mapping foreign IDs still require same-Shop checks in services. |
| `modules/payments/routers/payments.router.ts` | Separate payments create/read/refund scopes | Explicit Shop ID is passed to create/capture/refund/get operations | Stronger action separation than legacy modules; verify all Payment/Refund/Settlement IDs are resolved by ID + Shop and that audit actor is retained. |
| `modules/crm/routers/crm.router.ts` | Core `protectedProcedure` (authentication only) | Requires `ctx.user.shopId` and passes it to customer/review service methods | No explicit CRM capability at router boundary. Confirm service-level customer/order ownership and review target ownership. |
| `modules/inventory/router.ts` + `StockDeductionService.ts` | Core `protectedProcedure` (authentication only) | Router validates order ID + Shop before queueing and places Shop ID in the job. Worker service checks order item, MenuItem, Warehouse, Ingredient and Stock against Shop; stock updates include Shop/warehouse predicates | Tenant predicates are materially stronger in the inspected deduction service. Remaining gap: no dedicated inventory action capability at router boundary; ensure the queued warehouse ID cannot be trusted without the worker's same-Shop check and add a negative test for forged warehouse IDs. |
| `modules/purchasing/routers/purchasing.router.ts` + `purchasing.service.ts` | Core `protectedProcedure` (authentication only) | Invoice service verifies warehouse Shop and ingredient Shop, but resolves Supplier by global ID only. `createSupplier` writes supplier without setting `shopId`. Current Prisma Supplier has nullable `shopId` and a Shop relation | Confirmed tenant ownership gap: supplier create produces global/null-Shop supplier; invoice can reference a supplier without proving it belongs to the requesting Shop. Add supplier Shop ownership and same-Shop validation before enabling broader staff access. |
| `modules/orders/src/routers/ordersRouter.ts` + `OrderService.ts`, `ShiftService.ts` | Module-local `authedProcedure` (authentication only) | Finalize/discount queries use order ID + Shop; shift close lookup uses shift ID + Shop; open shift writes Shop ID | Resource predicates are present in inspected high-impact service paths, but route-level capability distinctions for discount, finalize and shift close are absent. |
| `modules/delivery/src/routers/delivery.router.ts` + `DeliveryZoneService.ts` | Module-local auth-only `authedProcedure` | Route passes Shop ID; service finds/creates config with `where: { shopId }`. Current Prisma DeliveryConfig has nullable `shopId` and Shop relation | The router comment claiming DeliveryConfig has no Shop ID is stale relative to the current schema. The inspected service is Shop-filtered, but auth-only guard and nullable legacy/global rows still require policy and migration review. |
| `modules/auth/src/routers/authRouter.ts`, `RBACService.ts` | Public login/register; auth-only session routes; impersonation gated by global `ROLES_ASSIGN` and global role hierarchy | Session/JWT carries global role and warehouse IDs; impersonation loads target by global User ID and returns global claims | Keep account identity separate from tenant membership. Impersonation still lacks explicit target Shop, reason, expiry and platform-access grant. |
| `server/aram/aramRouter.ts` | Local `requirePermission` helper over global role matrix, plus public/auth-only/section-gated procedures | Staff CRUD and section assignment use global User IDs/fields; public procedures coexist in this large router; menu/dine-in paths require separate route-by-route review | High-risk mixed legacy surface. The existing staff, loyalty, support, menu, receipt, ratings, warehouse and public endpoints must each be classified with tenant/resource proof and data minimization. |
| `middleware.ts`, `app/_modules/auth/data/roleLanding.ts`, `StaffGate` | Cookie/client role checks and UI route gates | UI navigation uses role projection/cookie; no server-side authorization proof is created | UX only. Never use the cookie, role landing or hidden UI as an authorization boundary. |

### 11.40.2 — Schema/code discrepancies corrected by this pass

Two notes in earlier audit sections were stale and are corrected here based on the current branch snapshot:

1. **Supplier is not missing a Shop field in the current schema.** `Supplier.shopId` is nullable and relates to Shop. The actual defect is that the inspected `createSupplier` route does not set `shopId`, and `createPurchaseInvoice` resolves the supplier by ID without checking its Shop. This leaves a global/null-Shop supplier path and a cross-Shop supplier-reference risk.
2. **DeliveryConfig does have a nullable Shop field and relation.** The inspected `DeliveryZoneService` filters and creates by Shop ID. The router comment claiming the model lacks `shopId` is stale. Remaining concerns are auth-only authorization, nullable legacy/global config rows and whether a single Shop may have multiple config rows.

Additional observed resource details:
- `Category` currently has no `shopId` in Prisma and is shared by Product records; this may be intentional taxonomy, but the shared/global ownership policy should be explicit.
- `CatalogService.getProductById` uses `shopId ?? undefined`, which removes the Shop predicate if called with null.
- `RecipeService.getRecipeForVariant` first resolves the variant by global ID and only checks tenant mismatch when Shop ID is non-null; `getRecipeDetails(recipeId)` resolves by ID without Shop predicate. These helpers need a mandatory Shop contract or proof they are internal-only.
- `StockDeductionService` does include Shop ID in the inspected order-item, MenuItem, Warehouse, Stock and movement predicates; preserve these checks at the asynchronous worker boundary.
- `AnalyticsService.getTopProducts` has an optional Shop argument, even though the inspected router passes the required context Shop ID.

### 11.40.3 — Public and authenticated surface classification still required

The current tree and inspected `server/aram/aramRouter.ts` show that public and authenticated operations coexist in the same large router. The audit must not treat every public procedure as a defect; it must document the intended public contract and verify:
- the tenant is selected from a trusted host/domain or an unguessable tenant-scoped token, not a caller-selected Shop ID;
- receipt and order tracking expose only the minimum fields and require a secure tracking proof;
- customer phone number alone is not treated as proof of identity or order ownership;
- ratings, loyalty points, coupons and support-ticket reads/mutations validate customer/order/ticket ownership and authoritative payment state;
- staff-only reads and mutations never become reachable through public procedures or client-controlled author/role fields;
- rate limiting is shared across instances where abuse protection depends on it.

### 11.40.4 — Consolidated risk register and required evidence

| Priority | Finding | Evidence required to close |
|---|---|---|
| P0 | Host-resolved Shop is not proven against an ACTIVE user membership; first-Shop fallback remains | Exact membership resolution contract, no-fallback tests, two-Shop negative tests |
| P0 | Global staff administration and impersonation are not membership/platform scoped | Route-level call-site register, role delegation ceiling, target Shop/reason/expiry/audit tests |
| P0 | Supplier creation/reference can cross Shop boundaries | Supplier writes set Shop ID; invoice validates supplier ID + Shop; legacy null rows reconciled |
| P0 | Public receipt/support/loyalty/ratings/menu surfaces require complete proof and data-minimization review | Enumerated public procedures with tenant proof, ownership predicate, response fields, rate-limit and abuse tests |
| P1 | Auth-only CRM/inventory/purchasing/orders/delivery routes lack explicit action capabilities | Approved capability mapping and deny tests per action |
| P1 | Recipe/Product service helpers can omit Shop predicates when Shop ID is null or resolve by bare IDs | Mandatory Shop parameter, same-Shop nested relation checks, service-level tests |
| P1 | Global warehouse/section grants and Manager warehouse bypass | Membership-scoped grants and forged/cross-Shop warehouse tests |
| P1 | Finance high-impact actions share broad manage permission | Separate capabilities for voucher post/reverse, period close/reopen, refunds, settlements and account deactivation |
| P1 | DeliveryConfig nullable Shop rows and stale router comment | Confirm uniqueness/cardinality policy, migrate/reconcile null rows, update misleading comment only after implementation authorization |
| P2 | Shared Category ownership and other global reference-data policies are implicit | Explicit global-vs-tenant classification and access policy |

### 11.40.5 — Coverage boundary and Phase 00 gate

This pass fetched and inspected the shared tRPC/context/RBAC files, auth router and RBAC service, the analytics/catalog/finance/payments/CRM/inventory/purchasing/orders/delivery routers, selected service implementations (analytics, catalog, recipe, inventory deduction, purchasing, delivery-zone, order and shift), and the current Prisma models relevant to User, Shop, Warehouse, Supplier, DeliveryConfig, Category, Product and Order. It also rechecked the repository tree: 447 blobs, 308 source files, not truncated.

**This is not yet a complete lexical scan and contextual review of all 308 source files.** The GitHub code-search integration returned zero results for all tested terms, and the available fetch workflow does not establish that every blob was read. No claim of exhaustive discovery is made. Remaining work is to scan all source blobs (or use a complete local checkout), inspect every match and indirect wrapper, inspect all public procedures, and publish a row-per-call-site register including file, procedure, guard, capability, Shop predicate, resource predicate, audit event and test ID.

**Phase 00 remains open.** This section is documentation only. No schema, runtime, API, seed, migration or test code was changed or authorized by this pass. Proposed capabilities and remediation priorities remain audit recommendations, not approved policy.


## 11.41 — ARAM public API exposure, identity proof and cross-tenant data review

**Scope:** complete line-by-line inspection of the current 1,741-line `server/aram/aramRouter.ts` (branch file SHA `5e945d86407b15346fe09032a7795b68d2e4bbf0`), including all 20 procedure declarations found by scanning the file. Nineteen declarations use `publicProcedure`; one (`pulse`) uses auth-only `authedProcedure`. This is a router-specific pass, not a complete review of all public endpoints across the repository.

### 11.41.1 — Public procedure inventory

| Procedure | Input / behavior observed | Exposure and ownership finding | Priority |
|---|---|---|---|
| `media.hero` (line 141) | Reads current hero setting | Public read of one global site setting; confirm whether this is intentionally platform-wide | P2 |
| `menu.list` (line 303) | Reads all MenuItems and returns price, image, description and preparation time | No Shop predicate, active/public filter or tenant host resolution; may disclose every tenant's menu | P0 |
| `dineIn.submit` (line 362) | Guest order accepts tableId, guest name, note and menuItem IDs | It now requires all submitted menu rows to belong to one non-null Shop, derives that Shop from the rows and records the order there. However, caller-supplied tableId is not checked for ownership, active status or relation to that Shop. Rate limiter is process-memory only and keyed by IP | P1 |
| `dineIn.status` (line 469) | Reads order by caller-supplied orderId | Returns order status, payment status, table, total and creation time without tracking secret/token or other ownership proof. Random ID alone is not an explicit access contract | P0 |
| `ratings.submit` (line 942) | Accepts target type/id, stars, comment, optional name, phone and orderId | Caller may rate arbitrary target; optional orderId is not validated against customer, target or Shop. Phone is not verified. Review bonus can be awarded to a phone supplied by caller | P1 |
| `ratings.summary` (line 978) | Aggregates approved ratings for caller-supplied target IDs | Public aggregation is low-detail, but target IDs/types are not checked against a tenant/public catalog | P2 |
| `ratings.latest` (line 996) | Returns latest approved ratings, optional target type | Publicly returns full rating rows rather than a minimized presentation DTO; inspect included fields and PII exposure before public release | P1 |
| `club.register` (line 1011) | Creates customer by phone and may create active GOLD subscription with zero price | No phone ownership/OTP proof; caller can claim another person's phone and trigger customer/VIP state | P0 |
| `club.status` (line 1042) | Looks up membership by phone | Phone alone retrieves membership status; helper returns customer name, phone, points, tier, referral code, order count, active subscription and recent loyalty transactions | P0 |
| `club.earn` (line 1045) | Accepts phone, orderId and amount; awards points | Amount and phone are caller-controlled; no authoritative paid-order lookup, Shop ownership or customer/order linkage before awarding | P0 |
| `club.spin` (line 1057) | Accepts phone/name and creates weekly contest entry/prize | No proof caller controls phone. Coupon prize is created globally; awardPoints uses phone alone | P1 |
| `club.coupons` (line 1106) | Lists active non-expired coupons | Returns global coupon rows; verify public fields and whether coupons are intended to be global or Shop-specific | P1 |
| `club.applyCoupon` (line 1115) | Accepts code, optional phone and client subtotal; increments usedCount | Discount calculated from caller-supplied subtotal; usage is consumed before an order/checkout is bound; read/check/increment is not atomic. VIP check relies on unverified phone | P0 |
| `support.create` (line 1147) | Creates ticket from optional name/phone, subject, message and optional orderRef | No trusted Shop resolution, verified identity or orderRef ownership validation; tenant/customer relationship is absent from this route | P1 |
| `support.myTickets` (line 1163) | Lists tickets and replies by supplied phone | Phone alone is treated as proof and returns conversation history; no OTP/session proof or Shop predicate | P0 |
| `support.reply` (line 1172) | Accepts ticketId, body and caller-selectable author STAFF/CUSTOMER | Public caller can submit `author: STAFF`; ticket ownership is not checked. This is a direct staff-identity spoofing path | P0 |
| `support.rate` (line 1184) | Rates resolved ticket by ticketId | Checks existence and RESOLVED status only; does not prove caller owns the ticket or limit repeat rating | P1 |
| `receipt.byOrder` (line 1550) | Reads order by ID and returns totals, address, customer name/phone, items, notes and payment status | No customer tracking secret or auth proof; exposes personal and order details to anyone holding/guessing an ID | P0 |
| `spaces.list` (line 1609) | Lists all courtyard spaces; seeds defaults if empty | Global public collection with no Shop filter; may be intentional for a single venue but is not safe as a multi-tenant contract without explicit tenant resolution | P1 |

### 11.41.2 — Authenticated but globally scoped operations in the same router

| Procedure family | Guard and observed query behavior | Finding |
|---|---|---|
| `pulse` (line 1590) | `authedProcedure`; counts support tickets and orders without Shop predicates; raw SQL counts Stock rows without Shop filter; returns global role | Authentication only. A staff user in one Shop can receive aggregate activity/stock information from all Shops. P0 |
| `staff.*` | `MANAGE_USERS` checks global `SystemRole` matrix; list/activity/loginAudit read global users/audits; create inserts a global User without ShopMembership; role input permits ADMIN and SUPER_ADMIN | Global identity administration is mixed with tenant staff administration. Since MANAGER has MANAGE_USERS in the current matrix, delegation ceiling and creation of privileged global roles require urgent review. P0 |
| `warehouse.overview` / `ingredients` | Inventory permission gates, but reads stocks, movements, warehouses and ingredients without Shop predicates | Permission is global and query scope is global; tenant isolation is not established. P0 |
| `warehouse.move` | Inventory adjustment permission; stock lookup/update by ingredientId + warehouseId; create/log fallback to `aram-main` when context Shop is null | No explicit Shop ownership checks for ingredient/warehouse/stock. A caller-supplied foreign warehouse or ingredient ID can cross resource boundaries; fallback reintroduces a global tenant identifier. P0 |
| `spaces.save/addPhoto/removePhoto` | `MANAGE_USERS`; update/read by global space ID | No Shop binding; confirm platform-global vs tenant-owned policy. |
| `media.setHero` | `MANAGE_USERS`; updates one global SiteSetting and filesystem upload | Global site-wide capability is currently inherited from tenant role matrix; should be explicitly classified as platform administration if truly global. |

### 11.41.3 — Important positive controls observed

- Public QR order creation rejects menu item sets that are not all owned by exactly one explicit Shop; it does not use the old `aram-main` fallback for the created order.
- QR order creation rejects unknown price units and mixed amount units, snapshots prices server-side, and queues stock deduction with the derived Shop ID.
- POS order creation validates each menu item by both ID and authenticated Shop ID.
- POS mark-paid, discount and finalize paths check order ID + Shop ID and use conditional state updates; audit records are written in the same transaction for the inspected actions.
- Kitchen board/advance/cancel paths check Shop ID and use conditional status transitions.
- POS menu administration checks menu item ID + Shop ID and writes an audit event.
- The positive controls above do not remove the shared context risk recorded in 11.39/11.40: `ctx.user.shopId` itself must first be derived from an exact ACTIVE membership.

### 11.41.4 — Consolidated remediation and acceptance tests

**P0 — block before multi-tenant production exposure**
1. Resolve public menu by trusted tenant host/domain and filter to explicitly published/active items for that Shop.
2. Require a high-entropy tracking token or authenticated customer proof for order status and receipt; minimize receipt response fields and never expose phone/address by order ID alone.
3. Require phone verification or authenticated customer identity for club registration/status, loyalty earn, VIP and ticket history. Loyalty earn must derive amount/customer/Shop from a paid order in the database, not client input.
4. Remove caller control of support reply author; public reply must always be CUSTOMER, while staff reply uses a staff-only procedure. Require ticket ownership proof for replies and ratings.
5. Make coupon reservation/redemption atomic and bind it to an authoritative Shop order, subtotal, customer and single-use policy; do not consume usage on a preview-only validation call.
6. Add Shop scope and resource ownership predicates to pulse, warehouse overview/ingredients/move and all staff administration; remove `aram-main` fallback.
7. Restrict staff role assignment to an approved tenant-role ceiling; never permit tenant staff management to create or promote global ADMIN/SUPER_ADMIN. Add explicit target Shop and audit actor to membership changes.

**P1 — clarify public contracts and abuse controls**
- Bind QR tableId to an active table belonging to the Shop derived from menu items.
- Move QR throttling to a shared distributed limiter and test multi-instance behavior.
- Bind ratings to a valid order/customer/menu target and constrain public rating DTO fields.
- Decide whether spaces, coupons, hero media and reference catalogs are platform-global or Shop-owned; encode that decision in API contracts and schema constraints.
- Require ownership and Shop checks for every warehouse, ingredient, stock, ticket, space and menu resource ID.
- Add rate-limit and abuse tests for registration, spin, support creation/replies, rating submission and QR ordering.

**Required negative tests**
- Shop A public menu never includes Shop B records; inactive/unpublished items never appear.
- Order ID without tracking proof cannot reveal status/receipt or customer PII.
- Phone number alone cannot retrieve loyalty balance, transactions, VIP status or support history.
- A caller cannot award points for another customer's, unpaid, cancelled, foreign-Shop or nonexistent order; submitted amount is ignored.
- Public support reply cannot set STAFF; customer A cannot reply to/rate customer B's ticket.
- Coupon over-redemption under concurrency is rejected; coupon cannot be consumed without a valid order.
- Staff in Shop A cannot see/mutate staff, tickets, stock, warehouse or pulse data in Shop B.
- MANAGER cannot create ADMIN/SUPER_ADMIN or assign a role above their own delegation ceiling.
- QR table from Shop B cannot be attached to Shop A order; limiter remains effective across multiple server instances.
- Forged warehouse/ingredient IDs and null Shop context cannot mutate global/fallback stock.

### 11.41.5 — Coverage boundary

This section is based on the complete current `server/aram/aramRouter.ts` file and the inspected exact procedure bodies/ranges. It establishes 20 declarations in this router, 19 public and one auth-only. It does **not** establish that all other repository routers or indirect service entry points have been exhaustively enumerated. The full 308-source-file lexical scan, public procedure review outside this router, and row-per-call-site cross-module register remain open.

**Phase 00 remains open.** Documentation only; no runtime, schema, migration, API, seed or test files were changed. All remediations are audit findings, not approved implementation instructions.


## 11.42 — Cross-module public surfaces, tenant predicates and authorization call-site expansion

**Scope and evidence:** inspected the current branch versions of `server/router.ts`, the shared `packages/core/src/trpc.ts`, and selected complete router/service files for auth, orders, catalog, CRM, inventory, purchasing, delivery, analytics, payments and core-finance. Also inspected `middleware.ts`, `RBACService.ts`, delivery-zone service, stock-deduction service and the purchasing/finance/payments service query sites. The repository tree at audited head contained 651 entries and was not truncated. This is a targeted source review, **not** a complete lexical or semantic scan of all 308 source files; this section does not claim that every public procedure or database call-site has been enumerated.

### 11.42.1 — Router composition and authorization primitives

- `server/router.ts` composes 13 top-level routers: auth, catalog, orders, delivery, inventory, finance, financialAccounts, accountingMappings, purchasing, CRM, analytics, payments and ARAM. ARAM's public and global-scope findings remain in 11.41.
- `packages/core/src/trpc.ts` confirms `publicProcedure` is unguarded; `authedProcedure` only checks that `ctx.user` exists; `protectedProcedure` is an alias of `authedProcedure`. Only `scopedProcedure(scope)` maps a named scope to the global SystemRole permission matrix. Therefore, a procedure named "protected" is not by itself proof of a specific business capability.
- `modules/auth/src/routers/trpc.ts` and module-local tRPC adapters re-export the shared instance, but the auth module's separate `protectedProcedure(permission)` wrapper adds permission checks on top of authentication. Reviewers must distinguish these different signatures and semantics.
- The shared context's Shop identity/membership flaw remains the upstream trust dependency recorded in 11.39–11.40. A route that correctly filters by `ctx.user.shopId` is only as trustworthy as the process that derived that Shop ID.

### 11.42.2 — Public and low-assurance entry points outside ARAM

| Entry point | Observed contract | Finding / required boundary |
|---|---|---|
| `auth.login` (`publicProcedure`) | Accepts mobile/password and starts a session after credential checks | Expected public authentication surface; retain rate-limit, generic error and session/token-version controls. Verify abuse resistance and credential enumeration behavior in dedicated tests. |
| `auth.register` (`publicProcedure`) | Creates a global `User` with role `CUSTOMER` from mobile/name/password; no Shop membership is created in this route | Public account creation is not tenant staff provisioning. Keep CUSTOMER separate from staff and require explicit verified customer/Shop association before tenant-specific CRM or loyalty access. |
| `orders.calculateTotals` (`publicProcedure`) | Accepts shiftId/tableId and client-supplied productId, quantity, unitPrice and discount; computes cart totals | It is a calculation-only response in the inspected route, not an order write. Its returned totals must never be treated as authoritative for payment, invoice, inventory or order persistence; those flows must reload prices/discount policy from the trusted Shop catalog. Consider whether shiftId/tableId are needed for a pure calculator. |
| `orders.finalizeOrder`, reservation, shift and discount operations | Authenticated-only adapter; handlers require non-null `ctx.user.shopId` and pass it to services | Authentication is not a role/capability boundary. Verify service predicates for every referenced order/table/customer/shift and introduce narrowly scoped capabilities before production. |
| `delivery.validateLocation`, `delivery.updateRadius` | Authenticated-only; both require Shop ID and pass it to service | Tenant scope is explicit at router boundary; update still uses authentication without a dedicated delivery-management capability. |
| Other selected routers | No `publicProcedure` was found in the inspected procedure bodies for catalog, CRM, inventory, purchasing, analytics, payments or core-finance | This statement applies only to the files inspected in this pass, not all endpoints in the repository. |

### 11.42.3 — Cross-module tenant and resource findings

| Area / call-site | Positive control observed | Gap / risk to close |
|---|---|---|
| Catalog | Router passes `ctx.user.shopId` into product and recipe service methods; procedures use catalog read/write scopes | The router does not itself reject null Shop ID. Service-level behavior for null Shop and every referenced Category/Variant/Recipe/Ingredient must be verified; earlier 11.40 findings identify optional Shop predicates and ID-only recipe detail paths. Treat as P0/P1 until negative two-Shop tests prove isolation. |
| CRM | Both createCustomer and submitReview require a non-null Shop ID and pass it to service methods | Both use auth-only `protectedProcedure`; submitReview accepts customerId and productId. The complete service implementation and database predicates must prove both IDs belong to the same Shop and that the caller has the appropriate business capability. |
| Inventory enqueue/status | Requires Shop ID; verifies reference Order by both order ID and Shop before queueing; status query also filters by order ID + Shop | Router accepts kitchenWarehouseId without verifying it; worker-side StockDeductionService does validate warehouse ID + Shop (and branch when applicable), menu item + Shop, order item/order relation and ingredient Shop. Preserve worker validation as the authoritative final guard and add a forged-warehouse negative test. |
| Purchasing supplier | Purchase invoice service verifies warehouse Shop and ingredient IDs + Shop; stock and movement writes use the warehouse's Shop | Supplier is looked up by ID only, then used in a Shop-scoped purchase flow. `createSupplier` writes `prisma.supplier.create({data: input})` without assigning Shop ID. The router/service comments claiming Supplier has no shopId are stale relative to the previously inspected Prisma schema, which has nullable Supplier.shopId. Resolve whether suppliers are global shared records or tenant-owned; if tenant-owned, require supplier Shop match and set Shop ID on create. Also review global invoiceNumber uniqueness and supplier data disclosure. |
| Delivery | DeliveryZoneService reads, updates and creates DeliveryConfig using `shopId`; router passes authenticated Shop ID | The router's inline comment says DeliveryConfig has no Shop ID and is global, but the inspected service and prior schema audit show a Shop-scoped configuration. Correct the stale comment in a later code change; do not use the comment as evidence of actual global behavior. Router still lacks a dedicated delivery capability. |
| Payments | Every inspected route requires a payments scope and non-null Shop; service queries for Payment, Order, FinancialAccount, Refund, Allocation and TreasuryMovement repeatedly include Shop ID. Conditional updates and idempotency keys are Shop-scoped in inspected paths | Scope permissions still come from global SystemRole matrix, not tenant membership capabilities. Complete negative tests for foreign payment/refund/account/order/allocation IDs and concurrent idempotency remain required. Provider callbacks are not enabled per prior product status. |
| Core finance | Fiscal years/periods, vouchers, accounts and mappings are passed an explicit Shop ID; voucher/account/period reads use Shop predicates; posting uses conditional updates | Read and high-impact write actions share broad `finance:accounts:manage` permission. Split capabilities for fiscal close/reopen, voucher create/post/reverse, sales-return receive/approve and account mapping changes; require maker-checker where policy demands. Confirm every service query and nested relation is Shop constrained. |
| Analytics | Router rejects missing Shop and passes Shop ID to sales/shift/top-product service methods | All three procedures use one broad analytics:read scope. Verify each aggregate and join remains Shop-filtered; preserve the previously identified optional-Shop service concern as a regression test. |
| Auth / impersonation | login and register are public; password change/logout/me are authenticated; impersonation requires ROLES_ASSIGN and checks global role hierarchy, records actor and expiry | Target user is loaded globally by ID; current model has no target-Shop authorization, narrow platform capability, reason or target-Shop audit context. A global role hierarchy is not a substitute for platform support authorization. Restrict impersonation to an explicit platform path with target Shop, reason, short expiry, actor audit and break-glass controls. |

### 11.42.4 — Navigation gate is not authorization

- `middleware.ts` explicitly reads the client-maintained `aram_role` cookie for navigation and documents that actual enforcement is in tRPC. The cookie is therefore not an authorization credential and must never be trusted by APIs.
- Current matcher in the inspected file includes `/dashboard`, `/admin`, `/pos`, `/kitchen`, `/inventory`, `/shifts` and `/staff`. It does not include several other surfaces such as `/accounting`, `/support`, `/orders` and `/reserve`. This is a route-coverage/navigation observation, not proof that these pages are exploitable; API-side authorization must independently protect data and mutations.
- The global RBAC service still exempts `SUPER_ADMIN` and `MANAGER` from warehouse scope checks. The Manager exemption is incompatible with strict tenant warehouse grants and remains a P0 design defect until replaced by membership-scoped grants and negative tests.

### 11.42.5 — Consolidated call-site register additions

The following rows extend 11.40; they are not a complete all-source register:

| Router / procedure | Guard | Shop/resource contract observed | Remaining acceptance evidence |
|---|---|---|---|
| auth.login / register | public | global identity creation/session; register role CUSTOMER | rate-limit, enumeration and verified customer association |
| auth.impersonate | ROLES_ASSIGN + global hierarchy | target loaded by global User ID; actor and expiry recorded | platform capability, target Shop, reason, audit and break-glass tests |
| orders.calculateTotals | public | caller-supplied cart prices/discounts; calculation only | no downstream trust in returned total |
| orders.finalizeOrder | auth-only | Shop ID + order ID + actor passed to service | foreign order ID denied |
| orders.createReservation | auth-only | Shop ID passed; caller supplies tableId/customerId | table/customer Shop ownership and reservation overlap tests |
| orders.openShift / closeShift | auth-only | Shop ID + actor passed | capability split and foreign shift denial |
| orders.applyManualDiscount | auth-only | Shop ID + order ID + actor passed | discount ceiling/role capability and audit tests |
| delivery.validateLocation / updateRadius | auth-only | Shop ID passed to service | dedicated delivery capability; cross-Shop config tests |
| CRM.createCustomer / submitReview | auth-only | Shop ID passed | customer/product same-Shop validation and capability tests |
| inventory.enqueueOrderDeduction / getDeductionStatus | auth-only | Shop ID; Order lookup filters Shop | forged warehouse, order, queue replay and worker isolation tests |
| purchasing.createSupplier | auth-only | creates supplier without Shop assignment | approve global-vs-tenant supplier policy |
| purchasing.createPurchaseInvoice | auth-only | invoice service receives Shop ID; warehouse/ingredients scoped; Supplier ID-only | supplier ownership and invoice uniqueness tests |
| payments.createIntent / captureManual / requestRefund / completeRefund / getById | scoped payment capabilities | service receives Shop ID and actor; inspected resource lookups scoped | full foreign-ID and concurrency suite |
| finance fiscal/voucher/return procedures | scoped finance read/manage | service receives Shop ID; inspected voucher/account/period lookups scoped | fine-grained high-impact capabilities and complete nested-query audit |
| financialAccounts list/create/deactivate | finance read/manage | service receives Shop ID | foreign chart-account and payment-in-use tests |
| accountingMappings roles/list/set/clear | finance read/manage | list/set/clear use Shop ID; roles returns static role definitions | role-specific capability and foreign account rejection |

### 11.42.6 — Prioritized actions and tests

**P0**
1. Fix the source-of-truth flaw in shared request context: resolve an exact ACTIVE ShopMembership for the trusted host Shop; no first-Shop fallback and no Host-only membership assumption.
2. Remove Manager's warehouse-scope bypass and replace global warehouse IDs with membership-scoped warehouse grants.
3. Decide Supplier ownership semantics and enforce them consistently in supplier creation, purchase invoice creation and reads; stale comments must not substitute for schema inspection.
4. Keep all public calculations advisory; recalculate prices, discounts, taxes and totals from trusted server-side Shop data before any order/payment/accounting write.
5. Add negative two-Shop tests for catalog, CRM, reservations, shifts, delivery config, supplier/purchasing, payments, vouchers, accounts, mappings and analytics.

**P1**
- Split broad finance manage and analytics read capabilities into explicit business actions and data scopes.
- Add target-Shop/reason/expiry/platform capability to impersonation.
- Add delivery-management, CRM and reservation capabilities rather than auth-only access for every staff member.
- Validate customer/table/shift/order relationships at the service boundary, not only the presence of a Shop ID.
- Add route coverage tests for middleware, while keeping server-side authorization authoritative.

**Required regression tests**
- Shop A cannot read or mutate any Shop B resource by substituting IDs, including nested supplier, customer, product, table, shift, financial account, payment, refund, voucher, warehouse or recipe references.
- Null Shop context fails closed for every tenant router/service; no fallback to global or legacy Shop.
- A staff member with authentication but without the relevant capability cannot perform high-impact finance, refund, discount, delivery or membership actions.
- Public calculateTotals output cannot be used as an authoritative payment/order total.
- Impersonation without a platform grant, target Shop, reason or valid expiry is rejected and audited.
- Supplier ownership policy is enforced consistently for create, invoice, lookup and reporting.
- Delivery configuration read/update never crosses Shop boundaries despite stale source comments.

### 11.42.7 — Coverage boundary and status

- Inspected the exact files listed in the scope above and recorded the procedure contracts and selected service predicates visible in those files.
- Did not complete a line-by-line scan of all 308 TypeScript/TSX/JavaScript/Prisma source files; indirect database calls, unmounted routers, background workers, UI adapters and all nested service relations remain to be inventoried.
- The source review found stale comments in the delivery and purchasing paths; actual service/schema behavior takes precedence, and the discrepancies are explicitly recorded rather than silently treating comments as facts.
- Documentation only. No runtime, schema, migration, API, seed or test files were changed. All remediation items remain audit recommendations, not approved implementation.
- **Phase 00 remains open.**


## 11.43 — Service, worker, queue and indirect data-access audit

**Scope and evidence:** inspected the current branch implementations of inventory queue/router/worker/StockDeductionService and its worker/queue tests; order repository, order/reservation/shift/fraud-audit services and order router; CRM service/router; catalog and recipe services/router; commission service; delivery services; analytics service; and selected finance settlement/accounting services. The repository tree remains 651 entries / 308 source files and is not truncated. This pass follows selected call chains and background execution paths; it is not a complete review of every source file, scheduler registration, caller or database relation.

### 11.43.1 — Inventory queue and worker

**Verified controls**
- `inventory.enqueueOrderDeduction` requires an authenticated context and non-null Shop ID; it checks that the referenced Order belongs to that Shop before enqueueing.
- The queue payload includes the Shop ID from server context, not from the caller. It also includes kitchenWarehouseId, referenceId, menuItemId and quantityOrdered; the worker does not trust the payload's menuItemId/quantityOrdered for the actual deduction and reloads authoritative Order items from the database.
- BullMQ jobs are configured with three attempts and exponential backoff; completed/failed retention is bounded.
- Worker reloads the Order by `id + shopId + PENDING`, reads its persisted items, and processes them in one Prisma transaction. It changes the Order to DEDUCTED only after every line succeeds, with a conditional `updateMany` requiring the same Shop and PENDING status.
- The worker's terminal-failure handler changes only the matching Shop's still-PENDING Order to DEDUCTION_FAILED.
- `StockDeductionService` checks the OrderItem belongs to the Order and Shop; checks MenuItem and Warehouse by Shop (and branch when the Order has one); checks every recipe ingredient's Shop; uses conditional stock decrement with a sufficient-quantity predicate; and writes immutable deduction snapshots and stock movement logs in the caller's transaction.
- Existing worker tests verify database-authoritative Order lines, all-lines-before-status-transition, and that a non-PENDING/missing Order is not deducted. Queue tests verify lazy Redis initialization and singleton queue creation.

**Gaps / follow-up**
- The worker's recipe lookup is `recipe.findFirst({ where: { menuItemId } })` after validating the MenuItem. The final relation should also be explicitly constrained to the same Shop (or supported unique ownership invariant) so the tenant guarantee does not depend on implicit relation cardinality.
- The worker test mocks `StockDeductionService`; it does not prove real cross-Shop warehouse, recipe, ingredient, stock, duplicate-deduction or branch isolation. Add database-backed two-Shop tests for these invariants.
- The public enqueue input accepts menuItemId and quantityOrdered but the worker intentionally ignores those fields and derives the actual lines from Order. Remove the redundant inputs or explicitly document their non-authoritative status to avoid misleading API consumers.
- Queue jobs do not specify a deterministic `jobId` in the inspected router. Database-level idempotency/unique deduction checks are the actual duplicate-work defense; add concurrent duplicate-enqueue and worker-retry tests.
- Worker concurrency is 5 and transaction timeout is 30 seconds; load testing and bounded retry/poison-job monitoring remain operational acceptance work.

### 11.43.2 — Orders, reservations and generic repository helpers

- `OrderService.finalizeOrder` and `applyDiscount` load/update Orders using both Order ID and Shop ID. Discount audit is created in the same transaction. This is a positive tenant predicate.
- `ShiftService` opens a shift with Shop + cashier and looks up a shift by ID + Shop on close. The router still uses auth-only access rather than a dedicated shift/cash-drawer capability.
- `ReservationService.createReservation` scopes overlap detection by Shop + tableId and stores Shop ID on the new reservation. However, it does not first prove that the referenced table and customer belong to that same Shop. The router accepts both IDs from the caller. Require same-Shop table/customer checks before creating the reservation.
- `ReservationService.processNoShowJobs` intentionally processes reservations across Shops as a global maintenance job, but its candidate queries are global and its updates use only reservation ID. Convert the transitions to conditional updates including the expected current status (and, where practical, Shop ID from each loaded row), record affected-row counts, and test concurrent scheduler execution. The scheduler registration/cadence was not established in this pass.
- `OrderRepository.updateOrder(id, data)` is a generic ID-only update helper. No complete caller inventory was established here. Before using it for tenant-facing operations, require Shop ID in its contract and predicate, or prove each caller performs an equivalent trusted ownership check.
- `FraudAuditService` writes polymorphic audit records using entity type/ID and actor ID, without an explicit Shop ID in its input. This is an audit trail helper, not an authorization check. Ensure every caller supplies a server-verified entity and actor; add tenant metadata to audit records where needed for reliable Shop-level investigation.

### 11.43.3 — CRM and customer/review identity

- `createCustomer` creates a customer with the supplied Shop ID; however, the Prisma phone uniqueness is global per the service comment, so two independent Shops cannot register the same phone. Decide whether customer identity is global with explicit Shop-customer association or tenant-local with a compound unique key; do not leave the current constraint as an accidental business policy.
- `submitReview` loads Product by ID only. It rejects a different non-null Shop ID, but permits a Product with null Shop ID even when a Shop context is supplied. It then creates a Review with caller-provided customerId and the Shop ID, without verifying that the customer is associated with that Shop. Review ownership/eligibility must validate both Product and Customer under one explicit tenant/customer identity policy.
- `earnPoints(customerId, points, orderId)` has no Shop parameter, looks up Customer by ID only, and accepts an orderId without verifying that it belongs to the same Shop/customer or is paid/completed. The inspected CRM router exposes createCustomer and submitReview but no earnPoints route; reachability through other callers was not established. Treat the service method as unsafe for production use until a trusted paid-order/customer/Shop contract and idempotency are enforced.
- CRM routes use the shared auth-only `protectedProcedure`; add explicit CRM capabilities and verified customer identity/Shop association before exposing sensitive customer operations.

### 11.43.4 — Catalog and recipe read/write paths

- `CatalogService.createProduct` accepts nullable Shop ID and resolves Category by ID only; it does not prove Category ownership or an approved global-category policy. It creates Product and Variants with the supplied nullable Shop ID.
- `CatalogService.getProductById` uses `shopId ?? undefined`; a null Shop context removes the tenant predicate and permits a global ID lookup. Tenant-facing callers must fail closed on missing Shop ID, not convert it into an unscoped query.
- `RecipeService.getRecipeDetails(recipeId)` reads a Recipe by ID only. `getRecipeForVariant` loads Variant by ID and only rejects a Shop mismatch when shopId is truthy, so null Shop context is not fail-closed. Both are unsafe as tenant-facing service contracts without mandatory Shop ID and resource ownership predicates.
- `RecipeService.updateRecipe` is materially stronger: it requires a non-null Shop ID, checks Variant Shop, checks the Recipe's menu item under that Shop, validates every Ingredient ID under that Shop, and uses compare-and-swap on currentRevisionId.
- Earlier stock-deduction findings remain: the active recipe/revision and nested relations should be constrained to the verified Shop as well as their validated parent IDs.

### 11.43.5 — Commission settlement and accounting integrations

- `CommissionService.processOrderPayment` reads the Order and explicitly compares its Shop ID with the requested Shop; requires COMPLETED status; loads Shop and Shop owner; and loads chart accounts under that Shop. The settlement and wallet increment are in one database transaction.
- Its duplicate-settlement lookup searches `journalVoucher` by `reference: orderId` and POSTED status **without Shop ID**, although the created voucher includes Shop ID. This can cause one Shop's voucher to block another Shop's settlement for a coincident reference, and it weakens tenant isolation of the idempotency check. Add Shop ID to the lookup and enforce a tenant-scoped unique idempotency key.
- The existence check and subsequent wallet increment/voucher creation need concurrency tests. The inspected code does not show a conditional idempotency claim before incrementing the owner wallet. Verify that concurrent settlement calls cannot increment the wallet twice.
- The service increments a global User wallet for the Shop owner. Confirm this is an intentional platform-level payable balance and that wallet ledger entries, currency, Shop attribution, reconciliation and withdrawal authorization are separately enforced.
- `OrderSaleAccountingService` reads a DomainEvent by ID and checks the event payload's Shop ID against the requested Shop before resolving per-Shop chart mappings. Keep this payload check, and additionally verify the persisted event's own Shop ID (if present) equals the requested Shop rather than treating JSON payload as the only tenant proof.
- Payment/refund settlement services inspected here validate Payment/Refund, Order, FinancialAccount and chart-account Shop relationships before creating accounting vouchers. Preserve those explicit nested ownership checks in regression tests.

### 11.43.6 — Analytics and finance service contracts

- `AnalyticsService.getSalesAnalytics` and `getShiftPerformance` require Shop ID and use it in primary queries. `getTopProducts` accepts optional Shop ID and omits the filter when absent; the inspected router supplies Shop ID, but the service contract itself is unsafe for reuse without it. Make Shop ID mandatory and ensure product joins/lookup cannot expose unrelated tenant data.
- Financial account list/create/deactivate operations inspected use Shop ID predicates and verify the linked chart account belongs to the same Shop. Keep foreign-account negative tests.
- Shop accounting mappings and settings use Shop ID in reads, writes and unique upserts. Sales-return request operations inspected use Shop-scoped Order, return, OrderItem and event relations, with idempotency and quantity checks. Continue reviewing the uninspected later portions of the 485-line sales-return service and all callers before declaring it complete.
- Broad finance permissions and missing fine-grained capabilities remain as recorded in 11.42; service tenant predicates do not replace action authorization.

### 11.43.7 — Expanded risk register

**P0**
1. Fail closed on null Shop ID in CatalogService and RecipeService read paths; remove optional-Shop query behavior from tenant-facing service contracts.
2. Enforce same-Shop ownership for reservation table/customer IDs and CRM review customer/product IDs.
3. Make CRM points accrual require a verified, completed/paid Order belonging to the same Shop and Customer, plus idempotency; do not expose the current unscoped method.
4. Add Shop ID to commission duplicate-settlement lookup and make settlement idempotency concurrency-safe before wallet increments.
5. Make recipe selection in stock deduction explicitly tenant-safe and add database-backed two-Shop worker tests.

**P1**
- Make analytics Shop ID mandatory at service boundary.
- Resolve global-vs-tenant customer identity and Supplier policy; do not treat global unique phone as an accidental final design.
- Convert global reservation expiry transitions into conditional state updates and prove scheduler concurrency safety.
- Replace or constrain ID-only OrderRepository update helper; inventory all callers.
- Add Shop attribution and caller verification to polymorphic fraud/audit events.
- Verify DomainEvent persisted Shop ID in addition to payload Shop ID.
- Remove redundant untrusted inventory queue inputs or document that persisted Order items are authoritative.
- Add deterministic queue deduplication where appropriate, while retaining database idempotency as the source of truth.

### 11.43.8 — Acceptance tests and coverage boundary

- Two-Shop tests: null Shop context cannot read Product/Recipe; Shop A cannot use Shop B table/customer/product/variant/recipe/ingredient/warehouse/order/payment/refund/account references.
- Inventory worker: forged queue Shop/warehouse IDs fail; worker reloads Order items; duplicate jobs do not double-deduct; insufficient stock rolls back all deductions and snapshots; branch warehouse mismatch fails.
- Reservation: foreign table/customer IDs fail; concurrent no-show/expiry jobs transition each reservation once and never overwrite a newer state.
- CRM: review requires a Shop-associated customer and same-Shop Product; loyalty accrual requires the verified paid/completed Order and is idempotent.
- Commission: concurrent calls for one Order create one settlement and one wallet credit; identical order references in different Shops do not collide.
- Analytics: service calls without Shop ID fail closed; aggregates cannot include another Shop's data.
- Repository helper: every ID-only update caller is enumerated and either converted to Shop-scoped update or proven to have a trusted ownership precondition.
- The inspected inventory worker tests are orchestration mocks, not full database integration tests. Existing queue integration tests were not run in this audit.
- This pass inspected the listed service/worker call chains only. It did not enumerate all 308 source files, all scheduler registrations, every service caller, every raw SQL statement, every nested relation, or all background jobs.
- Documentation only. No runtime, schema, migration, API, seed or test files were changed. Remediation remains proposed, not implemented.
- **Phase 00 remains open.**


## 11.44 — Raw-query, background-worker, service-caller and test-gap audit

### 11.44.1 — Scope and evidence boundary

- Rechecked the branch tree at the current audit head: 651 entries, not truncated; 308 TypeScript/TSX/JavaScript/Prisma source files.
- Re-read the central router, core context/procedure definitions, inventory queue/router/worker/worker entry, stock deduction service, inventory queue/worker tests, orders router, order queue interface, and selected Order/Reservation/Shift services.
- The worker/job filename inventory currently surfaces the inventory BullMQ queue/worker and the modules/orders/src/domain/orderQueue.ts interface. The latter is an interface/token only in the inspected file; its concrete implementation and runtime registration were not established in this pass.
- GitHub code-search queries for raw Prisma query APIs returned no results. This is not proof that raw SQL is absent: code search did not provide a usable exhaustive source inventory, and the attempted broad raw-file sweep exceeded the tool call budget. Therefore no repository-wide “zero raw SQL” conclusion is made.
- The audit did not enumerate all 308 source files, all scheduler registrations, every service caller, every database query, or every test. Findings below are limited to directly inspected files and their visible call paths.

### 11.44.2 — Inventory queue and worker execution

- modules/inventory/router.ts exposes enqueueOrderDeduction and getDeductionStatus through core protectedProcedure. The procedure requires a non-null ctx.user.shopId, verifies the referenced Order by { id, shopId }, and injects that Shop ID into the queued payload.
- The enqueue input still accepts menuItemId and quantityOrdered, although modules/inventory/worker.ts does not use either field. The worker reloads authoritative Order items from the database. Remove these redundant caller-controlled fields from the API contract or explicitly mark them deprecated/non-authoritative.
- Queue enqueue uses three attempts with exponential backoff and retention limits, but does not pass a deterministic jobId. Repeated requests can therefore create multiple BullMQ jobs. Database-level InventoryDeduction uniqueness/idempotency remains the essential protection; add request/job deduplication where appropriate and test duplicate enqueue races.
- worker.ts reads the Order with { id: referenceId, shopId, status: PENDING }, reloads all lines, processes them in one Prisma transaction, and conditionally changes the same Shop-scoped pending Order to DEDUCTED. A terminal failure handler changes only the matching Shop-scoped pending Order to DEDUCTION_FAILED.
- worker-entry.ts starts the worker as a separate process and handles SIGINT/SIGTERM by closing the worker, Redis connection and Prisma client. The inspected tests do not exercise signal handling, startup failure, shutdown failure, or process-level readiness.
- StockDeductionService validates the OrderItem against Order + Shop, MenuItem against Shop, Warehouse against Shop and (when present) Order branch, ingredient Shop ownership, and conditional stock decrement. It records an immutable deduction snapshot and movement log in the caller's transaction.
- A concrete remaining tenant predicate gap is confirmed in StockDeductionService: Recipe is loaded with where: { menuItemId } only, despite the MenuItem already being checked against Shop. Ingredient ownership is checked later, but the Recipe itself must also be explicitly scoped to the same Shop (or a database invariant must be demonstrated and tested). This corroborates the P0 already recorded in 11.43.
- The worker's kitchenWarehouseId comes from the queue payload. Warehouse ownership/branch checks are present in the service, but the inspected contract does not prove that the selected warehouse is the configured/authorized kitchen warehouse for that Shop. Define and test that policy rather than relying only on same-Shop membership.

### 11.44.3 — Queue and worker test coverage

- queue.test.ts proves lazy Redis/Queue construction and no network connection merely from importing the queue module.
- queue.redis.integration.test.ts is conditional on REDIS_URL; it tests generic BullMQ delivery and retry behavior using a probe processor. It does not execute the production inventory worker or validate actual deduction/rollback/idempotency against PostgreSQL.
- worker.test.ts uses mocks for BullMQ, Prisma transaction and StockDeductionService. It verifies line iteration, transaction orchestration, failure behavior and ignoring non-pending/missing Orders, but it does not prove database constraints, isolation, concurrent duplicate jobs, real rollback, or cross-Shop Recipe selection.
- A separate stock-deduction-concurrency.integration.test.ts exists in the tree, as do warehouse/branch assignment integration tests. Their presence is noted; this audit did not execute them or establish their full scenario coverage.
- Required additions: production-worker integration against PostgreSQL + Redis; two-Shop Recipe collision; wrong-Shop and wrong-branch warehouse; duplicate queue submissions; two workers racing the same Order; retry after transaction rollback; terminal failure persistence; worker graceful shutdown; and idempotent replay after a successful deduction.

### 11.44.4 — Order and reservation service-caller findings

- ordersRouter.ts wires finalizeOrder, createReservation, openShift, closeShift and applyManualDiscount to the inspected services. These routes require authentication and pass ctx.user.shopId; the local authedProcedure is not a substitute for a fine-grained action permission.
- calculateTotals remains public and accepts caller-supplied unit prices/discounts, but in the inspected route it only calculates a preview and does not persist an Order. Keep it non-authoritative; every write path must recalculate prices/tax/discount from trusted database data.
- ReservationService.createReservation scopes overlap detection to { shopId, tableId }, but creates the Reservation with caller-supplied tableId and customerId without first proving that either referenced record belongs to the same Shop. This is a confirmed cross-tenant relation-validation gap.
- processNoShowJobs selects expired reservations globally by status/time, then updates each row by ID only. The updates are not conditional on the original state/time and are not Shop-scoped. Convert to conditional updateMany transitions and test concurrent scheduler execution so a newer state cannot be overwritten.
- OrderService uses Shop-scoped Order lookups and Shop-scoped Order updates in the inspected finalize/discount paths. Its item-level discount update uses an item ID after loading the Order; retain that trusted parent-child precondition and add a regression test that the item belongs to the same loaded Order.
- ShiftService open-shift lookup and creation are scoped by Shop + cashier; close-shift loads by Shift ID + Shop. Continue to require explicit permission checks for close/reconciliation actions rather than treating authentication and Shop context as sufficient authorization.

### 11.44.5 — Raw SQL and persistence audit status

- No raw-query usage was confirmed in the limited files directly inspected in this pass. The GitHub code-search attempts for $queryRaw, $executeRaw, queryRawUnsafe and executeRawUnsafe did not return usable matches; this is a search limitation, not a clean bill of health.
- A complete raw SQL audit remains open: scan all source files and migration SQL, classify every raw query by caller, tenant predicate, parameterization, transaction boundary and authorization precondition, and review dynamic identifiers separately. Parameterized values do not automatically make dynamic table/column construction safe.
- Prisma relation includes and nested writes also need tenant review; absence of raw SQL does not establish tenant isolation.

### 11.44.6 — Updated priority list and acceptance checklist

**P0**
1. Add explicit same-Shop Recipe predicate to inventory deduction and a two-Shop database-backed regression test.
2. Validate Reservation table and customer ownership before creation.
3. Make no-show/expiry transitions conditional on the expected state and eligibility predicates.
4. Verify the queue-selected warehouse is an authorized kitchen warehouse for the Order's Shop/branch.
5. Keep all public calculation endpoints preview-only; prove no write path trusts caller prices or totals.

**P1**
- Remove redundant menuItemId/quantityOrdered queue inputs or explicitly document them as ignored.
- Add deterministic enqueue deduplication while retaining database idempotency.
- Establish concrete implementation and registration for IOrderQueue and inventory all job/scheduler entry points.
- Add graceful worker shutdown/startup/readiness tests.
- Audit every OrderService and OrderRepository caller, including ID-only helper usage, beyond the selected router path.
- Split authentication from fine-grained permissions for reservation, shift close and discount actions.
- Complete repository-wide raw SQL and nested-relation scans with a reproducible file inventory.

**Acceptance**
- Shop A cannot select Shop B Recipe, ingredient, warehouse, table or customer, including forged queue payloads.
- Concurrent duplicate queue jobs deduct each OrderItem exactly once and never leave partial stock movement/snapshot state.
- A cancelled or already-transitioned Reservation cannot be overwritten by a delayed or concurrent expiry job.
- A public totals calculation cannot create or finalize an Order and persisted prices are always server-derived.
- Every raw SQL occurrence has a documented parameterization, tenant boundary, transaction and caller authorization review.
- Worker startup/shutdown is deterministic and does not leave Redis/Prisma resources open.

- Documentation only: no runtime, schema, migration, API, seed or test files were changed in this section. Findings and remediations remain audit items, not implemented fixes.
- **Phase 00 remains open.**


## 11.45 — Cross-module relation integrity, service entry points and schema-backed tenant review

### 11.45.1 — Scope and evidence

- Inspected the current Prisma schema, selected CRM/Purchasing/Catalog/Recipe/Commission/Analytics/Delivery/Payments/finance services and routers, ReservationService, OrderSaleAccountingService, the analytics service test, and the relevant reservation/recipe/inventory migrations.
- Reviewed service implementations directly, but GitHub code-search did not return usable caller matches for the selected method names. Consequently, caller reachability is confirmed only where a router visibly wires the method; other callers and scheduler registration remain unresolved.
- This is a targeted source-backed review, not a complete scan of all 308 source files or all database relations.

### 11.45.2 — Corrections to earlier schema notes

- Correction to 11.40/11.42/11.43 wording: the current Supplier model DOES have nullable shopId and a Shop relation. The PurchasingService comment saying Supplier has no shopId is stale. The actual gap is that supplier creation does not assign ctx.user.shopId, and invoice creation fetches Supplier by ID without checking Supplier.shopId.
- Correction to the 11.43 CRM note: Customer.phone is not globally @unique in the current schema. The schema declares @@unique([shopId, phone]); however shopId is nullable, so PostgreSQL's ordinary NULL uniqueness semantics still permit duplicate phone values among unscoped/null-Shop customers. Customer.referralCode remains globally unique.
- Review also has nullable shopId and a Shop relation in the current schema. The problem is not absence of that column; it is missing same-Shop validation of the referenced Customer and Product before creating the Review, plus the absence of composite tenant foreign keys tying those references to Review.shopId.
- These corrections supersede the corresponding earlier shorthand notes; they do not remove the service-level findings below.

### 11.45.3 — CRM identity, review and loyalty integrity

- crm.router.ts visibly wires createCustomer and submitReview through auth-only protectedProcedure and passes ctx.user.shopId. No earnPoints route was found in the inspected CRM router; this does not prove that no other internal caller exists.
- createCustomer writes the authenticated Shop ID. The compound unique (shopId, phone) supports tenant-local phone uniqueness for non-null Shop IDs; null-Shop legacy/unscoped rows need an explicit policy and migration/test coverage.
- submitReview loads Product by ID only. Its condition rejects a different non-null Shop only when both the caller Shop and product.shopId are truthy; a Product with null shopId is accepted. It then writes the caller Shop ID but does not load/validate customerId against that same Shop. Prisma's current Review relations are ordinary single-column Customer/Product foreign keys, not composite (shopId, customerId/productId) constraints.
- earnPoints(customerId, points, orderId) validates only that points are a positive integer and Customer exists by ID. It does not validate customer Shop, order existence, order Shop, paid/completed status, customer-order relationship, amount-derived reward, or duplicate order reward. The transaction protects the two writes from partial failure, but not business eligibility or replay. It is not exposed by the inspected crm.router.ts.
- assertValidPoints currently throws InvalidRatingError as a placeholder for invalid points; introduce a dedicated domain error before exposing/reusing this path.
- P0: make Review creation require a Shop-owned Product and Shop-owned Customer (or an explicit guest-review identity policy); make Product/Recipe/catalog reads fail closed for null Shop; do not expose earnPoints until authoritative order/customer/Shop eligibility and idempotency are enforced.

### 11.45.4 — Purchasing and supplier tenant integrity

- purchasing.router.ts creates Supplier with prisma.supplier.create({ data: input }) after checking only that ctx.user.shopId exists; it does not inject the authenticated Shop ID. Since Supplier.shopId is nullable, new suppliers can be unscoped/global depending on input schema.
- PurchasingService.createPurchaseInvoice validates Warehouse by ID then compares warehouse.shopId, and validates every Ingredient with an explicit shopId filter. It loads Supplier by ID only and does not require supplier.shopId to equal the authenticated Shop (nor explicitly define a shared/global Supplier policy).
- PurchaseInvoice has no shopId column in the current schema; its supplier and warehouse relations are single-column foreign keys. PurchaseInvoiceItem also relates to Ingredient and Warehouse by single IDs. Shop attribution is inferred from the validated Warehouse and copied into item/stock/movement rows, but the schema does not enforce that Supplier, invoice, ingredient and warehouse all belong to one Shop.
- PurchaseInvoice.invoiceNumber is globally unique, not unique per Shop. This can create cross-tenant namespace collisions and should be a conscious policy decision rather than an accidental global constraint.
- P0: decide tenant-local vs shared Supplier semantics; assign shopId on tenant supplier creation; reject foreign-Shop Supplier on invoice; validate supplier, warehouse, ingredients and invoice number under one tenant contract; consider composite Shop-aware foreign keys and per-Shop invoice-number uniqueness.

### 11.45.5 — Catalog, Recipe and revision relation integrity

- CatalogService.createProduct loads Category by ID only. Category currently has no shopId, so it is a shared/global taxonomy by schema design unless a future tenant-owned category model is introduced. Document this as a deliberate global reference, not as tenant ownership.
- CatalogService.getProductById uses shopId ?? undefined; null Shop removes the tenant predicate. This is fail-open for callers without Shop context. RecipeService.getRecipeDetails loads Recipe by ID only; getRecipeForVariant checks variant Shop only when shopId is truthy. Both need tenant-required contracts or explicitly privileged internal-only entry points.
- Recipe is linked to MenuItem by menuItemId and the field is unique, but Recipe, RecipeRevision and RecipeRevisionIngredient do not carry a Shop key. Their ingredient relations are ordinary ID-only foreign keys. updateRecipe validates the Variant/MenuItem Shop and ingredient IDs before writing, but the database does not independently enforce that every revision ingredient belongs to the Recipe's Shop.
- The immutable-recipe migration adds revision tables and ordinary foreign keys, not composite tenant foreign keys. Thus application validation is currently the primary tenant boundary for recipe ingredient history and deduction snapshots.
- P0: make read methods require Shop and fail closed; validate all nested recipe/variant/menu-item/ingredient relations at service boundaries; add two-Shop database tests and evaluate composite constraints for recipe revision ingredients and inventory deduction evidence.

### 11.45.6 — Commission, analytics and accounting-event review

- CommissionService.processOrderPayment validates Order Shop and COMPLETED state and loads chart accounts by Shop. However its duplicate-settlement lookup searches JournalVoucher by { reference: orderId, status: POSTED } without shopId, while the created voucher is Shop-attributed. Add shopId to the duplicate lookup and enforce database-backed idempotency for the settlement source.
- The same service increments User.walletBalance for shop.ownerId. This is a global User-level wallet, not a Shop-scoped payable ledger. Confirm whether it is intentionally platform-level; otherwise replace it with a Shop-attributed liability/settlement balance and concurrency-safe posting. Voucher and wallet writes share a transaction, but concurrent duplicate calls still require a unique idempotency invariant.
- AnalyticsService.getTopProducts accepts optional shopId and conditionally omits the Order Shop predicate when absent. The router currently supplies Shop context, but the service contract itself is unsafe for other callers. Make shopId required or split out a clearly privileged platform report.
- The only inspected AnalyticsService test asserts Shop scoping for getShiftPerformance. No corresponding service test was found in the inspected test file for getTopProducts with missing Shop, cross-Shop orders, or product metadata.
- OrderSaleAccountingService loads DomainEvent by event ID and validates payload.shopId against the supplied Shop. The inspected method does not also compare a persisted event.shopId column, if populated; confirm the DomainEvent schema and enforce equality between persisted event attribution and immutable payload attribution.
- Positive controls: Payment and settlement-accounting services inspected here generally scope Payment, Refund, Order, FinancialAccount and mapped ChartOfAccount lookups by Shop and validate nested relation Shop IDs. Keep this explicit nested validation pattern consistent across older modules.

### 11.45.7 — Reservation schema and database constraint

- ReservationService.createReservation checks overlap with { shopId, tableId } but does not load Table/customer and does not validate that either belongs to the supplied Shop before create. Reservation.shopId is nullable; tableId/customerId are plain scalar fields in the current model, with no Table relation and no Customer relation visible on Reservation.
- The migration reservation_overlap_constraint creates a PostgreSQL exclusion constraint over tableId + time range, filtered by PENDING/CONFIRMED, but does not include shopId. If table identifiers are not globally unique, two tenants using the same tableId can block one another. Confirm the table ID namespace; either enforce globally unique table IDs or include Shop identity in the exclusion key using an appropriate composite/expression design.
- processNoShowJobs globally selects expired rows and updates each by ID only. The updates are not compare-and-set transitions; a concurrent confirmation/cancellation can be overwritten after selection. Use updateMany with id + expected status + expiry predicate and verify count, or a single atomic database transition.
- P0: validate table/customer ownership; decide whether reservation table identifiers are global or tenant-local; make expiry/no-show state transitions conditional and test races.

### 11.45.8 — Prioritized acceptance checklist

**P0**
1. Review/customer/product same-Shop integrity and fail-closed catalog/recipe reads.
2. Supplier Shop attribution and same-Shop purchase invoice references; decide invoice-number namespace.
3. Reservation table/customer ownership and compare-and-set expiry transitions.
4. Commission duplicate settlement scoped by Shop with unique idempotency and an explicit global-wallet policy.
5. Required Shop ID for tenant analytics and authoritative CRM loyalty reward eligibility.
6. Database-backed tests for nested cross-Shop relations, including RecipeRevisionIngredient and PurchaseInvoiceItem.

**P1**
- Clarify Category global taxonomy policy and Customer null-Shop identity policy.
- Verify DomainEvent persisted Shop attribution against event payload.
- Expand analytics, purchasing, CRM, commission and reservation tests to include negative two-Shop cases and concurrency.
- Establish actual caller/scheduler inventory for all reviewed service methods; do not infer reachability from filename or class existence.
- Evaluate composite foreign keys for tenant-owned relations instead of relying exclusively on application-level checks.

**Acceptance**
- No tenant can create a Review, Reservation, PurchaseInvoice or Recipe revision that references another tenant's customer/product/table/supplier/ingredient/warehouse.
- Tenant-scoped services cannot silently drop Shop filtering when Shop context is null or omitted.
- A loyalty reward or commission settlement can be applied once only, based on a verified eligible order, and all monetary effects reconcile to a tenant-attributed ledger.
- Concurrent reservation expiry cannot overwrite a newer state.
- Every global/shared entity (Category, Supplier if global, owner wallet if platform-level) has an explicit documented policy and tests.

- Documentation only: no runtime, schema, migration, API, seed or test files were changed in this section.
- **Phase 00 remains open.**

## 11.46 — Database constraints, financial transaction integrity and concurrency audit

### 11.46.1 — Scope and evidence

- Inspected the current Prisma schema, accounting-foundation and Payments migrations, financial-account and refund-allocation migrations, inventory-deduction idempotency/snapshot migrations, FinanceService, PaymentsService, payment/refund settlement accounting services, OrderSaleAccountingService, and selected finance/payment/inventory tests.
- Reviewed the schema-backed unique indexes, CHECK constraints, exclusion constraints, foreign-key targets and delete/update actions in the selected migrations. Reviewed service transaction boundaries, isolation settings, conditional transitions and idempotency keys.
- This is a targeted source-backed audit. The complete repository-wide migration/SQL scan, production database execution, full integration suite and live concurrency stress tests were not performed in this pass. Findings below distinguish confirmed source/schema gaps from risks requiring runtime verification.

### 11.46.2 — Accounting ledger and voucher invariants

**Positive controls**
- JournalVoucher has tenant-scoped uniqueness for (shopId, id), (shopId, idempotencyKey), and (shopId, fiscalPeriodId, seriesCode, sequenceNumber). The accounting migration also enforces a positive sequenceNumber when present and a unique reversalOfId.
- FinanceService validates voucher entries before creation: non-zero side, no simultaneous debit and credit on one entry, non-negative safe-integer input amounts, and equal debit/credit totals. Voucher creation and nested LedgerEntry creation share a transaction; concurrent idempotency-key collisions are handled through the database unique constraint and a subsequent lookup/hash comparison.
- postVoucher re-reads the voucher inside a transaction, validates amount unit, at least two entries and balanced totals, checks an open period, and uses conditional updateMany on the observed voucher status. Reversal posting changes the original POSTED voucher to REVERSED in the same transaction and requires exactly one affected row.
- Reversal creation is transactional, tenant-scoped, rejects a non-POSTED original, checks for an existing reversal, and requests Serializable isolation. The unique reversalOfId constraint is a final duplicate-reversal guard.
- FiscalYear and FiscalPeriod date ranges use PostgreSQL exclusion constraints per Shop; FiscalPeriod is linked to FiscalYear through the composite (shopId, fiscalYearId) foreign key. VoucherSequence is linked to its period through the composite tenant-aware key.
- Account mappings use a composite (shopId, chartOfAccountId) foreign key. These are useful database-level tenant guarantees, not merely service conventions.

**Confirmed gaps / design risks**
- JournalVoucher.voucherNo is globally unique, not Shop-scoped. This prevents independent tenants from reusing the same visible numbering series and conflicts with a tenant-local numbering model unless global numbering is intentional and documented.
- LedgerEntry has no shopId and its voucherId/accountId relations are ordinary single-column foreign keys. The database therefore does not independently prove that the referenced ChartOfAccount belongs to the same Shop as the JournalVoucher. FinanceService validates account codes using the requested Shop during its normal create path, but direct SQL, future services or nested writes can bypass that application boundary.
- JournalVoucher.fiscalPeriodId and reversalOfId are also backed by single-ID foreign keys in the inspected accounting migration, not composite (shopId, fiscalPeriodId) and (shopId, reversalOfId) constraints. Normal posting/reversal service paths validate Shop, but the schema does not enforce same-Shop linkage independently.
- ChartOfAccount parentId is a single-ID self-reference. The schema does not prove that parent and child accounts belong to the same Shop.
- LedgerEntry has no database CHECK constraints in the inspected schema/migration to require debit and credit to be non-negative and not both positive, or to reject a zero/invalid line. Service validation is present at voucher creation/posting, but database-level defense-in-depth is absent.
- The service-level balance check is performed over the voucher's loaded entries. A complete database-level balanced-voucher invariant cannot be expressed as a simple row CHECK; it needs a controlled posting procedure/trigger or strictly restricted write path plus integration tests. No such database posting procedure was established in this audit.
- postVoucher uses a transaction and conditional voucher-state update, but the inspected method does not request Serializable isolation or lock the selected fiscal period. A concurrent period close and voucher post can race between the OPEN-period read and the voucher transition. The period close methods also update by ID after a prior read rather than compare-and-set on the observed state. Treat this as a concurrency acceptance gap until a deterministic database test proves the intended ordering.
- FiscalYear/FiscalPeriod overlap is protected by exclusion constraints; the service's overlap checks alone are not the only guard. However, the audit did not establish a DB invariant that an individual FiscalPeriod range is contained within its parent FiscalYear range.

### 11.46.3 — Payments, treasury and refund persistence

**Positive controls**
- Payment, Refund and TreasuryMovement have Shop-scoped idempotency unique indexes. Payment provider external references, Refund provider references and Settlement provider/external IDs also have uniqueness protection in their declared scopes.
- PaymentAttempt has tenant-scoped (shopId, paymentId, attemptNo) uniqueness and a composite FK to its parent Payment.
- PaymentAllocation has a composite FK to Payment and a composite (shopId, orderId) FK to Order. RefundAllocation has composite FKs to Refund and PaymentAllocation. SettlementLine has composite tenant-aware references to Settlement, Payment and Refund.
- FinancialAccount, Payment, Settlement and TreasuryMovement have composite Shop-aware foreign keys to their FinancialAccount references in the Payments migration. This closes important cross-Shop reference paths despite some Prisma relation declarations being expressed as simple IDs.
- The database enforces positive Payment, Refund, RefundAllocation, PaymentAllocation and TreasuryMovement amounts; ISO-like three-letter currency shape; non-empty idempotency keys; Settlement amount shape; exactly one Payment-or-Refund source on SettlementLine; and TreasuryMovement source/destination shape.
- createIntent uses Serializable isolation, a request hash with a Shop-scoped idempotency key, checks order currency/unit and allocation totals, and retries serialization conflicts. requestRefund likewise reserves refund capacity in a Serializable transaction, validates allocation ownership and denomination, and retries serialization conflicts.
- completeRefund uses a conditional updateMany transition from REQUESTED/PENDING to COMPLETED, creates or validates the uniquely keyed treasury payout in the same transaction, recalculates payment/order refund states, and requests Serializable isolation. Repeated completion validates the already-created movement rather than blindly creating another one.
- captureManual validates Shop ownership and state, and its treasury movement uses a unique Shop-scoped idempotency key. A conflicting duplicate movement therefore cannot silently create a second movement; the transaction must fail/rollback on uniqueness conflict.

**Confirmed gaps / design risks**
- FinancialAccount.chartOfAccountId, Payment.financialAccountId, Settlement.financialAccountId and TreasuryMovement account references have both simple and composite tenant FKs in the inspected migration; preserve the composite constraints in all future schema/migration changes.
- The migration's SettlementLine CHECK requires exactly one source ID, while the foreign keys ensure that non-null references resolve. A full semantic reconciliation between SettlementLine amount/currency and its source Payment/Refund is not a row-level constraint and remains service/test responsibility.
- The inspected migration has no general DB CHECK proving PaymentAllocation.amountUnit/currency matches its Payment and Order, nor that RefundAllocation amounts/units reconcile to source allocations. Service validations exist, but future write paths must retain them.
- completeRefund uses Serializable isolation but unlike requestRefund, the inspected method has no explicit bounded retry loop for serialization conflicts. Callers need a safe retry contract and tests for P2034 under concurrent completion.
- captureManual's state read and update are inside a transaction, but the inspected code does not use a conditional status update as its primary transition guard. The unique treasury idempotency key is an important secondary guard; add a race test proving that two simultaneous captures result in exactly one posted movement and a coherent Payment state.
- Settlement import/reconciliation lifecycle is not yet a complete operational workflow. Unique external IDs prevent duplicate imported settlement identity, but this audit did not establish end-to-end bank/provider reconciliation, fee accounting, or exactly-once posting for every settlement-line transition.
- TreasuryMovement records are operational cash/bank evidence, not by themselves a complete general-ledger posting. The inspected accounting bridge creates draft vouchers from verified payment/refund movements; automated outbox/worker posting and reconciliation remain unfinished.

### 11.46.4 — Inventory deduction evidence and transaction safety

- InventoryDeduction.orderItemId is globally unique, providing one durable deduction record per sold order line. The service contract and migration comments state that the deduction record is written in the same transaction as stock decrements and movement logs.
- InventoryDeductionLine has unique (deductionId, ingredientId); its ingredient/revision/deduction references use restrictive deletes except that child evidence is cascade-deleted with its parent deduction.
- A PostgreSQL trigger rejects UPDATE and DELETE on InventoryDeduction and InventoryDeductionLine, enforcing append-only evidence beyond application conventions.
- The existing stock-deduction concurrency integration test covers a conditional decrement that allows only one of two concurrent requests, rollback of earlier decrements when a later ingredient fails, and a rollback path invoking StockDeductionService.
- Limitations: that integration test is skipped when DATABASE_URL is absent, uses a dedicated probe table for its explicit race, and the production-service rollback scenario uses adapters/mocks for several related records. It does not establish a full two-Shop production-worker race test or prove that every persisted deduction/order/revision/ingredient relation is tenant-consistent.
- The inventory migrations use single-ID foreign keys from InventoryDeduction to OrderItem/RecipeRevision and from InventoryDeductionLine to RecipeRevisionIngredient/Ingredient. The immutable snapshot rows do not carry shopId, so database-level cross-tenant consistency of the entire evidence graph is not independently enforced by composite tenant keys.
- P0: add Shop-aware composite constraints or an equivalent rigorously enforced ownership invariant for OrderItem ↔ Order ↔ InventoryDeduction and RecipeRevision ↔ RecipeRevisionIngredient ↔ Ingredient ↔ InventoryDeductionLine. Add negative two-Shop and duplicate-worker integration tests against real PostgreSQL and the production worker.

### 11.46.5 — Test coverage and execution limits

- Existing focused tests cover voucher posting and reversal state transitions, trial-balance reversal arithmetic, account-ledger Shop scoping, fiscal lifecycle rules, payment idempotency/currency validation, refund allocation validation, payment/refund settlement voucher construction, and inventory deduction concurrency/rollback.
- Most inspected finance/payment unit tests use mocked Prisma clients. They verify service query shapes and transaction orchestration, but do not exercise PostgreSQL foreign keys, unique-index races, exclusion constraints, lock behavior or transaction isolation.
- The stock-deduction integration test is conditionally skipped without DATABASE_URL. No live database integration run or full CI test suite was executed as part of this documentation audit; the separately reported GitHub CI result is recorded against its exact commit SHA.
- Required database-backed coverage: cross-Shop LedgerEntry account reference; voucher-to-period and reversal-to-original Shop mismatch; same-Shop ChartOfAccount parent; voucher number policy; period close versus posting race; concurrent capture; concurrent refund request/completion; settlement-line source/amount mismatch; and duplicate production inventory worker execution.

### 11.46.6 — Prioritized remediation and acceptance

**P0**
1. Add database-enforced same-Shop integrity for LedgerEntry → JournalVoucher + ChartOfAccount, JournalVoucher → FiscalPeriod, JournalVoucher → reversal target, and ChartOfAccount parent/child; or document and enforce an equivalent restricted write boundary with negative DB tests.
2. Resolve voucherNo namespace: choose global numbering intentionally or move to tenant/period/series-scoped uniqueness and align VoucherSequence generation.
3. Prove period-close/posting concurrency behavior with atomic state transitions/locking and deterministic PostgreSQL race tests.
4. Add concurrent capture and concurrent refund completion tests proving exactly one treasury effect and consistent payment/order states.
5. Add Shop-aware integrity for inventory deduction evidence and production-worker duplicate execution.
6. Ensure completeRefund handles serialization conflicts through a documented bounded retry/reload strategy.

**P1**
- Add DB checks for LedgerEntry non-negative single-sided amounts and other safe row-level invariants.
- Enforce or test Payment/Order/Refund allocation denomination and aggregate consistency at the service transaction boundary.
- Add database-backed tests for SettlementLine source ownership and reconciliation semantics.
- Document and test fiscal period containment within the fiscal year.
- Complete provider settlement import, fee/reconciliation and outbox-driven ledger posting before enabling automated production settlement.

**Acceptance**
- Direct database writes cannot create a voucher whose ledger account, fiscal period or reversal target belongs to another Shop.
- A voucher can be posted exactly once, remains balanced, and cannot race successfully against a period close that has already committed.
- Concurrent capture/refund retries produce one treasury movement per idempotency key and balances/statuses reconcile exactly.
- Each order line has at most one immutable stock deduction, and its complete evidence graph cannot cross Shop boundaries.
- All critical guarantees are proven by PostgreSQL integration tests, not only mocked Prisma expectations.

- Documentation only: no runtime, Prisma schema, migration, API, seed or test files were changed in this section.
- **Phase 00 remains open.**

## 11.47 — Phase 00 final reconciliation, architecture closure gate and release-readiness review

### 11.47.1 — Repository baseline revalidated

- Re-read the current branch tree at the audited head. The repository contains 447 tracked blob paths in the inspected tree (not the older 651-path baseline), 12 backend module directories, 19 UI module areas, 24 Prisma migration SQL files and 32 TypeScript test/spec files.
- Backend modules present: analytics, auth, catalog, commission, core-finance, crm, delivery, inventory, orders, payments, purchasing and runtime.
- The root tRPC router composes auth, catalog, orders, delivery, inventory, finance, financial accounts, accounting mappings, purchasing, CRM, analytics, payments and ARAM routers. Several modules still use direct relative imports rather than a uniform workspace package boundary; the codebase is therefore modular but not yet consistently packaged.
- The packages/core source currently contains context, tRPC, RBAC and token modules, but the inspected tree contains no dedicated tests under packages/core. This leaves the central authentication/tenant/authorization boundary without a focused test suite.
- This is a fresh tree/source inspection at the current branch head; counts are repository snapshot facts, not claims about generated files or runtime behavior.

### 11.47.2 — Critical identity and tenant boundary remains open

- createContext resolves Shop from the request Host, then loads the User with shops: { select: { id: true }, take: 1 } without filtering that membership relation to the Host-resolved Shop. It sets shopId to the Host Shop first, or falls back to the first User Shop when no Host Shop is resolved.
- The context still uses global User.role, global warehouseIds and a global walletBalance. The Session lookup validates session existence, expiry and revocation, and tokenVersion is checked, but no exact ACTIVE membership is established for the selected Shop in this context path.
- protectedProcedure remains an alias of authedProcedure; it guarantees authentication, not tenant membership or a fine-grained permission. scopedProcedure checks a global role-to-permission matrix and does not itself establish Shop membership or resource ownership.
- server/router.ts still combines packaged imports and relative module imports. Router composition alone does not prove that every nested service lookup or every route has the correct Shop predicate.
- middleware.ts uses the client-maintained aram_role cookie for navigation gating. The source comment correctly says real enforcement belongs in tRPC; this cookie must never be treated as an authorization boundary. Its matcher is a finite list of staff surfaces, so new routes require explicit review.
- These are confirmed source-level gaps already raised in earlier sections, not newly fixed behavior. A secure tenant boundary requires exact active membership resolution, Shop-scoped grants/resources, and negative two-tenant tests before Phase 00 can close.

### 11.47.3 — Module and test coverage reconciliation

- The current snapshot has 32 test/spec files, but no tests under packages/core. Existing finance/payment tests provide useful service-level coverage, while many use mocked Prisma clients; the inventory concurrency integration test requires a configured database and does not replace full production-worker/two-tenant coverage.
- The 19 UI areas represent route/module presence, not evidence that every workflow is complete, accessible, production-ready or connected to authoritative backend state.
- The 12 backend module directories represent code ownership boundaries, not proof of complete module contracts, uniform permissions, tenant safety, lifecycle handling or operational observability.
- modules/runtime exists as a module directory, but earlier tree/source review did not establish a complete, centrally registered runtime implementation. Worker entrypoints, startup/shutdown, readiness and production process ownership must be verified as one deployment contract rather than inferred from the directory name.
- No full end-to-end restaurant journey was executed in this audit: onboarding → tenant selection → menu/recipe setup → purchase/receiving → stock → POS/order → kitchen → payment/refund → accounting posting → reports/close-of-day. This journey remains a release acceptance suite, not a claimed completed feature.

### 11.47.4 — CI workflow facts corrected against repository source

- The current .github/workflows/ci.yml defines PostgreSQL 16 and Redis 7 service containers. It installs frozen pnpm dependencies, generates Prisma Client, deploys migrations to a clean PostgreSQL database, runs TypeScript typecheck and Vitest unit tests.
- The earlier PR description/older notes that imply the workflow has no Redis service are stale and must be corrected before final human review.
- The workflow does not currently run next build or lint. The presence of a Redis service does not by itself prove that readiness endpoints, queue lifecycle, WAN interruption recovery or a production worker have been exercised end-to-end.
- The last audited commit before this section, b759bf011ea8c85d34c1d831ca3b3ab80c594d88, has CI Run #509 completed successfully for the pull_request event. There is no separate push run and the combined commit status endpoint is empty; the successful PR workflow is the evidence for that exact SHA only.
- Do not use the success of Run #509 to infer success for the next documentation commit. Verify the exact new SHA independently.

### 11.47.5 — Consolidated unresolved P0 gates

The following gates remain open across sections 11.1–11.46 and this reconciliation. They are grouped here to prevent parallel, scattered remediation:

1. **Identity and tenant membership:** implement exact ACTIVE ShopMembership resolution for every tenant request; remove first-Shop fallback; separate platform access from tenant membership; derive warehouse/section grants from that membership; test host mismatch, missing membership, suspended membership and cross-Shop resource IDs.
2. **Authorization completeness:** inventory every router and service entrypoint; distinguish authentication-only from permission-protected procedures; add least-privilege permission checks to CRM, purchasing, inventory and staff operations; ensure client cookies and UI guards are never trusted for authorization.
3. **Public and customer-facing boundaries:** secure receipt/support/club/ratings/menu/space/dine-in endpoints; require verifiable customer/order tokens where appropriate; prevent caller-supplied phone/order/amount from authorizing loyalty or staff actions; enforce shared rate limits.
4. **Cross-module tenant integrity:** close Review, Reservation, Supplier/PurchaseInvoice, Recipe, Inventory, Commission, Analytics and DomainEvent Shop ownership gaps; decide global/shared entity policies explicitly; use composite database constraints where feasible.
5. **Financial correctness:** resolve voucher number scope; enforce same-Shop ledger account/period/reversal references; prove posting versus fiscal close concurrency; add capture/refund/settlement idempotency race tests; complete currency/unit policy and legacy-order guards.
6. **Inventory and reservation concurrency:** ensure immutable stock deduction evidence is tenant-consistent; prove duplicate worker execution cannot double-deduct; make reservation expiry/no-show transitions conditional and validate table/customer ownership.
7. **Operational readiness:** define production runtime/worker ownership, startup/shutdown, readiness, queue retry/recovery and observability; run actual PostgreSQL/Redis integration and disconnected-network scenarios for the supported deployment profiles.
8. **Release verification:** add build/lint and production-like end-to-end workflows; execute the complete restaurant acceptance journey and two-tenant negative suite; update stale PR description/checklist and obtain human review.

### 11.47.6 — Phase 00 decision

- **Decision: Phase 00 is NOT ready to close.** The current repository contains substantial foundations and multiple successful targeted CI runs, but the central Shop membership boundary is still not fail-closed, critical cross-module tenant and financial integrity gaps remain, and the full two-tenant/end-to-end acceptance suite has not been demonstrated.
- Keep the existing roadmap as the single source of truth. Do not start new product-feature work or mark unresolved P0 items complete by documentation alone.
- Recommended next execution order (proposal, not an approved code change): (1) formalize and test the ShopMembership/context contract; (2) secure public endpoints and route/service authorization; (3) close cross-Shop DB/service relations; (4) prove financial and inventory concurrency; (5) execute production-like runtime and end-to-end acceptance.
- Any schema/API/runtime implementation must be a separately scoped, reviewed change with migration/rollback plan and explicit user approval. This section itself is documentation-only; no runtime, Prisma schema, migration, API, seed or test files were changed.
- **Phase 00 remains open.**

## 11.48 — ShopMembership target contract and migration blueprint

### 11.48.1 — Current-state evidence

- The current Prisma schema has `User.shops Shop[]` and `Shop.ownerId` / `Shop.owner`. This is a simple implicit many-to-many relation plus a separate owner foreign key; it does not carry per-Shop membership status, tenant role, invitation lifecycle, branch grants or warehouse grants.
- `User.role`, `User.warehouseIds`, `User.sections` and `User.sectionsManaged` are global User-level fields. The current context selects at most one related Shop without filtering for the Host-resolved Shop and falls back to the first related Shop when Host resolution yields no Shop.
- `Session` is linked to User and currently stores expiry, revocation and actorId, but no selected/active Shop. The context checks session validity and tokenVersion; it does not establish an ACTIVE membership for the resolved Shop.
- The current staff router lists, creates, updates, disables, resets and assigns sections to global User records. These operations are not scoped to a Shop in the inspected staff routes. Creating staff creates a User; it does not create an explicit Shop membership.
- Existing branch and warehouse models are already Shop-aware: Branch has (shopId,id) uniqueness, and Warehouse has shopId plus an optional branch relation. The missing layer is the grant connecting a particular user's membership to allowed branches/warehouses.
- The current global SystemRole and Permission enums/matrix can remain useful compatibility inputs during migration, but they are not a tenant-membership model. SUPER_ADMIN platform access must not be interpreted as ordinary membership in every Shop.
- This section defines a target contract and migration proposal only. No schema, migration, API or runtime behavior is changed here.

### 11.48.2 — Proposed domain model

**A. ShopMembership (required tenant identity)**

Proposed fields:
- id, userId, shopId
- status: INVITED, ACTIVE, SUSPENDED, REVOKED
- tenantRole: OWNER, ADMIN, MANAGER, CASHIER, WAITER, KITCHEN, INVENTORY_MANAGER, SUPPORT; ACCOUNTANT may be added only if a distinct finance role is approved rather than represented by permissions.
- invitedAt, invitedBy, activatedAt, activatedBy
- suspendedAt, suspendedBy, suspensionReason
- revokedAt, revokedBy, revocationReason
- createdAt, updatedAt, version (optional optimistic concurrency token)

Constraints and indexes:
- unique (userId, shopId); unique (shopId, id) for composite tenant references.
- indexes on (shopId, status), (userId, status), and tenant role where operational queries require them.
- userId and shopId are restrictive foreign keys; membership history should not disappear through cascade deletion of a User or Shop.
- Status changes are explicit state transitions; REVOKED is terminal for that membership row. Re-inviting a former member should either reactivate under an audited policy or create a new membership generation; do not silently erase the previous audit trail.

**B. MembershipBranchGrant and MembershipWarehouseGrant**

- Each grant references membershipId and shopId, and references Branch/Warehouse through composite (shopId, resourceId) foreign keys.
- A membership cannot receive a branch or warehouse grant belonging to another Shop, even through direct database writes.
- Warehouse access may be restricted to warehouses inside explicitly granted branches; an unbranched legacy warehouse requires an explicit direct warehouse grant and policy.
- Branch/warehouse grants are independent of tenantRole. Role determines the maximum capability ceiling; resource grants determine where those capabilities apply.
- Grant revocation is auditable. Avoid storing global warehouse IDs on User as the authority for tenant access.

**C. MembershipSectionGrant**

- Replace global string arrays with membership-scoped grants keyed by a canonical SectionKey, initially POS, KITCHEN and INVENTORY; future keys may include ORDERS, PURCHASES, FINANCE, STAFF, REPORTS, RESERVATIONS and DELIVERY after their routes and permissions are mapped.
- Each row is scoped to one membership. Do not treat a UI section grant as a substitute for API permission or resource ownership.
- Proposed policy: role defaults provide the maximum default surface; an explicit deny can reduce access; an explicit allow cannot exceed the role's capability ceiling. Decide whether no row means role default or deny before implementation, and keep that interpretation consistent in UI and API.
- If explicit deny is required, model effect (ALLOW/DENY) and unique (membershipId, sectionKey); otherwise use an explicit configured flag plus granted section rows. Do not mix both semantics.

**D. Permission evaluation**

Effective authorization is the intersection of:
1. valid account and session;
2. Shop is ACTIVE;
3. exact ShopMembership is ACTIVE;
4. tenantRole grants the requested capability;
5. branch/warehouse/section grant permits the requested resource;
6. target record is owned by the same Shop;
7. any platform override is separately authorized, reasoned, time-bounded and audited.

- Tenant role is not a copy of global User.role. Define a tenant role-to-permission matrix and keep permission checks server-side.
- ADMIN/MANAGER defaults must not bypass Shop membership or resource grants. A tenant administrator can administer only that Shop.
- Platform support access is a separate proposed PlatformAccessGrant model with narrow capability, target Shop, reason/ticket, grantedBy, expiry and revokedAt. SUPER_ADMIN global role alone should not silently impersonate or access tenant data.
- Global User.active remains an account-level kill switch. Membership status controls access to one Shop without disabling the same user's access to other Shops.
- CUSTOMER accounts do not become staff memberships automatically. Customer identity/loyalty access remains a separate domain policy.

### 11.48.3 — Proposed request and active-Shop contract

1. Validate signed token, Session existence, expiry/revocation, User.active and tokenVersion.
2. Resolve a candidate Shop from a trusted host/domain mapping, or from a server-validated activeShopId for native/mobile clients. Never accept a raw client-supplied shopId as proof of authorization.
3. Require the candidate Shop to be ACTIVE.
4. Load the exact (userId, shopId) membership and require status ACTIVE. No first-Shop fallback, no implicit membership, and no "role-only" tenant access.
5. Resolve role capabilities and branch/warehouse/section grants from that membership. Context should carry an immutable effective tenant scope, not global arrays copied from User.
6. Every tenant service receives a required Shop scope. A missing scope fails closed; null/undefined must never mean "all Shops".
7. Switching Shop is a server operation: validate ACTIVE membership, update the session's activeShopId (or issue a new Shop-bound session), audit the switch, and ensure the next request revalidates membership. A Host-resolved Shop and a session-selected Shop mismatch must be rejected or handled by an explicit documented host-switch policy.
8. For public storefront routes, Shop discovery may be public, but authenticated staff authorization remains a separate path. Public customer requests must not inherit staff membership or staff permissions.

**Session decision to validate before coding:** adding nullable activeShopId to Session is the simplest multi-Shop session selector, but it changes token/session semantics and requires mobile, web and impersonation compatibility tests. Alternative is a separate Shop-bound session record. Select one through an ADR before migration; do not implement both patterns.

### 11.48.4 — Ownership, invitation and lifecycle rules

- Every Shop owner must have exactly one ACTIVE OWNER membership for that Shop. Shop creation and ownership transfer must atomically update ownerId and the OWNER membership; no intermediate ownerless or dual-owner state should be observable.
- Ownership transfer requires re-authentication/strong confirmation, audit record, and explicit handling of the former owner's remaining access (demote to an approved tenant role or revoke). Never silently retain OWNER privileges.
- Staff invitation must bind a normalized unique account identity to the target Shop, create INVITED membership, and use a single-use expiring invitation token. Accepting an invite must not elevate an existing user's global role.
- A user may have memberships in multiple Shops with different tenant roles and grants. Suspending/revoking one membership must not disable other memberships or the global account.
- Account disable (User.active=false), membership suspension, membership revocation, Shop suspension and platform-access revocation are distinct state transitions with separate audit reasons.
- Removing a staff member from one Shop means revoking that membership and its grants, not deleting the global User or historical financial/operational records.
- Protect the last active OWNER from accidental removal; define a controlled transfer/recovery path before allowing owner membership revocation.
- Audit actor, target user, Shop, prior/new status, role changes, grant changes, reason and timestamp. Audit failure behavior for security-sensitive changes must be explicit; do not silently swallow it.

### 11.48.5 — Staged migration proposal

**Stage 0 — Inventory and backup**
- Inspect the actual PostgreSQL schema and implicit User-Shop join table name/rows in each environment; do not infer its physical table name from Prisma conventions.
- Snapshot membership pairs, Shop.ownerId values, global roles, warehouseIds, sections, active flags and existing staff routes. Produce reconciliation counts and orphan/mismatch reports before any write.
- Confirm whether each existing Shop owner is present in the implicit membership relation and whether existing staff users are attached to zero, one or multiple Shops.

**Stage 1 — Additive schema**
- Add ShopMembership and grant tables without removing User.shops or legacy User-level role/warehouse/section fields.
- Add unique/index constraints and composite Shop-aware foreign keys.
- Add optional session active-Shop selection only after the ADR in 11.48.3 is approved.
- No destructive rename/drop in the first migration.

**Stage 2 — Backfill and reconciliation**
- Backfill membership rows from existing User-Shop relation pairs with a documented mapping of legacy role to tenantRole.
- Backfill Shop.ownerId as OWNER membership and reconcile conflicts where the owner is not in the existing relation or where more than one candidate owner appears.
- Do not automatically turn every global ADMIN/SUPER_ADMIN into tenant ADMIN/OWNER. Platform roles remain platform-level.
- Convert warehouseIds/sections only when their resource ownership and intended Shop can be proven. Ambiguous global grants must be quarantined for manual reconciliation, not copied into every Shop.
- Preserve User.active as account status; map inactive accounts to non-active membership only if an explicit policy is approved. Do not conflate account disable with per-Shop suspension.

**Stage 3 — Dual-read / parity**
- Introduce a feature flag for membership-based context. Compare legacy and new effective access in shadow mode; log mismatches without granting extra access.
- Require explicit membership for newly created staff and owner workflows.
- Add parity dashboards/reports for membership counts, orphaned owners, unmapped roles, unscoped warehouses and sections.
- Do not let a legacy fallback authorize a request when membership lookup fails.

**Stage 4 — Enforce and retire legacy authority**
- Switch tenant context and every staff/admin service to exact ACTIVE membership.
- Make shopId required in tenant service contracts and reject null scope.
- Move role, branch, warehouse and section administration to membership APIs.
- Only after parity and rollback windows pass, remove the implicit relation as an authorization source and deprecate User-level warehouseIds/sections/sectionsManaged. Retain global User.role only for explicitly defined platform/account functions until fully separated.

**Rollback**
- Prefer additive migration and feature-flag rollback. Keep old columns/relations readable until enforcement is stable.
- If a backfill or parity check fails, stop before enabling enforcement; do not drop legacy data to force migration completion.
- Rollback must not reactivate revoked/suspended memberships or grant broader access than the pre-migration state.

### 11.48.6 — Required security and lifecycle acceptance tests

1. User A is ACTIVE in Shop A and has no membership in Shop B: requests against Shop B fail even when Shop B host is supplied.
2. User A has memberships in Shop A and B with different roles: switching Shop changes effective permissions and resource grants without changing global User.role.
3. INVITED, SUSPENDED and REVOKED memberships cannot access tenant APIs; reactivation requires an audited transition.
4. User.active=false, expired/revoked Session, tokenVersion mismatch and SUSPENDED Shop each fail closed.
5. Missing/unknown Host and absent active-Shop selection never select the first User Shop.
6. A tenant ADMIN cannot access another Shop or bypass branch/warehouse grants.
7. A membership cannot be assigned a Branch/Warehouse from another Shop at the database layer.
8. Explicit section deny overrides role defaults; explicit allow cannot exceed the role capability ceiling.
9. Shop creation and ownership transfer atomically preserve exactly one ACTIVE OWNER membership and matching Shop.ownerId.
10. Revoking a membership removes that Shop's access but preserves the User account, other Shop memberships and historical records.
11. Global platform support requires a separate active, scoped, unexpired and audited PlatformAccessGrant; tenant ADMIN does not receive platform powers.
12. Two concurrent role/grant updates do not leave contradictory or stale effective authorization; test transaction/optimistic version behavior.
13. Staff create/list/update/disable/reset/activity and audit endpoints are scoped to the active Shop and cannot enumerate users from another Shop.
14. Mobile, browser, host-based and impersonation sessions all obey the same membership check and cannot retain access after membership revocation.

### 11.48.7 — Open decisions before implementation

- Whether Session.activeShopId or a separate Shop-bound session is the canonical selector.
- Whether tenant roles are fixed enums or configurable roles; MVP recommendation is fixed tenant roles plus explicit permissions.
- Whether section grants support explicit DENY rows or only configured allow-lists; preserve role ceiling either way.
- Whether branch grants are mandatory for all branch-aware roles or optional when a Shop has one branch.
- How to represent accountant capability: dedicated ACCOUNTANT role or finance permissions attached to MANAGER/other roles.
- How to handle existing shared/global warehouse and section assignments that cannot be mapped confidently.
- Invitation delivery channel, expiry, resend, acceptance and identity collision rules.
- Platform support/impersonation approval, reason, expiry and audit retention.
- Whether a revoked membership can be reactivated or a new membership generation is required.

### 11.48.8 — Recommendation and implementation gate

- Recommended MVP: explicit ShopMembership with fixed tenant roles, separate branch/warehouse/section grants, exact active-Shop resolution, owner invariant, and a distinct platform-access path. Keep custom role builder and complex delegated administration out of the first implementation.
- Implement in small reviewed increments: (1) ADR + schema-only additive migration; (2) deterministic backfill/reconciliation report; (3) context resolver + two-tenant tests; (4) staff membership APIs/UI; (5) migrate module authorization and resource grants; (6) remove legacy authority after parity.
- The proposed design is not yet an approved schema decision. Do not edit Prisma schema, migrations, auth context, staff routes or UI until the user approves the ADR and implementation scope.
- Documentation only: no runtime, Prisma schema, migration, API, seed or test files were changed in this section.
- **Phase 00 remains open.**

## 11.49 — Tenant RBAC policy, capability registry and legacy-permission migration

### 11.49.1 — Source-backed baseline and design boundary

This section reconciles 11.29–11.30, 11.36–11.38 and the ShopMembership contract in 11.48. It also rechecked the current branch versions of:
- `packages/core/src/rbac.ts`
- `packages/core/src/trpc.ts`
- `modules/auth/src/routers/trpc.ts`
- `modules/auth/src/services/RBACService.ts`
- Prisma `Permission` and `SystemRole` enums
- the root router registration in `server/router.ts`

Confirmed current behavior:
- `packages/core/src/rbac.ts` defines one global `SystemRole → Permission[]` matrix. ADMIN and SUPER_ADMIN receive `ALL_PERMISSIONS`; MANAGER receives generic READ/WRITE/DELETE/MANAGE_USERS plus payment and financial-account capabilities.
- `scopedProcedure(scope)` maps legacy strings through `SCOPE_TO_PERMISSION`, then evaluates `ctx.user.role`. Catalog read/write and analytics read collapse to generic READ/WRITE; finance account and settings scopes share the same financial-account permissions.
- Core `protectedProcedure` is only an authentication alias. The auth package exports another function also named `protectedProcedure`, which adds global-role permission checks and optional warehouse scope. This naming/signature collision is a maintenance and omission risk.
- Auth `RBACService` uses the same global matrix and exempts both SUPER_ADMIN and MANAGER from warehouse scope checks. This exemption is not bound to a tenant membership or explicit platform grant.
- Prisma `Permission` currently contains 15 values: INVENTORY_READ, INVENTORY_ADJUST, INVENTORY_MANAGE_SUPPLIER, ORDERS_CREATE, ROLES_ASSIGN, READ, WRITE, DELETE, MANAGE_USERS, PAYMENTS_READ, PAYMENTS_CREATE, PAYMENTS_REFUND, FINANCIAL_ACCOUNTS_READ, FINANCIAL_ACCOUNTS_MANAGE and ALL_PERMISSIONS.
- Root router currently registers auth, catalog, orders, delivery, inventory, finance, financialAccounts, accountingMappings, purchasing, CRM, analytics, payments and ARAM. The authorization audit in 11.18, 11.31, 11.38 and 11.41 records that these surfaces do not share one consistent permission contract.
- CRM, inventory, purchasing and parts of orders/delivery use auth-only procedures in the inspected paths; their authentication guard must not be interpreted as a capability check.
- This is a target policy and migration blueprint, not a claim that every repository call site has been exhaustively enumerated. Existing source search coverage was incomplete. No code, Prisma schema, migration, seed, test or UI file is changed by this section.

### 11.49.2 — Recommended authorization vocabulary

Adopt four independent concepts, with no implicit privilege inheritance between them:

1. **Tenant role:** assigned to one ACTIVE ShopMembership and defines a hard maximum capability ceiling.
2. **Job profile:** one or more explicit operational duty templates attached to a membership (e.g. CASHIER, WAITER, KITCHEN, INVENTORY_OPERATOR, SUPPORT_OPERATOR, ACCOUNTING_OPERATOR). Profiles describe duties and may contribute only capabilities already allowed by the tenant-role ceiling.
3. **Resource/section grants:** explicit membership-scoped access to operational sections, branches, warehouses and (where needed) assigned tables/registers. These constrain where a capability may be exercised; they do not create the capability.
4. **Platform capability:** a separate security plane for SaaS operations, support and audited tenant access. It is not a tenant role, job profile or section grant.

**MVP recommendation:** use fixed tenant roles OWNER, ADMIN, MANAGER and STAFF; fixed server-defined job profiles; explicit section and resource grant tables; and a server-owned capability registry. Defer custom role builder, tenant-defined permission strings and arbitrary per-user capability overrides until the base policy is proven. This is a recommendation for product-owner approval, not an approved implementation decision.

### 11.49.3 — Canonical capability naming and registry contract

Use stable, server-defined identifiers in a single namespace. Recommended wire format is `domain.resource.action` (for example `pos.order.create` or `finance.voucher.post`). Avoid free-form client strings and avoid using UI route names as permission identifiers.

Each registry entry should define:
- immutable capability key and human-readable description;
- domain and risk classification (ordinary, sensitive, critical, platform);
- tenant/platform plane;
- allowed tenant-role ceiling and allowed job-profile defaults;
- required section key, if any;
- required resource scope (Shop, Branch, Warehouse, register, table, record owner);
- action preconditions and approval policy;
- audit requirement and minimum audit payload;
- whether step-up authentication or a second actor is required;
- lifecycle/deprecation status and replacement key, if renamed.

The server registry is authoritative. UI navigation and button visibility consume a read-only effective-capability projection from the server; neither UI state, cookie, request body nor JWT role claim can grant a capability.

### 11.49.4 — Proposed capability catalogue for restaurant MVP

The following is a proposed minimum catalogue. The identifiers are illustrative until the owner approves naming and coverage. Capabilities should be added only when a corresponding server route/service action exists and has a test.

**A. Shop, membership and governance**
- `shop.profile.read`, `shop.profile.manage`
- `shop.settings.read`, `shop.settings.manage`
- `shop.branch.read`, `shop.branch.manage`
- `membership.read`, `membership.invite`, `membership.suspend`, `membership.revoke`
- `membership.role.assign`, `membership.grant.manage`
- `shop.ownership.transfer` (critical; dedicated workflow only)
- `audit.shop.read`

**B. POS, orders and shifts**
- `pos.menu.read`, `pos.order.create`, `pos.order.read`, `pos.order.update`
- `pos.order.void.request`, `pos.order.void.approve`
- `pos.discount.apply`, `pos.discount.override`
- `pos.shift.open`, `pos.shift.close`, `pos.shift.reopen`
- `pos.cash.movement.record`, `pos.cash.variance.acknowledge`
- `pos.receipt.read`, `pos.receipt.reprint`

**C. Payments and customer balances**
- `payments.read`, `payments.intent.create`, `payments.capture.manual`
- `payments.refund.request`, `payments.refund.approve`, `payments.refund.execute`
- `payments.settlement.read`, `payments.settlement.reconcile`
- `customer.balance.read`, `customer.credit.manage` (only if on-account/credit workflow is approved)

**D. Kitchen, reservations and delivery**
- `kitchen.queue.read`, `kitchen.order.advance`, `kitchen.item.availability.manage`
- `reservation.read`, `reservation.create`, `reservation.update`, `reservation.cancel`, `reservation.no_show.manage`
- `delivery.order.read`, `delivery.dispatch`, `delivery.config.manage`

**E. Menu, recipe and catalogue**
- `menu.item.read`, `menu.item.manage`, `menu.price.manage`
- `recipe.read`, `recipe.manage`
- `catalog.category.manage`

**F. Inventory and procurement**
- `inventory.stock.read`, `inventory.stock.receive`, `inventory.stock.adjust`
- `inventory.stock.transfer`, `inventory.stock.count`, `inventory.stock.waste.record`
- `warehouse.read`, `warehouse.manage`, `warehouse.grant.manage`
- `supplier.read`, `supplier.manage`
- `purchasing.invoice.draft`, `purchasing.invoice.approve`, `purchasing.invoice.post`, `purchasing.invoice.cancel`

**G. Accounting and treasury**
- `finance.dashboard.read`, `finance.report.read`, `finance.report.export`
- `finance.account.read`, `finance.account.manage`
- `finance.mapping.read`, `finance.mapping.manage`
- `finance.fiscal_year.read`, `finance.fiscal_year.manage`
- `finance.period.read`, `finance.period.close`, `finance.period.reopen`
- `finance.voucher.read`, `finance.voucher.draft`, `finance.voucher.submit`
- `finance.voucher.approve`, `finance.voucher.post`, `finance.voucher.reverse`
- `treasury.account.read`, `treasury.account.manage`, `treasury.movement.read`

**H. CRM, staff and privacy**
- `crm.customer.read`, `crm.customer.manage`, `crm.loyalty.adjust`
- `crm.support.read`, `crm.support.reply`, `crm.support.resolve`
- `staff.profile.read`, `staff.profile.manage`
- `staff.activity.read`, `staff.login_audit.read`
- `payroll.read`, `payroll.prepare`, `payroll.approve` (inactive until payroll workflow and privacy model are approved)
- `data.customer.export`, `data.staff.export`, `data.finance.export`

**I. Analytics and platform plane**
- `analytics.dashboard.read`, `analytics.report.read`, `analytics.report.export`
- Platform-only examples: `platform.shop.support.read`, `platform.shop.impersonate`, `platform.billing.manage`, `platform.configuration.manage`, `platform.security.audit.read`.
- No tenant role, including OWNER, can grant or satisfy a platform capability.

### 11.49.5 — Proposed tenant-role ceilings

This table is a conservative default policy proposal. "Explicit" means the capability must be granted by an approved membership/job-profile setup and resource scope; it is not automatically included.

| Capability family | OWNER | ADMIN | MANAGER | STAFF |
|---|---|---|---|---|
| Shop profile and ordinary settings | Manage | Manage | Explicit | No |
| Branch configuration | Manage | Manage | Explicit | No |
| Invite and routine staff lifecycle | Manage | Manage within own ceiling | Explicit delegated subset | No |
| Assign tenant roles/grants | Full within policy, audited | Limited; cannot assign OWNER or exceed own ceiling | No by default | No |
| Ownership transfer | Dedicated protected workflow | No | No | No |
| POS and orders | Full tenant ceiling | Manage | Manage/explicit | Job profile + section/resource |
| Kitchen | Full tenant ceiling | Manage | Manage/explicit | KITCHEN profile + section |
| Menu/recipe/pricing | Manage | Manage | Explicit | No by default |
| Inventory/procurement | Full tenant ceiling | Manage | Explicit | Profile + warehouse grant |
| Accounting setup | Manage with audit | Explicit capability | No by default | No by default |
| Reports and financial reads | Read/manage | Explicit by data class | Explicit read | No by default |
| Voucher draft/submit | Yes | Explicit | No by default | No |
| Voucher approve/post/reverse | Separate critical capability and controls | Separate critical capability and controls | No by default | No |
| Payment capture | Yes subject to payment-method state | Explicit | Explicit | Cashier profile + assigned register |
| Refund request | Yes | Explicit | Explicit | Request only if approved |
| Refund approval/execution | Critical capability and policy | Critical capability and policy | No by default | No |
| Payroll and sensitive employee data | Explicit restricted capability | Explicit restricted capability | No by default | No |
| Bulk exports | Explicit per data class, audited | Explicit per data class, audited | No by default | No |
| Platform billing/support/configuration | No | No | No | No |

Important qualifications:
- OWNER authority is limited to the owned Shop. Owner status does not imply access to another Shop, SaaS billing, platform configuration or platform support.
- ADMIN is not a synonym for OWNER. ADMIN cannot transfer ownership, create a platform operator or automatically approve every financial/privacy-sensitive action.
- MANAGER must not bypass warehouse/branch scope and cannot delegate a capability they do not possess or exceed their own delegation ceiling.
- STAFF receives no broad generic READ/WRITE/DELETE. It receives only the intersection of assigned job profiles, section/resource grants and the approved capability ceiling.
- High-risk actions can require separate approval even for OWNER/ADMIN; a role ceiling is not an exemption from accounting controls, transaction state, idempotency or audit.

### 11.49.6 — Job-profile templates and section policy

Recommended fixed MVP profiles:
- CASHIER: POS order/read/create, receipt operations, shift actions and only enabled payment capture methods; no automatic refund approval, financial account management or finance export.
- WAITER: permitted table/order create/update and kitchen submission; no cash drawer close, refund execution or inventory adjustment.
- KITCHEN: kitchen queue/read and permitted preparation state transitions; no customer payment data, refund, menu price change or stock adjustment.
- INVENTORY_OPERATOR: stock read/receive/count and only explicitly granted transfer/adjust/waste actions; all operations restricted to granted warehouses.
- PURCHASING_OPERATOR: supplier/invoice draft and receiving actions only when approved; invoice approval/posting separated where required.
- ACCOUNTING_OPERATOR: prepare vouchers and read allowed ledgers/reports; posting/reversal/period close are separate capabilities.
- ACCOUNTING_APPROVER: approve/post only within delegated scope and with maker-checker separation.
- SUPPORT_OPERATOR: tenant-scoped ticket read/reply/resolve with minimum customer context; never cross-Shop impersonation.
- CUSTOM profile builder is deferred.

Profiles are explicit membership assignments or server-owned templates selected during staff onboarding. They are not inferred from global User.role. A user may hold multiple profiles in one Shop; the combined set is still intersected with the tenant-role ceiling and all resource grants.

Section keys are a separate navigation/operational gate. Proposed canonical initial keys: DASHBOARD, POS, KITCHEN, INVENTORY, PURCHASING, ACCOUNTING, REPORTS, STAFF, SUPPORT, RESERVATIONS, DELIVERY. Section access does not imply all capabilities within that section. A capability check must still run at the API/service boundary.

**MVP deny policy recommendation:** deny by default; a section/resource grant must exist where the capability requires one. Do not persist explicit DENY rows in the first iteration; absence of a grant means no access. If later product requirements need role-default grants with per-user denial, add explicit deny as a separately versioned policy feature. This avoids mixing allow-list and role-default semantics during the first migration.

### 11.49.7 — Delegation, approval and sensitive-operation policy

- **Delegation ceiling:** an actor can assign only roles, profiles, sections and resource grants that are within their own approved delegation ceiling. The server computes this; the client cannot submit a broader permission set.
- **No privilege creation by composition:** combining two job profiles cannot exceed the membership tenant-role ceiling. Granting a section does not grant capabilities. Granting a warehouse does not grant inventory actions.
- **Maker-checker:** where a workflow requires separation, creator/requester and approver/executor must be different active users with the relevant capability in the same Shop and permitted resource scope. Record both actors.
- **Discounts:** separate normal discount application from override. Percentage/amount thresholds, item restrictions and approval requirements remain product-owner decisions; until approved, do not infer unlimited discounts from MANAGER/ADMIN.
- **Refunds/voids:** separate request, approval and execution. Validate original payment/order, remaining refundable amount, current state, Shop, payment provider capability and idempotency. Thresholds and same/different-actor policy remain unresolved.
- **Cash drawer:** separate open, close, cash movement, variance acknowledgement and reopen. A POS role must not automatically gain all shift/cash capabilities.
- **Finance:** separate voucher draft, submit, approve, post and reverse; separate fiscal-period close/reopen. Require balanced entries, open period, Shop-owned accounts, source evidence, idempotency, concurrency protection and immutable audit. High-risk/manual actions may require maker-checker.
- **Payroll/privacy/export:** payroll and bulk exports are separate sensitive data classes. Reading staff profiles does not imply salary/bank access; reading customers does not imply export. Export requires reason, audit, data minimization and optional step-up authentication.
- **Platform support:** every tenant support/impersonation requires platform actor capability, target Shop, reason/ticket, expiry, visible support mode and immutable audit. Tenant OWNER/ADMIN/MANAGER cannot invoke platform access.

No thresholds or monetary limits are invented here. They require explicit product-owner policy and must be configurable by Shop only within platform-enforced bounds if configuration is later approved.

### 11.49.8 — Authorization evaluation contract

For every authenticated tenant request, evaluate in this order and fail closed:

1. Verify signed session, Session record, expiry, revocation, User.active and tokenVersion.
2. Resolve target Shop from trusted Host or a validated explicit active-Shop switch; require Shop ACTIVE.
3. Resolve exact (userId, shopId) ShopMembership; require ACTIVE.
4. Load tenant role, assigned job profiles, capability ceiling and section/resource grants from authoritative server/database state.
5. Check exact capability key. Unknown capability keys are configuration errors and must deny, not silently map to generic WRITE/READ.
6. Check required section grant, branch/warehouse/register/table scope and target record Shop ownership.
7. Evaluate action conditions: state transition, amount limits, approval actor separation, payment/refund lifecycle, idempotency and concurrency.
8. Execute mutation and required audit evidence in a transaction or durable outbox pattern appropriate to the operation.
9. Revalidate or invalidate cached effective permissions after membership, role, profile, grant, account or Shop status changes.

Platform requests use a separate evaluator and must not pass through a tenant role's ALL_PERMISSIONS shortcut. Missing Shop scope, missing resource scope or unknown permission is deny-by-default.

**Procedure naming recommendation:** standardize unambiguous primitives such as `publicProcedure`, `authenticatedProcedure`, `tenantProcedure`, `requireCapability(capability)` and `platformProcedure(capability)`. Do not retain two different APIs both named `protectedProcedure`. This refactor must be staged and must not be attempted as a broad rename before call-site inventory and tests.

### 11.49.9 — Legacy Permission/SystemRole reconciliation rules

The current enum and matrix do not permit safe one-to-one migration. The following is a treatment plan, not an automatic data migration:

| Legacy value | Observed current meaning | Proposed target treatment |
|---|---|---|
| ADMIN | Global ALL_PERMISSIONS | Candidate tenant ADMIN only after ShopMembership reconciliation; no automatic ownership, platform or high-risk financial grants |
| MANAGER | Generic READ/WRITE/DELETE/MANAGE_USERS plus payment and financial-account rights; warehouse bypass | Candidate tenant MANAGER; split every broad right into domain capabilities; remove all implicit scope bypass |
| INVENTORY_MANAGER | Global inventory read/adjust/supplier permissions | Candidate INVENTORY_OPERATOR profile plus explicit per-Shop warehouse grants; each legacy warehouse ID must be reconciled |
| CASHIER | Inventory read, order create, payment read/create, financial-account read | Candidate CASHIER profile; do not retain inventory, account or refund rights unless separately approved |
| WAITER | Generic READ and order create | Candidate WAITER profile with explicit table/branch/order scope; remove generic READ |
| KITCHEN | Generic READ | Candidate KITCHEN profile with kitchen-only queue/state capabilities; remove generic READ |
| SUPPORT | Generic READ/WRITE | Ambiguous legacy value; quarantine for explicit classification as tenant SUPPORT_OPERATOR or a separately assigned platform capability; never map to platform access by name |
| SUPER_ADMIN | Global ALL_PERMISSIONS and warehouse bypass | Platform identity/capability migration only; never auto-create tenant OWNER/ADMIN membership and never carry ALL_PERMISSIONS into tenant plane |
| CUSTOMER | No staff permissions | Keep in customer identity/authorization domain; do not create staff membership automatically |
| READ / WRITE / DELETE | Broad cross-domain capabilities | No direct migration. Map each call site to the narrow domain/action capability after source/service inspection |
| MANAGE_USERS | Broad global user management | Split into membership read/invite/suspend/revoke, bounded role/grant assignment, staff profile management and audit access |
| INVENTORY_READ / ADJUST / MANAGE_SUPPLIER | Inventory domain capabilities | Split read, receive, adjust, transfer, count, waste, supplier and warehouse scope; do not infer warehouse access |
| ORDERS_CREATE | Generic order creation | Split POS order creation, waiter/table order creation, public customer ordering and any service/system actor path |
| PAYMENTS_READ / CREATE / REFUND | Payment family, currently role-wide | Split payment read, manual capture, provider intent, refund request/approve/execute and settlement reconciliation |
| FINANCIAL_ACCOUNTS_READ / MANAGE | Financial account scopes | Split treasury/account read, financial-account setup, chart-of-account mapping, voucher and fiscal-period actions |
| ROLES_ASSIGN | Present in enum; actual use not exhaustively verified | Search every consumer; map only to bounded membership.role.assign if actively required, otherwise deprecate after compatibility proof |
| ALL_PERMISSIONS | Universal bypass marker | No tenant equivalent. Remove from tenant evaluator; platform capabilities remain explicit and separately audited |

Migration requirements:
- Build a complete call-site mapping before changing any enum or procedure. For every route/service: record capability, tenant scope, resource scope, data sensitivity, audit, approval and negative test.
- Never map a legacy role to every Shop membership or copy its global permissions to every Shop.
- A legacy role is not sufficient evidence for job profile, section grant, warehouse grant or owner status.
- Keep a compatibility adapter only for explicitly enumerated old routes during a bounded rollout; the adapter must resolve exact ACTIVE membership first and must not fall back to global role when mapping is absent.
- Remove generic scope aliases only after all callers have been migrated and a repository-wide search plus compile/test proves there are no remaining consumers.

### 11.49.10 — Module-by-module authorization migration matrix

| Router/module | Current audit finding | Required target contract |
|---|---|---|
| Auth/session | Global role and warehouse claims exposed; impersonation uses global role hierarchy | Identity/session only; tenant membership resolution per request; separate audited platform access |
| Catalog | Catalog scopes collapse to generic READ/WRITE | menu/catalog item capabilities, Shop-owned resource checks |
| Orders/POS | Some routes use auth-only guards; other operations have Shop-scoped service checks | distinct order create/update/void/discount/shift/payment capabilities plus table/branch/register scope |
| Delivery | Auth-only paths and mixed Shop config contracts | delivery order/config capabilities and exact Shop/resource ownership |
| Inventory | Core protected alias is auth-only in inspected paths; warehouse grants global | stock action capabilities + membership warehouse/branch grants; no MANAGER bypass |
| Purchasing | Auth-only protected routes; supplier/invoice cross-Shop gaps documented | supplier and invoice draft/approve/post capabilities with Shop-bound supplier/warehouse |
| CRM | Auth-only protected paths and customer/review/loyalty ownership gaps | customer/support/loyalty capabilities plus verified customer/order ownership |
| Analytics | analytics read aliases to generic READ | report-specific read/export capabilities, Shop and data-class scope |
| Finance | Broad finance account/manage scopes cover multiple high-impact actions | separate voucher lifecycle, account setup, mapping, fiscal period and report capabilities |
| Payments | create/read/refund family exists but is still broad by lifecycle | intent, manual capture, refund request/approve/execute and settlement reconciliation |
| ARAM staff | MANAGE_USERS/global User operations, global role assignment and section fields | Shop-scoped membership/staff APIs; account-level disable separated from membership lifecycle |
| ARAM support/warehouse | generic READ/WRITE and inventory gates with global/unscoped findings | dedicated support and stock capabilities, Shop/resource ownership, no caller-selected author |
| Platform operations | no independent platform capability model verified | platform-only procedure and explicit target/reason/expiry/audit |

This matrix summarizes the known audit evidence; it does not assert every procedure has been inventoried. The remaining exhaustive call-site scan is a Phase 00 acceptance requirement.

### 11.49.11 — Required test and acceptance matrix

**Role/capability tests**
1. STAFF with CASHIER profile can create permitted POS orders and capture only enabled methods, but cannot approve refunds, close an unassigned register or read finance reports.
2. STAFF with KITCHEN profile can read/advance permitted kitchen tickets, but cannot view customer payment details, change menu prices or adjust stock.
3. WAITER can operate only assigned tables/branch and cannot close cash shifts or issue refunds.
4. INVENTORY_OPERATOR cannot access a warehouse absent a membership grant; a forged ID and a valid ID from another Shop both fail.
5. SUPPORT_OPERATOR can access only tickets in its Shop and cannot set a reply author to STAFF, impersonate a customer or query another Shop.
6. MANAGER cannot bypass warehouse scope, assign OWNER/ADMIN, grant a capability beyond its delegation ceiling or use platform procedures.
7. ADMIN cannot transfer ownership, grant platform access or automatically post/reverse every voucher, approve all refunds, view payroll or export all data.
8. OWNER can administer only its own Shop; ownership does not grant platform billing or another Shop's data.
9. CUSTOMER identity cannot call staff procedures or gain staff membership by registration.
10. Unknown capability key and deprecated generic scope fail closed.

**Membership/resource tests**
11. All capabilities deny when User is disabled, Session expired/revoked, tokenVersion stale, Shop suspended or membership not ACTIVE.
12. Two-Shop user receives independent roles/profiles/grants; changing active Shop changes effective capability set.
13. Section grant without action capability fails; action capability without required section/resource grant fails.
14. Membership role/profile composition never exceeds role ceiling.
15. Foreign-Shop Branch/Warehouse/Register/Table/record ID is rejected at service and database boundaries where supported.
16. Role/grant revocation takes effect within the documented cache invalidation bound; stale JWT claims cannot preserve access.

**High-risk workflow tests**
17. Discount over configured threshold requires the approved override path and reason.
18. Refund request cannot execute twice; approval cannot be performed by an ineligible or disallowed same actor.
19. Voucher maker-checker, balanced posting, open period and reversal constraints are enforced through router and direct service entrypoints.
20. Payroll and bulk export remain denied until their data-class capabilities and audit policies are explicitly enabled.
21. Membership role/grant delegation cannot create a higher privilege than the actor can delegate.
22. Platform support fails without target Shop, reason/ticket, expiry and immutable audit; expired/revoked access fails immediately within the specified enforcement bound.

All critical tests must use two real Shops and a real PostgreSQL database for tenant/resource constraints. Mock-only tests are insufficient for database ownership invariants. Test router and direct service entrypoints; UI visibility is not security evidence.

### 11.49.12 — Unresolved owner decisions and implementation gates

The following must be approved before implementation:
- final capability key naming and whether identifiers use dot notation or retain colon notation;
- exact fixed tenant roles and whether OWNER/ADMIN/MANAGER/STAFF are accepted;
- job-profile set and whether profiles are persisted assignments or onboarding templates;
- canonical section keys and whether every membership must have explicit section grants;
- discount ceilings, refund thresholds, void policy and maker-checker conditions;
- cash drawer open/close/reopen and variance approval policy;
- voucher posting/reversal, fiscal close/reopen and accounting approver policy;
- payroll and export data classifications, reason/audit and step-up requirements;
- tenant staff support versus platform support classification;
- platform break-glass and impersonation approval/expiry/audit;
- compatibility window and removal schedule for generic Permission values and duplicate procedure APIs.

**Recommended approval package:** approve the four authorization dimensions, fixed MVP role ceilings, fixed job profiles, deny-by-default allow-list grants, action-specific sensitive capabilities, and separate platform evaluator. Keep thresholds, payroll and custom roles disabled until their policies are separately approved.

**Implementation sequence after approval:**
1. Complete repository-wide call-site inventory and capability-to-route/service map.
2. Approve an ADR and immutable capability registry.
3. Add membership-scoped role/profile/section/resource grant schema and additive migration (coordinated with 11.48).
4. Implement a tenant authorization evaluator with exact ShopMembership and fail-closed behavior; add real-PostgreSQL two-Shop tests.
5. Migrate one vertical at a time: POS/orders, kitchen, inventory/purchasing, CRM/support, finance/payments, analytics/staff.
6. Replace generic scope aliases and duplicate `protectedProcedure` APIs after all consumers migrate.
7. Remove global User.role, warehouseIds and sections from tenant authorization only after parity and rollback gates pass; retain any platform identity separately.
8. Run build, lint, migration, full unit/integration, two-Shop security and restaurant end-to-end acceptance; human review before release.

No Prisma, runtime, router, migration, seed, test or UI implementation is authorized by this section. No role mapping or capability grant should be applied to production data from this proposal alone. **Phase 00 remains open.**


### 11.50 — Branch, warehouse and resource-scope contract

**هدف ممیزی:** تعیین مرز دسترسی کارکنان به شعبه‌ها و منابع عملیاتی، بدون فرض گرفتن اینکه عضویت در یک Shop به معنی دسترسی به تمام شعبه‌ها یا انبارهای آن است. این بخش ادامهٔ مستقیم قراردادهای ShopMembership در 11.48 و Capability/RBAC در 11.49 است؛ هیچ مدل یا سیاست پیشنهادی در این بخش به‌عنوان تصمیم نهایی یا پیاده‌سازی‌شده تلقی نمی‌شود.

#### 11.50.1 — شواهد واقعی schema و migration فعلی

فایل اصلی بررسی‌شده: `packages/database/prisma/schema.prisma` در head این ممیزی.

| موجودیت | وضعیت واقعی فعلی | پیامد |
|---|---|---|
| Branch | دارای `id`، `shopId` اجباری، `code`، `name`، `isActive` و `isDefault`؛ کلیدهای یکتای `(shopId, code)` و `(shopId, id)` | شعبه tenant-owned است؛ اما یکتایی «فقط یک شعبهٔ پیش‌فرض فعال» در schema مشاهده نشد. |
| Warehouse | دارای `shopId` اجباری، `branchId` اختیاری و `locationType`؛ رابطهٔ مرکب `(shopId, branchId) → Branch(shopId,id)` | انبار بدون شعبه مجاز است؛ اتصال به شعبهٔ Shop دیگر در DB رد می‌شود. فیلد وضعیت فعال/غیرفعال برای Warehouse در مدل دیده نشد. |
| Order | `shopId` و `branchId` هر دو nullable؛ FK مرکب شعبه با Shop دارد | سفارش legacy یا بدون شعبه ممکن است؛ FK شعبه را فقط وقتی هر دو مؤلفه حاضر باشند محدود می‌کند. |
| JournalVoucher | `shopId` nullable و `branchId` nullable؛ FK مرکب شعبه دارد | سند مالی می‌تواند legacy/بدون Shop یا شعبه باشد؛ سیاست انتساب سندهای قدیمی هنوز باید تعیین شود. |
| Shift | `shopId` nullable و `cashierId` دارد؛ در مدل بررسی‌شده branchId ندارد | شیفت به شعبه یا صندوق فیزیکی مشخص متصل نیست؛ مالکیت Shop به‌تنهایی جای تخصیص منبع را نمی‌گیرد. |
| User | دارای `warehouseIds`، `sections` و `sectionsManaged` در سطح User و نه ShopMembership | این داده‌ها برای کاربر چندفروشگاهی قابل تفکیک و اتکای tenant-safe نیستند. |
| Section / Register / DiningTable | مدل مستقل Prisma با این نام‌ها در schema فعلی پیدا نشد | فعلاً نمی‌توان برای این منابع grant دیتابیسی معتبر تعریف کرد. `CourtyardSpace` وجود دارد اما مدل محتوایی/فضایی است و FK به Shop ندارد؛ نباید آن را بدون تصمیم دامنه معادل میز عملیاتی رستوران فرض کرد. |

Migrationهای موجود `20261217060000_warehouse_branch_assignment`، `20261217070000_order_branch_assignment` و `20261217080000_journal_voucher_branch` ستون‌های اختیاری branchId و FK مرکب را افزوده‌اند. Migration انبار صراحتاً داده‌های قدیمی بدون branch را حفظ می‌کند. این‌ها حفاظت از **مالکیت شعبه** هستند، نه حفاظت از **دسترسی کاربر به شعبه/انبار**.

#### 11.50.2 — وضعیت فعلی authorization و رفتارهای قابل اتکا نبودن

1. `packages/core/src/context.ts` هنوز `User.role` و `User.warehouseIds` را در context قرار می‌دهد؛ Shop از Host resolve می‌شود، اما membership دقیق ACTIVE برای همان Shop اثبات نمی‌شود و fallback قدیمی `user.shops[0]` نیز باقی است. این موضوع در 11.47/11.48 ثبت شده و در این بخش دوباره طراحی نمی‌شود.
2. `modules/auth/src/services/RBACService.ts` دارای `GLOBAL_SCOPE_ROLES = { SUPER_ADMIN, MANAGER }` است. در نتیجه MANAGER و SUPER_ADMIN از کنترل warehouseIds مستثنا می‌شوند. این رفتار با مدل پیشنهادی tenant membership و resource grants ناسازگار است؛ MANAGER نباید به‌واسطهٔ عنوان نقش از scope انبار عبور کند.
3. `modules/auth/src/domain/warehouseScope.ts` صرفاً دادهٔ legacy را parse می‌کند؛ منبع authoritative دسترسی tenant-scoped نیست.
4. `server/aram/aramRouter.ts` برای بخش‌های kitchen/pos/inventory از `SECTION_DEFAULTS` بر اساس نقش global استفاده می‌کند و در صورت `sectionsManaged` به آرایهٔ global User.sections تکیه دارد. این gate، مجوز capability یا مالکیت resource نیست.
5. همان فایل در مسیرهای قدیمی warehouse:
   - `warehouse.overview` موجودی‌ها، گردش‌ها و انبارها را بدون فیلتر shopId می‌خواند.
   - `warehouse.move` Stock را با ingredientId + warehouseId و بدون shopId پیدا/به‌روزرسانی می‌کند؛ در ایجاد Stock و StockMovementLog نیز fallback ناامن `ctx.user.shopId ?? 'aram-main'` دارد.
   - `warehouse.ingredients` مواد و انبارها را بدون shopId فیلتر می‌کند.
   این مسیرها شکاف واقعی tenant/resource هستند و باید در اولویت اصلاح اجرایی قرار گیرند؛ این ممیزی صرفاً آن‌ها را مستند می‌کند.
6. `modules/inventory/router.ts` برای enqueue و وضعیت deduction، Order را با shopId محدود می‌کند؛ این کنترل مالکیت Shop سفارش است، نه مجوز دقیق capability یا grant انبار.
7. `modules/inventory/services/StockDeductionService.ts` انبار را با id + shopId بررسی می‌کند و اگر سفارش branchId داشته باشد، انبار را به همان branch محدود می‌کند. اما اگر branchId سفارش null باشد، شرط شعبه حذف می‌شود و هر Warehouse همان Shop می‌تواند از نظر این شرط انتخاب شود؛ policy برای سفارش بدون شعبه و warehouseهای branch-bound روشن/اجراشده نیست.
8. مسیرهای مالی branchId را برای اسناد/گزارش‌ها می‌پذیرند و queryهای گزارش در محدوده shopId کار می‌کنند؛ این به‌تنهایی اثبات نمی‌کند کاربر فقط branchهای مجاز خود را می‌بیند. مجوز Branch-level در این مسیرها احراز نشده است.
9. UI و فایل‌های `app/_modules/warehouse` صرفاً مصرف‌کنندهٔ API هستند؛ پنهان‌کردن گزینه در رابط کاربری مرز امنیتی محسوب نمی‌شود.

**نتیجه:** در وضعیت فعلی سه مفهوم با هم اشتباه گرفته شده‌اند: دسترسی به بخش (section)، اجازهٔ انجام عملیات (capability) و اجازهٔ دسترسی به منبع مشخص (resource scope). هیچ‌کدام جای دیگری را نمی‌گیرد.

#### 11.50.3 — قرارداد هدف پیشنهادی برای resource scope

ارزیابی مجوز یک درخواست tenant باید اشتراک همهٔ شروط زیر باشد:

`ACTIVE session/account` AND `ACTIVE ShopMembership` AND `role capability ceiling` AND `job-profile capability` AND `required section grant` AND `resource scope grant` AND `record belongs to resolved Shop` AND `action preconditions`.

- Role ceiling مشخص می‌کند عضویت اصولاً چه capabilityهایی را می‌تواند داشته باشد.
- Job profile دسترسی‌های شغلی پایه را پیشنهاد/اعمال می‌کند، اما سقف نقش را افزایش نمی‌دهد.
- Section grant فقط دسترسی به فضای کاری مانند kitchen/pos/inventory را می‌دهد؛ به‌تنهایی اجازهٔ خواندن/تغییر داده نمی‌دهد.
- Resource grant دامنهٔ Branch/Warehouse و در آینده Register/TableArea را محدود می‌کند.
- مالکیت رکورد با `shopId` و در صورت نیاز `branchId` در query و DB مستقل بررسی می‌شود.
- MANAGER، ADMIN و OWNER نیز از این intersection مستثنا نیستند؛ دسترسی گسترده فقط با grant صریح و قابل audit صادر می‌شود. Platform SUPER_ADMIN مسیر جداگانه دارد و نقش tenant محسوب نمی‌شود.

#### 11.50.4 — Branch/Warehouse hierarchy و semantics

**Branch**
- Branch متعلق به دقیقاً یک Shop است.
- چند Branch می‌تواند به یک Membership اعطا شود؛ هیچ فرض «فقط یک شعبه برای هر کارمند» وجود ندارد.
- غیرفعال‌کردن Branch باید ایجاد عملیات جدید را متوقف کند، اما اسناد، سفارش‌ها و گزارش‌های تاریخی را حذف یا از دسترس حسابرسی خارج نکند.
- حذف Branch دارای Warehouse، Order یا JournalVoucher وابسته باید به‌واسطهٔ FK محدود بماند؛ lifecycle پیشنهادی soft-disable است.
- `isDefault` یک تنظیم انتخاب پیش‌فرض UI/عملیاتی است، نه مجوز دسترسی. یکتایی default فعال و رفتار تغییر default هنوز تصمیم/constraint جداگانه می‌خواهد.
- Branch فعلاً parentBranch یا hierarchy چندسطحی ندارد؛ در طراحی MVP سلسله‌مراتب شعبه اختراع نشود.

**Warehouse**
- Warehouse متعلق به یک Shop است و می‌تواند به یک Branch همان Shop متصل یا بدون Branch باشد.
- Branch grant فقط Warehouseهای متصل به همان Branch را پوشش دهد؛ Warehouse بدون Branch با Branch grant قابل دسترسی خودکار نیست.
- Warehouse grant مستقیم، دسترسی به همان انبار را می‌دهد و مستقل از Branch grant است.
- برای سفارش branch-bound، انبار انتخابی باید متعلق به همان Shop و همان Branch باشد، مگر یک سیاست انتقال/تأمین بین‌شعبه‌ای جداگانه و مجاز وجود داشته باشد.
- برای سفارش بدون Branch، انتخاب انبار نباید به معنی دسترسی به همهٔ انبارهای Shop باشد؛ تا زمان تعیین Branch یا grant مستقل به Warehouse، عملیات branch-sensitive باید fail-closed شود.
- Warehouse فعلی فیلد active/status ندارد؛ تا تعریف lifecycle و migration، رفتار disable را نمی‌توان موجود فرض کرد. افزودن status فقط پس از تصمیم مالک محصول و بررسی وابستگی‌های خرید/موجودی/تاریخچه انجام شود.

**سیاست دسترسی گسترده به کل Shop**
- خالی بودن لیست grantها هرگز به معنی ALL نیست.
- نبود grant یا نبود policy صریح یعنی DENY برای capabilityهای resource-scoped.
- اگر کسب‌وکار دسترسی سراسری یک Shop را نیاز دارد، باید یک grant/policy صریح مانند `ALL_RESOURCES_IN_SHOP` برای نوع منبع مشخص، همراه actor، زمان، دلیل و audit ثبت شود؛ این نباید از role=MANAGER یا از null/empty array استنتاج شود.
- Branch grant و Warehouse grant مستقل باقی بمانند؛ Branch grant برای انبارهای آیندهٔ همان Branch به‌صورت query-derived اعمال شود، نه با snapshot شکننده از فهرست انبارهای موجود در روز اعطا.

#### 11.50.5 — مدل دادهٔ پیشنهادی: MVP و موارد مؤجل

**MVP پیشنهادی، پس از تصویب ADR و هماهنگ با 11.48**
1. `MembershipBranchGrant`: اتصال ShopMembership به Branch همان Shop، با unique روی membershipId + branchId و actor/timestamps برای اعطا و لغو.
2. `MembershipWarehouseGrant`: اتصال ShopMembership به Warehouse همان Shop، با unique روی membershipId + warehouseId و actor/timestamps.
3. یک representation صریح و audit‌شده برای scope سراسری هر resource type، در صورت تصویب محصول؛ نبود grant عادی نباید این حالت را بسازد.
4. در تمام grantها، shopId باید قابل اثبات و همسان با ShopMembership، Branch و Warehouse باشد؛ در صورت امکان composite FKهای tenant-aware نظیر `(shopId, branchId)` و `(shopId, warehouseId)` با کلیدهای یکتای متناظر در parentها استفاده شود. اگر Prisma برای رابطهٔ موردنظر نیازمند تغییر ساختار باشد، طراحی migration و DB constraint باید جداگانه بررسی شود؛ صرف validation سرویس کافی نیست.

**مؤجل، تا زمان وجود مدل دامنه و workflow واقعی**
- `MembershipRegisterGrant`: تا وقتی Register/CashDrawer به‌عنوان مدل مستقل و Shop-owned تعریف نشده، ساخته نشود. Shift فعلی به Register متصل نیست.
- `MembershipTableAreaGrant` یا TableGrant: تا وقتی میز/ناحیهٔ سالن مدل عملیاتی tenant-owned با FK و lifecycle روشن ندارد، ساخته نشود. `CourtyardSpace` فعلی جایگزین اثبات‌شدهٔ آن نیست.
- generic `MembershipResourceAssignment`: فقط اگر تعداد resource typeها و نیازهای واقعی justify کند؛ در MVP دو رابطهٔ صریح Branch/Warehouse قابل فهم‌تر و قابل آزمون‌ترند.
- custom resource roles و سلسله‌مراتب چندسطحی شعبه خارج از MVP بمانند.

#### 11.50.6 — قواعد lifecycle، جابه‌جایی و تاریخچه

1. **اعطا/لغو grant:** در transaction، با actor و reason؛ revoke باید در همان commit دسترسی مؤثر را حذف کند. حذف membership نیز باید grantهای آن را غیرفعال/لغو کند، نه اینکه تاریخچهٔ audit را پاک کند.
2. **تغییر Branch یک Warehouse:** فقط با capability مستقل و preconditionهای عملیاتی؛ موجودی، اسناد خرید، movementها، رزروها و گزارش‌های branch باید بررسی شوند. انتقال سادهٔ FK بدون reconciliation ممنوع باشد.
3. **تغییر Branch سفارش:** قبل از شروع آشپزخانه/کسر موجودی/ثبت مالی فقط از مسیر مجاز و audit‌شده؛ بعد از ایجاد اثرات مالی یا inventory، اصلاح با reversal/correction و حفظ lineage انجام شود، نه overwrite خام branchId.
4. **تغییر مالکیت/Shop:** شناسهٔ resource نباید از Shop A به Shop B منتقل شود. انتقال بین tenantها، اگر اصلاً پشتیبانی شود، فرایند export/import و ساخت رکورد جدید با lineage است؛ نه update کردن shopId.
5. **غیرفعال‌سازی Branch/Warehouse:** عملیات جدید رد شود؛ خواندن تاریخچه بر اساس capability تاریخی/گزارشی باقی بماند. Warehouse status هنوز در schema وجود ندارد و این رفتار تا migration آینده صرفاً قرارداد پیشنهادی است.
6. **حذف:** Branch دارای مراجع باید Restrict/soft-disable؛ Warehouse دارای stock/movement/purchase history نیز نباید hard-delete شود.
7. **تراکنش و هم‌زمانی:** هنگام انجام عملیات حساس، grant و active state باید در همان transaction یا با نسخه/قفل قابل اتکا ارزیابی شود؛ race میان revoke و stock move/refund/posting نباید اجازهٔ عملیات بعد از revoke بدهد.
8. **cache:** هیچ warehouse/branch grant داخل JWT به‌عنوان منبع حقیقت ذخیره نشود. اگر cache مجوز لازم شد، کلید آن membershipId + membership authorization version باشد؛ هر role/profile/section/resource grant change نسخه را افزایش دهد و invalidation منتشر کند. برای عملیات حساس مالی/موجودی، DB re-check ترجیح دارد. سقف تأخیر revoke باید پیش از production عددگذاری و با تست اثبات شود.

#### 11.50.7 — قرارداد سرویس/API و route coverage

هر service method tenant-sensitive باید `shopId` را از context معتبر دریافت کند و آن را در تمام queryهای resource و parent/child به‌کار ببرد؛ shopId ورودی کاربر قابل اعتماد نیست. ورودی branchId/warehouseId باید با `shopId` resolve شود و سپس resource grant کاربر بررسی شود. ID معتبر در Shop دیگر باید پاسخ عدم دسترسی/عدم وجود امن بدهد و هیچ side effect نداشته باشد.

| مسیر/سرویس بررسی‌شده | کنترل فعلی مشاهده‌شده | کار لازم در مهاجرت |
|---|---|---|
| core context | Host Shop + user shops take 1 + first-Shop fallback؛ بدون exact ACTIVE membership | حل Shop معتبر + membership دقیق، بدون fallback |
| auth RBACService | global role و global warehouseIds؛ MANAGER/SUPER_ADMIN scope bypass | capability evaluator مبتنی بر Membership؛ حذف bypass tenant |
| ARAM sectionGate | role defaults و User.sections global | section grant روی membership؛ جدا از capability |
| ARAM warehouse.overview | queryهای Stock/Movement/Warehouse بدون shopId | scope Shop + capability + Branch/Warehouse grants |
| ARAM warehouse.move | lookup Stock با ingredientId/warehouseId؛ write با fallback `aram-main`؛ TRANSFER به‌صورت منفی‌کردن یک انبار | حذف fallback، validate همهٔ والدها، grant مبدأ/مقصد، انتقال اتمیک دوطرفه و audit |
| ARAM warehouse.ingredients | Ingredient/Warehouse بدون shopId | فیلتر Shop و scope مجاز |
| inventory router | Order در enqueue/status با shopId | capability inventory action + resource grant و scope انبار |
| StockDeductionService | OrderItem/MenuItem/Ingredient/Warehouse بررسی Shop؛ branch فقط وقتی Order.branchId موجود است | fail-closed برای سفارش بدون Branch و warehouse branch-bound؛ grant انبار/شعبه و DB tenant constraints |
| finance router/service | shopId در ورودی سرویس؛ Branch ID در برخی گزارش‌ها | بررسی Branch grant برای گزارش‌ها و اسناد branch-scoped؛ validation branch فعال در عملیات جدید |
| warehouse UI API | client wrapper | فقط UI؛ امنیت باید در server/service enforce شود |

این جدول call-siteهای مشاهده‌شده در این گام است، نه ادعای پوشش تمام routeها. inventory کامل تمام queryهای مستقیم Prisma، workerها، cronها، scripts و service entrypointها همچنان شرط پذیرش Phase 00 است.

#### 11.50.8 — مهاجرت داده‌های global فعلی

1. هیچ `User.warehouseIds` یا `User.sections` بدون ShopMembership قابل انتقال مستقیم به همهٔ فروشگاه‌های کاربر نیست.
2. فقط زمانی Warehouse grant قابل backfill است که user→Shop membership، Warehouse.shopId و قصد تخصیص با شواهد مستقل و بدون ابهام به هم وصل شوند.
3. اگر User به چند Shop متصل است، warehouseIds global نمی‌گوید شناسه متعلق به کدام membership بوده؛ رکورد مبهم quarantine شود و دسترسی جدید صادر نشود.
4. اگر warehouse ID وجود ندارد، متعلق به Shop دیگر است یا داده خراب است، grant ساخته نشود؛ گزارش reconciliation تولید شود.
5. `sectionsManaged=false` به معنی دسترسی خودکار بر مبنای نقش global است؛ آن را به grant صریح membership تبدیل نکنید مگر mapping محصولی و owner-approved وجود داشته باشد. `sectionsManaged=true` نیز به‌دلیل نبود tenant association به‌طور خودکار به یک Shop نسبت داده نشود.
6. shadow-read باید خروجی policy جدید را با legacy مقایسه و اختلاف‌ها را log کند؛ legacy fallback نباید در زمان shadow یا enforcement به کاربر دسترسی اضافه کند.
7. rollout: inventory و dry-run → quarantine و owner review → backfill فقط موارد قطعی → shadow parity → enforcement روی یک مسیر → گسترش مرحله‌ای → حذف legacy reads پس از معیار rollback/observability.
8. rollback فقط باید به نسخهٔ قبلی کد برگردد؛ نباید grantهای مبهم را به دسترسی گسترده تبدیل کند.

#### 11.50.9 — تست‌های الزامی و acceptance

- دو Shop مستقل با Branch/warehouseهای هم‌نام؛ شناسهٔ معتبر Shop B در درخواست Shop A باید در API، service و DB reject شود.
- Membership دارای دو Branch grant فقط به همان دو Branch دسترسی دارد؛ Branch سوم و Branch بدون grant رد می‌شود.
- Branch grant فقط warehouseهای همان Branch را پوشش می‌دهد؛ warehouse بدون Branch نیازمند direct grant است.
- direct Warehouse grant بدون Branch grant فقط همان Warehouse را مجاز می‌کند.
- هیچ grant، آرایهٔ خالی، مقدار null یا role=MANAGER دسترسی ALL ایجاد نمی‌کند.
- scope سراسری فقط با grant صریح و audit‌شده قابل فعال‌سازی است.
- membership یک کاربر در Shop A و B نقش، job profile، section و resource grant مستقل دارد.
- branchId سفارش A + warehouse شعبهٔ دیگر A رد می‌شود؛ branchId null + warehouse branch-bound نیز تا تعیین policy/grant مستقل رد می‌شود.
- branchId یا warehouseId غیرفعال/غیرمجاز در عملیات جدید رد می‌شود؛ خواندن تاریخچهٔ مجاز حفظ می‌شود.
- تغییر Branch Warehouse با stock/purchase history بدون workflow تأییدشده رد می‌شود.
- revoke هم‌زمان با stock move یا financial posting: فقط یکی از دو ترتیب transactionally معتبر باشد و پس از commit revoke عملیات بعدی رد شود.
- لغو grant بلافاصله cache/version را invalidates کند؛ JWT قدیمی و cache stale مجوز را زنده نگه ندارند.
- مهاجرت legacy: assignment قطعی backfill؛ assignment چندShop/مبهم quarantine؛ هیچ fallback یا افزایش دسترسی رخ ندهد.
- هیچ endpoint قدیمی ARAM نتواند دادهٔ انبار Shop دیگر را بخواند یا Stock/Movement را با Shop دیگر ایجاد/تغییر دهد.
- همهٔ آزمون‌های DB ownership روی PostgreSQL واقعی اجرا شوند؛ تست mock-only برای composite FK کافی نیست.

#### 11.50.10 — تصمیمات باز و گیت اجرا

نیازمند تأیید مالک محصول/معماری:
- آیا Branch grant به‌صورت پیش‌فرض Warehouseهای فعلی و آیندهٔ آن Branch را شامل می‌شود؟ پیشنهاد این سند: بله، به‌شکل query-derived و فقط برای همان Branch.
- آیا دسترسی سراسری Shop برای هر resource type لازم است؟ اگر بله، representation و approval/audit آن باید جداگانه تصویب شود.
- سیاست عملیات برای Order بدون Branch چیست؟ پیشنهاد امن: fail-closed برای عملیات انبار branch-bound تا تعیین Branch یا direct Warehouse grant صریح.
- آیا یک Warehouse بدون Branch باید برای کارکنان branch-scoped قابل تخصیص باشد؟ پیشنهاد: فقط direct Warehouse grant.
- آیا Warehouse به status فعال/غیرفعال نیاز دارد و چه عملیاتی هنگام غیرفعال‌سازی مجاز می‌ماند؟
- آیا Shift باید به Branch و Register/CashDrawer متصل شود؟ مدل فعلی چنین اتصال‌هایی ندارد.
- آیا مدل سالن/میز فعلی باید به Shop و Branch متصل شود؟ `CourtyardSpace` فعلی مدل محتوایی بدون Shop FK است و نباید بی‌تصمیم تغییر معنا دهد.
- آیا `isDefault` باید در هر Shop دقیقاً یک Branch فعال را مشخص کند یا هیچ/چند default مجاز است؟
- سقف زمانی قابل قبول برای اعمال revoke و invalidation چیست؟

**ترتیب اجرای پیشنهادی پس از تصویب:** (1) رفع فوری warehouse endpoints بدون Shop filter و حذف fallback `aram-main`؛ (2) تکمیل ShopMembership و capability evaluator؛ (3) افزودن branch/warehouse membership grants و composite constraints؛ (4) سیاست branch برای Order بدون Branch و Warehouse بدون Branch؛ (5) مهاجرت legacy با quarantine؛ (6) آزمون‌های PostgreSQL دوShop و route/service coverage؛ (7) سپس Register/TableArea و اتصال Shift، فقط بعد از مدل‌سازی دامنه.

**محدودهٔ این commit:** فقط همین سند مرکزی roadmap به‌روزرسانی می‌شود. هیچ Prisma schema، migration، router، service، worker، test، seed یا UI تغییر نکرده است. هیچ legacy grant یا دسترسی تولیدی ساخته نشده است. **Phase 00 همچنان باز است.**


### 11.51 — Cross-module Branch/Warehouse usage inventory and enforcement gaps

**هدف:** دنبال‌کردن Branch/Warehouse از ورودی API تا service، worker، query و write دیتابیس؛ مشخص‌کردن مسیرهایی که Shop filter دارند اما هنوز resource grant/branch authorization ندارند؛ و ثبت ترتیب بستن شکاف‌ها. این بخش بر snapshot مخزن در commit قبلی متکی است. شمارش tree همان snapshot: 447 فایل tracked. این inventory بر مسیرهای مرتبط و فایل‌های کد یافت‌شده متمرکز است؛ تا اجرای جست‌وجوی ماشینی کامل روی همهٔ Prisma callsiteها و تست منفی، ادعای «تمام queryهای پروژه پوشش داده شده‌اند» نمی‌شود.

#### 11.51.1 — تفکیک چهار لایهٔ کنترل

در ممیزی callsiteها چهار وضعیت جداگانه ثبت می‌شود:
- **T (Tenant filter):** query با shopId محدود شده است.
- **B (Branch validation):** branchId از نظر وجود و تعلق به همان Shop بررسی شده است.
- **R (Resource grant):** کاربر برای Branch/Warehouse مشخص اجازهٔ دسترسی دارد.
- **C (Capability):** اجازهٔ انجام action مشخص با capability معتبر بررسی شده است.

وجود T به معنی B/R/C نیست. بسیاری از مسیرهای فعلی T دارند اما B/R ندارند؛ بعضی مسیرها حتی T را نیز ندارند. `protectedProcedure` در core طبق 11.49 فقط authentication است و به‌تنهایی C را اثبات نمی‌کند.

#### 11.51.2 — مسیرهای inventory و background worker

| مسیر | شواهد واقعی | شکاف باقی‌مانده |
|---|---|---|
| `modules/inventory/router.ts → enqueueOrderDeduction` | سفارش مرجع با `id + shopId` پیدا می‌شود؛ shopId به queue payload اضافه می‌شود؛ protectedProcedure فقط auth است | ورودی `menuItemId` و `quantityOrdered` به payload ارسال می‌شوند ولی Worker آن‌ها را مرجع حقیقت نمی‌داند؛ API هنوز capability و Warehouse grant را بررسی نمی‌کند؛ enqueue فقط وجود Order را چک می‌کند نه مجوز انبار انتخابی |
| `modules/inventory/worker.ts` | Order با `id + shopId + PENDING` خوانده می‌شود؛ خطوط واقعی DB استفاده می‌شوند؛ کل کسر در transaction انجام می‌شود؛ status با updateMany شرطی تغییر می‌کند؛ failure update نیز Shop-scoped است | Worker هویت actor/membership را در payload ندارد و اجرای مجوز به‌صورت زمان enqueue یا اجرای worker تعریف نشده؛ برای jobهای سیستمی باید system capability محدود و audit actor مشخص شود. warehouse branch policy همچنان به service وابسته است |
| `StockDeductionService.executeDeduction` | OrderItem با Order.shopId؛ MenuItem با shopId؛ Warehouse با id + shopId؛ Stock update/find و Movement create با shopId؛ اگر Order.branchId موجود باشد Warehouse باید همان branchId را داشته باشد | اگر Order.branchId null باشد شرط Branch حذف می‌شود و هر Warehouse همان Shop از نظر این شرط ممکن است؛ Warehouse بدون Branch و warehouse branch-bound policy کامل نیست. Recipe با menuItemId تنها خوانده می‌شود و recipe ownership/Shop composite relation احراز نشده؛ این شکاف قبلاً در 11.43/11.45 هم ثبت شده است. هیچ MembershipWarehouseGrant بررسی نمی‌شود |
| `modules/inventory/queue.ts` | BullMQ queue factory؛ payload در router/worker قرارداد دارد | jobId قطعی از Order/Shop در این فایل تعریف نشده؛ authorization مستقل در queue layer وجود ندارد |
| `worker-entry.ts` / startup | entrypoint مستقل worker در tree موجود است | lifecycle، duplicate startup، graceful shutdown، readiness و deployment ownership باید در ممیزی runtime/operational جداگانه بسته شود؛ از وجود entrypoint به‌تنهایی سلامت production نتیجه نمی‌شود |
| `stock-deduction-concurrency.integration.test.ts`، `warehouse-branch-assignment.integration.test.ts`، `queue.redis.integration.test.ts` | تست‌های مرتبط در tree وجود دارند | وجود فایل تست اثبات نمی‌کند همهٔ سناریوهای دو Shop، no-branch, grant revoke, cross-tenant FK و runtime startup پوشش داده شده‌اند؛ باید test body و اجرای واقعی PostgreSQL/Redis در گیت پذیرش بررسی شود |

**نتیجهٔ inventory:** مسیر deduction نسبت به مسیرهای legacy ARAM tenant-awareتر است، اما Branch null، Recipe ownership و membership warehouse grants هنوز مانع بستن scope هستند.

#### 11.51.3 — Orders، reservation و shift

| مسیر | کنترل فعلی | شکاف |
|---|---|---|
| `OrderService.finalizeOrder` | Order با `id + shopId` خوانده و update می‌شود؛ branchId سفارش در event/accounting payload حفظ می‌شود | branchId از ابتدا باید هنگام create/assignment به Branch همان Shop validate شود؛ membership branch grant و capability نهایی نشده است |
| `OrderService.applyDiscount` | Order با `id + shopId` خوانده می‌شود | capability مستقل discount، سقف تخفیف، branch scope و audit actor باید از قرارداد 11.49/11.50 اعمال شود |
| `ReservationService.createReservation` | overlap با `shopId + tableId` بررسی می‌شود و reservation با shopId ساخته می‌شود | schema/route باید table و customer را همان Shop اثبات کند؛ مدل میز tenant-owned و branch-owned هنوز در schema احراز نشده؛ branch grant قابل اعمال نیست |
| `ReservationService.processNoShowJobs` | jobهای expiry را با status/time می‌خواند | updateها با id تنها انجام می‌شوند؛ باید conditional update با status قبلی و tenant lineage/Shop relation اجرا شود؛ worker/job system identity و audit روشن شود |
| `ShiftService.openShift/closeShift` | open shift با shopId + cashierId؛ close با shiftId + shopId و cashier ownership | Shift فعلی branchId و Register/CashDrawer ندارد؛ opening shift به معنی branch/register authorization نیست. close route فعلاً به دلیل عدم قطعیت واحد پولی عمداً خطا می‌دهد؛ این محدودیت مالی جدا از branch scope است |
| `ordersRouter` | Shop ID از context گرفته و به service پاس می‌شود | Shop context هنوز first-Shop fallback دارد و exact ACTIVE ShopMembership ندارد؛ role/capability/resource grant check مستقل لازم است |

#### 11.51.4 — Purchasing و delivery

**Purchasing**
- `purchasing.router.ts` Shop ID را الزامی می‌کند و آن را به service می‌دهد.
- `purchasing.service.ts` Warehouse را ابتدا با id می‌خواند و سپس `warehouse.shopId === shopId` را بررسی می‌کند؛ Ingredientها با shopId محدودند؛ Stock و Movement با Shop و Warehouse ثبت می‌شوند.
- Supplier هنوز Shop ownership قطعی ندارد و با ID تنها resolve می‌شود؛ PurchaseInvoice مدل shopId مستقل ندارد و invoiceNumber یکتایی سراسری دارد (جزئیات 11.45).
- branchId در ورودی PurchaseInvoice دیده نشد؛ در نتیجه فاکتور خرید به warehouse وصل است، ولی سیاست انتساب شعبه و دسترسی branch-scoped برای ثبت/مشاهدهٔ خرید مشخص نیست.
- MembershipWarehouseGrant/capability برای Warehouse انتخابی وجود ندارد.

**Delivery**
- `DeliveryZoneService` config را با shopId می‌خواند و با shopId ایجاد/به‌روزرسانی می‌کند.
- `DeliveryService` shopId را به zone service می‌دهد.
- DeliveryConfig فعلی branchId ندارد؛ بنابراین شعاع/زون ارسال per-Shop است نه per-Branch. اگر کسب‌وکار ارسال مستقل هر شعبه می‌خواهد، مدل باید صریحاً تصمیم‌گیری شود؛ نباید از Branch ID بدون schema/UX/business rule استفاده شود.
- router از scopedProcedure با permission legacy استفاده می‌کند؛ این مجوز global matrix است و هنوز Membership capability evaluator نیست.

#### 11.51.5 — Analytics و Commission

**Analytics**
- sales analytics و shift performance با shopId query می‌شوند.
- `getTopProducts` هنوز shopId اختیاری دارد و در نبود آن فیلتر Shop حذف می‌شود؛ router فعلی shopId را الزامی و پاس می‌کند، اما public/service-level contract باید shopId را اجباری کند تا callsite جدید نتواند ناخواسته گزارش global تولید کند.
- گزارش Branch-aware جداگانه در این service مشاهده نشد؛ branch scope کاربر و branch filter برای خروجی‌های مربوط به شعبه هنوز نیازمند طراحی است.

**Commission**
- سفارش با ID خوانده و shopId آن بعداً مقایسه می‌شود؛ بهتر است query از ابتدا با `id + shopId` محدود شود تا دادهٔ tenant دیگر حتی موقتاً load نشود.
- ChartOfAccount با shopId فیلتر می‌شود.
- duplicate JournalVoucher lookup در این service قبلاً با Shop omission شناسایی شده (11.43/11.45)؛ در بررسی جاری همچنان باید در مسیر commission بماند.
- Commission و wallet هنوز branch dimension و resource grants ندارند؛ نباید بدون policy کسب‌وکار branch attribution فرض شود.

#### 11.51.6 — Finance و branch filters

- Finance router برای هر درخواست Shop ID را از context معتبر فعلی می‌گیرد و به service می‌دهد؛ در حال حاضر context هنوز membership-safe نیست.
- Voucher create/reverse/post و fiscal year/period queryها عمدتاً با shopId محدودند.
- `getBranchSalesComparison` Branchها را با `shopId + id in branchIds` resolve می‌کند و تعداد match را بررسی می‌کند؛ این کنترل تعلق Branch به Shop است (B)، نه grant کاربر (R).
- `getSalesSummary`، `getAccountLedger` و `getTrialBalance` branchId اختیاری می‌گیرند. در صورت branchId، فیلتر branch اعمال می‌شود؛ اما service باید Branch را صریحاً با shopId resolve کند و MembershipBranchGrant را enforce کند. نبود branchId فعلاً می‌تواند گزارش کل Shop بدهد؛ این رفتار باید فقط با capability صریح shop-wide مجاز باشد.
- گزارش‌های مالی که چند Branch را دربر می‌گیرند باید بررسی کنند آیا کاربر مجاز به **تمام** Branchهای درخواستی است؛ مجاز بودن یکی از آن‌ها کافی نیست.
- Branch attribution روی JournalVoucher nullable است؛ گزارش بدون Branch باید اسناد unassigned/legacy را با policy شفاف مدیریت کند، نه اینکه ناخواسته آن‌ها را به همهٔ شعبه‌ها نسبت دهد.
- FinancialAccountها Shop-scoped هستند اما Branch-scoped نیستند؛ این ممکن است عمداً منبع مالی سطح Shop باشد. تفکیک حساب بانکی Shop-wide از صندوق/Register شعبه‌ای نیازمند تصمیم دامنه است.

#### 11.51.7 — ARAM legacy و public/operational surface

در `server/aram/aramRouter.ts` موارد زیر به‌طور مشخص دیده شدند:

1. `warehouse.overview`: Stock، StockMovementLog و Warehouse بدون where.shopId خوانده می‌شوند.
2. `warehouse.move`: Stock با ingredientId + warehouseId بدون shopId پیدا می‌شود؛ update با id تنها انجام می‌شود؛ ایجاد Stock و Movement از `ctx.user.shopId ?? 'aram-main'` استفاده می‌کند؛ TRANSFER در arithmetic فعلی صرفاً sign منفی دارد و انتقال دوطرفهٔ مبدأ/مقصد نیست.
3. `warehouse.ingredients`: Ingredient و Warehouse بدون Shop filter خوانده می‌شوند.
4. `sectionGate/hasSection`: global User.sections و role defaults؛ نه ShopMembershipSectionGrant.
5. سایر order/shift paths زیادی در همین فایل shopId را صریحاً می‌گیرند و queryهای Order/Shift را با Shop محدود می‌کنند؛ این به معنی Branch grant یا capability enforcement نیست.
6. مسیرهای عمومی menu/receipt/loyalty/support/ratings که در 11.31–11.47 ثبت شده‌اند خارج از inventory شعبه/انبار هستند، اما تا زمانی که router monolithic است باید در route inventory نهایی باقی بمانند.

**اولویت امنیتی:** سه endpoint انبار ARAM یک مسیر P0 هستند؛ تا زمان اصلاح و تست، نباید در محیط multi-tenant واقعی فعال/قابل اتکا فرض شوند.

#### 11.51.8 — Cross-cutting policy gaps

- **Context:** shopId از Host یا first-Shop fallback می‌آید؛ هیچ callsite downstream نمی‌تواند این را با query filter جبران کند. Exact ACTIVE membership اولین گیت است.
- **Authorization:** core protectedProcedure auth-only؛ legacy scopedProcedure از global role؛ Manager bypass؛ بخش‌ها global. هیچکدام جای Membership capability + resource grant را نمی‌گیرند.
- **Database:** Branch/Warehouse مالکیت Shop دارند و Warehouse→Branch composite FK موجود است؛ اما Membership→Branch/Warehouse grant table هنوز وجود ندارد. بسیاری از روابط domain (Recipe, Supplier, Reservation table/customer, PurchaseInvoice) هنوز composite tenant integrity ندارند.
- **Workers:** worker payload دارای shopId است اما actor/membership/capability context ندارد. برای job کاربرمحور باید actor و authorization decision snapshot/audit تعریف شود؛ برای job سیستمی باید service identity با capability محدود تعریف شود.
- **Branchless records:** Order/JV می‌توانند branchId null داشته باشند؛ policy fallback به «تمام شعب» ممنوع است. گزارش shop-wide و عملیات branch-sensitive باید دو capability جدا داشته باشند.
- **Resource lifecycle:** Branch دارای isActive است، Warehouse در schema فعلی active/status ندارد؛ هیچ API نباید status غیروجود را فرض کند.
- **Caching:** grantها در JWT قرار نگیرند؛ نسخهٔ authorization و invalidation پس از تغییر عضویت/branch/warehouse grants لازم است.
- **UI:** انتخاب شعبه یا مخفی‌کردن Warehouse در فرم صرفاً UX است؛ API/service/worker باید همان policy را enforce کنند.

#### 11.51.9 — ترتیب اصلاح اجرایی و acceptance gates

**P0 — قبل از هر rollout چندمستاجری**
1. اصلاح ARAM warehouse.overview/ingredients به Shop-scoped queries.
2. اصلاح warehouse.move: require exact Shop, validate Ingredient + Warehouse + Stock same Shop, atomic transaction, conditional stock update, no `aram-main` fallback.
3. حذف semantics جعلی TRANSFER تا طراحی transfer واقعی دو انبار، دو movement و transaction واحد.
4. رفع exact ACTIVE ShopMembership و حذف first-Shop fallback در core context.
5. بستن recipe ownership و branch-null warehouse policy در StockDeductionService.
6. تست PostgreSQL دوShop برای تمام موارد فوق.

**P1 — authorization و scope**
1. MembershipBranchGrant/MembershipWarehouseGrant + capability evaluator.
2. enforce grant در inventory, purchasing, ARAM, finance branch reports و هر API دارای resource ID.
3. اجباری کردن shopId در AnalyticsService.getTopProducts.
4. conditional tenant-safe Reservation expiry jobs.
5. تصمیم و enforce Branch assignment در Order create/finalize و خرید.
6. worker system identity/actor audit و revocation semantics.

**P2 — مدل عملیاتی**
1. تصمیم per-Branch بودن DeliveryConfig.
2. Branch/Register/CashDrawer relation برای Shift/POS.
3. tenant/branch-owned Table/Area و reservation constraints.
4. Commission/financial-account branch attribution در صورت نیاز محصول.
5. UI branch/resource selector فقط پس از تکمیل server enforcement.

**Acceptance matrix**
- هر query/write حساس به Warehouse باید حداقل shopId را در همان query predicate داشته باشد؛ بررسی مالکیت پس از fetch به‌تنهایی کافی نیست.
- هر ورودی Branch/Warehouse ID باید same-Shop validation و membership grant داشته باشد.
- دو Shop با IDهای منابع مستقل: cross-Shop read/write و job payload tampering باید بدون side effect رد شوند.
- Branch-scoped membership با grant شعبه A نباید گزارش شعبه B یا Warehouse B را ببیند.
- کاربر دارای فقط direct Warehouse grant نباید به warehouseهای هم‌Branch دیگر دسترسی بگیرد.
- jobهای Worker با shopId دستکاری‌شده یا resource خارج از scope رد شوند؛ system jobs نیز identity و capability محدود داشته باشند.
- گزارش shop-wide بدون branchId فقط با capability صریح shop-wide اجرا شود.
- null branchId هیچ‌وقت به معنی دسترسی به همهٔ شعبه‌ها نباشد.
- grant revoke در عملیات مالی/انبار و cache بعدی فوراً مؤثر باشد.
- هیچ test mock-only جایگزین اثبات composite FK و query isolation روی PostgreSQL نیست.

#### 11.51.10 — وضعیت و محدودیت ممیزی

این بخش inventory مسیرهای کلیدی branch/warehouse را از router تا service/worker مستند کرد. هنوز مواردی برای فاز بعدی لازم است: جست‌وجوی کامل تمام Prisma callsiteها در کل 447 فایل، بازخوانی کامل body تمام تست‌های موجود، اجرای تست‌های واقعی PostgreSQL/Redis، بررسی deploy/runtime worker و بازبینی route registration در server root. بنابراین این بخش به‌تنهایی گواهی امنیت یا آمادگی production نیست.

**محدودهٔ commit:** فقط `docs/PRODUCT-ROADMAP.md` تغییر می‌کند. هیچ schema، migration، API، service، worker، test، seed یا UI اجرا/ویرایش نشده است. Phase 00 باز می‌ماند؛ هیچ endpoint یا PR merge نشده است.


### 11.52 — Prisma Query inventory and database Tenant Isolation audit

**هدف:** ممیزی الگوی دسترسی دیتابیس از Prisma client مرکزی تا Router/Service/Worker؛ تفکیک فیلتر Tenant از بررسی مالکیت پس از fetch، کنترل روابط تو‌در‌تو، عملیات نوشتن، aggregateها، jobها و SQL خام. این بخش بر snapshot شاخه `docs/accounting-phase-1-audit` در commit `a8ead96d3f01d218ab0c1bbdb968c25a6e8c2601` و فایل‌های tracked موجود در tree همان snapshot متکی است. بررسی حاضر روی فایل‌های زیرساخت و مسیرهای اصلی ماژول‌ها و ARAM متمرکز است؛ تا اسکن ماشینی تمام callsiteها و تست منفی روی PostgreSQL، ادعای پوشش صددرصدی تمام Queryهای پروژه مطرح نمی‌شود.

#### 11.52.1 — قرارداد تشخیص Tenant Isolation

هر عملیات دیتابیس باید در یکی از این وضعیت‌ها طبقه‌بندی شود:

- **T0 — Tenant predicate:** خود Query شامل شناسه Shop معتبر در `where` است؛ برای write نیز شرط در همان update/delete اعمال می‌شود.
- **T1 — Post-fetch ownership check:** ابتدا با ID تنها fetch و سپس مالکیت بررسی می‌شود. این روش ممکن است جلوی خروج داده را بگیرد، اما بارگذاری دادهٔ Tenant دیگر، race بین check و write، و خطای فراموش‌شدن guard را باقی می‌گذارد.
- **T2 — Parent-derived scope:** شناسهٔ فرزند از Parent معتبر و Tenant-scoped به دست آمده، ولی رابطهٔ دیتابیس با composite FK تضمین نشده است.
- **G — Global/shared:** داده واقعاً سراسری یا کاتالوگ مشترک است؛ باید دلیل دامنه‌ای و مجوز platform-level روشن داشته باشد. «نداشتن shopId» به‌تنهایی مجوز global بودن نیست.
- **U — Unscoped/unknown:** هیچ کنترل کافی یا مالکیت مستند مشاهده نشده است.

T0 نیز به‌تنهایی اثبات عضویت فعال کاربر، Branch grant، Warehouse grant یا Capability نیست؛ آن چهار لایه در 11.49 تا 11.51 تعریف شده‌اند. فیلتر Tenant فقط مرز داده است، نه مجوز کامل عملیات.

#### 11.52.2 — زیرساخت Prisma و مرزهای سراسری

| فایل/مورد | شواهد snapshot | نتیجه |
|---|---|---|
| `packages/database/src/client.ts` | یک PrismaClient مشترک و cache در global برای محیط غیر production ساخته می‌شود؛ هیچ query extension، middleware، tenant context یا RLS enforcement در این فایل دیده نشد | تمام کنترل Tenant به قرارداد Router/Service واگذار شده است؛ یک callsite بدون فیلتر می‌تواند دادهٔ چند Shop را بخواند یا تغییر دهد |
| `packages/database/src/client.ts` | Prisma log با `log: ['query']` فعال است | P1 عملیاتی: در محیط‌های حساس باید محتوای query/پارامترها و مسیر نگهداری log از نظر دادهٔ شخصی، توکن/اطلاعات مالی و دسترسی اپراتور بررسی و سیاست log صریح شود |
| `packages/core/src/context.ts` | Host با domain به Shop resolve می‌شود؛ User با ID تنها fetch می‌شود؛ رابطه `shops` با `take: 1` خوانده می‌شود و `shopId: shop?.id ?? user.shops[0]?.id` ساخته می‌شود | شکاف ریشه‌ای P0 که در 11.36/11.48/11.51 ثبت شده: Host Shop بدون اثبات ACTIVE membership پذیرفته می‌شود و first-Shop fallback وجود دارد |
| `packages/core/src/trpc.ts` | `protectedProcedure = authedProcedure`؛ `scopedProcedure` ماتریس global role را بررسی می‌کند | هیچ‌کدام Tenant membership یا Resource grant را به‌صورت خودکار enforce نمی‌کنند؛ callsite باید Shop و مجوز را جداگانه اعمال کند |
| `modules/orders/src/infrastructure/prisma.ts` | `OrderRepository.updateOrder(id, data)` از `order.update({ where: { id } })` استفاده می‌کند؛ متد عمومی `createOrder(data)` نیز دادهٔ ورودی را بدون ساخت Tenant context می‌پذیرد | P1 طراحی: این repository abstraction ذاتاً tenant-safe نیست؛ فقط callsiteهای دارای قرارداد معتبر باید از آن استفاده کنند یا API آن به shopId و write predicate اجباری تغییر کند |
| SQL خام | در `server/aram/aramRouter.ts` یک `$queryRaw` با template literal برای شمارش Stock مشاهده شد؛ در فایل‌های نمونه‌برداری‌شده `$executeRaw` دیگری تأیید نشد | Query پارامتری است و interpolation خام کاربر دیده نشد، اما Tenant predicate ندارد؛ ممیزی تمام tracked sourceها برای raw SQL هنوز کامل نیست |

**اصل هدف:** افزودن Prisma extension یا RLS می‌تواند defense-in-depth باشد، اما تا زمانی که قرارداد تراکنش، worker، platform operations و public endpoints روشن نشده، هیچ‌کدام را جایگزین کنترل صریح سرویس‌ها فرض نمی‌کنیم. RLS در صورت انتخاب باید با connection pooling، transaction-local tenant context، background jobs و platform support به‌صورت واقعی طراحی و تست شود.

#### 11.52.3 — ARAM: مسیرهای بدون Tenant predicate و aggregateهای بین‌فروشگاهی

| مسیر | شواهد واقعی | شدت/اقدام |
|---|---|---|
| `server/aram/aramRouter.ts → warehouse.overview` | `stock.findMany`، `stockMovementLog.findMany` و `warehouse.findMany` بدون `shopId` اجرا می‌شوند | **P0**: نشت موجودی، هزینه میانگین، گردش و فهرست انبارهای چند Shop |
| `warehouse.ingredients` | `ingredient.findMany` و `warehouse.findMany` بدون Tenant filter | **P0**: فهرست مواد و انبار سایر Shopها قابل مشاهده است |
| `warehouse.move` | Stock با `ingredientId + warehouseId` پیدا می‌شود؛ update فقط با `id` است؛ در create و Movement از `ctx.user.shopId ?? 'aram-main'` استفاده می‌شود؛ عملیات در transaction واحد نیست | **P0**: امکان دست‌کاری موجودی Tenant دیگر، race در read-modify-write، و ثبت Stock/Movement با Tenant fallback ناسازگار |
| `pulse` | شمارش SupportTicket و Order بدون Shop filter؛ شمارش Stock با SQL خام و بدون شرط Shop | **P0**: aggregate بین Tenantها در داشبورد کارمند |
| `receipt.byOrder` | public endpoint، Order را با ID تنها می‌خواند و اطلاعات سفارش/مشتری/اقلام را بازمی‌گرداند | **P0 برای افشای داده**: شناسهٔ سفارش به‌تنهایی باید مجوز دسترسی نباشد؛ receipt token غیرقابل حدس/محدود و کمینه‌سازی داده یا احراز هویت Tenant لازم است |
| `dineIn` public order creation | بعضی MenuItemها ابتدا با `id in ids` خوانده می‌شوند؛ مسیر باید با Shop عمومی مشخص‌شده و مالکیت تمام آیتم‌ها در همان Query/transaction اثبات شود | **P1**: public context باید دقیقاً به یک Shop محدود باشد و هیچ ID از منوی Shop دیگر پذیرفته نشود |
| `media.hero` و `siteSetting` | تنظیمات با key سراسری خوانده/نوشته می‌شوند و MANAGE_USERS global role gate است | **P1 / تصمیم دامنه**: اگر hero واقعاً global platform setting است، دسترسی platform-admin لازم است؛ اگر هر رستوران بنر خود را دارد، کلید باید Tenant-scoped باشد |
| `spaces` / `courtyardSpace` | فهرست و تغییرات فضاها با ID یا بدون Shop filter انجام می‌شود؛ schema فعلی در مدل این مسیر Shop ownership روشن ندارد | **P1 / تصمیم دامنه**: مشخص شود این فضاها دادهٔ ثابت یک Demo/Platform هستند یا منابع رزروپذیر هر Shop؛ در حالت دوم schema و query باید Tenant-owned شوند |
| `loginAudit` | فهرست LoginAudit با فیلتر اختیاری فقط بر اساس ok و بدون Tenant scope | **P1**: اگر گزارش پلتفرمی است، platform permission؛ اگر گزارش کارکنان یک Shop است، رابطه و فیلتر Shop لازم است |

در مقابل، مسیرهای بورد آشپزخانه، سفارش‌های POS، تغییر وضعیت سفارش، لغو و پرداخت دستی در همان فایل در چند مورد `shopId` را در Query یا `updateMany` شرطی دارند؛ این مسیرها از نظر T بهترند، اما هنوز به membership/capability و کنترل منابع Branch/Warehouse نیاز دارند.

#### 11.52.4 — Catalog، Recipe و روابط تو‌در‌تو

| فایل/متد | وضعیت فعلی | شکاف |
|---|---|---|
| `CatalogService.createProduct` | Category با ID تنها خوانده می‌شود؛ Product و Variant با shopId ورودی ساخته می‌شوند | اگر Category قرار است Tenant-owned باشد، Category ID باید همان Shop را اثبات کند؛ اگر shared catalog است، policy آن باید G و صریح باشد |
| `CatalogService.getProductById` | `shopId` nullable است و در نبود آن `where: { id, shopId: undefined }` عملاً ID-only می‌شود | **P1**: سرویس حساس نباید قرارداد Tenant اختیاری داشته باشد؛ public catalog باید Shop را از host/slug معتبر resolve کند |
| `RecipeService.getRecipeDetails` | Recipe با ID تنها خوانده می‌شود | **P1**: فقط برای مسیر داخلی trusted یا با resource ownership check مجاز؛ API عمومی باید shopId/parent ownership داشته باشد |
| `RecipeService.getRecipeForVariant` | ProductVariant با ID تنها خوانده و سپس در صورت وجود shopId، مالکیت post-fetch بررسی می‌شود؛ shopId نیز nullable است | **P1**: query باید با `id + shopId` انجام شود؛ نبود Shop نباید فیلتر را حذف کند |
| `RecipeService.updateRecipe` | Variant با ID تنها خوانده می‌شود و سپس shopId بررسی می‌شود؛ Recipe با menuItem.shopId resolve و Ingredientها با shopId محدود می‌شوند؛ revision در transaction ساخته و active revision با compare-and-swap تغییر می‌کند | الگوی write و CAS خوب است؛ lookup اول Variant باید tenant-scoped شود. روابط Recipe→MenuItem و RecipeRevision→Ingredient باید با composite FK هم از cross-Shop relation در سطح DB جلوگیری کنند |
| `StockDeductionService` | OrderItem، MenuItem، Warehouse، Stock و Movement در queryهای اصلی با Shop محدود شده‌اند؛ recipe با menuItemId تنها خوانده می‌شود | بخش عمده T درست است؛ Recipe و تمام relationهای revision باید همان Shop را در سطح relation و DB تضمین کنند؛ Branch null و Warehouse grant طبق 11.51 باز است |

Nested create/update فقط وقتی امن است که Parent قبلاً Tenant-scoped باشد و **تمام شناسه‌های ارسالی فرزند** قبل از write اعتبارسنجی شوند. اتکا به relation scalar ID یا nested connect بدون اثبات تعلق فرزند به همان Shop کافی نیست.

#### 11.52.5 — Orders، Reservations و Worker

- `OrderService.finalizeOrder` و `applyDiscount`، Order را با `id + shopId` می‌خوانند و update را نیز با همان scope انجام می‌دهند؛ این الگوی مثبت T0 است. با این حال، nested item updates در تخفیف باید تضمین کند OrderItemها دقیقاً متعلق به همان Order هستند؛ بهتر است composite unique `(orderId,id)` و nested relation semantics در schema/test اثبات شود.
- `OrderRepository.updateOrder(id)` یک مسیر عمومی ID-only است و نباید برای writeهای tenant-facing استفاده شود.
- `ReservationService.createReservation` overlap را با `shopId + tableId` بررسی می‌کند، اما تعلق Table و Customer به همان Shop قبل از create اثبات نشده است؛ مدل/رابطهٔ فعلی نیز composite tenant FK کافی را نشان نمی‌دهد.
- `ReservationService.processNoShowJobs` تمام رزروهای منطبق با status/time را می‌خواند و هرکدام را با `where: { id }` update می‌کند؛ این یک job cross-tenant و race-prone است. باید status شرطی و lineage/Shop مشخص داشته باشد و transition فقط یک‌بار موفق شود.
- `modules/inventory/worker.ts` سفارش را با `id + shopId + PENDING` می‌خواند، خطوط DB را مرجع می‌گیرد و update نهایی را با Shop و status شرطی می‌کند؛ این بخش T0 و idempotency مناسبی دارد. Worker هنوز actor/membership یا system identity با capability محدود را در قرارداد job حمل نمی‌کند (11.51).
- در worker failure handler نیز update با `id + shopId + PENDING` محدود شده است؛ این یک الگوی صحیح conditional write است.

#### 11.52.6 — Purchasing و موجودی

- `PurchasingService.createPurchaseInvoice` Supplier را با ID تنها می‌خواند؛ در schema/قرارداد فعلی Supplier فاقد shopId است. این موضوع باید به تصمیم روشن Global Supplier یا Tenant Supplier تبدیل شود؛ اگر Tenant Supplier انتخاب شود، supplierId باید همان Shop را اثبات کند.
- Warehouse با ID تنها خوانده و سپس `warehouse.shopId === shopId` بررسی می‌شود (T1)؛ بهتر است query از ابتدا `id + shopId` داشته باشد.
- Ingredientها با `id in ids + shopId` resolve می‌شوند (T0)، و Stock lookup نیز `ingredientId + warehouseId + shopId` دارد.
- Stock update بعد از lookup با ID تنها انجام می‌شود؛ بهتر است update شرطی با `id + shopId + warehouseId + ingredientId` باشد. Transaction با Serializable یک حفاظت concurrency مفید است، ولی predicate write همچنان باید مالکیت را در همان statement حفظ کند.
- PurchaseInvoice در schema فعلی shopId مستقل ندارد و invoiceNumber یکتایی سراسری دارد؛ این موضوع در 11.45 ثبت شده و باید قبل از پذیرش چند Tenant اصلاح یا با policy global روشن توجیه شود.
- روابط Stock→Ingredient و Stock→Warehouse و برخی روابط مالی/کاتالوگ با شناسه‌های منفرد تعریف شده‌اند؛ ستون shopId در child به‌تنهایی جلوی اتصال child یک Shop به parent Shop دیگر را در سطح دیتابیس نمی‌گیرد. composite FKهای هم‌Tenant برای روابط حساس لازم‌اند.

#### 11.52.7 — Finance، Payments و Analytics

**Finance**
- در نمونه‌برداری `FinanceService`، lookupهای Voucher، FiscalYear، FiscalPeriod، ChartOfAccount و mapping عمدتاً shopId را در where دارند؛ این بخش‌ها T0 مثبت هستند.
- `setFiscalYearStatus` و برخی updateهای FiscalYear/FiscalPeriod پس از lookup scoped با ID تنها update می‌کنند؛ باید transaction + predicate tenant/status در write یا composite unique/compound relation برای جلوگیری از TOCTOU به‌کار رود.
- branch comparison، Branchها را با `shopId + id in branchIds` resolve می‌کند؛ تعلق Shop اثبات می‌شود، اما Branch grant کاربر هنوز وجود ندارد.
- ledger/report queryها باید branch filter و Shop filter را در تمام مسیرهای nested relation حفظ کنند؛ گزارش چندشعبه‌ای باید grant همه Branchهای درخواستی را بررسی کند، نه فقط Shop.
- در create Voucher، ChartOfAccountها با Shop filter خوانده می‌شوند؛ اما `branchId` ورودی باید همان Shop را validate کند و branch grant/capability قبل از ثبت سند اعمال شود.

**Payments و Financial Accounts**
- `PaymentsService.createIntent` برای idempotency، FinancialAccount، Order، PaymentAllocation aggregate و payment lookup از shopId استفاده می‌کند؛ create Payment/Allocation/Attempt نیز shopId را ثبت می‌کند. این الگوی مثبت T0 است.
- `captureManual`، refund و getById باید در بازبینی کامل method-by-method همین قرارداد را برای تمام Payment/Refund/Allocation/TreasuryMovement IDها حفظ کنند؛ صرف scoped بودن Payment اصلی برای هر child ID کافی نیست.
- `FinancialAccountsService.list/create/deactivate` عمدتاً shopId-scoped است؛ ChartOfAccount link نیز با `id + shopId` اعتبارسنجی می‌شود. update نهایی حساب در deactivate پس از lookup scoped با ID تنها است و بهتر است شرط `id + shopId + isActive` در همان write باشد.
- Transaction Serializable و idempotency keyهای tenant-scoped در این ماژول نقاط مثبت‌اند؛ تست race و nested-ID tampering همچنان لازم است.

**Analytics**
- Sales analytics و Shift performance در query اصلی `shopId` دارند.
- `getTopProducts` در service هنوز shopId اختیاری تعریف شده است؛ router فعلی shopId را می‌فرستد، اما service contract با حذف فیلتر در callsite جدید می‌تواند global شود. shopId باید اجباری شود.
- بعد از استخراج OrderItemهای Shop، Product name با IDهای استخراج‌شده خوانده می‌شود؛ Parent-derived scope (T2) است، ولی composite FK OrderItem→Product/Variant باید تضمین کند OrderItem یک Shop به Product متعلق به Shop دیگر اشاره نکند.
- aggregate/count/groupBy و relation filters نیز باید همان Shop predicate را در سطح query اعمال کنند؛ فیلترکردن خروجی در حافظه جایگزین فیلتر دیتابیس نیست.

#### 11.52.8 — Commission و CRM

- `CommissionService.processOrderPayment` سفارش را با ID تنها می‌خواند و بعد shopId را مقایسه می‌کند (T1)؛ query باید از ابتدا `id + shopId` باشد.
- duplicate JournalVoucher lookup با `reference + status` فاقد shopId است؛ امکان برخورد/اثر متقابل بین Tenantها دارد. lookup باید Shop-scoped و قید idempotency نیز compound و tenant-aware باشد.
- update کیف پول User با ID تنها انجام می‌شود؛ چون owner از Shop resolve شده، Parent-derived scope محسوب می‌شود، ولی باید invariant مالکیت Shop و atomic/idempotent بودن تسویه حفظ شود. Wallet یک User global است و مدل انتساب آن به Shop/Settlement باید روشن باشد.
- `CrmService.submitReview` Product را با ID تنها می‌خواند؛ shopId اختیاری و شرط post-fetch دارد و Customer ID ورودی را برای همان Shop resolve نمی‌کند. Review create نیز customerId/productId را در یک write می‌پذیرد؛ هر دو باید پیش از ثبت به همان Shop و Order/Customer معتبر متصل شوند.
- `CrmService.earnPoints` Customer را با ID تنها می‌خواند و orderId ورودی را از نظر مالکیت و تعلق به همان Customer/Shop بررسی نمی‌کند؛ LoyaltyTransaction و افزایش balance باید فقط پس از اعتبارسنجی رابطهٔ Customer↔Order در transaction مجاز باشد.
- در ARAM helperهای `awardPoints(phone,...,orderId)` و `clubStatus(phone)` نیز Customer با phone تنها resolve می‌شود؛ اگر شماره در سطح پلتفرم global است، Shop/customer identity باید روشن باشد؛ اگر چند Shop می‌توانند مشتری مشابه داشته باشند، query و unique key باید Tenant-aware شود.

#### 11.52.9 — طبقه‌بندی اصلاحات

**P0 — جلوگیری از نشت/تغییر بین Tenantها**
1. ARAM warehouse.overview، warehouse.ingredients و warehouse.move: الزام shopId، اعتبارسنجی هم‌زمان Ingredient/Warehouse/Stock، transaction واحد، conditional update و حذف fallback `aram-main`.
2. ARAM pulse: Shop-scoped counts و raw SQL؛ هیچ aggregate عملیاتی نباید همهٔ Shopها را در endpoint کارمند جمع کند.
3. ARAM receipt.byOrder: افزودن مجوز امن دسترسی مشتری/کاربر یا receipt token امن؛ ID سفارش به‌تنهایی کافی نیست.
4. Context: حذف first-Shop fallback و الزام exact ACTIVE ShopMembership قبل از ساخت ctx.user.shopId.
5. Reservation no-show job: scope و status conditional و idempotency.
6. بررسی تمام endpointهای public برای الزام Shop resolution و جلوگیری از cross-Shop IDs.

**P1 — حذف الگوهای شکننده و یکپارچه‌سازی روابط**
1. حذف یا محدودسازی repository methodهای ID-only مانند `OrderRepository.updateOrder`.
2. اجباری کردن shopId در CatalogService و AnalyticsService؛ nullable Shop نباید فیلتر را حذف کند.
3. تبدیل post-fetch ownership checks در Recipe، Purchasing، Commission و FinancialAccounts به query/write predicate tenant-scoped.
4. اعتبارسنجی same-Shop تمام Customer/Product/Order/Reservation/Supplier/Branch/Warehouse/ChartOfAccount IDهای nested قبل از write.
5. افزودن composite unique/FKهای `(shopId,id)` و FKهای هم‌Tenant برای روابط حساس؛ ابتدا dependency graph و migration compatibility بررسی شود.
6. تعیین policy Global vs Tenant برای Supplier، Category، UnitOfMeasure، Product catalog، SiteSetting، CourtyardSpace، LoginAudit و User wallet.
7. الزام Shop filter در تمام aggregate/count/groupBy و relation queries؛ هیچ optional tenant predicate در service حساس باقی نماند.
8. بازبینی Prisma query logging و حذف داده حساس از logهای production.

**P2 — Defense in depth و کیفیت عملیاتی**
1. بررسی RLS یا Prisma query extensions فقط پس از تثبیت tenant context و transaction contract.
2. ثبت actorId، tenantId، resourceId و authorization decision در audit برای writes حساس و worker jobs.
3. استانداردکردن helperهای transaction، conditional update و retry برای P2034/P2002؛ از retry کور روی عملیات غیر idempotent اجتناب شود.
4. اضافه‌کردن static scan/CI rule برای queryهای بدون shopId، raw SQL و writeهای ID-only؛ allow-list برای global/platform operations مستند باشد.
5. تست migration و composite FK روی PostgreSQL واقعی؛ تست mock-only برای اثبات constraint کافی نیست.

#### 11.52.10 — Acceptance tests الزامی

- ساخت دو Shop با داده‌های مشابه و اثبات اینکه read، update، delete، aggregate، count و groupBy هیچ‌کدام داده Shop دیگر را شامل نمی‌شوند.
- ID متعلق به Shop B در endpoint کاربر Shop A برای هر مدل حساس: 404/deny بدون side effect.
- nested connect/create/update با Customer/Product/Ingredient/Warehouse/ChartOfAccount متعلق به Shop دیگر باید rollback شود.
- تلاش برای اتصال Stock از Shop A به Ingredient یا Warehouse از Shop B باید توسط composite FK رد شود.
- update/delete شرطی باید Shop ID و وضعیت مورد انتظار را در همان write predicate داشته باشد؛ race بین lookup و write نباید cross-tenant effect ایجاد کند.
- endpointهای public menu/receipt باید Shop را از context معتبر تعیین کنند و ID سفارش/منو متعلق به Shop دیگر را افشا نکنند.
- raw SQL و aggregateها باید با دادهٔ دو Shop تست شوند؛ پارامترها bind شده باشند و tenant predicate حذف‌پذیر نباشد.
- worker payload با shopId یا resource ID دستکاری‌شده باید بدون تغییر موجودی/وضعیت رد شود؛ system job نیز identity/capability محدود داشته باشد.
- revoke membership/grant در درخواست بعدی مؤثر باشد؛ cache یا JWT قدیمی نباید دسترسی را زنده نگه دارد.
- برای عملیات مالی و انبار concurrent، آزمون idempotency، Serializable retry، conditional update و عدم ثبت دوبارهٔ سند/Movement اجرا شود.
- تست‌های واقعی PostgreSQL برای FK، uniqueness، isolation و rollback؛ تست Redis برای worker queue؛ mock صرفاً مکمل باشد.

#### 11.52.11 — محدودیت پوشش و وضعیت

**موارد تأییدشده در snapshot:** Prisma client مرکزی فاقد tenant extension/RLS است؛ context هنوز membership-safe نیست؛ در ARAM warehouse و pulse مسیرهای بدون Tenant filter و در receipt مسیر public با ID تنها مشاهده شد؛ Catalog/Recipe/Commission/CRM چند الگوی ID-only یا optional tenant دارند؛ Finance و Payments در بسیاری از مسیرهای اصلی Shop filter صریح دارند؛ Analytics.getTopProducts هنوز Shop ID اختیاری دارد؛ repository عمومی Order update ID-only است.

**مواردی که هنوز ممیزی کامل نشده‌اند:** تمام callsiteهای Prisma در تمام 447 مسیر tracked، تمام nested writes در هر ماژول، تمام raw SQL در کل مخزن، بدنهٔ همه تست‌ها، routeهای public در تمام ماژول‌ها، seed/scripts/ops، و آزمون زندهٔ PostgreSQL/Redis. این بخش inventory مبتنی بر فایل‌های اصلی و مسیرهای پرریسک است، نه گواهی امنیت کامل.

**محدودهٔ commit:** فقط `docs/PRODUCT-ROADMAP.md` به‌روزرسانی می‌شود. هیچ Prisma schema، migration، router، service، worker، test، seed یا UI تغییر نمی‌کند. هیچ دادهٔ production بررسی یا دست‌کاری نشده است. Phase 00 باز می‌ماند؛ PR همچنان Draft است و بدون اجازهٔ صریح کاربر merge نمی‌شود.


### 11.53 — Repository-wide database callsite inventory

**هدف:** تبدیل ممیزی موردی 11.52 به inventory مبتنی بر فایل‌های واقعی شاخه و تفکیک callsiteهای production از تست، migration، seed و client transport. این مرحله فقط مستندات را تغییر می‌دهد.

#### 11.53.1 — دامنه و روش اسکن

- Git tree دقیق commit `b3fdfd061563b9c58547c863be633ec48b8315c9` بازخوانی شد؛ tree کامل و `truncated=false` بود.
- Snapshot شامل **447 فایل tracked** و **336 فایل با پسوندهای کدنویسی/SQL/Prisma** است.
- از این مجموعه، **163 مسیر backend/database** در محدوده `modules/`, `packages/`, `server/`, `scripts/`, seedها و `constraint.sql` استخراج و محتوای فایل‌ها خوانده شد؛ شامل Service، Router، worker، infrastructure، test، schema و migration.
- جست‌وجوی pattern-based برای Prisma CRUD، aggregate/count/groupBy، transaction و raw SQL انجام شد؛ الگوهای مستقیم و رایج استخراج شدند. این اسکن AST نیست و متدهای غیرمستقیم، aliasهای دلخواه، فراخوانی‌های چندخطی غیرمعمول یا dynamic delegate ممکن است از الگو عبور کنند.
- علاوه بر محدودهٔ backend، مسیرهای API transport، health، receipt و چند client data adapter در UI به‌صورت انتخابی بازبینی شدند؛ تمام 173 فایل باقی‌ماندهٔ UI هنوز خط‌به‌خط اسکن نشده‌اند.
- بنابراین این inventory **پوشش کامل مسیرهای اصلی backend/database در snapshot** است، اما گواهی exhaustive تمام کد یا تضمین امنیتی نیست.

#### 11.53.2 — نقشهٔ فایل‌های دارای الگوی دسترسی دیتابیس

| حوزه | فایل‌های تأییدشده با callsite یا adapter دیتابیس | جمع‌بندی |
|---|---|---|
| Core / Database | `packages/core/src/context.ts`, `packages/database/src/client.ts`, `packages/database/src/index.ts`, `packages/core/src/rbac.ts`, `packages/core/src/trpc.ts` | Prisma client مشترک بدون tenant extension؛ Context و RBAC همچنان مرزهای اصلی authorization هستند |
| Auth | `modules/auth/src/routers/authRouter.ts`, `modules/auth/src/services/AuthService.ts` | User/Session/Audit عملیات هویت‌محور و عمدتاً global هستند؛ عملیات target-user و session باید به permission مدیریتی و session ownership محدود بمانند |
| Catalog | `modules/catalog/src/services/CatalogService.ts`, `modules/catalog/src/services/RecipeService.ts`, `modules/catalog/src/routers/catalogRouter.ts` | Category/ProductVariant/Recipe و Ingredient IDها؛ optional Shop و ID-only lookup در 11.52 ثبت شد |
| Inventory | `modules/inventory/router.ts`, `modules/inventory/services/StockDeductionService.ts`, `modules/inventory/worker.ts`, `modules/inventory/queue.ts`, `modules/inventory/worker-entry.ts` | worker و stock deduction دارای transaction/conditional writeهای مفیدند؛ Recipe و Branch/warehouse grant و actor identity هنوز gap دارند |
| Orders | `modules/orders/src/infrastructure/prisma.ts`, `modules/orders/src/routers/ordersRouter.ts`, `modules/orders/src/services/OrderService.ts`, `ReservationService.ts`, `ShiftService.ts`, `FraudAuditService.ts` | repository عمومی ID-only؛ سفارش‌های اصلی scoped؛ رزرو no-show و تعلق Table/Customer نیازمند اصلاح |
| Finance | `modules/core-finance/services/finance.service.ts`, `financial-accounts.service.ts`, `order-sale-accounting.service.ts`, `payment-settlement-accounting.service.ts`, `refund-settlement-accounting.service.ts`, `sales-return-request.service.ts`, `shop-accounting-account-mapping.service.ts`, `shop-accounting-settings.service.ts` | اکثر مسیرهای مالی shop-scoped و transaction-based هستند؛ بعضی event/child lookups و writeهای پس از fetch باید method-by-method بررسی شوند |
| Payments | `modules/payments/services/payments.service.ts`, `modules/payments/routers/payments.router.ts` | سرویس‌های اصلی ورودی shopId اجباری می‌گیرند و transaction/idempotency دارند؛ تمام child allocation/refund/movement IDها باید same-Shop validate شوند |
| Purchasing | `modules/purchasing/services/purchasing.service.ts`, `modules/purchasing/routers/purchasing.router.ts` | Supplier global/بدون shopId؛ Warehouse post-fetch check؛ Stock update ID-only؛ PurchaseInvoice tenant key ندارد |
| CRM / Commission | `modules/crm/services/crm.service.ts`, `modules/commission/services/commission.service.ts` | Review/Loyalty/Wallet و JournalVoucher idempotency نیازمند ownership scoping و قرارداد مشتری/کیف پول چندفروشگاهی |
| Analytics | `modules/analytics/services/analytics.service.ts`, `modules/analytics/routers/analytics.router.ts` | گزارش‌های اصلی Shop-scoped؛ shopId در service مربوط به Top Products اختیاری است و باید اجباری شود |
| Delivery | `modules/delivery/src/services/DeliveryZoneService.ts`, `DeliveryService.ts` | DeliveryConfig بر اساس Shop resolve می‌شود؛ Branch dimension در تنظیمات هنوز موجود نیست |
| ARAM / API | `server/aram/aramRouter.ts`, `server/router.ts`, `app/api/trpc/[trpc]/route.ts`, `app/api/health/route.ts` | ARAM بزرگ‌ترین سطح تماس مستقیم با Prisma و endpointهای public/legacy را دارد؛ root router همهٔ ماژول‌ها را به یک API متصل می‌کند؛ health فقط probe بدون دادهٔ tenant است |
| UI transport | `app/_modules/receipt/data/receiptApi.ts`, `warehouseApi.ts`, `posApi.ts`, `authApi.ts` | UI مستقیماً Prisma اجرا نمی‌کند؛ اما receipt و warehouse adapterها به endpointهای حساس ARAM متصل‌اند؛ UI authorization boundary نیست |
| Operations / seed | `scripts/mobile/aram-migrate-mobile.mjs`, `seed-admin.ts`, `seed.ts`, `constraint.sql` | عملیات maintenance و seed خارج از request context هستند؛ باید platform/bootstrap identity، dry-run، backup و محدودیت محیط اجرا داشته باشند |

#### 11.53.3 — یافته‌های افزوده از inventory سراسری

**P0 — سطح حملهٔ tenant/public**
1. `server/aram/aramRouter.ts` بزرگ‌ترین تجمع callsiteهای مستقیم Prisma را دارد. تمام مسیرهای بدون shopId، به‌ویژه `warehouse.overview`, `warehouse.ingredients`, `warehouse.move`, `pulse` و `receipt.byOrder`، در یک epic اصلاحی مشترک با 11.52 ثبت شوند؛ این‌ها نباید به‌صورت patchهای جدا و ناسازگار اصلاح شوند.
2. `app/_modules/receipt/data/receiptApi.ts` مستقیماً `aram.receipt.byOrder` را صدا می‌زند و fallback محلی guest دارد. صفحهٔ `app/receipt/[orderId]/page.tsx` فقط orderId را از URL می‌گیرد؛ هیچ token اضافی در transport دیده نشد. بنابراین مجوز endpoint سرور باید مستقل از مخفی‌بودن لینک و UI enforce شود.
3. `app/_modules/warehouse/data/warehouseApi.ts` دو endpoint ARAM بدون ورودی Tenant را فراخوانی می‌کند؛ اصلاح UI به‌تنهایی کافی نیست و scope باید در Context/Router/Service سرور اعمال شود.

**P1 — مرزهای Router و Service**
1. `server/router.ts` ماژول‌ها را در یک root router جمع می‌کند؛ نام‌گذاری `protectedProcedure` و `scopedProcedure` در ماژول‌ها یکنواخت نیست. Purchasing از `protectedProcedure` صرفاً auth استفاده می‌کند و `createSupplier` را بدون tenant key در مدل Supplier می‌سازد. تا زمانی که Supplier global بودنش به‌عنوان تصمیم محصول/داده تصویب نشده، این مسیر نباید به‌عنوان tenant-safe تلقی شود.
2. `modules/orders/src/infrastructure/prisma.ts`، متد `updateOrder(id,data)` را با `where: { id }` اجرا می‌کند. قرارداد repository باید یا به `shopId` اجباری و write predicate tenant-scoped تغییر کند یا فقط در مسیرهای system-trusted قابل دسترسی باشد.
3. `modules/catalog/src/routers/catalogRouter.ts` `ctx.user.shopId` را به Service می‌فرستد؛ اما service nullable بودن آن را می‌پذیرد. مرز Router خوب است ولی contract داخلی همچنان fail-open بالقوه دارد.
4. `modules/analytics/routers/analytics.router.ts` در هر سه endpoint وجود shopId را assert و به Service ارسال می‌کند؛ این یک guard مثبت است، ولی optional بودن ورودی Service امکان regression در callsiteهای بعدی را ایجاد می‌کند.
5. `modules/purchasing/routers/purchasing.router.ts` برای ایجاد Supplier از `protectedProcedure` و `prisma.supplier.create` استفاده می‌کند؛ مدل فعلی Supplier فاقد shopId است. مسیر خرید نیز supplierId را در Service با ID تنها resolve می‌کند. تصمیم Global Supplier یا Tenant Supplier باید قبل از گسترش خرید قطعی شود.

**P1 — Auth و maintenance**
1. `modules/auth/src/routers/authRouter.ts` عملیات User/Session را با شناسه‌های هویتی انجام می‌دهد؛ عملیات مدیرمحور مانند target user lookup و ایجاد session برای کاربر دیگر باید با capability پلتفرمی/مدیریتی محدود و audit شوند، نه صرفاً protected بودن endpoint.
2. `scripts/mobile/aram-migrate-mobile.mjs` چند User را می‌خواند و mobile را به‌روزرسانی می‌کند؛ این اسکریپت tenant-facing نیست اما عملیات bulk روی identity است. پیش از اجرا باید backup، dry-run، گزارش تغییرات و قابلیت rollback داشته باشد.
3. `seed-admin.ts` و `seed.ts` عملیات bootstrap با upsert انجام می‌دهند؛ اجرای آن‌ها باید به محیط و Shop seed موردنظر محدود و از production ناخواسته محافظت شود.
4. `app/api/health/route.ts` از `$queryRaw` ثابت `SELECT 1` برای health probe استفاده می‌کند؛ این Query tenant data نمی‌خواند و پارامتر ورودی ندارد، بنابراین exception مستند از الزام shopId است.

#### 11.53.4 — موارد مثبت و الگوهای قابل حفظ

- `modules/inventory/worker.ts`: Order با `id + shopId + PENDING` خوانده و update نهایی با `updateMany` و شرط Shop/status انجام می‌شود.
- `modules/inventory/services/StockDeductionService.ts`: OrderItem، MenuItem، Warehouse، Stock و Movement در چندین query با shopId محدود شده‌اند؛ recipe lookup و grantها باید تکمیل شوند.
- `modules/payments/services/payments.service.ts`: create intent، capture، refund و allocationها در transaction اجرا می‌شوند؛ idempotency و Shop filter در مسیرهای اصلی وجود دارد.
- `modules/core-finance/services/sales-return-request.service.ts`: request/approve/receive از transaction، Shop-scoped lookups، conditional updateMany و idempotency استفاده می‌کند؛ باید nested OrderItem ownership و روابط composite نیز تست شود.
- `modules/core-finance/services/shop-accounting-account-mapping.service.ts`: mappingها با shopId خوانده/ساخته/حذف می‌شوند.
- `modules/delivery/src/services/DeliveryZoneService.ts`: config با shopId resolve می‌شود.
- `modules/analytics/routers/analytics.router.ts`: Shop context پیش از ورود به service اجباری است.
- `app/api/health/route.ts`: raw SQL ثابت و صرفاً health probe است؛ در allow-list raw SQL قرار می‌گیرد، نه یک استثنای مبهم.

#### 11.53.5 — تست‌ها و Migrationها

- در inventory فایل‌ها، تست‌های اختصاصی Finance، Payments، Orders و Inventory وجود دارند؛ چند تست Inventory به PostgreSQL واقعی و raw SQL متکی‌اند و تست‌های concurrency/branch assignment نقاط شروع مناسبی‌اند.
- تست‌های Finance/Payments زیادی transaction را با mock callback شبیه‌سازی می‌کنند؛ این‌ها رفتار service را می‌سنجند اما جایگزین آزمون واقعی PostgreSQL برای FK، uniqueness، isolation، nested relation و race نیستند.
- Migrationهای جدید accounting، payments، amount unit، sales return، recipe revision، inventory deduction و Branch assignment در tree موجودند. اسکن نام/متن migrationها به‌تنهایی اثبات نمی‌کند تمام رابطه‌ها composite same-Shop FK دارند؛ schema و SQL هر constraint باید جداگانه reconcile شود.
- `constraint.sql` نیز باید با Prisma schema و migration history تطبیق داده شود تا constraint دستیِ خارج از migration drift ایجاد نکند.
- تعداد فایل‌های تست و migration، دلیل بر پوشش tenant isolation نیست؛ باید هر test case به یک invariant مشخص و دو-Shop fixture متصل شود.

#### 11.53.6 — چک‌لیست تکمیل ممیزی

- [x] Snapshot tree کامل و 447 tracked blob تأیید شد.
- [x] 163 مسیر backend/database استخراج و خوانده شد؛ شامل source، tests، scripts، seeds، schema و migrations.
- [x] CRUD/transaction/raw SQL patterns رایج در محدودهٔ بالا جست‌وجو شدند.
- [x] Root router، API transport، health endpoint و client adapterهای حساس نمونه‌برداری شدند.
- [ ] تمام 173 فایل app/UI به‌صورت کامل scan شوند تا هیچ server-side DB import یا hidden endpoint مصرف‌کننده از قلم نیفتد.
- [ ] AST-based scan با TypeScript compiler/ts-morph یا ابزار هم‌ارز برای تمام callsiteهای Prisma اجرا شود؛ نتیجهٔ regex فعلی فقط inventory اولیه است.
- [ ] هر Prisma callsite با مدل، عملیات، فایل/خط، ورودی tenant، predicate، authorization layer، transaction و classification در جدول machine-readable ثبت شود.
- [ ] تمام relation scalarها و composite FKها بین مدل‌های Tenant-owned با Prisma schema و SQL migration تطبیق داده شوند.
- [ ] تمام raw SQL، dynamic SQL، scripts و seedها با allow-list مستند شوند.
- [ ] تست واقعی PostgreSQL دو-Shop و حمله با شناسه‌های cross-tenant برای هر مدل حساس اجرا شود.
- [ ] نتیجهٔ نهایی با 11.49 (RBAC)، 11.50 (Branch/Warehouse)، 11.51 (cross-module) و 11.52 (query audit) reconcile شود.

#### 11.53.7 — تصمیم‌ها و گام بعدی

- تصمیم Global vs Tenant برای Supplier، Customer identity، SiteSetting، Category، shared catalog، User wallet و audit records باید به‌صورت صریح ثبت شود.
- هیچ service حساس نباید با `shopId: string | null` به حالتی برسد که null شرط tenant را حذف کند؛ ورودی Tenant برای serviceهای tenant-facing باید non-null و اجباری باشد.
- تمام update/deleteهای tenant-facing باید همان Shop predicate را در write statement داشته باشند یا از compound unique تضمین‌شده استفاده کنند.
- تمام public endpointها باید Shop را از host/route context معتبر resolve کنند؛ شناسهٔ resource به‌تنهایی مجوز نیست.
- گام بعدی پیشنهادی **11.54 — Prisma schema relational integrity & same-tenant foreign-key audit** است: تطبیق تمام relationهای Tenant-owned، composite unique/FK، nullable tenant keys و migration drift. پیش از هر اصلاح اجرایی، inventory و تصمیم‌های مالک محصول باید تأیید شوند.

**محدودهٔ commit:** فقط `docs/PRODUCT-ROADMAP.md` تغییر می‌کند. هیچ schema، migration، router، service، worker، test، seed یا UI تغییر نکرده است. Phase 00 باز می‌ماند و PR بدون اجازهٔ صریح کاربر merge نمی‌شود.


### 11.54 — Prisma schema relational integrity & same-tenant foreign-key audit

**هدف:** ممیزی رابطه‌های واقعی Prisma و قیود SQL برای تعیین اینکه کدام اتصال‌های بین رکوردها در سطح PostgreSQL مانع ارجاع یک Shop به دادهٔ Shop دیگر می‌شوند. این مرحله فقط roadmap را تغییر می‌دهد؛ هیچ schema، migration یا کد اجرایی اصلاح نمی‌شود.

#### 11.54.1 — دامنه، snapshot و محدودیت شواهد

- شاخهٔ بررسی‌شده: `docs/accounting-phase-1-audit`، commit مبنا: `6ef8474310a77deedb2e58a7c8da3db11e320c61`.
- Git tree کامل و `truncated=false`؛ 447 فایل tracked.
- Schema اصلی: `packages/database/prisma/schema.prisma`؛ فایل در snapshot دارای 61 مدل و 26 enum است.
- تاریخچهٔ migration شامل 24 پوشهٔ migration است: migration اولیه، قید هم‌پوشانی رزرو، و migrationهای افزایشی حسابداری، پرداخت، واحد مبلغ، مرجوعی، recipe revision، inventory deduction و Branch assignment.
- فایل ریشهٔ `constraint.sql` نیز بررسی شد. محتوای آن در snapshot، قید exclusion رزرو را با همان نام و منطق migration مربوط به reservation overlap تکرار می‌کند؛ منبع مستقل و قابل اتکایی برای سایر FKها نیست.
- بررسی از روی فایل‌های version-controlled انجام شد؛ اتصال به دیتابیس زنده یا introspection از PostgreSQL در این مرحله وجود نداشت. بنابراین دربارهٔ اینکه production یا هر محیط اجرا دقیقاً کدام migrationها را اعمال کرده، ادعایی نمی‌شود.
- «FK موجود در Prisma» از «FK افزوده‌شده فقط در SQL migration» تفکیک شده است. قیود دستی SQL ممکن است در دیتابیس اعمال شوند، اما چون در مدل Prisma منعکس نشده‌اند، قرارداد schema/client و migration drift را ایجاد می‌کنند.
- هیچ‌یک از پیشنهادهای این بخش به‌معنای مجوز اجرای migration نیست؛ قبل از تغییر باید داده‌های legacy، orphanها، nullable semantics و تصمیم‌های مالک محصول بررسی شوند.

#### 11.54.2 — قاعدهٔ ارزیابی

برای هر رابطه این موارد بررسی شدند:
1. scalar field یا tuple استفاده‌شده در relation؛
2. target unique key لازم برای ارجاع؛
3. وجود یا نبود `shopId` در FK مرکب؛
4. nullable بودن یکی از اجزای FK و امکان bypass شدن تطبیق در PostgreSQL با رفتار پیش‌فرض MATCH SIMPLE؛
5. FKهای اضافه‌شده فقط در migration؛
6. onDelete/onUpdate و اثر آن بر اسناد مالی، سوابق و lifecycle؛
7. خطر ارجاع به رکورد Shop دیگر، رکورد بدون tenant یا دادهٔ orphan.

**معیار مهم:** وجود `shopId` روی هر دو مدل یا مقایسهٔ آن در Service، به‌تنهایی same-Shop relation را در دیتابیس تضمین نمی‌کند. برای رابطهٔ tenant-owned معمولاً target باید `@@unique([shopId, id])` داشته باشد و child با `fields: [shopId, parentId], references: [shopId, id]` به آن متصل شود. استثناها باید صریحاً Global/Shared یا transitional تعریف شوند.

#### 11.54.3 — ماتریس روابط و ریسک‌های تأییدشده

| حوزه / Parent → Child | FK یا scalar فعلی | تضمین same-Shop در Prisma | وضعیت SQL migration | ریسک / اولویت |
|---|---|---|---|---|
| Shop → Order | `Order.shopId`؛ Branch relation مرکب با `(shopId, branchId)` | رابطهٔ مستقیم Order→Shop وجود ندارد؛ branch فقط وقتی هر دو مقدار non-null باشند تطبیق می‌شود | migration شعبه FK مرکب Branch را افزوده است | **P0**؛ Order بدون branch یا با branchId=null، FK مستقیم Shop ندارد؛ shopId نیز nullable است |
| Customer → Order | `Order.customerId → Customer.id` | خیر؛ Customer و Order می‌توانند Shop متفاوت داشته باشند | FK سادهٔ اولیه | **P0**؛ customer ownership و wallet/loyalty باید مشخص شود |
| Shift → Order | `Order.shiftId → Shift.id` | خیر؛ `shopId` در tuple نیست | FK سادهٔ اولیه، SET NULL | **P0**؛ اتصال سفارش به شیفت Shop دیگر در سطح FK رد نمی‌شود |
| Order → OrderItem | `orderId → Order.id` | خیر؛ فقط parent ID | FK ساده با ON DELETE CASCADE؛ unique `(orderId,id)` برای رابطهٔ بعدی افزوده شده | **P1**؛ cascade حذف اقلام سفارش و روابط فرزند را تحت تأثیر قرار می‌دهد |
| MenuItem/ProductVariant → OrderItem | `menuItemId` و `productVariantId` به id تنها | خیر؛ OrderItem فاقد shopId و FKها simple هستند | migration هویت کاتالوگ FK ساده افزوده است | **P0**؛ امکان اتصال line سفارش به کاتالوگ Shop دیگر یا global/tenant نامشخص |
| Shop → Reservation | `Reservation.shopId` nullable | فقط Shop FK ساده؛ مالکیت Table/Customer اثبات نمی‌شود | FK ساده با ON DELETE SET NULL | **P0**؛ tableId و customerId scalar بدون relation/FK هستند؛ مدل Table/Area وجود ندارد |
| Shop → Shift | `Shift.shopId` nullable | Shop FK ساده؛ cashierId بدون FK و branch/register وجود ندارد | FK ساده با ON DELETE SET NULL | **P1**؛ مالکیت cashier و شعبه/صندوق enforce نمی‌شود |
| Shop → Warehouse | `Warehouse.shopId` required، Branch composite اختیاری | relation مستقیم Shop ندارد؛ branch composite فقط در صورت branchId غیرnull | migration فقط FK `(shopId,branchId) → Branch(shopId,id)` می‌سازد | **P0**؛ Warehouse بدون Branch می‌تواند shopId فاقد Shop معتبر داشته باشد |
| Ingredient → Stock / StockMovementLog | `ingredientId → Ingredient.id`؛ childها shopId دارند | خیر؛ هیچ composite same-Shop relation | FK سادهٔ اولیه برای Ingredient؛ StockMovementLog فاقد warehouse FK | **P0**؛ Stock می‌تواند Ingredient و Warehouse متعلق به Shopهای متفاوت را به هم وصل کند |
| Warehouse → Stock | `warehouseId → Warehouse.id` | خیر؛ فقط id | FK سادهٔ اولیه | **P0**؛ shopId روی Stock به دو parent bind نشده است |
| Ingredient → RecipeIngredient / RecipeRevisionIngredient | `ingredientId → Ingredient.id` | خیر؛ Recipe نیز tenant key ندارد | FK ساده | **P1**؛ recipe می‌تواند ingredient خارج از Shop یا revision نامرتبط بگیرد |
| Recipe/MenuItem → Recipe | `menuItemId → MenuItem.id` | خیر؛ MenuItem.shopId nullable و FK id-only | FK ساده و unique menuItemId | **P1**؛ یکپارچگی tenant recipe وابسته به Service است |
| Product → ProductVariant | `productId → Product.id` | خیر؛ Product و Variant دارای shopId nullable هستند | FK ساده با CASCADE | **P1**؛ اختلاف Shop بین Product و Variant قابل رد نیست |
| Shop → Product / Category | Product.shopId بدون Shop relation؛ Category فاقد tenant key | سیاست global/tenant روشن نیست | FK مستقیم برای Product.shopId وجود ندارد؛ Product.categoryId به Category id وصل است | **P1**؛ hybrid catalog و shared-category policy باید تعیین شود |
| Branch → Warehouse / Order / JournalVoucher | tuple `(shopId,branchId)` | بله، relation مرکب در Prisma برای هر سه تعریف شده؛ Branch دارای `@@unique([shopId,id])` است | سه migration مربوطه FK مرکب ایجاد می‌کنند | <badge color="success">تأیید شد</badge> الگوی مثبت؛ nullable بودن branchId عمدی/legacy است و باید policy داشته باشد |
| Shop → ChartOfAccount | `ChartOfAccount.shopId` nullable | Shop FK ساده؛ parent self relation با `parentId → id` ساده است | FK Shop و parent در init | **P1**؛ hierarchy می‌تواند بین حساب global و tenant یا دو Shop عبور کند؛ global template policy لازم |
| ChartOfAccount → LedgerEntry | `accountId → ChartOfAccount.id` | خیر؛ LedgerEntry فاقد shopId | FK ساده RESTRICT | **P0**؛ حساب دفترکل Voucher یک Shop می‌تواند از ChartOfAccount Shop دیگر انتخاب شود |
| JournalVoucher → LedgerEntry | `voucherId → JournalVoucher.id` | خیر؛ فقط id | FK ساده CASCADE | **P0**؛ child entry tenant را از voucher به‌صورت DB-level تثبیت نمی‌کند؛ cascade حذف سند posted باید بازبینی شود |
| FiscalYear → FiscalPeriod | `(shopId,fiscalYearId)` | بله، composite relation؛ FiscalYear دارای unique `(shopId,id)` | composite FK در accounting foundation | <badge color="success">تأیید شد</badge> |
| FiscalPeriod → VoucherSequence | `(shopId,fiscalPeriodId)` | بله، composite relation | composite FK در accounting foundation | <badge color="success">تأیید شد</badge> |
| FiscalPeriod → JournalVoucher | `fiscalPeriodId → FiscalPeriod.id` | خیر؛ JournalVoucher.shopId در FK نیست | migration اولیه FK ساده ایجاد کرده است | **P0**؛ Voucher می‌تواند به Period Shop دیگر اشاره کند |
| Branch → JournalVoucher | `(shopId,branchId)` | بله، composite relation | migration branch assignment | مثبت؛ ولی shopId خود JournalVoucher nullable است و branchless policy نیازمند تصمیم است |
| ChartOfAccount → ShopAccountingAccountMapping | `(shopId,chartOfAccountId)` | بله، composite relation | migration mapping نیز composite FK دارد | <badge color="success">تأیید شد</badge> |
| FinancialAccount → Payment / Settlement / TreasuryMovement | Prisma در برخی relationها فقط accountId را مدل می‌کند | در schema خیر | migration payments علاوه بر FK ساده، composite same-Shop FKهای دستی افزوده است | **P0 drift**؛ SQL قوی‌تر از Prisma است؛ باید relationهای مرکب در schema و client contract هم‌راستا شوند |
| Payment → PaymentAttempt / PaymentAllocation / Refund | `(shopId,paymentId)` | بله برای Attempt، Allocation و Refund | composite FK در migration payments | <badge color="success">تأیید شد</badge>؛ از الگوهای قابل تعمیم |
| Order → PaymentAllocation | Prisma فقط `orderId → Order.id` | خیر در schema | migration payments یک FK مرکب دستی `(shopId,orderId) → Order(shopId,id)` نیز می‌سازد | **P0 drift**؛ قید DB از مدل Prisma قوی‌تر است |
| Settlement / Payment / Refund → SettlementLine | در Prisma هر سه relation با id ساده‌اند | خیر | migration payments برای هر سه composite same-Shop FK دستی دارد | **P0 drift**؛ schema باید با SQL هماهنگ شود |
| Refund / PaymentAllocation → RefundAllocation | `(shopId,refundId)` و `(shopId,paymentAllocationId)` | بله، composite | migration refund allocation composite FK دارد | <badge color="success">تأیید شد</badge> |
| Order → SalesReturn → SalesReturnLine | SalesReturn به Order با `(shopId,orderId)`؛ line به return با `(shopId,salesReturnId,orderId)` | بله؛ line به OrderItem با `(orderId,orderItemId)` | migration sales return همین composite FKها را ایجاد می‌کند | مثبت؛ OrderItem tuple تضمین می‌کند line متعلق به همان order باشد؛ Shop از مسیر SalesReturn→Order به آن متصل می‌شود |
| Supplier → PurchaseInvoice | `supplierId → Supplier.id`؛ Supplier.shopId nullable | خیر | FK ساده؛ PurchaseInvoice فاقد shopId است | **P0**؛ invoice و supplier/warehouse ممکن است متعلق به Shopهای متفاوت باشند؛ Global/Tenant supplier حل نشده |
| Warehouse → PurchaseInvoice / PurchaseInvoiceItem | `warehouseId → Warehouse.id` | خیر؛ PurchaseInvoice shopId ندارد و item نیز shopId ندارد | FKهای ساده | **P0**؛ فاکتور خرید tenant key ندارد و چند warehouse/ingredient می‌توانند ناسازگار باشند |
| Customer → LoyaltyTransaction / VipSubscription | customerId تنها؛ LoyaltyTransaction.orderId scalar بدون FK | خیر | FK ساده Customer با CASCADE؛ برای orderId FK دیده نشد | **P0**؛ امتیاز/اشتراک به Shop و سفارش متصل به همان مشتری enforce نمی‌شود |
| Customer/Product → Review | `customerId`, `productId` به id تنها؛ Review.shopId nullable | خیر | FKهای ساده با CASCADE | **P1**؛ review می‌تواند Shop/Customer/Product نامتجانس داشته باشد |
| User → Session | `userId → User.id` | رابطهٔ global identity است، نه tenant resource | FK ساده با CASCADE | قابل قبول به‌عنوان account-level session؛ actorId فاقد FK و Shop membership/session scope وجود ندارد |
| Shop → owner User | `Shop.ownerId → User.id` | فقط مالکیت مستقیم Shop | FK ساده RESTRICT | Owner FK موجود است؛ اما invariant عضویت ACTIVE/OWNER برای owner وجود ندارد |
| AuditLog / DomainEvent / Rating | entityId، targetId، orderId و userId عمدتاً scalar/polymorphic | FK و tenant tuple عمومی ندارند | در init برای AuditLog/DomainEvent/Ratings FK مربوطه دیده نشد | **P1**؛ باید retention، tenant attribution و polymorphic target allow-list تعریف شود |

#### 11.54.4 — یافته‌های P0 و P1

**P0 — جلوگیری از پیوند cross-Shop در داده‌های عملیاتی و مالی**
1. **Order core:** `Order.shopId` nullable و بدون FK مستقیم Shop است؛ `customerId` و `shiftId` به id تنها متصل‌اند. FK مرکب branch فقط برای Orderهای دارای هر دو مقدار Shop و Branch عمل می‌کند. باید Shop FK و composite same-Shop relation برای Customer/Shift طراحی شود؛ legacy unassigned جداگانه مدیریت شود.
2. **Inventory:** `Warehouse.shopId` و `Ingredient.shopId` required هستند اما FK مستقیم به Shop در schema/initial migration ندارند. Stock فقط با id به Ingredient و Warehouse وصل می‌شود؛ shopId child به هیچ‌یک از parentها bind نشده است. StockMovementLog نیز warehouse relation ندارد. این مجموعه بالاترین ریسک اتصال موجودی بین Shopهاست.
3. **Purchasing:** PurchaseInvoice فاقد shopId است؛ Supplier اختیاری/nullable و Warehouse/Ingredient با id تنها وصل‌اند. PurchaseInvoiceItem نیز parent invoice، ingredient و warehouse را بدون tenant tuple نگه می‌دارد. invoiceNumber به‌صورت global unique تعریف شده و ممکن است نیاز به تغییر سیاست داشته باشد.
4. **General Ledger:** LedgerEntry.shopId ندارد و voucher/account هر دو id-only هستند؛ JournalVoucher.fiscalPeriodId نیز به‌صورت simple FK تعریف شده، با اینکه FiscalPeriod tenant-scoped است. cross-Shop account یا period در سطح FK رد نمی‌شود.
5. **Payments migration drift:** migration پرداخت برای FinancialAccount، PaymentAllocation→Order، SettlementLine→Settlement/Payment/Refund و TreasuryMovement accountها composite FKهای اضافه دارد که Prisma relationهای مربوطه هنوز در چند مورد فقط id-only مدل شده‌اند. باید schema، generated client و migration history به یک قرارداد واحد برسند.
6. **Reservation/CRM:** Reservation.tableId و customerId بدون FK هستند؛ LoyaltyTransaction.orderId نیز scalar بدون FK است. customer، order، review، wallet و loyalty مدل مالکیت هم‌فروشگاهی یکپارچه ندارند.
7. **nullable FK semantics:** در tupleهای nullable مانند Order(shopId,branchId) یا JournalVoucher(shopId,branchId)، وجود NULL باعث می‌شود FK مرکب با MATCH SIMPLE معمولاً تطبیق parent را مطالبه نکند. این برای legacy branchless می‌تواند عمدی باشد، اما نباید به‌عنوان اثبات Shop ownership تعبیر شود.

**P1 — مدل مالکیت و یکپارچگی تکمیلی**
1. **مالکیت Shop و عضویت:** در schema فعلی `User.shops` سمت معکوس رابطهٔ یک‌به‌چند `Shop.ownerId` است، نه جدول membership و نه implicit many-to-many. هیچ مدل ShopMembership، MembershipBranchGrant یا MembershipWarehouseGrant در schema snapshot وجود ندارد. مالک Shop FK دارد، اما ACTIVE OWNER membership invariant وجود ندارد.
2. **Catalog:** Category و UnitOfMeasure عملاً shared/global به نظر می‌رسند؛ Product و ProductVariant shopId nullable دارند ولی relation مستقیم Shop ندارند؛ MenuItem به Shop وصل است ولی nullable. باید Global template و Tenant-owned catalog از هم تفکیک شوند.
3. **Customer identity:** Customer.shopId nullable و walletBalance/loyaltyPoints داخل همان Customer است. اگر مشتری بین چند رستوران مشترک باشد، کیف پول و امتیاز نباید بدون ledger و owner scope واحد در یک رکورد مبهم مشترک شوند.
4. **Accounting hierarchy:** ChartOfAccount.shopId nullable و parentId ساده است؛ حساب global template و حساب tenant باید دو مفهوم روشن باشند. parent/child hierarchy نباید بدون policy از یک Shop به Shop دیگر عبور کند.
5. **Audit:** AuditLog، DomainEvent و Rating target polymorphic دارند یا بدون tenant FK هستند؛ باید actor/tenant attribution و نگهداری append-only مشخص شود. حذف کاربر یا Shop نباید سوابق مالی/امنیتی را بی‌صدا حذف کند.

#### 11.54.5 — قیود مثبت قابل حفظ و نقاط migration drift

**الگوهای مثبت تأییدشده**
- Branch دارای `@@unique([shopId,id])` است و Warehouse، Order و JournalVoucher رابطهٔ مرکب Branch دارند؛ سه migration مربوطه نیز FK مرکب هم‌نام ایجاد می‌کنند.
- FiscalYear→FiscalPeriod و FiscalPeriod→VoucherSequence در Prisma و SQL هر دو composite same-Shop هستند.
- ShopAccountingAccountMapping→ChartOfAccount در Prisma و migration composite است.
- PaymentAttempt، PaymentAllocation→Payment، Refund→Payment و RefundAllocation→Refund/PaymentAllocation در Prisma composite هستند.
- SalesReturn→Order و SalesReturnLine→SalesReturn/OrderItem با tupleهای مرکب، ارتباط return line با همان order را تقویت می‌کنند.
- ON DELETE RESTRICT برای اسناد مالی و حساب‌های مرتبط، در بسیاری از migrationهای جدید الگوی مناسبی برای حفظ تاریخچه است.

**موارد SQL قوی‌تر از Prisma**
- Payments foundation در SQL برای FinancialAccount→ChartOfAccount، Payment→FinancialAccount، PaymentAllocation→Order، Settlement→FinancialAccount، SettlementLine→Settlement/Payment/Refund و TreasuryMovement→FinancialAccount composite same-Shop FK افزوده است؛ اما چند relation متناظر در schema همچنان با scalar ID ساده تعریف شده‌اند.
- این تفاوت به معنی نبودن constraint در هر دیتابیسی که migration را اجرا کرده نیست؛ به معنی ناسازگاری قرارداد Prisma با قیود دستی migration و احتمال ناهماهنگی در introspection، migration بعدی و نگهداری schema است.
- Migrationهای Branch assignment با schema فعلی هم‌راستا هستند.
- migrationهای Sales Return و RefundAllocation نیز composite relationهای متناظر را در schema نشان می‌دهند.
- `constraint.sql` قید overlap رزرو را تکرار می‌کند؛ باید مشخص شود در فرآیند deployment صرفاً فایل مرجع/legacy است یا جداگانه اجرا می‌شود. اجرای مجدد فایل با DROP/ADD می‌تواند خارج از migration history drift ایجاد کند.
- constraintهای PostgreSQL مانند exclusion constraint، CHECKها، partial unique indexها و FKهای دستی ممکن است کامل در Prisma schema قابل بیان نباشند؛ باید registry جداگانه و قابل تطبیق با migration history داشته باشند.

#### 11.54.6 — پیشنهاد معماری قیود هدف (نیازمند تصویب، نه تصمیم قطعی)

1. **Tenant root:** هر رکورد tenant-owned با `shopId NOT NULL` باید FK مستقیم به Shop داشته باشد؛ nullable legacy باید دارای وضعیت انتقال/پاک‌سازی مشخص باشد، نه اینکه به‌عنوان حالت دائمی fail-open باقی بماند.
2. **Composite identity:** هر parent tenant-owned که childهای tenant-owned به آن اشاره می‌کنند، `@@unique([shopId,id])` داشته باشد. child باید `shopId` را در relation tuple وارد کند. FK ساده فقط برای global identity/resourceهای واقعاً shared قابل قبول است.
3. **Inventory:** Stock باید به Ingredient و Warehouse با `(shopId,ingredientId)` و `(shopId,warehouseId)` وصل شود؛ StockMovementLog نیز Warehouse و Ingredient و sourceWarehouse را با همان tenant bind کند. uniqueness عملیاتی مانند `(shopId,warehouseId,ingredientId)` پس از بررسی duplicateهای legacy تعیین شود.
4. **Purchasing:** تصمیم یکی از این دو مدل لازم است: Supplier کاملاً tenant-owned با shopId اجباری، یا Global Supplier identity به‌همراه ShopSupplier profile/link. در هر دو حالت PurchaseInvoice باید shopId داشته باشد و به Supplier/ Warehouse با tuple معتبر متصل شود؛ PurchaseInvoiceItem باید همان Shop را از invoice، ingredient و warehouse حفظ کند.
5. **Orders/restaurant floor:** Customer، Shift و Table باید به Order با same-Shop tuple متصل شوند. Reservation باید به Shop، Table و Customer متصل شود. Branch null به‌معنای «بدون انتساب شعبه» است، نه «تمام شعب»؛ دسترسی چندشعبه‌ای فقط از grant معتبر resolve شود.
6. **Ledger:** LedgerEntry باید Shop scope را از Voucher به‌صورت DB-level به ارث ببرد و ChartOfAccount هم با همان Shop تطبیق شود. JournalVoucher.fiscalPeriod باید با `(shopId,fiscalPeriodId)` composite شود. سلسله‌مراتب ChartOfAccount یا کاملاً در همان Shop باشد یا در یک Global Template immutable با clone/link مشخص.
7. **Payments:** composite SQLهای موجود باید در Prisma schema هم بازتاب پیدا کنند یا به‌صورت رسمی در registry قیود دستی نگهداری شوند؛ ترجیح معماری، هم‌راستایی Prisma relation و migration است. هر payment/refund/settlement/allocation/movement باید به همان Shop، Order و FinancialAccount محدود باشد.
8. **CRM:** اگر Customer مشترک بین رستوران‌هاست، مدل پیشنهادی تفکیک Global Person/Identity از ShopCustomer، ShopWallet و ShopLoyaltyLedger است. balance نباید یک فیلد mutable جهانی برای چند tenant باشد. این تصمیم نیازمند بررسی محصول و حریم خصوصی است.
9. **Catalog:** Shared category/unit/template باید صریحاً global و read-only/template باشند؛ دادهٔ عملیاتی menu/product/variant/recipe هر Shop باید tenant-owned و composite-bound باشد. nullable shopId بدون معنای قراردادی پذیرفته نشود.
10. **Membership/grants:** ShopMembership با unique `(userId,shopId)`، lifecycle و tenantRole؛ Branch/Warehouse grants به membership وصل شوند. owner creation/transfer باید ownerId و ACTIVE OWNER membership را atomic نگه دارد. هیچ global warehouseIds/sections یا Manager bypass جایگزین این رابطه نباشد.
11. **Audit and lifecycle:** AuditLog و رویدادهای مالی append-only با tenant/actor attribution؛ حذف Shop یا account مالی با RESTRICT/soft-delete و retention policy، نه cascade روی ledger/audit. Cascade فقط برای دادهٔ واقعاً وابسته و غیرتاریخی مثل childهای draft/temporary با policy صریح مجاز باشد.
12. **Delete actions:** حفظ ON DELETE RESTRICT برای اسناد posted، پرداخت، settlement، refund، inventory evidence و audit. OrderItem→Order CASCADE، Voucher→LedgerEntry CASCADE و Customer→LoyaltyTransaction/Review CASCADE باید با lifecycle واقعی و نیاز نگهداری سوابق تطبیق داده شوند؛ حذف فیزیکی سند posted نباید از مسیر cascade ممکن باشد.

#### 11.54.7 — تست‌های پذیرش اجباری قبل از migration اجرایی

- [ ] دو Shop مستقل A و B با Branch، Warehouse، Ingredient، Customer، Shift، Account، Voucher، Payment و Supplier fixture واقعی PostgreSQL ساخته شوند.
- [ ] درج/به‌روزرسانی Stock در Shop A با Warehouse یا Ingredient متعلق به B توسط composite FK رد شود.
- [ ] انتقال Order A به Customer/Shift/Table متعلق به B در DB رد شود؛ branchId=null فقط در حالت policy-approved پذیرفته شود.
- [ ] Reservation برای Table یا Customer متعلق به Shop دیگر رد شود و exclusion overlap همچنان فقط رزروهای متعارض را طبق scope مصوب منع کند.
- [ ] PurchaseInvoice/Item نتواند Supplier، Warehouse یا Ingredient خارج از Shop خود را مصرف کند.
- [ ] LedgerEntry نتواند Voucher متعلق به A را با Account متعلق به B ترکیب کند؛ Voucher نتواند FiscalPeriod متعلق به B را ارجاع دهد.
- [ ] Payment، allocation، refund، settlement line و treasury movement با FinancialAccount/Order/Payment متعلق به B رد شوند.
- [ ] nested create/update و connect/connectOrCreate/disconnect/deleteMany با ID متعلق به Shop دیگر، حتی در payload معتبر از نظر TypeScript، در transaction رد شوند.
- [ ] دو درخواست همزمان برای delete/update و تغییر tenant، uniqueness، idempotency و conditional update رفتار قطعی داشته باشند.
- [ ] Shop/Branch deletion، owner transfer، membership revoke و retention اسناد posted/audit با onDelete policy تست شوند.
- [ ] داده‌های legacy با shopId یا parent نامشخص ابتدا inventory و quarantine شوند؛ هیچ backfill خودکار از روی حدس، first-Shop یا شناسهٔ تنها انجام نشود.
- [ ] schema diff و migration replay از دیتابیس خالی، سپس upgrade از snapshot legacy، و تطبیق constraint registry با `pg_constraint`/`pg_indexes` در محیط آزمایش اجرا شود.
- [ ] تست‌ها PostgreSQL واقعی را به کار ببرند؛ mock transaction به‌تنهایی برای اثبات FK و isolation کافی نیست.

#### 11.54.8 — تصمیم‌های باز محصول/داده

- Supplier: Global identity یا tenant-owned supplier؟
- Customer: مشتری مستقل هر Shop، یا هویت سراسری با پروفایل/کیف پول/امتیاز مستقل هر Shop؟
- Catalog: Category/UnitOfMeasure/محصولات پایه global هستند یا tenant-owned؟ چه چیزی قابل clone است؟
- Branchless records: رفتار Order، JournalVoucher، Warehouse و Shift بدون Branch دقیقاً چیست؟
- PurchaseInvoice: آیا سند legacy باید tenant key backfill داشته باشد و invoice number در سطح Shop unique شود؟
- ChartOfAccount: global template، حساب tenant، یا هر دو با lifecycle مستقل؟
- Audit/DomainEvent: چه رویدادهایی global و چه رویدادهایی tenant-scoped هستند و retention آن‌ها چیست؟
- حذف Shop و انتقال مالکیت: archive/soft-delete، retention مالی و owner membership چگونه enforce می‌شود؟

#### 11.54.9 — چک‌لیست مرحله

- [x] Schema اصلی و مدل‌های tenant-sensitive بررسی شدند.
- [x] هر 24 migration موجود در snapshot شناسایی و قیود FK/composite مهم بررسی شدند.
- [x] `constraint.sql` با migration مربوط به reservation overlap مقایسه شد.
- [x] روابط مثبت Branch/Warehouse، FiscalYear/Period، Payments subset، RefundAllocation و SalesReturn شناسایی شدند.
- [x] تفاوت schema-level و SQL-only constraints در Payments ثبت شد.
- [x] نبود مستقیم Shop FK برای Warehouse/Ingredient و نبود tenant FKهای کلیدی Stock ثبت شد.
- [x] ابهام Supplier، PurchaseInvoice، Customer/Loyalty، Reservation/Table، LedgerEntry و مالکیت Shop ثبت شد.
- [ ] تعیین تکلیف تصمیم‌های باز Global vs Tenant توسط مالک محصول.
- [ ] ساخت registry machine-readable از همه relationها و SQL-only constraints.
- [ ] schema/migration diff کامل و تأیید PostgreSQL دو-Shop.
- [ ] AST/nested-write inventory و تطبیق callsiteها با relation matrix.
- [ ] طراحی و تصویب migration plan برای backfill/quarantine داده‌های legacy.

#### 11.54.10 — جمع‌بندی و گام بعدی

**نتیجه:** schema فعلی چند الگوی صحیح composite same-Shop دارد، اما پوشش آن یکنواخت نیست. Branch/Warehouse، FiscalYear/Period، بعضی رابطه‌های Payments، RefundAllocation و SalesReturn نقاط مثبت‌اند. در مقابل، Inventory، Purchasing، Ledger، Order/Reservation و CRM هنوز رابطه‌های ID-only یا tenant keyهای nullable/بدون FK دارند. بخشی از تضمین‌های پرداخت فقط در SQL migration وجود دارد و در Prisma relationها منعکس نشده است. در این وضعیت نمی‌توان tenant isolation را صرفاً با وجود shopId در مدل‌ها تأیید کرد.

**گام بعدی پیشنهادی: 11.55 — Tenant relation remediation blueprint & legacy data migration plan**؛ ساخت registry واحد از relationها، اولویت‌بندی P0ها، تعیین سیاست Global/Tenant، طراحی backfill و quarantine، و تهیهٔ migration sequence بدون اجرای آن. پس از آن باید دو-Shop PostgreSQL acceptance tests و تأیید تصمیم‌های مالک محصول انجام شود.

**محدودهٔ commit:** فقط `docs/PRODUCT-ROADMAP.md` تغییر می‌کند. هیچ schema، migration، router، service، worker، test، seed یا UI تغییر نکرده است. Phase 00 باز می‌ماند؛ PR همچنان Draft است و بدون اجازهٔ صریح کاربر merge نمی‌شود.


### 11.55 — Tenant relation remediation blueprint & legacy data migration plan

**هدف:** تبدیل یافته‌های 11.54 به یک برنامهٔ اصلاح رابطه‌ها و مهاجرت دادهٔ قابل اجرا، بدون اجرای migration در این مرحله. خروجی این بخش باید مشخص کند چه چیزی tenant-owned، global یا transitional است؛ دادهٔ قدیمی چگونه با شواهد معتبر طبقه‌بندی می‌شود؛ و چه ترتیبی برای افزودن FKهای same-Shop، backfill و حذف nullable legacy لازم است.

#### 11.55.1 — مبنای نسخه و محدودیت‌ها

- Repository: `Ayob1371/shop-monorepo`
- Branch: `docs/accounting-phase-1-audit`
- مبنای این blueprint: commit `ade7ac6bee4b2f7d3feccf41efdf4cea6d38d10c` و schema/migrations همان snapshot.
- CI مربوط به commit مبنا بعد از بررسی مجدد دارای PR workflow Run #517 با conclusion=success است. این موفقیت فقط برای همان SHA و workflow ثبت‌شده معتبر است؛ push event و combined status جداگانه خالی‌اند.
- PR #1 همچنان open و Draft است؛ در این مرحله merge نمی‌شود.
- بررسی schema و migration از فایل‌های repository انجام شده، نه از دیتابیس زنده. قبل از migration واقعی باید schema و دادهٔ هر محیط با `prisma migrate status`، migration history و PostgreSQL catalogها تطبیق داده شوند.
- این بخش blueprint است؛ هیچ schema، migration، backfill، service، test یا داده‌ای تغییر نمی‌کند.

#### 11.55.2 — اصول غیرقابل مذاکرهٔ remediation

1. **Tenant از context معتبر سرور:** shopId در write payload کلاینت پذیرفته نمی‌شود؛ tenant از Host/Shop resolution و membership معتبر به دست می‌آید. این قاعده با اصلاح FK جایگزین نمی‌شود.
2. **DB و application هر دو باید enforce کنند:** Service-level ownership check ضروری است، اما برای روابط tenant-owned جایگزین composite FK نیست.
3. **هیچ حدس برای legacy backfill:** first Shop، تنها ID، نام مشابه، شماره تلفن، زمان ایجاد یا ترتیب رکوردها به‌تنهایی شواهد مالکیت نیستند.
4. **عدم merge هویت‌ها بر اساس تشابه:** Customer/Supplierهای هم‌نام یا هم‌شماره خودکار merge نمی‌شوند؛ تطبیق نیازمند کلید هویتی معتبر و policy مصوب است.
5. **Fail closed برای داده مبهم:** رکورد نامشخص قرنطینه می‌شود و در مسیر عملیاتی جدید قابل استفاده/نوشتن نیست تا مالکیت آن تعیین تکلیف شود.
6. **بدون حذف مخرب:** حذف رکورد، cascade گسترده، بازنویسی شناسه و انتقال Shop درجا در این مهاجرت مجاز نیست؛ ابتدا archive/repair و گزارش تطبیق.
7. **یک migration = یک هدف قابل برگشت عملیاتی:** schema expand، backfill، enforcement و cleanup از هم جدا باشند؛ rollback فقط تا جایی انجام شود که دادهٔ جدید از دست نرود.
8. **SQL و Prisma یک قرارداد واحد:** هر FK/unique/check/exclusion که فقط در SQL است باید در registry قیدها ثبت و علت عدم نمایش در Prisma مستند شود؛ ترجیح بر بازتاب رابطه‌های قابل مدل‌سازی در Prisma است.
9. **Posted financial records immutable:** سند قطعی، پرداخت قطعی، settlement، refund و inventory evidence نباید با cascade یا backfill حدسی تغییر ماهیت دهند.
10. **تست دو-Shop قبل از فعال‌سازی:** هر مسیر نوشتن/خواندن حساس باید با دو Shop مستقل و شناسهٔ cross-tenant آزمایش شود.

#### 11.55.3 — طبقه‌بندی هدف داده‌ها

| حوزه | طبقه‌بندی هدف پیشنهادی | اقدام پیش از اجرا | تصمیم باز |
|---|---|---|---|
| Shop | Tenant root | FK مستقیم تمام tenant roots به Shop؛ owner invariant جداگانه | lifecycle حذف/تعلیق Shop |
| Branch / Warehouse | Tenant-owned | حفظ composite `(shopId,id)` و FK مرکب | آیا Warehouse بدون Branch مجاز است؟ |
| Order / Shift / Reservation / Table | Tenant-owned | shopId اجباری؛ اتصال customer/shift/table با same-Shop tuple | سیاست branchless و مدل واقعی Table/Area/Register |
| Stock / Ingredient / Recipe | Tenant-owned | composite relation برای هر parent tenant-owned | آیا shared recipe/template وجود خواهد داشت؟ |
| Supplier | یکی از دو مدل؛ پیش‌فرض پیشنهادی Global identity + ShopSupplier profile | Supplier فعلی به‌صورت خودکار global فرض نشود؛ هر رکورد موجود inventory شود | Global identity یا tenant-only |
| PurchaseInvoice | Tenant-owned | افزودن shopId و اتصال same-Shop به Supplier profile، Warehouse و child lines | شماره فاکتور unique در سطح Shop یا صادرکننده |
| Customer | Global identity + ShopCustomer profile، پیشنهاد برای رشد چندفروشگاهی | تفکیک identity از عضویت/پروفایل/اعتبار هر Shop؛ عدم merge خودکار | آیا نسخه اول customer صرفاً tenant-local می‌ماند؟ |
| Wallet / Loyalty | Tenant-owned ledger per Shop | balance قابل تغییر به ledger تراکنشی و customer profile همان Shop منتقل شود | انتقال اعتبار بین Shopها مجاز است یا خیر |
| Product / Menu / Variant / Recipe | Tenant-owned operational data؛ Global templates فقط read-only source | clone/template link مشخص؛ محصول عملیاتی هر Shop شناسه tenant خود را دارد | shared catalog و مالکیت عکس/داده |
| Category / UnitOfMeasure | Global reference یا Shop override | جداول مرجع immutable؛ overrideهای tenant جدا | نیاز واقعی به دسته‌بندی سفارشی |
| ChartOfAccount template | Global immutable template؛ account قابل ثبت Tenant-owned | clone template به Shop و منع posting مستقیم روی global template | آیا accountهای global فعلی قابل استفاده‌اند؟ |
| JournalVoucher / LedgerEntry / FiscalPeriod | Tenant-owned financial records | shopId non-null و FK مرکب در تمام روابط؛ posted immutable | دوره/سند legacy بدون Shop |
| FinancialAccount / Payment / Refund / Settlement / Treasury | Tenant-owned financial records | SQL-only composite FKها با Prisma هم‌راستا شوند | داده‌های پرداخت legacy با denomination مبهم |
| User / Session / PlatformAccess | Global identity/platform scope | account-level identity از Shop membership و grants جدا | سطح دسترسی پشتیبانی پلتفرم |
| ShopMembership / BranchGrant / WarehouseGrant | Tenant-owned access relationships | مدل مستقل و lifecycle/audit | نقش‌ها و سطوح delegation مصوب |
| AuditLog / DomainEvent | event دارای actor/tenant attribution؛ append-only | ساخت registry event/target و retention؛ بدون FK polymorphic حدسی | نگهداری پس از حذف Shop/User |
| Review / Rating | Tenant-owned relation به Customer و Product/Order | customer و target باید در یک Shop باشند | Reviewهای public/global چه دامنه‌ای دارند؟ |

**پیشنهاد تصمیم‌گیری:** برای Customer و Supplier، هویت سراسری و رابطهٔ تجاری per-Shop از ابتدا از هم جدا شوند، حتی اگر در MVP UI فقط یک Shop دیده شود. این کار از اشتراک ناخواستهٔ کیف پول/امتیاز/شرایط اعتباری جلوگیری می‌کند. اگر دامنهٔ نسخه اول به‌طور قطعی tenant-local است، می‌توان implementation ساده‌تر را انتخاب کرد؛ اما نباید nullable shopId را به‌عنوان راه‌حل دائمی global/tenant نگه داشت.

#### 11.55.4 — Registry واحد روابط و قیدها

پیش از اولین migration باید یک registry version-controlled تولید شود. این registry در فاز بعد می‌تواند JSON/CSV ماشین‌خوان باشد؛ در این مرحله قرارداد ستون‌های آن تعریف می‌شود:

| فیلد registry | معنا |
|---|---|
| relation_key | شناسه پایدار مثل `stock.warehouse` |
| parent_model / child_model | مدل‌های دو سوی رابطه |
| parent_key / child_key | کلید target و scalarهای child |
| ownership_class | TENANT / GLOBAL / PLATFORM / POLYMORPHIC |
| tenant_key | معمولاً shopId؛ یا کلید tenant profile |
| prisma_relation | نام relation در schema یا NOT_MODELED |
| sql_constraint | نام FK/unique/check/exclusion در migration |
| enforcement_layer | PRISMA_AND_DB / DB_ONLY / SERVICE_ONLY / NONE |
| nullable_semantics | REQUIRED / OPTIONAL_BY_POLICY / LEGACY_UNKNOWN |
| on_delete / on_update | رفتار حذف/به‌روزرسانی |
| legacy_evidence | منبع معتبر برای تعیین مالکیت |
| remediation | ADD_TENANT_KEY / COMPOSITE_FK / SPLIT_PROFILE / QUARANTINE / KEEP_GLOBAL |
| rollout_phase | ترتیب اجرای migration |
| acceptance_test | شناسه تست دو-Shop |
| owner_decision | REQUIRED یا تصمیم مصوب |

**ردیف‌های اولیهٔ registry برای اولویت‌بندی:**

| relation_key | اصلاح هدف | فاز | اولویت |
|---|---|---:|---|
| `shop.root-fk` | FK مستقیم Shop برای تمام rootهای tenant-owned فاقد FK | A | P0 |
| `stock.ingredient` | `(shopId,ingredientId)` به Ingredient همان Shop | B | P0 |
| `stock.warehouse` | `(shopId,warehouseId)` به Warehouse همان Shop | B | P0 |
| `stock-movement.parents` | warehouse، sourceWarehouse و ingredient با Shop واحد | B | P0 |
| `order.customer` | Customer/ShopCustomer هم‌فروشگاهی | C | P0 |
| `order.shift` | Shift همان Shop؛ سیاست null جدا | C | P0 |
| `order.catalog-line` | MenuItem/ProductVariant متعلق به همان Shop یا template مجاز | C | P0 |
| `reservation.table-customer` | Table و Customer همان Shop؛ FK واقعی Table پس از مدل‌سازی | C | P0 |
| `purchase.invoice-root` | افزودن shopId و FK Shop | D | P0 |
| `purchase.supplier` | Supplier یا ShopSupplier همان Shop | D | P0 |
| `purchase.warehouse-lines` | invoice/item/warehouse/ingredient tupleهای same-Shop | D | P0 |
| `ledger.voucher-account` | LedgerEntry.shopId و FK مرکب به Voucher و Account | E | P0 |
| `ledger.fiscal-period` | `(shopId,fiscalPeriodId)` به FiscalPeriod | E | P0 |
| `payments.prisma-sql-parity` | هم‌راستایی Prisma با composite FKهای SQL-only | F | P0 |
| `crm.wallet-loyalty` | ShopCustomer و ShopWallet/Loyalty ledger | G | P1 |
| `catalog.global-template` | جداسازی immutable global template از tenant operational rows | H | P1 |
| `membership.owner-grants` | Membership، owner invariant و grants مستقل | I | P1 |
| `audit.tenant-attribution` | event/actor/tenant attribution و retention | J | P1 |

این registry هنوز فهرست نهایی همه relationهای 61 مدل نیست؛ ابتدا P0های فوق ثبت و سپس با AST/schema relation inventory و SQL constraint catalog کامل می‌شود.

#### 11.55.5 — پروتکل کشف و تعیین تکلیف داده‌های legacy

برای هر مدل tenant-owned یک diagnostic query/read-only report تعریف می‌شود. هیچ داده‌ای در مرحلهٔ تشخیص تغییر نمی‌کند.

**گروه‌های داده:**
- **A — Verified:** مالکیت Shop از رابطهٔ معتبر و یکتا اثبات شده؛ برای backfill candidate است.
- **B — Ambiguous:** چند Shop ممکن است مالک باشند، رابطهٔ parent متناقض است، یا فقط ID/نام/زمان در دسترس است؛ قرنطینه.
- **C — Orphan:** parent وجود ندارد یا FK تاریخی شکسته است؛ قرنطینه و بررسی دستی.
- **D — Global candidate:** داده احتمالاً مرجع سراسری است، اما هنوز تصمیم Global/Template تصویب نشده؛ تا زمان تصویب operational global فرض نمی‌شود.
- **E — Legacy unassigned:** branch/shop/amount unit یا هویت قابل اثبات نیست؛ با marker جدا نگهداری می‌شود و به scope همه Shopها تعمیم داده نمی‌شود.

**شواهد مجاز برای backfill خودکار:**
1. parent row دارای shopId قطعی و relation قدیمی بدون ambiguity؛
2. immutable source event/audit که tenant را صریح ثبت کرده و قابل تطبیق یکتا باشد؛
3. نگاشت migration رسمی و versioned که شناسه قدیمی را به Shop مشخص متصل کند؛
4. تأیید مالک داده/اپراتور با ثبت actor، زمان، reason و evidence reference.

**شواهد ناکافی به‌تنهایی:**
- تنها وجود یک Shop در حال حاضر؛
- اولین Shop یا `user.shops[0]`؛
- name/phone/email مشابه؛
- warehouse یا supplier با نام عمومی؛
- branch پیش‌فرض فعلی؛
- IDهای تصادفی بدون relation قطعی؛
- آخرین فعالیت یا زمان ایجاد؛
- حدس از روی domain فعلی بدون تاریخچهٔ domain ownership.

**خروجی اجباری هر diagnostic run:**
- تعداد کل رکوردها؛
- تعداد A/B/C/D/E؛
- رکوردهای conflict و دلیل هر conflict؛
- orphan parent IDs؛
- duplicateهای کلیدهای unique هدف؛
- تعداد FKهای ناقض tenant؛
- حجم دادهٔ قابل backfill؛
- تعداد رکوردهای quarantine؛
- checksum یا snapshot reference برای مقایسه قبل/بعد؛
- query version و timestamp اجرا.

رکوردهای B/C/E نباید به‌صورت silent حذف یا به Shop دلخواه نسبت داده شوند. مسیر قرنطینه می‌تواند جدول staging جدا یا marker/status در مدل باشد؛ انتخاب فیزیکی آن باید در طراحی migration و retention مشخص شود.

#### 11.55.6 — ترتیب پیشنهادی rollout و migration

**Phase A — Baseline و preflight، بدون تغییر داده**
1. ثبت backup قابل بازیابی و تمرین restore روی محیط جدا.
2. گرفتن schema-only dump، migration history، `pg_constraint`، `pg_indexes` و شمارش رکوردها.
3. بررسی همهٔ محیط‌ها برای migration drift؛ هیچ production state از روی فایل repo فرض نشود.
4. تولید registry اولیه و diagnostic SQLهای read-only.
5. توقف/قفل عملیات destructive یا writeهای حساس در بازهٔ cutover، با برنامهٔ زمان‌بندی و rollback مشخص.
6. تعیین owner تصمیم‌های Global/Tenant و branchless قبل از هر schema migration.

**Phase B — Tenant roots و Inventory**
1. افزودن unique target keys لازم `(shopId,id)` به Shop-owned parent models، بدون حذف uniqueهای قبلی.
2. افزودن FK مستقیم به Shop برای Warehouse و Ingredient و سایر tenant roots فاقد آن.
3. بررسی و دسته‌بندی Warehouse/Ingredient/Stock/StockMovementLog.
4. backfill فقط برای گروه A؛ گروه B/C/E به quarantine.
5. افزودن composite FKهای Stock→Ingredient/Warehouse و StockMovementLog→Ingredient/Warehouse/sourceWarehouse؛ ابتدا NOT VALID در PostgreSQL در صورت پشتیبانی و مناسب بودن lock profile، سپس VALIDATE.
6. برای writeهای جدید، dual validation در Service و DB constraint فعال شود.
7. پس از صفر شدن null/orphanهای غیرمجاز، NOT NULL روی tenant keys اعمال شود.

**Phase C — Orders، Reservations و restaurant floor**
1. تصمیم Customer global identity vs ShopCustomer؛ بدون تصمیم، customerIdهای موجود split/merge نمی‌شوند.
2. افزودن ShopCustomer link یا مدل tenant-local مصوب و unique keyهای مرکب.
3. Shift به Shop و cashier identity معتبر bind شود؛ branch/register dimension مستقل باقی بماند.
4. مدل‌های Table/Area/Register/Section پیش از FK واقعی Reservation طراحی شوند؛ استفاده از CourtyardSpace به‌عنوان Table بدون اثبات دامنه مجاز نیست.
5. Order به Customer، Shift، MenuItem/ProductVariant و Branch با same-Shop FK متصل شود.
6. Reservation به Shop/Table/Customer همان Shop متصل شود؛ exclusion constraint overlap حفظ و با scope جدید بازآزمایی شود.
7. branchId null تنها با policy branchless مجاز؛ null به معنی دسترسی یا تخصیص به همه شعب نیست.

**Phase D — Purchasing**
1. تصمیم Supplier global identity + ShopSupplier profile یا Supplier tenant-only.
2. افزودن shopId به PurchaseInvoice و parent unique key.
3. تعیین مالکیت فاکتور از evidence معتبر supplier/warehouse/source audit؛ اختلاف‌ها quarantine.
4. اتصال PurchaseInvoice به Shop، Supplier profile و Warehouse با composite FK.
5. افزودن shopId یا derivation enforceable به PurchaseInvoiceItem؛ سپس FK مرکب به invoice، ingredient و warehouse همان Shop.
6. تغییر invoiceNumber از global unique به policy مصوب؛ قبل از تغییر، duplicateها در سطح Shop و issuer بررسی شوند.
7. در زمان cutover، write قدیمی که shopId را در payload item می‌فرستد اما schema آن را نمی‌پذیرد باید جداگانه reconcile شود؛ هیچ تناقض service/schema با فرض رفع‌شدن تلقی نشود.

**Phase E — General Ledger**
1. تثبیت Global Chart template و tenant-specific posting accounts.
2. backfill ChartOfAccount.shopId فقط با مالکیت قطعی؛ accountهای مبهم یا global candidate جدا شوند.
3. افزودن Shop FK و composite parent hierarchy `(shopId,parentId)` برای حساب‌های tenant-owned.
4. افزودن shopId به LedgerEntry؛ استخراج فقط از Voucher معتبر و بررسی اینکه account همان Shop است.
5. اتصال LedgerEntry به JournalVoucher و ChartOfAccount با composite FK.
6. اتصال JournalVoucher به FiscalPeriod با `(shopId,fiscalPeriodId)` و policy روشن برای voucherهای بدون period.
7. حفظ Branch composite فعلی؛ branchless voucherها فقط طبق policy پذیرفته شوند.
8. اسناد POSTED بدون تغییر محتوای تاریخی؛ اصلاح فقط با adjustment/reversal جدید و audit.

**Phase F — Payments و Treasury**
1. تهیهٔ inventory دقیق اختلاف Prisma relation و SQL-only composite FKهای migration payments.
2. بازتاب composite relationها در Prisma برای FinancialAccount، PaymentAllocation→Order، SettlementLine→Settlement/Payment/Refund و TreasuryMovement accountها، یا ثبت exception رسمی اگر Prisma محدودیت فنی دارد.
3. بررسی null بودن financialAccountId و paymentId/refundId با قواعد method/status؛ هر nullable به‌عنوان وضعیت domain مشخص شود.
4. تولید Prisma Client و اجرای migration replay از صفر و upgrade از snapshot قبلی.
5. مقایسهٔ constraint catalog قبل و بعد؛ هیچ FK موجودی ناخواسته drop نشود.
6. مبلغ/واحد مبهم legacy بدون تبدیل خودکار ریال/تومان باقی بماند و برای عملیات جدید fail-closed باشد.

**Phase G — CRM و اعتبار مشتری**
1. هویت Customer را از ShopCustomer جدا کن؛ referral code و unique phone باید scope مصوب داشته باشند.
2. walletBalance و loyaltyPoints mutable را با ledger per-Shop و balance derived/cached جایگزین کن.
3. هر LoyaltyTransaction به Customer profile و Order همان Shop composite-bound شود.
4. انتقال/استرداد اعتبار فقط با رویداد و دو سمت دفتر اعتبار، idempotency و audit انجام شود؛ هیچ balance بین Shopها implicit shared نباشد.
5. Review/Rating به Customer، Product و Order همان Shop متصل شود.

**Phase H — Catalog و Shared templates**
1. فهرست مرجع‌های واقعاً global مانند UnitOfMeasure و category template تصویب شود.
2. templateها immutable/read-only و بدون دادهٔ عملیاتی مشتری باشند.
3. clone به tenant باید یک رکورد جدید tenant-owned با sourceTemplateId و version ثبت‌شده بسازد.
4. MenuItem، Product، ProductVariant و Recipe عملیاتی با Shop یکسان composite-bound شوند.
5. حذف یا تغییر template نباید دادهٔ cloneشدهٔ tenant را cascade کند.

**Phase I/J — Membership و Audit**
1. ShopMembership، MembershipBranchGrant و MembershipWarehouseGrant با lifecycle، actor، expiry و audit طراحی شوند.
2. ownerId و ACTIVE OWNER membership در یک transaction تغییر کنند؛ transfer دارای دو مرحلهٔ approval/re-auth و audit باشد.
3. grants به membership همان Shop وصل شوند؛ global User.warehouseIds/sections مرجع authorization نباشند.
4. AuditLog/DomainEvent دارای tenantId/actor attribution و retention مستقل شوند؛ polymorphic targetها allow-list و integrity policy داشته باشند.
5. حذف User/Shop موجب cascade حذف سوابق مالی/امنیتی نشود.

**نکتهٔ اجرایی:** این ترتیب منطقی است، نه مجوز اجرای یک migration بزرگ. هر Phase باید migrationهای کوچک، lock analysis، backfill job قابل resume، metrics، validation query و rollback/forward-fix plan مستقل داشته باشد.

#### 11.55.7 — Expand/Backfill/Enforce/Cleanup contract

برای هر مدل، rollout باید چهار مرحلهٔ جدا داشته باشد:

- **EXPAND:** ستون/unique/index/FK جدید افزوده شود؛ سازگاری با نسخهٔ قبلی برنامه حفظ شود. قبل از افزودن NOT NULL، nullهای legacy تعیین تکلیف شوند.
- **BACKFILL:** job دسته‌ای و resumable فقط روی رکوردهای Verified اجرا شود؛ هر batch checkpoint، row count، error log و idempotency داشته باشد. job باید dry-run و max-batch محدود داشته باشد.
- **ENFORCE:** نسخهٔ جدید برنامه tenant tuple را در تمام writeها validate کند؛ composite FKها validate شوند؛ برای رکوردهای جدید tenant key اجباری شود.
- **CLEANUP:** پس از مشاهدهٔ صفر null/orphan و عبور از دورهٔ سازگاری، unique/FK قدیمی ساده یا nullable path فقط وقتی حذف شود که هیچ consumer قدیمی به آن وابسته نباشد.

قواعد فنی:
- برای جدول بزرگ، ارزیابی `CREATE INDEX CONCURRENTLY` و محدودیت transaction migration لازم است؛ انتخاب روش بر اساس اندازه جدول و lock budget باشد.
- FK با `NOT VALID` در PostgreSQL می‌تواند برای جلوگیری از scan/lock سنگین در مرحله افزودن بررسی شود، اما پیش از اعلام تکمیل باید `VALIDATE CONSTRAINT` انجام شده باشد.
- Prisma migration و SQL دستی باید replayable و idempotent در چارچوب migration history باشند؛ فایل `constraint.sql` نباید به‌صورت مسیر مخفی جدا از migrationها اجرا شود.
- backfill باید بر اساس کلید پایدار و ترتیب قطعی انجام شود؛ offset pagination برای job قابل resume مناسب نیست.
- قبل و بعد هر batch، تعداد orphan/duplicate و constraint violations ثبت شود.
- اگر backfill conflict تازه پیدا کرد، job متوقف و quarantine شود؛ حدس یا fallback ممنوع.
- برنامهٔ rollback باید مشخص کند در صورت rollback application، ستون و constraint expandشده باقی می‌مانند یا نه؛ حذف دادهٔ backfillشده بدون snapshot/backup ممنوع.
- بعد از فعال شدن writeهای tenant-aware، نسخهٔ قدیمی برنامه نباید دوباره روی همان دیتابیس write کند مگر compatibility contract آن صریحاً حفظ شده باشد.

#### 11.55.8 — Gateهای توقف و معیار پذیرش

**Stop gates — در صورت وقوع هر مورد cutover متوقف شود:**
- restore backup آزمایش نشده یا زمان بازیابی خارج از پنجرهٔ مصوب است؛
- تعداد Verified/Quarantine با گزارش preflight هم‌خوانی ندارد؛
- حتی یک FK cross-Shop در P0 باقی است؛
- parent key duplicate یا orphan حل‌نشده برای relation اجباری وجود دارد؛
- migration drift بین محیط‌ها ناشناخته است؛
- نسخهٔ قدیمی برنامه می‌تواند tenant key را null یا شناسهٔ foreign Shop را write کند؛
- payment/ledger posted record نیازمند تغییر محتوای تاریخی می‌شود؛
- اختلاف count/checksum قبل و بعد توضیح داده نشده است؛
- lock duration یا replication lag از بودجهٔ مصوب فراتر می‌رود.

**Acceptance gates:**
- [ ] تمام tenant rootهای فعال FK مستقیم و shopId معتبر دارند.
- [ ] تمام relationهای P0 در registry با composite FK یا exception مصوب DB-level پوشش داده شده‌اند.
- [ ] هیچ Stock، Order، Reservation، PurchaseInvoice، LedgerEntry، PaymentAllocation یا SettlementLine نمی‌تواند parent متعلق به Shop دیگر را bind کند.
- [ ] تمام nullableها دارای domain policy و تست مشخص‌اند؛ nullable legacy نامشخص باقی نمانده یا قرنطینه شده است.
- [ ] SQL-only constraints و Prisma schema در registry reconcile شده‌اند.
- [ ] migration replay از دیتابیس خالی موفق است.
- [ ] upgrade از snapshot legacy موفق است و دادهٔ مبهم بدون تغییر باقی می‌ماند.
- [ ] تمام backfill jobها dry-run، resume، idempotency و batch metrics دارند.
- [ ] دو-Shop PostgreSQL integration tests در CI اجرا می‌شوند؛ mock-only کافی نیست.
- [ ] nested create/connect/update/deleteMany با IDهای Shop دیگر رد می‌شود.
- [ ] FK، unique، CHECK، exclusion و onDelete policy در catalog دیتابیس پس از migration دقیقاً با registry تطبیق دارد.
- [ ] restore و rollback/forward-fix در staging تمرین شده است.
- [ ] گزارش نهایی شامل counts، quarantines، orphan=0 برای روابط اجباری، FK validation و sign-off مالک محصول است.

#### 11.55.9 — ماتریس تست اجرایی برای blueprint

| Test ID | سناریو | انتظار |
|---|---|---|
| TEN-DB-001 | Stock در Shop A با Ingredient در Shop B | FK reject |
| TEN-DB-002 | Stock در Shop A با Warehouse در Shop B | FK reject |
| TEN-DB-003 | StockMovementLog با sourceWarehouse در Shop B | FK reject |
| TEN-DB-004 | Order A با Customer/Shift/MenuItem متعلق به B | FK reject |
| TEN-DB-005 | Order با branchId=null | فقط طبق branchless policy؛ هرگز grant همه شعب تلقی نشود |
| TEN-DB-006 | Reservation A با Table یا Customer B | FK reject |
| TEN-DB-007 | PurchaseInvoice A با Supplier/Warehouse B | FK reject |
| TEN-DB-008 | PurchaseInvoiceItem با Ingredient B یا parent invoice B | FK reject |
| TEN-DB-009 | LedgerEntry voucher A و account B | FK reject |
| TEN-DB-010 | Voucher A با FiscalPeriod B | FK reject |
| TEN-DB-011 | PaymentAllocation A با Order B | FK reject |
| TEN-DB-012 | SettlementLine A با Settlement/Payment/Refund B | FK reject |
| TEN-DB-013 | TreasuryMovement A با FinancialAccount B | FK reject |
| TEN-DB-014 | nested write و connectOrCreate با شناسه cross-Shop | transaction reject |
| TEN-DB-015 | nullable tuple با یکی از اجزا NULL | رفتار دقیق domain و MATCH semantics مستند و تست شود |
| TEN-DB-016 | حذف Shop/Account/Customer دارای سوابق مالی | RESTRICT/archive طبق retention؛ بدون cascade حذف ledger |
| TEN-DB-017 | backfill داده Verified | فقط tenant اثبات‌شده؛ count/checksum ثابت |
| TEN-DB-018 | backfill داده Ambiguous/Orphan | quarantine؛ هیچ انتساب حدسی |
| TEN-DB-019 | اجرای مجدد batch backfill | idempotent؛ duplicate ایجاد نشود |
| TEN-DB-020 | migration replay خالی و upgrade legacy | هر دو موفق و constraint catalog یکسان |

#### 11.55.10 — تصمیم‌های لازم از مالک محصول قبل از طراحی migration نهایی

1. Supplier در تجربهٔ رستوران: دفترچهٔ تأمین‌کننده مستقل هر رستوران یا هویت سراسری با پروفایل اختصاصی هر رستوران؟
2. Customer: آیا یک مشتری می‌تواند در چند رستوران حساب کاربری مشترک داشته باشد، درحالی‌که wallet و loyalty هر رستوران جدا باشد؟
3. branchless: آیا نسخهٔ اول اجازهٔ سفارش/سند/شیفت بدون شعبه را می‌دهد؟ اگر بله، گزارش و مجوز آن دقیقاً چگونه است؟
4. shared catalog: آیا محصول/رسپی مرجع مرکزی داریم یا هر رستوران کاتالوگ مستقل دارد و فقط از template clone می‌کند؟
5. دادهٔ legacy مبهم: آیا اپراتور مجاز به تعیین مالکیت دستی با ثبت evidence است و چه نقش/تأییدی لازم دارد؟
6. retention: سوابق حسابداری، پرداخت، audit و هویت مشتری پس از بستن/حذف Shop تا چه مدت نگهداری می‌شوند؟

تا تصویب این تصمیم‌ها، طراحی migration باید فقط به‌صورت branchهای جایگزین مستند شود؛ هیچ مدل Global/Tenant با حدس قطعی نمی‌شود.

#### 11.55.11 — چک‌لیست مرحله

- [x] مبنای commit، schema و محدودیت نبود live DB introspection مشخص شد.
- [x] اصول non-destructive، fail-closed و no-guess backfill ثبت شد.
- [x] دسته‌بندی هدف Tenant/Global/Platform/Transitional برای حوزه‌های اصلی پیشنهاد شد.
- [x] قرارداد ستون‌های relation registry تعریف شد.
- [x] ردیف‌های P0/P1 برای relation remediation اولویت‌بندی شدند.
- [x] گروه‌بندی legacy به Verified/Ambiguous/Orphan/Global candidate/Unassigned تعریف شد.
- [x] شواهد مجاز و ناکافی برای backfill مشخص شدند.
- [x] rollout به Phase A تا J و Expand/Backfill/Enforce/Cleanup تفکیک شد.
- [x] stop gates، acceptance gates و 20 سناریوی تست دو-Shop ثبت شدند.
- [ ] تصمیم‌های Global vs Tenant و branchless توسط مالک محصول تصویب شوند.
- [ ] registry کامل همه relationهای schema و SQL-only constraints تولید شود.
- [ ] diagnostic SQL و گزارش read-only روی snapshot واقعی هر محیط اجرا شود.
- [ ] quarantine schema و backfill jobهای resumable طراحی و review شوند.
- [ ] migrationهای کوچک و تست‌شده برای P0 طراحی شوند؛ هنوز اجرا نشوند.
- [ ] PostgreSQL two-Shop suite در CI اضافه و موفق شود.
- [ ] rollback/restore و lock rehearsal در staging انجام شود.

#### 11.55.12 — جمع‌بندی و گام بعدی

**نتیجه:** remediation نباید با افزودن یکبارهٔ چند FK یا پرکردن shopIdهای خالی آغاز شود. ابتدا باید قرارداد مالکیت هر دامنه تصویب، داده‌های واقعی به‌صورت read-only طبقه‌بندی، و registry رابطه‌ها و قیدها کامل شود. سپس به‌ترتیب Inventory، Orders/Reservation، Purchasing، Ledger، Payments، CRM، Catalog و Membership اصلاح شوند. هر migration باید expand/backfill/enforce/cleanup مستقل، quarantine برای دادهٔ مبهم و تست واقعی PostgreSQL داشته باشد.

**گام بعدی پیشنهادی: 11.56 — Tenant relation registry & read-only legacy diagnostics specification**؛ تکمیل فهرست relationهای تمام مدل‌ها، تعریف queryهای تشخیصی بدون تغییر داده، معیارهای شمارش orphan/duplicate/cross-Shop و قالب گزارش قبل از migration. پس از آن می‌توان تصمیم‌های مالک محصول را روی شواهد واقعی اعمال کرد.

**محدودهٔ commit:** فقط `docs/PRODUCT-ROADMAP.md` تغییر می‌کند. هیچ schema، migration، backfill، router، service، worker، test، seed یا UI تغییر نکرده است. Phase 00 باز می‌ماند؛ PR همچنان Draft است و بدون اجازهٔ صریح کاربر merge نمی‌شود.


## 11.56 — Tenant relation registry & read-only legacy diagnostics specification

**مبنای بررسی:** شاخه `docs/accounting-phase-1-audit` در commit `6f35381ccadaeb470cd191d6c53d467971d3239c`. فایل `packages/database/prisma/schema.prisma` با blob SHA `92095b24798f6bc15e6ca51f8b305462df602a66` خوانده شد: 61 مدل، 26 enum و 88 خط دارای `@relation`. در tree این snapshot، 23 فایل `migration.sql` و فایل ریشه `constraint.sql` دیده شد. شش migration مرتبط با payments، sales returns و Branch assignment به‌صورت مستقیم بازبینی شدند؛ بازبینی line-by-line تمام 23 migration و تمام constraintهای تاریخی هنوز تکمیل نشده است. دیتابیس زنده یا snapshot قابل اتصال در دسترس نبود؛ بنابراین هیچ diagnostic query اجرا نشده و هیچ count واقعی از orphan/duplicate ادعا نمی‌شود.

### 11.56.1 — قرارداد registry

Registry مرجع واحد برای هر رابطهٔ FK و هر قید مستقل است. هر ردیف باید این ستون‌ها را داشته باشد:

| ستون | معنی |
|---|---|
| `registry_id` | شناسهٔ پایدار مانند `REL-Stock-Ingredient` یا `SQL-Reservation-Overlap` |
| `source_model`, `source_fields` | مدل و tuple ستون‌های فرزند |
| `target_model`, `target_fields` | مدل و tuple ستون‌های مرجع |
| `relation_name` | نام صریح Prisma relation در self/multiple relation |
| `ownership_class` | TENANT / GLOBAL / PLATFORM / POLYMORPHIC / TRANSITIONAL_UNRESOLVED |
| `tenant_key` | معمولاً `shopId`؛ یا NONE/DERIVED/UNRESOLVED |
| `prisma_state` | MODELED / PARTIAL / ABSENT |
| `database_state` | FK / UNIQUE / CHECK / EXCLUDE / INDEX / NONE / NOT_VERIFIED |
| `migration_source` | مسیر migration و نام constraint/index واقعی |
| `nullable_policy` | REQUIRED / OPTIONAL_WITH_DOMAIN_RULE / LEGACY_ONLY / UNKNOWN |
| `delete_update_policy` | رفتار واقعی onDelete/onUpdate، نه فرض مطلوب |
| `enforcement_layer` | DB_AND_PRISMA / DB_ONLY / PRISMA_ONLY / SERVICE_ONLY / NONE / UNKNOWN |
| `legacy_evidence` | VERIFIED / AMBIGUOUS / ORPHAN / GLOBAL_CANDIDATE / UNASSIGNED |
| `remediation`, `rollout_phase` | اقدام و مرحلهٔ امن اصلاح |
| `test_ids`, `owner_decision` | آزمون و تصمیم باز مالک محصول |

قالب تبادلی پیشنهادی برای خروجی بعدی CSV/JSON است؛ این بخش قرارداد داده را تعریف می‌کند، نه فایل جدید یا registry اجرایی. هر relation field باید یک ردیف مستقل داشته باشد؛ یک FK مرکب فقط یک ردیف با tuple مرتب‌شده است. یک constraint ممکن است هم‌زمان چند ردیف relation را پوشش دهد و باید با شناسهٔ constraint مشترک پیوند بخورد.

### 11.56.2 — طبقه‌بندی و پوشش مدل‌ها

طبقه‌بندی زیر **پیشنهاد اولیه بر اساس schema فعلی** است و تصمیم نهایی Global/Tenant محسوب نمی‌شود:

| کلاس | مدل‌ها/دامنه‌های فعلی | وضعیت و نکته |
|---|---|---|
| TENANT | Shop-owned: Order, Reservation, Shift, MenuItem, Warehouse, Ingredient, Stock, StockMovementLog, InventoryDeduction*, ChartOfAccount, JournalVoucher, LedgerEntry, Branch, FiscalYear, FiscalPeriod, VoucherSequence, ShopAccounting*, FinancialAccount, Payment*, Refund*, Settlement*, TreasuryMovement, SalesReturn*, DeliveryConfig, Supplier/PurchaseInvoice*, Customer/LoyaltyTransaction, Review | بسیاری shopId دارند؛ nullable یا relationهای ID-only مانع enforcement کامل‌اند. |
| GLOBAL candidate | User, Session, UnitOfMeasure, Category, SiteSetting | نیازمند تصویب مالکیت؛ global بودن UnitOfMeasure/Category در دامنهٔ عملیاتی باید صریح شود. |
| PLATFORM candidate | LoginAudit, SupportTicket, TicketReply, ContestEntry, Rating, VipSubscription, Coupon, CouponRedemption | بعضی ممکن است دادهٔ مشتری/Shop باشند؛ platform بودن از نام مدل نتیجه نمی‌شود. |
| POLYMORPHIC | AuditLog(entityType,entityId), DomainEvent(eventName,payload), Rating(targetType,targetId), TreasuryMovement(referenceType,referenceId), JournalVoucher(sourceType,sourceId) | FK عادی ندارد؛ allow-list، tenant attribution و resolver امن لازم است. |
| TRANSITIONAL / UNRESOLVED | Product, ProductVariant, Recipe, RecipeIngredient, RecipeRevision*, Customer, Supplier, Shop.owner/ User.shops implicit relation, Shift, Reservation, Order | nullable shopId، هویت shared، رابطهٔ ID-only یا membership implicit؛ تا تصمیم و evidence قطعی نشود backfill ممنوع. |

**فهرست رابطه‌های Prisma که باید در registry ردیف شوند (بر اساس relation fields موجود در schema):**

- Order: branch(shopId,branchId)→Branch(shopId,id)، customerId→Customer، shiftId→Shift؛ OrderItem: orderId→Order، menuItemId→MenuItem، productVariantId→ProductVariant.
- Reservation: shopId→Shop؛ Shift: shopId→Shop.
- Session: userId→User؛ Shop: ownerId→User و User.shops↔Shop implicit many-to-many.
- Product: categoryId→Category؛ ProductVariant: productId→Product؛ MenuItem: shopId→Shop؛ Recipe: menuItemId→MenuItem و currentRevisionId→RecipeRevision (named relation).
- Warehouse: (shopId,branchId)→Branch؛ Ingredient: unitOfMeasureId→UnitOfMeasure؛ Stock: ingredientId→Ingredient و warehouseId→Warehouse؛ StockMovementLog: ingredientId→Ingredient و warehouseId→Warehouse. sourceWarehouseId در schema scalar است و relation field ندارد.
- InventoryDeduction: orderItemId→OrderItem و recipeRevisionId→RecipeRevision؛ InventoryDeductionLine: deductionId→InventoryDeduction، revisionIngredientId→RecipeRevisionIngredient و ingredientId→Ingredient.
- RecipeIngredient: recipeId→Recipe، ingredientId→Ingredient، variantId→ProductVariant؛ RecipeRevision: recipeId→Recipe؛ RecipeRevisionIngredient: revisionId→RecipeRevision و ingredientId→Ingredient.
- ChartOfAccount: shopId→Shop و parentId→ChartOfAccount (self relation)؛ JournalVoucher: shopId→Shop، branch tuple→Branch، fiscalPeriodId→FiscalPeriod، reversalOfId→JournalVoucher (self relation)؛ LedgerEntry: voucherId→JournalVoucher و accountId→ChartOfAccount.
- ShopAccountingSettings: shopId→Shop؛ ShopAccountingAccountMapping: shopId→Shop و chartOfAccountId→ChartOfAccount؛ Branch/FiscalYear/FiscalPeriod/VoucherSequence: روابط Shop و FiscalYear/FiscalPeriod باید با tupleهای مرکب بازبینی شوند.
- FinancialAccount: shopId→Shop و chartOfAccountId→ChartOfAccount؛ Payment: shopId→Shop و financialAccountId→FinancialAccount؛ PaymentAttempt: paymentId→Payment؛ PaymentAllocation: paymentId→Payment و orderId→Order؛ Refund: paymentId→Payment؛ RefundAllocation: refundId→Refund و paymentAllocationId→PaymentAllocation.
- SalesReturn: shopId→Shop و (shopId,orderId)→Order؛ SalesReturnLine: (shopId,salesReturnId,orderId)→SalesReturn و (orderId,orderItemId)→OrderItem.
- Settlement: shopId→Shop و financialAccountId→FinancialAccount؛ SettlementLine: settlementId→Settlement، paymentId→Payment، refundId→Refund؛ TreasuryMovement: shopId→Shop و دو رابطهٔ نام‌دار from/to به FinancialAccount.
- Supplier: shopId→Shop؛ PurchaseInvoice: supplierId→Supplier و warehouseId→Warehouse؛ PurchaseInvoiceItem: purchaseInvoiceId→PurchaseInvoice، ingredientId→Ingredient، warehouseId→Warehouse.
- Customer: shopId→Shop؛ LoyaltyTransaction: customerId→Customer؛ Review: shopId→Shop، customerId→Customer، productId→Product؛ DeliveryConfig: shopId→Shop؛ VipSubscription: customerId→Customer؛ CouponRedemption: couponId→Coupon؛ TicketReply: ticketId→SupportTicket.

این inventory از relation annotationهای Prisma استخراج شده، اما هنوز با introspection دیتابیس و کل تاریخچهٔ migration تطبیق نهایی نشده است. رابطه‌های implicit و scalarهای شبیه FK نیز باید در registry به‌عنوان رابطهٔ بدون enforcement صریح ثبت شوند؛ نبود `@relation` نباید به‌معنی نبود وابستگی دامنه‌ای تلقی شود.

### 11.56.3 — نمونهٔ ردیف‌های registry و gapهای اثبات‌شده در schema

| ID | Source → Target | کلاس | Prisma / DB مشاهده‌شده | نتیجه |
|---|---|---|---|---|
| REL-Stock-Ingredient | Stock(ingredientId)→Ingredient(id) | TENANT | Prisma ID-only؛ composite same-Shop در annotation دیده نمی‌شود | SERVICE_ONLY/UNKNOWN؛ P0 |
| REL-Stock-Warehouse | Stock(warehouseId)→Warehouse(id) | TENANT | Prisma ID-only | SERVICE_ONLY/UNKNOWN؛ P0 |
| REL-Warehouse-Branch | Warehouse(shopId,branchId)→Branch(shopId,id) | TENANT | Prisma composite؛ migration دارای FK مرکب | DB_AND_PRISMA برای این tuple |
| REL-Order-Branch | Order(shopId,branchId)→Branch(shopId,id) | TENANT | Prisma composite؛ migration دارای FK مرکب | DB_AND_PRISMA؛ nullable branch policy باز |
| REL-JV-Branch | JournalVoucher(shopId,branchId)→Branch(shopId,id) | TENANT | Prisma composite؛ migration دارای FK مرکب | DB_AND_PRISMA؛ shopId و branchId nullable باقی‌اند |
| REL-PaymentAllocation-Order | PaymentAllocation(shopId,orderId)→Order(shopId,id) | TENANT | Prisma composite؛ migration پرداخت‌ها باید برای constraint name/action دقیق تکمیل تطبیق شود | PARTIAL/VERIFY |
| REL-SalesReturn-Order | SalesReturn(shopId,orderId)→Order(shopId,id) | TENANT | Prisma composite؛ migration `SalesReturn_shopId_orderId_fkey` | DB_AND_PRISMA |
| REL-LedgerEntry-Account | LedgerEntry(accountId)→ChartOfAccount(id) | TENANT | Prisma ID-only؛ shopId در LedgerEntry وجود ندارد | SERVICE_ONLY/UNKNOWN؛ P0 |
| REL-LedgerEntry-Voucher | LedgerEntry(voucherId)→JournalVoucher(id) | TENANT | Prisma ID-only؛ shopId در LedgerEntry وجود ندارد | SERVICE_ONLY/UNKNOWN؛ P0 |
| REL-PurchaseInvoice-Supplier | PurchaseInvoice(supplierId)→Supplier(id) | UNRESOLVED | Supplier.shopId nullable؛ PurchaseInvoice فاقد shopId | نیازمند تصمیم و مدل profile |
| REL-PurchaseInvoice-Warehouse | PurchaseInvoice(warehouseId)→Warehouse(id) | TENANT | Prisma ID-only؛ فاکتور tenant key ندارد | بدون same-Shop DB proof |
| REL-Order-Customer | Order(customerId)→Customer(id) | UNRESOLVED | Customer.shopId nullable؛ relation ID-only | shared identity/profile decision |
| REL-AuditLog-Target | AuditLog(entityType,entityId) | POLYMORPHIC | scalar pair؛ FK ندارد | allow-list + tenant-aware resolver |
| REL-DomainEvent-Target | DomainEvent(payload) | POLYMORPHIC | JSON payload؛ target schema نامشخص | versioned event contract و retention |

### 11.56.4 — Migration/constraint parity: یافته‌های قابل اتکا و حدودها

1. `constraint.sql` در root، extension `btree_gist` و exclusion constraint با نام `reservation_overlap_exclude` روی Reservation(tableId, tsrange(startTime,endTime)) دارد؛ شرط status برابر PENDING/CONFIRMED است. این قید خارج از schema Prisma است و tenant scope در exclusion key آن دیده نمی‌شود؛ اثر هم‌پوشانی بین Shopها و نیاز به shopId/table identity باید جداگانه بررسی شود. اجرای آن از مسیر migration history نیز باید اثبات شود.
2. migration پرداخت `20261214060000_payments_foundation` CHECKهای amount/currency/idempotency، Settlement amount arithmetic و one-source check، TreasuryMovement shape check و partial unique indexها را ایجاد می‌کند. این‌ها به‌عنوان DB-only constraints در registry ثبت شوند؛ schema Prisma برای بسیاری از CHECKها representation ندارد.
3. migration SalesReturn، composite FKهای Shop→Order و SalesReturnLine→SalesReturn/OrderItem و unique tuples را اضافه می‌کند؛ نمونهٔ مثبت DB/Prisma parity است.
4. migrationهای Warehouse/Order/JournalVoucher branch composite FKها را با ON DELETE RESTRICT و ON UPDATE CASCADE اضافه می‌کنند؛ در schema relationهای مرکب متناظر دیده شدند.
5. این بررسی، فهرست کامل همهٔ FK/unique/check/indexها در 23 migration نیست. قبل از ادعای parity، هر migration باید line-by-line parse شود و constraint name، columns، referenced columns، actions، predicate و source migration ثبت گردد. `constraint.sql` نیز تا وقتی در deploy/migration pipeline اثبات نشده، خارج از migration history و یک ریسک عملیاتی است.

### 11.56.5 — قرارداد diagnosticهای read-only

تمام queryهای آینده فقط روی replica/snapshot یا محیط کنترل‌شده اجرا شوند؛ کاربر DB باید SELECT-only باشد. queryها نباید temp table، function، DDL، UPDATE یا backfill اجرا کنند. قبل از اجرا، schema version و search_path ثبت شود. هر خروجی باید `query_id`, `snapshot_id`, `executed_at`, `row_count`, `sample_ids`, `severity` و `query_version` داشته باشد. نمونه‌ها محدود و قابل redaction باشند.

| Query ID | دامنه و روش تشخیص (همه SELECT-only) | خروجی لازم | شدت / اقدام |
|---|---|---|---|
| DIAG-01 | Shop rootها: Shop.idهای نامعتبر برای Shop-owned rowها؛ شمارش رکوردهای دارای shopId NULL در هر جدول با ستون واقعی shopId | table, null_count, orphan_count, sample ids | P0 برای جدول‌هایی که tenant key باید اجباری باشد؛ quarantine |
| DIAG-02 | duplicate parent tupleها: GROUP BY روی target tupleهای registry مانند (shopId,id)، (shopId,code)، (shopId,fiscalYearId,periodNo) | tuple,count,ids | P0؛ توقف migration تا حل |
| DIAG-03 | orphan FK: LEFT JOIN از هر source به target با همان tuple دقیق FK | source table/id, missing target tuple | P0 برای FK اجباری؛ عدم حدس در backfill |
| DIAG-04 | cross-Shop relation: join بر id و مقایسه source.shopId با target.shopId در Stock/Ingredient/Warehouse، Order/Customer/Shift، PaymentAllocation/Order و Ledger | source_shop,target_shop,source_id,target_id | بحرانی؛ هیچ cross-Shop قابل قبول نیست |
| DIAG-05 | nullable tenant keys: شمارش NULL و non-NULL به تفکیک مدل، وضعیت و بازه زمانی | table,null_count,total_count,created range | P0/P1 طبق policy؛ null legacy فقط quarantine |
| DIAG-06 | duplicate target key (shopId,id): برای هر مدل tenant-owned که tuple target لازم دارد | shopId,id,count | P0؛ constraint قابل افزودن نیست |
| DIAG-07 | PurchaseInvoice بدون shopId (ستون فعلاً در Prisma نیست): مالکیت را فقط از Supplier/Warehouse evidence گزارش کن؛ query نباید ستون غایب فرض کند | invoice id, supplierId, warehouseId, evidence conflicts | P0؛ عدم تعیین خودکار shop |
| DIAG-08 | LedgerEntry shop mismatch: از JournalVoucher.shopId و ChartOfAccount.shopId استخراج؛ accountهای global/null را جدا از mismatch واقعی گزارش کن | voucher shop, account shop, entry id | بحرانی؛ posted ledger را تغییر نده |
| DIAG-09 | Stock/Warehouse/Ingredient: برای هر Stock، Shopهای Ingredient و Warehouse را مقایسه؛ Stock.shopId باید با هر دو برابر باشد | stock id, three shop ids | بحرانی؛ توقف |
| DIAG-10 | Order/Customer/Reservation: Order.shopId با Customer.shopId و Shift.shopId؛ Reservation.shopId با Customer.shopId و مالک واقعی Table پس از تعیین مدل Table | ids و scope mismatch | P0؛ Reservation فعلی tableId به‌تنهایی owner قابل اثبات نیست |
| DIAG-11 | SQL-only vs Prisma parity: فهرست constraintهای catalog با migration registry مقایسه شود؛ ابتدا صرفاً report | constraint name, definition, source migration, prisma coverage | P0 اگر FK حیاتی غایب؛ بازبینی drift |
| DIAG-12 | Membership/branch/warehouse grants: schema فعلی ShopMembership و MembershipBranchGrant/MembershipWarehouseGrant ندارد؛ گزارش به‌صورت NOT_PRESENT در schema registry، نه query به جدول ناموجود | model presence, legacy User.warehouseIds usage | P1؛ طراحی بعد از تصمیم محصول |
| DIAG-13 | invoiceNumber duplicate scope: PurchaseInvoice.invoiceNumber global uniqueness ندارد و @@unique نیز دیده نشد؛ GROUP BY invoiceNumber و سپس (shop candidate,invoiceNumber) با evidence فقط | duplicate groups, supplier/warehouse conflicts | P1؛ تعیین issuer/scope پیش از افزودن unique |
| DIAG-14 | branchless policy: count Order.branchId IS NULL و JournalVoucher.branchId IS NULL؛ تفکیک shopId NULL از branchId NULL | table, shop_null_count, branch_null_count | P1؛ branchless صرفاً طبق policy |
| DIAG-15 | polymorphic orphan: AuditLog.entityType/entityId، Rating.targetType/targetId، JournalVoucher.sourceType/sourceId، TreasuryMovement.referenceType/referenceId و DomainEvent payload؛ resolve فقط برای typeهای allow-list شده | unresolved type, missing target, shop attribution | P1؛ unknown type quarantine/report |

### 11.56.6 — SQL templateهای مرجع (نام‌ها مطابق schema فعلی)

این‌ها الگوهای query هستند، نه queryهای اجراشده. برای هر مدل/رابطه باید نسخهٔ registry-specific تولید شود؛ نمونه‌ها به‌عمد SELECT-only هستند:

```sql
-- DIAG-09: cross-Shop stock references
SELECT s.id AS stock_id, s."shopId" AS stock_shop,
       i."shopId" AS ingredient_shop, w."shopId" AS warehouse_shop
FROM "Stock" s
LEFT JOIN "Ingredient" i ON i.id = s."ingredientId"
LEFT JOIN "Warehouse" w ON w.id = s."warehouseId"
WHERE i.id IS NULL OR w.id IS NULL
   OR s."shopId" IS DISTINCT FROM i."shopId"
   OR s."shopId" IS DISTINCT FROM w."shopId";

-- DIAG-08: LedgerEntry tenant mismatch (NULL/global candidates separate)
SELECT le.id, jv."shopId" AS voucher_shop, coa."shopId" AS account_shop
FROM "LedgerEntry" le
JOIN "JournalVoucher" jv ON jv.id = le."voucherId"
JOIN "ChartOfAccount" coa ON coa.id = le."accountId"
WHERE jv."shopId" IS DISTINCT FROM coa."shopId";

-- DIAG-10: Order relations
SELECT o.id, o."shopId", c."shopId" AS customer_shop, sh."shopId" AS shift_shop
FROM "Order" o
LEFT JOIN "Customer" c ON c.id = o."customerId"
LEFT JOIN "Shift" sh ON sh.id = o."shiftId"
WHERE (o."customerId" IS NOT NULL AND
       (c.id IS NULL OR o."shopId" IS DISTINCT FROM c."shopId"))
   OR (o."shiftId" IS NOT NULL AND
       (sh.id IS NULL OR o."shopId" IS DISTINCT FROM sh."shopId"));

-- DIAG-13: invoice number duplicates (no assumed shopId column)
SELECT "invoiceNumber", COUNT(*) AS row_count,
       array_agg(id ORDER BY id) AS invoice_ids
FROM "PurchaseInvoice"
GROUP BY "invoiceNumber"
HAVING COUNT(*) > 1;

-- DIAG-14: nullable branch policy counts
SELECT 'Order' AS model, COUNT(*) FILTER (WHERE "shopId" IS NULL) AS null_shop,
       COUNT(*) FILTER (WHERE "branchId" IS NULL) AS null_branch
FROM "Order"
UNION ALL
SELECT 'JournalVoucher', COUNT(*) FILTER (WHERE "shopId" IS NULL),
       COUNT(*) FILTER (WHERE "branchId" IS NULL)
FROM "JournalVoucher";
```

برای DIAG-01/03/05/06 queryهای تولیدی باید از registry ساخته شوند تا ستون فرضی وارد نشود؛ به‌خصوص PurchaseInvoice فعلاً shopId ندارد، و برای Reservation هنوز مدل Table/owner relation در schema وجود ندارد. هیچ dynamic SQL یا اسم جدول برگرفته از ورودی کاربر مجاز نیست.

### 11.56.7 — اولویت اصلاح بر اساس شواهد schema

- **P0:** Stock→Ingredient/Warehouse؛ LedgerEntry→Voucher/Account؛ Order→Customer/Shift؛ PurchaseInvoice→Supplier/Warehouse؛ Payment/Settlement composite parity؛ Reservation table/customer ownership؛ tenant roots با nullable shopId.
- **P1:** Supplier/Customer identity decision؛ invoiceNumber scope؛ AuditLog/DomainEvent attribution؛ polymorphic allow-list؛ branchless policy؛ Shop owner و implicit User.shops به membership صریح.
- **P2:** Global template classification برای Category/UnitOfMeasure/Coupon و shared catalog؛ Retention و archive lifecycle برای Support/Rating/Contest.
- هیچ P0 با service check تنها بسته تلقی نمی‌شود؛ exception فقط با risk acceptance مکتوب مالک محصول و تاریخ انقضا قابل ثبت است.

### 11.56.8 — معیار تکمیل و چک‌لیست

- [x] تعداد 61 مدل، 26 enum و 88 relation annotation از schema snapshot استخراج شد.
- [x] تمام 61 مدل در طبقه‌بندی اولیهٔ مالکیت لحاظ شدند؛ موارد unresolved صریحاً علامت خوردند.
- [x] relation fieldهای موجود در Prisma در inventory گروه‌بندی شدند؛ scalar pseudo-FK و implicit many-to-many نیز ثبت شدند.
- [x] 15 diagnostic scope و معیار خروجی/شدت تعریف شد؛ پنج SQL template نمونه صرفاً read-only ثبت شد.
- [x] constraint.sql، payment foundation، SalesReturn و سه migration Branch assignment بررسی شدند.
- [ ] تمام 23 migration.sql و تمام SQL constraintها line-by-line استخراج و به registry نگاشت شوند.
- [ ] تمام @@id/@id/@@unique/@unique/@@index و relation actions با catalog دیتابیس واقعی تطبیق داده شوند.
- [ ] migration history و deploy pipeline ثابت کند constraint.sql واقعاً کجا اجرا می‌شود.
- [ ] registry machine-readable نهایی با 100% relation/constraint coverage ساخته و بازبینی شود.
- [ ] diagnosticهای SELECT-only روی snapshot واقعی اجرا و counts/checksum ثبت شوند.
- [ ] تصمیم‌های Supplier/Customer/global catalog/branchless/retention توسط مالک محصول تصویب شوند.
- [ ] هیچ orphan/cross-Shop برای روابط اجباری باقی نماند؛ ابهام‌ها quarantine شوند.
- [ ] طراحی migrationهای کوچک P0 پس از تکمیل registry و sign-off آغاز شود.

**نتیجه:** ساختار Prisma به اندازه‌ای روشن است که می‌توان خطرهای اصلی را به relationهای مشخص پیوند داد، اما هنوز نمی‌توان ادعا کرد تمام constraintهای SQL و Prisma با هم parity دارند یا دادهٔ واقعی پاک است. گام بعدی 11.57 باید «Migration-to-schema constraint parity ledger» باشد: بازبینی کامل 23 migration، ثبت تمام FK/unique/check/exclusion/indexها و تعیین وضعیت هر قید در Prisma، SQL و deploy path. همچنان هیچ migration یا diagnostic روی دیتابیس اجرا نمی‌شود.

**محدودهٔ تغییر:** فقط همین roadmap به‌روزرسانی می‌شود؛ schema، migration، router، service، worker، test، seed و UI بدون تغییر باقی می‌مانند. Phase 00 باز است و PR تا اجازهٔ صریح مالک محصول Draft و unmerged می‌ماند.


## 11.57 — Migration-to-schema constraint parity ledger

**مبنای بررسی:** commit ورودی `9a9faa04516a4a2dc62a26d3c9a2baf5dc79ce8e` و شاخه `docs/accounting-phase-1-audit`. تمام 24 فایل `packages/database/prisma/migrations/*/migration.sql` موجود در tree به‌صورت مستقیم خوانده و DDL/DML و تغییرات constraint/index استخراج شد؛ فایل مستقل root به نام `constraint.sql` نیز جداگانه بررسی شد. Prisma schema با SHA `92095b24798f6bc15e6ca51f8b305462df602a66` مبنای مقایسه بود. این بررسی static source-level است؛ PostgreSQL catalog زنده، ترتیب deploy واقعی، وضعیت migration history در محیط اجرا و رفتار constraintهای نصب‌شده قابل مشاهده نبود.

### 11.57.1 — اصلاحیهٔ ضروری برای 11.56

در 11.56 گفته شده بود برای `PurchaseInvoice.invoiceNumber` قید unique در schema دیده نشده است. این عبارت نادرست بود و اصلاح می‌شود:

- مدل Prisma دارای `invoiceNumber String @unique` است.
- migration اولیه شاخص `PurchaseInvoice_invoiceNumber_key` را به‌صورت unique سراسری ایجاد می‌کند.
- بنابراین DIAG-13 باید **تأیید سلامت قید unique و شناسایی conflictهای قبل از migration/در importهای بیرونی** باشد، نه فرض فقدان unique در دیتابیس. scope فعلی global است؛ تبدیل آن به (shopId, invoiceNumber) نیازمند تصمیم محصول و migration مستقل است.
- همچنین migration اولیه برای `JournalVoucher.voucherNo` شاخص unique سراسری ایجاد می‌کند و Prisma نیز `voucherNo @unique` دارد. uniqueهای جدید (shopId, fiscalPeriodId, seriesCode, sequenceNumber) جایگزین آن قید global نشده‌اند.
- شمار migrationها در 11.56 به‌صورت «23 migration» توصیف شده بود؛ tree واقعی **24 migration.sql** به‌علاوهٔ فایل مستقل root یعنی `constraint.sql` دارد. اینجا عدد صحیح ثبت شد.

### 11.57.2 — فهرست کامل migrationهای موجود در snapshot

| ترتیب | Migration | تغییرات شاخص و نوع قیود |
|---:|---|---|
| 01 | `20260914035837_init` | ساخت مدل‌های اولیه، enumها، PKها، unique/indexها و FKهای اولیه؛ تعدادی tenant FK nullable و ID-only هستند. |
| 02 | `20260914035955_reservation_overlap_constraint` | extension `btree_gist` و exclusion برای رزروهای PENDING/CONFIRMED روی tableId و بازه زمان. |
| 03 | `20261214050000_accounting_foundation` | مدل‌های ShopAccountingSettings/Branch/FiscalYear/FiscalPeriod/VoucherSequence؛ uniqueهای مرکب و FK مرکب FiscalPeriod/VoucherSequence؛ exclusion بازه سال/دوره؛ CHECK تاریخ و sequence. |
| 04 | `20261214060000_payments_foundation` | مدل‌های مالی/پرداخت؛ CHECK مبلغ، ارز، idempotency، Settlement arithmetic، exactly-one source؛ partial uniqueها و FKهای مرکب tenant برای چند رابطه. |
| 05 | `20261214070000_financial_accounts_management` | Permissionهای مدیریت حساب مالی و partial unique برای یک default فعال در هر نوع/ارز. |
| 06 | `20261214100000_order_currency_guard` | ستون nullable `Order.currencyCode` و CHECK الگوی ISO سه‌حرفی. |
| 07 | `20261215010000_shop_amount_unit_setting` | enum `AmountUnit(RIAL,TOMAN)` و فیلد تنظیم واحد Shop. |
| 08 | `20261215020000_explicit_menu_and_order_amount_unit` | ستون‌های nullable واحد قیمت MenuItem و مبلغ Order؛ حفظ NULL برای legacy. |
| 09 | `20261215030000_shift_amount_unit` | ستون nullable واحد مبلغ Shift؛ حفظ ابهام سوابق قدیمی. |
| 10 | `20261215040000_payment_amount_unit` | واحد مبلغ Payment/PaymentAllocation/Refund/TreasuryMovement، nullable. |
| 11 | `20261215050000_journal_voucher_amount_unit` | واحد مبلغ JournalVoucher، nullable. |
| 12 | `20261215060000_refund_order_allocations` | RefundAllocation با CHECK مبلغ مثبت، unique مرکب و FKهای مرکب به Refund و PaymentAllocation. |
| 13 | `20261216010000_shop_accounting_account_mappings` | ShopAccountingAccountMapping، uniqueهای Shop/role و Shop/id و FK مرکب به ChartOfAccount. |
| 14 | `20261216020000_sales_returns` | SalesReturn/SalesReturnLine؛ FKهای مرکب Shop→Order و return/order item؛ uniqueهای مرکب. |
| 15 | `20261216030000_order_item_tax_snapshots` | ستون‌های nullable snapshot مالیات و مبلغ در OrderItem؛ بدون backfill ساختگی. |
| 16 | `20261216040000_sales_return_receipts` | فیلدهای دریافت فیزیکی SalesReturn و index وضعیت/زمان دریافت. |
| 17 | `20261217010000_order_item_catalog_identity` | MenuItem/ProductVariant identity اختیاری برای OrderItem با FK و index. |
| 18 | `20261217020000_immutable_recipe_revisions` | RecipeRevision/Ingredient و FK/uniqueهای revision؛ Recipe.currentRevisionId. |
| 19 | `20261217030000_inventory_deduction_idempotency` | InventoryDeduction و unique orderItemId؛ FK به OrderItem. |
| 20 | `20261217040000_inventory_deduction_snapshots` | Recipe/ingredient snapshots و FKهای InventoryDeductionLine. |
| 21 | `20261217050000_immutable_inventory_deduction_snapshots` | تابع و triggerهای BEFORE UPDATE OR DELETE برای InventoryDeduction و InventoryDeductionLine. |
| 22 | `20261217060000_warehouse_branch_assignment` | Warehouse(shopId,branchId)→Branch(shopId,id) composite FK. |
| 23 | `20261217070000_order_branch_assignment` | Order(shopId,branchId)→Branch(shopId,id) composite FK. |
| 24 | `20261217080000_journal_voucher_branch` | JournalVoucher(shopId,branchId)→Branch(shopId,id) composite FK. |

**فایل خارج از پوشه migration:** `constraint.sql` نیز exclusion constraint رزرو را ایجاد/بازسازی می‌کند. این فایل با migration شماره 02 هم‌پوشانی دارد. تا وقتی deploy scripts، migration runner و محیط‌های هدف بررسی نشوند، نباید فرض کرد این فایل اجرا می‌شود یا می‌توان آن را حذف کرد. اجرای دوبارهٔ تعریف قید با `DROP CONSTRAINT IF EXISTS` و سپس ADD در یک مسیر deploy جداگانه ممکن است روی محیط‌هایی که migration را اجرا کرده‌اند اثر عملیاتی داشته باشد؛ مالکیت deploy باید روشن شود.

### 11.57.3 — طبقه‌بندی parity: الگوهای واقعی

| حوزه | وضعیت Prisma در برابر SQL | تفسیر / اقدام |
|---|---|---|
| Primary keys و بیشتر uniqueهای پایه | عموماً Prisma و migration اولیه همسو | catalog واقعی و نام دقیق indexها در محیط نصب‌شده هنوز لازم است. |
| Branch / Order / JournalVoucher | composite relation در Prisma و composite FK در migration | الگوی صحیح tenant-bound؛ nullable بودن shopId/branchId همچنان policy جداگانه می‌خواهد. |
| FiscalPeriod → FiscalYear و VoucherSequence → FiscalPeriod | composite relation و FK مرکب | الگوی مثبت؛ CHECK و exclusionهای تاریخ، DB-only هستند. |
| PaymentAttempt → Payment و Refund → Payment | composite tenant relation در Prisma و SQL | parity مطلوب برای این روابط. |
| RefundAllocation → Refund/PaymentAllocation | composite relations و FKهای SQL | parity مطلوب؛ مقادیر nullable و uniqueness باید با business lifecycle آزمون شوند. |
| SalesReturn → Order و SalesReturnLine → SalesReturn/OrderItem | composite relation و SQL | parity مطلوب؛ OrderItem tuple unique در migration ایجاد شده است. |
| FinancialAccount → ChartOfAccount | Prisma relation فقط با chartOfAccountId؛ SQL علاوه بر FK ID-only، FK مرکب (shopId,chartOfAccountId)→ChartOfAccount(shopId,id) دارد | DB قوی‌تر از Prisma declaration؛ ثبت explicit DB-only invariant و بازنگری schema mapping لازم است. |
| Payment → FinancialAccount | Prisma ID-only؛ SQL composite tenant FK علاوه بر FK ID-only دارد | DB قوی‌تر؛ parity ناقص در مدل ORM. |
| PaymentAllocation → Order | Prisma ID-only؛ SQL composite (shopId,orderId)→Order(shopId,id) دارد | DB قوی‌تر؛ اصلاح مدل یا مستندسازی intentional DB-only. |
| Settlement → FinancialAccount | Prisma ID-only؛ SQL composite tenant FK اضافه دارد | DB قوی‌تر؛ parity ناقص در Prisma declaration. |
| SettlementLine → Settlement/Payment/Refund | Prisma روابط ID-only؛ SQL composite (shopId,foreignId) برای هر سه مرجع اضافه دارد | DB قوی‌تر؛ سه ردیف parity gap مستقل. |
| TreasuryMovement → from/to FinancialAccount | Prisma روابط named و ID-only؛ SQL composite tenant FK برای هر دو طرف اضافه دارد | DB قوی‌تر؛ دو ردیف parity gap مستقل. |
| ShopAccountingAccountMapping → ChartOfAccount | migration composite FK دارد؛ relation fields در Prisma باید با tuple دقیق و نام constraint تطبیق نهایی شود | parity نیازمند بازبینی دقیق relation declaration و referential actions. |
| Stock → Ingredient/Warehouse | Prisma ID-only و migration اولیه FK ID-only؛ composite tenant FK مشاهده نشد | خطر cross-Shop در DB؛ P0. |
| LedgerEntry → JournalVoucher/ChartOfAccount | Prisma ID-only و migration اولیه FK ID-only؛ LedgerEntry فاقد shopId | خطر cross-Shop؛ P0. |
| PurchaseInvoice → Supplier/Warehouse | Prisma ID-only؛ invoice فاقد shopId؛ migration اولیه FK ID-only | tenant ownership در DB قابل اثبات نیست؛ P0. |
| Order → Customer/Shift | Prisma ID-only؛ migration اولیه ID-only؛ Order.shopId nullable | cross-Shop link در سطح DB مسدود نشده؛ P0. |
| Reservation overlap | SQL exclusion در migration؛ در Prisma schema relation/index معادل ندارد | DB-only. exclusion فعلی tableId را بدون shopId مقایسه می‌کند؛ uniqueness جهانی table identity یا نیاز به افزودن tenant key باید تصمیم‌گیری شود. |
| InventoryDeduction و snapshotها | Prisma و migration FK/uniqueهای ID-only هم‌راستا؛ trigger append-only فقط در SQL | trigger immutability DB-only؛ باید deployment و trigger coverage حفظ شود. |
| CHECKهای مالی/واحد | عمدتاً SQL-only در برابر Prisma | این موضوع به‌خودی‌خود نقص نیست، ولی registry و integration tests باید آن‌ها را پوشش دهند. |

### 11.57.4 — فهرست قیود DB-only و triggerها

**CHECKهای مالی و داده‌ای** که باید در registry به نام دقیق ثبت شوند:

- FinancialAccount: `FinancialAccount_code_check`, `FinancialAccount_currency_check`.
- Payment: `Payment_amount_check`, `Payment_currency_check`, `Payment_idempotency_check`.
- PaymentAttempt: `PaymentAttempt_attemptNo_check`.
- PaymentAllocation: `PaymentAllocation_amount_check`.
- Refund: `Refund_amount_check`, `Refund_currency_check`, `Refund_reason_check`, `Refund_idempotency_check`.
- Settlement: `Settlement_amounts_check`, `Settlement_currency_check`, `Settlement_external_id_check`.
- SettlementLine: `SettlementLine_one_source_check`, `SettlementLine_amounts_check`.
- TreasuryMovement: `TreasuryMovement_amount_check`, `TreasuryMovement_currency_check`, `TreasuryMovement_idempotency_check`, `TreasuryMovement_shape_check`.
- RefundAllocation: `RefundAllocation_amount_check`.
- Branch/FiscalYear/FiscalPeriod/VoucherSequence/JournalVoucher/ShopAccountingSettings: code non-empty، date range، periodNo، lastNumber، seriesCode، sequenceNumber و fiscal calendar range checks.
- Order: `Order_currencyCode_check`.
- reservation overlap: `reservation_overlap_exclude`.
- FiscalYear/FiscalPeriod: `FiscalYear_no_overlap_excl` و `FiscalPeriod_no_overlap_excl`.

**Unique/indexهای مهم SQL:**

- partial unique برای `FinancialAccount_one_active_default_per_kind_currency`.
- Payment provider/externalReference با شرط non-NULL؛ PaymentAttempt provider/providerReference؛ Refund providerReference.
- uniqueهای idempotency و composite shop scope در Payment، Refund، Settlement، TreasuryMovement، RefundAllocation.
- uniqueهای شماره/دوره سند در JournalVoucher؛ global unique `voucherNo` همچنان برقرار است.
- global unique `PurchaseInvoice.invoiceNumber`.
- InventoryDeduction.orderItemId unique؛ Recipe.currentRevisionId unique؛ RecipeRevision(recipeId,revisionNumber)؛ RecipeRevisionIngredient(revisionId,ingredientId)؛ InventoryDeductionLine(deductionId,ingredientId).

**Trigger/Function:** migration 21 تابع `reject_inventory_deduction_mutation()` و دو trigger برای منع UPDATE/DELETE روی InventoryDeduction و InventoryDeductionLine ایجاد می‌کند. این قاعده در Prisma schema قابل بیان نیست؛ هر بازسازی دیتابیس یا restore باید وجود triggerها را بررسی کند. trigger فقط update/delete را می‌بندد؛ append-only بودن INSERT و دسترسی roleها همچنان با policy دیتابیس و privilegeها کنترل می‌شود.

### 11.57.5 — نکات مهم در رفتار حذف/تغییر و nullableها

- migration اولیه روی Reservation.shopId، Shift.shopId، MenuItem.shopId، ChartOfAccount.shopId، JournalVoucher.shopId، Supplier.shopId، Customer.shopId و Review.shopId رفتار SET NULL دارد. این‌ها به معنی مجاز بودن دادهٔ بدون tenant در آینده نیستند؛ صرفاً رفتار FK فعلی است.
- Shop deletion برای بخش‌هایی مثل Branch، FiscalYear، Payment و SalesReturn با RESTRICT محدود شده؛ برای مدل‌های قدیمی‌تر policy یکسان نیست.
- Order.shopId و JournalVoucher.shopId nullable هستند؛ branchId نیز nullable است. branch NULL معادل دسترسی به تمام شعب نیست.
- ستون‌های amountUnit و بعضی snapshotهای OrderItem عمداً nullable اضافه شدند تا داده legacy با واحد نامعلوم حفظ شود؛ هیچ backfill خودکار یا تبدیل ریال/تومان از این migrations نتیجه نمی‌شود.
- RecipeRevision و InventoryDeduction snapshotها برای حفظ تاریخچه طراحی شده‌اند؛ FKها به‌تنهایی همهٔ قواعد immutability را تضمین نمی‌کنند و trigger فعلی فقط دو جدول deduction را محافظت می‌کند.
- unique سراسری PurchaseInvoice.invoiceNumber و JournalVoucher.voucherNo ممکن است برای multi-tenant نیاز به تصمیم محصول داشته باشند؛ حذف/تبدیل آن‌ها بدون گزارش duplicate و برنامهٔ migration ممنوع است.

### 11.57.6 — اولویت‌های parity و اقدامات پیشنهادی

**P0 — جلوگیری از اتصال tenantهای مختلف**
1. Stock→Ingredient/Warehouse: افزودن composite target keys/FKs پس از بررسی دادهٔ موجود؛ Stock.shopId باید با هر دو مرجع برابر باشد.
2. LedgerEntry: تعیین tenant attribution و FKهای مرکب به JournalVoucher/ChartOfAccount؛ حفظ سندهای posted و عدم تغییر دادهٔ مالی.
3. PurchaseInvoice: تعیین shopId و ownership برای Supplier/Warehouse؛ global invoiceNumber فعلی را تا تصمیم قطعی دست‌نخورده نگه‌دار.
4. Order→Customer/Shift: enforce same-Shop یا تعریف صریح Customer global identity؛ shift relation باید tenant-bound شود.
5. Payment/Settlement/Treasury: Prisma schema با SQL composite FKs هم‌راستا شود یا تفاوت DB-only به‌صورت intentional و tested ثبت گردد.
6. Reservation: مشخص کردن مالکیت Table و دامنهٔ exclusion؛ از آنجا که مدل Table در schema فعلی نیست، هیچ FK فرضی ساخته نشود.

**P1 — parity و operational reliability**
1. `constraint.sql` در deploy pipeline مشخص و از اجرای دوگانه/نامشخص خارج شود.
2. trigger immutability در CI روی PostgreSQL تست شود و در migration reset/restore حضورش assert شود.
3. CHECK و partial uniqueهای SQL-only به تست‌های integration و registry اضافه شوند.
4. ShopAccountingAccountMapping و تمام relationهای متعدد/named با relation scalar tuples و actions دقیق تطبیق داده شوند.
5. unique global شماره‌ها (invoiceNumber و voucherNo) با نیاز branch/Shop و قواعد issuer مقایسه شوند؛ تغییر scope فقط با ADR و duplicate preflight.

### 11.57.7 — آزمون‌های parity لازم

- Migration replay از دیتابیس خالی روی PostgreSQL نسخهٔ production target؛ ثبت ترتیب دقیق migrationها و موفقیت هر مرحله.
- schema drift check بین Prisma schema و catalog واقعی PostgreSQL: PK، FK columns/order، referenced tuple، delete/update actions، unique/partial predicates، CHECK، EXCLUDE، index expressions و triggers.
- دو-Shop negative tests برای هر FK مرکب؛ تلاش برای اتصال child از Shop A به parent از Shop B باید در DB fail شود.
- آزمون تمام FKهای ID-only حساس که هنوز composite ندارند، تا خطر به‌صورت صریح بازتولید و سپس پس از اصلاح بسته شود.
- آزمون nullable/legacy: مقدار NULL قدیمی حفظ شود و هیچ default حدسی برای shopId/branchId/amountUnit تولید نشود.
- آزمون unique global invoiceNumber/voucherNo و partial uniqueهای payment provider/default account.
- آزمون append-only: UPDATE/DELETE روی InventoryDeduction و InventoryDeductionLine باید با کد خطای SQLSTATE `55000` fail شود؛ سایر عملیات مجاز طبق قرارداد.
- آزمون exclusion رزرو و FiscalYear/FiscalPeriod در مرز Shop، تاریخ و وضعیت؛ مخصوصاً اطمینان از اینکه constraint رزرو ناخواسته رزروهای دو Shop را با tableId تکراری به هم مرتبط نمی‌کند.

### 11.57.8 — چک‌لیست

- [x] تمام 24 فایل migration.sql از tree snapshot خوانده شدند.
- [x] DDL/DML، مدل‌های ساخته‌شده، ALTERها، FKها، unique/indexها، CHECKها، exclusionها و triggerهای شاخص در ledger مستند شدند.
- [x] فایل مستقل root `constraint.sql` از migration شماره 02 تفکیک شد.
- [x] تفاوت‌های مهم Prisma-vs-SQL در Payment/Settlement/Treasury و مدل‌های legacy شناسایی شد.
- [x] اشتباه بخش 11.56 درباره unique نبودن PurchaseInvoice.invoiceNumber اصلاح شد.
- [ ] تمام statements به ردیف‌های machine-readable با ستون دقیق، action، predicate، migration و Prisma field تبدیل شوند.
- [ ] catalog دیتابیس زنده یا snapshot قابل اعتماد با migration ledger مقایسه شود.
- [ ] deploy scripts/CI مشخص کنند `constraint.sql` در چه محیطی اجرا می‌شود.
- [ ] schema drift test و negative cross-Shop tests اجرا و نتیجه ثبت شوند.
- [ ] تصمیم‌های محصول برای شماره‌های سراسری و روابط Customer/Supplier/Reservation تصویب شوند.

**نتیجهٔ مرحله:** اکنون تاریخچهٔ migration موجود به‌طور کامل در سطح فایل‌ها بررسی شده و نقاط parity مهم مشخص‌اند؛ اما این به معنی اثبات وضعیت دیتابیس نصب‌شده نیست. خطرهای قطعی در source-level شامل FKهای ID-only در روابط tenant-sensitive، عدم وجود tenant key در LedgerEntry/PurchaseInvoice، و DB-only بودن چند composite FK/trigger/check است. هیچ migration، schema، کد runtime یا داده‌ای تغییر نکرده است.

**گام بعدی 11.58:** طراحی «tenant constraint remediation sequence» با ماتریس preflight → data evidence → expand → backfill/quarantine → enforce → verification برای هر رابطهٔ P0، همراه با تست منفی دو-Shop؛ همچنان فقط مستندات تا زمان تصویب صریح اجرای کد.


## 11.58 — Tenant constraint remediation sequence

**مبنای بررسی:** شاخه `docs/accounting-phase-1-audit`، snapshot منتهی به `d10aa57d81eb3c5c7545bd8e10ae866185b2eb9c`. تعریف‌های فعلی مدل‌ها از `packages/database/prisma/schema.prisma` و قیود اولیه از migrationهای موجود بازبینی شدند. این بخش «طرح اجرایی و قرارداد تصمیم‌گیری» است، نه گزارش اجرای diagnostic یا مشاهده داده واقعی. هیچ اتصال به دیتابیس زنده، شمارش رکورد، backfill، DDL یا تغییر Schema انجام نشده است.

### 11.58.1 — اصول غیرقابل‌مذاکره

1. **Fail closed:** هیچ رابطه tenant-sensitive صرفاً به‌دلیل وجود ID معتبر، نام مشابه، شماره تلفن، ترتیب ایجاد یا اولین Shop کاربر معتبر تلقی نمی‌شود.
2. **No-guess backfill:** فقط منبع قطعی و قابل ممیزی مانند parentهای مستقلِ هم‌مالک، رویداد immutable دارای tenant، سند مهاجرت رسمی یا تأیید دستی ثبت‌شده با actor/time/reason/evidence مجاز است.
3. **Quarantine به‌جای اصلاح حدسی:** رکورد orphan، cross-Shop، مبهم، یا دارای tenant NULL بدون مدرک در گزارش قرنطینه می‌ماند؛ هیچ رکورد مالی/انبارداری حذف یا بی‌صدا بازنویسی نمی‌شود.
4. **Expand قبل از Enforce:** ستون/ایندکس/قید جدید ابتدا با سازگاری نسخه قبلی برنامه اضافه می‌شود؛ backfill و اعتبارسنجی جداگانه‌اند؛ NOT NULL یا حذف FK قدیمی فقط پس از اثبات معیار پذیرش و تصویب مالک انجام می‌شود.
5. **DB و Prisma باید هم‌معنا باشند:** قید مرکب SQL باید در Prisma relation نیز منعکس شود؛ صرف service-level validation جای FK دیتابیس را نمی‌گیرد.
6. **حفظ تاریخچه:** روابط مالی و اسناد ثبت‌شده به‌صورت پیش‌فرض حذف یا Set Null نمی‌شوند. سیاست اصلاح/ابطال باید صریح و audit-friendly باشد.
7. **بدون اجرای خودکار در این مرحله:** تمام مراحل زیر فقط برنامه‌اند. تغییر schema، migration، router، service، worker، seed و test نیازمند تأیید جداگانه اجرای کد است.

### 11.58.2 — وضعیت واقعی ستون‌ها و target keyها در snapshot

| رابطه | ستون‌های فعلی و nullability | وضعیت کلید مقصد / قید فعلی | نتیجه طراحی |
|---|---|---|---|
| Stock → Ingredient | Stock.shopId NOT NULL, ingredientId NOT NULL؛ Ingredient.shopId NOT NULL | هر دو مدل id PK دارند؛ Ingredient(shopId,id) unique مرکب ندارد؛ FK فعلی فقط ingredientId→id | افزودن target unique مرکب و FK مرکب لازم است. |
| Stock → Warehouse | Stock.shopId NOT NULL, warehouseId NOT NULL؛ Warehouse.shopId NOT NULL | Warehouse(shopId,id) unique مرکب ندارد؛ FK فعلی فقط warehouseId→id؛ Warehouse→Branch قید مرکب جداگانه دارد | افزودن target unique مرکب و FK مرکب لازم است. |
| LedgerEntry → JournalVoucher | LedgerEntry فاقد shopId؛ voucherId NOT NULL؛ JournalVoucher.shopId nullable | JournalVoucher(shopId,id) unique مرکب دارد؛ FK فعلی ID-only و ON DELETE CASCADE | برای اثبات tenant در هر خط دفتر، tenant key در LedgerEntry یا طرح جایگزین لازم است؛ CASCADE برای سند مالی نیازمند بازبینی مستقل است. |
| LedgerEntry → ChartOfAccount | LedgerEntry فاقد shopId؛ accountId NOT NULL؛ ChartOfAccount.shopId nullable (حساب global ممکن است) | ChartOfAccount(shopId,id) unique مرکب دارد؛ FK فعلی ID-only | global/template بودن حساب با account قابل ثبت تفکیک شود؛ هیچ حساب NULL-shop خودکار به tenant نسبت داده نشود. |
| PurchaseInvoice → Supplier | PurchaseInvoice فاقد shopId؛ supplierId NOT NULL؛ Supplier.shopId nullable | Supplier(shopId,id) unique مرکب ندارد؛ FK فعلی ID-only | تصمیم Supplier global-vs-tenant/profile پیش‌نیاز قید مرکب است. |
| PurchaseInvoice → Warehouse | PurchaseInvoice فاقد shopId؛ warehouseId NOT NULL؛ Warehouse.shopId NOT NULL | Warehouse(shopId,id) unique مرکب ندارد؛ FK فعلی ID-only | افزودن shopId به فاکتور و target unique مرکب، فقط پس از تصمیم مالکیت و شواهد. |
| Order → Customer | Order.shopId nullable؛ customerId nullable؛ Customer.shopId nullable | Customer(shopId,id) unique مرکب ندارد؛ FK فعلی ID-only با ON DELETE SET NULL | policy هویت مشترک Customer و رفتار حذف باید تصویب شود؛ SET NULL روی FK مرکب نباید shopId مشترک Order را NULL کند. |
| Order → Shift | Order.shopId nullable؛ shiftId nullable؛ Shift.shopId nullable | Shift(shopId,id) unique مرکب ندارد؛ FK فعلی ID-only با ON DELETE SET NULL | قید مرکب تنها پس از حل tenantهای NULL؛ برای حفظ shopId، RESTRICT یا workflow حذف کنترل‌شده ترجیح دارد. |
| Reservation → Customer/Table | Reservation.shopId nullable، customerId NOT NULL، tableId NOT NULL | Customer.shopId nullable؛ مدل DiningTable/Table در Prisma وجود ندارد؛ tableId scalar است؛ FK/مالکیت Table قابل اثبات نیست | قبل از هر قید Table، مدل و مالکیت Table باید طراحی و تصویب شود. |
| Payment/Settlement/Treasury | همه shopIdها NOT NULL؛ financialAccountId و از/به account nullable؛ SettlementLine.paymentId/refundId nullable و دقیقاً یکی باید مقدار داشته باشد | target tupleهای (shopId,id) برای FinancialAccount/Payment/Settlement/Refund وجود دارند؛ چند FK مرکب SQL در Prisma به‌صورت ID-only مانده‌اند | Prisma relationها با FKهای مرکب موجود هم‌راستا شوند؛ FK تکراری جدید تولید نشود. |

**نکتهٔ nullability:** Order.shopId، Customer.shopId، Shift.shopId، Reservation.shopId، Supplier.shopId، JournalVoucher.shopId و ChartOfAccount.shopId در schema فعلی nullable هستند. هیچ‌کدام را صرفاً برای راحتی migration به‌صورت سراسری NOT NULL نمی‌کنیم. PurchaseInvoice و LedgerEntry در schema فعلی اصلاً shopId ندارند؛ diagnostic نباید ستونی را که وجود ندارد query کند.

### 11.58.3 — P0-A: Stock → Ingredient و Warehouse

**منبع:** مدل‌های `Stock`, `Ingredient`, `Warehouse` و FKهای ID-only در migration اولیه.

- Preflight فقط‌خواندنی: برای هر Stock، Ingredient و Warehouse را با ID فعلی join کند و `Stock.shopId` را با `Ingredient.shopId` و `Warehouse.shopId` مقایسه کند؛ سه دسته orphan، mismatch و match جدا گزارش شوند.
- Target key: ابتدا یکتایی `Ingredient(shopId,id)` و `Warehouse(shopId,id)` اثبات و unique indexهای متناظر ایجاد شوند. PK فعلی id به‌تنهایی جای target tuple مرکب را برای FK مرکب PostgreSQL نمی‌گیرد.
- Expand: relationهای Prisma از `[ingredientId]` و `[warehouseId]` به relationهای مرکب با tenant key مشترک تغییر طرح دهند؛ امکان استفاده مشترک `Stock.shopId` در دو relation باید با `prisma validate` و diff کنترل‌شده ثابت شود.
- Backfill: برای Stock، shopId هم‌اکنون NOT NULL است؛ هیچ backfill tenant مجاز نیست. mismatch موجود با تغییر خودکار Stock یا parent حل نمی‌شود؛ قرنطینه و بررسی سند منبع لازم است.
- Enforce: FKهای مرکب `(shopId,ingredientId)→Ingredient(shopId,id)` و `(shopId,warehouseId)→Warehouse(shopId,id)` با ON DELETE RESTRICT/ON UPDATE CASCADE اضافه و validate شوند؛ پس از اثبات parity، FKهای ID-only قدیمی در migration مستقل و فقط با تأیید حذف شوند.
- تست: دو Shop با Ingredient/Warehouse هم‌نام؛ Stock متعلق به Shop A نباید Ingredient یا Warehouse متعلق به Shop B را بپذیرد؛ orphan و mismatch باید fail شوند.
- پذیرش: صفر orphan و cross-Shop؛ target tuple unique؛ FK مرکب در catalog؛ Prisma relation متناظر؛ هیچ Stock حذف یا جابه‌جا نشده باشد.

### 11.58.4 — P0-B: LedgerEntry → JournalVoucher و ChartOfAccount

- وضع فعلی: LedgerEntry دارای voucherId و accountId اجباری است اما shopId ندارد. JournalVoucher.shopId و ChartOfAccount.shopId nullable هستند؛ ChartOfAccount می‌تواند template/global باشد.
- Preflight: LedgerEntry را به Voucher و Account join کند و `voucher.shopId` و `account.shopId` را جدا گزارش کند. دسته‌ها: هر دو non-NULL و برابر؛ هر دو non-NULL و متفاوت؛ Voucher NULL؛ Account NULL؛ orphan در هر parent.
- Evidence: فقط اگر هر دو parent موجود، tenant key آن‌ها non-NULL و برابر باشد، این دو parent می‌توانند candidate انتساب LedgerEntry باشند. حتی این قاعده باید با تصمیم مالک درباره مجازبودن global chart account در posting تصویب شود. اختلاف یا NULL به‌معنی قرنطینه است، نه انتخاب یکی از دو parent.
- Expand پیشنهادی: افزودن `LedgerEntry.shopId` به‌صورت nullable، فقط پس از ADR درباره الزام tenant key در ledger و سیاست حساب‌های global. target tupleهای Voucher و Account در schema فعلی موجودند؛ LedgerEntry نیز به unique target خودش نیاز دارد.
- Backfill: فقط از دو parent قطعی و برابر؛ خطوط دارای Voucher/Account متعارض یا NULL بدون مدرک مستقل، backfill نمی‌شوند.
- Enforce: پس از backfill و quarantine، دو FK مرکب `(shopId,voucherId)` و `(shopId,accountId)` اضافه شوند. سیاست ON DELETE باید immutable بودن سوابق مالی را حفظ کند؛ رفتار فعلی CASCADE از LedgerEntry به Voucher برای اسناد posted نیازمند تصمیم صریح است و در این مرحله تأییدشده تلقی نمی‌شود.
- تست: voucher Shop A همراه account Shop B رد شود؛ account global/null تا تعیین policy نتواند به‌طور ضمنی به سند tenant متصل شود؛ خطوط posted با حذف parent پاک نشوند.
- پذیرش: همه خطوط posted tenant attribution قطعی یا quarantine مستند دارند؛ zero cross-Shop؛ هیچ مبلغ/سند مالی تغییر نکرده است.

### 11.58.5 — P0-C: PurchaseInvoice → Supplier و Warehouse

- وضع فعلی: PurchaseInvoice نه shopId دارد و نه tenant key جایگزین؛ supplierId و warehouseId اجباری‌اند. Warehouse.shopId اجباری، Supplier.shopId nullable است. `invoiceNumber` دارای unique سراسری است و scope آن در این remediation تغییر نمی‌کند.
- Preflight: PurchaseInvoice را فقط از طریق supplierId و warehouseId به Supplier و Warehouse متصل کند؛ shopId فرضی از PurchaseInvoice خوانده نشود. گزارش باید supplier missing، warehouse missing، supplier.shopId NULL، و supplier.shopId مخالف warehouse.shopId را جدا کند.
- Evidence مجاز برای candidate shop: Supplier.shopId و Warehouse.shopId هر دو non-NULL و برابر باشند؛ یا مدرک immutable مستقل/تأیید دستی auditشده موجود باشد. Supplier.shopId NULL، حتی اگر Warehouse مشخص باشد، برای انتساب خودکار کافی نیست.
- تصمیم لازم: Supplier یک رکورد tenant-owned است یا global identity با SupplierShop profile/link؟ تا تصویب، رابطهٔ Supplier قابل enforce شدن به‌صورت tenant composite نیست.
- Expand پیشنهادی: پس از ADR، افزودن PurchaseInvoice.shopId nullable و unique targetهای لازم برای Supplier/Warehouse؛ اگر Supplier global identity است، مدل واسط tenant profile باید طراحی شود، نه اینکه Supplier.shopId global به‌زور تغییر کند.
- Backfill: فقط invoiceهایی که دو parent و مدرک مالکیت‌شان با هم سازگارند؛ اختلاف/NULL/ orphan قرنطینه.
- Enforce: FKهای مرکب به Supplier و Warehouse با RESTRICT؛ سپس حذف FKهای ساده فقط پس از تطبیق migration diff و آزمون. invoiceNumber global unique دست‌نخورده بماند.
- تست: فاکتور Shop A با Warehouse یا Supplier متعلق به Shop B رد شود؛ Supplier global/null بدون رابطهٔ profile مصوب پذیرفته نشود.
- پذیرش: تمام فاکتورهای فعال shop attribution قطعی یا quarantine؛ هیچ invoice number، مبلغ یا وضعیت فاکتور بازنویسی نشده است.

### 11.58.6 — P0-D: Order → Customer و Shift

- وضع فعلی: Order.shopId nullable؛ customerId و shiftId نیز nullable. Customer.shopId و Shift.shopId هر دو nullable. FKهای فعلی ID-only و ON DELETE SET NULL هستند.
- Preflight: برای هر relation، Order.shopId، parent.shopId و relation ID گزارش شود؛ parent missing، parent tenant NULL، Order tenant NULL، match و mismatch جدا باشند. Customer و Shift را مستقل بررسی کنید؛ نبود یکی، مالکیت دیگری را ثابت نمی‌کند.
- Evidence: برای Order دارای shopId، هر parent دارای shopId non-NULL باید با آن برابر باشد. برای Order.shopId NULL، تنها یک منبع immutable از ایجاد سفارش یا چند parent مستقلِ non-NULL و هم‌مالک می‌تواند candidate بسازد؛ اولین Shop کاربر یا صرفاً Shift/Customer ID کافی نیست.
- Customer: اگر هویت مشترک بین فروشگاه‌ها مجاز است، Customer global identity بماند و رابطه سفارش به CustomerShop profile یا الگوی معادل طراحی شود. تا تصویب این تصمیم، composite FK مستقیم برای تمام Customerها قابل اعمال نیست.
- Shift: برای Shift.shopId NULL، داده فقط با سند قابل اتکا قابل backfill است. Shift.shopId برای داده‌های تاریخی به‌طور سراسری NOT NULL نمی‌شود مگر policy و شواهد تأیید شوند.
- Expand: target uniqueهای `Customer(shopId,id)` و `Shift(shopId,id)` و relationهای مرکب فقط برای tenant-owned records؛ nullable بودن customerId/shiftId حفظ شود.
- Delete policy: افزودن FK مرکب با ON DELETE SET NULL معمولی می‌تواند هر دو ستون source، از جمله Order.shopId مشترک، را NULL کند. بنابراین SET NULL روی composite relation بدون طراحی دقیق مجاز نیست. RESTRICT و workflow حذف/جداکردن کنترل‌شده که فقط FK مربوط را NULL کند، گزینه پیشنهادی است.
- تست: Order A به Customer/Shift B متصل نشود؛ حذف Customer/Shift تاریخی tenant key سفارش را پاک نکند؛ رابطه اختیاری NULL همچنان مجاز بماند.
- پذیرش: صفر cross-Shop؛ تمام NULLها طبق policy دسته‌بندی شده؛ حذف FKهای قدیمی فقط پس از اثبات behavior جایگزین.

### 11.58.7 — P0-E: Reservation و Table ownership / overlap

- وضع فعلی: Reservation.shopId nullable، customerId و tableId اجباری‌اند؛ Customer.shopId nullable است؛ مدل DiningTable/Table در Prisma موجود نیست و tableId فقط scalar است. بنابراین owner واقعی Table از schema فعلی قابل اثبات نیست.
- Preflight: فقط Reservation و Customer را join کن و Reservation.shopId/Customer.shopId را گزارش بده؛ از tableId به‌عنوان Shop یا مالکیت استفاده نکن و join به جدول ناموجود نساز.
- تصمیم معماری لازم: مدل رسمی Table (و در صورت نیاز Area/Branch) با shopId، unique target `(shopId,id)` و FK مرکب Reservation به Table؛ همچنین تصمیم درباره Customer مشترک یا CustomerShop profile.
- Backfill: Reservation.shopId فقط از booking event معتبر یا جدول Table مصوب با shopId قطعی؛ customerId یا tableId به‌تنهایی evidence کافی نیست. رکوردهای فاقد منبع قطعی quarantine می‌شوند.
- Exclusion فعلی: `reservation_overlap_exclude` بر `tableId` و `tsrange(startTime,endTime)` برای PENDING/CONFIRMED است و shopId در key نیست. این می‌تواند شناسهٔ همسان در دو tenant را به‌صورت global مقایسه کند؛ از طرف دیگر NULL shopId در key مرکب می‌تواند از برخورد جلوگیری کند. پس صرف افزودن shopId به exclusion key بدون تعیین تکلیف رزروهای legacy کافی نیست.
- طرح پیشنهادی بعد از Table ownership: exclusion روی `(shopId,tableId,tsrange(...))` و فقط برای رکوردهای tenant-owned معتبر؛ قبل از فعال‌سازی باید همه رزروهای active دارای tenant/Table معتبر باشند یا به‌صورت صریح quarantine/تعلیق شوند. سیاست رزروهای legacy NULL و overlapهای موجود باید جداگانه تصویب شود.
- تست: دو Table هم‌نام/دارای شناسهٔ مشابه در دو Shop نباید روی هم اثر بگذارند؛ دو رزرو متداخل برای یک Table در یک Shop باید رد شوند؛ وضعیت‌های خارج از predicate مستثنا باقی بمانند.
- پذیرش: Table ownership واقعی، zero ambiguous active reservations، exclusion scope تأییدشده و deploy path واحد.

### 11.58.8 — P0-F: Payment / Settlement / Treasury — Prisma parity با SQL

**اصل:** migration پرداخت در حال حاضر علاوه بر FKهای ساده، چند FK مرکب tenant را نیز ایجاد کرده است. هدف این بخش افزودن constraint تکراری نیست؛ هدف این است که Prisma همان رابطهٔ مرکب SQL را مدل کند و migrate diff آن را حذف/تضعیف نکند.

| مدل/رابطه | Prisma فعلی | SQL موجود در payments foundation | اقدام پیشنهادی |
|---|---|---|---|
| FinancialAccount → ChartOfAccount | ID-only | composite `(shopId,chartOfAccountId)→ChartOfAccount(shopId,id)` به‌علاوه FK ساده | relation مرکب و بررسی حذف FK ساده فقط در migration کنترل‌شده |
| Payment → FinancialAccount | ID-only، account اختیاری | composite shop/account به‌علاوه FK ساده | relation مرکب؛ حفظ nullable بودن financialAccountId |
| PaymentAllocation → Order | ID-only | composite shop/order به‌علاوه FK ساده | relation مرکب؛ Order.shopId nullable در داده‌های legacy باید پیش از پذیرش بررسی شود |
| Settlement → FinancialAccount | ID-only، account اختیاری | composite shop/account به‌علاوه FK ساده | relation مرکب |
| SettlementLine → Settlement | ID-only، اجباری | composite shop/settlement به‌علاوه FK ساده | relation مرکب |
| SettlementLine → Payment / Refund | ID-only، اختیاری | composite shop/payment و shop/refund به‌علاوه FK ساده | relationهای مرکب؛ one-source CHECK موجود حفظ شود |
| TreasuryMovement → from/to FinancialAccount | ID-only، هر دو اختیاری | composite shop/from و shop/to به‌علاوه FK ساده | دو relation مرکب با نام relation فعلی حفظ شوند |

- target uniqueهای (shopId,id) برای FinancialAccount، Payment، PaymentAllocation، Settlement، SettlementLine، TreasuryMovement، Refund و Order در schema/migrationهای فعلی وجود دارند؛ قبل از هر تغییر با schema و catalog مقصد دوباره verify شوند.
- PaymentAttempt→Payment، Refund→Payment و RefundAllocation→Refund/PaymentAllocation هم‌اکنون relation مرکب Prisma دارند و باید regression-test شوند، نه اینکه دوباره ساخته شوند.
- همه shopIdهای این مجموعه NOT NULL هستند. account IDها nullable هستند؛ SettlementLine source IDها nullable و دقیقاً یکی از Payment/Refund باید پر باشد.
- Prisma می‌تواند از یک shopId در چند relation مرکب استفاده کند؛ پذیرش این طراحی منوط به `prisma validate`, generate و بررسی migrate diff است. اگر Prisma برای relationهای چندگانه روی scalar مشترک محدودیت نشان داد، طراحی را متوقف و ADR ثبت کنید؛ FK SQL را با relation ساده جایگزین نکنید.
- هیچ FK موجودی تا زمانی که diff، catalog و تست نشان نداده‌اند قید مرکب حفظ می‌شود، حذف نشود. حذف FK ساده redundant یک cleanup مستقل است، نه پیش‌نیاز parity.
- تست‌های منفی برای Payment/FinancialAccount، PaymentAllocation/Order، Settlement/FinancialAccount، SettlementLine/Payment/Refund و TreasuryMovement from/to با دو Shop مستقل اجرا شوند.
- پذیرش: Prisma relation مرکب با SQL definition تطبیق کامل؛ migrate diff هیچ DROP/ADD ناخواسته یا FK تکراری تولید نکند؛ CI از دیتابیس خالی migrationها را replay کند.

### 11.58.9 — P0-G: مالکیت و deploy مسیر constraint.sql

- فایل root `constraint.sql` با migration شماره `20260914035955_reservation_overlap_constraint` محتوای exclusion یکسان دارد.
- Workflow فعلی `.github/workflows/ci.yml` دستور `prisma migrate deploy --schema=packages/database/prisma/schema.prisma` را روی PostgreSQL 16 تمیز اجرا می‌کند؛ این دستور migrationهای پوشه `packages/database/prisma/migrations` را اعمال می‌کند.
- در snapshot tree و workflow بررسی‌شده، فراخوانی مستقلی برای فایل root `constraint.sql` پیدا نشد. بنابراین CI موفق، اجرای فایل root را ثابت نمی‌کند؛ اما اجرای migration شماره 02 در مسیر Prisma را روی دیتابیس تمیز بررسی می‌کند.
- سیاست پیشنهادی: پوشه Prisma migrations تنها source of truth برای deploy باشد؛ root constraint.sql تا تصمیم مالک به‌عنوان artifact تکراری/legacy علامت‌گذاری شود. حذف یا انتقال آن در این مرحله انجام نمی‌شود.
- پذیرش: deploy pipeline محیط‌های واقعی بررسی شود؛ تنها یک مسیر canonical برای exclusion وجود داشته باشد؛ migration history و catalog پس از deploy با تعریف قید برابر باشند؛ اجرای دوباره migration idempotent و drift-free باشد.

### 11.58.10 — قرارداد عمومی اجرای هر remediation

| فاز | کار الزامی | Gate عبور |
|---|---|---|
| 0. Freeze & baseline | ثبت SHA schema، migration history، row counts، backup/snapshot و version query | snapshot قابل بازتولید و مجوز read-only |
| 1. Preflight | SELECT-only برای orphan، cross-Shop، NULL، duplicate target tuple و delete semantics | گزارش دارای query_id/version/time/count/checksum |
| 2. Ownership decision | تصویب Tenant/Global/Profile، null legacy، delete behavior و actor مسئول | ADR امضاشده؛ هیچ policy ضمنی |
| 3. Expand | افزودن nullable column/target unique/index و سازگاری نسخه قدیمی برنامه | migration روی clone و بررسی lock/plan |
| 4. Backfill | batch کوچک، resumable، idempotent، evidence-linked؛ بدون حدس | هر ردیف backfill دارای منبع مدرک و شمارش reconciliation |
| 5. Quarantine | جداسازی موارد مبهم با علت، شناسه، checksum و امکان بازبینی | هیچ مورد نامشخص به داده معتبر تبدیل نشده |
| 6. Enforce | افزودن FK به‌صورت NOT VALID در PostgreSQL و سپس VALIDATE؛ unique index در مسیر مناسب | zero violation؛ lock و مدت validate اندازه‌گیری شده |
| 7. Prisma parity | relation مرکب، generate/validate، migrate diff و catalog comparison | بدون DROP ناخواسته، duplicate FK یا drift |
| 8. App rollout | نسخه سازگار، tenant validation و logging؛ سپس منع نوشتن داده نامعتبر | تست دو-Shop و observability سبز |
| 9. Cleanup | حذف FK ساده/ستون موقت فقط با اثبات مصرف‌نشدن و approval | migration مستقل، rollback/forward-fix مصوب |

**ملاحظات PostgreSQL و عملیات:**
- `ADD CONSTRAINT ... NOT VALID` برای FK/CHECK قابل بررسی است؛ سپس `VALIDATE CONSTRAINT` جداگانه اجرا شود. برای UNIQUE، `NOT VALID` وجود ندارد؛ index باید پس از preflight duplicateها ساخته شود.
- `CREATE INDEX CONCURRENTLY` در transaction block اجرا نمی‌شود؛ اگر انتخاب شد، migration runner و شکست/تکرارپذیری آن باید جداگانه طراحی شود.
- lock level، مدت ساخت index، حجم جدول، WAL، replica lag و زمان validate پیش از production اندازه‌گیری شوند؛ حدس از روی دیتابیس CI مجاز نیست.
- rollback قبل از Enforce باید نسخه برنامه قبلی را سازگار نگه دارد. پس از backfill، rollback نباید داده معتبر را حذف کند. پس از Enforce، ترجیح با forward-fix کنترل‌شده است؛ حذف constraint فقط در incident plan مصوب.
- هیچ DELETE، تغییر owner خودکار، merge دو Customer/Supplier، اصلاح مبلغ یا حذف سند posted در remediation مجاز نیست.

### 11.58.11 — حداقل مجموعه diagnosticهای read-only

نمونه‌های زیر specification برای اجرای آینده روی snapshot با حساب SELECT-only هستند؛ اکنون اجرا نشده‌اند:

```sql
-- Stock: parent ownership; all referenced columns exist in current schema.
SELECT s.id, s."shopId" AS stock_shop,
       i."shopId" AS ingredient_shop, w."shopId" AS warehouse_shop
FROM "Stock" s
LEFT JOIN "Ingredient" i ON i.id = s."ingredientId"
LEFT JOIN "Warehouse" w ON w.id = s."warehouseId"
WHERE i.id IS NULL OR w.id IS NULL
   OR s."shopId" IS DISTINCT FROM i."shopId"
   OR s."shopId" IS DISTINCT FROM w."shopId";

-- LedgerEntry: derive candidates only from its two current parents.
-- LedgerEntry.shopId does NOT exist and is intentionally not selected.
SELECT le.id, jv."shopId" AS voucher_shop, coa."shopId" AS account_shop
FROM "LedgerEntry" le
LEFT JOIN "JournalVoucher" jv ON jv.id = le."voucherId"
LEFT JOIN "ChartOfAccount" coa ON coa.id = le."accountId"
WHERE jv.id IS NULL OR coa.id IS NULL
   OR jv."shopId" IS NULL OR coa."shopId" IS NULL
   OR jv."shopId" IS DISTINCT FROM coa."shopId";

-- PurchaseInvoice: no shopId column exists on this model.
SELECT pi.id, pi."supplierId", s."shopId" AS supplier_shop,
       pi."warehouseId", w."shopId" AS warehouse_shop
FROM "PurchaseInvoice" pi
LEFT JOIN "Supplier" s ON s.id = pi."supplierId"
LEFT JOIN "Warehouse" w ON w.id = pi."warehouseId"
WHERE s.id IS NULL OR w.id IS NULL OR s."shopId" IS NULL
   OR s."shopId" IS DISTINCT FROM w."shopId";

-- Order: keep customer and shift mismatch visible separately.
SELECT o.id, o."shopId", o."customerId", c."shopId" AS customer_shop,
       o."shiftId", sh."shopId" AS shift_shop
FROM "Order" o
LEFT JOIN "Customer" c ON c.id = o."customerId"
LEFT JOIN "Shift" sh ON sh.id = o."shiftId"
WHERE (o."customerId" IS NOT NULL AND
       (c.id IS NULL OR (o."shopId" IS NOT NULL AND c."shopId" IS NOT NULL
                         AND o."shopId" IS DISTINCT FROM c."shopId")))
   OR (o."shiftId" IS NOT NULL AND
       (sh.id IS NULL OR (o."shopId" IS NOT NULL AND sh."shopId" IS NOT NULL
                          AND o."shopId" IS DISTINCT FROM sh."shopId")));

-- Reservation: customer only; no Table model/owner join is assumed.
SELECT r.id, r."shopId" AS reservation_shop, r."tableId",
       r."customerId", c."shopId" AS customer_shop,
       r."startTime", r."endTime", r."status"
FROM "Reservation" r
LEFT JOIN "Customer" c ON c.id = r."customerId"
WHERE c.id IS NULL
   OR (r."shopId" IS NOT NULL AND c."shopId" IS NOT NULL
       AND r."shopId" IS DISTINCT FROM c."shopId");
```

برای payment parity، diagnostic باید تمام composite FKهای فهرست 11.57 را با تعریف catalog و migration source مقایسه کند؛ فقط شمارش cross-Shop از داده کافی نیست، چون FK نصب‌شده ممکن است قبلاً آن داده را غیرممکن کرده باشد. وضعیت نصب قید باید از `pg_constraint` و `pg_indexes` در محیط واقعی خوانده شود.

### 11.58.12 — تست‌ها، observability و rollback gates

- [ ] PostgreSQL clean replay تمام migrationها روی نسخه PostgreSQL پشتیبانی‌شده.
- [ ] دو Shop مستقل با شناسه‌های مشابه/ساختار یکسان؛ تلاش برای اتصال parent Shop B به child Shop A باید در DB رد شود.
- [ ] تست orphan و missing parent برای هر FK اجباری.
- [ ] تست nullable legacy: NULL اختیاری نباید به‌صورت ناخواسته NOT NULL شود؛ NULL در tenant keyهای unresolved باید quarantine شود.
- [ ] تست delete/update actions؛ به‌خصوص Order.shopId با حذف Customer/Shift و LedgerEntry با حذف Voucher/Account.
- [ ] تست Reservation overlap درون یک Shop و استقلال بین دو Shop، پس از تصویب مدل Table.
- [ ] تست Prisma validate/generate و migrate diff؛ هیچ FK مرکب موجود نباید ناخواسته drop یا duplicate شود.
- [ ] تست idempotent/resumable backfill در clone؛ توقف و اجرای مجدد نباید دوباره‌کاری یا تغییر داده معتبر ایجاد کند.
- [ ] متریک‌ها: scanned, matched, orphan, cross_tenant, null_legacy, quarantined, backfilled, constraint_validated, elapsed_ms, lock_wait_ms.
- [ ] هر batch دارای run_id، schema/migration SHA، query version، evidence reference، actor و timestamp باشد.
- [ ] rollback/forward-fix برای هر migration پیش از production بازبینی شود؛ backup restore آزمایشی نیز اثبات شود.

### 11.58.13 — تصمیم‌های لازم از مالک محصول/معماری

1. آیا Supplier و Customer هویت global با profile مجزای هر Shop هستند یا رکورد tenant-owned؟
2. آیا ChartOfAccount global template می‌تواند مستقیماً در LedgerEntry posted استفاده شود یا باید ابتدا به حساب tenant-owned clone شود؟
3. آیا LedgerEntry.shopId افزوده شود تا DB بتواند هر دو parent را با یک tenant key enforce کند؟
4. آیا PurchaseInvoice.shopId افزوده شود و فاکتورهای متصل به Supplier global از چه profile/linkی استفاده کنند؟
5. برای Orderهای قدیمی بدون shopId، کدام منبع immutable مرجع مالکیت است؟
6. سیاست حذف Customer و Shift متصل به Order تاریخی چیست: RESTRICT و detach کنترل‌شده یا رفتار دیگری؟
7. مدل رسمی DiningTable/Area/Branch و مالکیت Reservation چیست؟ رزروهای legacy با shopId NULL چه می‌شوند؟
8. آیا invoiceNumber و voucherNo عمداً global unique می‌مانند؟ این بخش آن‌ها را تغییر نمی‌دهد.
9. آیا root `constraint.sql` پس از تأیید deploy canonical حذف/آرشیو شود یا به‌عنوان reference نگه داشته شود؟
10. چه کسی quarantine را بازبینی و هر مورد را با evidence و دلیل approve می‌کند؟

### 11.58.14 — چک‌لیست مرحله

- [x] ستون‌ها و nullability واقعی P0ها از Prisma schema فعلی استخراج شد.
- [x] نبود shopId در LedgerEntry و PurchaseInvoice صریحاً لحاظ شد؛ query فرضی برای این ستون‌ها نوشته نشد.
- [x] نبود مدل Table و غیرقابل‌اثبات بودن tableId ownership در Reservation ثبت شد.
- [x] target uniqueهای موجود و مفقود برای FKهای مرکب تفکیک شدند.
- [x] payment composite FKهای موجود در SQL در برابر relationهای Prisma فهرست شدند؛ از ایجاد FK تکراری جلوگیری شد.
- [x] محتوای root constraint.sql با migration رزرو مقایسه شد؛ workflow CI مسیر `prisma migrate deploy` را اجرا می‌کند و فایل root به‌طور مستقل در آن فراخوانی نشده است.
- [x] ترتیب preflight → decision → expand → evidence backfill/quarantine → enforce → Prisma parity → app rollout → cleanup تعریف شد.
- [x] قاعدهٔ lock، concurrent index، NOT VALID/VALIDATE، rollback و forward-fix ثبت شد.
- [x] diagnosticهای read-only نمونه با ستون‌های موجود در schema نوشته شدند؛ هیچ‌کدام اجرا نشده‌اند.
- [ ] تصمیم‌های مالک برای Customer/Supplier/global account/LedgerEntry/PurchaseInvoice/Reservation ثبت شوند.
- [ ] diagnosticهای read-only روی snapshot واقعی اجرا و checksum/count ثبت شوند.
- [ ] ADR و migration plan نهایی هر رابطه تصویب شود.
- [ ] تست‌های دو-Shop و migration replay اجرا شوند.
- [ ] PostgreSQL catalog زنده با registry تطبیق داده شود.
- [ ] هیچ remediation P0 تا زمان تصویب صریح و sign-off اجرا نشود.

**نتیجهٔ 11.58:** ترتیب اصلاحات P0 اکنون به برنامه‌ای قابل اجرا و قابل ممیزی تبدیل شده است. این کار هیچ داده‌ای را اصلاح نکرده و هیچ مشکل را رفع‌شده اعلام نمی‌کند. مهم‌ترین موانع قبل از migration عبارت‌اند از تصمیم مدل Customer/Supplier، افزودن tenant key به LedgerEntry و PurchaseInvoice با evidence معتبر، طراحی رسمی Table برای Reservation، و هم‌ترازکردن relationهای مرکب پرداخت در Prisma بدون دست‌زدن ناخواسته به FKهای SQL موجود.

**گام بعدی 11.59:** «P0 diagnostic execution contract & evidence register»؛ تبدیل هر preflight به query ID نسخه‌دار، خروجی شمارشی و طبقه‌بندی evidence/quarantine، سپس اجرای فقط‌خواندنی روی snapshot کنترل‌شده. اگر snapshot یا اتصال read-only واقعی در دسترس نباشد، مرحله به‌عنوان آماده‌سازی مستند باقی می‌ماند و هیچ داده‌ای حدس زده نمی‌شود.

**محدودهٔ تغییر این commit:** فقط `docs/PRODUCT-ROADMAP.md`. هیچ schema، migration، router، service، worker، test، seed، UI یا دیتابیس تغییر نکرده است. PR شماره 1 باید Draft و unmerged باقی بماند.


## 11.59 — P0 diagnostic execution contract & evidence register

**مبنای مستند:** ادامهٔ 11.58 روی شاخه docs/accounting-phase-1-audit. این مرحله قرارداد اجرای diagnosticها را قابل تکرار و قابل ممیزی می‌کند؛ نه نتیجهٔ اجرای آن‌ها. در این نشست هیچ connection string، credential یا PostgreSQL snapshot قابل اجرا ارائه نشده است؛ بنابراین هیچ query روی دیتابیس واقعی/آزمایشی اجرا نشده و هیچ count، orphan، mismatch یا وضعیت نصب constraint ادعا نمی‌شود.

### 11.59.1 — وضعیت اجرا و مرز ادعا

- وضعیت این مرحله: **QUERY CONTRACT READY / EXECUTION BLOCKED — NO SNAPSHOT ATTACHED**.
- منبع schema برای query authoring: Prisma schema و migrationهای ثبت‌شده در 11.57 و 11.58؛ پیش از اجرای هر بسته، SHA واقعی schema و migration directory از snapshot هدف باید دوباره ثبت شود.
- اجرای query تنها روی snapshot immutable یا replica مورد تأیید، با role فقط‌خواندنی و بدون دسترسی به production primary مجاز است.
- اجرای EXPLAIN ANALYZE، functionهای تغییردهنده، temporary table، DDL، SET ROLE با privilege بالاتر، یا هر دستور نوشتنی در بسته diagnostic ممنوع است.
- خروجی‌های سطح رکورد باید حداقلی و کنترل‌شده باشند؛ گزارش اصلی count و classification است، نه export داده شخصی/مالی.
- نتیجهٔ query روی snapshot فقط همان snapshot را توصیف می‌کند؛ نه وضعیت لحظه‌ای production و نه تضمین عدم ورود داده نامعتبر پس از زمان snapshot.

### 11.59.2 — قرارداد Run Manifest

هر اجرای مجاز باید یک manifest تغییرناپذیر با این فیلدها داشته باشد:

| فیلد | الزام |
|---|---|
| run_id | شناسه یکتای تصادفی برای یک اجرای کامل |
| started_at_utc / completed_at_utc | زمان UTC شروع و پایان |
| repository / branch / commit_sha | شناسه دقیق source code |
| schema_sha256 | hash فایل Prisma schema همان snapshot |
| migration_set_sha256 | hash مرتب‌شده نام و محتوای تمام migrationها و فایل constraint مستقل |
| database_snapshot_id | شناسه backup/snapshot؛ بدون درج credential یا URL حساس |
| postgres_version | نسخه دقیق PostgreSQL |
| snapshot_taken_at_utc | زمان snapshot |
| isolation | REPEATABLE READ و READ ONLY برای تمام queryهای یک بسته |
| execution_role | نام role فقط‌خواندنی و تأییدشده |
| query_bundle_version | مقدار ثابت tenant-p0-diagnostics/1.0.0 |
| query_id / query_sha256 | شناسه و hash دقیق متن هر query اجراشده |
| duration_ms / rows_returned | زمان و تعداد ردیف خروجی |
| result_sha256 | hash فایل خروجی canonical‌شده |
| operator / approval_ref | اجراکننده و مرجع مجوز |
| limitations | محدودیت‌های snapshot، داده‌های redacted و queryهای اجرا نشده |

**Canonicalization:** خروجی aggregate بر اساس query_id و کلیدهای گروه‌بندی مرتب شود؛ timestampهای متغیر، شناسه‌های اجرای موقت و ترتیب نامعین ردیف‌ها نباید checksum را ناپایدار کنند. hash صرفاً تمامیت فایل را نشان می‌دهد و صحت معنایی داده را اثبات نمی‌کند.

### 11.59.3 — Query registry نسخه 1.0.0

| Query ID | هدف و محدوده | دسته‌های خروجی الزامی | نوع خروجی |
|---|---|---|---|
| TEN-P0-STK-001 | Stock → Ingredient/Warehouse | MATCH, ORPHAN_INGREDIENT, ORPHAN_WAREHOUSE, CROSS_TENANT_INGREDIENT, CROSS_TENANT_WAREHOUSE | count به تفکیک دسته؛ نمونه محدود برای بررسی |
| TEN-P0-LED-001 | LedgerEntry → JournalVoucher/ChartOfAccount | MATCH_CANDIDATE, ORPHAN_VOUCHER, ORPHAN_ACCOUNT, VOUCHER_NULL_TENANT, ACCOUNT_NULL_TENANT, TENANT_MISMATCH | count به تفکیک دسته؛ candidate به‌معنی اثبات مجوز posting نیست |
| TEN-P0-INV-001 | PurchaseInvoice → Supplier/Warehouse | MATCH_CANDIDATE, ORPHAN_SUPPLIER, ORPHAN_WAREHOUSE, SUPPLIER_NULL_TENANT, TENANT_MISMATCH | count؛ shopId از خود PurchaseInvoice خوانده نشود |
| TEN-P0-ORD-001 | Order → Customer | MATCH, NULL_ORDER_TENANT, NULL_CUSTOMER_TENANT, ORPHAN_CUSTOMER, CROSS_TENANT, BOTH_NULL_TENANT | count؛ رابطه اختیاری customerId=NULL جداگانه شمرده شود |
| TEN-P0-ORD-002 | Order → Shift | MATCH, NULL_ORDER_TENANT, NULL_SHIFT_TENANT, ORPHAN_SHIFT, CROSS_TENANT, BOTH_NULL_TENANT | count؛ رابطه اختیاری shiftId=NULL جداگانه شمرده شود |
| TEN-P0-RES-001 | Reservation → Customer | MATCH_CANDIDATE, ORPHAN_CUSTOMER, RESERVATION_NULL_TENANT, CUSTOMER_NULL_TENANT, CROSS_TENANT | count؛ هیچ مالکیتی برای tableId استنتاج نشود |
| TEN-P0-RES-002 | Reservation overlap / Table ownership | BLOCKED_UNTIL_TABLE_MODEL_AND_OWNER_DECISION | اجرا نشود تا مدل Table، منبع مالکیت و تعریف exclusion هدف تصویب شوند |
| TEN-P0-PAY-001 | SQL/Prisma FK parity برای Payments | PRESENT_VALIDATED, PRESENT_NOT_VALIDATED, MISSING, DEFINITION_MISMATCH, DUPLICATE_SEMANTIC_FK, PRISMA_RELATION_MISSING | شمارش و جزئیات نام constraint؛ از داده تراکنش export نشود |
| TEN-P0-DEP-001 | Migration/deploy ownership برای constraint.sql | PRISMA_MIGRATION_PRESENT, ROOT_ARTIFACT_PRESENT, DEPLOY_REFERENCE_FOUND, DEPLOY_REFERENCE_NOT_FOUND, HISTORY_UNKNOWN | evidence از فایل‌ها و migration history snapshot؛ عدم مشاهده reference در یک workflow به معنی عدم اجرا در تمام محیط‌ها نیست |

**قواعد تفسیر:**
- MATCH_CANDIDATE فقط یعنی شواهد ساختاری موجود با هم تعارض آشکار ندارند؛ مجوز backfill یا اثبات مالکیت قطعی نیست.
- اگر parent وجود ندارد، ردیف ORPHAN است؛ نباید هم‌زمان به‌عنوان MATCH یا صرفاً NULL طبقه‌بندی شود.
- NULL در FK اختیاری با NULL در tenant key متفاوت است. هر دو جدا شمرده شوند.
- برای رابطه‌های دارای دو parent (Stock، LedgerEntry، PurchaseInvoice)، وضعیت هر parent مستقل ثبت شود؛ یک parent سالم، parent دیگر را معتبر نمی‌کند.
- cross-tenant بر اساس مقایسه صریح tenant key دو طرف تعریف می‌شود؛ اگر یکی از طرفین NULL باشد، نتیجه NULL/AMBIGUOUS است، نه cross-tenant و نه match.
- مجموع دسته‌های mutually-exclusive باید با جمعیت واجد شرایط همان رابطه reconcile شود؛ رکوردهای فاقد relation اختیاری در denominator رابطهٔ برقرارشده وارد نشوند.

### 11.59.4 — تعریف evidence و quarantine

هر مورد نیازمند بررسی باید یک Evidence Record داشته باشد:

| فیلد | شرح |
|---|---|
| evidence_id | شناسه یکتا و غیرقابل استفاده مجدد |
| run_id / query_id | منشأ تشخیص |
| entity_type / entity_id | مدل و شناسه رکورد؛ در خروجی عمومی redact شود |
| relation_key | نام ثابت رابطه مطابق registry |
| classification | یکی از دسته‌های مصوب |
| observed_parent_ids | شناسه‌های parent مشاهده‌شده |
| observed_tenant_ids | tenantهای مشاهده‌شده؛ فقط در مخزن محدودشده |
| evidence_source | رویداد immutable، audit، migration map یا سند تأییدشده |
| evidence_hash | hash مدرک اصلی یا reference کنترل‌شده آن |
| decision | UNREVIEWED, ACCEPTED, REJECTED, NEEDS_MORE_EVIDENCE |
| reviewer / reviewed_at | مسئول و زمان بررسی |
| reason | دلیل تصمیم، اجباری برای هر تصمیم نهایی |
| remediation_ref | مرجع تغییر مصوب؛ خالی تا زمان تصویب |

**Quarantine policy:**
- quarantine در این مرحله یک وضعیت گزارش/بازبینی است؛ هیچ جدول عملیاتی یا رکورد اصلی تغییر نمی‌کند.
- مورد ambiguous، orphan یا tenant mismatch هرگز با انتخاب parent اول، قدیمی‌ترین رکورد، اولین Shop، نام یا شماره تماس رفع نمی‌شود.
- تصمیم ACCEPTED فقط پس از مشاهده مدرک قابل بازبینی و تأیید مسئول مجاز ثبت می‌شود.
- موارد مالی posted و گردش موجودی حتی پس از پذیرش evidence نیز فقط با migration/اصلاح جداگانه و audit trail قابل اصلاح‌اند.
- تا پیش از طراحی مدل quarantine رسمی، هیچ جدول جدیدی به دیتابیس اضافه نمی‌شود؛ register می‌تواند در artifact کنترل‌شده و دسترسی‌محدود نگهداری شود.

### 11.59.5 — پروتکل اجرای read-only

1. مالک محیط، snapshot ID، زمان snapshot و مجوز اجرا را تأیید کند؛ production primary ممنوع.
2. snapshot در محیط ایزوله restore شود؛ restore test و PostgreSQL version ثبت شود.
3. role فقط‌خواندنی فقط به schema/tableهای لازم SELECT داشته باشد؛ دسترسی به sequence، write، DDL و functionهای با اثر جانبی داده نشود.
4. یک session با BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY آغاز شود؛ timeoutهای statement و lock محدود و ثبت شوند.
5. hash source و query bundle قبل از اجرا ثبت شود؛ فقط Query IDهای مجاز اجرا شوند.
6. ابتدا شمارش کل و سپس aggregate دسته‌ها اجرا شود؛ نمونه رکوردها محدود، با دسترسی کنترل‌شده و بدون PII غیرضروری باشند.
7. query ناموفق، timeout یا permission denied به‌عنوان FAILED ثبت شود؛ خروجی ناقص هرگز به‌عنوان صفر violation گزارش نشود.
8. پس از اجرای تمام queryها، reconciliation تعداد ردیف‌ها و hash خروجی انجام شود؛ session بدون هیچ write بسته شود.
9. manifest و خروجی‌ها immutable ذخیره شوند؛ هیچ شناسه محرمانه یا connection string در Git commit نشود.
10. نتیجه با محدودیت snapshot و زمان آن گزارش شود؛ تا اجرای مجدد روی snapshot تازه، وضعیت production نامعلوم می‌ماند.

### 11.59.6 — معیارهای پذیرش گزارش

- [ ] همه queryهای قابل اجرا دارای query_id، نسخه، hash و owner هستند.
- [ ] Queryهای BLOCKED دلیل روشن و شرط بازگشایی دارند.
- [ ] مجموع classificationها با denominator رابطه reconcile می‌شود.
- [ ] تعداد orphan، mismatch، NULL و ambiguous جداگانه گزارش شده است.
- [ ] برای هر query ناموفق، خروجی صفر فرض نشده است.
- [ ] هر candidate backfill به Evidence Record متصل است؛ candidate بدون مدرک قابل قبول نیست.
- [ ] هیچ PII یا جزئیات پرداخت در گزارش عمومی GitHub قرار نگرفته است.
- [ ] snapshot ID، schema SHA، migration SHA و PostgreSQL version قابل بازتولید هستند.
- [ ] catalog constraintها با نام، definition و validated status ثبت شده‌اند.
- [ ] هیچ migration یا اصلاح داده‌ای از روی گزارش diagnostic به‌صورت خودکار اجرا نشده است.
- [ ] گزارش نهایی توسط مالک فنی و مسئول داده بازبینی و امضا شده است.

### 11.59.7 — وضعیت واقعی این نشست و موارد مسدودکننده

- [x] Query IDها و scope تشخیصی P0 تعریف شدند.
- [x] طبقه‌بندی MATCH / ORPHAN / CROSS_TENANT / NULL / AMBIGUOUS تفکیک شد.
- [x] قرارداد Run Manifest، hash و reproducibility تعریف شد.
- [x] پروتکل اجرای read-only و fail-closed ثبت شد.
- [x] Reservation Table diagnostics تا تصویب مدل و owner صریحاً BLOCKED شد.
- [x] سیاست عدم export اطلاعات شخصی/مالی غیرضروری ثبت شد.
- [ ] دریافت snapshot کنترل‌شده PostgreSQL و metadata آن.
- [ ] تأیید role فقط‌خواندنی و اجرای Query Bundle روی snapshot.
- [ ] ثبت count واقعی و evidence hash برای هر query.
- [ ] مقایسه catalog زنده با registry migration/Prisma.
- [ ] بازبینی و sign-off گزارش توسط مالک فنی/داده.
- [ ] تصویب ADRهای مالکیت Customer، Supplier، ChartOfAccount، LedgerEntry، PurchaseInvoice و Reservation.

**نتیجهٔ 11.59:** بسته تشخیصی اکنون قرارداد نسخه‌دار و قابل ممیزی دارد، اما execution آن به‌دلیل نبود snapshot/دسترسی read-only در این مرحله انجام نشده است. هیچ عددی برای تعداد رکوردهای ناسالم، هیچ claim درباره وضعیت production و هیچ backfill پیشنهادی به‌عنوان نتیجه واقعی ثبت نشده است.

**گام بعدی 11.60:** «P0 schema/catalog evidence matrix»؛ تطبیق دقیق هر relation و constraint میان Prisma schema، migration source و catalog یک snapshot واقعی، با ثبت نام constraint، ستون‌ها، delete action و validated state. تا زمان فراهم‌شدن snapshot، این مرحله صرفاً می‌تواند source-level matrix را تکمیل کند و catalog واقعی همچنان UNKNOWN می‌ماند.

**محدودهٔ تغییر این commit:** فقط docs/PRODUCT-ROADMAP.md. هیچ schema، migration، router، service، worker، test، seed، UI یا دیتابیس تغییر نکرده است. PR شماره 1 همچنان باید Draft و unmerged باقی بماند.


## 11.60 — P0 schema/catalog evidence matrix

**هدف:** تبدیل یافته‌های 11.54 تا 11.59 به ماتریس قابل تطبیق میان Prisma relation، migration DDL و PostgreSQL catalog. این مرحله با sourceهای واقعی شاخه `docs/accounting-phase-1-audit` در commit مبنا `d6009a29132051d40a0fd937cb600e434627237d` انجام شده است. هیچ دیتابیس یا snapshot زنده در اختیار این بررسی نبود؛ بنابراین تمام وضعیت‌های `pg_constraint.convalidated`، وجود واقعی indexها، migration history نصب‌شده و تطابق محیط production همچنان **UNKNOWN** هستند.

### 11.60.1 — Source manifest و دامنهٔ بررسی

| منبع | Git blob SHA | کاربرد |
|---|---|---|
| `packages/database/prisma/schema.prisma` | `92095b24798f6bc15e6ca51f8b305462df602a66` | مدل‌ها، nullable، relation fields/references و uniqueهای Prisma |
| `20260914035837_init/migration.sql` | `e3437b6550185eb2afdef992e66186417e5bd372` | FKهای اولیه Stock، LedgerEntry، PurchaseInvoice، Order و Reservation |
| `20260914035955_reservation_overlap_constraint/migration.sql` | `66a894b12e1a60fac12f7c3fb3818b418e0244b1` | exclusion constraint رزرو |
| `20261214050000_accounting_foundation/migration.sql` | `69dd29f66f46118c9d33379a0011d24e3cc9be69` | uniqueهای مرکب حساب‌ها/اسناد و FKهای دوره مالی |
| `20261214060000_payments_foundation/migration.sql` | `a60c6f88b4d8d187485e66999f8512e8b9a2781c` | FKهای ساده و مرکب پرداخت، تسویه و خزانه |
| `20261217060000_warehouse_branch_assignment/migration.sql` | `a099e075e3ae9495981a1e4e2f075a324ebf31c0` | الگوی مرکب Warehouse→Branch |
| `20261217070000_order_branch_assignment/migration.sql` | `09e557db49159ed4c7534baf4dfccf44269091a8` | الگوی مرکب Order→Branch |
| `20261217080000_journal_voucher_branch/migration.sql` | `2edb74284c5bb1d15a2967401316cf130221f8af` | الگوی مرکب JournalVoucher→Branch |
| `constraint.sql` | `66a894b12e1a60fac12f7c3fb3818b418e0244b1` | artifact ریشه؛ محتوای آن با migration رزرو دارای blob یکسان است |
| `.github/workflows/ci.yml` | `0f23e0ee4f8376f43d32e9aa0a783b26f8d83cbe` | مسیر اجرای migration در CI |

**مرز شواهد:** Git blob SHA شناسهٔ محتوای Git است و در این جدول به‌عنوان SHA-256 فایل معرفی نشده است. منبع DDL برای هر ردیف، migration مشخص‌شده است؛ وجود همان DDL در catalog نصب‌شده هنوز اثبات نشده است.

### 11.60.2 — ماتریس روابط P0 غیرمالی

| رابطه | ستون‌های child → parent | Nullable و unique target | Prisma relation | Migration / FK و action | وضعیت منبع |
|---|---|---|---|---|---|
| Stock → Ingredient | `Stock.ingredientId → Ingredient.id` | هر دو ستون required؛ Ingredient فاقد `@@unique([shopId,id])` | `fields:[ingredientId]`, `references:[id]` | `Stock_ingredientId_fkey`; `RESTRICT/CASCADE` | `SCHEMA_GAP` |
| Stock → Warehouse | `Stock.warehouseId → Warehouse.id` | هر دو required؛ Warehouse فاقد `@@unique([shopId,id])` | `fields:[warehouseId]`, `references:[id]` | `Stock_warehouseId_fkey`; `RESTRICT/CASCADE` | `SCHEMA_GAP` |
| LedgerEntry → JournalVoucher | `LedgerEntry.voucherId → JournalVoucher.id` | voucherId required؛ JournalVoucher.shopId nullable؛ target دارای `@@unique([shopId,id]))، اما child فاقد shopId | `fields:[voucherId]`, `references:[id]` | `LedgerEntry_voucherId_fkey`; `CASCADE/CASCADE` | `SCHEMA_GAP` |
| LedgerEntry → ChartOfAccount | `LedgerEntry.accountId → ChartOfAccount.id` | accountId required؛ ChartOfAccount.shopId nullable؛ target دارای `@@unique([shopId,id]))، اما child فاقد shopId | `fields:[accountId]`, `references:[id]` | `LedgerEntry_accountId_fkey`; `RESTRICT/CASCADE` | `SCHEMA_GAP` |
| PurchaseInvoice → Supplier | `supplierId → Supplier.id` | supplierId required؛ Supplier.shopId nullable؛ Supplier فاقد unique مرکب `(shopId,id))؛ خود فاکتور shopId ندارد | `fields:[supplierId]`, `references:[id]` | `PurchaseInvoice_supplierId_fkey`; `RESTRICT/CASCADE` | `SCHEMA_GAP` |
| PurchaseInvoice → Warehouse | `warehouseId → Warehouse.id` | warehouseId required؛ Warehouse.shopId required ولی target unique مرکب `(shopId,id)) ندارد؛ خود فاکتور shopId ندارد | `fields:[warehouseId]`, `references:[id]` | `PurchaseInvoice_warehouseId_fkey`; `RESTRICT/CASCADE` | `SCHEMA_GAP` |
| Order → Customer | `customerId → Customer.id` | هر دو طرف relation اختیاری؛ Order.shopId و Customer.shopId nullable؛ Customer فاقد unique مرکب `(shopId,id)) | `fields:[customerId]`, `references:[id]` | `Order_customerId_fkey`; `SET NULL/CASCADE` | `SCHEMA_GAP` |
| Order → Shift | `shiftId → Shift.id` | هر دو طرف relation اختیاری؛ Order.shopId و Shift.shopId nullable؛ Shift فاقد unique مرکب `(shopId,id)` | `fields:[shiftId]`, `references:[id]` | `Order_shiftId_fkey`; `SET NULL/CASCADE` | `SCHEMA_GAP` |
| Reservation → Customer | `customerId` scalar required؛ relation تعریف نشده | Reservation.shopId nullable؛ Customer.shopId nullable؛ هیچ FK customer در schema/migration اولیه مشاهده نشد | **هیچ Prisma relationای وجود ندارد** | در migration اولیه FK مربوط به Reservation فقط `Reservation_shopId_fkey` است؛ Customer FK ندارد | `SCHEMA_GAP` |
| Reservation → Table | `Reservation.tableId` scalar required | مدل Table وجود ندارد؛ target و unique tuple قابل تعیین نیست | **هیچ Prisma relationای وجود ندارد** | FK مربوط به Table مشاهده نشد | `SCHEMA_GAP` |

**جزئیات قابل توجه:**
- `Stock.shopId` required است، اما مدل Stock در schema فعلی relation مستقیمی به Shop و نیز composite FK به Ingredient/Warehouse ندارد. وجود shopId در child به‌تنهایی برابری tenant را enforce نمی‌کند.
- `LedgerEntry` هیچ ستون shopId ندارد. unique مرکب روی parentها به‌تنهایی کافی نیست؛ child باید tenant key معتبر و شواهد قابل اتکا برای مقداردهی آن داشته باشد. voucher FK با حذف Voucher آبشاری است؛ account FK حذف Account را محدود می‌کند.
- `PurchaseInvoice` shopId ندارد و `invoiceNumber` با unique سراسری `PurchaseInvoice_invoiceNumber_key` محافظت می‌شود. این ماتریس global uniqueness را تغییر نمی‌دهد.
- `Customer` و `Shift` در Order اختیاری‌اند و FKهای فعلی هنگام حذف parent، شناسهٔ relation را NULL می‌کنند. افزودن composite FK با رفتار SET NULL باید جداگانه طراحی شود تا tenant key سفارش ناخواسته NULL نشود.
- در Reservation، `customerId` و `tableId` صرفاً scalarهای مدل‌اند؛ هیچ مالکیتی از روی نام/شناسه یا مدل `CourtyardSpace` استنتاج نمی‌شود.

### 11.60.3 — ماتریس FKهای مرکب Payments / Settlement / Treasury

تمام FKهای زیر در migration `20261214060000_payments_foundation` بررسی شدند. migration ابتدا تعدادی FK ساده و سپس FK مرکب tenant-aware اضافه می‌کند؛ در چند رابطه هر دو constraint در SQL باقی می‌مانند. وجود FK مرکب در SQL به معنی هم‌ترازی کامل Prisma نیست.

| رابطه | SQL composite FK و ستون‌ها | Prisma relation فعلی | Nullable / target key | وضعیت منبع |
|---|---|---|---|---|
| FinancialAccount → ChartOfAccount | `FinancialAccount_shopId_chartOfAccountId_fkey`: `(shopId,chartOfAccountId) → ChartOfAccount(shopId,id)`؛ `RESTRICT/CASCADE` | relation ساده `chartOfAccountId → id`؛ بدون shopId در fields/references | chartOfAccountId اختیاری؛ target `@@unique([shopId,id])` دارد | `SQL_STRONGER_THAN_PRISMA` |
| Payment → FinancialAccount | `Payment_shopId_financialAccountId_fkey`: `(shopId,financialAccountId) → FinancialAccount(shopId,id)`؛ `RESTRICT/CASCADE` | relation ساده `financialAccountId → id` | financialAccountId اختیاری؛ target `@@unique([shopId,id])` دارد | `SQL_STRONGER_THAN_PRISMA` |
| PaymentAttempt → Payment | `PaymentAttempt_shopId_paymentId_fkey`: `(shopId,paymentId) → Payment(shopId,id)`؛ `RESTRICT/CASCADE` | relation مرکب `[shopId,paymentId] → [shopId,id]` | paymentId و shopId required؛ target unique مرکب دارد | `PRISMA_AND_SQL_SOURCE_ALIGNED` |
| PaymentAllocation → Payment | `PaymentAllocation_shopId_paymentId_fkey`: `(shopId,paymentId) → Payment(shopId,id)`؛ `RESTRICT/CASCADE` | relation مرکب `[shopId,paymentId] → [shopId,id]` | هر دو required؛ target unique مرکب دارد | `PRISMA_AND_SQL_SOURCE_ALIGNED` |
| PaymentAllocation → Order | `PaymentAllocation_shopId_orderId_fkey`: `(shopId,orderId) → Order(shopId,id)`؛ `RESTRICT/CASCADE` | relation ساده `orderId → id` | هر دو required؛ Order دارای `@@unique([shopId,id])` است | `SQL_STRONGER_THAN_PRISMA` |
| Refund → Payment | `Refund_shopId_paymentId_fkey`: `(shopId,paymentId) → Payment(shopId,id)`؛ `RESTRICT/CASCADE` | relation مرکب `[shopId,paymentId] → [shopId,id]` | هر دو required؛ target unique مرکب دارد | `PRISMA_AND_SQL_SOURCE_ALIGNED` |
| Settlement → FinancialAccount | `Settlement_shopId_financialAccountId_fkey`: `(shopId,financialAccountId) → FinancialAccount(shopId,id)`؛ `RESTRICT/CASCADE` | relation ساده `financialAccountId → id` | financialAccountId اختیاری؛ target unique مرکب دارد | `SQL_STRONGER_THAN_PRISMA` |
| SettlementLine → Settlement | `SettlementLine_shopId_settlementId_fkey`: `(shopId,settlementId) → Settlement(shopId,id)`؛ `RESTRICT/CASCADE` | relation ساده `settlementId → id` | settlementId و shopId required؛ target unique مرکب دارد | `SQL_STRONGER_THAN_PRISMA` |
| SettlementLine → Payment | `SettlementLine_shopId_paymentId_fkey`: `(shopId,paymentId) → Payment(shopId,id)`؛ `RESTRICT/CASCADE` | relation ساده `paymentId → id` | paymentId اختیاری؛ target unique مرکب دارد | `SQL_STRONGER_THAN_PRISMA` |
| SettlementLine → Refund | `SettlementLine_shopId_refundId_fkey`: `(shopId,refundId) → Refund(shopId,id)`؛ `RESTRICT/CASCADE` | relation ساده `refundId → id` | refundId اختیاری؛ target unique مرکب دارد | `SQL_STRONGER_THAN_PRISMA` |
| TreasuryMovement → FinancialAccount (from) | `TreasuryMovement_shopId_fromFinancialAccountId_fkey`: `(shopId,fromFinancialAccountId) → FinancialAccount(shopId,id)`؛ `RESTRICT/CASCADE` | relation با نام `TreasuryMovementFrom` و fields ساده `fromFinancialAccountId → id` | fromFinancialAccountId اختیاری؛ target unique مرکب دارد | `SQL_STRONGER_THAN_PRISMA` |
| TreasuryMovement → FinancialAccount (to) | `TreasuryMovement_shopId_toFinancialAccountId_fkey`: `(shopId,toFinancialAccountId) → FinancialAccount(shopId,id)`؛ `RESTRICT/CASCADE` | relation با نام `TreasuryMovementTo` و fields ساده `toFinancialAccountId → id` | toFinancialAccountId اختیاری؛ target unique مرکب دارد | `SQL_STRONGER_THAN_PRISMA` |

**نکات تطبیق:**
1. نام FKهای مرکب بالا از migration واقعی استخراج شده‌اند؛ برای relationهای اختیاری، SQL از رفتار پیش‌فرض MATCH SIMPLE استفاده می‌کند مگر آنکه DDL صریحاً خلاف آن را تعیین کند. NULL بودن account/payment/refund اختیاری به‌عنوان رابطهٔ برقرارشده یا تخلف tenant شمرده نمی‌شود.
2. در FinancialAccount، Payment، PaymentAllocation→Order، Settlement، SettlementLine و TreasuryMovement، migration علاوه بر FK مرکب، FK سادهٔ اولیه را نیز نگه می‌دارد. این‌ها constraintهای هم‌معنا/تکراری از نظر ارجاع‌اند؛ حذف هیچ‌کدام در این مرحله پیشنهاد یا اجرا نمی‌شود.
3. برای سه relation دارای relation مرکب در Prisma (PaymentAttempt→Payment، PaymentAllocation→Payment، Refund→Payment)، schema و SQL از نظر tenant tuple هم‌راستا هستند.
4. Prisma schema باید در یک مرحلهٔ جداگانه با relationهای مرکب SQL قوی‌تر هم‌تراز شود؛ پیش از هر تغییر باید `prisma validate`، تولید Client، migrate diff و replay روی دیتابیس خالی اثبات کنند که FK موجود drop یا duplicate ناخواسته نمی‌شود.
5. این ماتریس، SQL migration source را نشان می‌دهد؛ validated بودن constraint در catalog نصب‌شده از روی متن migration قابل استنتاج نیست.

### 11.60.4 — Reservation exclusion و Branch reference pattern

**Reservation overlap:**
- migration `20260914035955_reservation_overlap_constraint` و فایل ریشه `constraint.sql` دارای Git blob SHA یکسان هستند؛ پس محتوای دو artifact در این snapshot یکسان است.
- constraint با نام `reservation_overlap_exclude` از نوع GiST exclusion است: `tableId WITH =` و `tsrange(startTime,endTime) WITH &&`؛ predicate فقط statusهای `PENDING` و `CONFIRMED` را دربر می‌گیرد.
- shopId در exclusion key یا predicate نیست؛ بنابراین این قید tenant-scoped نیست و tableIdهای برابر در دو Shop نیز در سطح تعریف فعلی از یکدیگر تفکیک نمی‌شوند.
- مدل رسمی Table و منبع قطعی مالکیت tableId وجود ندارد؛ اصلاح scope، اضافه‌کردن Branch یا ساخت Table model نیازمند ADR و migration جداگانه است. `TEN-P0-RES-002` تا آن زمان BLOCKED می‌ماند.

**الگوی مثبت Branch:**
- `Warehouse(shopId,branchId) → Branch(shopId,id)` با `Warehouse_shopId_branchId_fkey)،
- `Order(shopId,branchId) → Branch(shopId,id)` با `Order_shopId_branchId_fkey`,
- `JournalVoucher(shopId,branchId) → Branch(shopId,id)` با `JournalVoucher_shopId_branchId_fkey`.
این migrationها نمونهٔ معتبر source-level برای relation مرکب هستند؛ وجودشان جایگزین طراحی tenant key برای Stock، LedgerEntry یا PurchaseInvoice نیست.

### 11.60.5 — Deploy ownership و migration history

- workflow `.github/workflows/ci.yml` در job با عنوان `typecheck + test + migration`، پس از Prisma Client generation، دستور `pnpm exec prisma migrate deploy --schema=packages/database/prisma/schema.prisma` را اجرا می‌کند.
- این workflow یک PostgreSQL 16 موقت در CI می‌سازد و migrationها را روی دیتابیس تمیز replay می‌کند؛ این کار به‌تنهایی catalog دیتابیس production یا migration history محیط‌های دیگر را اثبات نمی‌کند.
- در workflow بررسی‌شده، فراخوانی مستقلی برای مسیر ریشه `constraint.sql` وجود ندارد. با این حال blob آن با migration رزرو یکسان است و نسخهٔ migration از مسیر `prisma migrate deploy` اجرا می‌شود.
- scriptهای package بررسی‌شده شامل `test`, `build`, `lint`, `dev`, `dev:local` و scriptهای database برای `prisma generate` و `prisma migrate dev` هستند؛ script صریحی که root `constraint.sql` را اجرا کند در این فایل‌ها مشاهده نشد.
- **Deploy owner محیط production UNKNOWN:** از CI و package scripts نمی‌توان مسئول/سازوکار deploy واقعی تمام محیط‌ها را تعیین کرد. باید pipeline، release procedure، secrets/environment protection و `_prisma_migrations` همان محیط از مالک زیرساخت دریافت شود.
- migration history نصب‌شده، applied_at، checksum، drift و وضعیت هر constraint در تمام محیط‌ها همچنان UNKNOWN است.

### 11.60.6 — واژگان وضعیت و نتیجهٔ source-level

| Status | معنی |
|---|---|
| `PRISMA_AND_SQL_SOURCE_ALIGNED` | relation و tuple مورد انتظار در Prisma و migration source با هم منطبق‌اند |
| `SQL_STRONGER_THAN_PRISMA` | SQL migration قید مرکبی دارد که Prisma relation آن را کامل مدل نمی‌کند |
| `PRISMA_ONLY` | relation/constraint در Prisma تعریف شده ولی DDL متناظر در migrationهای بررسی‌شده پیدا نشده است؛ نیازمند recheck |
| `SQL_ONLY` | DDL در SQL وجود دارد ولی Prisma relation متناظر ندارد |
| `SCHEMA_GAP` | relation، tenant key، target unique یا ownership لازم در source وجود ندارد |
| `LIVE_CATALOG_UNKNOWN` | وضعیت نصب، validated بودن، index و migration history بدون snapshot/catalog قابل تأیید نیست |

**نتیجهٔ ماتریس:**
- Stock، LedgerEntry، PurchaseInvoice، Order→Customer/Shift و Reservation→Customer/Table در سطح tenant integrity دارای `SCHEMA_GAP` هستند.
- چند FK مرکب Payments در SQL از Prisma قوی‌ترند؛ سه relation PaymentAttempt/PaymentAllocation-payment/Refund در هر دو source هم‌راستا هستند.
- Reservation exclusion در source فاقد shop scope است.
- Branch composite FKها الگوی مثبت و قابل استفاده برای طراحی بعدی‌اند.
- وضعیت واقعی catalog برای **تمام ردیف‌ها** `LIVE_CATALOG_UNKNOWN` است؛ هیچ constraint نصب‌شده‌ای validated اعلام نمی‌شود.

### 11.60.7 — Blockerها و کارهای ممنوع تا تصویب

1. **Stock:** تعریف مالکیت و unique targetهای `Ingredient(shopId,id)` و `Warehouse(shopId,id)`، بررسی duplicate stock rows و diagnostic cross-tenant پیش از remediation.
2. **LedgerEntry:** تصمیم رسمی درباره افزودن shopId؛ اثبات مالکیت هر دو parent (Voucher و Account)؛ موارد null/mismatch باید quarantine شوند، نه اینکه از یک parent به‌تنهایی حدس زده شوند.
3. **PurchaseInvoice:** تصمیم درباره Supplier global یا tenant-owned، طراحی profile/link در صورت global بودن، افزودن tenant key به فاکتور فقط پس از evidence معتبر و بررسی invoice item lineage. unique سراسری invoiceNumber فعلاً دست‌نخورده می‌ماند.
4. **Order:** تصمیم درباره Customer مشترک/global و Shift tenant-owned؛ nullهای اختیاری جداگانه طبقه‌بندی شوند؛ سیاست حذف/جداکردن تاریخی پیش از تغییر SET NULL تصویب شود.
5. **Reservation:** طراحی Table/Area و ownership رسمی، سپس exclusion tenant-scoped؛ هیچ tableId به Shop خاصی نسبت داده نمی‌شود.
6. **Payments:** حفظ FKهای مرکب SQL موجود، بررسی FKهای سادهٔ تکراری، و طراحی Prisma parity بدون ایجاد constraint دوم یا حذف ناخواستهٔ قید موجود.
7. هیچ backfill، DDL، migration، اصلاح داده، quarantine عملیاتی یا deploy از این مرحله مجاز/اجرا نشده است.

### 11.60.8 — معیار پذیرش و چک‌لیست

- [x] Prisma schema و migrationهای مبنای P0 از شاخه و commit مشخص خوانده شدند.
- [x] nullable بودن ستون‌های مهم، نبود shopId در LedgerEntry/PurchaseInvoice، و نبود Table model در source تأیید شد.
- [x] FKهای ساده و مرکب Payments با نام، tuple، target و delete/update action از migration source استخراج شدند.
- [x] FKهای مرکب موجود در Prisma از FKهایی که فقط SQL دارد جدا شدند.
- [x] Reservation exclusion، predicate و نبود shop scope ثبت شد.
- [x] workflow CI و package scripts برای deploy ownership بررسی شدند؛ deploy owner production نامشخص باقی ماند.
- [ ] snapshot PostgreSQL مورد تأیید با شناسه و زمان مشخص فراهم شود.
- [ ] `pg_constraint` شامل conname، contype، convalidated، confrelid، conkey/confkey و delete/update action استخراج شود.
- [ ] `pg_indexes` و unique target tupleهای واقعی با source registry مقایسه شوند.
- [ ] `_prisma_migrations` و checksumها در هر محیط هدف reconcile شوند.
- [ ] clean replay، `prisma validate/generate` و schema/migration drift بررسی شوند.
- [ ] تست منفی دو-Shop برای هر FK مرکب و تست مثبت same-Shop روی PostgreSQL واقعی اجرا شود.
- [ ] تمام اختلاف‌ها دارای evidence، owner، تصمیم و sign-off باشند.

**گام بعدی 11.61:** «P0 live catalog capture & migration-history reconciliation runbook»؛ تعریف خروجی دقیق queryهای read-only برای catalog و `_prisma_migrations`، قالب مقایسه با این ماتریس و گزارش drift. تا وقتی snapshot/دسترسی فقط‌خواندنی فراهم نشده، هیچ مقدار catalog یا validated state پر نخواهد شد.

**محدودهٔ تغییر این مرحله:** فقط `docs/PRODUCT-ROADMAP.md`. هیچ schema، migration، router، service، worker، test، seed، UI یا دیتابیس تغییر نکرده است. PR شماره 1 باید Draft و unmerged باقی بماند.


## 11.61 — P0 live catalog capture & migration-history reconciliation runbook

**هدف:** فراهم‌کردن روش استاندارد و قابل تکرار برای گرفتن evidence از PostgreSQL snapshot و تطبیق آن با source-level matrix مرحله 11.60. این مرحله فقط runbook و query contract را تعریف می‌کند؛ در این نشست هیچ اتصال به دیتابیس، snapshot، production، staging یا اجرای query catalog انجام نشده است.

### 11.61.1 — وضعیت و مرز اجرا

- وضعیت: `RUNBOOK READY / EXECUTION BLOCKED — NO DATABASE SNAPSHOT OR READ-ONLY ACCESS PROVIDED`.
- آخرین commit source بررسی‌شده پیش از این سند: `bf609783c7727ee911bdc9136a6e1180c3922a8d`.
- CI Run #523 برای همین SHA با نتیجه `success` ثبت شده است؛ این نتیجه فقط pipeline تعریف‌شده در workflow را اثبات می‌کند، نه catalog محیط‌های مستقر.
- Workflow فعلی سرویس PostgreSQL 16 و Redis 7 را فراهم می‌کند و دستور `prisma migrate deploy --schema=packages/database/prisma/schema.prisma` را روی دیتابیس آزمایشی clean اجرا می‌کند. این clean replay با catalog production یا تاریخچه migration محیط‌های واقعی یکی نیست.
- هیچ connection string، credential، host، IP، نام کاربری یا داده عملیاتی نباید در Git، issue، PR یا خروجی عمومی ثبت شود.
- خروجی‌های catalog باید از snapshot ایزوله و role فقط‌خواندنی گرفته شوند. اتصال به production primary برای این کار مجاز نیست.

### 11.61.2 — پیش‌شرط و هویت snapshot

پیش از اجرای queryها، مالک داده/زیرساخت باید این موارد را در Run Manifest تأیید کند:

| فیلد | الزام |
|---|---|
| snapshot_id | شناسه غیرمحرمانه و یکتا |
| snapshot_created_at | زمان ایجاد snapshot با timezone |
| restored_at | زمان restore در محیط ایزوله |
| source_environment | نام طبقه‌بندی‌شده مثل staging/prod؛ بدون host یا secret |
| database_name | نام منطقی دیتابیس؛ در گزارش عمومی در صورت حساسیت redact شود |
| postgres_version | خروجی `version()` و `server_version_num` |
| schema_scope | schemaهای بررسی‌شده، حداقل `public` در صورت استفاده پروژه |
| readonly_role | نام role محدودشده و مرجع تأیید دسترسی |
| transaction_mode | `REPEATABLE READ READ ONLY` |
| repo_commit / schema_blob_sha | نسخه دقیق source مورد مقایسه |
| migration_set_hash | hash manifest مرتب‌شده migrationها |
| operator / approval_ref | اجراکننده و مجوز |
| limitations | snapshot lag، redaction، schemaهای خارج از scope و queryهای ناموفق |

**کنترل دسترسی:** role باید فقط SELECT روی catalogهای لازم و جدول `_prisma_migrations` داشته باشد؛ دسترسی CREATE/ALTER/DROP/INSERT/UPDATE/DELETE، اجرای functionهای ناشناخته و دسترسی به secretها لازم نیست. مالک snapshot باید قبل از اجرا restore را از نظر کامل‌بودن و زمان مبنا تأیید کند.

### 11.61.3 — پروتکل ثابت اجرای session

1. snapshot را در محیط جداگانه restore و شناسه/زمان آن را ثبت کنید.
2. با role فقط‌خواندنی متصل شوید؛ connection string در manifest یا log قرار نگیرد.
3. PostgreSQL version، database identity و schema scope را ثبت کنید.
4. یک transaction با isolation سطح `REPEATABLE READ` و حالت `READ ONLY` باز کنید.
5. statement timeout و lock timeout محدود و مقادیرشان ثبت شوند؛ timeout نباید به نتیجه صفر تعبیر شود.
6. queryها فقط به ترتیب registry زیر اجرا شوند؛ هر خطا با status `FAILED`، SQLSTATE و query ID ثبت شود، بدون آنکه متن حساس یا داده شخصی به گزارش عمومی راه یابد.
7. queryهای metadata و aggregate بر query نمونه‌ای اولویت دارند؛ هیچ ردیف مالی/شخصی خام export نشود.
8. پس از اجرای موفق یا ثبت خطاها، transaction بسته و artifactهای manifest و خروجی immutable ذخیره شوند.
9. hash خروجی canonical‌شده محاسبه و با run manifest پیوند داده شود.
10. هر اجرای بعدی روی snapshot تازه run_id مستقل دارد؛ نتیجه snapshot قدیمی به‌عنوان وضعیت فعلی production بازنویسی نشود.

الگوی شروع session:

```sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '3s';

SELECT
  current_database() AS database_name,
  current_setting('server_version_num') AS server_version_num,
  version() AS postgres_version,
  current_setting('search_path') AS search_path,
  transaction_timestamp() AS captured_at;
```

این قطعه فقط الگوی مستندشده است و در این مرحله اجرا نشده است. پس از اتمام، `ROLLBACK` برای بستن transaction فقط‌خواندنی قابل استفاده است.

### 11.61.4 — Query registry برای Catalog

| Query ID | هدف | داده خروجی | وضعیت |
|---|---|---|---|
| TEN-P0-CAT-001 | هویت snapshot و version | database، version، زمان transaction، search_path | READY / NOT RUN |
| TEN-P0-CAT-002 | کشف schema و جدول‌های هدف | schema، relation name، relation kind، وجود جدول migration | READY / NOT RUN |
| TEN-P0-CAT-003 | کشف constraintها | نام، نوع، validated، deferrable، جدول child/parent، تعریف SQL | READY / NOT RUN |
| TEN-P0-CAT-004 | تطبیق ترتیب ستون‌های FK | child columns و parent columns با ordinal position | READY / NOT RUN |
| TEN-P0-CAT-005 | کشف indexها و unique tupleها | index name، unique، valid، ready، definition | READY / NOT RUN |
| TEN-P0-CAT-006 | extension و exclusion prerequisites | extension name/version و constraint definition | READY / NOT RUN |
| TEN-P0-MIG-001 | وجود و ساختار migration history | وجود `_prisma_migrations` و ستون‌های آن | READY / NOT RUN |
| TEN-P0-MIG-002 | خلاصه migration history | migration name، checksum، start/finish، rolled back، applied steps | READY / NOT RUN |
| TEN-P0-MIG-003 | اختلاف source و installed history | missing source migration، installed-only، checksum mismatch، incomplete/rolled-back | READY / NOT RUN |
| TEN-P0-CMP-001 | مقایسه با ماتریس 11.60 | ALIGNED، MISSING، DEFINITION_MISMATCH، NOT_VALIDATED، SOURCE_ONLY، LIVE_ONLY | READY / NOT RUN |

### 11.61.5 — SQL مرجع برای استخراج constraintها

**TEN-P0-CAT-003 — تعریف و وضعیت constraintها**

```sql
SELECT
  child_ns.nspname AS child_schema,
  child.relname AS child_table,
  con.conname AS constraint_name,
  con.contype AS constraint_type,
  con.convalidated AS is_validated,
  con.condeferrable AS is_deferrable,
  con.condeferred AS is_initially_deferred,
  parent_ns.nspname AS parent_schema,
  parent.relname AS parent_table,
  pg_get_constraintdef(con.oid, true) AS definition,
  con.confupdtype AS update_action_code,
  con.confdeltype AS delete_action_code,
  con.confmatchtype AS match_type_code
FROM pg_constraint con
JOIN pg_class child ON child.oid = con.conrelid
JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
LEFT JOIN pg_class parent ON parent.oid = con.confrelid
LEFT JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
WHERE child_ns.nspname = 'public'
  AND child.relname IN (
    'Stock', 'Ingredient', 'Warehouse', 'JournalVoucher',
    'LedgerEntry', 'ChartOfAccount', 'PurchaseInvoice', 'Supplier',
    'Order', 'Customer', 'Shift', 'Reservation',
    'FinancialAccount', 'Payment', 'PaymentAttempt',
    'PaymentAllocation', 'Refund', 'Settlement',
    'SettlementLine', 'TreasuryMovement', 'Branch'
  )
ORDER BY child_ns.nspname, child.relname, con.conname;
```

**TEN-P0-CAT-004 — ستون‌های FK با حفظ ترتیب tuple**

```sql
SELECT
  child_ns.nspname AS child_schema,
  child.relname AS child_table,
  con.conname AS constraint_name,
  child_key.ordinality AS key_position,
  child_attr.attname AS child_column,
  parent_ns.nspname AS parent_schema,
  parent.relname AS parent_table,
  parent_attr.attname AS parent_column
FROM pg_constraint con
JOIN pg_class child ON child.oid = con.conrelid
JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
JOIN pg_class parent ON parent.oid = con.confrelid
JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
JOIN LATERAL unnest(con.conkey) WITH ORDINALITY
  AS child_key(attnum, ordinality) ON true
JOIN LATERAL unnest(con.confkey) WITH ORDINALITY
  AS parent_key(attnum, ordinality)
  ON parent_key.ordinality = child_key.ordinality
JOIN pg_attribute child_attr
  ON child_attr.attrelid = child.oid
 AND child_attr.attnum = child_key.attnum
JOIN pg_attribute parent_attr
  ON parent_attr.attrelid = parent.oid
 AND parent_attr.attnum = parent_key.attnum
WHERE con.contype = 'f'
  AND child_ns.nspname = 'public'
ORDER BY child.relname, con.conname, child_key.ordinality;
```

**TEN-P0-CAT-005 — indexها و unique target tupleها**

```sql
SELECT
  schemaname,
  tablename,
  indexname,
  indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN (
    'Ingredient', 'Warehouse', 'JournalVoucher', 'ChartOfAccount',
    'Supplier', 'Customer', 'Shift', 'Order',
    'FinancialAccount', 'Payment', 'Settlement', 'Refund'
  )
ORDER BY tablename, indexname;
```

برای وضعیت فنی indexها (valid/ready و unique بودن)، خروجی تکمیلی زیر با `pg_index` و `pg_class` گرفته شود:

```sql
SELECT
  ns.nspname AS schema_name,
  tbl.relname AS table_name,
  idx.relname AS index_name,
  i.indisunique AS is_unique,
  i.indisvalid AS is_valid,
  i.indisready AS is_ready,
  pg_get_indexdef(i.indexrelid) AS definition
FROM pg_index i
JOIN pg_class tbl ON tbl.oid = i.indrelid
JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
JOIN pg_class idx ON idx.oid = i.indexrelid
WHERE ns.nspname = 'public'
ORDER BY tbl.relname, idx.relname;
```

**TEN-P0-CAT-006 — extensionها**

```sql
SELECT extname, extversion
FROM pg_extension
ORDER BY extname;
```

کدهای action در خروجی خام catalog باید با mapping مستند PostgreSQL تفسیر شوند؛ برای مثال delete action شامل NO ACTION، RESTRICT، CASCADE، SET NULL و SET DEFAULT است. گزارش باید هم code خام و هم متن normalize‌شده را نگه دارد. برای exclusion constraint، `pg_get_constraintdef` مرجع تعریف operator و predicate است؛ وجود extension به‌تنهایی اثبات اجرای موفق exclusion روی داده‌های فعلی نیست.

### 11.61.6 — کشف امن و استخراج Prisma migration history

ابتدا وجود جدول و ستون‌ها بررسی شود؛ از فرض اینکه هر دیتابیس حتماً جدول Prisma history دارد خودداری شود.

**TEN-P0-MIG-001 — کشف جدول و ستون‌ها**

```sql
SELECT
  table_schema,
  table_name,
  column_name,
  data_type,
  is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = '_prisma_migrations'
ORDER BY ordinal_position;
```

اگر جدول وجود داشت و ستون‌های مورد انتظار تأیید شدند، **TEN-P0-MIG-002** اجرا شود:

```sql
SELECT
  migration_name,
  checksum,
  started_at,
  finished_at,
  rolled_back_at,
  applied_steps_count,
  CASE
    WHEN rolled_back_at IS NOT NULL THEN 'ROLLED_BACK'
    WHEN finished_at IS NULL THEN 'INCOMPLETE'
    ELSE 'FINISHED'
  END AS migration_state
FROM public._prisma_migrations
ORDER BY started_at, migration_name;
```

- `logs` و `applied_steps_count` در خروجی عمومی لازم نیستند؛ logs ممکن است جزئیات حساس داشته باشند. در صورت نیاز، فقط در محیط محدود و پس از redaction بررسی شوند.
- `finished_at IS NULL` بدون بررسی `rolled_back_at` نباید به‌تنهایی failed تلقی شود؛ stateها جداگانه طبقه‌بندی شوند.
- اگر جدول وجود ندارد، query اجرا نشود و status برابر `HISTORY_TABLE_MISSING` ثبت شود؛ این وضعیت به‌تنهایی ثابت نمی‌کند migrationها اجرا نشده‌اند، زیرا محیط ممکن است از سازوکار دیگری استفاده کرده باشد.
- checksum فقط با migration file متناظر و الگوریتم/encoding مورد استفاده ابزار migration مقایسه شود؛ hash دلخواه از فایل جایگزین checksum Prisma نیست.

### 11.61.7 — تطبیق source manifest با installed history

1. از Git tree همان commit، تمام directoryهای زیر `packages/database/prisma/migrations/` به‌جز `migration_lock.toml` استخراج شوند.
2. نام directoryها مرتب و به‌عنوان expected source migration set ثبت شوند؛ در snapshot بررسی‌شده 24 migration directory وجود دارد.
3. نام‌های `migration_name` در `_prisma_migrations` با source set مقایسه شوند.
4. موارد source موجود و installed غایب، installed-only، duplicate، incomplete، rolled-back و checksum mismatch جداگانه گزارش شوند.
5. اختلاف نام یا checksum به‌صورت خودکار repair یا resolve نشود؛ علت ممکن است deploy ناقص، baseline متفاوت یا محیطی با source متفاوت باشد.
6. `applied_steps_count` و زمان‌ها evidence هستند، نه اثبات schema parity.
7. پس از reconcile نام و checksum، catalog constraint/index جداگانه با migration DDL مقایسه شود؛ migration history موفق لزوماً ثابت نمی‌کند هیچ drift دستی بعدی رخ نداده است.

قالب نتیجه:

| relation / migration | source expectation | live observation | classification | evidence_ref | reviewer |
|---|---|---|---|---|---|
| FK name | name + ordered child/parent tuple + action | catalog definition + convalidated | ALIGNED / MISSING / MISMATCH / NOT_VALIDATED | run/query hash | pending |
| Unique target | expected tuple | valid unique index / constraint | PRESENT / MISSING / INVALID | run/query hash | pending |
| Migration | directory + source checksum reference | history row + checksum | FINISHED / INCOMPLETE / ROLLED_BACK / ABSENT / MISMATCH | run/query hash | pending |

### 11.61.8 — Classification و fail-closed rules

| Classification | شرط |
|---|---|
| `ALIGNED_VALIDATED` | نام/tuple/action/definition با source منطبق و `convalidated=true` |
| `PRESENT_NOT_VALIDATED` | constraint موجود است ولی `convalidated=false` |
| `MISSING` | constraint مورد انتظار پس از بررسی کامل schema scope در catalog پیدا نشده است |
| `DEFINITION_MISMATCH` | constraint با نام مشابه یا tuple/action/definition متفاوت است |
| `DUPLICATE_SEMANTIC_FK` | بیش از یک FK با اثر ارجاعی هم‌معنا شناسایی شده؛ نیازمند review، نه حذف خودکار |
| `SOURCE_ONLY` | source migration تعریف دارد اما در catalog scope مشاهده نشده |
| `LIVE_ONLY` | catalog دارای قید بدون source متناظر در commit بررسی‌شده است |
| `INDEX_MISSING_OR_INVALID` | unique target لازم وجود ندارد یا index معتبر/ready نیست |
| `HISTORY_UNKNOWN` | جدول history یا مجوز/اطلاعات لازم برای reconcile موجود نیست |
| `QUERY_FAILED` | permission، timeout، restore یا SQL error؛ هیچ نتیجه صفر تولید نمی‌شود |

**قواعد مهم:**
- نبودن constraint در نتیجه query با scope ناقص یا permission denied برابر `MISSING` نیست؛ باید `QUERY_FAILED` یا `HISTORY_UNKNOWN` بماند.
- `convalidated=false` به معنی constraint نصب‌شده اما هنوز validate نشده است؛ آن را به `ALIGNED_VALIDATED` تبدیل نکنید.
- FK با نام متفاوت ولی تعریف یکسان ابتدا `DEFINITION_MATCH_NAME_DIFFERENT` ثبت و برای review ارجاع شود؛ name-only matching کافی نیست.
- ترتیب ستون‌های composite مهم است؛ tuple `(shopId,id)` با `(id,shopId)` در تطبیق کورکورانه برابر فرض نشود.
- وجود index مشابه روی ستون‌ها بدون unique بودن، ترتیب صحیح یا predicate سازگار، target unique مورد نیاز را تأمین نمی‌کند.
- catalog مشاهده‌شده فقط وضعیت snapshot زمان‌دار را نشان می‌دهد، نه تضمین وضعیت لحظه‌ای production.

### 11.61.9 — خروجی‌های مورد انتظار و حفاظت داده

هر run باید این artifactها را در مخزن evidence محدودشده تولید کند:

1. `run-manifest.json` بدون secret و connection string.
2. `catalog-constraints.json` شامل definition و validated status.
3. `catalog-fk-columns.json` با ordered tupleهای child/parent.
4. `catalog-indexes.json` شامل unique/valid/ready و definition.
5. `migration-history-redacted.json` بدون logs حساس.
6. `source-migration-manifest.json` از commit مشخص.
7. `reconciliation-report.json` با classification، evidence refs و unresolved items.
8. checksum canonical هر artifact و نتیجه نهایی sign-off.

شناسه‌های عملیاتی رکوردها، مشتریان، شماره فاکتور، جزئیات پرداخت، connection string و logs خام در گزارش GitHub/PR قرار نمی‌گیرند. نمونه‌های رکوردی، اگر واقعاً لازم باشند، باید با دسترسی محدود، حداقل‌سازی و pseudonymization جداگانه مدیریت شوند.

### 11.61.10 — چک‌لیست و معیار پذیرش

- [x] Runbook و ترتیب queryهای Catalog/Migration ثبت شدند.
- [x] SQL برای constraint definition، ordered FK columns، indexes و extensionها آماده شد.
- [x] کشف جدول `_prisma_migrations` قبل از query تاریخچه الزامی شد.
- [x] اختلاف source migration set و installed history تعریف شد.
- [x] classificationهای missing/not-validated/mismatch/query-failed از هم جدا شدند.
- [x] قواعد عدم افشای secrets و داده‌های عملیاتی ثبت شدند.
- [x] CI #523 برای SHA مبنا `bf609783c7727ee911bdc9136a6e1180c3922a8d` موفق بود؛ فقط workflow test environment را پوشش می‌دهد.
- [ ] snapshot ایزوله و مجوز کتبی فقط‌خواندنی فراهم شود.
- [ ] Query IDهای TEN-P0-CAT-001 تا 006 اجرا و hash شوند.
- [ ] Query IDهای TEN-P0-MIG-001 تا 003 اجرا و reconcile شوند.
- [ ] TEN-P0-CMP-001 با matrix مرحله 11.60 تکمیل شود.
- [ ] owner فنی/داده و مسئول زیرساخت اختلاف‌ها را بازبینی و sign-off کنند.
- [ ] هر اختلاف نیازمند remediation به ADR مستقل ارجاع شود؛ هیچ اصلاح خودکاری انجام نشود.

**نتیجهٔ 11.61:** روش capture و reconciliation آماده است، اما اجرای واقعی به snapshot و دسترسی کنترل‌شده وابسته است. تمام وضعیت‌های live catalog، validated state و migration history محیط‌های مستقر همچنان **UNKNOWN / NOT RUN** باقی می‌مانند.

**گام بعدی 11.62:** «P0 evidence review & remediation decision gate»؛ پس از دریافت evidence واقعی، یافته‌ها را به تصمیم‌های جداگانه برای Stock، LedgerEntry، PurchaseInvoice، Order، Reservation و Payments تبدیل می‌کنیم. تا پیش از آن، remediation یا migration اجرایی شروع نمی‌شود.

**محدودهٔ تغییر این مرحله:** فقط `docs/PRODUCT-ROADMAP.md`. هیچ schema، migration، router، service، worker، test، seed، UI یا دیتابیس تغییر نکرده است. PR شماره 1 باید Draft و unmerged باقی بماند.


### 11.62 — P0 evidence review & remediation decision gate

**هدف:** تبدیل source-level findings مرحلهٔ 11.60 و live-capture protocol مرحلهٔ 11.61 به یک دروازهٔ تصمیم‌گیری قابل ممیزی؛ به‌نحوی که هیچ تغییر schema، backfill، migration یا رفتار عملیاتی پیش از وجود evidence واقعی، تصمیم مالک دامنه و تأیید فنی اجرا نشود.

**وضعیت کلی:** `SOURCE_CONFIRMED / LIVE_EVIDENCE_BLOCKED / REMEDIATION_PROPOSED`

- مبنای source review همان commit و Git blob manifest ثبت‌شده در 11.60 است.
- Query registry و پروتکل capture در 11.61 آماده‌اند.
- هیچ snapshot، خروجی catalog، migration history محیط مستقر یا sign-off مالک داده در این مرحله ارائه نشده است.
- بنابراین یافته‌های زیر فقط دربارهٔ source schema و migration DDL هستند؛ وضعیت نصب‌شدهٔ constraintها، indexها، extensionها و migration history همچنان `UNKNOWN / NOT RUN` است.
- گزینه‌های remediation در این بخش طرح پیشنهادی‌اند؛ هیچ گزینه‌ای انتخاب یا تصویب نهایی نشده است.

#### 11.62.1 — وضعیت‌های رسمی Evidence Gate

| Status | معیار ورود | اثر مجاز |
|---|---|---|
| `SOURCE_CONFIRMED` | relation/nullable/DDL از commit مشخص و قابل ارجاع بررسی شده | طراحی گزینه‌ها؛ بدون تغییر دیتابیس |
| `LIVE_CONFIRMED` | snapshot معتبر، manifest کامل، query موفق و hashدار از 11.61 | تحلیل وضعیت واقعی همان snapshot |
| `OWNER_DECISION_REQUIRED` | مالکیت داده، semantics یا رفتار حذف/اشتراک هنوز تعیین نشده | ثبت گزینه‌ها و پیامدها؛ توقف تصمیم نهایی |
| `REMEDIATION_DESIGNED` | source + live evidence + ADR پیشنهادی + rollout/test/rollback آماده است | آمادهٔ بازبینی |
| `APPROVED_FOR_IMPLEMENTATION` | تصمیم دامنه و تأیید DB/platform و امنیت ثبت شده و change plan مشخص است | فقط محدودهٔ مصوب قابل پیاده‌سازی است |
| `BLOCKED` | evidence ناقص، conflict حل‌نشده، دسترسی نامعتبر یا مالک تصمیم نامشخص | هیچ backfill/DDL/deploy مجاز نیست |

**قواعد انتقال وضعیت:**
1. `SOURCE_CONFIRMED` هرگز به‌تنهایی به `LIVE_CONFIRMED` تبدیل نمی‌شود.
2. query ناموفق، scope ناقص یا snapshot نامعتبر هرگز به معنی «صفر conflict» یا `MISSING` نیست.
3. `APPROVED_FOR_IMPLEMENTATION` باید برای هر ADR و هر محدودهٔ تغییر مستقل صادر شود؛ تأیید یک حوزه به سایر حوزه‌ها سرایت نمی‌کند.
4. تغییرات destructive، حذف constraint، تبدیل nullable به NOT NULL یا backfill مالی علاوه بر approval فنی به approval مالک داده/مالی نیاز دارد.
5. هر snapshot جدید run_id و checksum مستقل دارد؛ نتیجهٔ قدیمی جایگزین evidence جدید نمی‌شود.

#### 11.62.2 — نقش‌های تصمیم‌گیر و ثبت مالکیت

نام شخص یا سازمان از روی مخزن قابل استنتاج نیست؛ نقش‌های زیر باید توسط صاحب پروژه تعیین شوند:

| Role | مسئولیت تصمیم/تأیید |
|---|---|
| Product / Domain Owner | semantics کسب‌وکار، تجربهٔ کاربر و سیاست اشتراک داده |
| Accounting / Finance Owner | دفترکل، اسناد مالی، دوره مالی، شماره‌گذاری و نگهداری سوابق |
| Data Owner / Data Steward | lineage، کیفیت داده، شواهد انتساب tenant و quarantine |
| DB / Platform Owner | snapshot، catalog، migration، lock، index و deploy |
| Security Reviewer | tenant isolation، least privilege، audit و کنترل دسترسی |
| Implementation Reviewer | بازبینی diff، migration plan، آزمون و rollback/forward-fix |

برای هر ADR باید owner، approver، تاریخ، evidence refs، گزینهٔ انتخاب‌شده، دلیل رد گزینه‌های دیگر و scope نسخه ثبت شود. تا زمان تعیین نقش‌های واقعی، owner برابر `UNASSIGNED` و approval برابر `PENDING` باقی می‌ماند.

#### 11.62.3 — ADR register باز

| ADR | حوزه | تصمیم لازم | وضعیت |
|---|---|---|---|
| `ADR-P0-STK-001` | Stock | tenant tuple، uniqueness و سیاست duplicate stock | OPEN / OWNER DECISION REQUIRED |
| `ADR-P0-LED-001` | LedgerEntry | tenant attribution و رفتار رکوردهای conflict/null | OPEN / OWNER DECISION REQUIRED |
| `ADR-P0-INV-001` | PurchaseInvoice | Supplier ownership، invoice tenant key و uniqueness شماره | OPEN / OWNER DECISION REQUIRED |
| `ADR-P0-ORD-001` | Order | Customer sharing، Shift ownership و nullable detach/delete semantics | OPEN / OWNER DECISION REQUIRED |
| `ADR-P0-RES-001` | Reservation | Table/Area model، مالکیت میز و exclusion scope | OPEN / OWNER DECISION REQUIRED |
| `ADR-P0-PAY-001` | Payments | Prisma/SQL relation parity و سیاست constraintهای سادهٔ تکراری | OPEN / DB + DOMAIN REVIEW REQUIRED |

هیچ ADR در این رجیستر تصویب‌شده تلقی نمی‌شود.

#### 11.62.4 — حوزهٔ Stock

**Source finding — 11.60.2:** `Stock.shopId`، `ingredientId` و `warehouseId` در source required هستند؛ اما FKهای فعلی به Ingredient و Warehouse فقط بر اساس ID هستند و targetهای مرکب `(shopId,id)` برای هر دو parent در source وجود ندارند. این یک source-level tenant integrity gap است؛ live state نامعلوم است.

**Live evidence موردنیاز:**
- `TEN-P0-STK-001` از 11.59 برای cross-Shop، orphan و duplicate diagnostics.
- `TEN-P0-CAT-003` و `TEN-P0-CAT-004` برای FK definition و ترتیب tuple.
- `TEN-P0-CAT-005` برای unique targetها و index valid/ready.
- `TEN-P0-CMP-001` برای تطبیق catalog با source matrix.
- شواهد duplicate باید بر اساس کلید منطقی `(shopId,ingredientId,warehouseId)` محاسبه شود؛ رکوردهای تکراری پیش از تعیین قاعدهٔ ادغام نباید خودکار حذف یا جمع شوند.

**گزینه‌های پیشنهادی:**
- A — افزودن `@@unique([shopId,id])` به Ingredient و Warehouse و FK مرکب از Stock: قوی‌ترین enforce در DB؛ نیازمند preflight، بررسی index و اثبات سازگاری تمام ردیف‌ها.
- B — فقط application validation: rollout ساده‌تر، اما امکان bypass از مسیرهای دیگر و race condition باقی می‌ماند؛ به‌تنهایی هدف نهایی قابل اتکا نیست.
- C — quarantine mismatchها و سپس اجرای گزینهٔ A: ایمن‌تر برای دادهٔ ناسازگار، اما نیازمند workflow عملیاتی و تصمیم دربارهٔ موجودی‌های متوقف‌شده است.

**تصمیم‌های مالک:** تعریف کلید منطقی Stock؛ نحوهٔ برخورد با duplicateها؛ امکان چند Stock row برای یک Ingredient/Warehouse به علت lot/batch یا واحد؛ مرجع نهایی اصلاح موجودی و مجوز release از quarantine.

**ریسک و rollout:** پیش از FK جدید باید parent tupleها و child mismatchها اندازه‌گیری شوند. unique index ممکن است با duplicateهای parent شکست بخورد؛ index بزرگ ممکن است IO/lock ایجاد کند؛ FK validation ممکن است اسکن پرهزینه داشته باشد. طرح احتمالی expand شامل unique target و FK به‌صورت NOT VALID (در صورت پشتیبانی و مناسب‌بودن DDL)، سپس validate پس از پاک‌سازی evidence-backed است. backfill برای shopId لازم فرض نمی‌شود چون در source required است؛ مقدار موجود نباید بی‌دلیل بازنویسی شود.

**Rollback / forward-fix:** قبل از enforce، feature flag یا توقف write مسیرهای ناسازگار؛ در صورت شکست validation، constraint جدید حذف/غیرفعال فقط با change plan مصوب و حفظ داده؛ بعد از پذیرش writeهای جدید، forward-fix و quarantine ارجح بر rollback داده‌ای است.

**Acceptance:** تست مثبت دو Stock در Shop مستقل؛ تست منفی cross-Shop برای Ingredient و Warehouse؛ duplicate parent/stock؛ transaction هم‌زمان؛ clean migration replay؛ Prisma validate/generate؛ catalog tuple و valid/validated checks.

**Gate:** `SOURCE_CONFIRMED / LIVE_EVIDENCE_BLOCKED / OWNER_DECISION_REQUIRED`. هیچ migration یا اصلاح stock data مجاز نیست.

#### 11.62.5 — حوزهٔ LedgerEntry

**Source finding — 11.60.2:** LedgerEntry در source فاقد `shopId` است؛ voucherId و accountId required هستند. JournalVoucher و ChartOfAccount دارای shopId nullable و target unique مرکب `(shopId,id)` هستند، اما LedgerEntry tenant key لازم برای FK مرکب را ندارد. FK به Voucher در source دارای delete cascade و FK به Account دارای restrict است؛ رفتار مالی باید immutable باقی بماند.

**Live evidence موردنیاز:**
- `TEN-P0-LED-001` برای تطبیق Shop مربوط به Voucher و Account، nullها و mismatchها.
- `TEN-P0-CAT-003/004/005` برای FKها، ordered tuple و target unique.
- `TEN-P0-MIG-001/002/003` برای تاریخچه migration و هر تغییر احتمالی بین محیط‌ها.
- گزارش aggregate conflict/null و lineage؛ هیچ ردیف خام یا اطلاعات مالی حساس در PR منتشر نشود.

**قانون انتساب پیشنهادی:** candidate shop فقط زمانی قابل طرح است که Shop مربوط به Voucher و Account هر دو non-null و دقیقاً برابر باشند. فقط یکی از دو parent، اولین Shop کاربر، مالک فعلی Shop یا شناسه/زمان رکورد برای انتساب کافی نیست. اگر parentها null یا ناسازگار باشند، رکورد در وضعیت unresolved/quarantine می‌ماند.

**گزینه‌های پیشنهادی:**
- A — افزودن `LedgerEntry.shopId` nullable در مرحلهٔ expand، تولید candidate فقط از دو parent منطبق، review و quarantine conflictها، سپس FK مرکب و NOT NULL فقط پس از اثبات پوشش کامل: enforce قوی‌تر، اما پرهزینه و حساس به دادهٔ تاریخی.
- B — حفظ مدل فعلی و enforce کردن consistency در service: بدون backfill و کم‌ریسک‌تر کوتاه‌مدت، ولی DB در برابر مسیرهای خارج از service محافظت کامل ندارد.
- C — مدل tenant attribution جداگانه با lineage/audit: مناسب اگر legacy entryها ذاتاً قابل انتساب قطعی نباشند؛ پیچیدگی query و گزارش بیشتر می‌شود.

**تصمیم‌های مالک مالی:** آیا هر LedgerEntry الزاماً متعلق به یک Shop است؟ آیا Voucher یا Account با shopId null مجاز است؟ آیا رکوردهای تاریخی conflictدار باید در گزارش عمومی بمانند، در suspense/quarantine قرار گیرند یا با سند اصلاحی جبران شوند؟ حذف/ویرایش entryهای posted ممنوع فرض می‌شود مگر policy رسمی خلاف آن را تصویب کند.

**ریسک و rollout:** افزودن ستون و backfill روی جدول بزرگ، WAL، lock و replica lag ایجاد می‌کند. cascade موجود از Voucher به LedgerEntry خطر حذف تاریخچه دارد و باید جداگانه بازبینی شود؛ اصلاح tenant نباید cascade مالی جدید بسازد. expand nullable، batchهای کوچک و resumable، immutable audit و سپس constraint validation پیشنهاد می‌شود. هیچ delete یا rewrite برای رفع mismatch انجام نشود.

**Rollback / forward-fix:** تا پیش از enforce می‌توان مصرف ستون جدید را feature-flagged نگه داشت؛ پس از ثبت دادهٔ جدید، حذف ستون یا بازگرداندن attribution توصیه نمی‌شود و forward-fix با اصلاح mapping مستند/سند اصلاحی لازم است.

**Acceptance:** مثبت برای Voucher و Account هم‌Shop؛ منفی برای اختلاف Shop؛ null parentها؛ اثبات عدم انتساب از یک parent؛ immutability و audit؛ آزمون گزارش trial balance؛ clean replay، Prisma parity و catalog checks.

**Gate:** `SOURCE_CONFIRMED / LIVE_EVIDENCE_BLOCKED / OWNER_DECISION_REQUIRED`. هیچ backfill، NOT NULL یا تغییر cascade مجاز نیست.

#### 11.62.6 — حوزهٔ PurchaseInvoice

**Source finding — 11.60.2:** PurchaseInvoice فاقد shopId است؛ supplierId و warehouseId required هستند. Supplier.shopId nullable است و Warehouse.shopId required. FKها ID-only هستند. `PurchaseInvoice.invoiceNumber` دارای unique سراسری است و در این مرحله نباید به unique مرکب یا scoped تبدیل شود.

**Live evidence موردنیاز:**
- `TEN-P0-INV-001` برای supplier/warehouse ownership agreement، invoice duplicates و orphan/conflict.
- `TEN-P0-CAT-003/004/005` برای FK و uniqueهای واقعی.
- `TEN-P0-MIG-001/002/003` برای migration history.
- lineage اقلام فاکتور، رسید انبار و هر سند مالی مرتبط باید بدون export اطلاعات حساس قابل ردیابی باشد.

**گزینه‌های پیشنهادی:**
- A — Supplier tenant-owned: shopId برای Supplier الزامی و PurchaseInvoice دارای shopId شود؛ مدل ساده‌تر برای جداسازی، اما supplier مشترک بین شعب/فروشگاه‌ها را دشوار می‌کند.
- B — Supplier به‌عنوان هویت global با SupplierProfile/ShopSupplier tenant-specific: مناسب تأمین‌کنندهٔ مشترک؛ نیازمند تصمیم دربارهٔ profile، terms، کد تأمین‌کننده و دسترسی داده.
- C — حفظ Supplier global و نگهداری ownership invoice در مدل جداگانه/association: انعطاف‌پذیر اما query و کنترل دسترسی پیچیده‌تر.

**قانون candidate attribution:** shopId فاکتور فقط وقتی candidate است که Warehouse دارای Shop مشخص باشد و Supplier نیز به همان Shop به‌طور معتبر تعلق داشته باشد؛ اختلاف یا Supplier global/null باید به تصمیم ownership/profile ارجاع شود، نه انتساب خودکار. وجود Warehouse به‌تنهایی کافی نیست.

**تصمیم‌های مالک:** Supplier global یا tenant-owned؛ مفهوم supplier profile و امکان استفادهٔ چند Shop؛ scope یکتایی invoiceNumber؛ شمارهٔ فاکتور تأمین‌کننده در سطح supplier، Shop یا کل سامانه؛ مالکیت اسناد قدیمی و فاکتورهای بدون lineage معتبر.

**ریسک و rollout:** افزودن shopId به فاکتور و FK مرکب به Warehouse/Supplier باید با طراحی Supplier ownership هماهنگ شود. حفظ global unique فعلی از collision جلوگیری می‌کند اما ممکن است رفتار چند تأمین‌کننده با شمارهٔ مشابه را محدود کند؛ تغییر آن فقط با ADR مستقل و تحلیل داده مجاز است. backfill باید بر اساس هر دو منبع و evidence رسمی باشد. lock و index build برای invoice table و impact بر گزارش/خرید بررسی شود.

**Rollback / forward-fix:** در expand ستون nullable و dual-read محدود؛ در صورت conflict، رکورد unresolved باقی بماند. پس از صدور فاکتور جدید با tenant attribution، حذف attribution یا تغییر شمارهٔ فاکتور با rollback داده‌ای ممنوع؛ forward-fix با mapping و audit.

**Acceptance:** فاکتور با Supplier/Warehouse هم-Shop؛ mismatch منفی؛ Supplier global/null؛ duplicate invoiceNumber؛ آزمون دو Shop و عدم نشت فاکتور؛ inventory receipt lineage؛ clean replay، Prisma validate/generate و catalog parity.

**Gate:** `SOURCE_CONFIRMED / LIVE_EVIDENCE_BLOCKED / OWNER_DECISION_REQUIRED`. هیچ shopId backfill یا تغییر unique شمارهٔ فاکتور مجاز نیست.

#### 11.62.7 — حوزهٔ Order

**Source finding — 11.60.2:** Order.shopId، customerId و shiftId nullable هستند؛ Customer.shopId و Shift.shopId نیز nullable هستند. FKهای فعلی Customer و Shift ID-only و با SET NULL در delete هستند. Order دارای composite unique `(shopId,id)` برای FKهای tenant-aware دیگر است، اما این به‌تنهایی Customer/Shift ownership را enforce نمی‌کند.

**Live evidence موردنیاز:**
- `TEN-P0-ORD-001` برای Customer/Shift cross-Shop و orphan.
- `TEN-P0-ORD-002` برای تفکیک nullهای تاریخی و relationهای موجود.
- `TEN-P0-CAT-003/004/005` برای FK action، tuple و unique target.
- `TEN-P0-MIG-003` برای تطبیق migration history.

**گزینه‌های پیشنهادی:**
- A — Customer هویت global و CustomerShopProfile رابطهٔ اختصاصی Shop باشد؛ Order به profile tenant-scoped متصل شود. مزیت: هویت مشترک حفظ می‌شود؛ هزینه: migration و UX مدیریت profile.
- B — Customer tenant-owned باقی بماند و هر Order فقط به Customer همان Shop متصل شود؛ ساده‌تر، اما اشتراک یک مشتری بین Shopها نیازمند duplicate identity یا mapping است.
- C — حفظ Customer nullable/global و اعتبارسنجی در service تا زمان تصمیم نهایی؛ rollout سریع‌تر اما DB tenant guarantee کامل ندارد.

برای Shift، فرض پیشنهادی tenant-owned است؛ اما هر Shift دارای Shop null باید جداگانه بررسی شود و هیچ Shopی از روی Order یا user fallback انتخاب نشود.

**تصمیم‌های مالک:** Customer shared identity یا tenant profile؛ سیاست سفارش مهمان؛ رفتار customerId null؛ Shiftهای legacy با shopId null؛ حذف Shift/Customer؛ detach کردن relation در سفارش تاریخی؛ branchless Order semantics.

**محدودیت مهم SET NULL:** افزودن FK مرکب روی `(shopId,customerId)` یا `(shopId,shiftId)` با `ON DELETE SET NULL` پیش‌فرض می‌تواند هر دو ستون child را NULL کند و در نتیجه shopId خود Order را نیز از بین ببرد. این رفتار بدون تصمیم صریح قابل قبول نیست. گزینه‌ها شامل RESTRICT + detach کنترل‌شده، FK طراحی‌شده با SET NULL فقط روی ستون relation در نسخه‌های پشتیبانی‌شده، یا relation/profile جداگانه است؛ DDL دقیق باید با PostgreSQL version و Prisma support validate شود.

**ریسک و rollout:** nullable بودن سه فیلد را یک دسته تلقی نکنید؛ Order.shopId null، Customer null و Shift null معناهای متفاوت دارند. حذف cascade/SET NULL ممکن است مسیرهای قدیمی را تغییر دهد. expand relation و dual-read باید پیش از تغییر delete action انجام شود؛ گزارش‌ها و workerها نیز باید nullable branch/shop semantics را حفظ کنند.

**Rollback / forward-fix:** تا قبل از enforce می‌توان مسیر جدید را محدود و feature-flagged کرد؛ در صورت conflict، relation detach فقط با audit و حفظ Order انجام شود. حذف یا بازنویسی Order مالی/عملیاتی به‌عنوان rollback ممنوع؛ forward-fix با نگهداری snapshot و audit.

**Acceptance:** مثبت برای Customer/Shift همان Shop؛ منفی برای cross-Shop؛ customer guest/null؛ Shift null؛ حذف parent بدون null کردن Order.shopId؛ branchless Order؛ آزمون worker، POS و گزارش‌ها؛ clean replay و Prisma/catalog parity.

**Gate:** `SOURCE_CONFIRMED / LIVE_EVIDENCE_BLOCKED / OWNER_DECISION_REQUIRED`. هیچ تغییر SET NULL، NOT NULL یا backfill مجاز نیست.

#### 11.62.8 — حوزهٔ Reservation

**Source finding — 11.60.4:** Reservation.shopId nullable است؛ customerId و tableId required scalar هستند اما relation/FK برای Customer یا Table وجود ندارد. مدل رسمی Table در Prisma موجود نیست. exclusion constraint منبع `reservation_overlap_exclude` بر `tableId WITH =` و `tsrange(startTime,endTime) WITH &&` با predicate وضعیت‌های PENDING/CONFIRMED است و shopId را در scope ندارد.

**Live evidence موردنیاز:**
- `TEN-P0-RES-001` برای overlapهای موجود، null و ناسازگاری Shop.
- `TEN-P0-RES-002` فعلاً BLOCKED تا مدل Table/Area و منبع ownership تصویب شود.
- `TEN-P0-CAT-003/004/005/006` برای exclusion definition، index و extensionهای واقعی.
- `TEN-P0-CMP-001` برای مقایسهٔ exclusion با source.
- snapshot باید PostgreSQL extensionها و operator classهای مورد نیاز را مشخص کند؛ وجود یا نسخهٔ extension از روی source حدس زده نمی‌شود.

**گزینه‌های پیشنهادی:**
- A — ساخت Table tenant-owned با `shopId` و composite unique، سپس Reservation به Table از طریق `(shopId,tableId)` متصل شود و exclusion tenant-aware بر کلید میز و بازهٔ زمانی اعمال گردد.
- B — ساخت مدل Table/Area با مالکیت Branch/Shop و حفظ table identifier مستقل؛ مناسب برای چند شعبه و layout پیچیده‌تر، ولی نیازمند طراحی lifecycle میز.
- C — نگه‌داشتن tableId scalar و کنترل overlap در service: ساده‌تر اما در race condition و writeهای خارج از service ضعیف‌تر؛ فقط راهکار موقت با محدودیت مشخص.

**تصمیم‌های مالک:** مدل Table و Area؛ مالکیت میز در سطح Shop یا Branch؛ قابلیت جابه‌جایی میز بین Branchها؛ شناسه‌های تاریخی tableId و mapping معتبر؛ سیاست Reservation بدون میز؛ رفتار مشتری guest/global؛ timezone و معنای start/end؛ statusهای مشمول exclusion.

**ریسک و rollout:** constraint فعلی ممکن است tableIdهای برابر در دو Shop را با هم conflict کند؛ حذف یا بازسازی آن می‌تواند هم‌زمانی رزرو را تحت تأثیر قرار دهد. ساخت exclusion جدید نیازمند extension/operator class مناسب و بررسی lock؛ افزودن Shop به exclusion باید همراه با Table ownership قطعی باشد. داده‌های تاریخی فاقد mapping نباید به Shop/Branch حدس زده شوند. حفظ بازهٔ نیمه‌باز/بسته و timezone semantics باید صریحاً تست شود.

**Rollback / forward-fix:** اجرای migration exclusion جدید باید با plan برای concurrent bookings و maintenance window هماهنگ شود. اگر build/validation شکست خورد، constraint قبلی را بدون بررسی وضعیت رزروهای هم‌زمان حذف نکنید؛ forward-fix یا maintenance-mode کوتاه با ثبت درخواست‌های متأثر ترجیح دارد.

**Acceptance:** دو Shop با table identifier مشابه بدون تداخل؛ دو رزرو هم‌پوشان برای یک میز در همان Shop رد شوند؛ بازه‌های غیرهم‌پوشان پذیرفته شوند؛ predicate فقط statusهای مصوب را شامل شود؛ null/unknown table و legacy mapping؛ race test واقعی PostgreSQL؛ extension و exclusion catalog validation.

**Gate:** `SOURCE_CONFIRMED / LIVE_EVIDENCE_BLOCKED / OWNER_DECISION_REQUIRED`; `TEN-P0-RES-002 = BLOCKED`. هیچ Table ownership یا historical tableId mapping ساخته نمی‌شود.

#### 11.62.9 — حوزهٔ Payments / Settlement / Treasury

**Source finding — 11.60.3:** migration SQL برای چند relation مرکب قوی‌تر از Prisma است:
- FinancialAccount → ChartOfAccount
- Payment → FinancialAccount
- PaymentAllocation → Order
- Settlement → FinancialAccount
- SettlementLine → Settlement / Payment / Refund
- TreasuryMovement → FinancialAccount از مبدأ و مقصد

Prisma و SQL در source برای PaymentAttempt → Payment، PaymentAllocation → Payment و Refund → Payment هم‌راستا هستند. در چند رابطه FK ساده و مرکب هم‌زمان در migration وجود دارد؛ حذف هیچ‌کدام از روی نام یا فرض duplicate مجاز نیست.

**Live evidence موردنیاز:**
- `TEN-P0-PAY-001` برای داده و cross-Shop integrity.
- `TEN-P0-CAT-003/004/005` برای تعریف هر FK، ترتیب ستون‌ها و unique target.
- `TEN-P0-MIG-001/002/003` برای migration history و تشخیص duplicate یا drift.
- `TEN-P0-CMP-001` برای SQL/Prisma/live reconciliation.
- بررسی جداگانهٔ nullable بودن accountId/paymentId/refundId و رفتار MATCH SIMPLE؛ NULL در relation اختیاری تخلف محسوب نمی‌شود.

**گزینه‌های پیشنهادی:**
- A — Prisma relationهای موجود را به tupleهای مرکب SQL هم‌تراز کنیم و migration DDL فقط در صورت اثبات نیاز تغییر کند؛ هدف: schema/client parity بدون constraint اضافی.
- B — SQL composite FK را حفظ کنیم و در Prisma relation ساده باقی بماند، با مستندسازی محدودیت Client و تست‌های DB-level؛ کم‌تغییرتر، اما drift قراردادی و احتمال خطای توسعه‌دهنده بیشتر می‌ماند.
- C — در صورت شناسایی FKهای سادهٔ هم‌معنا، فقط پس از catalog evidence، query plan و تأیید owner یک cleanup مستقل طراحی شود؛ حذف فوری ممنوع.

**تصمیم‌های مالک فنی/مالی:** آیا تمام relationهای مرکب موجود باید در Prisma مدل شوند؟ سیاست نگهداری FK سادهٔ legacy چیست؟ برای nullable financial accountها و settlement lineها semantics دقیق optional relation چیست؟ آیا محدودیت provider و reconciliation آینده نیازمند قید اضافه‌ای است یا خارج از این remediation است؟

**ریسک و rollout:** Prisma schema تغییرکرده ممکن است migration diff برای drop/recreate تولید کند؛ هیچ migration تولیدشده بدون بررسی SQL نباید deploy شود. constraintهای موجود نباید duplicate شوند. هر تغییر روی Payment/Settlement/Treasury می‌تواند ثبت یا تسویه مالی را متوقف کند؛ lock، index، transaction duration و سازگاری workerها بررسی شود. حفظ مبالغ، currency semantics و immutable history مستقل از این tenant parity است و نباید در این مرحله تغییر کند.

**Rollback / forward-fix:** ترجیح با حفظ constraintهای معتبر فعلی و اصلاح Prisma/client به‌صورت additive است. اگر migration diff destructive باشد، rollout متوقف شود. پس از نوشتن داده با relation جدید، forward-fix با حفظ FK معتبر و audit بر rollback destructive ارجح است.

**Acceptance:** دو Shop و relationهای مثبت/منفی برای هر 6 گروه SQL-stronger؛ nullable optional relationها؛ اثبات عدم duplicate FK؛ Prisma validate/generate؛ migrate diff بدون drop ناخواسته؛ clean PostgreSQL replay؛ catalog check برای ordered tuple، validated و valid index؛ unit و integration tests.

**Gate:** `SOURCE_CONFIRMED / LIVE_EVIDENCE_BLOCKED / OWNER_DECISION_REQUIRED`. هیچ FK حذف، اضافه یا بازمدل‌سازی نشده است.

#### 11.62.10 — الگوی rollout مشترک برای هر ADR مصوب

هر change plan بعد از approval باید این مراحل را جداگانه و قابل توقف طی کند:

1. **Freeze & baseline:** ثبت commit، schema blob، migration set، snapshot/run_id، counts و checksum؛ freeze تغییرات متعارض در همان حوزه.
2. **Preflight:** اجرای diagnostics read-only، بررسی duplicate/orphan/null/conflict، اندازه جدول، index، lock budget، WAL و replica lag.
3. **ADR approval:** ثبت owner و approver واقعی، انتخاب گزینه، دلیل، محدودیت‌ها و acceptance criteria.
4. **Expand:** فقط ستون/unique/index/FKهای additive و backward-compatible؛ ابتدا nullable و بدون حذف رفتار قدیمی، مگر plan مصوب خلاف آن را توجیه کند.
5. **Backfill:** batch کوچک، resumable، idempotent، با checkpoint و rate limit؛ فقط از lineage قطعی و دو منبع مستقل در موارد تعیین‌شده؛ هیچ fallback حدسی.
6. **Quarantine:** conflictها با reason code، evidence ref، actor، timestamp و مسیر review ثبت شوند؛ رکورد مالی/عملیاتی حذف یا بی‌صدا اصلاح نشود.
7. **Enforce:** پس از صفرشدن موارد unresolved در scope مصوب، constraint اضافه/validate و unique/index با روش متناسب ساخته شود؛ NOT VALID جایگزین بررسی داده نیست.
8. **Prisma parity:** validate، generate، migration diff و replay؛ بررسی SQL واقعی تولیدشده برای جلوگیری از drop/recreate ناخواسته.
9. **Application rollout:** تغییر query/service/worker به‌صورت staged و تحت monitoring؛ هیچ tenant fallback جدیدی اضافه نشود.
10. **Contract:** فقط پس از گذشت دورهٔ مشاهده و تأیید، حذف مسیر/constraint قدیمی با ADR جداگانه و plan بازیابی انجام شود.

**Rollback و recovery مشترک:** rollback کد به‌تنهایی rollback داده یا schema نیست. برای هر migration باید قبل از اجرا مشخص شود که rollback امن است یا فقط forward-fix مجاز خواهد بود. برای اسناد مالی و سفارش‌های تاریخی، حذف/بازنویسی destructive پیش‌فرضاً ممنوع است. در صورت عدم قطعیت، توقف rollout، حفظ داده و quarantine از حدس و پاک‌سازی سریع اولویت دارد.

#### 11.62.11 — معیارهای پذیرش سراسری

- [x] source findings شش حوزه با 11.60 و query registry با 11.61 پیوند داده شدند.
- [x] live evidence ناموجود به‌صورت UNKNOWN/BLOCKED حفظ شد؛ هیچ یافتهٔ source به live fact تبدیل نشد.
- [x] شش ADR مستقل با وضعیت OPEN ثبت شدند.
- [x] گزینه‌های remediation به‌عنوان پیشنهاد و همراه با پیامدها ثبت شدند؛ تصمیم قطعی جعل نشد.
- [x] خطرهای backfill، FK، nullability، delete action، duplicate، index، lock، migration replay و Prisma parity پوشش داده شدند.
- [x] rollout، rollback/forward-fix و acceptance test برای هر حوزه تعریف شدند.
- [x] نقش‌های owner/approver تعریف شدند، بدون جعل نام اشخاص.
- [ ] snapshot ایزوله و manifest معتبر برای اجرای 11.61 فراهم شود.
- [ ] queryهای 11.59/11.61 اجرا و evidence hashدار ثبت شوند.
- [ ] ownerهای واقعی و approverها برای هر ADR تعیین شوند.
- [ ] تصمیم‌های شش ADR ثبت و sign-off شوند.
- [ ] remediation plan هر حوزه به `REMEDIATION_DESIGNED` و سپس در صورت approval به `APPROVED_FOR_IMPLEMENTATION` برسد.
- [ ] فقط پس از approval صریح، implementation و migration آغاز شود.

**نتیجهٔ 11.62:** دروازهٔ تصمیم‌گیری و شش طرح پیشنهادی remediation آماده است؛ اما به علت نبود snapshot و owner approval، هر شش حوزه در وضعیت `PROPOSED / BLOCKED — LIVE EVIDENCE REQUIRED` باقی می‌مانند. این مرحله مجوز اجرای اصلاحات نیست.

**گام بعدی 11.63:** P0 evidence intake & owner decision package — آماده‌سازی قالب تحویل امن evidence واقعی، ثبت run manifest و review خروجی queryها؛ سپس تبدیل هر ADR از OPEN به تصمیم مستند. تا زمان دریافت evidence و تصویب مالک، هیچ DDL یا backfill اجرا نمی‌شود.

**محدودهٔ تغییر 11.62:** فقط `docs/PRODUCT-ROADMAP.md`. هیچ schema، migration، router، service، worker، test، seed، UI یا دیتابیس تغییر نکرده است. PR شماره 1 باید Draft و unmerged باقی بماند.


### 11.63 — P0 evidence intake & owner decision package

**هدف:** تعریف یک مسیر امن، تکرارپذیر و قابل ممیزی برای دریافت خروجی‌های read-only مرحلهٔ 11.61، اعتبارسنجی آن‌ها در برابر source matrix مرحلهٔ 11.60، و آماده‌کردن شش ADR مرحلهٔ 11.62 برای تصمیم‌گیری صاحبان دامنه. این مرحله صرفاً intake و review است؛ اجرای query روی دیتابیس واقعی، تغییر schema یا تصمیم‌گیری به‌جای owner انجام نمی‌شود.

**وضعیت:** `INTAKE CONTRACT READY / LIVE EVIDENCE NOT RECEIVED / ADR APPROVAL PENDING`

- آخرین source baseline این مرحله، branch `docs/accounting-phase-1-audit` و commit ثبت‌شده در PR است؛ هنگام هر intake باید SHA دقیق همان لحظه در manifest درج شود.
- CI شمارهٔ 525 برای commit `af1fc02e43690beba61200c3b5a02a7decdaa34c` موفق شده است؛ این فقط نتیجهٔ workflow همان commit است و evidence دیتابیس محسوب نمی‌شود.
- در این مرحله هیچ snapshot، catalog export، migration history واقعی، نام owner یا sign-off دریافت نشده است.
- هیچ دادهٔ واقعی یا فرضی در این سند ساخته نشده است؛ نمونه‌های زیر قالب خالی‌اند.

#### 11.63.1 — مرزهای intake و مسیرهای مجاز

**روش‌های قابل قبول دریافت:**
1. خروجی ساختاریافته و redacted queryهای 11.61 از snapshot ایزوله و read-only.
2. manifest اجرای query و checksum مستقل هر artifact.
3. پاسخ رسمی owner برای هر ADR، شامل گزینهٔ انتخاب‌شده، دلیل، محدودیت‌ها و تأییدکننده.
4. گزارش review فنی با ارجاع به artifact ID و query ID، نه کپی دادهٔ خام حساس در متن PR.

**موارد غیرقابل قبول:**
- اتصال مستقیم و بدون هماهنگی به production یا درخواست password/connection string در چت یا PR.
- فایل کامل backup دارای اطلاعات مشتری، رمزها، tokenها، دادهٔ کارت یا اطلاعات شخصی غیرضروری.
- screenshot بدون query ID، snapshot ID، زمان، scope و مشخصات اجرا.
- خروجی query که خطا/timeout/permission denial آن حذف شده یا به‌عنوان نتیجهٔ صفر ثبت شده باشد.
- ادعای «production verified» بر پایهٔ clean CI replay یا Prisma schema به‌تنهایی.
- استفاده از دادهٔ نمونه، staging یا یک Shop به‌جای snapshot مورد تأیید برای نتیجه‌گیری دربارهٔ تمام tenantها.

**حداقل‌سازی داده:** تا جای ممکن فقط aggregate count، constraint definition، ordered column tuple، index definition/status، extension name/version و migration metadata دریافت شود. شناسه‌های شخصی، ایمیل، تلفن، نام مشتری/تأمین‌کننده، شرح سند، مبلغ و محتوای آزاد نباید وارد artifact شوند مگر ضرورت مشخص، مجوز مالک داده و روش redaction ثبت شده باشد. برای نمونه‌های conflict از pseudonymous stable key استفاده شود؛ mapping واقعی جدا از evidence package و نزد مالک داده باقی بماند.

#### 11.63.2 — ساختار بستهٔ شواهد

هر اجرای مستقل باید یک پوشه/بسته با شناسهٔ غیرقابل‌تکرار داشته باشد. نام پیشنهادی:
`P0-EVIDENCE-<environment-alias>-<UTC-date>-<run-id>/`

فایل‌های مورد انتظار:

| Artifact | محتوا | الزامی |
|---|---|---|
| `00-run-manifest.json` | هویت snapshot، commit/schema/migration hashes، اجراکننده و محدودیت‌ها | بله |
| `01-query-registry.json` | query ID، version، SQL hash، start/end، status و row count | بله |
| `02-catalog-constraints.json` | FK/unique/check/exclusion و validated state | بله |
| `03-catalog-fk-columns.json` | ordered child/parent columns و actions | بله |
| `04-catalog-indexes.json` | index definition، valid/ready، predicate و uniqueness | بله |
| `05-catalog-extensions.json` | extension name/version/schema | بله |
| `06-migration-history-redacted.json` | migration name/checksum/timestamps/rolled-back/finished state بدون secrets | بله |
| `07-source-migration-manifest.json` | 24 migration directory و source checksum از commit معین | بله |
| `08-reconciliation-report.json` | source/live classification و unresolved items | بله |
| `09-artifact-checksums.txt` | SHA-256 تمام فایل‌های تحویلی | بله |
| `10-owner-decisions.json` | تصمیم و approval برای ADRها | تا مرحلهٔ approval |
| `11-review-log.md` | نتیجهٔ بازبینی و ارجاع به artifactها | بله |

فایل‌های خارج از scope، dump کامل دیتابیس، log دارای secret یا raw customer rows نباید به این بسته اضافه شوند.

#### 11.63.3 — قالب Run Manifest

قالب الزامی با مقادیر واقعی در زمان اجرا تکمیل شود؛ مقدار نامعلوم باید `UNKNOWN` باشد، نه مقدار حدسی:

```json
{
  "manifest_version": "tenant-p0-evidence/1.0.0",
  "run_id": "REPLACE_WITH_UNIQUE_RUN_ID",
  "environment_alias": "REDACTED_ENVIRONMENT_LABEL",
  "snapshot_id": "REQUIRED_SNAPSHOT_IDENTIFIER",
  "snapshot_created_at_utc": "REQUIRED_ISO8601_TIMESTAMP",
  "restored_at_utc": "REQUIRED_ISO8601_TIMESTAMP",
  "database_name_alias": "REDACTED_DATABASE_ALIAS",
  "postgres_version": "REQUIRED_EXACT_VERSION",
  "schema_scope": ["public"],
  "transaction_mode": "REPEATABLE READ READ ONLY",
  "database_role": "READ_ONLY_AUDIT_ROLE",
  "repository": "Ayob1371/shop-monorepo",
  "branch": "docs/accounting-phase-1-audit",
  "commit_sha": "EXACT_SOURCE_COMMIT",
  "schema_blob_sha": "EXACT_SCHEMA_BLOB",
  "migration_set_hash": "SHA256_OF_SORTED_MIGRATION_MANIFEST",
  "query_bundle_version": "tenant-p0-diagnostics/1.0.0",
  "operator_alias": "APPROVED_OPERATOR_ALIAS",
  "approval_reference": "CHANGE_OR_ACCESS_APPROVAL_ID",
  "started_at_utc": "REQUIRED_ISO8601_TIMESTAMP",
  "completed_at_utc": "REQUIRED_ISO8601_TIMESTAMP",
  "limitations": [],
  "redaction_profile": "P0-MINIMUM-NECESSARY/1.0",
  "artifact_hash_algorithm": "SHA-256"
}
```

این قالب فقط نمونهٔ ساختاری است؛ placeholderها evidence محسوب نمی‌شوند. هر تغییر در snapshot، source commit، query bundle یا schema scope یک run مستقل می‌سازد و نتایج runهای متفاوت نباید بدون reconciliation ادغام شوند.

#### 11.63.4 — ثبت وضعیت هر Query

برای هر Query ID از 11.59/11.61 یک رکورد مستقل با فیلدهای زیر لازم است:

- `query_id` و `query_bundle_version`
- `sql_sha256` و نسخهٔ پارامترهای مجاز (بدون secret)
- `started_at_utc` و `completed_at_utc`
- `execution_status`: یکی از `SUCCESS`, `FAILED`, `TIMED_OUT`, `PERMISSION_DENIED`, `NOT_RUN`, `BLOCKED`
- `row_count` فقط در صورت اجرای موفق؛ در غیر این صورت null
- `result_sha256` فقط برای خروجی canonical موفق
- `scope_complete` و توضیح هر محدودیت
- `error_class` بدون query text حساس یا credential
- `review_status`: `PENDING`, `ACCEPTED`, `REJECTED`, `NEEDS_RERUN`

**قواعد:** `FAILED`, `TIMED_OUT`, `PERMISSION_DENIED`, `NOT_RUN` و `BLOCKED` هرگز معادل count=0 نیستند. خروجی ناقص یا scope ناقص نمی‌تواند برای صدور `LIVE_CONFIRMED` استفاده شود. query موفق با zero rows تنها وقتی «صفر مورد» معنا دارد که query، scope و snapshot به‌طور مستقل تأیید شده باشند.

#### 11.63.5 — پروتکل بررسی و پذیرش بسته

بازبینی به ترتیب زیر انجام شود:

1. **Identity check:** run_id یکتا، snapshot ID و زمان‌ها، PostgreSQL version، source SHA، schema blob و migration hash کامل باشند.
2. **Access check:** نقش read-only و scope فقط خواندنی ثبت شده باشد؛ وجود write/DDL privilege یا نامشخص‌بودن privilege موجب رد بسته است.
3. **Integrity check:** SHA-256 فایل‌ها مجدداً محاسبه و با manifest تطبیق داده شود؛ فایل ناقص یا تغییرکرده قرنطینه شود.
4. **Coverage check:** تمام queryهای لازم برای حوزهٔ مورد بررسی status روشن داشته باشند؛ queryهای prerequisite مانند CAT-001/002 قبل از تفسیر CAT-003/004/005 پذیرفته شوند.
5. **Catalog semantics check:** ترتیب ستون‌های FK، referenced tuple، delete/update action، validated state، index valid/ready و exclusion predicate دقیقاً بررسی شود؛ تشابه نام constraint به‌تنهایی کافی نیست.
6. **Migration history check:** source migration manifest با `_prisma_migrations` همان snapshot تطبیق داده شود؛ failed/rolled-back/incomplete و checksum mismatch جداگانه ثبت شوند.
7. **Source/live reconciliation:** نتیجه برای هر relation به یکی از وضعیت‌های 11.61.8 نگاشت شود؛ هر mismatch دارای query ID و artifact reference باشد.
8. **Domain review:** owner مربوطه فقط findingهای حوزهٔ خودش و اثر کسب‌وکار را تأیید کند؛ reviewer فنی حق ندارد تصمیم مالکیت داده را به‌جای owner اتخاذ کند.
9. **Decision review:** گزینه‌های ADR و پیامدهای عملیاتی، مالی، امنیتی، lock و rollback مرور و تصمیم/مخالفت ثبت شود.
10. **Gate decision:** فقط پس از تکمیل evidence و امضاهای لازم، وضعیت ADR ارتقا یابد.

**شرایط رد intake:** checksum mismatch، manifest ناقص، source SHA نامعلوم، scope ناقص، خروجی غیرقابل‌تکرار، نبود query status، raw PII/secret، نبود snapshot provenance یا تناقض حل‌نشده در migration history. بستهٔ ردشده حذف نمی‌شود؛ با وضعیت `REJECTED` و reason code نگهداری و نسخهٔ اصلاحی با run_id جدید دریافت می‌شود.

#### 11.63.6 — قالب تصمیم Owner برای هر ADR

برای هر یک از شش ADR مرحلهٔ 11.62 یک تصمیم مستقل ثبت شود:

| Field | مقدار مورد انتظار |
|---|---|
| `adr_id` | یکی از شش ADR ثبت‌شده در 11.62 |
| `decision_status` | `OPEN`, `APPROVED`, `REJECTED`, `DEFERRED`, `NEEDS_EVIDENCE` |
| `domain_owner_role` | نقش و هویت تأییدشدهٔ owner |
| `technical_approver_role` | DB/platform یا reviewer مسئول |
| `security_approval` | در موارد tenant isolation و دسترسی |
| `selected_option` | A/B/C یا گزینهٔ جدید مستند |
| `rejected_options_and_reason` | دلیل رد گزینه‌های دیگر |
| `evidence_run_ids` | runهای پشتیبان تصمیم |
| `known_exceptions` | exceptionهای پذیرفته‌شده و expiry/review date |
| `implementation_scope` | مدل/constraint/service/test دقیقاً در محدوده |
| `rollback_or_forward_fix` | روش بازیابی و trigger توقف |
| `approved_at_utc` | زمان ثبت approval |
| `approval_reference` | شناسهٔ رسمی تصمیم/تغییر |

Approval شفاهی یا عبارت کلی «موافقم» بدون ADR ID، scope و approver قابل استناد برای اجرای migration نیست. تصمیم می‌تواند فقط بخشی از یک حوزه را پوشش دهد؛ در این حالت بخش‌های دیگر همچنان OPEN/BLOCKED می‌مانند.

#### 11.63.7 — نگاشت Evidence و Owner به شش حوزه

| حوزه / ADR | Evidence لازم | Owner تصمیم دامنه | Gate تا دریافت |
|---|---|---|---|
| Stock / `ADR-P0-STK-001` | STK-001، CAT-003/004/005، CMP-001 | Inventory / Product Owner | BLOCKED |
| LedgerEntry / `ADR-P0-LED-001` | LED-001، CAT-003/004/005، MIG-001/002/003 | Accounting / Finance Owner | BLOCKED |
| PurchaseInvoice / `ADR-P0-INV-001` | INV-001، CAT-003/004/005، MIG-001/002/003 | Purchasing + Finance Owner | BLOCKED |
| Order / `ADR-P0-ORD-001` | ORD-001/002، CAT-003/004/005، MIG-003 | Orders / Product Owner | BLOCKED |
| Reservation / `ADR-P0-RES-001` | RES-001، RES-002 پس از رفع prerequisite، CAT-003/004/005/006 | Reservation / Product Owner | BLOCKED |
| Payments / `ADR-P0-PAY-001` | PAY-001، CAT-003/004/005، MIG-001/002/003 | Finance + Payments Owner | BLOCKED |

نقش‌های جدول عنوان مسئولیت‌اند، نه اشخاص تعیین‌شده. اگر یک فرد چند نقش را برعهده دارد، تضاد منافع و نیاز به reviewer مستقل باید ثبت شود.

#### 11.63.8 — تصمیم‌های اختصاصی که intake باید روشن کند

- **Stock:** تعداد duplicateها، parent tuple coverage، cross-Shop mismatchها، و اینکه grain موجودی واقعاً Shop+Ingredient+Warehouse است یا batch/lot dimension دارد.
- **LedgerEntry:** تعداد Voucher/Account pairهای هم‌Shop، mismatch و null؛ میزان قابلیت انتساب قطعی؛ policy دفترکل برای رکوردهای unresolved و حفظ immutable history.
- **PurchaseInvoice:** سهم Supplierهای global/null و tenant-owned، agreement با Warehouse، collision شماره فاکتور و نیاز/عدم نیاز به supplier profile.
- **Order:** توزیع null در Order.shopId/customerId/shiftId؛ وضعیت Customerهای مشترک؛ Shiftهای فاقد Shop؛ اثر delete action و branchless order.
- **Reservation:** overlapهای واقعی، tableIdهای تکراری میان Shopها، رزروهای بدون mapping معتبر، extension/operator class موجود و نیاز به مدل Table/Area.
- **Payments:** موجودی دقیق FKهای ساده و مرکب، duplicate semantic constraints، nullable relationها، mismatchهای داده و تفاوت SQL/Prisma/live catalog.

تا زمان بررسی خروجی واقعی، برای هیچ موردی تعداد، درصد، شدت وقوع یا سلامت production اعلام نمی‌شود.

#### 11.63.9 — حریم خصوصی، نگهداری و ممیزی

- Evidence باید فقط در محل مورد تأیید مالک داده و با دسترسی حداقلی نگهداری شود؛ PR عمومی یا issue tracker محل نگهداری raw evidence نیست.
- هیچ credential، connection URI، private key، access token یا secret در Git commit، manifest، log یا چت ثبت نشود.
- raw row data در حالت پیش‌فرض ممنوع است؛ در صورت ضرورت exceptional، approval مستقل، redaction و retention محدود لازم است.
- برای هر دسترسی به evidence، actor، timestamp، purpose و artifact ID ثبت شود.
- retention و deletion schedule باید توسط Data Owner/Security تعیین شود؛ در این سند مدت نگهداری جعل نمی‌شود.
- خلاصهٔ قابل commit فقط شامل aggregateهای redacted، hashها، classification، تصمیم و ارجاع غیرحساس به evidence package باشد.

#### 11.63.10 — خروجی‌های مورد انتظار و تعریف Done

**Intake Done:**
- [ ] manifest کامل و معتبر با snapshot و source commit دقیق دریافت شود.
- [ ] تمام artifactهای الزامی و checksumها موجود باشند.
- [ ] query statusها و scope coverage بررسی و پذیرفته شوند.
- [ ] migration history و catalog با source matrix تطبیق داده شوند.
- [ ] findings هر شش حوزه با artifact reference ثبت شوند.
- [ ] موارد conflict/unknown/failed به‌صورت مستقل و بدون تبدیل به صفر گزارش شوند.

**Owner Decision Done:**
- [ ] owner و approver واقعی هر ADR مشخص باشند.
- [ ] شش ADR تصمیم مستقل و قابل ردیابی داشته باشند.
- [ ] گزینهٔ منتخب، دلیل، exceptionها و scope تغییر روشن باشد.
- [ ] DB/platform و Security approvalهای لازم ثبت شوند.
- [ ] implementation plan، acceptance tests و rollback/forward-fix برای scope مصوب review شوند.

**Implementation Gate:**
- هیچ حوزه‌ای با صرف تکمیل intake مجاز به implementation نیست.
- `APPROVED_FOR_IMPLEMENTATION` فقط با evidence پذیرفته‌شده، owner sign-off، technical approval و scope دقیق صادر می‌شود.
- approval یک ADR به پنج ADR دیگر یا به کل پروژه تعمیم داده نمی‌شود.
- اجرای تغییر همچنان نیازمند مجوز صریح کاربر در روند توسعهٔ این مخزن است.

**نتیجهٔ 11.63:** قرارداد intake، قالب manifest، artifact inventory، query status، review protocol، owner decision record و privacy controls تعریف شد. چون evidence واقعی و تصمیم owner هنوز دریافت نشده، همهٔ شش ADR در `OPEN / BLOCKED — LIVE EVIDENCE NOT RECEIVED` باقی می‌مانند. این بخش هیچ مجوزی برای اتصال به production، backfill یا DDL صادر نمی‌کند.

**گام بعدی 11.64:** P0 evidence review matrix & closure criteria — تعریف ماتریس نهایی برای اینکه هر artifact دریافتی به finding، severity، owner، ADR و gate متصل شود و مشخص شود چه شواهدی برای بستن هر blocker لازم است؛ بدون تکرار اجرای queryهای 11.61.

**محدودهٔ تغییر 11.63:** فقط `docs/PRODUCT-ROADMAP.md`. هیچ schema، migration، router، service، worker، test، seed، UI یا دیتابیس تغییر نکرده است. PR شمارهٔ 1 باید Draft و unmerged باقی بماند.

### 11.64 — P0 evidence review matrix & closure criteria

**هدف:** تبدیل خروجی‌های intake مرحلهٔ 11.63 به ماتریس تصمیم‌پذیر و قابل ردیابی؛ هر artifact و query باید به finding، classification، severity، owner، ADR، gate و معیار بسته‌شدن متصل شود. این بخش خروجی‌های 11.59 تا 11.63 را مصرف می‌کند و query، snapshot یا نتیجهٔ live جدیدی جعل یا اجرا نمی‌کند.

**وضعیت فعلی:** REVIEW MATRIX READY / LIVE EVIDENCE NOT RECEIVED / ALL SIX DOMAIN GATES BLOCKED

- هیچ بستهٔ evidence واقعی، snapshot، catalog export، migration history زنده یا owner sign-off در اختیار پروژه قرار نگرفته است.
- CI شمارهٔ 526 برای commit 0319f84c22fea7472b512215a0fb5a21888a4143 موفق شده است؛ این فقط صحت workflow همان SHA را نشان می‌دهد و نه سلامت دیتابیس زنده یا بسته‌شدن findingهای tenant.
- هیچ موردی در این ماتریس به‌عنوان LIVE_CONFIRMED، CLOSED یا APPROVED_FOR_IMPLEMENTATION ثبت نمی‌شود. همهٔ وضعیت‌های live همچنان UNKNOWN/BLOCKED هستند.

#### 11.64.1 — مدل طبقه‌بندی finding

هر finding باید دقیقاً یک classification اصلی داشته باشد:

| Classification | معنی | شرط استفاده |
|---|---|---|
| SOURCE_DESIGN_RISK | ریسک قابل مشاهده در schema، migration، query یا کد منبع | با ارجاع دقیق به commit و source file؛ بدون ادعای وقوع در live |
| LIVE_CONFIRMED_DEFECT | نقص واقعاً مشاهده‌شده در catalog یا دادهٔ محیط هدف | فقط با snapshot پذیرفته‌شده، query موفق و کامل، provenance معتبر و review مستقل |
| UNKNOWN | evidence کافی وجود ندارد یا نتیجه قابل تعیین نیست | از جمله نبود snapshot، scope نامعلوم یا تناقض حل‌نشده |
| NOT_APPLICABLE | موضوع با دلیل مستند خارج از دامنه است | باید دلیل، scope و reviewer ثبت شود؛ صرفاً برای حذف blocker استفاده نشود |
| QUERY_FAILED | query اجرا نشده یا اجرای آن با خطا/timeout/permission متوقف شده است | row count باید null بماند؛ هرگز معادل صفر نیست |

**قواعد تعیین classification:**
- مشاهدهٔ نقص در source، به‌تنهایی فقط SOURCE_DESIGN_RISK است؛ تبدیل آن به live defect نیازمند evidence زندهٔ پذیرفته‌شده است.
- LIVE_CONFIRMED_DEFECT فقط وقتی مجاز است که snapshot identity، scope completeness، query status، checksum و catalog/data semantics همگی پذیرفته شده باشند.
- query موفق با zero rows تنها در scope کامل و query معتبر می‌تواند نتیجهٔ «صفر مورد در این scope» بدهد؛ این نتیجه به scope دیگر یا کل production تعمیم داده نمی‌شود.
- query failed، permission denied، timeout، prerequisite ناموجود و scope ناقص باید QUERY_FAILED یا UNKNOWN باقی بمانند؛ هیچ‌کدام به NOT_APPLICABLE یا zero تبدیل نمی‌شوند.
- یک finding می‌تواند source risk و live unknown را هم‌زمان در دو فیلد جدا ثبت کند؛ classification اصلی باید روشن کند کدام ادعا اثبات شده است.

#### 11.64.2 — Severity و اولویت رسیدگی

Severity اثر بالقوه یا تأییدشدهٔ finding را توصیف می‌کند؛ classification وقوع را. این دو نباید با هم اشتباه شوند.

| Severity | تعریف و معیار نمونه | اقدام |
|---|---|---|
| CRITICAL / P0 | امکان نقض مرز tenant یا افشای/تغییر دادهٔ Shop دیگر، فساد یا از دست‌رفتن تاریخچهٔ مالی، دورزدن authorization، یا اختلال گسترده در عملیات مالی/سفارش | توقف rollout مرتبط، escalation فوری، owner و Security/DB review؛ تا رفع و آزمون، gate بسته نمی‌شود |
| HIGH / P1 | ناسازگاری مهم داده یا کنترل که دامنه/شرط وقوع محدودتر دارد، اما می‌تواند به گزارش مالی نادرست، رزرو/موجودی اشتباه یا دسترسی نامجاز منجر شود | برنامهٔ remediation اولویت‌دار، کنترل موقت مستند و acceptance test مستقل |
| MEDIUM / P2 | ضعف محدود در قابلیت اطمینان، سازگاری schema/client، عملیات یا قابلیت مشاهده که مسیر بهره‌برداری مستقیم و گسترده ندارد | برنامهٔ اصلاح زمان‌بندی‌شده و آزمون regression |
| INFO | مشاهدهٔ مستند، تفاوت بی‌اثر در scope فعلی یا بهبود مستندسازی/قابلیت مشاهده | ثبت و بازبینی؛ به‌تنهایی blocker نیست |

**روش ارزیابی:** impact، exploitability، data-integrity consequence، blast radius و reversibility بررسی شوند. بالاترین اثر معتبر، severity را تعیین می‌کند؛ میانگین‌گیری برای پایین‌آوردن ریسک ممنوع است.

**محدودیت مهم:** تا پیش از دریافت evidence، severity فقط با برچسب POTENTIAL و بر مبنای source risk ثبت می‌شود؛ وجود و تعداد رخداد live قطعی نیست. مثلاً ریسک tenant isolation در source می‌تواند POTENTIAL CRITICAL/P0 باشد، اما این به معنی اثبات cross-Shop row در production نیست. پس از evidence، severity وقوع تأییدشده جداگانه ثبت می‌شود و سابقهٔ ارزیابی قبلی حفظ خواهد شد.

#### 11.64.3 — ماتریس سراسری Artifact / Query / Finding

هر ردیف زیر یک قرارداد اتصال است؛ تا زمان دریافت artifact، ستون نتیجهٔ live برابر UNKNOWN است.

| Evidence / Query | Finding family | Classification فعلی | Severity بالقوه | Owner / Reviewer | ADR / Gate |
|---|---|---|---|---|---|
| TEN-P0-STK-001 + CAT-003/004/005 + CMP-001 | duplicate، orphan، cross-Shop و composite FKهای Stock | SOURCE_DESIGN_RISK / live UNKNOWN | POTENTIAL P0 | Inventory Owner؛ DB Reviewer | STK-001 |
| TEN-P0-LED-001 + CAT-003/004/005 + MIG-001/002/003 | مالکیت Voucher/Account، null/conflict و migration coverage دفترکل | SOURCE_DESIGN_RISK / live UNKNOWN | POTENTIAL P0 | Accounting Owner؛ Finance + DB Reviewer | LED-001 |
| TEN-P0-INV-001 + CAT-003/004/005 + MIG-001/002/003 | مالکیت Supplier/Warehouse، tenant key و invoice number collision | SOURCE_DESIGN_RISK / live UNKNOWN | POTENTIAL P0/P1 | Purchasing + Finance Owner؛ DB Reviewer | INV-001 |
| TEN-P0-ORD-001/002 + CAT-003/004/005 + MIG-003 | nullable Shop/Customer/Shift، cross-Shop relation و delete action | SOURCE_DESIGN_RISK / live UNKNOWN | POTENTIAL P0 | Orders/Product Owner؛ Security + DB Reviewer | ORD-001 |
| TEN-P0-RES-001 + prerequisite RES-002 + CAT-003/004/005/006 | table ownership، overlap scope، extension/operator class و concurrency | SOURCE_DESIGN_RISK / live UNKNOWN | POTENTIAL P0/P1 | Reservation Owner؛ DB Reviewer | RES-001 |
| TEN-P0-PAY-001 + CAT-003/004/005 + MIG-001/002/003 | SQL/Prisma/live FK parity، optional relation و duplicate semantic FK | SOURCE_DESIGN_RISK / live UNKNOWN | POTENTIAL P0 | Finance + Payments Owner؛ DB + Security Reviewer | PAY-001 |
| CAT-001/002 و manifest | هویت snapshot، نسخه PostgreSQL، schema scope و coverage | UNKNOWN تا پذیرش manifest | P0 gate prerequisite | Data Owner؛ Evidence Reviewer | همهٔ ADRها |
| CAT-003/004/005/006 | constraint definition، ordered tuple، validated state، index valid/ready و extension | UNKNOWN تا پذیرش catalog | P0/P1 برحسب رابطه | DB/Platform Owner | ADR مربوط |
| MIG-001/002/003 و source manifest | اختلاف source/live migration، checksum، failed/rolled-back/incomplete | UNKNOWN تا تطبیق کامل | P0/P1 برحسب اثر | DB/Platform Owner؛ Release Reviewer | همهٔ ADRهای متأثر |
| CMP-001 و reconciliation report | اختلاف source design با live catalog و داده | UNKNOWN تا reconciliation | برابر بالاترین اثر معتبر | DB Reviewer + Domain Owner | ADR مربوط |
| CI exact SHA و commit metadata | قابلیت تکرار build/migration/test برای همان commit | CI #526 موفق برای SHA ثبت‌شده؛ live DB نامعلوم | INFO برای CI؛ جایگزین P0 evidence نیست | Engineering Owner | همهٔ ADRها |

**تفسیر ماتریس:** CI موفق، source migration replay یا Prisma validation می‌تواند evidence کیفیت تغییرات مخزن باشد، اما جایگزین catalog و data evidence محیط هدف نیست. همچنین CI سبز finding داده‌ای را نمی‌بندد.

#### 11.64.4 — معیارهای اختصاصی بسته‌شدن هر حوزه

**A. Stock — ADR-P0-STK-001**
- evidence کامل از duplicateهای کلید منطقی Stock، orphanها و cross-Shop mismatchها؛ grain موجودی و ابعاد احتمالی batch/lot باید توسط Inventory Owner تأیید شود.
- وجود unique tupleهای لازم در Ingredient و Warehouse و تطابق دقیق ترتیب ستون‌های composite FK در child/parent بررسی شود.
- FKها باید در catalog واقعی موجود، validated و متکی به indexهای valid/ready باشند؛ صرف وجود نام constraint کافی نیست.
- هیچ mismatch با انتخاب اولین Shop، نام مشابه یا مقدار پیش‌فرض backfill نشود؛ تمام موارد unresolved دارای quarantine reason و owner decision باشند.
- آزمون PostgreSQL دو Shop: relation صحیح همان Shop پذیرفته، Ingredient/Warehouse متعلق به Shop دیگر رد، و عملیات هم‌زمان/rollback بدون تغییر موجودی نامرتبط.
- **Closure:** evidence پذیرفته‌شده + conflict count تعیین تکلیف‌شده + تصمیم grain/ownership + composite constraints و index تأییدشده + تست مثبت/منفی دو Shop + migration diff/replay و rollback یا forward-fix مصوب.

**B. LedgerEntry — ADR-P0-LED-001**
- برای هر candidate، Shop مربوط به Voucher و Account باید مستقل استخراج و با هم مقایسه شود؛ فقط pair هم‌Shop می‌تواند candidate انتساب باشد.
- Voucher/Account با Shop null، mismatch یا نبود lineage قطعی باید quarantine بماند؛ هیچ‌کدام با first Shop یا حدس از کاربر/سند تخصیص نیابد.
- تصمیم نهایی دربارهٔ افزودن tenant key به LedgerEntry و relationهای مرکب باید با Accounting Owner ثبت شود؛ دفترکل immutable باقی بماند.
- تطبیق تعداد و جمع‌های کنترلی debit/credit و trial balance پیش و پس از remediation، به تفکیک scope مصوب، لازم است؛ اختلاف حتی اگر تعداد رکورد صفر باشد باید توضیح داده شود.
- آزمون‌های cross-Shop، null/conflict quarantine، posting idempotency و عدم UPDATE/DELETE تاریخچهٔ ثبت‌شده اجرا شوند.
- **Closure:** lineage کامل و قابل ممیزی، همهٔ null/conflictها تعیین تکلیف‌شده یا exception مصوب، تراز مالی reconcile شده، owner sign-off و DB/Security review، migration و آزمون immutable history پذیرفته‌شده.

**C. PurchaseInvoice — ADR-P0-INV-001**
- وضعیت Supplierهای tenant-owned/global/null و profile احتمالی باید صریحاً توسط Purchasing و Finance Owner تصمیم‌گیری شود.
- Warehouse و Supplier فقط در صورت توافق Shop و lineage قطعی می‌توانند مبنای candidate tenant assignment باشند؛ اختلاف یا null به quarantine می‌رود.
- invoiceNumber با unique سراسری فعلی حفظ می‌شود؛ تغییر به unique در سطح Shop یا backfill شماره‌ها نیازمند تصمیم جداگانه و evidence collision است.
- هیچ Supplier یا Warehouse از روی نام، شماره تماس، ترتیب ID یا Shop پیش‌فرض انتخاب نشود.
- آزمون دو Shop برای Supplier/Warehouse مجاز و غیرمجاز، invoice number collision، legacy null و عدم حذف/بازنویسی سند مالی لازم است.
- **Closure:** owner decision برای Supplier ownership/profile، Warehouse agreement، همهٔ collisionها و موارد unresolved تعیین تکلیف‌شده، سیاست invoiceNumber مستند، حفظ اسناد و تست migration/replay پذیرفته‌شده.

**D. Order — ADR-P0-ORD-001**
- null بودن Order.shopId، customerId و shiftId جداگانه اندازه‌گیری و تفسیر شود؛ این سه null معنای یکسان ندارند.
- Customer shared/global identity و Shift tenant ownership باید تصمیم رسمی داشته باشند؛ branchless Order نیز سیاست مستقل دارد.
- هر composite FK و delete action باید بررسی شود تا ON DELETE SET NULL ناخواسته Order.shopId را همراه customerId/shiftId تهی نکند.
- آزمون‌ها شامل guest/null Customer، Shift null، Customer/Shift همان Shop، cross-Shop rejection، branchless Order، delete/detach و worker/POS/report regression هستند.
- **Closure:** owner decisions برای Customer و Shift و branchless policy، relation/delete semantics تأییدشده، تمام cross-Shopها و nullها تعیین تکلیف، Shop ID تاریخی حفظ‌شده، تست PostgreSQL و migration diff بدون null کردن tenant key.

**E. Reservation — ADR-P0-RES-001**
- RES-002 تا زمان تصویب مدل Table/Area و منبع ownership همچنان prerequisite مسدود است؛ هیچ tableId تاریخی به Shop یا Branch حدس زده نمی‌شود.
- definition واقعی exclusion، operator class، extension، predicate status و index validity از catalog خوانده و با source تطبیق داده شود.
- دو Shop با tableId یکسان نباید روی هم اثر بگذارند؛ دو رزرو هم‌پوشان برای همان میز/Shop باید طبق policy رد شوند و بازه‌های غیرهم‌پوشان پذیرفته شوند.
- race/concurrency test روی PostgreSQL واقعی و semantics timezone، start/end و statusهای مشمول constraint بررسی شود.
- **Closure:** Table/Area ownership و branch policy تصویب‌شده، RES-002 رفع‌شده، mapping تاریخی معتبر یا quarantine کامل، exclusion/index/extension تأییدشده، concurrency test موفق و rollout/maintenance plan پذیرفته‌شده.

**F. Payments — ADR-P0-PAY-001**
- هر FK در سه لایهٔ Prisma، migration SQL و live catalog با ordered child/parent tuple و delete/update action مقایسه شود.
- SQL composite FKs قوی‌تر از Prisma باید بدون تولید migration مخرب به parity برسند؛ FK ساده و مرکب هم‌نام فقط پس از اثبات semantic duplication قابل حذف است.
- nullable بودن accountId/paymentId/refundId و optional relationها باید با semantics واقعی SQL و Prisma حفظ شود؛ NULL معتبر به‌عنوان orphan طبقه‌بندی نشود.
- migration diff نباید FK معتبر را ناخواسته drop/recreate کند؛ index/constraint validity و اثر روی Payment، Settlement و Treasury بررسی شود.
- آزمون دو Shop برای شش گروه relation SQL-stronger، nullable optional relations، عدم duplicate constraint، Prisma validate/generate، clean replay و عدم تغییر مبلغ/currency/immutable history لازم است.
- **Closure:** parity matrix کامل و پذیرفته‌شده، هر duplicate با evidence و approval تعیین تکلیف، nullable semantics مصوب، diff غیرمخرب، migration/replay و تست‌های DB-level موفق، Finance/Payments و DB/Security sign-off.

#### 11.64.5 — معیارهای بسته‌شدن Cross-cutting

| موضوع | شواهد لازم | شرط بسته‌شدن |
|---|---|---|
| Snapshot identity و provenance | manifest، snapshot ID، زمان، PostgreSQL version، scope و source commit | identity معتبر، source SHA و schema/migration hash دقیق، scope کامل و تأیید Data Owner |
| Query coverage | registry و status تمام queryها و prerequisiteها | تمام queryهای لازم SUCCESS و scope_complete؛ FAILED/TIMED_OUT/PERMISSION_DENIED/NOT_RUN/BLOCKED حل یا به‌عنوان blocker باز نگه داشته شوند |
| Constraint catalog | تعریف و ordered columns، referenced tuple، actions، convalidated | تطبیق دقیق source/live؛ هر missing/mismatch/unvalidated دارای finding و تصمیم مشخص |
| Indexes/extensions | definition، unique/predicate، valid/ready، extension/version/operator class | تمام indexها و extensionهای موردنیاز معتبر؛ استثناها با دلیل و owner approval |
| Migration history | 24 source migrations، _prisma_migrations، checksum و finished/rolled-back/failed state | تمام اختلاف‌ها توضیح و تعیین تکلیف؛ checksum mismatch یا migration نامشخص مانع closure است |
| Source integrity | blob SHA فایل‌های منبع، migration-set hash و commit دقیق | manifest قابل تکرار و hashها تأییدشده |
| Security/access | read-only role، privilege scope، redaction، artifact access log | نبود write/DDL privilege، PII/secret غیرضروری و تأیید Security/Data Owner |
| CI/release | run موفق روی exact commit و PR head، migration replay و تست‌های لازم | CI همان SHA موفق؛ CI قدیمی‌تر قابل تعمیم نیست؛ CI هرگز جایگزین live evidence نیست |

**قاعدهٔ migration history:** وجود 24 migration در source به‌تنهایی ثابت نمی‌کند همه روی محیط هدف اجرا شده‌اند. هر migration باید با نام، checksum و state واقعی تطبیق یابد؛ failed، rolled-back، incomplete یا checksum mismatch تا توضیح و تصمیم رسمی blocker باقی می‌ماند.

#### 11.64.6 — قالب استاندارد Finding

هر finding در reconciliation report با ساختار زیر ثبت شود؛ مقدار ناشناخته null/UNKNOWN باشد و هرگز حدس زده نشود:

```json
{
  "finding_id": "P0-<DOMAIN>-<SEQUENCE>",
  "domain": "Stock|LedgerEntry|PurchaseInvoice|Order|Reservation|Payments|CrossCutting",
  "source_refs": [],
  "query_ids": [],
  "artifact_refs": [],
  "run_id": null,
  "classification": "SOURCE_DESIGN_RISK|LIVE_CONFIRMED_DEFECT|UNKNOWN|NOT_APPLICABLE|QUERY_FAILED",
  "severity": "CRITICAL_P0|HIGH_P1|MEDIUM_P2|INFO",
  "severity_basis": "POTENTIAL|CONFIRMED",
  "affected_count": null,
  "scope_complete": false,
  "sample_hash": null,
  "owner_role": "UNASSIGNED",
  "reviewer_role": "UNASSIGNED",
  "adr_id": null,
  "gate_status": "BLOCKED",
  "required_closure_evidence": [],
  "closure_evidence_refs": [],
  "known_exceptions": [],
  "opened_at_utc": null,
  "reviewed_at_utc": null,
  "closed_at_utc": null
}
```

قواعد ثبت:
- affected_count فقط از query موفق و scope کامل مقدار می‌گیرد؛ در غیر این صورت null است.
- sample_hash باید hash نمونهٔ redacted/pseudonymous باشد؛ raw row یا شناسهٔ شخصی در PR قرار نمی‌گیرد.
- severity basis برابر POTENTIAL تا زمان تأیید live است؛ ارتقا به CONFIRMED باید دلیل و reviewer داشته باشد.
- بستن finding نیازمند closure evidence refs است؛ تغییر status بدون artifact یا approval معتبر ممنوع است.
- یک artifact می‌تواند چند finding ایجاد کند؛ یک finding نیز ممکن است به چند query و artifact وابسته باشد.

#### 11.64.7 — State machine و قواعد Gate

چرخهٔ اصلی هر حوزه/ADR:

OPEN → EVIDENCE_PENDING → EVIDENCE_ACCEPTED → OWNER_DECISION_PENDING → DESIGN_REVIEW → APPROVED_FOR_IMPLEMENTATION → IMPLEMENTED → VERIFIED → CLOSED

وضعیت‌های جانبی:
- BLOCKED: prerequisite، evidence، owner یا approval لازم موجود نیست.
- REJECTED: evidence یا طرح با reason code رد شده و نیازمند اصلاح/ارائهٔ مجدد است.
- DEFERRED: owner با دلیل و تاریخ بازبینی، تصمیم را به تعویق انداخته؛ این وضعیت معادل CLOSED نیست.
- NEEDS_RERUN: query یا artifact باید با run_id جدید دوباره تولید شود.

**قواعد انتقال:**
1. EVIDENCE_PENDING → EVIDENCE_ACCEPTED فقط پس از identity، access، integrity، coverage و semantic review.
2. OWNER_DECISION_PENDING → DESIGN_REVIEW فقط با owner و approver واقعی، انتخاب گزینه، دلیل، exceptionها و scope امضاشده.
3. DESIGN_REVIEW → APPROVED_FOR_IMPLEMENTATION فقط با DB/platform، Security و test/rollout review متناسب با ریسک.
4. APPROVED_FOR_IMPLEMENTATION به‌تنهایی اجازهٔ تغییر مخزن نیست؛ اجرای تغییر همچنان نیازمند مجوز صریح کاربر است.
5. IMPLEMENTED → VERIFIED نیازمند commit دقیق، migration result، acceptance tests و CI موفق روی همان SHA است.
6. VERIFIED → CLOSED نیازمند پذیرش owner، reviewer مستقل، evidence نهایی و تعیین تکلیف همهٔ exceptionهاست.
7. هر تغییر در schema، migration set، source commit، query bundle یا snapshot که نتیجه را تحت تأثیر قرار دهد، نیازمند re-review findingهای متأثر است.

**عدم auto-close:** هیچ finding یا ADR صرفاً به‌دلیل query با zero rows، clean CI، Prisma validate، clean database replay، گذشت زمان یا نبود گزارش خطا بسته نمی‌شود. scope کامل، provenance، owner decision و closure evidence باید همگی وجود داشته باشند.

#### 11.64.8 — Gate ownership و تفکیک مسئولیت

| مسئولیت | نقش پاسخ‌گو | اختیار / محدودیت |
|---|---|---|
| صحت snapshot و مجوز دسترسی | Data Owner | تأیید محیط، scope، redaction و retention؛ تصمیم معماری به‌جای Domain Owner نمی‌گیرد |
| مالکیت معنایی داده | Domain Owner مربوط | تعیین سیاست Shop/Branch/Global و exceptionهای کسب‌وکار |
| صحت catalog و migration | DB/Platform Owner | تأیید DDL، index، lock، migration و recovery |
| مرز tenant و مجوزها | Security Reviewer | بازبینی cross-Shop، access و threat impact؛ حق چشم‌پوشی از دادهٔ ناشناخته ندارد |
| پذیرش طراحی و آزمون | Engineering/Implementation Reviewer | بازبینی diff، tests، rollout و observability |
| اجازهٔ شروع تغییرات در مخزن | کاربر/صاحب پروژه | approval صریح برای اجرای implementation؛ تأیید ADR به‌تنهایی جای آن را نمی‌گیرد |

در صورت هم‌پوشانی نقش‌ها، حداقل یک reviewer مستقل برای تصمیم‌های P0 لازم است. نام اشخاص تا زمان تأیید رسمی UNASSIGNED می‌ماند.

#### 11.64.9 — Definition of Done و وضعیت واقعی

**Review Matrix Ready:**
- [x] classification بین source risk و live confirmed تفکیک شد.
- [x] severity و قاعدهٔ potential/confirmed تعریف شد.
- [x] artifact/query به شش حوزه، owner، ADR و gate متصل شد.
- [x] معیارهای closure اختصاصی Stock، LedgerEntry، PurchaseInvoice، Order، Reservation و Payments ثبت شد.
- [x] معیارهای cross-cutting برای snapshot، query coverage، catalog، index/extension، migration history، source integrity، security و exact-SHA CI تعریف شد.
- [x] finding schema و state machine با وضعیت‌های جانبی تعریف شدند.
- [x] ممنوعیت auto-close و محدودیت CI به‌عنوان جایگزین live evidence صریح شد.
- [ ] evidence واقعی و manifest معتبر دریافت و پذیرفته شود.
- [ ] queryهای لازم با scope کامل اجرا و تمام findingها ثبت شوند.
- [ ] ownerها و reviewerهای واقعی تعیین و شش ADR امضا شوند.
- [ ] هر حوزه closure criteria خود را تکمیل و مستقل تأیید کند.

**وضعیت فعلی حوزه‌ها:** Stock، LedgerEntry، PurchaseInvoice، Order، Reservation و Payments همگی BLOCKED — LIVE EVIDENCE NOT RECEIVED هستند. این وضعیت نشان‌دهندهٔ نبود evidence است، نه اثبات وجود یا عدم وجود defect در production.

**نتیجهٔ 11.64:** ماتریس review، taxonomy، severity، finding contract، closure criteria و gate state machine آماده شد؛ اما هیچ live finding بسته نشده و هیچ ADR برای implementation تأیید نشده است. مرحلهٔ بعد باید بر دریافت و پذیرش بستهٔ واقعی 11.63 و تکمیل review بر اساس همین ماتریس متمرکز باشد، نه افزودن طراحی موازی یا شروع migration.

**گام بعدی 11.65:** P0 evidence readiness checkpoint & blocker register — بررسی وجود واقعی بستهٔ شواهد و کامل‌بودن manifest/query registry، ثبت blockerهای باقی‌مانده با owner و اقدام لازم؛ در صورت نبود evidence، حفظ gateهای BLOCKED و عدم تکرار مستندات قبلی.

**محدودهٔ تغییر 11.64:** فقط docs/PRODUCT-ROADMAP.md. هیچ schema، migration، router، service، worker، test، seed، UI یا دیتابیس تغییر نکرده است. PR شمارهٔ 1 باید Draft و unmerged باقی بماند.

### 11.65 — P0 evidence readiness checkpoint & blocker register

**هدف:** اجرای یک checkpoint صریح روی قرارداد evidence intake مرحلهٔ 11.63 و ماتریس review مرحلهٔ 11.64؛ مشخص‌کردن اینکه چه چیزی واقعاً تحویل شده، چه چیزی صرفاً template/runbook است، و برای بازشدن هر gate چه اقدام و نقشی لازم است. این مرحله evidence جدید تولید نمی‌کند و نبود artifact را به‌عنوان نتیجهٔ موفق تلقی نمی‌کند.

**وضعیت checkpoint:** BLOCKED — NO LIVE EVIDENCE PACKAGE RECEIVED

**مبنای بررسی:**
- آخرین commit بررسی‌شده پیش از این checkpoint: 7c1185a9cda7d11cee105970b2ef19b8371c4fe6.
- CI شمارهٔ 527 برای همین SHA با conclusion موفق پایان یافته است؛ این فقط اجرای workflow روی commit را اثبات می‌کند و مدرک اتصال به محیط دیتابیس واقعی نیست.
- PR شمارهٔ 1 در زمان این بررسی open، Draft و unmerged است.
- در اطلاعات در دسترس این مرحله، هیچ فایل evidence package، run manifest واقعی، checksum manifest، catalog export، migration history زنده، reconciliation report یا owner decision امضاشده‌ای تحویل نشده است.
- نتیجهٔ این بررسی «artifact در ورودی‌های فعلی دریافت نشده» است؛ نه اینکه در محیط مقصد هیچ constraint، migration یا داده‌ای وجود ندارد.

#### 11.65.1 — تفکیک Deliverable از Template

| Deliverable | وضعیت واقعی در checkpoint | معنای وضعیت |
|---|---|---|
| 11.59 query contract و registry | READY — SOURCE DOCUMENTATION | تعریف queryها موجود است؛ اجرای query اثبات نشده |
| 11.60 source schema/catalog matrix | READY — SOURCE REVIEW | مقایسهٔ source انجام شده؛ catalog زنده هنوز نامعلوم است |
| 11.61 live capture runbook | READY — NOT EXECUTED | روش capture تعریف شده؛ snapshot واقعی ارائه نشده |
| 11.62 remediation decision gate | READY — OWNER DECISIONS OPEN | گزینه‌ها و gateها مستندند؛ ADRها امضا نشده‌اند |
| 11.63 evidence intake package contract | READY — NO PACKAGE RECEIVED | ساختار و کنترل‌های پذیرش تعریف شده؛ فایل‌های واقعی دریافت نشده‌اند |
| 11.64 review matrix and closure criteria | READY — NO LIVE FINDINGS CLOSED | معیار review موجود است؛ finding زنده هنوز تأیید یا بسته نشده |
| 00-run-manifest.json واقعی | NOT RECEIVED | هویت run/snapshot قابل تأیید نیست |
| 01-query-registry.json واقعی | NOT RECEIVED | وضعیت اجرای هر query اثبات نشده است |
| 02 تا 06 catalog artifacts واقعی | NOT RECEIVED | constraint، FK، index و extension زنده UNKNOWN هستند |
| 06-migration-history-redacted.json واقعی | NOT RECEIVED | تاریخچهٔ migration محیط مقصد UNKNOWN است |
| 07-source-migration-manifest.json با hashهای run | NOT RECEIVED | تطبیق source/live در این run انجام نشده |
| 08-reconciliation-report.json واقعی | NOT RECEIVED | هیچ نتیجهٔ reconciliation پذیرفته‌شده‌ای موجود نیست |
| 09-artifact-checksums.txt واقعی | NOT RECEIVED | integrity بستهٔ تحویلی قابل بررسی نیست |
| 10-owner-decisions.json امضاشده | NOT RECEIVED | تصمیم دامنه و approval رسمی موجود نیست |
| 11-review-log.md واقعی | NOT RECEIVED | زنجیرهٔ review و پذیرش artifact ثبت نشده است |

**قاعده:** وجود نام یک فایل در template، چک‌لیست یا مستندات به معنای تحویل آن فایل نیست. هیچ سطر NOT RECEIVED به zero، clean، pass یا NOT_APPLICABLE تبدیل نمی‌شود.

#### 11.65.2 — Blocker Register

| Blocker ID | موضوع | وضعیت / اثر | نقش لازم برای رفع | اقدام لازم برای خروج از blocker |
|---|---|---|---|---|
| P0-BLK-001 | snapshot و محیط هدف مشخص نیست | BLOCKED؛ تمام ادعاهای live نامعلوم | Data Owner + DB/Platform Owner | معرفی محیط و snapshot ایزوله/سازگار، تعیین scope، زمان، PostgreSQL version و مجوز read-only |
| P0-BLK-002 | read-only access و provenance تأیید نشده | BLOCKED؛ صحت و مجازبودن capture قابل اثبات نیست | Data Owner + Security Reviewer | تأیید نقش فقط‌خواندنی، privilege scope، operator alias، approval reference و retention |
| P0-BLK-003 | query bundle اجرا نشده/خروجی تحویل نشده | BLOCKED؛ هیچ affected_count قابل ثبت نیست | DB/Platform Owner | اجرای queryهای لازم از registry نسخه‌دار 11.59/11.61 روی snapshot مصوب و ثبت status جداگانه برای هر query |
| P0-BLK-004 | catalog constraints/FK/index/extensions دریافت نشده | BLOCKED؛ اعتبار و definition قیود live نامعلوم | DB/Platform Owner | تحویل CAT-001 تا CAT-006 با ordered columns، actions، validation و index valid/ready |
| P0-BLK-005 | migration history و checksum تطبیق نشده | BLOCKED؛ اختلاف source/live و state migrationها نامعلوم | DB/Platform Owner + Release Reviewer | تحویل MIG-001/002/003 و reconciliation دقیق تمام migrationهای source با محیط مقصد |
| P0-BLK-006 | source/live reconciliation انجام نشده | BLOCKED؛ وضعیت واقعی شش حوزه تعیین نشده | DB Reviewer + Domain Owners | اجرای CMP-001 و ثبت هر اختلاف به‌صورت finding مستقل با artifact refs |
| P0-BLK-007 | ownerهای دامنه و ADR sign-off موجود نیست | BLOCKED؛ سیاست‌های مالکیت داده حل‌نشده‌اند | Product/Domain Owners، Finance، Purchasing، Inventory، Orders، Reservation | تعیین نام/سمت تصمیم‌گیر، انتخاب گزینه، دلیل، exception، scope و approval timestamp/reference |
| P0-BLK-008 | review امنیت و integrity بسته انجام نشده | BLOCKED؛ پذیرش evidence مجاز نیست | Security Reviewer + Evidence Reviewer | بررسی hash، redaction، دسترسی، کامل‌بودن scope، عدم وجود secret/PII و ثبت review log |
| P0-BLK-009 | closure evidence حوزه‌ها وجود ندارد | BLOCKED؛ شش ADR قابل بستن نیستند | هر Domain Owner + DB/Security Reviewer | تکمیل معیارهای اختصاصی 11.64.4 و ثبت evidence نهایی، آزمون‌ها و exceptionهای مصوب |

**اولویت رفع:** ابتدا BLK-001 و BLK-002؛ بدون محیط/مجوز معتبر، اجرای query مجاز نیست. سپس BLK-003 تا BLK-005؛ بعد reconciliation و تصمیم ownerها در BLK-006/007؛ در نهایت review و closure در BLK-008/009. این ترتیب مانع اجرای زودهنگام migration یا backfill بر پایهٔ دادهٔ نامطمئن می‌شود.

#### 11.65.3 — شش Domain Gate در لحظهٔ checkpoint

| حوزه | ADR | وضعیت evidence | وضعیت owner decision | Gate فعلی |
|---|---|---|---|---|
| Stock | ADR-P0-STK-001 | NOT RECEIVED | PENDING | BLOCKED |
| LedgerEntry | ADR-P0-LED-001 | NOT RECEIVED | PENDING | BLOCKED |
| PurchaseInvoice | ADR-P0-INV-001 | NOT RECEIVED | PENDING | BLOCKED |
| Order | ADR-P0-ORD-001 | NOT RECEIVED | PENDING | BLOCKED |
| Reservation | ADR-P0-RES-001 | NOT RECEIVED؛ RES-002 prerequisite نیز باز | PENDING | BLOCKED |
| Payments | ADR-P0-PAY-001 | NOT RECEIVED | PENDING | BLOCKED |

هیچ affected_count، تعداد orphan، تعداد cross-Shop row، تعداد constraint نامعتبر یا migration drift برای محیط زنده ثبت نمی‌شود؛ مقدار همهٔ این موارد UNKNOWN است تا query موفق با scope کامل و artifact پذیرفته‌شده در دسترس باشد.

#### 11.65.4 — حداقل شرایط پذیرش بستهٔ ورودی

بستهٔ تحویلی فقط در صورت عبور از تمام کنترل‌های زیر وارد EVIDENCE_ACCEPTED می‌شود:

1. **Identity:** snapshot ID، محیط با alias غیرحساس، زمان UTC، نسخه PostgreSQL و source commit مشخص باشد.
2. **Authorization:** نقش read-only، مجوز، operator alias و scope ثبت شده باشد؛ credential یا secret در artifactها نباشد.
3. **Coverage:** query registry تمام queryهای موردنیاز، prerequisiteها، status و محدودیت‌ها را پوشش دهد؛ هیچ failure به zero تبدیل نشده باشد.
4. **Integrity:** checksum هر artifact با manifest تطبیق کند و فایل ناقص/تغییریافته رد شود.
5. **Semantics:** ترتیب ستون‌های FK، referenced tuple، delete/update action، validation state، index definition و migration checksum بررسی شود؛ صرف تطبیق نام کافی نیست.
6. **Privacy:** خروجی‌ها حداقل‌سازی و redacted باشند؛ raw PII، token، secret یا دادهٔ مالی غیرضروری وارد PR/issue نشود.
7. **Independent review:** reviewer مستقل نتیجهٔ identity، access، integrity، coverage و semantic review را ثبت کند.
8. **Decision traceability:** هر finding به artifact/query و هر ADR به findingها، owner و approval مستند متصل باشد.

اگر هر یک از این کنترل‌ها رد یا نامعلوم باشد، وضعیت بسته EVIDENCE_PENDING یا BLOCKED باقی می‌ماند و علت با شناسهٔ blocker ثبت می‌شود.

#### 11.65.5 — پروتکل اقدام بعدی بدون دسترسی ناخواسته

- Data Owner محیط و snapshot مناسب را معرفی و مجوز read-only را از مسیر سازمانی خود تأیید می‌کند.
- DB/Platform Owner query bundle را فقط روی snapshot مصوب و در محدودهٔ مجاز اجرا می‌کند؛ اتصال مستقیم یا تغییر production در این مرحله جزو کار نیست.
- خروجی‌ها با ساختار 11.63 و redaction profile مصوب بسته‌بندی می‌شوند.
- Evidence Reviewer manifest، checksum، coverage و semantic integrity را بررسی می‌کند.
- Domain Ownerها بر اساس findingهای واقعی ADRهای شش‌گانه را تصمیم‌گیری می‌کنند.
- فقط پس از تکمیل design review، owner approval و security/DB approval، gate می‌تواند به APPROVED_FOR_IMPLEMENTATION برسد.
- حتی پس از آن نیز هیچ کد، schema، migration یا داده‌ای بدون مجوز صریح کاربر تغییر نمی‌کند.

**مسیر جایگزین در صورت عدم امکان snapshot:** blockerها باز می‌مانند. مستندات source-level می‌توانند برای تحلیل طراحی ادامه یابند، اما هیچ نتیجهٔ live، backfill plan قطعی یا migration readiness ادعا نمی‌شود.

#### 11.65.6 — Definition of Done و نتیجه

- [x] وضعیت templateها از artifact واقعی تفکیک شد.
- [x] نبود evidence package واقعی در ورودی‌های این checkpoint صریح ثبت شد.
- [x] 9 blocker با اثر، نقش لازم و اقدام خروج تعریف شد.
- [x] وضعیت شش ADR و gateها ثبت شد.
- [x] شرایط پذیرش evidence و ترتیب رفع blockerها تعیین شد.
- [x] مسیر ایمن در صورت نبود snapshot مشخص شد.
- [ ] snapshot و مجوز read-only واقعی دریافت شود.
- [ ] evidence package واقعی تحویل و پذیرفته شود.
- [ ] queryها و reconciliation با provenance کامل اجرا شوند.
- [ ] owner decisions و reviewهای مستقل تکمیل شوند.
- [ ] closure criteria هر حوزه با evidence واقعی پاس شود.

**نتیجهٔ 11.65:** checkpoint مستند شد؛ readiness برای اجرای live هنوز BLOCKED است. این مرحله هیچ defect زنده‌ای را تأیید یا رد نکرده و هیچ ADR را نبسته است. اقدام بعدی به دریافت ورودی واقعی و مجاز از Data/DB Owner وابسته است.

**گام بعدی 11.66:** P0 evidence package validation & reconciliation execution — فقط پس از دریافت artifactهای واقعی، اعتبارسنجی manifest/checksum/coverage و سپس reconciliation؛ اگر artifact هنوز موجود نباشد، به‌جای تکرار مستندات، blocker register به‌روزرسانی و مسیر دریافت evidence پیگیری شود.

**محدودهٔ تغییر 11.65:** فقط docs/PRODUCT-ROADMAP.md. هیچ schema، migration، router، service، worker، test، seed، UI یا دیتابیس تغییر نکرده است. PR شمارهٔ 1 باید Draft و unmerged باقی بماند.


### 11.66 — P0 evidence package validation & reconciliation execution

**هدف:** اجرای مرحلهٔ پذیرش فنی بستهٔ evidence تعریف‌شده در 11.63، با معیارهای 11.64 و blocker register مرحلهٔ 11.65؛ بدون بازنویسی قراردادهای قبلی و بدون تبدیل نبود فایل به نتیجهٔ صفر.

**وضعیت اجرا:** VALIDATION PROCEDURE READY / EXECUTION BLOCKED — NO PACKAGE RECEIVED

**Checkpoint ورودی:**
- آخرین head بررسی‌شده پیش از این مرحله: `ba927fb5d62592bc7d042340ecdbf789c2cc28fa`.
- CI شمارهٔ 528 برای همین SHA با conclusion موفق ثبت شده است؛ این فقط نتیجهٔ workflow همان commit است و evidence دیتابیس یا migration history محیط مقصد محسوب نمی‌شود.
- PR شمارهٔ 1 همچنان open، Draft و unmerged است.
- در ورودی‌های در دسترس این مرحله، هیچ بستهٔ واقعی شامل manifest، query results، catalog export، migration history، checksums، reconciliation report یا owner decisions امضاشده دریافت نشده است.
- بنابراین هیچ artifact واقعی برای hash verification، schema validation، semantic review یا source/live reconciliation قابل اجرا نیست. وضعیت فعلی به معنی «دریافت‌نشدن بسته در ورودی این مرحله» است، نه نبود constraint یا migration در دیتابیس مقصد.

#### 11.66.1 — Intake inventory و وضعیت فایل‌ها

| Artifact مورد انتظار | وضعیت فعلی | اعتبارسنجی قابل انجام |
|---|---|---|
| `00-run-manifest.json` | NOT_RECEIVED | NOT_RUN |
| `01-query-registry.json` | NOT_RECEIVED | NOT_RUN |
| `02-catalog-constraints.json` | NOT_RECEIVED | NOT_RUN |
| `03-catalog-fk-columns.json` | NOT_RECEIVED | NOT_RUN |
| `04-catalog-indexes.json` | NOT_RECEIVED | NOT_RUN |
| `05-catalog-extensions.json` | NOT_RECEIVED | NOT_RUN |
| `06-migration-history-redacted.json` | NOT_RECEIVED | NOT_RUN |
| `07-source-migration-manifest.json` | NOT_RECEIVED | NOT_RUN |
| `08-reconciliation-report.json` | NOT_RECEIVED | NOT_RUN |
| `09-artifact-checksums.txt` | NOT_RECEIVED | NOT_RUN |
| `10-owner-decisions.json` | NOT_RECEIVED | NOT_RUN |
| `11-review-log.md` | NOT_RECEIVED | NOT_RUN |

این inventory صرفاً وضعیت ورودی فعلی را ثبت می‌کند. فایل غایب، فایل خالی یا query اجرا‌نشده هرگز به معنای صفر ردیف، نبود مشکل یا موفقیت بررسی نیست. وضعیت NOT_RUN نیز با FAILED یا SUCCESS یکسان نیست.

#### 11.66.2 — ترتیب validation

| مرحله | کنترل | معیار عبور | نتیجهٔ فعلی |
|---|---|---|---|
| A | Intake و inventory | فهرست کامل artifactها، نسخه و اندازهٔ هر فایل | BLOCKED — package absent |
| B | Manifest و هویت snapshot/source | schema معتبر، snapshot identity، زمان UTC، PostgreSQL version، source commit و schema/migration SHAهای قابل تطبیق | NOT_RUN |
| C | Presence، size و format | همهٔ فایل‌های لازم موجود، قابل‌خواندن و مطابق format مورد انتظار | NOT_RUN |
| D | Checksum integrity | hash هر artifact با manifest/checksum list برابر باشد؛ فایل checksum از hash کردن خودش مستثنا باشد و این قاعده صریح ثبت شود | NOT_RUN |
| E | Query registry و coverage | همهٔ queryهای لازم، prerequisiteها، status، نسخه و محدودیت‌ها ثبت شده باشند | NOT_RUN |
| F | Catalog semantic validation | تعریف واقعی constraintها، ترتیب ستون‌ها، actions، validation state، index validity و extension/operator class بررسی شود | NOT_RUN |
| G | Migration history reconciliation | source migration set و checksumها با وضعیت ثبت‌شدهٔ محیط مقصد تطبیق داده شوند | NOT_RUN |
| H | Security و redaction | provenance مجاز، read-only، نبود secret/PII خام و حداقل‌سازی داده | NOT_RUN |
| I | Source/live reconciliation | خروجی‌های پذیرفته‌شده با ماتریس 11.60 و finding contract مرحلهٔ 11.64 تطبیق داده شوند | NOT_RUN |
| J | Independent review و gate | owner decision، reviewer مستقل، approvalها و نتیجهٔ هر domain gate ثبت شود | BLOCKED |

**قاعدهٔ checksum:** فایل `09-artifact-checksums.txt` خود را شامل checksum خودش نمی‌کند؛ مگر اینکه یک روش مستقل و صریح برای checksum-of-checksum تعریف و در manifest ثبت شده باشد. hash معتبر به‌تنهایی اصالت، مجوز، coverage یا صحت معنایی محتوا را اثبات نمی‌کند.

#### 11.66.3 — قرارداد وضعیت query و قواعد coverage

statusهای مجاز برای هر query:
`SUCCESS`، `FAILED`، `TIMED_OUT`، `PERMISSION_DENIED`، `NOT_RUN` و `BLOCKED`.

برای هر اجرا باید query ID و version/hash، run ID، status، زمان، scope، محدودیت‌ها و artifact نتیجه ثبت شود. فقط `SUCCESS` با scope کامل و خروجی قابل‌اعتبارسنجی می‌تواند مقدار count تولید کند.

- `FAILED`، `TIMED_OUT`، `PERMISSION_DENIED`، `NOT_RUN` و `BLOCKED` هرگز `affected_count = 0` تولید نمی‌کنند.
- اگر query prerequisite اجرا نشده باشد، query وابسته باید BLOCKED بماند.
- نبود یک query یا ناقص‌بودن scope، coverage را ناقص می‌کند؛ نتیجهٔ صفر یا clean مجاز نیست.
- برای هر query موفق نیز count باید با تعریف دقیق population، filter و scope همراه باشد؛ نمونه‌های شناسه‌دار فقط به‌صورت redacted و با دسترسی مجاز ارائه شوند.

#### 11.66.4 — کنترل‌های معنایی catalog

اعتبارسنجی catalog صرفاً با نام constraint انجام نمی‌شود. حداقل این موارد باید بررسی شوند:

1. FK: ترتیب ستون‌های child و referenced tuple، schema/table/column، unique target، ON DELETE و ON UPDATE، deferrability و `convalidated`.
2. Index: تعریف و ترتیب ستون‌ها، uniqueness، predicate، expression، access method و وضعیت `indisvalid` و `indisready`.
3. Extension: نام و نسخهٔ extension و operator class/opfamily مورد استفاده در قیود، به‌ویژه prerequisiteهای Reservation.
4. تشخیص تفاوت میان source-only، live-only، duplicate semantic FK، تعریف متفاوت و constraint موجود اما NOT VALID.
5. هر تفاوت باید به artifact و query ID و finding مستقل متصل شود؛ تطبیق اسمی به‌تنهایی closure نیست.

#### 11.66.5 — کنترل migration history

- فهرست source باید دقیقاً با 24 migration directory موجود در source همان run تطبیق داده شود؛ manifest باید نام و checksum هر migration را ثبت کند.
- وضعیت‌های جدول `_prisma_migrations`، از جمله finished، rolled back و failed، جداگانه بررسی شوند.
- تطبیق بر اساس migration name به‌تنهایی کافی نیست؛ checksum، ترتیب، source commit و وضعیت اجرا باید بررسی شوند.
- source manifest مرحلهٔ 11.60 یک مرجع source-level است؛ جایگزین خروجی زندهٔ محیط مقصد نیست.
- migration مفقود، checksum متفاوت، اجرای نامعلوم یا history ناقص باید finding/blocker بسازد؛ هیچ migration خودکار repair، resolve یا اجرا نمی‌شود.

#### 11.66.6 — نگاشت reconciliation به حوزه‌ها

| حوزه | Queryهای دامنه | کنترل‌های مشترک | ADR / شرط تصمیم |
|---|---|---|---|
| Stock | TEN-P0-STK-001 | CAT-003/004/005، CMP-001، MIG در صورت ارتباط | ADR-P0-STK-001؛ تطبیق tupleهای Ingredient/Warehouse، duplicate/orphan و وضعیت FK/index |
| LedgerEntry | TEN-P0-LED-001 | CAT-003/004/005، MIG-001/002/003، CMP-001 | ADR-P0-LED-001؛ توافق Shop والد Voucher و Account، null/conflict و حفظ immutability |
| PurchaseInvoice | TEN-P0-INV-001 | CAT-003/004/005، MIG-001/002/003، CMP-001 | ADR-P0-INV-001؛ مالکیت Supplier، توافق Warehouse و حفظ سیاست unique شماره فاکتور |
| Order | TEN-P0-ORD-001 و TEN-P0-ORD-002 | CAT-003/004/005، MIG-003، CMP-001 | ADR-P0-ORD-001؛ null semantics، Customer/Shift ownership و سیاست branchless |
| Reservation | TEN-P0-RES-001؛ TEN-P0-RES-002 فقط پس از رفع prerequisite | CAT-003/004/005/006، CMP-001 | ADR-P0-RES-001؛ Table/Area ownership، extension/operator class و exclusion/index semantics |
| Payments | TEN-P0-PAY-001 | CAT-003/004/005، MIG-001/002/003، CMP-001 | ADR-P0-PAY-001؛ parity بین SQL، Prisma و live و جلوگیری از duplicate semantic FK |

Reconciliation فقط پس از پذیرش هویت، مجوز، integrity، coverage و semantic validity بسته آغاز می‌شود. هر finding باید حداقل شامل finding_id، domain، query_ids، artifact_refs، run_id، classification، severity و مبنای آن، affected_count در صورت مجازبودن، scope_complete، owner/reviewer، ADR، gate_status و closure evidence باشد.

#### 11.66.7 — نتیجه‌های مجاز validation

- `REJECTED_INTEGRITY`: hash mismatch، artifact دستکاری‌شده یا ناسازگاری integrity؛ بسته قرنطینه و برای پذیرش استفاده نمی‌شود.
- `BLOCKED_INCOMPLETE`: فایل/manifest/query/prerequisite/scope/approval لازم غایب یا نامعلوم است.
- `ACCEPTED_FOR_REVIEW`: کنترل‌های intake، identity، access، integrity، coverage و semantic اولیه پاس شده‌اند؛ این وضعیت به معنی reconciliation یا approval implementation نیست.
- `RECONCILIATION_COMPLETE`: تمام reconciliationهای موردنیاز با evidence معتبر انجام شده و findings ثبت شده‌اند؛ هنوز owner decision و closure مستقل ممکن است باز باشد.
- `DOMAIN_GATE_APPROVED`: فقط برای حوزه‌ای که evidence، owner decision/ADR، DB/Security review و معیارهای gate آن کامل شده باشد.

**نتیجهٔ فعلی:** `BLOCKED_INCOMPLETE` — هیچ package واقعی برای بررسی دریافت نشده است. هیچ checksum تأیید نشده، هیچ query نتیجهٔ تازه‌ای نداده، هیچ source/live reconciliation اجرا نشده و هیچ finding زنده‌ای ایجاد یا بسته نشده است.

#### 11.66.8 — قواعد ایمنی و رد پذیرش

- manifest فاقد snapshot identity یا source SHA قابل‌تطبیق: BLOCKED.
- checksum mismatch: REJECTED_INTEGRITY و قرنطینه؛ فایل جایگزین باید با run ID جدید ارائه شود.
- query failure یا scope ناقص: UNKNOWN/BLOCKED، نه zero.
- خروجی حاوی secret یا PII خام: رد/قرنطینه تا redaction مجاز و بازتولید امن.
- checksum صحیح بدون provenance، coverage یا semantic review: برای پذیرش کافی نیست.
- هیچ دسترسی مستقیم به production، دریافت credential/secret، تغییر داده، اجرای migration، backfill یا repair در این مرحله مجاز نیست.
- هیچ gate یا ADR به‌صورت خودکار و بر اساس نبود finding بسته نمی‌شود.

#### 11.66.9 — حداقل handoff لازم برای اجرای واقعی

برای ادامهٔ اجرای validation، Data Owner و DB/Platform Owner باید یک بستهٔ redacted از snapshot ایزوله و مصوب، با مجوز read-only و provenance قابل‌تأیید، طبق 12 فایل فهرست‌شده در 11.66.1 تحویل دهند. بسته باید source commit و migration manifest همان run، query registry کامل، checksumها، محدودیت‌های scope و owner decisionهای مربوط را همراه داشته باشد. credential، connection string، token، secret یا dump حاوی PII خام درخواست یا در PR ثبت نمی‌شود.

#### 11.66.10 — Definition of Done و گام بعد

- [x] وضعیت واقعی ورودی بررسی و نبود package در این مرحله ثبت شد.
- [x] inventory دوازده artifact و وضعیت validation هرکدام ثبت شد.
- [x] مراحل A تا J و معیارهای عبور تعریف شدند.
- [x] statusهای query و قواعد منع تبدیل failure به zero روشن شدند.
- [x] کنترل semantic catalog، migration history و source/live mapping تعریف شد.
- [x] نتیجهٔ فعلی به‌درستی BLOCKED_INCOMPLETE ثبت شد؛ هیچ اجرای ساختگی ادعا نشد.
- [ ] بستهٔ واقعی و مجاز دریافت شود.
- [ ] identity، access، integrity، coverage و semantic validation پاس شود.
- [ ] reconciliation واقعی و findingهای مستند ایجاد شوند.
- [ ] owner/ADR و review مستقل برای هر حوزه تکمیل شود.
- [ ] domain gateها با evidence نهایی تعیین تکلیف شوند.

**گام بعدی 11.67:** P0 findings triage & ADR decision preparation — پس از پذیرش بسته و ثبت findingهای واقعی؛ اگر بسته هنوز تحویل نشده باشد، فقط وضعیت blockerهای 11.65 به‌روزرسانی می‌شود و هیچ finding یا تصمیم فرضی ساخته نخواهد شد.

**محدودهٔ تغییر 11.66:** فقط `docs/PRODUCT-ROADMAP.md`. هیچ schema، migration، router، service، worker، test، seed، UI یا دیتابیس تغییر نمی‌کند. PR شمارهٔ 1 باید Draft و unmerged باقی بماند.


### 11.67 — P0 findings triage & ADR decision preparation

**هدف:** تبدیل ریسک‌های طراحی ثبت‌شده در ممیزی source-level به یک صف تریاژ قابل‌ردیابی و آماده‌کردن بستهٔ تصمیم برای شش ADR؛ بدون ساختن finding زنده، انتخاب مالک فرضی، یا تصویب تصمیم معماری به‌جای owner.

**وضعیت:** SOURCE-LEVEL TRIAGE PREPARED / LIVE FINDINGS NOT VERIFIED / ADR DECISIONS OPEN

#### 11.67.1 — مبنای تریاژ و محدودیت شواهد

- مبنای طراحی: ممیزی‌ها و ماتریس source-level مراحل 11.54 تا 11.60، تصمیم‌دروازهٔ 11.62، ماتریس review مرحلهٔ 11.64 و checkpointهای 11.65 و 11.66.
- بستهٔ evidence واقعی هنوز دریافت نشده است؛ نتیجهٔ 11.66 برابر BLOCKED_INCOMPLETE باقی می‌ماند.
- موارد زیر **SOURCE_DESIGN_RISK** هستند؛ نه LIVE_CONFIRMED_DEFECT. هیچ affected_count، تعداد رکورد ناسازگار، orphan، cross-Shop، constraint نامعتبر یا migration drift برای محیط زنده در دست نیست.
- اولویت‌ها در این مرحله «اولویت بررسی/تصمیم» هستند. شدت نهایی هر finding فقط پس از اثبات دامنه، احتمال، اثر و قابلیت سوءاستفاده با evidence معتبر تعیین می‌شود.
- CI موفق، صحت migration روی دیتابیس تمیز، Prisma validation یا نبود artifact، هیچ‌کدام به‌تنهایی ریسک زنده را اثبات یا رد نمی‌کنند.

#### 11.67.2 — قواعد تریاژ

هر finding باید یکی از طبقه‌بندی‌های زیر را داشته باشد:
- `SOURCE_DESIGN_RISK`: از schema، migration یا کد منبع قابل مشاهده است؛ وضعیت محیط زنده نامعلوم.
- `LIVE_CONFIRMED_DEFECT`: فقط پس از evidence پذیرفته‌شده، query موفق با scope کامل و review مستقل.
- `UNKNOWN`: داده یا coverage لازم موجود نیست.
- `QUERY_FAILED`: اجرای query شکست خورده یا مجوز/زمان/اتصال مانع شده است؛ این وضعیت finding صفر نیست.
- `NOT_APPLICABLE`: با دلیل و دامنهٔ روشن و تأیید reviewer ثبت شود.

قواعد:
1. ابتدا اثر بر tenant isolation، صحت دفترکل/وجه، امکان دسترسی بین فروشگاه‌ها و برگشت‌ناپذیری داده بررسی شود.
2. ریسک‌های مرتبط با چند دامنه یا مسیر نوشتن مشترک، پیش از طراحی migration منفرد triage شوند.
3. هیچ backfill بر اساس اولین Shop، نام مشابه، شماره تلفن، ترتیب ID یا default branch پیشنهاد اجرایی نمی‌شود.
4. سند مالی ثبت‌شده یا موجودی تاریخی نباید با cascade یا بازنویسی حدسی حذف/تغییر کند.
5. هر remediation باید پیش‌شرط، dry-run، quarantine، rollback و آزمون دو-Shop را مشخص کند.
6. هیچ status از OPEN به APPROVED، IMPLEMENTED یا CLOSED بدون artifact، owner decision و review لازم منتقل نمی‌شود.

#### 11.67.3 — صف تریاژ دامنه‌ها

| اولویت بررسی | شناسهٔ بسته | ریسک source-level ثبت‌شده | اثر بالقوه در صورت تأیید زنده | evidence لازم برای تعیین تکلیف | وضعیت |
|---|---|---|---|---|---|
| P0-A | TRIAGE-STK-001 | رابطهٔ Stock با Ingredient و Warehouse در source بر اساس ID است و composite tenant target pattern در ممیزی موجود تأیید نشده | اتصال موجودی به والد متعلق به Shop دیگر یا ردنشدن ناسازگاری tenant | STK-001، catalog FK/unique/index، شمارش mismatch با scope کامل، migration history | SOURCE_DESIGN_RISK / LIVE UNKNOWN |
| P0-B | TRIAGE-LED-001 | LedgerEntry فاقد shopId است و رابطه‌های Voucher/Account در source ID-only دیده شده‌اند؛ والدها نیز nullable بودن Shop دارند | ابهام انتساب tenant، گزارش مالی ناسازگار یا اتصال سند به حساب متعلق به Shop دیگر | LED-001، catalog و migration evidence، توافق Shop والدها، owner decision | SOURCE_DESIGN_RISK / LIVE UNKNOWN |
| P0-C | TRIAGE-INV-001 | PurchaseInvoice فاقد shopId است؛ Supplier و Warehouse از نظر tenant وضعیت یکسان و قطعی ندارند؛ invoiceNumber در source global unique است | ابهام مالکیت فاکتور و supplier یا برخورد شماره در سطح چند فروشگاه | INV-001، Supplier/Warehouse catalog و دادهٔ redacted، migration history، تصمیم Supplier ownership | SOURCE_DESIGN_RISK / LIVE UNKNOWN |
| P0-D | TRIAGE-ORD-001 | Order و Customer/Shift دارای nullable semantics هستند و روابط مورد ممیزی ID-only بوده‌اند | ابهام مالکیت سفارش/مشتری/شیفت، branch attribution یا detach ناامن | ORD-001/002، catalog و migration evidence، null distribution با scope کامل، تصمیم Customer/Shift/branch | SOURCE_DESIGN_RISK / LIVE UNKNOWN |
| P0-E | TRIAGE-RES-001 | Reservation دارای tableId scalar بدون مدل/رابطهٔ Table تأییدشده در schema ممیزی‌شده است؛ exclusion constraint منبع بر tableId و بازهٔ زمانی بنا شده | تداخل رزرو یا جداسازی ناقص tenant در صورت وجود جدول/شناسهٔ مشترک | RES-001، prerequisite مدل Table برای RES-002، extension/operator class، exclusion/index catalog | SOURCE_DESIGN_RISK / LIVE UNKNOWN |
| P0-F | TRIAGE-PAY-001 | در چند رابطهٔ مالی، SQL migration از Prisma schema قوی‌تر گزارش شده است | اختلاف رفتار schema/client، constraint duplication یا drift هنگام migration | PAY-001، catalog FK tupleها، Prisma schema و migration history همان snapshot | SOURCE_DESIGN_RISK / LIVE UNKNOWN |

این ترتیب، ترتیب بررسی و آماده‌سازی تصمیم است؛ نه رتبه‌بندی قطعی شدت رخداد زنده. اگر evidence معتبر نشان دهد دامنه‌ای در محیط مقصد وجود ندارد یا متفاوت است، اولویت و دامنهٔ آن با ثبت دلیل بازنگری می‌شود.

#### 11.67.4 — بستهٔ تصمیم ADRها

تمام ADRهای زیر OPEN هستند. گزینهٔ «پیشنهاد موقت» برای آماده‌سازی بحث است و تا ثبت owner، دلیل، شواهد و approval، تصمیم مصوب محسوب نمی‌شود.

**ADR-P0-STK-001 — Stock tenant relation integrity**
- پرسش تصمیم: آیا هر Stock باید از طریق FK مرکب `(shopId, ingredientId)` و `(shopId, warehouseId)` به والد هم‌Shop متصل شود؟
- گزینه‌ها:
  - A) افزودن composite unique target و composite FK؛ گزینهٔ پیشنهادی برای طراحی هدف، مشروط به بررسی duplicate و سازگاری source/live.
  - B) enforcement صرفاً در application؛ فقط با توجیه مستند محدودیت فنی و کنترل جبرانی مستقل.
  - C) مدل رابطهٔ واسط/مالکیت متفاوت؛ نیازمند توضیح دامنه و migration plan.
- خط قرمز: mismatch یا parent نامعلوم به Shop حدسی نسبت داده نشود؛ رکورد متعارض quarantine شود.
- approval لازم: Domain/Data Owner، DB/Platform Owner و Security Reviewer.
- status: OPEN / EVIDENCE BLOCKED.

**ADR-P0-LED-001 — LedgerEntry tenant attribution**
- پرسش تصمیم: مالکیت tenant برای LedgerEntry چگونه به‌صورت پایدار و قابل‌اثبات تعیین شود؟
- گزینه‌ها:
  - A) افزودن shopId و backfill فقط برای مواردی که Shop در Voucher و Account یکسان و با evidence معتبر باشد؛ گزینهٔ پیشنهادی مشروط.
  - B) حفظ عدم وجود shopId و اتکا به مسیرهای parent-scoped؛ فقط اگر تحلیل کامل queryها و constraintها آن را کافی ثابت کند.
  - C) مدل انتساب/دفترکل واسط؛ نیازمند طراحی جداگانه و تأیید حسابداری.
- قواعد غیرقابل‌مذاکره: اختلاف یا null والدها به‌صورت خودکار حل نشود؛ سند ثبت‌شده immutable بماند؛ تراز بدهکار/بستانکار و گزارش‌ها پس از هر rollout تطبیق داده شوند.
- approval لازم: Accounting/Finance Owner، Data Owner، DB/Platform Owner و Security Reviewer.
- status: OPEN / EVIDENCE BLOCKED.

**ADR-P0-INV-001 — PurchaseInvoice and Supplier ownership**
- پرسش تصمیم: Supplier هویت سراسری با پروفایل اختصاصی Shop است یا موجودیت tenant-owned؟
- گزینه‌ها:
  - A) Global Supplier identity + Shop-specific profile/relationship؛ پیشنهاد اولیه برای بررسی، نه تصمیم مصوب.
  - B) Supplier مستقل برای هر Shop با FK مرکب و عدم اشتراک رکورد عملیاتی.
  - C) مدل دو‌لایهٔ identity/profile با mapping کنترل‌شده برای داده‌های legacy.
- تصمیم‌های همراه: افزودن shopId به PurchaseInvoice فقط با تعریف ownership و اثبات توافق Supplier/Warehouse؛ سیاست global unique برای invoiceNumber بدون ADR مستقل تغییر نکند.
- خط قرمز: نام، شماره تماس یا شباهت متنی به‌تنهایی مبنای ادغام Supplierها یا backfill نیست.
- approval لازم: Purchasing/Finance Owner، Data Owner و DB/Platform Owner.
- status: OPEN / EVIDENCE BLOCKED.

**ADR-P0-ORD-001 — Order nullable ownership and branch semantics**
- پرسش تصمیم: رفتار سفارش‌های بدون shopId، customerId یا shiftId و سفارش‌های بدون branchId چیست؟
- گزینه‌ها:
  - A) nullableهای legacy حفظ و به‌صورت صریح دسته‌بندی/quarantine شوند؛ فقط روابط دارای evidence به tenant bind شوند.
  - B) الزام تدریجی Shop و روابط لازم از طریق expand/backfill/quarantine/enforce؛ تنها پس از تصویب semantics و تعیین تکلیف همهٔ null/conflictها.
  - C) Customer identity مشترک و Shop-specific customer profile؛ در صورت انتخاب، رابطهٔ سفارش با پروفایل tenant-scoped باشد.
- تصمیم‌های لازم: Customer global/shared یا tenant-owned، Shift ownership، branchless order policy، guest checkout و detach behavior.
- خط قرمز: composite SET NULL نباید ناخواسته Order.shopId را null کند؛ تغییر مالکیت Shop یا Branch بدون workflow مجاز ممنوع.
- approval لازم: Order/Product Owner، Data Owner، DB/Platform Owner و Security Reviewer.
- status: OPEN / EVIDENCE BLOCKED.

**ADR-P0-RES-001 — Reservation Table/Area and overlap isolation**
- پرسش تصمیم: Table و Area موجودیت‌های tenant-owned هستند یا از طریق resource registry دیگری مدیریت می‌شوند؟
- گزینه‌ها:
  - A) ساخت مدل صریح Table با Shop ownership و relationهای رزرو؛ گزینهٔ پیشنهادی برای طراحی هدف، مشروط به کشف source/live و تأیید عملیات رستوران.
  - B) استفاده از resource registry مشترک با نوع resource و مالکیت tenant صریح.
  - C) حفظ tableId scalar موقتاً با validation محدود؛ فقط به‌عنوان transition و نه اثبات isolation.
- تصمیم‌های لازم: Area/Branch relation، lifecycle، unique key، reservation status، timezone semantics و exclusion constraint isolation.
- prerequisite: TEN-P0-RES-002 تا تعیین مدل و مالکیت Table اجرا/تفسیر قطعی نمی‌شود.
- approval لازم: Reservation/Operations Owner، Data Owner، DB/Platform Owner و Security Reviewer.
- status: OPEN / EVIDENCE BLOCKED.

**ADR-P0-PAY-001 — Payments SQL/Prisma constraint parity**
- پرسش تصمیم: چگونه parity بین SQL migration، Prisma schema و catalog واقعی برقرار شود بدون حذف constraint معتبر یا ساخت FK تکراری؟
- گزینه‌ها:
  - A) Prisma schema به شکل دقیق روابط مرکب موجود در SQL ارتقا یابد و migration diff بازبینی شود؛ گزینهٔ پیشنهادی مشروط به catalog واقعی.
  - B) SQL به‌عنوان enforcement مرجع باقی بماند و اختلاف Prisma با توضیح فنی، تست و ownership ثبت شود.
  - C) بازطراحی رابطه‌ها با migration مرحله‌ای؛ فقط در صورت اثبات ضرورت و با حفظ رفتار و داده.
- خط قرمز: constraint موجود فقط به دلیل نام متفاوت حذف نشود؛ nullable semantics و رفتار ON DELETE/UPDATE حفظ شود؛ migration diff نباید drop ناخواسته تولید کند.
- approval لازم: Payments/Finance Owner، DB/Platform Owner و Security Reviewer.
- status: OPEN / EVIDENCE BLOCKED.

#### 11.67.5 — قالب ثبت رأی و تصمیم مالک

برای هر ADR، پیش از تغییر status باید یک record کامل با فیلدهای زیر ثبت شود:
- `adr_id`, `decision_status`, `decision_owner_role`, `named_owner`
- `evidence_refs`, `finding_ids`, `selected_option`, `rejected_options_and_reasons`
- `scope`, `known_exceptions`, `data_impact`, `rollback_strategy`
- `db_approval`, `security_approval`, `independent_review_ref`
- `decided_at_utc`, `effective_source_sha`, `implementation_authorization_ref`

مقادیر مجاز status: `OPEN`، `EVIDENCE_PENDING`، `OWNER_DECISION_PENDING`، `DESIGN_REVIEW`، `APPROVED_FOR_IMPLEMENTATION`، `REJECTED`، `DEFERRED` و `BLOCKED`. خالی‌بودن owner یا approval نباید با مقدار پیش‌فرض پر شود.

#### 11.67.6 — اقدام‌های مجاز تا زمان دریافت evidence

- ادامهٔ تحلیل source-level و نگهداری این صف تریاژ مجاز است.
- تهیهٔ query/evidence checklist و draft گزینه‌های ADR مجاز است.
- اجرای query روی دیتابیس زنده، گرفتن credential، تغییر schema، migration، backfill، quarantine عملیاتی، repair یا تغییر رفتار برنامه در این مرحله انجام نمی‌شود.
- تا قبل از پذیرش package مرحلهٔ 11.66، هیچ موردی LIVE_CONFIRMED_DEFECT نمی‌شود.
- تا قبل از owner decision و approvalهای لازم، هیچ ADR به APPROVED_FOR_IMPLEMENTATION نمی‌رود.
- اجازهٔ اجرای کد/تغییرات فنی همچنان نیازمند مجوز صریح کاربر است؛ تأیید ADR به‌تنهایی جایگزین آن نیست.

#### 11.67.7 — Definition of Done و نتیجه

- [x] ریسک‌های source-level در شش دامنه به صف تریاژ مستقل نگاشت شدند.
- [x] اثر بالقوه از نقص زندهٔ اثبات‌شده تفکیک شد.
- [x] evidence لازم، queryهای مرجع و مالک تصمیم موردنیاز برای هر دامنه ثبت شد.
- [x] شش ADR با گزینه‌ها، trade-offها و خطوط قرمز برای تصمیم owner آماده شدند.
- [x] پیشنهادهای موقت به‌عنوان تصمیم مصوب معرفی نشدند.
- [ ] evidence package مرحلهٔ 11.66 دریافت و پذیرفته شود.
- [ ] findingهای واقعی با severity و scope مستند ثبت شوند.
- [ ] ownerهای واقعی معرفی و تصمیم‌های ADR امضا شوند.
- [ ] review مستقل و DB/Security approval تکمیل شود.
- [ ] gate هر دامنه جداگانه تعیین تکلیف شود.

**نتیجهٔ 11.67:** صف تریاژ و بستهٔ پیش‌نویس تصمیم شش ADR آماده است؛ اما تمام شش ADR همچنان OPEN/BLOCKED هستند و هیچ نقص زنده‌ای در این مرحله تأیید نشده است. blockerهای evidence مرحلهٔ 11.65 و وضعیت BLOCKED_INCOMPLETE مرحلهٔ 11.66 همچنان برقرارند.

**گام بعدی 11.68:** P0 owner decision intake & evidence-gated remediation planning — فقط پس از دریافت evidence واقعی و معرفی ownerها؛ در غیر این صورت، تکمیل فهرست handoff و پیگیری blockerها بدون ساختن تصمیم یا finding فرضی.

**محدودهٔ تغییر 11.67:** فقط `docs/PRODUCT-ROADMAP.md`. هیچ schema، migration، router، service، worker، test، seed، UI یا دیتابیس تغییر نمی‌کند. PR شمارهٔ 1 باید Draft و unmerged باقی بماند.


### 11.68 — P0 owner decision intake & evidence-gated remediation planning

**هدف:** تبدیل خروجی‌های 11.63 تا 11.67 به فرایند رسمی دریافت evidence، انتساب مسئولیت، اخذ تصمیم‌های دامنه‌ای و آماده‌سازی برنامهٔ اصلاح قابل اجرا؛ بدون جعل نام owner، تصمیم، یافتهٔ زنده یا مجوز اجرا.

**وضعیت واقعی:** INTAKE FRAMEWORK READY / OWNER IDENTITIES & EVIDENCE NOT RECEIVED / REMEDIATION EXECUTION BLOCKED

#### 11.68.1 — وضعیت ورودی واقعی و مبنای کار

- 11.63 قرارداد تحویل package، 11.64 معیارهای review و closure، 11.65 blocker register، 11.66 اعتبارسنجی package و 11.67 صف تریاژ/ADR را تعریف کرده‌اند؛ این مرحله آن‌ها را به جریان مسئولیت و برنامه‌ریزی متصل می‌کند.
- در ورودی‌های قابل بررسی این checkpoint، package واقعی 12‌فایلی، snapshot manifest، checksum، catalog export، migration history، reconciliation report یا تصمیم امضاشدهٔ owner دریافت نشده است.
- نام افراد و اختیار سازمانی هیچ‌یک از نقش‌ها در دسترس نیست؛ همهٔ named ownerها تا معرفی رسمی UNASSIGNED هستند.
- بنابراین هیچ ADR تصویب نشده، هیچ LIVE_CONFIRMED finding ایجاد نشده و هیچ remediation برای اجرا مجاز نیست. «دریافت نشدن در این checkpoint» به معنی نبود constraint، داده یا مشکل در محیط مقصد نیست.
- وضعیت 11.66 همچنان BLOCKED_INCOMPLETE و blockerهای 11.65 باز می‌مانند. صف شش‌گانهٔ 11.67 صرفاً source-level triage است.

#### 11.68.2 — ماتریس مسئولیت و اختیار

| نقش | مسئولیت و اختیار مورد انتظار | وضعیت نام فرد |
|---|---|---|
| Product/Project Owner | تعیین اولویت محصول، پذیرش scope و ریسک کسب‌وکار؛ صدور مجوز مستقل اجرای تغییرات پس از تکمیل approvalها | UNASSIGNED |
| Domain Owners | تصمیم معنای عملیاتی و حسابداری هر دامنه، استثناها و معیار پذیرش | UNASSIGNED برای همهٔ دامنه‌ها |
| Data Owner | تعیین مالکیت داده، سیاست نگهداری/حریم خصوصی، مجازبودن snapshot و قواعد quarantine | UNASSIGNED |
| DB/Platform Owner | صحت catalog و migration، امکان‌پذیری constraint/rollout، backup و rollback/forward plan | UNASSIGNED |
| Security Reviewer | ارزیابی tenant isolation، least privilege، redaction، threat و دسترسی | UNASSIGNED |
| Independent Reviewer | بازبینی مستقل evidence، تصمیم و طرح اصلاح؛ نباید صرفاً همان نویسندهٔ remediation باشد | UNASSIGNED |
| Engineering Implementer | برآورد، طراحی فنی و اجرای تغییر فقط پس از gate و مجوز صریح | UNASSIGNED |

Domain Ownerهای موردنیاز: Inventory/Stock، Accounting & Finance/Ledger، Purchasing/Supplier/Invoice، Orders/Customer/Shift/Branch، Reservation/Restaurant Operations و Payments/Treasury. یک نفر می‌تواند چند نقش داشته باشد فقط اگر اختیار رسمی و تعارض منافع/استقلال review مستند شده باشد؛ برای P0، Independent Reviewer باید استقلال واقعی خود را نشان دهد.

**تفکیک اختیار:** تصویب ADR توسط Domain/Data/DB/Security ownerها، مجوز اجرای کد نیست. تأیید Product/Project Owner نیز جایگزین approval تخصصی، امنیتی یا دیتابیس نمی‌شود. اجرای تغییر فنی به هر دو مجموعهٔ approval و مجوز صریح کاربر نیاز دارد.

#### 11.68.3 — جریان intake و انتقال وضعیت

1. **Role appointment:** نام، سمت، حوزه، اختیار تصمیم، محدودهٔ مسئولیت، جانشین و تاریخ اعتبار هر role به‌صورت قابل‌ردیابی ثبت شود. نام حدسی یا تأیید شفاهی ثبت‌نشده پذیرفته نیست.
2. **Evidence acceptance:** package مطابق 11.63 و مراحل A تا J در 11.66 بررسی شود؛ تا رسیدن به ACCEPTED_FOR_REVIEW، هیچ count یا live finding مبنای تصمیم قرار نگیرد.
3. **Finding mapping:** هر finding معتبر به query، artifact، run ID، scope، classification و ADR مرتبط در 11.64/11.67 نگاشت شود. QUERY_FAILED، coverage ناقص یا UNKNOWN به‌عنوان zero یا clean بسته نمی‌شود.
4. **Owner decision:** برای هر ADR گزینهٔ انتخابی، گزینه‌های ردشده و دلیل، scope، exception، اثر داده، ریسک، rollback/forward strategy و approvals ثبت شود.
5. **Independent review:** reviewer مستقل evidence و تصمیم را بررسی و نتیجه، ایرادها و reference دقیق را ثبت کند. تغییرات درخواست‌شده باید پیش از عبور gate اعمال و دوباره review شوند.
6. **Gate transition:** فقط وقتی evidence، owner، approvals، design، آزمون و rollback لازم کامل است، status به مرحلهٔ بعد منتقل شود. هر نقص، status را BLOCKED یا NEEDS_RERUN نگه می‌دارد.

وضعیت‌های تصمیم/اجرا از هم جدا هستند: EVIDENCE_PENDING، EVIDENCE_ACCEPTED، OWNER_DECISION_PENDING، DESIGN_REVIEW، APPROVED_FOR_IMPLEMENTATION، IMPLEMENTATION_AUTHORIZED، IMPLEMENTED، VERIFIED، CLOSED، به‌علاوهٔ BLOCKED، REJECTED و DEFERRED. APPROVED_FOR_IMPLEMENTATION به‌تنهایی مجوز شروع تغییر نیست.

#### 11.68.4 — ماتریس تصمیم شش ADR

| ADR / Domain Owner لازم | پرسش دقیق تصمیم | evidence الزامی | شرط توقف؛ بدون فرض پیش‌فرض |
|---|---|---|---|
| ADR-P0-STK-001 / Inventory Owner | آیا Stock باید با FK مرکب به Ingredient و Warehouse هم-Shop متصل شود و کلیدهای یکتا/tuple موردنیاز چیست؟ | STK-001، CAT-003/004/005، CMP-001، duplicate/orphan/cross-Shop diagnostics با scope کامل و migration history مرتبط | تا روشن‌شدن وضعیت parent tuple، duplicateها، constraint واقعی و امکان rollout، FK یا backfill طراحی اجرایی نمی‌شود. |
| ADR-P0-LED-001 / Accounting & Finance Owner | مدل نهایی انتساب tenant برای LedgerEntry چیست و آیا Shop از توافق معتبر Voucher و Account قابل تعیین است؟ | LED-001، catalog/FK/index، migration history، null/conflict population و تطبیق تراز/سند | تا توافق والدها و سیاست حسابداری/immutability روشن نشود، shopId یا backfill فرض نمی‌شود؛ اختلاف و null قرنطینهٔ تصمیمی می‌ماند. |
| ADR-P0-INV-001 / Purchasing + Finance Owner | Supplier هویت سراسری با پروفایل Shop است یا موجودیت tenant-owned؛ PurchaseInvoice چگونه مالکیت می‌گیرد؟ | INV-001، Supplier/Warehouse ownership و catalog، migration history، دادهٔ redacted و نیازهای عملیاتی خرید | تا مدل Supplier و توافق مالکیت Supplier/Warehouse تصویب نشود، افزودن shopId/backfill انجام نمی‌شود؛ global unique بودن invoiceNumber بدون تصمیم مستقل تغییر نمی‌کند. |
| ADR-P0-ORD-001 / Orders Owner | semantics سفارش‌های بدون Shop/Customer/Shift و سیاست branchless، Customer shared identity و detach چیست؟ | ORD-001/002، catalog و migration، null/conflict distribution، مسیرهای read/write و workerها | تا سیاست guest/customer/shift/branch و رفتار SET NULL/RESTRICT تعیین نشود، الزام‌کردن nullableها یا backfill ممنوع است. |
| ADR-P0-RES-001 / Reservation & Operations Owner | Table/Area موجودیت tenant-owned صریح است یا resource registry؛ isolation رزرو و overlap چگونه اعمال شود؟ | RES-001، تصمیم مدل Table پیش از RES-002، CAT-003/004/005/006، extension/operator class و آزمون concurrency/timezone | تا prerequisite Table و semantics زمان/status/branch/tenant مشخص نشود، RES-002 یا تغییر exclusion constraint قابل تصویب نیست. |
| ADR-P0-PAY-001 / Payments & Finance Owner | parity بین SQL، Prisma و catalog با حفظ FK معتبر، nullable semantics و بدون duplicate چگونه برقرار شود؟ | PAY-001، CAT-003/004/005، MIG-001/002/003، source schema/migration و migration diff | تا catalog واقعی و تاریخچه migration بررسی نشود، constraint حذف/تکرار یا Prisma relation بازنویسی نمی‌شود. |

هر ADR باید علاوه بر Domain Owner، approvalهای متناسب Data Owner، DB/Platform Owner و Security Reviewer را داشته باشد. Independent Reviewer باید reference بازبینی را ثبت کند. نبود هر نقش لازم، تصمیم را OPEN/BLOCKED نگه می‌دارد.

#### 11.68.5 — قالب برنامهٔ remediation در سطح finding

برای هر finding فقط پس از evidence acceptance یک plan مستقل ایجاد شود. حداقل فیلدها:

- **Identity & proof:** finding_id، adr_id، domain، source refs، query IDs/version/hash، artifact refs، run ID، source SHA، classification، severity و rationale.
- **Scope & impact:** محیط و schema/table/tenantهای مشمول، scope_complete، affected_count فقط از query موفق با scope کامل، نمونهٔ redacted، اثر بر tenant/data/financial integrity، blast radius و کاربران/فرایندهای متأثر.
- **Diagnosis:** root cause اثبات‌شده، فرضیه‌های رد/تأییدنشده، invariant هدف، رفتار فعلی و رفتار مورد انتظار، وابستگی‌ها و مسیرهای read/write/worker.
- **Design:** گزینهٔ انتخابی و ADR مرجع، راهکار پیشنهادی، محدودیت‌ها، استثناها، سازگاری backward/forward، مالک تصمیم و approvalها.
- **Preconditions:** evidence معتبر، مالکیت داده تعیین‌شده، duplicate/orphan/conflict تعیین تکلیف، backup/restore test، ظرفیت/lock assessment، نسخهٔ برنامه و ترتیب deploy.
- **Rollout phases:** EXPAND (افزودن سازگاری بدون حذف رفتار قدیمی)، BACKFILL فقط برای رکوردهای قابل‌اثبات، QUARANTINE برای نامعلوم/متعارض‌ها، ENFORCE پس از پاک‌سازی و validation، CONTRACT فقط پس از اثبات عدم استفاده از مسیر قدیمی.
- **Execution safety:** dry-run report، تعداد رکوردهای candidate/eligible/quarantined/skipped، batch size، checkpoint/resume، idempotency key، transaction boundary، lock duration، timeout، replication/latency و معیار توقف.
- **Recovery:** rollback واقعی و محدودیت آن، forward-fix، restore point، owner تصمیم‌گیر هنگام توقف، و روش جلوگیری از دو بار اعمال‌شدن batch. برای تغییرات داده‌ای، rollback نباید وعدهٔ بازگردانی دادهٔ مالی immutable با حذف/بازنویسی باشد.
- **Verification:** acceptance tests، negative cross-Shop tests، دو-Shop integration، concurrency و race tests، migration replay/diff، reconciliation قبل/بعد، monitoring/alert و مدت observation.
- **Sign-off:** Domain Owner، Data Owner، DB/Platform Owner، Security Reviewer، Independent Reviewer، implementation authorization ref و زمان UTC.

هیچ affected_count=0 بدون query موفق و scope کامل ثبت نمی‌شود. مقدار نامعلوم باید UNKNOWN بماند، نه صفر.

#### 11.68.6 — وابستگی‌ها و ترتیب پیشنهادی برنامه‌ریزی

این ترتیب وابستگی است، نه مجوز اجرای migration:

1. **Foundation gate:** معرفی ownerها، مجوز snapshot ایزولهٔ read-only، تحویل package و پذیرش 11.66. تا این مرحله هیچ live remediation plan از حالت template خارج نمی‌شود.
2. **Shared tenant/data invariants:** تعیین semantics کلیدها و مالکیت tenant و الگوهای مشترک FK، index، audit و quarantine؛ Stock می‌تواند پس از evidence/ADR خودش وارد طراحی دقیق شود، اما نباید پیش از تعیین قرارداد مشترک به‌صورت منفرد enforce شود.
3. **Ledger و Invoice:** تصمیم مالکیت و منبع انتساب قبل از افزودن shopId یا backfill. Ledger به علت immutability و تطبیق مالی نیازمند کنترل مستقل حسابداری است؛ Invoice به تصمیم Supplier و Warehouse وابسته است.
4. **Orders:** پس از روشن‌شدن Customer identity، Shift ownership و branchless policy؛ مسیرهای POS، worker، گزارش و detach باید با هم بررسی شوند.
5. **Reservation:** ابتدا مدل و مالکیت Table/Area، سپس prerequisite مربوط به RES-002 و طراحی exclusion/isolation. این مسیر به مدل resource و semantics عملیاتی وابسته است.
6. **Payments parity:** می‌تواند پس از دریافت catalog و migration history به‌صورت تحلیل فنی موازی آماده شود؛ هر تغییر Prisma/SQL باید با DB owner هماهنگ و از duplicate/drop ناخواسته جلوگیری کند. اجرای آن نباید از تصمیم‌های مالی و rollout مشترک جدا شود.
7. **Cross-domain rollout:** زمان‌بندی نهایی بر اساس dependency واقعی migrationها، deploy order، نسخهٔ برنامه، backup/restore و آزمون‌های یکپارچه تعیین شود؛ هیچ دامنه‌ای صرفاً به‌خاطر مستقل‌بودن ظاهری parallel اجرا نشود.

#### 11.68.7 — Gateها و stop conditions غیرقابل‌چشم‌پوشی

- evidence زنده دریافت نشده → live finding نداریم؛ فقط SOURCE_DESIGN_RISK/UNKNOWN.
- owner رسمی معرفی نشده → ADR در OWNER_DECISION_PENDING/BLOCKED می‌ماند.
- scope یا query coverage ناقص است → count صفر و ادعای clean ممنوع.
- ADR و DB/Security approval کامل نیست → طراحی نهایی برای اجرا تأیید نشده است.
- مجوز صریح کاربر برای تغییر فنی وجود ندارد → هیچ کد، schema، migration، backfill یا repair اجرا نمی‌شود.
- dry-run، backup/restore و rollback/forward plan آزموده نشده → هیچ write operation یا rollout مجاز نیست.
- دادهٔ مالی ثبت‌شده یا موجودی تاریخی مبهم/متعارض است → حدس، cascade، بازنویسی یا حذف ممنوع؛ quarantine و بررسی owner لازم است.
- شکست query، timeout، permission error، snapshot ناقص یا hash mismatch → BLOCKED/REJECTED_INTEGRITY، نه موفقیت.
- استقلال reviewer یا audit trail قابل اثبات نیست → gate بسته نمی‌شود.

#### 11.68.8 — وضعیت واقعی این checkpoint

| مورد | وضعیت ثبت‌شده |
|---|---|
| Evidence package دوازده‌فایلی | NOT_RECEIVED |
| Snapshot identity / read-only provenance | NOT_RECEIVED |
| Owner identities و authority | UNASSIGNED |
| Owner decisions / امضای شش ADR | NOT_RECEIVED؛ همه OPEN/BLOCKED |
| Independent review | NOT_STARTED |
| Live findings و affected counts | NOT_VERIFIED / UNKNOWN |
| Remediation plans | DRAFT_TEMPLATE_ONLY |
| DB/Security approvals | NOT_RECEIVED |
| مجوز صریح اجرای فنی | NOT_AUTHORIZED |
| کد، schema، migration، داده و production | بدون تغییر در این مرحله |

#### 11.68.9 — ایمنی، handoff و Definition of Done

**اقدام مجاز فعلی:** فقط تحلیل source-level، آماده‌سازی قالب‌ها و ثبت وضعیت blockerها. دسترسی production، دریافت credential/secret، query زنده، تغییر داده، migration، backfill، quarantine عملیاتی و repair انجام نمی‌شود. اگر evidence تهیه می‌شود، فقط snapshot ایزوله و مجاز با read-only role و خروجی redacted طبق قرارداد 11.63/11.66 تحویل شود؛ credential یا dump حاوی PII خام در گفتگو یا PR قرار نگیرد.

**Handoff لازم برای عبور:** معرفی رسمی roleها و نام مسئولان؛ package کامل و قابل‌اعتبارسنجی؛ تصمیم‌های هر ADR با گزینه و دلیل؛ approvalهای تخصصی؛ review مستقل؛ و سپس مجوز جداگانهٔ کاربر برای اجرای فنی.

- [x] وضعیت واقعی نبود package و نبود owner decision در این checkpoint ثبت شد.
- [x] نقش‌ها، حدود اختیار و تفکیک approval از implementation authorization تعریف شد.
- [x] جریان intake تا gate و شرط انتقال status مشخص شد.
- [x] پرسش، evidence، owner و stop condition هر شش ADR در ماتریس تصمیم ثبت شد.
- [x] قالب remediation plan با فازهای rollout، dry-run، idempotency، recovery و verification تعریف شد.
- [x] وابستگی‌ها و ترتیب برنامه‌ریزی دامنه‌ها ثبت شد.
- [x] محدودیت read-only و عدم اجرای تغییرات فنی تصریح شد.
- [ ] ownerهای واقعی معرفی و اختیارشان تأیید شود.
- [ ] package واقعی طبق 11.66 پذیرفته شود.
- [ ] شش ADR با evidence و approvalهای لازم تعیین تکلیف شوند.
- [ ] remediation planهای مبتنی بر finding واقعی و review مستقل تصویب شوند.
- [ ] مجوز صریح اجرای فنی جداگانه دریافت شود.

**نتیجهٔ 11.68:** چارچوب intake مالکیت و برنامه‌ریزی اصلاحات آماده است؛ اما چون package و owner decision واقعی دریافت نشده، همهٔ شش ADR باز/مسدود، remediationها در حد template و اجرای فنی غیرمجاز باقی می‌ماند.

**گام بعدی 11.69:** P0 remediation plan baseline & dependency/rollout sequencing — فقط پس از پذیرش evidence و تصمیم‌های owner؛ اگر ورودی‌ها همچنان نرسیده باشند، به‌روزرسانی blockerها و handoff بدون ساختن plan اجرایی فرضی.

**محدودهٔ تغییر 11.68:** فقط docs/PRODUCT-ROADMAP.md. هیچ schema، migration، router، service، worker، test، seed، UI یا دیتابیس تغییر نمی‌کند. PR شمارهٔ 1 باید Draft و unmerged باقی بماند.

### 11.69 — P0 remediation plan baseline & dependency/rollout sequencing

**هدف:** تثبیت baseline برنامهٔ اصلاح شش ریسک P0، تعیین وابستگی‌های بین‌دامنه‌ای، تعریف rollout و معیارهای ورود/توقف/بازگشت؛ بدون تبدیل ریسک source-level به نقص زنده، بدون انتخاب ADR به‌جای owner و بدون صدور مجوز اجرا.

**وضعیت واقعی:** PLAN BASELINE TEMPLATE READY / LIVE SCOPE & OWNER DECISIONS NOT VERIFIED / EXECUTION BLOCKED

#### 11.69.1 — ورودی‌ها و محدودیت baseline

- این baseline بر قرارداد evidence مرحلهٔ 11.63، ماتریس review مرحلهٔ 11.64، blocker register مرحلهٔ 11.65، validation gate مرحلهٔ 11.66، triage و ADRهای مرحلهٔ 11.67 و ماتریس owner/approval مرحلهٔ 11.68 متکی است.
- در این checkpoint، package واقعی evidence، catalog مقصد، migration history محیط هدف، finding زندهٔ پذیرفته‌شده، owner identity یا ADR امضاشده در دسترس نیست.
- بنابراین برنامهٔ زیر یک **baseline برنامه‌ریزی و ترتیب وابستگی** است؛ نه برآورد قطعی زمان، تعداد رکورد، میزان downtime، ترتیب نهایی migration یا دستور اجرای عملیاتی.
- شش ریسک همچنان SOURCE_DESIGN_RISK/LIVE UNKNOWN هستند. هیچ affected_count، تعداد رکورد قابل backfill، conflict، orphan یا constraint نامعتبر برای محیط مقصد معلوم نیست.
- هیچ کد، schema، migration، داده یا دیتابیس در این مرحله تغییر نمی‌کند. همهٔ اقدام‌های write، backfill، quarantine عملیاتی و enforcement تا عبور gateهای 11.68 و مجوز صریح کاربر ممنوع‌اند.

#### 11.69.2 — Baseline یکپارچهٔ شش بستهٔ اصلاح

| بسته | هدف invariant پس از تصمیم و evidence | پیش‌نیازهای غیرقابل‌چشم‌پوشی | وضعیت فعلی |
|---|---|---|---|
| RP-STK-001 / Stock | هر Stock فقط به Ingredient و Warehouse مجاز همان Shop متصل باشد؛ tuple و FK مرکب مطابق مدل مالکیت مصوب enforce شوند | STK-001 و CAT-003/004/005/CMP-001؛ بررسی duplicate parent tuple، orphan و cross-Shop؛ ADR-P0-STK-001 | TEMPLATE_ONLY / BLOCKED |
| RP-LED-001 / LedgerEntry | هر entry به سند و حساب سازگار با tenant مصوب منتسب شود؛ ثبت مالی immutable و قابل تطبیق بماند | LED-001، catalog/migration، null/conflict analysis، تصمیم مالکیت Shop و تأیید Finance؛ ADR-P0-LED-001 | TEMPLATE_ONLY / BLOCKED |
| RP-INV-001 / PurchaseInvoice | invoice، supplier و warehouse طبق مدل Supplier و مالکیت فاکتور مصوب هم‌راستا باشند؛ uniqueness شماره فاکتور ناخواسته تغییر نکند | INV-001، Supplier/Warehouse evidence، migration history، تصمیم Supplier ownership و سیاست شماره فاکتور؛ ADR-P0-INV-001 | TEMPLATE_ONLY / BLOCKED |
| RP-ORD-001 / Order | tenant، customer، shift و branch attribution و رفتار guest/detach صریح و امن باشد | ORD-001/002، null/conflict analysis، مسیرهای POS/worker/report، تصمیم Customer/Shift/branch و رفتار referential action؛ ADR-P0-ORD-001 | TEMPLATE_ONLY / BLOCKED |
| RP-RES-001 / Reservation | رزرو به resource/table متعلق به دامنهٔ درست متصل شود و جلوگیری از overlap با tenant، زمان و status سازگار باشد | RES-001؛ تصمیم مدل Table/Area؛ prerequisite RES-002؛ CAT-003/004/005/006 و بررسی extension/operator class؛ ADR-P0-RES-001 | TEMPLATE_ONLY / BLOCKED |
| RP-PAY-001 / Payments | رفتار SQL، Prisma و catalog مقصد از نظر tuple، actions و nullable semantics سازگار و بدون FK تکراری باشد | PAY-001، CAT-003/004/005، MIG-001/002/003، migration diff و DB review؛ ADR-P0-PAY-001 | TEMPLATE_ONLY / BLOCKED |

Invariantهای جدول، **هدف پیشنهادی برای بررسی** هستند و تا تصویب ADR، معنای قطعی داده یا قرارداد نهایی سیستم محسوب نمی‌شوند.

#### 11.69.3 — ترتیب وابستگی و مسیر بحرانی

**Gate 0 — Evidence & authority foundation**
- معرفی رسمی Domain/Data/DB/Security ownerها و reviewer مستقل طبق 11.68.
- دریافت package از snapshot ایزولهٔ مجاز و read-only؛ پذیرش هویت، provenance، checksum، coverage، catalog semantics و migration history طبق 11.66.
- ثبت findingهای واقعی با scope و classification و اتصال هر finding به ADR.
- خروجی لازم: EVIDENCE_ACCEPTED و RECONCILIATION_COMPLETE برای هر دامنهٔ مربوط؛ نبود خروجی یا query failure مانع عبور است.

**Gate 1 — Shared data/tenant contract**
- تعیین الگوی مشترک ownership، composite key/FK، رفتار nullable و referential actions، index validation، audit و quarantine.
- تصمیم باید با Shop/Branch/Warehouse invariants موجود و قرارداد دسترسی tenant سازگار باشد.
- خروجی لازم: تصمیم‌های مشترک مستند، review دیتابیس و امنیت، و فهرست exceptionهای legacy. این gate به‌تنهایی هیچ داده‌ای را تغییر نمی‌دهد.

**Gate 2 — Domain design approvals**
- Stock: بررسی parent tuple، uniqueness و ارتباط Stock با Ingredient/Warehouse.
- Ledger و Invoice: ابتدا تعیین مالکیت/انتساب tenant؛ سپس طراحی افزودن ستون یا constraint احتمالی. هیچ shopId از رابطهٔ حدسی یا والد ناسازگار استخراج نمی‌شود.
- Orders: تعیین semantics سفارش‌های بدون Shop، Customer، Shift و Branch؛ اثر بر POS، worker، گزارش و عملیات detach بررسی شود.
- Reservation: تصمیم Table/Area و resource ownership قبل از RES-002 و هر تغییر exclusion.
- Payments: تطبیق SQL/Prisma/live و انتخاب راهبرد parity؛ حذف یا بازسازی constraint فقط با evidence و diff review.
- خروجی لازم: ADR امضاشده و design review کامل برای هر بسته.

**Gate 3 — Per-domain rollout readiness**
- تهیهٔ plan مبتنی بر finding واقعی، اندازه‌گیری حجم و skew، duplicate/conflict، lock/performance، ظرفیت backup/restore، deploy compatibility و آزمون‌های قبل/بعد.
- اجرای dry-run فقط روی snapshot/test clone مجاز؛ خروجی باید candidate، eligible، quarantine و skipped را جدا کند.
- خروجی لازم: DB/Security/Domain approvals، independent review، rollback یا forward-fix معتبر و مجوز صریح اجرای فنی.

**Gate 4 — Controlled implementation & verification**
- اجرای مرحله‌ای در محیط غیرتولیدی، بررسی migration diff و آزمون‌های دو-Shop و منفی cross-Shop.
- هر rollout محیط واقعی نیازمند change window، owner حاضر، monitoring و stop authority است؛ این مرحله در این checkpoint مجاز یا آغاز نشده است.
- خروجی لازم: نتیجهٔ هر batch، reconciliation پس از تغییر، آزمون invariantها و sign-off مستقل.

**Gate 5 — Contract & closure**
- حذف مسیر legacy یا constraint موقت فقط پس از اثبات عدم مصرف، سازگاری نسخه‌ها، گذشت observation window و تأیید ownerها.
- بستن finding فقط با closure evidence، query/تست موفق، migration state روشن و review مستقل؛ clean CI یا صفر شدن یک query منفرد به‌تنهایی closure نیست.

#### 11.69.4 — ماتریس وابستگی بین بسته‌ها

| وابستگی | چرا مهم است | قاعدهٔ برنامه‌ریزی |
|---|---|---|
| Evidence/owner foundation → همهٔ بسته‌ها | بدون provenance، scope و authority، طراحی و شمارش قابل اتکا نیست | همهٔ بسته‌ها در حالت BLOCKED می‌مانند |
| Shared tenant/data contract → Stock, Ledger, Invoice, Order, Reservation, Payments | الگوی مشترک FK، ownership، nullable و audit از تصمیم‌های جزیره‌ای متناقض جلوگیری می‌کند | طراحی نهایی هر دامنه باید با قرارداد مشترک سازگار باشد |
| Supplier ownership → Invoice | تعیین Shop فاکتور به مدل Supplier و Warehouse وابسته است | تا تصمیم Supplier، shopId/backfill فاکتور ممنوع |
| Customer/Shift/Branch semantics → Orders | الزام nullable یا تغییر FK می‌تواند سفارش‌های guest/legacy و مسیرهای POS/worker را تحت‌تأثیر قرار دهد | تمام consumerها و detach behavior پیش از enforce بررسی شوند |
| Table/Area/resource ownership → Reservation | exclusion بر شناسهٔ resource بدون مالکیت روشن، isolation را ثابت نمی‌کند | RES-002 تا تصویب مدل و prerequisite متوقف است |
| Catalog + migration history → Payments parity | SQL source به‌تنهایی وضعیت واقعی محیط و duplicate semantic FK را نشان نمی‌دهد | ابتدا live reconciliation؛ سپس Prisma diff و تصمیم DB |
| Ledger/Payments accounting semantics → financial posting integration | سازگاری پرداخت و دفترکل باید از نظر مبلغ، currency، idempotency و ثبت immutable هماهنگ باشد | تغییرات مالی مستقل از قرارداد posting/reconciliation نهایی نشوند |

**نکتهٔ موازی‌سازی:** پس از Gate 0، تحلیل catalog و تهیهٔ draft فنی Payments می‌تواند هم‌زمان با جمع‌آوری تصمیم‌های عملیاتی سایر دامنه‌ها انجام شود؛ اما اجرای migrationها یا enforcement موازی مجاز نیست مگر DB Owner ترتیب قفل‌ها، dependency migration و deploy compatibility را تأیید کند.

#### 11.69.5 — الگوی rollout استاندارد برای هر بسته

| فاز | هدف | معیار ورود | معیار خروج/توقف |
|---|---|---|---|
| FREEZE & BASELINE | جلوگیری از تغییر کنترل‌نشده و ثبت baseline | owner، scope، نسخه و change window مشخص | هر تغییر هم‌زمان نامعلوم یا snapshot غیرقابل‌اعتماد → توقف |
| EXPAND | افزودن ساختار/کد سازگار بدون حذف مسیر قدیمی | ADR و migration design مصوب، backward compatibility review | migration diff ناخواسته، lock بیش از حد یا write path ناسازگار → rollback/forward plan |
| OBSERVE | سنجش رفتار نسخهٔ جدید بدون enforce مخرب | instrumentation و queryهای read-only معتبر | اختلاف شمارش، خطای tenant یا افت کارایی → توقف و بررسی |
| DRY-RUN | شبیه‌سازی candidate و اثر اصلاح | snapshot/test clone، query hash و scope کامل | هر candidate مبهم، conflict یا نتیجهٔ غیرقابل تکرار → quarantine/stop |
| BACKFILL | اصلاح batchهای قابل‌اثبات و مجاز | فقط پس از مجوز صریح، mapping معتبر، idempotency و recovery test | batch mismatch، افزایش conflict، lock/latency یا checksum drift → توقف |
| QUARANTINE | جدا نگه‌داشتن موارد نامعلوم/متعارض بدون حدس | سیاست نگهداری، دسترسی، audit و owner تصمیم روشن | خطر حذف/افشای داده یا نبود مسیر رسیدگی → توقف و escalation |
| ENFORCE | اعمال constraint و invariant نهایی | backfill/reconciliation کامل، index آماده، constraint قابل validate، owner/DB/security approval | validation failure یا نقض invariant → عدم فعال‌سازی/forward recovery |
| CONTRACT | حذف مسیر قدیمی/موقت | همهٔ consumerها مهاجرت کرده‌اند و observation window تأیید شده | consumer ناشناخته یا نسخهٔ ناسازگار → حفظ سازگاری |
| CLOSE | بستن finding و ثبت نتیجه | تست‌ها، queryها، audit، owner و independent review کامل | هر evidence ناقص → OPEN/BLOCKED باقی بماند |

این جدول ترتیب منطقی است؛ بعضی فازها بسته به نوع constraint یا migration ممکن است تکرار شوند یا ادغام شوند، اما هیچ مرحلهٔ حفاظتی بدون دلیل مصوب حذف نمی‌شود.

#### 11.69.6 — معیارهای کمی و عملیاتی که باید پیش از زمان‌بندی واقعی جمع‌آوری شوند

برای جلوگیری از زمان‌بندی حدسی، قبل از هر برآورد باید موارد زیر با دادهٔ محیط مجاز اندازه‌گیری شوند:

- شمار کل و توزیع رکوردها به تفکیک tenant، null، duplicate، orphan، mismatch و conflict؛ فقط query موفق با scope کامل.
- تعداد و اندازهٔ جدول، رشد روزانه، نرخ write، skew tenantها و بیشترین batch قابل تحمل.
- indexهای موجود، اندازهٔ index، validity/readiness، نیاز به ساخت concurrent و محدودیت transaction آن.
- مدت تخمینی lock و اثر روی query latency، connection pool، replication lag و worker backlog.
- حجم backup، زمان restore آزموده‌شده، نقطهٔ بازیابی و امکان forward-fix.
- ترتیب deploy برنامه/worker و schema، سازگاری نسخهٔ قبلی و بعدی، rollback application و migration reversibility.
- زمان change window و نفرات مسئول monitoring، توقف و تأیید ادامه.
- معیارهای SLO/alert: خطای FK، خطای tenant mismatch، نرخ deadlock/timeout، latency، queue lag و reconciliation delta.

تا زمانی که این مقادیر جمع‌آوری نشده‌اند، duration، batch size، downtime، تعداد رکورد اصلاحی و تاریخ پایان نباید تخمین قطعی یا commit شود.

#### 11.69.7 — کنترل‌های خاص دادهٔ مالی و موجودی

- LedgerEntry، JournalVoucher، Payment، Refund، Settlement و TreasuryMovement باید با حفظ traceability، idempotency و قواعد immutability اصلاح شوند؛ حذف یا بازنویسی سند ثبت‌شده راهکار پیش‌فرض نیست.
- هر اصلاح مالی باید با حسابداری دوبل، توازن بدهکار/بستانکار، ارز/واحد مبلغ، دورهٔ مالی، ارتباط پرداخت و تطبیق مانده قبل/بعد سازگار باشد.
- هر اصلاح موجودی باید movement/audit history، warehouse ownership، recipe deduction و برگشت/لغو سفارش را حفظ کند.
- رکوردهای فاقد مالکیت اثبات‌شده باید به مسیر exception/quarantine با actor، reason، evidence و زمان ارجاع شوند؛ انتقال خودکار به اولین Shop یا Shop پیش‌فرض ممنوع است.
- هیچ cascade یا SET NULL نباید به‌طور ناخواسته tenant key، سابقهٔ مالی یا مالکیت را پاک کند؛ رفتار دقیق روی tupleهای واقعی review شود.

#### 11.69.8 — برنامهٔ آزمون و معیار پذیرش

برای هر بسته، test plan باید دست‌کم شامل این گروه‌ها باشد:

1. **Schema/migration:** Prisma validate/generate، migration diff، replay از دیتابیس خالی و ارتقا از snapshot نماینده، catalog tuple/action/index validation.
2. **Tenant isolation:** دو Shop مستقل، تلاش cross-Shop برای هر FK و API، شناسهٔ والد معتبر ولی متعلق به Shop دیگر، نبود membership و دسترسی غیرمجاز.
3. **Legacy/null semantics:** guest، nullable parent، رکورد مبهم، orphan، duplicate، detach و عملیات تاریخی؛ نتیجه باید مطابق ADR باشد.
4. **Concurrency/idempotency:** درخواست هم‌زمان، retry، worker دیررس، batch resume و اجرای مجدد بدون اعمال دوباره.
5. **Financial/inventory reconciliation:** تراز دفترکل، مبلغ/واحد ارز، گردش پرداخت/Refund/Treasury، مقدار موجودی و movement history قبل/بعد.
6. **Operational safety:** lock، timeout، deadlock، queue lag، backup/restore و stop/resume.
7. **Independent review:** بازبینی queryها، fixtureها، پوشش منفی و نتایج توسط reviewer مستقل.

هیچ بسته‌ای با صرفاً سبزشدن unit test یا migration روی دیتابیس خالی بسته نمی‌شود؛ evidence محیط هدف و آزمون ارتقا/رفتار واقعی لازم است.

#### 11.69.9 — وضعیت فعلی، blockerها و خروجی قابل تحویل

| قلم | وضعیت فعلی |
|---|---|
| Baseline برنامه و rollout template | READY — DOCUMENTED |
| Dependency map شش بسته | READY — PROVISIONAL |
| Evidence package و catalog مقصد | NOT_RECEIVED |
| Finding زنده و اندازهٔ scope | NOT_VERIFIED / UNKNOWN |
| Owner identity و ADR sign-off | UNASSIGNED / NOT_RECEIVED |
| برآورد حجم، lock، batch و downtime | NOT_AVAILABLE |
| Rollback/restore test محیط هدف | NOT_RUN |
| Remediation plan اجرایی هر دامنه | BLOCKED — TEMPLATE_ONLY |
| Implementation authorization | NOT_AUTHORIZED |
| کد/schema/migration/data change در این مرحله | NONE |

خروجی لازم برای تبدیل template به plan اجرایی:
- evidence پذیرفته‌شده و findingهای واقعی با scope کامل؛
- owner و ADR امضاشده برای همان finding؛
- design و migration diff بازبینی‌شده؛
- sizing و dry-run روی snapshot/test clone؛
- batch/idempotency، backup/restore و rollback/forward proof؛
- acceptance test و monitoring؛
- DB/Security/Domain approval، review مستقل و مجوز صریح کاربر.

#### 11.69.10 — Definition of Done و گام بعد

- [x] baseline برنامه‌ریزی شش بستهٔ P0 تعریف شد؛ بدون ادعای finding زنده.
- [x] مسیر بحرانی از evidence/authority تا closure مشخص شد.
- [x] dependency map بین Stock، Ledger، Invoice، Orders، Reservation و Payments ثبت شد.
- [x] rollout استاندارد Expand/Observe/Dry-run/Backfill/Quarantine/Enforce/Contract/Close تعریف شد.
- [x] معیارهای sizing، lock، batch، backup/restore و stop condition مشخص شد.
- [x] الزامات آزمون tenant، concurrency، مالی و موجودی ثبت شد.
- [x] وضعیت واقعی نبود evidence، owner و authorization حفظ شد.
- [ ] evidence واقعی پذیرفته و findingهای scoped ایجاد شوند.
- [ ] ADR و owner approvals برای هر دامنه تکمیل شوند.
- [ ] plan اجرایی و sizing هر finding از دادهٔ معتبر استخراج شود.
- [ ] dry-run، recovery و acceptance tests در محیط مجاز پاس شوند.
- [ ] مجوز اجرای فنی صریح صادر شود.

**نتیجهٔ 11.69:** baseline وابستگی و rollout برای برنامه‌ریزی آماده است؛ اما چون evidence زنده، owner decision و اندازه‌گیری محیط هدف موجود نیست، تمام شش بسته TEMPLATE_ONLY/BLOCKED هستند و هیچ اجرای اصلاحی آغاز نشده است.

**گام بعدی 11.70:** P0 blocker revalidation & evidence/owner handoff checkpoint — بررسی مجدد دریافت package، معرفی ownerها و وضعیت blockerها؛ اگر ورودی‌ها نرسیده باشند، ثبت دقیق موانع و مسیر handoff بدون ساختن plan یا نتیجهٔ اجرایی فرضی.

**محدودهٔ تغییر 11.69:** فقط docs/PRODUCT-ROADMAP.md. هیچ schema، migration، router، service، worker، test، seed، UI یا دیتابیس تغییر نمی‌کند. PR شمارهٔ 1 باید Draft و unmerged باقی بماند.


### 11.70 — P0 blocker revalidation & evidence/owner handoff checkpoint

**هدف:** بازاعتبارسنجی blockerهای P0 پس از baseline مرحلهٔ 11.69، بررسی مخزن برای artifactهای واقعی evidence و owner decision، و ثبت handoff قابل‌اجرا؛ بدون تبدیل CI یا مستندات طراحی به مدرک دیتابیس زنده، بدون انتساب مسئولیت به افراد نامشخص و بدون مجوز اجرای اصلاحات.

**وضعیت واقعی:** BLOCKER REVALIDATION COMPLETE / NO ACCEPTED LIVE EVIDENCE OR OWNER DECISIONS / IMPLEMENTATION BLOCKED

#### 11.70.1 — دامنهٔ بررسی و نتیجهٔ intake

- شاخهٔ بررسی‌شده: `docs/accounting-phase-1-audit`؛ head پیش از این checkpoint: `66273f2d536e11d0576a5239435123198660f123`.
- درخت Git همان SHA به‌صورت recursive بررسی شد: 651 path و پاسخ tree کامل بود؛ artifactهای intake مورد انتظار 11.63 (از جمله run manifest، query registry، catalog exports، migration-history redaction، reconciliation report، checksum manifest و owner decisions) در مسیرهای مخزن یافت نشدند.
- فایل‌های snapshot در نام برخی تست‌ها/سرویس‌ها یا migrationهای مربوط به snapshotهای عملیاتی سفارش/موجودی، **evidence محیط مقصد نیستند** و به‌عنوان package intake پذیرفته نمی‌شوند.
- فایل‌های roadmap، ADR، schema، migration، تست و CI فقط شواهد source/repository هستند؛ هیچ‌کدام هویت snapshot مقصد، اجرای query read-only، catalog واقعی، migration history نصب‌شده یا امضای owner را اثبات نمی‌کنند.
- CI شمارهٔ 532 برای SHA بالا با conclusion=success مشاهده شد. این نتیجه فقط موفقیت workflow همان commit را نشان می‌دهد؛ نه اجرای diagnosticهای P0، نه دسترسی به دیتابیس مقصد، نه صحت catalog زنده و نه approval دامنه‌ای.
- در ورودی‌های این checkpoint هیچ package دوازده‌فایلی، snapshot manifest، checksum، query result، catalog export، migration history محیط هدف، reconciliation report یا owner decision امضاشده دریافت نشد.
- **تفسیر مهم:** NOT_RECEIVED یعنی مدرک در ورودی‌های بررسی‌شده موجود/قابل‌پذیرش نیست؛ به معنی نبود constraint، migration، رکورد یا defect در دیتابیس مقصد نیست. برای آن موارد فقط UNKNOWN معتبر است.

#### 11.70.2 — طبقه‌بندی وضعیت‌ها؛ جلوگیری از نتیجه‌گیری نادرست

| وضعیت | معنی عملیاتی | نتیجه‌ای که نباید از آن گرفته شود |
|---|---|---|
| NOT_RECEIVED | artifact در ورودی/مخزن مورد بررسی تحویل نشده است | نبود آن قابلیت یا داده در محیط مقصد |
| NOT_RUN | اجرای query، تست یا review هنوز آغاز نشده است | نتیجهٔ صفر یا موفق |
| UNKNOWN | وضعیت واقعی با شواهد موجود قابل تعیین نیست | سالم، ناسالم یا صفر بودن |
| QUERY_FAILED | query اجرا شده اما خطا، timeout یا permission/scope issue داشته است | نبود رکورد یا نبود constraint |
| REJECTED_INTEGRITY | artifact به‌علت hash mismatch، provenance نامعتبر، دستکاری یا ناسازگاری ساختاری پذیرفته نشده است | استفاده از بخشی از نتایج بدون بررسی مجدد |
| ACCEPTED_FOR_REVIEW | هویت، provenance، checksum و قالب اولیه تأیید شده؛ بررسی معنایی هنوز لازم است | تأیید finding یا اجازهٔ remediation |
| RECONCILIATION_COMPLETE | پوشش و مقایسهٔ source/live برای scope مشخص تکمیل شده است | approval مالک یا مجوز اجرا |
| OWNER_DECISION_PENDING | evidence قابل بررسی است اما تصمیم مسئول دامنه دریافت نشده است | انتخاب خودکار گزینهٔ پیشنهادی |

هر query باید status، scope، زمان، نسخه/hash، تعداد ردیف در صورت موفقیت، محدودیت‌ها و علت failure را جداگانه ثبت کند. Query ناموفق یا ناقص هرگز به شمارش صفر تبدیل نمی‌شود.

#### 11.70.3 — blocker register بازاعتبارسنجی‌شده

| Blocker | وضعیت این checkpoint | مدرک لازم برای رفع | نقش پاسخ‌گو (نام) | شرط رفع blocker | اثر پایین‌دستی |
|---|---|---|---|---|---|
| P0-BLK-001 — snapshot/environment | NOT_RECEIVED / UNKNOWN | manifest محیط و snapshot ایزولهٔ مصوب، شناسه و زمان capture، PostgreSQL/version، schema/database scope و محدودیت‌ها | Data Owner + DB/Platform Owner — UNASSIGNED | محیط هدف و snapshot نماینده با provenance قابل‌تأیید مشخص شود | همهٔ queryهای زنده و scope دامنه‌ها متوقف می‌مانند |
| P0-BLK-002 — read-only access/provenance | NOT_RECEIVED / NOT_RUN | تأیید رسمی مجوز read-only، هویت اجراکننده/نقش، مسیر امن اجرا، audit و تأیید مجازبودن snapshot | Data Owner + Security Reviewer — UNASSIGNED | مجوز و نقش حداقلی read-only تأیید و provenance ثبت شود؛ credential در repo/chat تحویل نشود | اجرای مجاز diagnosticها ممکن نیست |
| P0-BLK-003 — query execution/results | NOT_RUN; results NOT_RECEIVED | manifest اجرای query bundle نسخه‌دار، hash queryها، وضعیت تک‌تک queryها و خروجی redacted با scope کامل | DB/Platform Owner — UNASSIGNED | queryها روی snapshot مجاز با coverage کامل اجرا شوند؛ failureها جداگانه ثبت شوند | هیچ live finding یا affected_count معتبر نیست |
| P0-BLK-004 — catalog constraints/FK/index/extensions | NOT_RECEIVED / UNKNOWN | CAT-001 تا CAT-006 شامل constraints، ordered FK columns/actions/validation، index definitions/validity/readiness و extensions/operator classes | DB/Platform Owner — UNASSIGNED | خروجی catalog کامل، provenanceدار و از نظر tuple/action/validation بازبینی شود | Stock، Ledger، Invoice، Order، Reservation و Payments نمی‌توانند به enforcement design برسند |
| P0-BLK-005 — migration history/checksum | NOT_RECEIVED / UNKNOWN | MIG-001 تا MIG-003، خروجی redacted از migration history نصب‌شده، وضعیت finished/rolled-back/failed و تطبیق checksum با source migration set | DB/Platform Owner — UNASSIGNED | تمام migrationهای source و نصب‌شده به‌صورت دقیق و با exceptionهای روشن reconciled شوند | migration parity، rollout order و وضعیت schema نامطمئن می‌ماند |
| P0-BLK-006 — source/live reconciliation | BLOCKED_BY_003_004_005 | CMP-001 و reconciliation report با source SHA، schema/migration manifest، query/artifact refs، coverage و classification اختلاف‌ها | Data Owner + DB/Platform Owner + Engineering Reviewer — UNASSIGNED | مقایسهٔ کامل source/live انجام و اختلاف‌ها به findingهای scoped تبدیل شوند | شش بسته فقط SOURCE_DESIGN_RISK/LIVE UNKNOWN باقی می‌مانند |
| P0-BLK-007 — owner/ADR signoff | NOT_RECEIVED; all six ADRs OPEN/BLOCKED | معرفی رسمی Domain Ownerها و decision record امضاشده برای هر ADR با گزینه، دلیل، scope، استثنا، ریسک و approvals | Product/Project Owner + Domain Owners — UNASSIGNED | owner دارای اختیار معرفی و هر تصمیم با evidence مربوط و approval تخصصی ثبت شود | هیچ طراحی دامنه‌ای نهایی یا مورد تصویب تلقی نمی‌شود |
| P0-BLK-008 — security/integrity review | NOT_STARTED / NOT_RECEIVED | review provenance، least privilege، redaction/PII، checksum، زنجیرهٔ نگهداری، query safety و استقلال reviewer | Security Reviewer + Independent Reviewer — UNASSIGNED | review مستند و ایرادهای بحرانی بسته یا با exception مصوب ثبت شوند | package ممکن است رد یا در وضعیت BLOCKED بماند؛ پذیرش معنایی مجاز نیست |
| P0-BLK-009 — domain closure evidence | NOT_RECEIVED / NOT_RUN | closure evidence مختص هر دامنه: queryهای موفق، دو-Shop مثبت/منفی، migration/catalog proof، reconciliation مالی/موجودی، تست concurrency و sign-off | هر Domain Owner + Independent Reviewer — UNASSIGNED | معیارهای 11.64/11.67 و ADR همان دامنه با evidence واقعی پاس شوند | هیچ P0 بسته نمی‌شود و remediation اجرایی آغاز نمی‌گردد |

**قاعدهٔ مالکیت:** نقش‌ها در جدول، نقش پاسخ‌گو هستند نه نام افراد. تمام نام‌ها، جانشین‌ها و حدود اختیار تا زمان معرفی رسمی UNASSIGNED می‌مانند. Engineering Implementer مجاز نیست به‌جای Domain Owner یا DB Owner تصمیم مالکیت داده بگیرد.

#### 11.70.4 — ماتریس پذیرش artifactهای دوازده‌گانه

| فایل مورد انتظار | کنترل پذیرش | نقش تهیه‌کننده/تأییدکننده | وضعیت |
|---|---|---|---|
| 00-run-manifest.json | snapshot/environment identity، source SHA، زمان UTC، DB version، read-only role، operator/approval، limitations و query bundle version | DB Owner / Data Owner | NOT_RECEIVED |
| 01-query-registry.json | شناسه و نسخه/hash هر query، هدف، scope، ستون‌های خروجی و status | DB Owner / Independent Reviewer | NOT_RECEIVED |
| 02-catalog-constraints.json | نام/نوع constraint، ordered definition، actions، validated state و schema scope | DB Owner | NOT_RECEIVED |
| 03-catalog-fk-columns.json | ترتیب دقیق ستون‌های child/parent، تطابق tuple، referenced unique key و delete/update actions | DB Owner | NOT_RECEIVED |
| 04-catalog-indexes.json | definition، uniqueness، validity/readiness، ستون‌ها، predicate و وابستگی | DB Owner | NOT_RECEIVED |
| 05-catalog-extensions.json | extension/version و operator classهای مورد نیاز، خصوصاً برای exclusion و range semantics | DB Owner | NOT_RECEIVED |
| 06-migration-history-redacted.json | migrationهای نصب‌شده، checksum، finished/rolled-back/failed و redaction امن | DB Owner / Security Reviewer | NOT_RECEIVED |
| 07-source-migration-manifest.json | مجموعهٔ source migrationها، ترتیب، checksum و source commit مرتبط | Engineering Reviewer | NOT_RECEIVED |
| 08-reconciliation-report.json | source/live comparison، query/artifact refs، completeness، discrepancy و finding IDs | Data Owner / DB Owner | NOT_RECEIVED |
| 09-artifact-checksums.txt | checksum هر فایل، الگوریتم، ابزار/زمان تولید و امکان بازتولید | تهیه‌کننده package / Independent Reviewer | NOT_RECEIVED |
| 10-owner-decisions.json | شش ADR، owner identity/authority، گزینهٔ انتخابی و ردشده، دلیل، exception، approvals و timestamp | Domain Owners / Product Owner | NOT_RECEIVED |
| 11-review-log.md | reviewer، زمان، artifact refs، موارد رد/قبول، نقص‌ها، اقدام اصلاحی و نتیجهٔ بازبینی مستقل | Independent Reviewer / Security Reviewer | NOT_RECEIVED |

پذیرش دو مرحله دارد: **اعتبارسنجی اولیهٔ artifact** (identity، provenance، format، checksum، completeness و redaction) و سپس **بازبینی معنایی** (catalog/migration/source reconciliation و review دامنه). تکمیل فایل یا checksum معتبر به‌تنهایی به معنی تأیید محتوای آن نیست. هیچ artifactی صرفاً با CI سبز، وجود در Git، سند roadmap یا migration source پذیرفته نمی‌شود.

#### 11.70.5 — handoff مسئولیت‌ها و خروجی مورد انتظار

| نقش | مسئولیت تحویل/تصمیم | مرز اختیار |
|---|---|---|
| Product/Project Owner | معرفی ownerها، حل تعارض بین دامنه‌ها، تأیید scope محصول و صدور/عدم صدور مجوز جداگانهٔ اجرای فنی | جایگزین تأیید تخصصی Finance، DB یا Security نیست |
| Inventory/Stock Domain Owner | تصمیم ownership و semantics موجودی، Ingredient، Warehouse و اثر بر گردش انبار | بدون catalog و evidence، finding زنده اعلام نمی‌کند |
| Accounting/Finance Domain Owner | تصمیم Ledger، سند، دوره، توازن، immutability و ارتباط پرداخت/خزانه | تغییر دادهٔ مالی بدون تطبیق و sign-off مجاز نیست |
| Purchasing/Supplier Domain Owner | تصمیم Supplier identity/ownership و semantics PurchaseInvoice | نمی‌تواند از روی شناسه یا نام مشابه Shop را حدس بزند |
| Orders/Customer/Shift Domain Owner | تصمیم Customer shared identity، Shift، Branch، guest و detach semantics | nullable legacy را بدون evidence به required تبدیل نمی‌کند |
| Reservation/Operations Domain Owner | تصمیم Table/Area/resource ownership، overlap و lifecycle رزرو | RES-002 پیش از prerequisite مدل Table/Area جلو نمی‌رود |
| Payments/Treasury Domain Owner | تصمیم semantics حساب، Payment، Refund، Settlement و parity مالی | CI یا schema source جای reconciliation زنده را نمی‌گیرد |
| Data Owner | انتخاب snapshot مجاز، provenance، scope و قواعد دسترسی داده | credential یا dump خام/PII را در PR/chat منتشر نمی‌کند |
| DB/Platform Owner | اجرای queryهای read-only مصوب، catalog و migration capture، بررسی lock/index/migration semantics | هیچ write، backfill یا enforcement در این handoff انجام نمی‌دهد |
| Security Reviewer | least privilege، redaction، integrity، retention و ریسک افشا | تأیید امنیتی مستقل از approval محصول است |
| Engineering Implementer | نگهداری query/source manifest، mapping یافته به کد و آماده‌سازی تغییر فقط پس از gateها | اختیار مستقل برای تغییر schema/data یا عبور از blocker ندارد |
| Independent Reviewer | بازبینی مستقل artifact، query، ADR، test و closure evidence | نباید صرفاً همان تهیه‌کنندهٔ package باشد |

#### 11.70.6 — مسیر امن تحویل از سمت پروژه

- package باید از snapshot ایزوله و مجاز، با دسترسی read-only و scope مشخص تهیه شود؛ production dump خام، credential، token، connection string و PII در گفتگو، commit یا PR قرار نگیرد.
- خروجی‌ها تا حد امکان aggregate و redacted باشند؛ شناسه‌های حساس با شناسهٔ پایدار مستعارسازی شوند تا join/reconciliation ممکن بماند، بدون افشای دادهٔ شخصی.
- اگر artifact بزرگ یا حساس است، از مسیر امن سازمانی مورد تأیید Data/Security Owner تحویل شود؛ در PR فقط manifest/checksum و reference غیرحساس قرار گیرد.
- queryها فقط از registry نسخه‌دار و پس از تأیید scope اجرا شوند؛ هیچ query write یا migration در این checkpoint مجاز نیست.
- پس از دریافت package، ابتدا اعتبارسنجی 12 artifact و checksum؛ سپس coverage/query status؛ سپس catalog و migration reconciliation؛ سپس triage و ADR review انجام می‌شود.
- دریافت package یا امضای ADR به‌تنهایی مجوز اجرای کد نیست. اجرای فنی همچنان نیازمند approvalهای Domain/Data/DB/Security، independent review، dry-run/recovery proof و اجازهٔ صریح جداگانهٔ کاربر است.

#### 11.70.7 — وضعیت شش دامنه و تصمیم بعدی

| دامنه / ADR | وضعیت پس از بازاعتبارسنجی | ورودی تعیین‌کنندهٔ گام بعد |
|---|---|---|
| Stock / ADR-P0-STK-001 | OPEN / BLOCKED — SOURCE_DESIGN_RISK, LIVE UNKNOWN | STK-001 + CAT-003/004/005 + CMP-001 + Inventory Owner decision |
| Ledger / ADR-P0-LED-001 | OPEN / BLOCKED — SOURCE_DESIGN_RISK, LIVE UNKNOWN | LED-001 + catalog/migration evidence + Finance decision |
| PurchaseInvoice / ADR-P0-INV-001 | OPEN / BLOCKED — SOURCE_DESIGN_RISK, LIVE UNKNOWN | INV-001 + Supplier/Warehouse ownership evidence + Purchasing/Finance decision |
| Orders / ADR-P0-ORD-001 | OPEN / BLOCKED — SOURCE_DESIGN_RISK, LIVE UNKNOWN | ORD-001/002 + Customer/Shift/Branch evidence + Orders Owner decision |
| Reservation / ADR-P0-RES-001 | OPEN / BLOCKED — SOURCE_DESIGN_RISK, LIVE UNKNOWN | RES-001 + Table/Area prerequisite for RES-002 + catalog/extensions + Operations decision |
| Payments / ADR-P0-PAY-001 | OPEN / BLOCKED — SOURCE_DESIGN_RISK, LIVE UNKNOWN | PAY-001 + catalog/migration reconciliation + Payments/Finance decision |

- هیچ LIVE_CONFIRMED_DEFECT یا affected_count جدیدی ایجاد نشد.
- هیچ ADRی approved یا closed نشد؛ هیچ owner identity یا approval جدیدی دریافت نشد.
- هیچ blockerی صرفاً به‌دلیل موفقیت CI بسته نشد.
- هیچ کد، schema، migration، router، service، worker، test، seed، UI یا دیتابیس تغییر نکرد.

**تصمیم انتقال به 11.71:** اگر package واقعی و role/authority معتبر تحویل شود، 11.71 باید به‌عنوان **P0 evidence package integrity, coverage & source/live reconciliation review** اجرا شود. اگر package هنوز تحویل نشده باشد، به‌جای تکرار ممیزی source-level، فقط handoff دریافت‌نشده‌ها و blockerهای باز را به‌روزرسانی می‌کنیم؛ هیچ نتیجهٔ زنده یا plan اجرایی فرضی تولید نمی‌شود.

#### 11.70.8 — Definition of Done

- [x] درخت مخزن روی SHA دقیق بررسی و نبود فایل‌های package دوازده‌گانه در مسیرهای tracked تأیید شد.
- [x] CI #532 برای همان SHA به‌عنوان نتیجهٔ موفق workflow ثبت شد، با تصریح اینکه evidence دیتابیس نیست.
- [x] وضعیت NOT_RECEIVED، NOT_RUN، UNKNOWN، QUERY_FAILED و REJECTED_INTEGRITY از هم تفکیک شد.
- [x] هر 9 blocker با evidence لازم، نقش پاسخ‌گو، شرط رفع و اثر پایین‌دستی بازاعتبارسنجی شد.
- [x] ماتریس پذیرش هر 12 artifact و status فعلی آن ثبت شد.
- [x] نقش‌ها و حدود اختیار handoff تعریف شد؛ نام افراد UNASSIGNED باقی ماند.
- [x] مسیر امن تحویل snapshot و دادهٔ redacted، بدون credential/PII خام، ثبت شد.
- [x] هر شش ADR در حالت OPEN/BLOCKED و implementation authorization در حالت NOT_AUTHORIZED باقی ماند.
- [x] هیچ تغییر runtime/schema/migration/data انجام نشد.
- [ ] package واقعی با provenance و checksum دریافت و پذیرفته شود.
- [ ] ownerهای رسمی و اختیار تصمیم‌گیری معرفی شوند.
- [ ] reconciliation زنده و independent review تکمیل شود.
- [ ] ADRهای دامنه‌ای با evidence و approvalهای لازم تعیین تکلیف شوند.
- [ ] مجوز اجرای فنی جداگانه صادر شود.

**نتیجهٔ 11.70:** بازاعتبارسنجی blockerها تکمیل شد؛ در مخزن package واقعی evidence و owner decision امضاشده پیدا نشد. هر 9 blocker باز، هر 6 ADR مسدود و اجرای فنی غیرمجاز است. CI #532 موفق است، اما این موفقیت فقط کیفیت workflow همان commit را نشان می‌دهد و هیچ blocker دیتابیس یا مالکیت را نمی‌بندد.

**محدودهٔ تغییر 11.70:** فقط docs/PRODUCT-ROADMAP.md. PR شمارهٔ 1 باید Draft و unmerged باقی بماند.


### 11.71 — P0 evidence package integrity, coverage & source/live reconciliation review

**هدف:** اجرای مرحلهٔ پذیرش و بازبینی بستهٔ P0 بر اساس قراردادهای 11.59 تا 11.70؛ بررسی هویت و provenance، checksum، completeness، وضعیت queryها، معنای catalog، migration history و تطبیق source/live. این checkpoint باید نتیجهٔ واقعی intake را ثبت کند؛ در نبود package، نتیجهٔ review صریحاً BLOCKED_INCOMPLETE است و نباید با حدس یا اسناد source تکمیل شود.

**وضعیت واقعی:** REVIEW PROTOCOL EXECUTED AGAINST AVAILABLE REPOSITORY INPUTS / NO LIVE EVIDENCE PACKAGE RECEIVED / RECONCILIATION BLOCKED_INCOMPLETE

#### 11.71.1 — محدودهٔ اجرا و مبنای نسخه

- Repository: `Ayob1371/shop-monorepo`
- Branch: `docs/accounting-phase-1-audit`
- Source/head مورد بررسی پیش از این checkpoint: `a8174f26fd425bb30f83bb16178f3733ec8e955b`
- Roadmap موجود و tree کامل Git روی همین head بررسی شد؛ پاسخ tree شامل 651 path بود و truncated نبود.
- جست‌وجوی نام/مسیر برای run manifest، query registry، catalog constraints/FK/index/extensions، redacted migration history، reconciliation report، owner decisions، checksum manifest و review log انجام شد.
- مواردی با نام snapshot در repository وجود دارند، اما به کد و تست snapshotهای عملیاتی سفارش/موجودی و migrationهای آن‌ها مربوط‌اند؛ هیچ‌کدام package دیتابیس زنده یا خروجی queryهای P0 نیستند.
- فایل‌های source مانند schema.prisma، migration.sql، test، roadmap و ADR برای تحلیل طراحی سورس معتبرند، اما جایگزین snapshot، catalog مقصد، migration history نصب‌شده یا owner signoff نیستند.
- هیچ package واقعی 12 فایلی در ورودی‌های در دسترس این checkpoint دریافت نشد؛ بنابراین اعتبارسنجی محتوایی، checksum، coverage و source/live reconciliation قابل اجرا نبود.
- CI Run #533 با شناسهٔ `50218692954` برای همین head در زمان بررسی در حالت `in_progress` بود. Job `typecheck + test + migration` نیز در حال اجرا بود: dependencies نصب شده بود؛ Prisma Client generation در حال اجرا و migration/typecheck/unit tests هنوز pending بودند. این workflow روی commit جاری است، اما هیچ diagnostic P0 روی دیتابیس هدف اجرا نمی‌کند.
- CI result به‌هیچ‌وجه artifact evidence، مجوز read-only، DB catalog یا owner decision محسوب نمی‌شود.

#### 11.71.2 — نتیجهٔ اجرای intake و پذیرش

| کنترل | نتیجه | توضیح |
|---|---|---|
| Package presence | NOT_RECEIVED | بستهٔ 12 artifact تحویل نشده است |
| Snapshot/environment identity | NOT_RECEIVED / UNKNOWN | snapshot هدف و manifest موجود نیست |
| Provenance/read-only authority | NOT_RECEIVED / NOT_RUN | نقش read-only، operator و مجوز ثبت‌شده وجود ندارد |
| Artifact checksums | NOT_RECEIVED / NOT_RUN | checksum manifest و bytes قابل بررسی موجود نیست |
| Query registry/results | NOT_RECEIVED / NOT_RUN | query execution manifest و resultها موجود نیستند |
| Catalog semantics | UNKNOWN | constraints/FK/index/extensions محیط مقصد قابل مشاهده نیستند |
| Migration history | UNKNOWN | `_prisma_migrations` محیط مقصد دریافت نشده است |
| Source/live reconciliation | BLOCKED_INCOMPLETE | source manifest به‌تنهایی برای مقایسهٔ live کافی نیست |
| Owner decisions | NOT_RECEIVED | شش ADR همچنان OPEN/BLOCKED هستند |
| Security/integrity review | NOT_STARTED | artifactی برای بررسی integrity و redaction دریافت نشده است |
| Independent review | NOT_STARTED | review مستقل بر package واقعی آغاز نشده است |
| Domain closure | NOT_RUN | معیارهای بسته‌شدن هیچ دامنه‌ای ارزیابی نهایی نشده‌اند |

**نتیجهٔ رسمی intake:** `BLOCKED_INCOMPLETE` — نه `REJECTED_INTEGRITY` و نه `ACCEPTED_FOR_REVIEW`. چون artifactی دریافت نشده، هیچ hash mismatch یا defect در package گزارش نمی‌شود؛ صرفاً دادهٔ کافی برای پذیرش وجود ندارد.

#### 11.71.3 — ماتریس پوشش query و مدارک لازم

| Scope | Query IDs | مدرک/خروجی لازم | وضعیت فعلی |
|---|---|---|---|
| Snapshot identity و schema scope | CAT-001, CAT-002 | DB identity/version، schema/table scope، snapshot time و completeness | NOT_RECEIVED |
| Constraint catalog | CAT-003 | constraint type/definition، validation، actions و schema scope | NOT_RECEIVED |
| Ordered foreign-key columns | CAT-004 | child/parent ordered tuples و referenced key دقیق | NOT_RECEIVED |
| Index catalog | CAT-005 | definition، uniqueness، validity/readiness، predicate و columns | NOT_RECEIVED |
| Extensions/operator classes | CAT-006 | extension/version و operator classهای مورد نیاز | NOT_RECEIVED |
| Installed migration inventory | MIG-001 | migration table discovery و دسترسی/coverage | NOT_RECEIVED |
| Installed migration history | MIG-002 | نام، checksum، started/finished، rolled-back/failed و زمان | NOT_RECEIVED |
| Source/installed migration comparison | MIG-003 | تطبیق دقیق source migration set با history نصب‌شده | NOT_RECEIVED |
| Stock integrity | TEN-P0-STK-001 | duplicate/orphan/cross-Shop و parent tuple proof | NOT_RECEIVED |
| Ledger attribution | TEN-P0-LED-001 | Voucher/Account Shop agreement، null/conflict و reconciliation | NOT_RECEIVED |
| PurchaseInvoice attribution | TEN-P0-INV-001 | Supplier/Warehouse ownership agreement و invoice uniqueness evidence | NOT_RECEIVED |
| Orders attribution | TEN-P0-ORD-001, TEN-P0-ORD-002 | Shop/Customer/Shift null، mismatch و branch/guest semantics | NOT_RECEIVED |
| Reservation isolation | TEN-P0-RES-001 | table/resource ownership، overlap scope/status/time semantics | NOT_RECEIVED |
| Reservation prerequisite | TEN-P0-RES-002 | فقط پس از اثبات وجود/تصویب مدل Table/Area و operator semantics | BLOCKED_PREREQUISITE |
| Payments parity | TEN-P0-PAY-001 | SQL/Prisma/live tuple parity و duplicate semantic FK analysis | NOT_RECEIVED |
| Cross-domain reconciliation | TEN-P0-DEP-001, CMP-001 | source SHA، schema/migration hash، coverage و discrepancy mapping | NOT_RECEIVED |

قواعد تفسیر:
- query با statusهای FAILED، TIMED_OUT، PERMISSION_DENIED، NOT_RUN یا BLOCKED هرگز count=0 تولید نمی‌کند.
- نبود schema/table در نتیجهٔ query فقط زمانی MISSING است که query scope کامل و دسترسی لازم ثابت شده باشد؛ در غیر این صورت UNKNOWN یا QUERY_FAILED.
- تطبیق FK باید ترتیب ستون‌ها، referenced unique key، actions و validation را حفظ کند؛ مقایسهٔ صرف نام constraint کافی نیست.
- index ناموجود، invalid، not-ready، partial و duplicate semantic constraint وضعیت‌های متفاوت‌اند.
- migrationهای source و history نصب‌شده باید با checksum و وضعیت اجرا مقایسه شوند؛ تعداد migrationها به‌تنهایی اثبات parity نیست.
- RES-002 تا تعیین prerequisite مدل Table/Area و مجوز دامنه اجرا نمی‌شود.

#### 11.71.4 — دروازهٔ پذیرش بسته در زمان دریافت آینده

**Gate A — Intake identity**
- تمام 12 فایل مورد انتظار 11.63 با manifest و نسخهٔ package فهرست شوند.
- snapshot ID، environment، DB version، schema scope، capture time و source SHA مشخص باشند.
- operator، read-only role، approval و limitationها قابل تأیید باشند.
- عدم تطبیق هویت یا provenance نامعتبر → REJECTED_INTEGRITY یا BLOCKED، بر اساس علت مستند.

**Gate B — Integrity & privacy**
- checksum هر artifact با manifest تطبیق داده شود و الگوریتم/ابزار تولید معلوم باشد.
- فایل ناقص، دستکاری‌شده، تکراری یا ناسازگار quarantine شود؛ فایل ناقص به‌عنوان نتیجهٔ معتبر مصرف نشود.
- credential، token، connection string، secret و PII خام حذف شوند؛ redaction نباید join/reconciliation ضروری را غیرممکن کند.
- integrity mismatch → REJECTED_INTEGRITY؛ نقص قابل‌تکمیل → BLOCKED_INCOMPLETE.

**Gate C — Query coverage**
- تمام queryهای لازم برای scope مصوب حضور داشته باشند؛ version/hash و status هر query ثبت شود.
- SUCCESS باید با snapshot، زمان، scope و خروجی کامل مرتبط باشد.
- failure/timeout/permission/scope gap به‌عنوان failure مستقل ثبت شود و نه نتیجهٔ خالی.
- queryهای prerequisite مانند RES-002 تا رفع dependency اجرا نشوند.

**Gate D — Catalog & migration semantics**
- ordered FK tuples، target unique keys، delete/update actions، convalidated و index valid/ready بررسی شوند.
- extensions و operator classes با constraintهای واقعی تطبیق داده شوند.
- migration source manifest با history نصب‌شده و checksum/status مقایسه شود.
- SQL-only، Prisma-only، source-only، live-only، missing و duplicate semantic FK از هم تفکیک شوند؛ حذف یا ایجاد constraint از روی حدس مجاز نیست.

**Gate E — Source/live reconciliation**
- هر اختلاف باید artifact/query ref، source SHA، scope، classification، confidence و limitation داشته باشد.
- LIVE_CONFIRMED_DEFECT فقط با query موفق، coverage کامل، provenance معتبر و review قابل‌دفاع است.
- SOURCE_DESIGN_RISK با live defect یکی نیست؛ UNKNOWN هم سالم بودن و هم خرابی را اثبات نمی‌کند.
- affected_count فقط برای query موفق و scope کامل گزارش می‌شود.
- هر finding باید به دامنه، ADR، owner، severity، impact و closure criteria مرتبط شود.

**Gate F — Independent review & decision**
- Security/Integrity Reviewer و Independent Reviewer نتیجه را جداگانه امضا کنند.
- Domain Owner فقط در محدوده اختیار خود تصمیم بگیرد؛ DB Owner صحت catalog/migration و Product Owner scope محصول را تأیید کنند.
- نتیجهٔ نهایی هر دامنه یکی از این‌ها باشد: ACCEPTED_FOR_REVIEW، RECONCILIATION_COMPLETE، OWNER_DECISION_PENDING، BLOCKED، REJECTED_INTEGRITY یا NEEDS_RERUN.
- حتی RECONCILIATION_COMPLETE به‌معنی APPROVED_FOR_IMPLEMENTATION نیست.

#### 11.71.5 — source/live reconciliation matrix برای شش دامنه

| دامنه | سورسِ مورد بررسی در checkpointهای قبلی | شواهد زندهٔ لازم | نتیجهٔ فعلی |
|---|---|---|---|
| Stock | رابطهٔ Stock به Ingredient/Warehouse در audit سورس به‌صورت ID-only گزارش شده بود؛ composite target/FK نیازمند بررسی است | TEN-P0-STK-001، CAT-003/004/005، CMP-001؛ duplicate/orphan/cross-Shop و tuple proof | SOURCE_DESIGN_RISK / LIVE UNKNOWN |
| LedgerEntry | LedgerEntry فاقد shopId در schema source audit؛ Voucher/Account attribution و nullable parent semantics نیازمند تصمیم است | TEN-P0-LED-001، catalog و migration history؛ agreement/null/conflict و مالی | SOURCE_DESIGN_RISK / LIVE UNKNOWN |
| PurchaseInvoice | PurchaseInvoice فاقد shopId؛ Supplier و Warehouse ownership متفاوت؛ invoiceNumber global unique در source audit | TEN-P0-INV-001، catalog/migration؛ Supplier/Warehouse agreement و uniqueness | SOURCE_DESIGN_RISK / LIVE UNKNOWN |
| Orders | nullable Shop/Customer/Shift و relation semantics نیازمند owner decision | TEN-P0-ORD-001/002، catalog/migration و guest/detach/branch semantics | SOURCE_DESIGN_RISK / LIVE UNKNOWN |
| Reservation | tableId scalar و مدل Table/Area نیازمند تعیین تکلیف؛ exclusion scope نیازمند catalog validation | TEN-P0-RES-001، CAT-003..006؛ RES-002 فقط پس از prerequisite | SOURCE_DESIGN_RISK / LIVE UNKNOWN |
| Payments | در source audit برخی SQL composite FKها قوی‌تر از Prisma گزارش شده‌اند | TEN-P0-PAY-001، CAT-003/004/005، MIG-001..003؛ parity و duplicate semantic FK | SOURCE_DESIGN_RISK / LIVE UNKNOWN |

این ماتریس بازگویی یافته‌های source audit است، نه ادعای وجود defect زنده. هیچ affected_count، محیط، رکورد یا constraint زنده از دادهٔ موجود قابل استنتاج نیست.

#### 11.71.6 — blockerها، ADRها و وضعیت تصمیم

- P0-BLK-001 تا P0-BLK-009 طبق 11.70 باز هستند؛ intake این مرحله هیچ مدرک جدیدی برای بستن آن‌ها فراهم نکرد.
- هر شش ADR زیر OPEN/BLOCKED باقی می‌مانند:
  - ADR-P0-STK-001
  - ADR-P0-LED-001
  - ADR-P0-INV-001
  - ADR-P0-ORD-001
  - ADR-P0-RES-001
  - ADR-P0-PAY-001
- تمام owner identityها UNASSIGNED و تمام owner decisionها NOT_RECEIVED هستند.
- هیچ LIVE_CONFIRMED_DEFECT، affected_count، approved exception یا remediation authorization جدید ثبت نشد.
- هیچ backfill، migration، enforcement، data write، schema change یا runtime change مجاز یا اجرا نشد.

#### 11.71.7 — اقدام بعدی بر اساس trigger واقعی

1. **اگر package دریافت شود:** ابتدا فقط Gate A و B؛ در صورت عبور، Gate C؛ سپس catalog/migration و reconciliation؛ در پایان independent review و domain decision. package ناقص یا integrity-failed به‌صورت صریح رد/مسدود می‌شود.
2. **اگر فقط بخشی از package برسد:** فقط همان بخش با status محدود بررسی می‌شود؛ coverage ناقص مانع نتیجه‌گیری کلی است و هیچ scope ناموجود صفر فرض نمی‌شود.
3. **اگر package نرسد:** 11.72 نباید دوباره source audit یا متن تکراری تولید کند؛ فقط وضعیت blocker/handoff و مسئولیت‌های دریافت‌نشده را نگه می‌دارد. مسیر پیشرفت واقعی در این حالت تحویل evidence و معرفی ownerها از سوی پروژه است.
4. **اگر package کامل باشد اما owner decision نباشد:** reconciliation فنی می‌تواند تکمیل شود، اما ADRها OWNER_DECISION_PENDING و اجرای اصلاحات BLOCKED می‌مانند.
5. **اگر package و owner decisions کامل باشند:** مرحلهٔ بعدی طراحی remediation scoped و مستقل برای هر finding است؛ هنوز به معنی مجوز اجرای کد یا migration نیست.

#### 11.71.8 — Definition of Done

- [x] repository tree کامل روی SHA مشخص بررسی شد.
- [x] فایل‌های snapshot عملیاتی از evidence دیتابیس زنده تفکیک شدند.
- [x] CI #533 و وضعیت job/steps آن برای همان SHA ثبت شد؛ در زمان بررسی in_progress بود.
- [x] نبود package 12 artifact و نبود owner decision واقعی ثبت شد.
- [x] نتیجهٔ intake به‌درستی BLOCKED_INCOMPLETE تعیین شد؛ نه REJECTED_INTEGRITY و نه ACCEPTED_FOR_REVIEW.
- [x] پوشش queryهای CAT/MIG و شش دامنه با وضعیت واقعی مستند شد.
- [x] معیارهای شش gate پذیرش آینده و classification اختلاف‌ها تعریف شد.
- [x] هر 9 blocker و هر 6 ADR باز باقی ماندند.
- [x] هیچ live finding، affected_count یا مجوز اجرایی ساخته نشد.
- [x] فقط roadmap مرکزی تغییر کرد.
- [ ] package واقعی با provenance، checksum و coverage کامل دریافت شود.
- [ ] catalog و migration history محیط هدف بررسی و reconcile شوند.
- [ ] Security و Independent Review تکمیل شود.
- [ ] Domain Ownerها معرفی و ADRها تعیین تکلیف شوند.
- [ ] برای هر finding plan و مجوز مستقل اجرا صادر شود.

**نتیجهٔ 11.71:** اجرای review روی ورودی‌های موجود به `BLOCKED_INCOMPLETE` رسید؛ package evidence واقعی و owner decision دریافت نشده است. source-level risks همچنان LIVE UNKNOWN هستند. CI #533 در زمان بررسی در حال اجرا بود و هیچ نتیجهٔ نهایی به آن نسبت داده نمی‌شود. گام واقعی بعدی دریافت package و owner authority است، نه افزودن مستندات تکراری یا شروع remediation.

**محدودهٔ تغییر 11.71:** فقط `docs/PRODUCT-ROADMAP.md`. PR شمارهٔ 1 باید Draft و unmerged باقی بماند.

### 11.72 — P0 external evidence & owner handoff checkpoint

**هدف:** تعیین اینکه آیا پس از review مرحلهٔ 11.71 ورودی واقعی تازه‌ای برای عبور از blockerهای P0 رسیده است یا خیر؛ جلوگیری از ادامهٔ مستندسازی تکراری در نبود ورودی عملیاتی.

**وضعیت:** `EXTERNAL HANDOFF REQUIRED / NO NEW EVIDENCE OR OWNER DECISIONS RECEIVED / P0 EXECUTION BLOCKED`

- Repository/branch/head مبنا: `Ayob1371/shop-monorepo` / `docs/accounting-phase-1-audit` / `fb362d3a5399b3b90e95cc6fedfc364ad8beb467`.
- بازبینی tree کامل مخزن (651 path، بدون truncation) انجام شد؛ هیچ‌یک از 12 artifact بستهٔ P0 و هیچ owner decision امضاشده‌ای در مسیرهای مخزن یافت نشد.
- فایل‌های snapshot موجود، snapshotهای عملیاتی سفارش/موجودی‌اند و جایگزین snapshot دیتابیس، catalog مقصد یا migration history نصب‌شده نیستند.
- CI #534 برای همین SHA موفق است (Prisma Client، migration روی PostgreSQL تمیز، typecheck و unit tests). این CI تشخیص P0 روی دیتابیس هدف اجرا نمی‌کند و هیچ blocker داده/مالکیت را نمی‌بندد.
- هر 9 blocker و هر 6 ADR طبق 11.70–11.71 باز/مسدود باقی می‌مانند؛ live status و affected_count همچنان UNKNOWN هستند.
- اقدام بیرون از مخزن: تعیین رسمی Data Owner و Domain Ownerها؛ انتخاب snapshot مجاز و ایزوله؛ فراهم‌کردن provenance و دسترسی read-only؛ تحویل بستهٔ 12 artifact با checksum، query status و redaction؛ ثبت تصمیم‌های امضاشدهٔ دامنه‌ای. هیچ credential، dump خام production یا PII خام نباید در GitHub یا گفتگو قرار گیرد.
- تا دریافت و پذیرش ورودی‌ها، هیچ schema/runtime/migration/backfill/data-write، تغییر permission یا remediation اجرا نمی‌شود. این checkpoint مجوز اجرا ایجاد نمی‌کند.
- **توقف مستندسازی P0:** 11.73 فقط پس از دریافت package یا owner decision واقعی آغاز می‌شود؛ در غیر این صورت کار P0 در حالت انتظار برای handoff باقی می‌ماند و checkpoint تکراری دیگری تولید نمی‌شود.

#### Definition of Done

- [x] tree کامل مخزن و مسیرهای محتمل artifactهای P0 بررسی شد.
- [x] نبود package واقعی و owner decision تازه ثبت شد؛ snapshotهای عملیاتی با evidence دیتابیس اشتباه گرفته نشدند.
- [x] CI دقیقاً روی SHA مبنا بررسی شد و موفقیت آن از live DB evidence تفکیک شد.
- [x] handoff بیرونی و حداقل مدارک/اختیارات لازم مشخص شد.
- [x] توسعه و remediation تا دریافت evidence و مجوزهای مستقل متوقف ماند.
- [x] فقط roadmap مرکزی به‌روزرسانی شد.
- [ ] package واقعی و owner decisionهای رسمی دریافت و Gate A/B آغاز شود.

**نتیجهٔ 11.72:** در مخزن ورودی تازه‌ای برای بازکردن P0 gateها وجود ندارد. فاز ۰۰ از نظر مستندات طراحی و ممیزی source-level پیش رفته، اما از نظر پذیرش شواهد زنده، تصمیم مالکین و مجوز remediation هنوز بسته نیست. اقدام بعدی یک handoff واقعی خارج از مخزن است؛ نه تولید سند یا کد بیشتر.

**محدودهٔ تغییر 11.72:** فقط `docs/PRODUCT-ROADMAP.md`. PR شمارهٔ 1 باید Draft و unmerged باقی بماند.
