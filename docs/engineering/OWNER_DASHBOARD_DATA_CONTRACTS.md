# Owner Dashboard — Data and API Contract Proposal

**Status:** Proposed contract; not implemented and not evidence of existing API capability.  
**Branch:** `chore/ecc-adoption-blueprint`  
**Related:** `OWNER_DASHBOARD_SPECIFICATION.md`, `OWNER_DASHBOARD_DRILLDOWN_SPECIFICATION.md`, `BACKEND_COMPLETION_AUDIT.md`

## 1. Contract principles

1. The server is the authority for financial calculations, tenant scope and permissions.
2. Dashboard aggregates and drill-down records must use the same definitions and filter semantics.
3. A response must disclose its time basis, timezone, currency, freshness and completeness.
4. Unknown, unavailable, stale and zero are different states.
5. All monetary values use an exact representation. JSON examples below use decimal strings; do not transport money as an imprecise binary floating-point value.
6. The contract is a target design. Existing routers, database models and generated types must be inspected before implementation; do not assume these endpoints already exist.

## 2. Request context

Every dashboard query should accept a common filter object equivalent to:

```ts
type DashboardScope = {
  branchIds?: string[];       // server intersects with authorized branches
  from: string;               // ISO-8601 instant, inclusive
  to: string;                 // ISO-8601 instant, exclusive
  timeZone: string;           // IANA timezone, e.g. Asia/Tehran
  dateBasis: "business_time" | "payment_time" | "posting_time";
  channels?: string[];
  comparison?: "previous_equivalent" | "same_period_last_year" | "none";
};
```

Validation:
- Require `from < to`; reject invalid or excessively large ranges.
- Treat `to` as exclusive to avoid adjacent-period overlap.
- Validate the timezone against supported IANA identifiers.
- The authenticated principal determines tenant scope. Never trust a client-supplied tenant ID.
- Requested branch IDs are intersected with authorized branch IDs; unauthorized IDs must not leak whether they exist.
- Define whether channel filters apply to all metrics. If a metric cannot honor a filter, return that fact explicitly rather than silently ignoring it.
- Pagination uses a stable cursor or deterministic offset plus unique tie-breaker; prefer cursor pagination for high-volume ledgers.

## 3. Response envelope

All dashboard endpoints should share metadata similar to:

```ts
type DataQuality = {
  status: "complete" | "partial" | "stale" | "unavailable";
  asOf: string;
  sourceUpdatedAt?: string;
  missingSources?: string[];
  warnings?: Array<{ code: string; message: string }>;
};

type Money = {
  amount: string;       // exact decimal string
  currency: string;     // ISO code or explicitly configured local currency code
  displayUnit: "rial" | "toman" | "other";
};

type DashboardResponse<T> = {
  scope: {
    from: string;
    to: string;
    timeZone: string;
    dateBasis: string;
    branchIds: string[];
  };
  generatedAt: string;
  dataQuality: DataQuality;
  data: T;
};
```

Do not use a nullable amount alone to represent every missing-data case. Return a typed unavailable reason or omit a metric with an explicit quality warning.

## 4. Proposed endpoint families

Names are illustrative; map them to the project's actual RPC/router conventions only after the endpoint inventory.

| Contract | Purpose | Required authorization |
|---|---|---|
| overview.summary | KPI row and global quality | dashboard:read |
| overview.alerts | Actionable exception queue | alerts:read |
| sales.trend | Time buckets and sales/payment series | sales:read |
| sales.orders.list/detail | Order drill-down | orders:read |
| payments.summary/list/detail | Payment lifecycle and mix | payments:read |
| cash.shifts.list/detail | Drawer and shift reconciliation | shifts:read, cash:read |
| inventory.attention/items/movements | Stock and waste details | inventory:read |
| costing.margin-watch | Recipe coverage and cost estimate | costing:read |
| finance.receivables/payables | Posted subledger balances | finance:read |
| activity.recent | Permission-aware audit/activity feed | activity:read |

Every list, aggregate, export and detail operation requires the same tenant/branch authorization policy. Hiding a page or button is not authorization.

## 5. KPI contracts

### Net sales
- Inputs: eligible completed/posted sales, authorized discounts, completed returns/refunds and approved tax treatment.
- Exclusions: cancelled/voided orders and drafts.
- Attribution: explicitly approved business timestamp or accounting posting date.
- Response: amount, currency, definition version, included record count and quality.
- Blocker: accounting/product owner must approve tax and return attribution rules.

### Payments collected
- Inputs: successful captured/settled payment ledger events according to a documented policy.
- Must distinguish captured from settled and available funds.
- Excludes failed, cancelled and pending attempts.
- Response should include method breakdown and event-state totals.
- Blocker: payment lifecycle and source-of-truth records must be implemented and reconciled.

### Completed orders and average order value
- Use a single eligibility policy and identical scope for numerator and denominator.
- A zero eligible-order denominator returns unavailable/not-applicable, not a fabricated zero average.
- Disclose whether the count includes fully refunded orders.

### Gross profit estimate
- Net sales minus cost of goods sold for items with valid recipe/cost coverage.
- Return coverage ratio, uncosted sales share, recipe version policy and costing method.
- If coverage is below an approved threshold, return unavailable with a setup/remediation reason.
- Never label this as net profit.

### Cash position
- Physical cash: posted drawer movements and completed shift counts under a defined reconciliation policy.
- Bank cash: reconciled bank/settlement records, not pending settlement.
- Return separate balances by location/type and as-of time.
- Do not add card/online payments to drawer cash.

### Receivables/payables
- Posted subledger documents less posted allocations/credits as of the selected date.
- Draft/unapproved documents excluded.
- Return ageing policy and due-date basis.

## 6. Example response (illustrative only)

```json
{
  "scope": {
    "from": "2026-12-01T00:00:00+03:30",
    "to": "2027-01-01T00:00:00+03:30",
    "timeZone": "Asia/Tehran",
    "dateBasis": "business_time",
    "branchIds": ["authorized-branch-id"]
  },
  "generatedAt": "2026-12-23T12:00:00Z",
  "dataQuality": {
    "status": "partial",
    "asOf": "2026-12-23T11:58:00Z",
    "missingSources": ["payment_settlement"],
    "warnings": [
      { "code": "SETTLEMENT_INCOMPLETE", "message": "Some settlement data is not available." }
    ]
  },
  "data": {
    "netSales": {
      "amount": "125000000.00",
      "currency": "IRR",
      "displayUnit": "toman"
    },
    "paymentsCollected": {
      "status": "unavailable",
      "reason": "SETTLEMENT_SOURCE_INCOMPLETE"
    }
  }
}
```

All identifiers and values above are illustrative. This is not a real API response or a suggested production fixture.

## 7. Currency and rial/toman rules

- Persist a canonical currency and exact amount; display-unit preferences must not mutate historical economic values.
- Define whether the canonical stored unit is rial or another currency minor/base unit before implementing any conversion.
- Convert to toman only at the presentation boundary using one centralized, tested conversion function.
- Payment terminal adapters must receive the exact unit required by that provider/device contract (the product requirement currently says rial), independently of the user's display preference.
- Record terminal request amount, currency/unit, conversion policy version and provider response reference for audit.
- Reject ambiguous values where a caller supplies an amount without an explicit unit/currency.
- Test rounding, overflow, negative values, partial refunds and large amounts.
- Changing a display preference must not rewrite posted vouchers, invoices or historical transaction values.

## 8. Error and quality semantics

Use stable machine-readable error codes, with safe human-readable messages:
- `UNAUTHORIZED_SCOPE`
- `INVALID_DATE_RANGE`
- `UNSUPPORTED_TIME_ZONE`
- `SOURCE_DATA_INCOMPLETE`
- `STALE_SOURCE`
- `OFFLINE_SNAPSHOT_ONLY`
- `RECONCILIATION_REQUIRED`
- `METRIC_NOT_CONFIGURED`

A partial source failure must not make all other panels appear successful. Each panel should be independently renderable with its own quality state.

## 9. Caching, freshness and consistency

- Cache keys include authenticated tenant, authorized branch scope, date range, timezone, date basis and all relevant filters.
- Never share tenant-scoped cached results across tenants.
- Financial detail and dashboard aggregate must agree under the same as-of and posting policy.
- Expose cache/source freshness. Invalidate or version caches after posting, reversal, refund, stock movement and shift close.
- Offline snapshots must include their capture timestamp and cannot masquerade as live values.
- Exports must record scope, generation time, timezone and requesting actor.

## 10. Contract test matrix

- [ ] Two-tenant isolation for every aggregate, list, detail and export.
- [ ] Branch authorization and branch-switching behavior.
- [ ] Inclusive-from/exclusive-to boundary tests, DST and timezone tests.
- [ ] Cancelled/voided orders excluded according to policy.
- [ ] Captured, settled, pending, failed and refunded payments remain distinct.
- [ ] Refund and partial-refund attribution reconciles.
- [ ] Decimal precision, rounding and overflow tests.
- [ ] Rial/toman conversion and terminal adapter contract tests.
- [ ] Missing recipe cost never becomes zero cost.
- [ ] Posted receivable/payable allocations reconcile.
- [ ] Stale, partial, offline and unavailable states render correctly.
- [ ] Dashboard aggregates reconcile to the corresponding detail record set.
- [ ] Cache isolation and invalidation after financial/stock events.
- [ ] Export permission, audit and filter preservation.

## 11. Implementation gate

Do not wire the dashboard to production data until:
1. The actual endpoint inventory is complete.
2. Authoritative source records and business policies are signed off.
3. Tenant and branch authorization tests pass.
4. Financial precision and currency invariants pass.
5. Each metric reconciles to drill-down records.
6. Data-quality and stale/offline states are implemented.
