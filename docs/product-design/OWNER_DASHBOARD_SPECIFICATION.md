# Design 01 — Owner Dashboard Specification

**Status:** Proposed UX specification; not implemented.
**Branch:** chore/ecc-adoption-blueprint
**Depends on:** PRODUCT_DESIGN_STRATEGY.md and DESIGN_SYSTEM_FOUNDATION.md

## 1. Purpose

The owner dashboard is the restaurant owner's decision cockpit. It must answer what happened, how much money was earned and collected, where margin is changing, what requires attention, and which records explain every number. It is not a decorative analytics page.

## 2. Audience and permissions

Primary audience: owner and authorized general manager. Owners may see permitted branches and consolidated results. Branch managers see assigned branches only. Accountants receive financial drill-downs only when authorized. Cashiers and kitchen staff receive role-specific workspaces, not this dashboard. Hiding navigation is not authorization: every query and drill-down must enforce tenant, branch and permission scope server-side.

## 3. Page structure

### Global context bar
- Business identity and branch selector.
- Date range: Today, Yesterday, 7 days, 30 days, This month, Previous month, Custom.
- Comparison: previous equivalent period; optionally same period last year.
- Data freshness and synchronization state.
- Notifications and help.

The selected branch and period apply consistently to all widgets. Each widget must disclose exceptions if its source uses a different time basis.

### Page header
- Title: Overview.
- Selected branch and localized date range.
- Permission-aware primary action such as New sale.
- Secondary actions: Reports and export snapshot.

### Priority alert queue
Show only actionable exceptions: failed synchronization, cash drawer discrepancy, critical low stock, purchase invoice awaiting review, unusual waste/stock variance, payment reconciliation exception. Each alert needs severity, affected branch/shift, age and direct next action. If no alerts exist, show a calm all-clear state.

## 4. KPI row

Show no more than six high-priority metrics:
1. Net sales.
2. Payments collected.
3. Completed orders.
4. Average order value.
5. Gross profit estimate, only when recipe-cost coverage is adequate.
6. Cash position from reconciled drawers and bank records.

Each KPI includes label, value, currency/unit, scope, comparison period, freshness, and a drill-down destination. Do not show net profit until expenses, payroll, depreciation, taxes, cost recognition and close rules are implemented and reconciled. Gross profit estimate is not net profit.

## 5. Main dashboard panels

### A. Sales trend
Daily/hourly sales buckets appropriate to the selected range. Show net sales and optionally payments collected as separate series. Exact values must be available on hover/focus and in a textual table. Drill down to Sales & Orders with filters preserved. Never label order totals as recognized revenue without an approved accounting policy.

### B. Payment mix
Cash, card terminal, online gateway, wallet/credit and other configured methods. Separate successful, pending, failed and refunded states. Show amount, percentage and denominator. Drill down to payment transactions and reconciliation. An order marked paid is not sufficient evidence that cash was collected.

### C. Sales by channel
Show only enabled channels: dine-in, takeaway, delivery, online, and configured alternatives. Display order count and net sales. Include an explicit unknown/unassigned category where needed.

### D. Cost and margin watch
Show menu items with margin pressure, ingredient price changes, recipe-cost coverage, waste and stock variance. Separate actual recorded cost, theoretical recipe cost and estimate. If coverage is low, replace charts with a setup task; never treat missing costs as zero.

### E. Cash and receivables
Show cash by drawer/active shift, reconciled bank balances, customer receivables, overdue balances, supplier payables and due dates. Every amount has an as-of timestamp and drill-down. Pending card settlements are not available cash.

### F. Inventory attention
Critical low-stock ingredients, days of cover only when history is adequate, purchase-price changes, open stocktaking differences and waste awaiting review. Drill down to item, warehouse and movement history.

### G. Shift performance
Active shifts, elapsed duration, order/payment totals, closing tasks, expected-vs-counted cash only after a defined cash reconciliation model exists, and audit exceptions. Avoid employee rankings without context for hours, station, channel and workload.

### H. Recent activity
Permission-aware feed for sales, refunds, shift close, purchase receipts, stock adjustments, manual discounts, finance vouchers/reversals and sync events. Include timestamp, actor, action, source document and status.

## 6. KPI dictionary and calculation contracts

Backend owns financial definitions; frontend must not independently calculate financial truth.

| Metric | Proposed definition | Required source / guardrail |
|---|---|---|
| Gross order value | Eligible order lines before discounts/returns | Order lines; define tax inclusion |
| Discounts | Authorized discounts in period | Discount records and audit |
| Returns/refunds | Completed refunds in period | Refund/payment records |
| Net sales | Eligible sales minus discounts and completed returns | Exclude cancelled/voided orders; define tax treatment |
| Payments collected | Successful captured/settled payments in period | Payment ledger, not order status |
| Customer receivable | Posted receivables less allocated receipts/credits | Accounting subledger |
| Supplier payable | Posted invoices less allocated payments/credits | Accounts payable |
| Average order value | Net sales divided by eligible completed orders | Identical date/branch/channel scope |
| Gross profit estimate | Net sales less COGS for covered items | Recipe versions, unit conversions, cost policy |
| Expected drawer cash | Opening float + cash receipts - cash refunds - cash payouts | Cash movement ledger per shift |
| Cash variance | Counted closing cash - expected cash | Approved close process and audit |
| Stock on hand | Posted stock movements by item/warehouse | Inventory ledger and freshness |

Exact accounting definitions, tax treatment and period attribution remain business decisions. Do not substitute order creation time for payment capture time or accounting posting date without an explicit rule.

## 7. Filter behavior

- Date range and branch are global.
- Filters persist through drill-down.
- A filter change reloads dependent widgets and visibly indicates loading.
- Partial widget failures must not make the entire dashboard appear successful.
- Export includes active filters, generation time, timezone and freshness.

## 8. Required states

- **Loading:** stable skeletons; never flash placeholder zeros.
- **New business:** setup guidance; no fabricated numbers.
- **No data:** explain that no qualifying transactions exist in the selected range.
- **Partial data:** identify missing recipe costs, unlinked settlements or other gaps.
- **Stale data:** show last refresh and stale source.
- **Offline:** show cached snapshot timestamp and disable/label metrics that cannot be trusted.
- **Sync pending/failed:** show counts and safe retry; retries must not duplicate transactions.
- **Permission denied:** do not leak values through aggregates.
- **Error:** unaffected panels remain usable; provide retry and reference ID where available.

## 9. Responsive behavior

Desktop uses the full grid with KPI row and two-column panels. Tablet reduces to two columns. Mobile becomes a single column with alerts and key KPIs first. Do not compress financial tables to unreadable widths; use a focused detail view or intentional horizontal scroll. POS remains a separate optimized workspace.

## 10. Sample data policy

Prototype values must be labelled “Illustrative data / نمونه نمایشی”. Production accounts never show fabricated sales data. New restaurants see setup guidance.

## 11. Acceptance criteria

- [ ] Every KPI has a signed-off definition and authoritative source.
- [ ] Tenant, branch and permission scope is enforced server-side.
- [ ] Sales, payments, recognized revenue, gross profit and net profit are distinct.
- [ ] Every metric has a meaningful drill-down preserving filters.
- [ ] Date/time semantics and timezone are documented.
- [ ] Empty, stale, offline, partial, loading and error states are designed.
- [ ] No fabricated figures appear in production.
- [ ] RTL/LTR, mixed-script values, keyboard and screen-reader behavior are tested.
- [ ] Dashboard values reconcile against source records in automated tests.

## 12. Dependencies and blockers

The dashboard depends on reliable contracts for tenant/branch-scoped orders, payment capture/refund/settlement, posted ledger and receivables/payables, shift cash movements, inventory movements, recipe costing, currency semantics, audit logs and sync state. The backend must be audited before any KPI is connected to production data. A screen mockup is not proof of data correctness.
