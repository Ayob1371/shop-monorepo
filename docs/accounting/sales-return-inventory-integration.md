# Sales return inventory integration

## Current boundary

The sales-return workflow records the physical receipt and one explicit disposition
per returned order line. It deliberately does not change ingredient stock yet.

This is not merely a missing stock update. The current data model does not provide
a reliable historical mapping from a sold order line to the ingredients consumed:

- `OrderItem` stores `productId`, quantity and monetary snapshots.
- `ORDER_FINALIZED` version 2 stores the same product identity and quantity, but
  no menu-item, product-variant, recipe version, or ingredient-consumption snapshot.
- `Recipe` is keyed by `menuItemId`; recipe ingredients can optionally refer to
  a `ProductVariant`.
- The inventory deduction path accepts a `menuItemId`, but the order-line
  snapshot does not persist that identifier.
- Recipes and product configuration are mutable. Looking up the current recipe
  when a historical return arrives could restock ingredients that were not
  consumed by the original sale.

Consequently, do not infer restock quantities from the current recipe, product
name, refund amount, or returned menu quantity alone.

## Required prerequisite

Introduce an immutable inventory-consumption snapshot at the time the original
order is finalized (or when its stock deduction is committed). The snapshot must
identify:

- source order and order-line IDs;
- recipe/menu-item and recipe version IDs;
- each ingredient ID, quantity consumed, and base unit;
- the warehouse and stock movement IDs that actually fulfilled the sale;
- the amount of each ingredient attributable to each sold unit, with deterministic
  decimal precision and unit-conversion evidence.

The snapshot must be tenant-scoped and committed atomically with the stock movement
or through an idempotent outbox workflow. A failed or partial stock deduction must
not create a snapshot that claims full consumption.

## Return restock policy

When a returned line is physically received:

1. Validate that the return is approved and its quantity is within the remaining
   sold quantity (already enforced by the return-request reservation workflow).
2. Load the immutable original consumption snapshot, not the current recipe.
3. Calculate the maximum recoverable ingredient quantity from the returned sale
   quantity, applying a documented recovery factor per ingredient where needed.
4. Require a receiving warehouse and a staff inspection result.
5. Only `RESTOCK` quantities may increase usable stock. `DAMAGED`, `DISPOSAL`,
   and `NO_STOCK` must be tracked separately and must never increase usable stock.
6. Write stock changes and uniquely keyed stock movement records in one database
   transaction. Replays must return the original result without applying quantity
   twice.
7. Do not create a customer refund, revenue reversal, tax credit, or accounting
   voucher as a side effect of physical receipt.

## Next implementation sequence

- Add immutable recipe/ingredient consumption evidence to finalized sale lines.
- Make the stock deduction operation produce that evidence atomically and
  idempotently.
- Add a return-to-consumption allocation that prevents cumulative returned
  ingredient quantities from exceeding the original consumed quantities.
- Add a warehouse receipt transaction with a unique idempotency key and movement
  audit.
- Add integration tests for concurrent receipt, replay, partial returns, damaged
  goods, cross-shop isolation, and stock rollback.

Until these prerequisites exist, physical receipt remains an audited operational
event only. This fail-closed boundary is intentional.

## Repository implementation findings (2026-12-17)

The current code confirms additional prerequisites before this integration can be
implemented safely:

- `OrderService.finalizeOrder` validates sale-line monetary snapshots, changes the
  order status to `COMPLETED`, and writes `ORDER_FINALIZED` version 2 in one
  repository transaction. Its current implementation does not invoke
  `StockDeductionService.executeDeduction` and does not persist inventory evidence.
- `StockDeductionService.executeDeduction` loads the mutable recipe by
  `menuItemId`, multiplies recipe quantities by order quantity, decrements stock,
  and writes one `StockMovementLog` per ingredient. It receives a generic
  `referenceId`, not a durable order-line identity or recipe revision.
- The deduction service does not itself open a transaction. Its caller must prove
  that the supplied transaction client encloses every stock decrement and movement
  insert; otherwise a later ingredient failure could leave a partial deduction.
- `StockMovementLog` currently has no dedicated idempotency key or unique constraint
  for an order-line/ingredient consumption. Repeating a deduction can therefore
  risk duplicate consumption unless the caller provides stronger protection.
- `Recipe` has no revision/version field. Recipe updates replace ingredient rows,
  so a historical recipe cannot currently be reconstructed from the live recipe
  tables alone.
- Recipe quantities and stock quantities are Decimal values, but the current
  deduction path uses JavaScript `parseFloat` and multiplication without an
  explicit base-unit conversion or precision policy. The new evidence path must
  avoid introducing additional floating-point ambiguity.

### Safe implementation boundary

Do not wire deduction directly into `finalizeOrder` until the application flow
establishes which order states trigger stock commitment, how the cashier's selected
menu item/variant maps to each persisted order line, and how failed deductions
change order state. The existing `OrderStatus` includes `DEDUCTED` and
`DEDUCTION_FAILED`, but the inspected finalization method transitions directly to
`COMPLETED`; this state-machine mismatch must be resolved as part of the stock
commit design, not bypassed by a second independent write.

The first implementation slice should therefore be a backward-compatible,
immutable recipe revision and line-to-menu mapping design, followed by a single
transactional deduction command with a unique idempotency identity. Only after
that command emits verifiable movement IDs should the return workflow consume its
snapshot. Existing orders without this evidence remain ineligible for automatic
ingredient restock and require an explicit manual inventory process.
