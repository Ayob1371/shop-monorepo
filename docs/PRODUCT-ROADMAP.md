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
