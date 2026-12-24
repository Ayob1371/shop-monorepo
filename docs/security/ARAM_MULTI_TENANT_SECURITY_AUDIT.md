# Aram Router — Multi-Tenant Security Audit

**Status:** OPEN — release blocker  
**Reviewed ref:** `chore/ecc-adoption-blueprint`  
**Reviewed commit:** `7fa14cbd4f80717b57be720ec1dd1129306a8fc5`  
**Scope:** Static source and Prisma schema inspection of `server/aram/aramRouter.ts`, `packages/core/src/trpc.ts`, `packages/core/src/context.ts`, `modules/auth/src/routers/trpc.ts`, and `packages/database/prisma/schema.prisma`.  
**Limit:** No live API, database, integration test, or production environment was exercised in this audit.

## Executive decision

Do not enable this Aram router for multiple independent shops or treat it as production tenant-safe. The current branch has useful tenant-context and procedure foundations, but multiple endpoints still perform global reads/writes or trust caller-supplied identity and business facts. A tenant-aware procedure alone does not make an unscoped Prisma query tenant-safe.

## Confirmed findings

### P0 — Public customer identity and loyalty abuse

| Area | Evidence | Risk | Required remediation |
|---|---|---|---|
| `club.status` | Accepts a phone number and returns points, tier, referral code, subscription details and recent transactions. | Enumeration and disclosure of private customer account data. | Require verified customer session/OTP-bound identity; derive phone/customer ID from verified identity, never request input alone. |
| `club.register` | A caller can register an existing phone number and receive `clubStatus(phone)`. | Account/loyalty data disclosure and unauthorized membership interaction. | Verify phone ownership before linking or returning an existing customer account. |
| `club.earn` | Trusts caller-provided phone, order ID and amount; duplicate lookup is global by order ID/type. | Forged loyalty credit and cross-shop order association. | Derive amount and customer from a paid, completed order scoped to active shop; use an idempotent transaction and shop-aware unique key. |
| `club.spin` | Contest entries and points are keyed globally by phone/week; prize/coupon creation is not shop-bound. | Cross-shop state mixing and abuse of prize issuance. | Add shop ownership and enforce atomic per-shop/per-customer limits. |

### P0 — Public support-ticket access

- `support.myTickets` looks up tickets by caller-supplied phone only.
- `support.reply` accepts a ticket ID and caller-selected author value, then creates a reply without proving ticket ownership.
- `support.rate` loads and mutates a ticket by ID only.
- Staff `inbox`, `staffReply`, and `resolve` use unscoped ticket queries/updates.

**Required remediation:** add tenant ownership to tickets; bind customer operations to a verified customer identity; bind staff operations to active shop membership and `ctx.shop.id`; include `shopId` in every read/update predicate; derive reply author from authenticated context rather than caller input.

### P0 — Global staff and customer administration

The `staff` procedures use a tenant permission guard but query global `User`, `LoginAudit`, and `AuditLog` records without active-shop membership predicates.

Confirmed examples:
- `staff.list` lists all non-customer users globally.
- `staff.create` accepts `SUPER_ADMIN` as a requested role and creates a global user without a `ShopMembership`.
- `staff.resetPassword`, `update`, `remove`, `setAccess`, and `setActive` target global user IDs without proving the target belongs to the active shop.
- `staff.customers` returns the global customer list.
- `staff.activity` reads global audit activity for a supplied user ID.

**Required remediation:** define shop membership as the source of tenant staff ownership; create or update membership inside a transaction; remove `SUPER_ADMIN` from tenant staff role input; require target membership in `ctx.shop.id` for every staff action; scope audit/login data to tenant or explicitly classify it as platform-wide and protect it accordingly.

### P0 — Global public content/configuration and ratings

- `ratings.submit`, `summary`, and `latest` are global and do not resolve target ownership to the host shop.
- `club.coupons` and `applyCoupon` query/update coupons globally. Usage-limit check and increment are separate operations and can race.
- `spaces.list` reads and seeds one global courtyard-space set.
- `spaces.save`, `addPhoto`, and `removePhoto` mutate global space IDs without shop ownership.
- `siteSetting` hero read/write uses a global key.
- `pulse` uses `authedProcedure` rather than tenant procedure and aggregates tickets, orders, and stock globally.

**Required remediation:** add shop ownership to these models and all unique/index constraints; resolve public shop from trusted host context; scope every query and mutation; make coupon redemption atomic (conditional update/transaction); move platform-wide settings to a separately authorized platform namespace only if that is the intended product behavior.

### P1 — Additional authorization and data-integrity concerns

- `staff.create` permits tenant managers to request high-privilege global roles, including `SUPER_ADMIN`.
- `support.reply` lets an unauthenticated caller choose `author: 'STAFF'`.
- `club.earn` computes points from caller-supplied `amount`, not a persisted paid order total.
- `ratings.submit` permits caller-supplied target IDs and optional order IDs without verifying target/order ownership.
- `pulse` stock raw SQL has no shop predicate and bypasses normal tenant query helpers.

## Schema gaps confirmed

The inspected Prisma models `Rating`, `Coupon`, `ContestEntry`, `SupportTicket`, `CourtyardSpace`, and `SiteSetting` do not contain a `shopId` field. Several associated records (including coupon redemptions, ticket replies, and loyalty records) also need an explicit tenant ownership strategy and referential constraints.

Do not add nullable `shopId` and assume isolation is solved. Decide how legacy rows are attributed, backfill deterministically, add required constraints/indexes, and reject unresolved legacy rows from tenant-facing paths.

## Safe remediation sequence

1. **Data ownership design:** decide tenant keys and legacy attribution for every model listed above; document platform-global exceptions explicitly.
2. **Customer identity:** implement verified customer identity/OTP/session and derive customer ownership server-side.
3. **Support and loyalty:** implement shop-scoped ownership, verified identity, and transaction-safe mutations.
4. **Staff membership:** migrate Aram staff administration to `ShopMembership`; remove global role assignment from tenant-facing APIs.
5. **Public content and settings:** add shop ownership to ratings, coupons, contest, spaces, and site settings; scope public routes by trusted host.
6. **Dashboard:** require tenant procedure and shop-scoped predicates for all counts and raw SQL.
7. **Adversarial tests:** create two shops, users, customers, tickets, coupons and orders; assert that cross-shop reads, writes, replies, loyalty operations, staff administration, and analytics are denied or invisible.
8. **Verification:** schema validation, clean PostgreSQL migration replay, drift check, typecheck, unit + integration tests, production build, lint, and fresh CI on the exact final commit.

## Acceptance criteria

- No tenant-facing query or mutation relies on a globally unique ID alone when the resource is tenant-owned.
- Public customer routes cannot disclose or mutate customer data based only on a phone number or ticket/order ID.
- Staff actions require active membership in the selected shop and cannot grant platform roles.
- Every tenant-owned model has enforceable ownership and appropriate composite constraints/indexes.
- Two-tenant adversarial integration tests pass for every endpoint in this router.
- CI evidence is attached to the exact commit being proposed for merge.

**Current decision: NOT APPROVED for multi-tenant production.** This document records a static audit; it does not claim the remediation has been implemented or tested.
