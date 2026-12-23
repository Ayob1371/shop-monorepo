# Owner Dashboard — Drill-down and Detail Page Specifications

**Status:** Proposed UX and workflow specification; not implemented.  
**Branch:** `chore/ecc-adoption-blueprint`  
**Parent:** `OWNER_DASHBOARD_SPECIFICATION.md`

## 1. Purpose and design rule

The dashboard is a navigation and decision surface, not a second accounting engine. Every displayed figure must open the records and calculation context that explain it. A drill-down must preserve the dashboard's branch, date range, timezone and applicable channel filters. It must never silently broaden the user's permission scope.

A page is not complete merely because it has a table. It must explain the record lifecycle, available actions, source documents, exceptions and audit history.

## 2. Shared detail-page shell

Every dashboard destination uses the following shared structure:

1. Breadcrumb: Overview / [metric or alert] / [detail].
2. Context strip: business, branch, date range, timezone, active filters and data freshness.
3. Definition panel: concise explanation of what is included and excluded from the result.
4. Summary row: only aggregates supported by the underlying records.
5. Filterable record list with stable pagination and explicit sort order.
6. Record detail drawer or page with source links and lifecycle history.
7. Export action subject to role permission and export audit policy.
8. Loading, empty, partial, stale, offline, permission-denied and error states.

The detail view must display the exact filter values used to produce the result. A user must be able to reset to the dashboard's original scope without losing context.

## 3. Sales and orders

### Entry points
- Net sales KPI.
- Sales trend.
- Sales by channel.
- Completed orders KPI.
- Recent activity entries.

### List columns
Order number, business date/time, branch, channel, service mode, status, gross amount, discounts, returns, net amount, payment status and cashier. Show customer identity only when permitted.

### Filters
Date basis, branch, channel, order status, cashier, table/service area, payment state and order number. Date basis must be explicit: order business timestamp, not an implicit browser-local date.

### Order detail
- Header: order ID, current lifecycle status, branch and timestamps.
- Lines: item, selected modifiers, quantity, unit price, discount allocation, tax treatment and line total.
- Totals: gross, discount, tax, completed returns and net sales with the configured calculation policy.
- Payments: separate payment attempts, captures, settlements, refunds and allocations.
- Fulfilment: dine-in/table, takeaway, delivery or online-channel information.
- Source: POS device, online channel or other origin.
- Audit timeline: actor, action, timestamp and before/after values for sensitive changes.

### Rules
- Cancelled and voided orders are excluded from net sales according to the approved policy.
- A completed order is not proof of payment collection.
- An order total is not automatically recognized accounting revenue.
- Refunds are shown from refund/payment records, not inferred from a changed order total.
- Editing a posted or paid order must follow a documented correction/reversal workflow.

## 4. Payment transactions and reconciliation

### Entry points
Payments collected KPI, payment mix, cash/receivables panels and reconciliation alerts.

### List columns
Payment reference, related order, branch, method, provider/terminal, amount, currency, lifecycle state, initiated/captured/settled/refunded timestamps and reconciliation state.

### Detail sections
- Original payment request and idempotency reference.
- Capture/authorization/settlement events as distinct lifecycle facts.
- Provider reference and terminal reference where available.
- Refunds and partial refunds linked to the original payment.
- Allocation to order and/or receivable.
- Reconciliation batch, statement line and mismatch reason.
- Retry history without exposing secrets or sensitive card data.

### Rules
- Failed, pending and merely authorized attempts are not collected funds.
- A successful capture and a bank settlement are distinct facts.
- Pending settlement is not available bank cash.
- Duplicate callbacks must not create duplicate receipts.
- Never display full card numbers, security codes, provider secrets or unnecessary personal data.

## 5. Cash drawers and shift close

### Entry points
Cash position KPI, shift performance panel and cash discrepancy alert.

### Shift list columns
Shift ID, branch, register/device, cashier, opening time, closing time, status, opening float, cash receipts, cash refunds, cash payouts, expected cash, counted cash and variance.

### Shift detail
- Opening float and opening actor.
- Cash movement ledger, each movement linked to its source.
- Cash sales and cash refunds, separated from card/online payments.
- Paid-in, paid-out and approved adjustments.
- Counted denomination breakdown where supported.
- Expected-versus-counted calculation with policy version.
- Close approval, reviewer and exception notes.
- Audit trail and offline/sync events.

### Rules
- Expected drawer cash must be derived from an authoritative cash movement ledger.
- Card terminal totals must never be added to physical drawer cash.
- A shift with incomplete sync or unresolved payment events must be visibly marked incomplete.
- Reopening a closed shift requires permission, reason and auditable correction semantics.

## 6. Inventory and cost attention

### Entry points
Inventory attention panel, cost and margin watch, low-stock alert and waste alert.

### Inventory list columns
Item/ingredient, SKU/barcode, base unit, warehouse, on-hand quantity, reserved quantity if applicable, available quantity, reorder point, last movement and freshness.

### Item detail
- Current stock by warehouse.
- Posted movement ledger: receipt, consumption, transfer, waste, count adjustment and return.
- Source document, actor and timestamp for each movement.
- Unit conversion and effective-dated conversion rule.
- Lot/expiry details only where the product model supports them.
- Stocktake history and unresolved variance.

### Cost and recipe detail
- Recipe version and effective period.
- Ingredient quantities and normalized units.
- Cost source and cost method.
- Last known purchase price and date.
- Theoretical cost versus actual recorded consumption.
- Coverage indicator and missing-cost explanation.
- Waste and variance separately identified.

### Rules
- Missing cost is unknown, not zero.
- Never compare quantities across incompatible units without a validated conversion.
- Historical reports must use the applicable recipe/cost policy, not silently apply today's recipe to past sales.
- Do not show margin as authoritative if recipe coverage or stock-cost integrity is inadequate.

## 7. Receivables and payables

### Customer receivables
Show posted invoices/charges, allocated receipts, credits, outstanding balance, due date, ageing bucket and dispute/status. Each balance opens the source documents and allocation history.

### Supplier payables
Show supplier invoice, goods receipt linkage, posted amount, allocated payments/credits, due date, outstanding balance and approval status. Unmatched invoice/receipt differences must be visible.

### Rules
- Draft documents do not enter posted balances.
- Unallocated payments are not silently allocated.
- Voids and reversals remain traceable.
- Ageing uses a documented as-of date and timezone.
- Supplier/customer access is tenant-scoped on every read and write.

## 8. Alert queue and exception handling

Each alert includes:
- Stable alert ID and category.
- Severity and creation time.
- Branch, register, shift or source record.
- Short explanation and impact.
- Evidence links.
- A permission-checked next action.
- Owner/assignee and resolution status where supported.

Alert categories:
- Sync failed or transactions pending too long.
- Cash variance beyond configured threshold.
- Payment capture/settlement mismatch.
- Critical stock below reorder point.
- Stocktake variance requiring approval.
- Purchase invoice mismatch or pending review.
- Missing recipe costs affecting margin coverage.

Do not create alerts from unverified heuristics without labeling them as estimates. Repeated events should be grouped or deduplicated so the queue remains actionable.

## 9. Recent activity

Activity rows must show event time, actor, action, source document, branch, result and a detail link. Distinguish user actions from automated system events. Failed and reversed actions remain visible to authorized users; the feed must not become an editable substitute for the audit log.

## 10. Accessibility and interaction

- Every chart has a table/list equivalent.
- Numeric columns align consistently and show currency/unit.
- Keyboard users can reach filters, rows, details and actions in logical order.
- Focus is managed when opening/closing drawers and dialogs.
- Status is conveyed by text and icon, not color alone.
- RTL and LTR mixed identifiers, dates and amounts are tested.
- Destructive or financial actions require explicit confirmation and a reason where policy requires it.

## 11. Acceptance criteria

- [ ] Every dashboard KPI and alert has a defined destination.
- [ ] Branch, date, timezone and relevant filters persist into detail.
- [ ] Server-side permissions are enforced for list, aggregate, export and detail endpoints.
- [ ] Every displayed amount can be traced to source records.
- [ ] Order, payment, settlement, refund and ledger states are distinct.
- [ ] Inventory quantity and cost views disclose units, policy and freshness.
- [ ] Sensitive actions and corrections are auditable.
- [ ] All required page states and accessibility behaviors are specified and tested.
- [ ] No detail page fabricates data or presents unknown values as zero.
