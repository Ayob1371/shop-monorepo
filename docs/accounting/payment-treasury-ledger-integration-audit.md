# Payment, treasury, and accounting integration audit

Status: design audit only. No automatic journal posting is enabled by this document.

## Verified schema and service behavior

- `JournalVoucher` already has nullable `sourceType`, `sourceId`, `sourceEventId`, and `idempotencyKey` fields.
- The database schema declares `@@unique([shopId, idempotencyKey])`, so a non-null voucher idempotency key is tenant-scoped and database-enforced.
- `FinancialAccount.chartOfAccountId` is optional. When supplied, `FinancialAccountsService.create` requires it to reference an active, postable ASSET account belonging to the same shop.
- `TreasuryMovement` has its own tenant-scoped unique idempotency key and records source references, currency, amount, and amount unit.
- `PaymentsService.captureManual` creates/validates the treasury RECEIVE movement using `payment-capture:<paymentId>`.
- `PaymentsService.completeRefund` creates/validates the treasury PAY movement using `refund-completion:<refundId>`.
- `FinanceService.createVoucher` currently creates manual DRAFT vouchers. Its input does not yet expose the voucher source/idempotency fields, and it does not implement source-event replay semantics.
- `FinanceService.postVoucher` is a separate operation. It validates denomination, balance, and an open fiscal period before changing a voucher to POSTED.

## Important accounting boundary

A captured payment is a settlement of an amount due; it is not automatically new sales revenue. If an order's sale has already been journalized, capturing its payment should normally debit the mapped cash/bank/gateway asset account and credit accounts receivable/customer balance. Crediting revenue again would double-count sales.

Likewise, a refund's treasury outflow is not by itself a complete accounting treatment. The accounting entry depends on whether the original sale and tax were posted, whether the refund is a return/discount, and whether inventory is actually restored. Do not infer those facts from a payment status alone.

## Required account mapping before automation

Each shop needs explicit, validated mappings, at minimum:

- Cash financial account -> linked cash ledger account.
- POS/bank account -> linked bank ledger account.
- Gateway clearing account -> linked clearing ledger account.
- Accounts receivable / customer balances.
- Sales revenue by applicable sales category.
- Sales returns / discounts.
- Tax payable by tax treatment.
- Inventory and cost of goods sold, once recipe/stock costing events are reliable.
- Payment processing fees and settlement differences.

A missing or cross-shop mapping must block posting. Do not silently fall back to a generic revenue or suspense account.

## Proposed source-event contract

Use stable, tenant-scoped source identities. Candidate event keys:

- Sale recognition: `order-sale:<orderId>:<saleVersion>`
- Payment capture settlement: `payment-capture:<paymentId>`
- Refund settlement: `refund-completion:<refundId>`
- Gateway settlement: `settlement-post:<settlementId>`

The voucher should retain `sourceType`, `sourceId`, `sourceEventId`, and `idempotencyKey`. A replay must return the already-created voucher only after verifying that its source identity and expected payload match; a reused key with different content must fail as an idempotency conflict. The unique database constraint is the final concurrency guard, not a substitute for payload verification.

## Safe implementation order

1. Add explicit per-shop account-mapping settings and validation; require linked ledger accounts to be active, postable, and owned by the same shop.
2. Extend voucher creation with a source-event contract and deterministic payload fingerprint. Verify existing vouchers on retry and reject mismatches.
3. Add a dedicated posting coordinator that writes the source voucher and its entries in a transaction, and posts only when mappings and fiscal period are valid.
4. Integrate sale recognition with the order lifecycle first. Decide precisely when an order becomes an accounting sale, including cancellation, discount, tax, and stock-cost behavior.
5. Integrate payment capture as settlement against the already-recognized receivable, not as a second revenue event.
6. Integrate refund accounting only after the original sale's journal and refund allocation are both verified.
7. Integrate gateway settlement, fees, and reconciliation separately.
8. Add retry, duplicate-event, concurrent-event, cross-shop isolation, closed-period, missing-mapping, and reversal tests before enabling any automatic posting.

## Current limitations

- The current service input does not populate the existing voucher source fields.
- There is no verified per-shop mapping for revenue, tax, receivables, returns, fees, or inventory cost in the inspected models.
- Treasury movement integrity and journal voucher integrity are separate today; no atomic bridge between them has been implemented.
- The accounting settings service changes the default display unit only. It explicitly does not rewrite existing invoice, payment, inventory, or ledger amounts.

Until these gaps are addressed, keep automatic journal generation disabled. Existing payment and treasury workflows should continue to enforce their current validation and idempotency rules independently.
