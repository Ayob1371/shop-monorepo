# API Layer — Domain Contracts

This folder is the **single source of truth** for every data shape that
crosses a module boundary (or will, on delivery day).

## Rules

1. **Types only.** No logic, no mock values, no React, no imports.
2. Modules consume the **shape** (`type X = XContract` aliases live in
   each module's own `data/` files). Values — mock today, `fetch` on
   delivery day — stay in those same `data/` files.
3. Changing a field here **must** surface as a compile error in every
   affected module. That is the point.
4. Backend melt (delivery day): every type here becomes the
   input/output of a tRPC procedure. The backend fulfils the contract —
   never the other way around.

## Alias map

| Contract                      | Aliased as          | Module      |
| ----------------------------- | ------------------- | ----------- |
| `MenuItemContract`            | `MenuItemView`      | home        |
| `CategoryContract`            | `CategoryView`      | home        |
| `DeliveryAddressContract`     | `DeliveryAddress`   | cart        |
| `OrderLineContract`           | `OrderLine`         | orders      |
| `OrderContract`               | `OrderRecord`       | orders      |
| `BedContract`                 | `BedView`           | reservation |
| `ZoneContract`                | `ZoneView`          | reservation |
| `LiveEventContract`           | `LiveEventContent`  | home        |
| `KitchenTicketContract`       | `KitchenTicket`     | kitchen     |
| `KitchenTicketLineContract`   | `KitchenTicketLine` | kitchen     |
| `ShiftContract`               | `ShiftRecord`       | shifts      |
| `ShiftLiveSummaryContract`    | `ShiftLiveSummary`  | shifts      |
| `ShiftClosePreviewContract`   | `ShiftClosePreview` | shifts      |

(`TicketStatus`, `PaymentStatus`, `KitchenChannel`, `ShiftStatus` are
consumed directly — simple unions need no alias.)

## Delivery-day melt checklist

- [ ] `catalog.listProducts` (public) → home/data/menu.ts becomes a fetch
- [ ] `orders.placeOrder` (public guest) → cart checkout becomes real
- [ ] `auth.login/me/logout` → already wired via @api
- [ ] `kitchen.listTickets` (authed) → kitchen/data/tickets.ts becomes a fetch
      **BACKEND GAP:** ordersRouter has no list-for-kitchen procedure yet;
      it must join product names onto OrderItem (the schema only stores
      productId) and expose status/table/shift fields.
- [ ] `kitchen.setOrderStatus` (authed) → the local mock mutation becomes real
      **BACKEND GAP:** ordersRouter has no status-change procedure today.
- [ ] `shifts.myOpenShift` + `shifts.list` (authed) → shifts/data/shifts.ts
      becomes a fetch. **BACKEND GAP:** ordersRouter exposes openShift/
      closeShift only — no read procedure for the current or past shifts.
- [ ] Cashier display name: `Shift.cashierId` has no relation to `User` in
      the schema — the shift read/mutation responses must join `User.name`
      server-side (frontend contract field: `cashierName?`).
- [ ] **QUESTION for backend-v2:** `ShiftService.closeShift` aggregates ALL
      PAID orders into expected drawer cash. Online/card payments are not
      physical drawer money — confirm whether the aggregate should filter
      by payment method, or cash-only is intended while the POS is
      cash-only. Affects discrepancy math and AuditLog noise.
- [ ] Tag `backend-v2` → build image → deploy → point fetches at it
