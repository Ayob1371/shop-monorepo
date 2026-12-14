# Restaurant UI audit and workspace foundation

## Audit scope

Reviewed the current App Router pages and the staff-facing modules on the development branch.

Existing staff routes include:
- `/admin`: operational admin page, settings, order controls and site content management.
- `/pos`: cashier/POS view.
- `/kitchen`: kitchen ticket board.
- `/inventory`: ingredient stock and stock movement view.
- `/shifts`: cash shift operations.
- `/staff`: staff management.
- `/support`: support tools.

The repository already has shared UI primitives, Persian-first language handling (fa/RTL and en/LTR), a Vazirmatn font setup, and shared theme tokens. These should be reused rather than replaced with a second design system.

## Important implementation caveats

The existing UI is not yet a complete production restaurant ERP:
- The admin analytics module seeds demo sessions/holds and uses a hard-coded purchase sample. Its figures must not be presented as authoritative accounting reports.
- The kitchen ticket store seeds demo tickets in memory; its source comments explicitly identify it as a temporary demo data layer.
- The POS page includes a local demo/session flow alongside live tRPC order queries.
- The warehouse view calls backend tRPC procedures for stock overview, ingredients and movements, but this does not by itself prove offline operation.
- The current admin page is an operations/settings page, not a unified navigation workspace for the whole restaurant.

## Workspace foundation added

A staff-gated `/dashboard` route now provides a central entry point:
- Daily operations: POS, kitchen and orders.
- Business control: inventory, shifts, staff and store administration.
- Planned modules are visibly marked as in development: accounting/ledger, purchasing/suppliers and management reports.

The workspace uses existing shared language controls and authentication controls. It does not invent financial KPIs or pretend that unfinished modules are live.

## Design direction

Adopt a hybrid enterprise UI:
- Familiar accounting conventions for financial forms, vouchers, ledgers, tables and reports.
- Fast, touch-friendly operational flows for POS and kitchen.
- Consistent navigation, typography, spacing, statuses and table behavior across modules.
- Persian RTL as the initial locale and English LTR through the existing language primitive.
- Responsive layout for desktop, tablet and mobile.

## Next implementation sequence

1. Replace demo data in kitchen and admin analytics with real service-backed queries before using those screens for production decisions.
2. Build the accounting workspace around the existing accounting and payments APIs, without enabling incomplete posting/refund flows.
3. Complete purchasing and supplier workflows, including inventory linkage.
4. Add integration and end-to-end coverage for role access, real data, offline behavior and responsive layouts.
5. Keep the local-first architecture requirement explicit: UI availability does not imply offline persistence or sync correctness.


## Follow-up security and navigation review

A follow-up review found that the new `/dashboard` route initially relied on the client-side `StaffGate` only. Because the shared route guard and middleware matcher did not yet include `/dashboard`, the edge cookie gate was not applied there. This has now been corrected:
- `/dashboard` is registered in the shared staff route-role map.
- Middleware matcher now includes `/dashboard/:path*`.
- The workspace is available to recognized staff roles; narrower module routes retain their own role rules.

The workspace no longer links to `/orders` as an internal staff order-management screen. That route is currently a customer-facing order surface, not a staff order console.

## POS and kitchen readiness caveat

The current POS includes a dine-in/table-session workflow and demo in-memory session/hold seeds. It is not yet a generic restaurant POS with a complete menu cart, order-type selection, kitchen routing and durable offline transaction flow.

The kitchen board also seeds demo tickets in an in-memory store. Its current screen must not be treated as a production live kitchen display until the demo store is replaced by server-backed ticket queries and mutation handling.

These are functional gaps to address before positioning the existing screens as a complete restaurant product.


## POS backend tenant-safety hardening

The POS endpoints previously looked up orders by ID alone. The following changes now require the authenticated staff user's `shopId` and scope order reads/writes to that shop:
- Active POS order list
- Payment marking
- Manual discount
- Order finalization

Payment, discount and finalization now use conditional updates inside database transactions, with audit records written in the same transaction. This prevents a duplicate payment/status race from silently being treated as a second successful mutation. Cash-shift close now verifies that the shift belongs to the authenticated cashier.

Important: this is a backend isolation hardening step, not the new restaurant cart/order-entry flow. The public dine-in submit no longer assigns the legacy `aram-main` shop identifier: it derives the tenant from the submitted menu rows and rejects the order unless every item has an explicit, identical `shopId`. This is a fail-closed guard, not a substitute for a future public storefront/branch identifier; the public menu query still needs an explicit storefront boundary before multi-tenant rollout. The current UI still has demo in-memory seated-session data and is not yet a fully local-first offline POS.


## POS order-entry vertical slice

Added a staff-only, shop-scoped POS catalog query and order creation mutation, plus a cashier order-entry screen:
- Catalog items and prices are read only from the authenticated shop's `MenuItem` rows.
- Server validates every submitted menu item against that same shop and calculates prices/tax from database values; client totals are display-only.
- Supports dine-in (table required), pickup, and delivery (address required).
- Cart supports quantities and per-line notes; order creation and its audit record are committed in one database transaction.
- New orders are created as `PENDING` / `UNPAID`; the existing kitchen board can consume pending orders.
- After commit, recipe-based inventory deduction is enqueued best-effort when a kitchen warehouse exists.

Not yet included: standalone modifiers/add-ons and modifier pricing (schema/API contract not present), customer/phone capture, delivery fee, discounts at order creation, printer integration, terminal integration, durable transactional inventory outbox, and true offline/local persistence. The existing legacy table/session demo remains elsewhere on the POS page and has not been represented as production-ready.

## Kitchen inventory gate and order-level deduction

The live kitchen board now scopes its order query and mutations to the authenticated user's shop. Stock deduction is an explicit gate:
- Orders remain visibly pending while recipe-based stock deduction is queued; the kitchen cannot start preparation until the backend confirms deduction.
- Failed deductions are shown as inventory exceptions with the failure reason, and require manager review rather than silently bypassing stock control.
- Orders without a kitchen warehouse, or whose inventory job cannot be enqueued, are marked as deduction failures instead of remaining indefinitely pending.
- Cancellation is scoped to the same shop and uses a conditional status update. The inventory worker only processes orders still in PENDING, so a late job cannot deduct stock for an order already cancelled.
- All menu lines in one order are now sent in one queue job and deducted inside one database transaction. The order changes to DEDUCTED only after every recipe line succeeds; a failure rolls back all stock movements for that order.

This improves the POS-to-kitchen flow but does not yet provide a transactional database outbox: a process crash between committing the order and enqueueing the job remains a durability gap. A durable outbox and manager repair/retry workflow are still required before production rollout.

## POS payment safety and receipt accuracy

- Removed the simulated soft-POS success path from the cashier UI. No random RRN/PAN-like values are generated or used to mark an order paid.
- Manual card and online settlement remain disabled until a real provider/device adapter can return a verifiable result. The legacy POS payment endpoint now rejects non-cash methods and any supplied RRN.
- Cash receipt remains a provisional operational status update with an audit log; it is not yet posted through the Payments/Treasury ledger. Do not treat this interim path as complete accounting integration.
- Added a direct print action from each POS order to the existing server-backed receipt page.
- Live receipts now show the actual payment status. They no longer infer CARD from PAID or CASH from UNPAID because the current Order model does not persist a payment method.
- Currency-unit reconciliation is still a prerequisite for wiring Order totals into Payments: current menu/order amounts are displayed as Toman, while accounting settings default to IRR and Order has no currency field. No conversion is assumed here.


## Public dine-in tenant resolution follow-up

The public QR submit path previously wrote every guest order to the hard-coded `aram-main` tenant, regardless of which shop owned the submitted menu items. It now derives the shop from the validated menu rows and rejects mixed-shop or unowned menu items before creating an order. The resolved shop ID is used consistently for the order, kitchen warehouse lookup, and inventory job. This closes the hard-coded tenant assignment in this endpoint; public menu/storefront selection remains a separate required boundary and is not claimed as complete.
