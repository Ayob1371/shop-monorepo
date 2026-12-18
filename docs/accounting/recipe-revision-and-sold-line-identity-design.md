# Recipe revision and sold-line identity design

## Purpose

Define the smallest backward-compatible data-model slice needed before automatic
ingredient deduction can be connected to order finalization. This document is a
design boundary, not a claim that the schema or runtime behavior has already
changed.

## Verified current model

- `OrderItem` now has nullable `menuItemId` and `productVariantId` columns,
  relations, and indexes. The restaurant POS and public QR order writers persist
  the trusted `MenuItem.id` into `menuItemId`; legacy/non-menu order writers
  remain compatible with NULL.
- The POS create input selects `menuItemId` only. It does not expose a variant
  selector, so current restaurant sales correctly leave `productVariantId`
  NULL rather than inventing a selection.
- `MenuItem` owns one mutable `Recipe` through the unique `menuItemId`
  relation.
- `RecipeIngredient` rows are replaced during recipe updates. Each row stores
  ingredient, Decimal quantity, optional free-text unit, and optional variant.
- `ProductVariant` belongs to `Product` and has an optional one-to-one
  relation to `RecipeIngredient`. It is not linked to `MenuItem` and is not
  currently an immutable recipe revision. This relation currently describes a
  variant associated with a recipe ingredient; it does not prove that a
  customer selected that variant on a sold menu item.
- `Product` and `MenuItem` are separate catalog models with no direct
  relation in the current Prisma schema. POS uses the menu-item ID as the
  legacy `productId` value when building sale snapshots; that compatibility
  convention must not be mistaken for a validated Product-to-MenuItem mapping.
- `OrderService.finalizeOrder` emits `ORDER_FINALIZED` version 3 including
  nullable menu/variant identity, but does not itself commit stock deduction
  or a recipe/ingredient snapshot.

## Design decisions

### 1. Preserve sold identity on each order line

Add nullable, backward-compatible identity fields to `OrderItem`:

- `menuItemId`: the exact menu item sold, when the line originated from the
  restaurant menu.
- `productVariantId`: the exact selected variant, when applicable.
- Keep `productId` unchanged for existing commerce behavior.

The fields are nullable because non-restaurant products and historical orders
may not have a safe menu mapping. Restaurant POS and QR creation now write the
menu identity from the trusted server-side catalog selection, not from a
client-supplied display name. The current schema does not establish a
ProductVariant-to-MenuItem association, and the POS does not collect a selected
variant. Therefore variant identity must remain NULL until a deliberate
catalog-domain design introduces and validates that association end-to-end.
Do not infer it from Product.shopId, ProductVariant.shopId, a recipe ingredient,
SKU, or matching names.

Do not backfill old rows by matching names, SKU text, or current catalog
relationships. An unmapped historical line remains explicitly unmapped and
cannot trigger automatic ingredient deduction or return restock.

### 2. Make recipe revisions append-only

Retain the existing `Recipe` as the stable menu-item recipe identity for
compatibility. Introduce immutable revision records:

- `RecipeRevision`: stable recipe ID, monotonically increasing revision number,
  preparation-time snapshot, creation timestamp, actor, and an optional change
  reason.
- `RecipeRevisionIngredient`: revision ID, ingredient ID, exact Decimal
  quantity, source unit, normalized base-unit quantity, and the conversion
  evidence used to calculate it.

Enforce uniqueness on `(recipeId, revisionNumber)`. Revision rows and their
ingredient rows are append-only after creation; editing a recipe creates a new
revision rather than mutating an existing one. The stable `Recipe` should point
to its current revision, updated atomically with revision creation.

A revision must be complete and validated before it becomes current. Ingredient
ownership must be checked against the same shop. A missing or ambiguous unit
conversion blocks activation of a revision intended for automatic deduction.

### 3. Capture the selected revision with the sale

At the stock-commit boundary, persist a per-order-line consumption snapshot that
references:

- shop, order, and order-line IDs;
- sold menu item and optional variant IDs;
- exact recipe revision ID;
- sold quantity;
- each ingredient ID and normalized base-unit quantity consumed;
- warehouse ID and resulting stock-movement IDs;
- deterministic decimal scale/rounding policy and unit-conversion evidence.

The snapshot is evidence of an actual committed deduction, not merely a copy of
the recipe. It must not be written as successful consumption if deduction failed
or only partially completed.

### 4. Idempotency and transaction boundary

Use a stable operation identity derived from the order line and deduction
operation, protected by a database unique constraint. A retry with the same
identity and same request must return the original committed result; reuse with
different input must fail as a conflict.

The stock decrement, movement rows, consumption snapshot, and deduction result
must commit in one transaction. If the existing order workflow cannot include
these writes in its transaction, use a durable outbox/state machine with explicit
pending, succeeded, and failed states; do not make a best-effort sequence of
independent writes.

Do not select `COMPLETED`, `DEDUCTED`, or `DEDUCTION_FAILED` semantics by
guesswork. First define the exact state transition and retry behavior for orders
that do not require stock, have insufficient stock, or encounter a transient
database failure.

### 5. Decimal and unit policy

Do not use JavaScript `parseFloat` for ingredient quantity calculations. Keep
quantities in Prisma Decimal (or an explicitly selected decimal arithmetic
library) from recipe read through stock update. Define:

- canonical base unit per ingredient;
- permitted source units and conversion factors;
- quantity precision and rounding mode;
- whether fractional consumption is permitted;
- behavior for missing, incompatible, or changed conversion definitions.

The normalized quantity and conversion evidence used by a sale must be retained
so later recipe or unit configuration changes cannot rewrite historical
consumption.

## Migration and rollout order

### Implemented schema foundation (2026-12-17)

- [x] Add nullable `Recipe.currentRevisionId` pointer and the additive
  `RecipeRevision` / `RecipeRevisionIngredient` tables.
- [x] Enforce unique revision numbers per recipe and unique ingredient rows
  within each revision.
- [x] Preserve source quantity/unit and ingredient-name snapshots. Fields for
  normalized base quantity and conversion evidence remain nullable until a
  validated unit-conversion policy exists.
- [ ] Runtime writes still use legacy mutable `RecipeIngredient` rows.
  No revision backfill or current-revision activation has been performed yet.
  The new schema alone does not make stock deduction revision-aware.

1. [x] Add nullable sold-line menu/variant identity fields and indexes/relations.
2. [x] Update restaurant POS and public QR order creation to persist trusted
   `menuItemId`; `productVariantId` remains NULL until selection and catalog
   association are real.
3. Design an explicit, tenant-safe association for sellable menu options and
   product variants only if the product requirements need variants on the menu.
4. Add recipe revision tables and a current-revision pointer without deleting or
   rewriting existing `Recipe` / `RecipeIngredient` data.
5. On recipe save, create and validate a new immutable revision in the same
   transaction; only then move the current pointer.
6. Add a controlled backfill that creates an initial revision from the current
   recipe only for recipes that pass unit and tenant validation. Record it as a
   migration-time snapshot, not historical proof for past sales.
7. Add the consumption operation and its idempotency constraints, with tests
   proving rollback and replay behavior.
8. Only then integrate the order state machine and expose consumption evidence
   to the sales-return workflow.

## Compatibility and safety rules

- Existing orders with null menu/variant identity remain valid but are not
  eligible for automatic deduction or ingredient restock.
- Existing recipes remain readable during rollout; no destructive migration.
- A newly created recipe revision does not change the meaning of any prior sale.
- A sale is not considered stock-deducted until all stock and evidence writes
  commit successfully.
- Returns may restore only quantities supported by the original committed
  consumption snapshot and the explicit inspection disposition.
- Financial refunds, revenue reversals, tax adjustments, and credit notes remain
  separate workflows.

## Required tests before runtime integration

- New restaurant order line stores the correct menu item and selected variant.
- Cross-shop menu/variant references are rejected.
- Recipe update creates a new revision and leaves old revision rows unchanged.
- Concurrent recipe updates cannot publish the same revision number.
- Missing/incompatible unit conversion prevents revision activation.
- Deduction replay does not decrement stock twice.
- A failure on any ingredient rolls back every stock and evidence write.
- Concurrent deductions for the same order line have one committed outcome.
- Legacy unmapped orders remain ineligible for automatic deduction.
- Partial returns cannot cumulatively restore more than the original committed
  ingredient consumption.
