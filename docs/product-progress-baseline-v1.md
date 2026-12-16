# Product progress baseline — v1

**Status date:** 2026-12-16  
**Baseline scope:** the complete multi-tenant restaurant and fast-food commerce, operations and accounting product described in this repository and its product decisions.  
**Baseline rule:** this version fixes the weights and scoring method. Future reports must reuse them. A genuine scope change requires a separately recorded v2; it must not silently change v1 weights.

## 1. Fixed product weights

| Workstream | Weight | Includes |
|---|---:|---|
| Platform, tenancy, identity and configuration | 10% | shop isolation, auth/roles, settings, branch foundations, shared platform contracts |
| Restaurant operations, orders, POS and shifts | 15% | order lifecycle, dine-in/takeaway/delivery, cash shifts, kitchen workflow, table operations |
| Inventory, recipes, purchasing and suppliers | 12% | ingredients, stock movements, recipe costing, warehouses, purchasing and waste |
| Payments, refunds and treasury | 10% | payment lifecycle, allocations, capture, refund, cash/bank movements and reconciliation |
| Accounting, ledger, tax and financial reports | 18% | chart of accounts, vouchers, posting/reversal, fiscal periods, mappings, sales/returns, trial balance and reports |
| UI/UX, admin and mobile usability | 12% | professional workflows, responsive layouts, accessibility and operator usability |
| Online ordering, websites and integrations | 8% | customer ordering, restaurant website sync, POS/payment integrations and APIs |
| Offline, synchronization, security and resilience | 8% | offline operation, conflict handling, tenant/security controls, backups and recovery |
| Quality, CI, deployment and production readiness | 7% | automated tests, migration verification, observability, deployment and operational documentation |
| **Total** | **100%** | |

## 2. Evidence scoring

Every workstream is scored against its acceptance evidence, not the number of commits, files or lines:

- **0.00 — Not started:** no implementation evidence.
- **0.25 — Foundation:** design/contracts or partial implementation exists, but the end-to-end capability is incomplete.
- **0.50 — Implemented:** the main implementation exists and focused automated tests cover its core behavior.
- **0.75 — Integrated:** cross-module behavior and relevant CI checks pass; important edge cases are covered.
- **1.00 — Accepted:** end-to-end acceptance criteria, failure paths, permissions, migration/deployment and operational behavior are verified.

A workstream may use intermediate values only when a written checklist identifies which acceptance items are complete. A passing CI run validates only the checks it actually executes; it does not prove production readiness.

**Overall progress = sum(workstream weight × workstream evidence score).** Report both the weighted overall score and each workstream score. Unknown or unverified capabilities are not counted as complete.

## 3. Initial evidence snapshot (v1)

This is a repository-evidence snapshot, not a claim that the product is production-ready. Scores are deliberately conservative where a complete end-to-end audit has not yet been performed.

| Workstream | Weight | Initial score | Weighted contribution | Evidence / limitation |
|---|---:|---:|---:|---|
| Platform, tenancy, identity and configuration | 10% | 0.65 | 6.50 | Multi-tenant models and scoped finance services exist; full authorization and isolation audit remains. |
| Restaurant operations, orders, POS and shifts | 15% | 0.25 | 3.75 | Order lifecycle and shift foundations exist; complete restaurant workflows and POS acceptance remain. |
| Inventory, recipes, purchasing and suppliers | 12% | 0.20 | 2.40 | Inventory, warehouse, ingredient and recipe foundations exist; valuation, production and reconciliation remain. |
| Payments, refunds and treasury | 10% | 0.65 | 6.50 | Capture/refund safeguards, allocations and treasury integration have focused tests; full reconciliation and live integrations remain. |
| Accounting, ledger, tax and financial reports | 18% | 0.50 | 9.00 | Ledger/voucher foundations, mapping and sale/settlement draft flows exist; posting automation, returns and full reports remain. |
| UI/UX, admin and mobile usability | 12% | 0.15 | 1.80 | Existing application UI exists, but professional accounting and end-to-end restaurant workflows are not accepted. |
| Online ordering, websites and integrations | 8% | 0.10 | 0.80 | Existing commerce foundations only; restaurant-specific website/order synchronization is not accepted. |
| Offline, synchronization, security and resilience | 8% | 0.15 | 1.20 | Some tenant and financial fail-closed controls exist; offline-first and recovery are not verified. |
| Quality, CI, deployment and production readiness | 7% | 0.35 | 2.45 | Automated test/CI foundations exist and recent migration/typecheck/unit-test run passed; deployment and production acceptance remain. |
| **Total** | **100%** |  | **34.40%** | **Initial fixed baseline score: 34.4%.** |

The previous conversational estimates (including 40%) were not calculated using a stable, documented denominator and are superseded by this v1 evidence snapshot. The 34.4% figure is the new comparison point, not a statement that 65.6% of code is missing.

## 4. Rules for future updates

1. Do not change workstream weights or denominator within v1.
2. Increase a score only when a checklist item is implemented and its required evidence is available.
3. A design document alone earns foundation credit, not integrated or accepted credit.
4. A CI pass applies only to the exact commit and jobs that passed.
5. Keep incomplete, blocked and not-yet-audited items visible; do not silently assume they work.
6. If a capability is found to be absent, correct the affected checklist evidence and explain the correction. Do not disguise an audit correction as a change in scope.
7. Record scope additions/removals in a dated change log and create v2 only with an explicit product-scope decision.

## 5. Next acceptance milestones

- Complete sales-return request, quantity validation, approval, inventory disposition and accounting treatment without inferring missing line tax.
- Complete purchasing and inventory valuation/COGS integration.
- Complete voucher posting, reversals, fiscal-period controls and financial reports.
- Build and verify professional accounting and restaurant operator UI.
- Verify tenant isolation, permissions, offline/sync behavior and deployment readiness.
