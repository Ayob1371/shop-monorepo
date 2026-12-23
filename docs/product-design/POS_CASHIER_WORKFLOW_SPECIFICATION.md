# Cashier / POS — Workflow and Screen Specification

**Status:** Proposed UX and operational specification; not implemented.  
**Branch:** `chore/ecc-adoption-blueprint`  
**Depends on:** Product strategy, design system foundation, Release 1 scope, backend payment and tenant remediation.

## 1. Product objective

The POS must let a trained cashier complete the common sale quickly and safely while preserving a traceable order, payment and shift record. Speed must never be achieved by hiding price changes, ambiguous payment states or irreversible financial effects.

The POS is a dedicated workspace, not a smaller copy of the administration dashboard.

## 2. Workspace layout

### Persistent header
- Business and active branch.
- Register/device identity.
- Active cashier and shift state.
- Connection/synchronization state.
- Current local business date/time.
- Help and lock/switch-user action.

### Main workspace
- Category navigation and searchable product catalog.
- Product tiles with readable name, price and availability.
- Cart/order panel with quantity, modifiers, notes and line totals.
- Order mode: dine-in, takeaway, delivery or enabled channel.
- Primary action: proceed to payment.
- Secondary actions: save draft/hold, clear cart with confirmation, retrieve open order.

### Interaction rules
- Preserve the cart when navigating categories or searching.
- Show unavailable/out-of-stock items without allowing accidental sale unless an authorized override exists.
- Keyboard and touch operation are both first-class.
- Never hide the total, selected order mode or active table/customer context.
- Prevent accidental double-submit while a request is pending.

## 3. Core sale journey

1. Cashier opens or resumes an authorized shift.
2. Selects service mode and required context (table, takeaway or delivery details).
3. Adds products and modifiers.
4. Reviews quantities, notes, discounts and total.
5. Applies an authorized discount if permitted.
6. Selects payment method(s).
7. Confirms payment and waits for authoritative result.
8. Receives a receipt or a clear pending/failure state.
9. Order appears in order history and, where enabled, kitchen queue.
10. Inventory/recipe effects are posted according to the approved order lifecycle policy.

Each transition must be recoverable. A timeout after payment submission must not cause the cashier to submit a second charge blindly.

## 4. Cart and price behavior

Each line displays:
- Product name and selected modifiers.
- Quantity and unit.
- Unit price.
- Discount, if any, with reason/authorization where required.
- Tax treatment if applicable.
- Line total.

Cart summary separates subtotal, discounts, tax, fees/delivery charges and payable total. The exact calculation order must come from the approved pricing/tax policy.

Price changes after adding an item must be explicit. Define whether the order snapshots the price at add-to-cart time or confirmation time; do not silently rewrite an already confirmed order.

## 5. Payment screen

Payment screen must show:
- Amount due and currency/unit.
- Payment methods enabled for this register.
- Split-payment allocation and remaining balance.
- Provider/terminal status for integrated methods.
- Confirmation state and transaction reference.

Payment lifecycle states must remain distinct:
- Not started.
- Initiated.
- Awaiting customer/provider.
- Authorized (if supported).
- Captured/paid.
- Settled.
- Failed.
- Cancelled.
- Refund pending / partially refunded / refunded.

Do not mark an order paid based only on a client-side button press or a terminal timeout. A provider callback and reconciliation path must be idempotent.

### Split payment
- Sum of successful allocations cannot exceed the payable amount unless an explicit overpayment policy exists.
- The remaining balance is visible after each successful allocation.
- Failed attempts do not reduce the balance.
- Refunds link to the original payment allocation.
- The cashier can resume an interrupted flow without creating duplicate attempts.

## 6. Rial/toman and terminal integration

- The POS display follows the configured business display unit.
- Every amount passed to a terminal adapter includes an explicit currency and unit.
- For the required Iranian terminal behavior, the adapter sends the exact rial amount even if the POS displays toman.
- Conversion occurs once in a centralized tested adapter boundary.
- The cashier sees the amount sent to the terminal in a clear confirmation state.
- Store both the display amount/unit and provider-request amount/unit for audit, without changing the economic value.
- Reject ambiguous or unsupported terminal amounts; do not guess the unit.

## 7. Order modes and kitchen handoff

### Dine-in
Require a table/service-area context where table management is enabled. Show open orders by table and prevent accidental duplicate open tabs according to policy.

### Takeaway
Capture a customer name or pickup reference only if required. Show pickup status and promised time only when supported.

### Delivery
Capture only required delivery details, fees and channel information. Protect customer data and restrict visibility by role.

### Kitchen handoff
Only confirmed orders or explicitly configured preparation states should enter the kitchen queue. Changes after handoff must create a visible update/cancellation event rather than silently replacing the kitchen ticket.

## 8. Shift and cash drawer controls

- Block cash sale actions when no authorized shift is active, unless a documented manager override exists.
- Opening float is recorded with actor and timestamp.
- Cash payments, cash refunds, paid-in and paid-out movements are separate ledger events.
- Card/online transactions never change expected physical drawer cash.
- Shift close shows expected cash, counted cash, variance and unresolved transactions.
- A cashier cannot silently alter a posted cash movement.
- Reopening/adjusting a closed shift requires permission, reason and audit record.

## 9. Offline and interruption behavior

Offline behavior must be explicitly configured and limited to operations proven safe.

For any offline-enabled order:
- Generate a stable globally unique transaction ID before local persistence.
- Persist the complete order snapshot and actor/device/shift context securely.
- Show a persistent pending-sync state.
- Prevent duplicate replay with server-enforced idempotency.
- Define conflict behavior for price/catalog changes, stock availability and duplicate order numbers.
- Clearly indicate that external payment terminal operations may remain unavailable offline.
- Do not claim a payment succeeded unless its authoritative provider state is known.
- Provide a recovery queue for failed sync and a manager review path for conflicts.

If secure local persistence, encryption, idempotent replay and recovery have not passed tests, disable offline sale creation and display an honest unavailable state.

## 10. Error and recovery states

| Scenario | Cashier experience | Required system behavior |
|---|---|---|
| Product unavailable | Clear unavailable message; preserve cart | Revalidate stock/availability at confirmation |
| Price changed | Show old/new price and require review | Preserve audit and approved price policy |
| Payment timeout | Show unknown/pending, not failed or paid by assumption | Query provider/reference before retry |
| Duplicate tap | Disable or safely deduplicate submission | Idempotency key and unique constraint |
| Printer unavailable | Offer retry or approved alternate receipt method | Sale remains recorded; print retry does not duplicate sale |
| Network lost | Show online/offline state and allowed actions | No silent loss; persist only if offline mode is proven |
| Shift closed elsewhere | Block new cash action and explain next step | Recheck shift state server-side |
| Permission denied | Explain action unavailable | Server enforces permission |

## 11. Receipt requirements

Receipt includes business identity, branch, document/order number, date/time and timezone policy, line items, quantities, modifiers, discounts, tax/fees, total, payment method/status and any required legal fields validated for the launch jurisdiction.

Receipt reprint is a reprint of the same transaction, not a new sale. Refund receipts link to the original receipt/order and refund record.

## 12. Role and permission matrix (initial proposal)

| Action | Cashier | Shift manager | Owner/accountant |
|---|---:|---:|---:|
| Create order | Yes | Yes | If authorized |
| Apply standard configured discount | Policy-limited | Yes | Yes |
| Override price | No by default | Permission-gated | Permission-gated |
| Void unpaid order | Policy-limited | Yes | Yes |
| Refund captured payment | No by default | Permission-gated | Permission-gated |
| Open/close own shift | Yes | Yes | If authorized |
| Reopen closed shift | No | Permission-gated | Permission-gated |
| View all branches | No | Assigned scope | Permission-gated |
| Export financial data | No by default | Limited | Permission-gated |

This matrix is a starting point. The final model must be enforced server-side and must support least privilege.

## 13. Acceptance criteria

- [ ] A cashier can complete the agreed common sale journey without using administration pages.
- [ ] Product, modifier, quantity, discount and total calculations reconcile.
- [ ] Payment attempts and outcomes are distinct and idempotent.
- [ ] Split payment and partial refund cases are covered.
- [ ] Terminal receives the correct explicit rial amount under toman display settings.
- [ ] Kitchen handoff follows the configured order lifecycle.
- [ ] Shift cash calculations exclude card/online funds.
- [ ] Receipt reprint does not create another sale.
- [ ] Timeout, duplicate tap, printer failure and network interruption have tested recovery.
- [ ] Permissions are checked server-side for every sensitive action.
- [ ] RTL/LTR, keyboard, touch and accessibility are tested.
- [ ] Offline behavior is either proven end-to-end or clearly disabled.
