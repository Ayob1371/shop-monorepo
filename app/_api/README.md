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

| Contract            | Aliased as        | Module      |
| ------------------- | ----------------- | ----------- |
| `MenuItemContract`  | `MenuItemView`    | home        |
| `CategoryContract`  | `CategoryView`    | home        |
| `DeliveryAddressContract` | `DeliveryAddress` | cart |
| `OrderLineContract` | `OrderLine`       | orders      |
| `OrderContract`     | `OrderRecord`     | orders      |
| `BedContract`       | `BedView`         | reservation |
| `ZoneContract`      | `ZoneView`        | reservation |
| `LiveEventContract` | `LiveEventContent`| home        |

## Delivery-day melt checklist

- [ ] `catalog.listProducts` (public) → home/data/menu.ts becomes a fetch
- [ ] `orders.placeOrder` (public guest) → cart checkout becomes real
- [ ] `auth.login/me/logout` → already wired via @api
- [ ] Tag `backend-v2` → build image → deploy → point fetches at it
