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

| Contract                      | Aliased as            | Module      |
| ----------------------------- | --------------------- | ----------- |
| `MenuItemContract`            | `MenuItemView`        | home        |
| `CategoryContract`            | `CategoryView`        | home        |
| `DeliveryAddressContract`     | `DeliveryAddress`     | cart        |
| `OrderLineContract`           | `OrderLine`           | orders      |
| `OrderContract`               | `OrderRecord`         | orders      |
| `BedContract`                 | `BedView`             | reservation |
| `ZoneContract`                | `ZoneView`            | reservation |
| `LiveEventContract`           | `LiveEventContent`    | home        |
| `KitchenTicketContract`       | `KitchenTicket`       | kitchen     |
| `KitchenTicketLineContract`   | `KitchenTicketLine`   | kitchen     |
| `ShiftContract`               | `ShiftRecord`         | shifts      |
| `ShiftLiveSummaryContract`    | `ShiftLiveSummary`    | shifts      |
| `ShiftClosePreviewContract`   | `ShiftClosePreview`   | shifts      |
| `PosOrderContract`            | `PosOrderRecord`      | pos         |
| `SeatedSessionContract`       | `SeatedSessionRecord` | pos         |

(Simple unions — `TicketStatus`, `PaymentStatus`, `KitchenChannel`,
`ShiftStatus`, `PaymentSettlement` — are consumed directly.)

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
      the schema — join `User.name` server-side (`cashierName?`).
- [ ] `pos.markPaid(orderId, settlement)` (authed)
      **BACKEND GAP:** no payment-status mutation exists anywhere today —
      finalizeOrder only flips Order.status; UNPAID orders can never
      become PAID.
- [ ] `pos.createWalkInOrder` (authed, attaches shiftId + optional tableId)
      **BACKEND GAP:** nothing creates counter orders or sets shiftId —
      the discrepancy math in closeShift currently sees only guest orders.
- [ ] `pos.checkIn` / `pos.checkOut` (seated session: binds Customer +
      Reservation + Orders into one folio)
      **BACKEND GAP:** ReservationService.createReservation exists, but no
      session entity or checkout aggregation.
- [ ] Time surcharge rate — **DECISION:** NOT a constant. v2 exposes a
      per-shop rate setting editable by admin/cashier (or both); every
      change lands in AuditLog (WARNING — fraud-aware). Frontend mock
      uses a default labeled "configurable at backend-v2".
- [ ] **QUESTION for backend-v2:** no payment-method / RRN columns on
      Order — required by soft-check receipts and settlement display.
- [ ] **DEPLOYMENT (soft-check):** the smart terminal lives on the shop
      LAN; operational surfaces must be served over plain HTTP on that
      LAN (HTTPS pages cannot call an HTTP device API — mixed content).
      Decide at deploy time, not in code.
- [ ] **POLICY:** kitchen cancel after KDS = CRITICAL AuditLog
      (FraudAuditService.flagPostPrintCancellation). The kitchen board's
      cancel button is kept intentionally; finalize the policy at
      backend-v2.
- [ ] Tag `backend-v2` → build image → deploy → point fetches at it
