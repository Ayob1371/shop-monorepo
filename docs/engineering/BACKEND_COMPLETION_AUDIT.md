# Backend Completion Audit — Preliminary Static Review

**Status:** Preliminary findings; not a certification or full security audit.
**Reviewed ref:** chore/ecc-adoption-blueprint.
**Method:** Selected GitHub source inspection only. No local install, database connection, migrations, runtime API calls, CI run or full test suite was executed.

## 1. Executive conclusion

**The backend cannot currently be certified as 100% complete or production-ready.**

The repository contains meaningful foundations and multiple domain modules, but the inspected code reveals incomplete business coverage, tenant-isolation risks, financial correctness risks and missing verification evidence. Some source comments explicitly describe temporary or unfinished behavior.

This is a partial static review. No defensible completion percentage can be assigned without a full endpoint inventory, test execution, environment review and acceptance criteria.

## 2. What exists in inspected source

- Next.js application with tRPC API wiring.
- Prisma/PostgreSQL data layer.
- Authentication and shared core packages.
- Domain areas for catalog, orders, delivery, inventory, finance, purchasing, CRM and analytics.
- Order, reservation and shift service classes.
- Inventory queue/worker files using BullMQ.
- Finance voucher creation and trial-balance query.
- Analytics endpoints for sales, shift performance and top products.
- Schema models for orders, inventory, recipes, purchasing, customers, shop, finance and audit-related data.
- Two visible Prisma migration directories.
- A Vitest test script and at least one order test file visible in the inspected tree.

Presence of files or endpoints does not prove complete behavior, data isolation or production readiness.

## 3. High-priority findings

### P0 — Tenant isolation and data correctness

1. **Shift analytics is not tenant-scoped.** The inspected service fetches shifts by date only; the router calls it without a shop ID. Source comments acknowledge that it can return shifts across tenants.
2. **Supplier creation does not persist tenant ownership.** The purchasing router checks that the user has a shop, but directly creates a supplier using only submitted input.
3. **Purchasing ownership chain needs review.** Purchase invoice and purchase invoice item models shown in the Prisma schema do not expose a direct shopId. Supplier and warehouse ownership must be validated through a secure relationship chain on every operation.
4. **Tenant IDs are nullable on several business-critical models.** For example Order, Shift, ChartOfAccount, JournalVoucher, Supplier, Customer and MenuItem have nullable shopId fields in the inspected schema. This complicates strict isolation and permits unscoped legacy rows unless constrained.
5. **Finance service contains stale/contradictory tenancy comments.** The inspected schema has shopId on ChartOfAccount and JournalVoucher, while service comments describe those fields as missing. Generated client, migrations and deployed schema need reconciliation.

### P0 — Financial correctness

1. **Order totals use JavaScript floating-point arithmetic.** The inspected OrderService calculates subtotal, tax and total with number arithmetic and rounding. Financial calculations should use decimal-safe arithmetic end-to-end.
2. **Tax is hard-coded at 9%.** This is not a configurable, jurisdiction-validated policy and must not be assumed correct for every shop, item or date.
3. **Finance input accepts JavaScript numbers for debit/credit.** Decimal conversion occurs later; precision, scale, currency and overflow rules are not visibly specified at the API boundary.
4. **Trial balance calculation is simplistic.** The service returns debit minus credit for each account without applying normal-balance presentation, period boundaries, opening balances or a documented reporting policy.
5. **Sales analytics aggregates order.total by order creation date.** The inspected query does not filter cancelled/voided states or use payment capture/settlement events. It must not be labelled collected cash or recognized revenue.
6. **Discount logic recalculates amounts with floating-point values and a fixed tax rate.** It compares discount amount against order total rather than a fully specified eligible discount base. Accounting and audit policy needs definition.

### P1 — Product/backend coverage gaps

- The main server router includes orders, inventory, finance, purchasing, CRM and analytics, but the inspected router does not include a dedicated POS/payment integration router.
- The inspected finance router exposes only voucher creation and trial balance. A complete accounting system also needs chart-of-accounts management, posting lifecycle, reversals, cash/bank, receivables/payables, reconciliation, expenses, period closing and financial statements.
- Payment capture, refund, settlement and terminal integration contracts were not evidenced in the inspected router/schema excerpts.
- Offline transaction persistence, synchronization protocol, idempotency keys, conflict handling and reconciliation were not evidenced as a complete implementation.
- Restaurant multi-branch authorization and consolidated reporting need explicit modeling and tests.
- Recipe costing, inventory unit conversion, waste and stocktaking must be verified as end-to-end workflows rather than inferred from model presence.
- Website/order-channel integration and real external provider connectivity were not verified.

## 4. Verification gaps

Not proven by this static review:
- Clean dependency installation and production build.
- TypeScript and lint success.
- Full unit, integration, contract and end-to-end test results.
- Prisma schema validation and migration deploy against a clean database.
- Tenant-isolation tests using at least two shops and adversarial identifiers.
- Financial invariant tests: balanced vouchers, precision, refunds, rounding and period close.
- Idempotency and concurrency tests.
- Authentication/session expiry, revocation and role/permission tests.
- Queue retry, duplicate job, poison message and worker recovery tests.
- Backup/restore and disaster recovery.
- Load/performance tests and database index review.
- Secrets, deployment configuration and production environment checks.

A test script or an individual test file is not proof that the suite passes or has adequate coverage.

## 5. Required completion gates

### Gate A — Inventory and architecture
Enumerate every router, procedure, service, worker, scheduled task and external integration. Map each endpoint to role, permission, tenant and branch scope. Identify mock/test-only code and source-of-truth ownership for orders, payments, stock and ledger.

### Gate B — Database and migrations
Validate schema and all migrations from an empty database. Reconcile migration history with deployed schema. Resolve nullable tenant ownership and enforce appropriate foreign keys, constraints and indexes. Test backup and restore.

### Gate C — Security and tenancy
Test cross-tenant read/write attempts for every router. Enforce authorization in procedures and services. Review public procedures, IDOR, mass assignment, rate limits and audit coverage. Confirm sensitive data is not exposed in logs or errors.

### Gate D — Financial and restaurant domain
Use decimal-safe money and quantity calculations. Define currency and rial/toman terminal conversion. Enforce double-entry invariants and posting/reversal controls. Implement payment lifecycle and reconciliation. Define order, discount, refund and tax policy. Verify inventory movements, recipes, unit conversions, waste, purchasing and shift cash close.

### Gate E — Reliability and integrations
Verify idempotency, concurrency, queue retries, deduplication, dead-letter/recovery, offline persistence, sync/conflict resolution, real payment terminal, printer, website and online order integrations where in launch scope. Document observability, backups and recovery runbooks.

### Gate F — Automated and operational verification
Build, typecheck, lint, unit, integration and E2E tests pass. Critical workflows have realistic fixtures. Security and tenant-isolation suites pass. Load and failure-mode tests meet agreed targets. Release checklist and rollback plan are documented.

## 6. Immediate remediation order

1. Fix and test tenant scoping in analytics and purchasing.
2. Define strict tenant/branch ownership for every model and migration.
3. Replace monetary floating-point calculations and hard-coded tax assumptions with centralized decimal-safe policies.
4. Define authoritative payment records and lifecycle before building revenue/cash dashboard KPIs.
5. Expand accounting core contracts and tests before presenting profit, cash or payable KPIs as authoritative.
6. Complete endpoint inventory and run actual CI, test, build and migration verification.
7. Publish measured completion by module and gate only after evidence exists.

## 7. Evidence boundary

This document records findings from selected source files on the reviewed branch. It does not modify application code and does not claim every file or runtime path has been inspected. Findings must be confirmed against the full repository and a safe test environment before remediation. No production database or deployment was accessed.
