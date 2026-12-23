# Backend P0 Remediation and Verification Plan

**Status:** Proposed engineering backlog based on a preliminary, partial static review.  
**Branch:** `chore/ecc-adoption-blueprint`  
**Important:** This plan does not confirm that any finding has been reproduced in runtime or fixed. Confirm each item against the current source, schema, migrations and tests before changing code.

## 1. Release-blocking principles

P0 means a defect could expose another tenant's data, corrupt financial records, or make a critical financial figure materially misleading. No dashboard KPI or production launch gate may bypass these controls.

Do not batch unrelated fixes into a large opaque change. Each remediation should have:
- A confirmed root cause and affected call paths.
- A bounded patch with migration impact identified.
- Regression tests, including adversarial cases.
- A reviewer independent of the implementation where possible.
- Evidence from CI and a safe test database.
- A rollback or data-repair plan if existing records are affected.

## 2. P0-A — Tenant and branch isolation

### A1. Shift analytics scope
**Preliminary observation:** inspected analytics service appeared to query shifts by date without shop/tenant scope; router did not pass shop ID.

Tasks:
1. Trace every caller and the authenticated context.
2. Require tenant scope from trusted server context, never client input.
3. Apply tenant and authorized branch predicates in the service query.
4. Ensure comparison queries, counts, totals and exports use identical scope.
5. Add tests with two tenants and multiple branches.

Acceptance:
- A user in tenant A cannot infer tenant B shift counts, amounts, names or existence.
- Missing tenant context fails closed.
- Unauthorized branch IDs return a safe denial/empty policy without leaking existence.
- Aggregate and detail results reconcile within the same authorized scope.

### A2. Supplier ownership on create
**Preliminary observation:** supplier creation checked for a shop but the inspected create call appeared not to persist shop ownership.

Tasks:
1. Confirm current Prisma schema and generated client.
2. Set tenant ownership from trusted session context.
3. Reject or ignore client-supplied tenant identifiers; never allow mass assignment.
4. Enforce tenant scope on supplier read/update/delete and downstream purchase workflows.
5. Add database constraints where compatible with legacy data.

Acceptance:
- Supplier create always binds to the authenticated tenant.
- Cross-tenant supplier IDs cannot be read, edited, attached to invoices or deleted.
- Tests cover missing tenant, forged tenant ID and concurrent requests.

### A3. Purchasing ownership chain
**Preliminary observation:** inspected purchase invoice and item schema excerpts did not show direct shopId fields.

Tasks:
1. Map supplier, warehouse, purchase order, invoice, invoice item, goods receipt and payment relationships.
2. Define a single authoritative ownership chain.
3. Validate every referenced record belongs to the same tenant and permitted branch.
4. Prevent cross-tenant relation injection in create/update/bulk endpoints.
5. Add composite foreign keys or constraints where appropriate and feasible.

Acceptance:
- A purchase document cannot combine supplier/warehouse/items from different tenants.
- Nested mutations enforce ownership for every referenced ID.
- Tests attempt adversarial IDs at each relationship boundary.

### A4. Nullable tenant ownership
**Preliminary observation:** several inspected business models had nullable shopId fields.

Tasks:
1. Inventory all nullable tenant-owned models and all query paths.
2. Classify legacy/system/global records versus tenant-owned records.
3. Backfill ownership safely with an auditable migration plan.
4. Add NOT NULL, foreign key and uniqueness constraints where the domain requires them.
5. Make legacy/global access explicit and narrowly authorized.

Acceptance:
- No tenant-owned production record is silently unowned.
- Every exception has a documented global/system ownership rule.
- Migration dry-run, rollback strategy and post-migration integrity report exist.
- Isolation tests pass for every affected model and endpoint.

## 3. P0-B — Financial arithmetic and policy

### B1. Decimal-safe money
**Preliminary observation:** inspected order calculations used JavaScript number arithmetic.

Tasks:
1. Inventory every monetary calculation, including discounts, tax, refunds, payments, analytics and reports.
2. Choose one exact decimal representation and rounding policy for storage, API and computation.
3. Centralize arithmetic helpers; prohibit ad hoc float calculations in financial paths.
4. Define scale, maximum amount, rounding mode and overflow behavior.
5. Reconcile existing persisted values before any data migration.

Acceptance:
- No financial path relies on binary floating-point for authoritative money calculations.
- Unit tests cover fractional values, large values, repeated additions, split payments, partial refunds and rounding boundaries.
- Order totals equal the sum of their defined components.
- Posted ledger totals remain balanced under supported operations.

### B2. Configurable tax policy
**Preliminary observation:** inspected order logic contained a fixed 9% tax assumption.

Tasks:
1. Remove hard-coded tax rates from domain calculation paths.
2. Define effective-dated tax configuration by jurisdiction, business, product/category and applicable exemption as legally required.
3. Preserve the applied tax policy/rate on each posted source document.
4. Require authorized configuration changes and audit history.
5. Obtain jurisdiction-specific validation before enabling statutory claims.

Acceptance:
- Tax is never silently defaulted to a universal hard-coded rate.
- Historical documents retain the tax policy actually applied.
- Tax-exempt, zero-rated, changed-rate and rounding cases are tested.
- UI clearly distinguishes unconfigured tax policy from zero tax.

### B3. Finance API amount validation
**Preliminary observation:** inspected finance inputs accepted JavaScript numbers for debit/credit.

Tasks:
1. Define an exact wire format (for example decimal strings) with explicit currency.
2. Validate precision, scale, sign, range and mutually exclusive debit/credit rules.
3. Reject NaN, Infinity, exponent ambiguity and malformed decimal strings.
4. Ensure conversion to the domain decimal type occurs once at the boundary.
5. Audit the source document and actor for posted entries.

Acceptance:
- Invalid precision and out-of-range values are rejected before persistence.
- Currency mismatch is rejected or handled by an explicit conversion workflow.
- No silent rounding occurs at the API boundary.
- Balanced-entry invariants are enforced transactionally.

### B4. Trial balance and accounting policy
**Preliminary observation:** inspected trial balance logic appeared to calculate debit minus credit without a documented reporting policy.

Tasks:
1. Define opening balances, period movement, closing balances and account normal-balance presentation.
2. Define posting date versus transaction/business date.
3. Include only posted entries and handle reversals transparently.
4. Define period boundaries, locked periods and permissions.
5. Reconcile trial balance totals to the general ledger.

Acceptance:
- Trial balance is balanced under the approved accounting model.
- Draft and reversed entries are treated consistently.
- Opening + period movement = closing under documented semantics.
- Tests cover date boundaries, backdated entries, reversal and closed periods.

### B5. Sales analytics semantics
**Preliminary observation:** inspected analytics appeared to sum order.total by createdAt without excluding cancelled/voided states or consulting payment events.

Tasks:
1. Separate order sales, captured payments, settled payments and recognized accounting revenue.
2. Obtain approved date-attribution and cancellation/refund policies.
3. Build each metric from its authoritative domain records.
4. Expose data-quality gaps and reconciliation exceptions.
5. Ensure the UI label matches the metric's actual semantics.

Acceptance:
- An order total cannot be presented as collected cash.
- Cancelled/voided orders are treated according to approved policy.
- Partial/full refunds and pending/failed payments reconcile correctly.
- Dashboard aggregates equal their filtered detail records.

## 4. P1 follow-on gates (not a substitute for P0)

After P0 remediation, complete:
- Full endpoint/procedure/worker inventory and permission matrix.
- Accounting lifecycle: chart of accounts, posting, reversal, cash/bank, AR/AP, reconciliation, expenses, period close and statements.
- Payment lifecycle and terminal/provider adapters.
- Offline local persistence, idempotency, synchronization and conflict handling.
- Inventory, recipe costing, unit conversions, waste and stocktaking end-to-end.
- Multi-branch policy and consolidated reporting.
- Website and online-order channel integrations.
- Authentication/session, rate-limit, audit, backup/restore, observability and disaster recovery verification.

## 5. Verification evidence required

For each item, attach:
- Source paths and exact changed procedures.
- Migration files and clean-database deploy result, if applicable.
- Unit and integration test names/results.
- Two-tenant adversarial test evidence.
- Build, typecheck and lint results.
- CI run URL and commit SHA.
- Data migration validation and rollback evidence where relevant.
- Independent review result.

A green build alone is insufficient. A passing unit test alone is insufficient. A code comment saying a fix is complete is insufficient.

## 6. Execution order and dependencies

1. Confirm findings and map all affected call paths.
2. Fix tenant scope in analytics and supplier creation; test immediately.
3. Map and secure the purchasing ownership chain.
4. Inventory nullable tenant fields; prepare data remediation and constraints.
5. Define exact money and currency semantics before changing arithmetic.
6. Replace float calculations and hard-coded tax assumptions.
7. Define payment lifecycle and separate sales/cash/revenue analytics.
8. Rebuild trial balance/reporting contracts and reconciliation tests.
9. Run full security, migration, integration and regression suites.
10. Only then authorize dashboard production integration.

## 7. Current evidence status

At document creation:
- The source review is partial and static.
- No fix described above has been applied by this document.
- No CI, build, migration, database or runtime test has been executed by this document.
- No completion percentage is assigned.
