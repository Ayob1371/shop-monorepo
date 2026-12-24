# Phase 00 — Completion Audit and Evidence Register

**Status:** OPEN — not eligible for 100% completion  
**Reviewed repository:** `Ayob1371/shop-monorepo`  
**Reviewed branch:** `chore/ecc-adoption-blueprint`  
**Reviewed source commit:** `fb2b9c5012f67ca310627e281eb419c6fc339715`  
**PR:** #2 (open, draft; not merged)  
**Review method:** GitHub source/tree inspection plus GitHub Actions CI evidence. The latest recorded CI run replayed migrations against disposable PostgreSQL; no production database, local checkout, or deployment was used.

## 1. Scope clarification

The repository's `docs/engineering/ECC_ADOPTION_BLUEPRINT.md` defines an ECC **Phase 0 — Baseline audit** and later rollout phases. The broader project conversations also used a numbered Phase 00 work sequence (including 11.xx checkpoints). The full historical 11.xx checklist is not present in the current repository tree, so this document does not invent or renumber those historical steps.

This register joins the verifiable Phase 0 baseline requirements with the known Phase 00 architecture/security work: identity, shop membership, tenant context, RBAC, branch/warehouse scope, sensitive routers, tests, and CI. It is an evidence ledger, not a declaration that all these items are already complete.

## 2. Verified positive evidence

- Root project instructions were read. The Next.js-generated block in `AGENTS.md` is preserved.
- The current tree and major workspace areas were inspected.
- Root package scripts, workspace layout, Vitest configuration, CI workflow and Prisma migration inventory were inspected.
- CI run [#547](https://github.com/Ayob1371/shop-monorepo/actions/runs/51419403429) for the reviewed commit completed successfully. Its steps were dependency installation, Prisma Client generation, TypeScript checking, and Vitest.
- The current migration directory contains an initial migration and a reservation-overlap constraint migration.
- One test file was discovered under the configured Vitest include pattern: `modules/orders/src/__tests__/orders.test.ts`. It uses `// @ts-nocheck`; it is not evidence of broad typed or tenant-isolation coverage.
- The PR remains open and Draft. No merge or deployment was performed.

## 3. Confirmed architecture and security findings

### P0 — Tenant identity and active-shop resolution

1. **No explicit ShopMembership model was found in the inspected Prisma schema/tree.** The current schema uses the implicit `User.shops` many-to-many relation. There is no explicit per-membership role, permission set, branch scope, membership status, or invitation/audit lifecycle in that model.
2. **Context selects an arbitrary first shop when host resolution does not identify a shop.** In `packages/core/src/context.ts`, the user query selects `shops: { select: { id: true }, take: 1 }`; `ContextUser.shopId` becomes `shop?.id ?? user.shops[0]?.id ?? null`. A multi-shop user therefore has no explicit, authenticated active-shop selection contract. The result can depend on relation ordering.
3. **Host-based shop resolution is not equivalent to membership authorization.** A shop resolved from the request host is placed in `ctx.shop`, but the inspected context code does not demonstrate a check that the authenticated user is an active member/owner of that shop before assigning it as `ctx.user.shopId`.
4. **Role is global on User and token, not scoped to a shop membership.** `User.role` is a single `SystemRole`; session token creation carries that role. The current model cannot represent different roles for the same person in different shops.
5. **Warehouse IDs are stored on User and copied into the token.** This is a user-global scope, not an explicit shop/branch membership scope. The warehouse authorization path must be tied to the active shop and verified against warehouse ownership.

### P0 — RBAC and scope enforcement

6. `packages/core/src/trpc.ts` defines `scopedProcedure` as a role-permission check only. It does not apply shop or branch predicates.
7. `modules/auth/src/routers/trpc.ts` adds optional warehouse scope to its `protectedProcedure`, but that does not prove every sensitive router uses it. The complete procedure-by-procedure call-site matrix remains to be built.
8. `modules/auth/src/services/RBACService.ts` grants global warehouse scope to `MANAGER` and `SUPER_ADMIN` through `GLOBAL_SCOPE_ROLES`. This is not safe as a tenant-scoped rule unless a separately enforced shop boundary is guaranteed on every data access.
9. The current role-permission matrix is global by `SystemRole`; there is no verified per-shop permission override model.

### P0 — Data model and ownership

10. The inspected schema has nullable `shopId` on business models including `Order`, `Shift`, `MenuItem`, `Customer`, `Supplier`, `ChartOfAccount`, and `JournalVoucher`. Some other inventory models have required `shopId`. Ownership and legacy/global-row rules are not consistently enforced by schema.
11. `PurchaseInvoice` and `PurchaseInvoiceItem` do not carry direct `shopId` in the inspected schema. Their tenant boundary must be enforced through a verified supplier/warehouse/ingredient ownership chain and database constraints where feasible.
12. The `Shop` model has a required `ownerId`, but owner access alone does not replace explicit staff membership and scoped authorization.

### P1 — Baseline quality and security automation

13. Root `package.json` defines `lint: next lint`; the installed Next.js 16 CLI behavior was not verified in the available environment.
14. The current CI workflow does not run production build, lint, migration replay, security tests, dependency scanning, or secret scanning. It runs install, Prisma generate, TypeScript check, and Vitest.
15. README contains a fixed demo administrator credential. It must not be used for production onboarding; bootstrap credentials must be environment-specific and rotated/removed before public production use.
16. The test suite is narrow and includes a `ts-nocheck` test file. No dedicated two-tenant adversarial suite was found in the configured test scope.
17. Clean-database migration replay and migration SQL review have not been executed in this audit.
18. Codex agent definitions/configuration exist in the branch, but their runtime loading, schema validity, permission boundaries, and task execution have not been demonstrated by this repository CI run.

## 4. Completion matrix

| Workstream | Evidence status | Required to close |
|---|---|---|
| Repository / stack inventory | Complete (static) | Re-check after code changes |
| Root agent guidance | Complete (static) | Preserve generated Next.js block |
| Scripts / workspace / CI inventory | Complete (static) | Verify all commands in supported environment |
| Test inventory | Partial | Expand meaningful tests; remove unjustified ts-nocheck |
| Lint / production build | Open | Run successfully and add reproducible CI gates |
| Prisma migrations | Open | Review SQL and replay from empty disposable PostgreSQL |
| ShopMembership architecture | Blocked / not implemented | Define and implement explicit membership and migration plan |
| Active tenant context | Blocked / unsafe design observed | Resolve active shop from trusted membership and fail closed |
| Tenant-scoped roles and permissions | Blocked / not implemented | Membership-level role/permissions and authorization matrix |
| Branch / warehouse scope | Open | Bind warehouses to active shop and test every access path |
| Sensitive router audit | Open | Enumerate every procedure/service/worker and prove scope |
| Two-tenant isolation tests | Open | Adversarial read/write tests across every sensitive domain |
| Demo bootstrap credential | Open | Replace fixed credential path and verify no production default |
| Agent/ECC runtime validation | Open | Validate config against installed tool and run bounded pilot |
| CI quality gates | Partial | Build, lint, migration/security tests and scan decisions |
| Runtime / deployment / recovery | Not assessed | Controlled disposable environment and documented acceptance |

## 5. Safe execution order

1. Freeze the tenant model decision: explicit `ShopMembership` with membership status, role/permissions, and branch scope; define owner semantics and active-shop selection.
2. Inventory every router, procedure, service, worker, scheduled task and direct Prisma access. Record required authentication, permission, tenant predicate and branch/warehouse predicate.
3. Define a data migration/backfill plan for current implicit User-Shop relations, global User.role, User.warehouseIds, nullable shopId rows, and legacy/system records. Do not apply a migration until the ownership mapping is proven against the disposable dataset.
4. Implement tenant context and fail-closed authorization with regression tests before converting all sensitive data access.
5. Secure purchasing, analytics, inventory, orders, finance, CRM, catalog, delivery and the restaurant operations router using the same trusted tenant context.
6. Build a disposable PostgreSQL dataset with at least two shops, multiple memberships, different roles, branches and warehouses. Run adversarial cross-tenant read/write tests.
7. Review migration SQL and replay all migrations from an empty database; test backfill, constraints and rollback/recovery.
8. Verify lint/build/typecheck/unit/integration/security checks and add only reproducible CI gates.
9. Remove or replace fixed demo-admin bootstrap credentials and document a safe first-run process.
10. Validate Codex configuration and the bounded multi-agent workflow; document what actually runs and what remains manual.
11. Obtain independent review of the final diff and attach CI/database/test evidence.

## 6. Explicit non-goals and safety boundaries

- No production database was accessed.
- No migration or destructive schema change was applied.
- No secret or credential was changed.
- No deployment was performed.
- No merge to `main` was performed.
- Do not overwrite the known uncommitted local file `app/_modules/auth/components/AuthPanel.tsx`; it is not represented by this GitHub branch.
- Do not claim a 100% completion percentage until every required row has reproducible evidence.

## 7. Current conclusion

The repository baseline has useful documentation and a successful CI run for typecheck and the current Vitest suite. However, the inspected source shows material gaps in explicit shop membership, active-tenant resolution, tenant-scoped role/warehouse authorization, and adversarial isolation evidence. Therefore Phase 00 is **still open** and must not be marked 100% complete. The next implementation work is the membership/tenant-context design and full sensitive-call-site inventory, followed by tested migrations and two-tenant verification.


## 8. Additional router-level audit (same reviewed commit)

A first-pass scan of all discovered top-level domain router files found the following authorization patterns. This is a router-level triage, not yet a full procedure-by-procedure review of every service and query.

### Confirmed high-risk patterns

- `modules/core-finance/routers/finance.router.ts` imports `protectedProcedure` from `@shop/core`. In the inspected core implementation, `protectedProcedure` is only an alias of `authedProcedure`; it checks for a live login but does not check a finance permission. The router then checks only that `ctx.user.shopId` exists before invoking voucher/trial-balance services. This means the router-level authorization boundary is weaker than its name suggests.
- The same core `protectedProcedure` alias is used by the inspected CRM, purchasing, and inventory routers. Their procedures must not be considered permission-protected merely because they use the name `protectedProcedure`.
- `modules/delivery/src/routers/delivery.router.ts` uses `authedProcedure` for management of delivery radius. No dedicated delivery-management permission is applied in the inspected route.
- `modules/purchasing/routers/purchasing.router.ts` creates a supplier using `prisma.supplier.create({ data: input })` after checking only that a shop context exists. The inspected create path does not bind `shopId` from trusted context. This is consistent with the earlier supplier-ownership finding.
- `modules/orders/src/routers/ordersRouter.ts` uses `authedProcedure` for several staff operations including finalize, shift, and discount workflows. Service-level checks may exist, but a complete role/permission matrix and adversarial tests are still required.
- `server/aram/aramRouter.ts` contains a large set of procedures, including public procedures and direct Prisma operations. A public dine-in submit path writes a hard-coded `shopId: 'aram-main'`; other operations query or mutate records by IDs and need individual authorization/tenant review. The file is approximately 1,400 lines and cannot be certified from a keyword scan alone.
- `modules/analytics/routers/analytics.router.ts` uses the core `scopedProcedure`, which checks role permissions but does not itself enforce shop scope. The router passes `ctx.user.shopId` to some service calls; each query and every aggregate/export path still needs verification.
- `modules/catalog/src/routers/catalogRouter.ts` also uses `scopedProcedure` and passes `ctx.user.shopId` to the inspected services; service queries and related-record ownership must still be verified.
- `modules/inventory/router.ts` includes explicit shop filters for the inspected order lookup paths. That is positive local evidence, but it does not prove all inventory services, worker jobs, or warehouse IDs are bound to the same tenant.

### Router triage table

| Router | Observed procedure base | Initial assessment |
|---|---|---|
| Analytics | core `scopedProcedure` | Role check exists; tenant predicates need per-query verification |
| Catalog | module `scopedProcedure` | Role check exists; tenant predicates need service review |
| Delivery | core `authedProcedure` | Management permission gap |
| Finance | core `protectedProcedure` = auth only | Finance permission gap |
| CRM | core `protectedProcedure` = auth only | Per-action permission gap |
| Inventory | core `protectedProcedure` = auth only | Per-action permission gap; some explicit shop filters observed |
| Orders | module `authedProcedure` | Staff role/permission gap unless service-level enforcement proves otherwise |
| Purchasing | core `protectedProcedure` = auth only | Permission gap and supplier tenant-binding defect |
| Restaurant operations (ARAM) | mixed public/custom staff gates | Requires dedicated procedure-by-procedure audit; hard-coded tenant identifier observed |

### Immediate consequence

Do not expose finance, purchasing, staff operations, delivery management, inventory mutations, or tenant-sensitive analytics to production users on the assumption that `protectedProcedure` means role authorization. First replace ambiguous procedure naming/contracts with explicit authentication, permission, active-shop membership, and branch/warehouse scope checks; then add tests that prove denial as well as success.

## 9. Updated completion conclusion

The router triage materially increases the confirmed security work. In particular, several routers import a core `protectedProcedure` that is authentication-only. The phase cannot be marked complete until these procedure boundaries and their underlying service queries are corrected and covered by cross-tenant and role-based tests. No application code was changed by this audit update.


## 10. First bounded remediation committed

The purchasing supplier boundary received a narrow source change:

- New suppliers are now created with `shopId` taken from the authenticated request context; clients cannot choose the owner shop through input.
- Purchase invoice creation now requires the supplier to match both the supplied supplier ID and the active `shopId`. Legacy global suppliers with null `shopId` are deliberately not accepted for new invoices.
- The purchasing router now uses the auth module's permission-aware procedure: supplier creation requires `INVENTORY_MANAGE_SUPPLIER`; invoice posting requires `INVENTORY_ADJUST` and applies the configured warehouse scope check.
- The nested purchase-item create no longer attempts to write a `shopId` field that is absent from the current `PurchaseInvoiceItem` Prisma model. Tenant linkage remains through the already validated invoice, warehouse, ingredient and stock records.

Files changed:
- `modules/auth/src/index.ts` (exports the existing permission-aware procedure and Permission enum)
- `modules/purchasing/routers/purchasing.router.ts`
- `modules/purchasing/services/purchasing.service.ts`
- `modules/purchasing/package.json` (declares the auth module workspace dependency)

**Verification:** GitHub Actions PR run #551 was queued for commit `1111161dd18bf1bbd204ffdca59f72d7f5cdf88e` at the time of this update. No passing result is claimed until that run completes. No database or migration was touched.

**Remaining limitation:** these changes do not solve the missing ShopMembership model, active-shop resolution, or global-role/warehouse-scope design. They are a bounded purchasing remediation, not closure of the tenant security workstream. The permission procedure still evaluates the current global `User.role`; it is not yet membership-scoped.


### Follow-up verification correction

The first two PR CI attempts after the purchasing change failed during dependency installation, before Prisma generation, typecheck, or tests. The purchasing workspace dependency had been added to its package manifest without its corresponding pnpm-lock importer entry. The lockfile has now been updated to include `@shop/module-auth -> link:../auth`. These failed runs are not evidence of an application-code failure, but they also do not validate the application change. A fresh CI run on the lockfile-updated head is still required.


The lockfile follow-up was itself corrected after inspection: the first insertion landed in the analytics importer because the dependency block was structurally similar. The current lockfile has been re-read and verified to leave `modules/analytics` unchanged and add `@shop/module-auth` only under `modules/purchasing`. The current branch head is `0c5e6ed11573e5d5374edff8eeff4e4137fe2cac`; the earlier failed CI runs predate this corrected lockfile and must not be used as validation of the latest tree.

## 11. CI confirmation and additive membership foundation

### CI evidence update

- PR workflow run #557 (run ID `51422654391`) completed successfully on the previously reviewed head `a3330eadb963c70efc98f68ab248e29e3cc5b4cc`.
- The completed job ran dependency installation, Prisma Client generation, TypeScript checking, and the configured unit tests; every listed step succeeded.
- This confirms the purchasing dependency/lockfile correction on that head. It does **not** validate the new membership schema/migration committed after that run, nor does it cover lint, production build, clean-database migration replay, or tenant-isolation integration tests.

### New additive schema work

The branch now contains an explicit `ShopMembership` foundation:

- A user can have a distinct membership per shop, protected by a unique `(userId, shopId)` constraint.
- Membership role and lifecycle status are separate from the legacy global `User.role`.
- Memberships have a shop-local `warehouseIds` allow-list field, initially empty by default.
- Membership rows are indexed by shop/status and user/status.
- The migration backfills only the relationship that is unambiguously established by the current schema: `Shop.ownerId` becomes an active `OWNER` membership.
- The migration deliberately does **not** infer staff roles from the legacy implicit `User.shops` many-to-many relation. Those rows require explicit reconciliation; silently assigning staff permissions would be unsafe.

### Deliberate non-claims and next gates

- The migration has been authored but has **not** been executed against PostgreSQL. SQL compatibility, `gen_random_uuid()` availability, clean replay, backfill counts, and schema drift remain unverified.
- Runtime context still uses the legacy active-shop fallback and global role/warehouse fields. The new membership table is not yet the authorization source; do not treat this additive foundation as a tenant-isolation fix.
- Before switching context to memberships, implement an explicit active-shop selection contract and verify active membership for both host-resolved and user-selected shops. Define a safe staff migration/reconciliation path first so existing staff are not silently locked out or over-granted.
- The new schema/migration must pass a fresh CI run, Prisma validation, and disposable PostgreSQL replay before it can be considered verified.

**Current conclusion:** Phase 00 remains OPEN. The membership data model is now staged additively, but tenant-context enforcement, membership-scoped RBAC, warehouse enforcement, router-wide audit, adversarial tests, migration replay, build/lint gates, credential remediation, and agent runtime validation remain outstanding.

## 12. Disposable migration CI gate added

The CI workflow now provisions an ephemeral PostgreSQL 16 service and adds two gates before client generation/typecheck/tests:

1. `prisma validate` against `packages/database/prisma/schema.prisma`.
2. `prisma migrate deploy` against the disposable CI database, replaying the complete migration chain from an empty database.

This is intentionally a CI-only database; it does not point to any user or production database. The workflow update is committed, but its first run on the updated workflow must complete successfully before migration replay is marked verified. The older run #560 used the previous workflow definition and cannot certify this new gate.

The existing `lint` script remains `next lint` while the repository uses Next.js 16.3.1; this CLI compatibility has not been validated, so lint is not yet added as a required CI step. Production build is also still outstanding.

## 13. Migration CI result and bootstrap / warehouse-scope hardening

### Verified CI run #562

Run [#562](https://github.com/Ayob1371/shop-monorepo/actions/runs/51423740603) completed successfully on commit `7effb5ec5b12be09b1018a91f6665ff8eac57083`. All of the following steps succeeded:

- Dependency installation with frozen lockfile.
- Prisma schema validation.
- Full migration replay on a disposable PostgreSQL 16 database.
- Prisma Client generation.
- TypeScript typecheck.
- Configured Vitest unit tests.

This is the first recorded successful clean-database replay for the current migration chain. It validates the membership migration as authored at that commit; it does not prove production data compatibility or cross-tenant runtime authorization.

### Fixed demo credential removed from bootstrap path

- `seed-admin.ts` no longer embeds or prints a shared password.
- The script now requires `SEED_ADMIN_PASSWORD` (minimum 16 characters), refuses to run when `NODE_ENV=production`, creates a local `ADMIN` account rather than a platform `SUPER_ADMIN`, and ensures the shop owner has an explicit `OWNER` membership.
- The root package now exposes the documented `seed-admin` script.
- README instructions identify it as local-development-only and require a unique supplied secret.
- Existing accounts are not silently password-reset by rerunning the seed (`update: {}` remains intentional).

### Warehouse-scope hardening

The legacy global warehouse bypass for `MANAGER` was removed. A manager must now have the requested warehouse ID in the allow-list passed to `RBACService.enforceScope`; only the explicit platform `SUPER_ADMIN` role retains the legacy global bypass. A focused test suite was added for manager denial, allow-list success, cross-warehouse denial, and the platform override.

**Compatibility note:** this is fail-closed behavior and may deny manager operations where the old global bypass was relied upon. Before enabling staff workflows broadly, migrate warehouse grants to explicit shop memberships and verify the active-shop predicate end-to-end. The new `ShopMembership.warehouseIds` is not yet wired into request context or all procedures.

### Verification status after these edits

The successful run #562 predates the seed-script, README, package-script, RBAC, and new test changes in this section. A fresh CI run on the latest branch head is required to validate them. The phase remains OPEN: active-shop context, membership-based role evaluation, branch/warehouse enforcement across all routes, full router/service audit, two-tenant adversarial tests, production build/lint, credential lifecycle review, and agent runtime validation remain outstanding.

## 14. Legacy database enum drift discovered and corrected

A comparison of the current Prisma `SystemRole` enum with the original initial SQL migration found that the application schema includes `KITCHEN` and `SUPPORT`, while the initial database migration did not create those two enum values. The previous clean replay could still succeed because Prisma's `migrate deploy` does not compare the resulting database schema with the current Prisma data model.

An additive migration now adds both missing PostgreSQL enum values with `IF NOT EXISTS`. The CI workflow has also been strengthened with a separate shadow database and `prisma migrate diff --from-migrations ... --to-schema-datamodel ... --exit-code` gate. This is intended to detect future drift between the checked-in migration history and the Prisma schema.

The enum correction and drift gate are committed but require a fresh CI run. The prior successful run #562 predates this discovery and does not validate this latest migration or the drift comparison. If the new drift gate reports additional differences, each must be investigated and reconciled rather than bypassed.

## 15. Active tenant resolution and procedure enforcement

### Implemented on the working branch

- Removed the implicit `user.shops[0]` active-shop fallback entirely.
- A tenant is selected only from the request host, or explicitly via `x-active-shop-id` on localhost. The localhost header is only a selection hint; it does not grant access.
- Host and local shop resolution now accept only shops whose status is `ACTIVE`.
- After authentication, the context queries the unique `(userId, shopId)` membership and accepts it only when its status is `ACTIVE`.
- Non-members receive no tenant `shopId`, no membership ID, no warehouse allow-list, and the effective role `CUSTOMER`, regardless of their legacy global staff role.
- Membership roles drive tenant permissions. `OWNER` maps to the existing `ADMIN` permission matrix; `VIEWER` maps to `CUSTOMER`; known staff roles retain their matching matrix roles.
- Only the explicit platform `SUPER_ADMIN` retains its platform-wide role. Even it needs an explicitly resolved active shop before using tenant-scoped procedures.
- Added a core `tenantProcedure` guard requiring both an active selected shop and a verified membership (or explicit platform super-admin status).
- Core `scopedProcedure` and auth module permission-bearing `protectedProcedure` now use this tenant guard. Auth-only `authedProcedure` remains available for non-tenant identity/session operations.
- Added pure unit tests for role mapping and fail-closed tenant access decisions.

### Important compatibility / migration gate

The only automatically backfilled memberships are proven shop owners. Existing staff users with only legacy global roles or implicit `User.shops` links will now be denied tenant-protected operations until explicit memberships are provisioned. This is intentional fail-closed behavior; it avoids granting staff access to every shop or guessing their role. A controlled staff reconciliation/import workflow is still required before broad rollout.

### CI status

The previous fully successful run #562 does not include these new context and procedure changes. The latest run for the membership helper tests was #573 and was superseded/cancelled by subsequent commits. The latest commit therefore requires a fresh completed CI run. The disposable PostgreSQL and schema-drift gates must pass on that exact head before these changes are considered verified.

**Phase 00 remains OPEN.** Outstanding work includes staff membership provisioning and branch scope design, exhaustive router/service/worker review, two-tenant adversarial integration tests, complete build/lint/security gates, and Codex/ECC runtime validation.

### Additional account-state gate

Request context now also rejects inactive users before tenant resolution. A valid session and matching token version are not sufficient when the user account itself has been disabled. This change is part of the current unverified code set and must pass the next CI run.


## 16. Latest CI evidence — 2026-12-23

**Verified head:** `c344b9858cfe6e797380eb9e65f9c0b5dfdd2c29`  
**GitHub Actions run:** [#51428791243](https://github.com/Ayob1371/shop-monorepo/actions/runs/51428791243)  
**Conclusion:** `success`

All steps in the verification job completed successfully on this exact commit:

1. Dependency installation with frozen pnpm lockfile.
2. Prisma schema validation.
3. Replay of all five checked-in migrations against a disposable PostgreSQL 16 database.
4. Creation of the Prisma shadow database.
5. Migration-to-schema drift check — no executable SQL differences were detected.
6. Prisma Client generation.
7. TypeScript typecheck.
8. Vitest unit tests.

The drift check treats Prisma's comment-only empty migration output as no drift, while failing when generated output contains executable SQL. The workflow file was reconstructed after detecting a malformed prior edit; the successful run above validates the corrected workflow on the verified head.

**What this evidence proves:** the current migration history replays from an empty disposable database and matches the current Prisma schema according to the configured diff, and the repository's configured TypeScript and unit-test commands pass on this commit.

**What it does not prove:** production-data compatibility, correctness of every tenant authorization path, complete integration/security coverage, production build or lint success, staff membership provisioning, branch scope enforcement, or runtime validation of ECC/Codex agents.

The CI verification workstream is now **PASSING on the recorded head**. Phase 00 remains **OPEN** until the remaining security, router/service/worker, two-tenant adversarial, build/lint, and runtime acceptance items have reproducible evidence.


## 17. Finance authorization and tenant-query remediation

A focused finance security remediation is now present on the branch:

- Added dedicated `FINANCE_READ` and `FINANCE_WRITE` values to the Prisma `Permission` enum with an additive migration.
- Added both permissions to the tenant-local `MANAGER` role. `ADMIN` and platform `SUPER_ADMIN` continue to receive them through `ALL_PERMISSIONS`. Cashier, waiter, kitchen, inventory manager, support, and customer roles do not receive finance permissions by default.
- Finance voucher creation now uses the auth module's permission-aware, tenant-bound procedure with `FINANCE_WRITE`.
- Trial-balance access now uses the same guard with `FINANCE_READ`.
- The finance module declares its dependency on `@shop/module-auth`, and the pnpm lockfile importer was updated.
- Trial-balance aggregation now filters both chart accounts and their posted vouchers by the active `shopId`; a focused unit test asserts the tenant predicate on both levels.
- Stale comments claiming finance models lacked `shopId` were corrected.

**Verification:** CI run [#51429480680](https://github.com/Ayob1371/shop-monorepo/actions/runs/51429480680) completed successfully on commit `a6f33942f80b18613b8fbd6181d34814090bc810`, including schema validation, clean PostgreSQL migration replay, drift check, Prisma generation, typecheck and unit tests. The additional trial-balance service test and final comment cleanup were committed afterward and require the next CI run on the newer head.

**Remaining finance limitations:** this is a bounded router/service remediation, not a complete finance audit. All other code paths that create or mutate `JournalVoucher`, `LedgerEntry`, or `ChartOfAccount` must be enumerated and checked for the same permission and tenant constraints. Finance permissions are currently role-matrix based; per-user permission overrides are not implemented.


## 18. Shift-close cross-tenant IDOR remediation

A further orders-module review found that `closeShift` previously loaded and updated a shift by ID alone. Although it checked cashier ownership, a user with memberships in multiple shops could potentially close their own shift while another shop was selected.

The route and service are now fail-closed and tenant-scoped:

- The router rejects shift-close requests without an active `ctx.user.shopId`.
- The service now requires `shopId` and finds the shift using both `shiftId` and `shopId`.
- The cash-sales aggregate filters by both `shiftId` and `shopId`.
- The final shift update includes both `id` and `shopId`.
- The orders test now covers a cashier attempting to close a shift from another shop and verifies that aggregation and update are not reached.

**Verification:** CI run [#51430377798](https://github.com/Ayob1371/shop-monorepo/actions/runs/51430377798) completed successfully on commit `3d078ccf75349acb17d6ce8b2c2de7765aa1392e`. Schema validation, all migrations replayed on disposable PostgreSQL, drift check, Prisma Client generation, TypeScript, and unit tests all passed. An earlier run for the same change failed only because the test mock omitted an `order.aggregate` spy; the fixture was corrected and the subsequent full run passed.

**Remaining orders limitations:** other order operations and the complete reservation/shift/worker call graph still require a procedure-by-procedure tenant and permission audit. The existing orders test file still contains `@ts-nocheck`, so these passing tests do not establish full static type coverage of its test code.


## 19. Delivery configuration authorization

The delivery router previously allowed any authenticated user with an active shop context to change the shop's delivery radius. The underlying `DeliveryConfig` is already tenant-scoped by `shopId`; the router lacked a dedicated role permission.

Remediation:
- Added `DELIVERY_MANAGE` to the Prisma `Permission` enum through an additive migration.
- Granted this permission to the tenant-local `MANAGER` role; `ADMIN` and platform `SUPER_ADMIN` receive it through `ALL_PERMISSIONS`.
- Changed `updateRadius` to use the auth module's permission-aware, tenant-bound procedure.
- Kept the location-validation operation on the authentication-only procedure because it is not the configuration mutation.
- Added RBAC tests for manager/admin allow and support/cashier denial.
- Corrected the stale router comment: `DeliveryConfig` does have a tenant key and the service queries by it.

## 20. Manual order discount ownership

The orders service previously accepted a cashier ID for audit logging but did not verify that the cashier owned the shift associated with the discounted order. Any authenticated member able to reach the route could potentially discount another cashier's order within the same shop.

Remediation:
- The discount lookup remains scoped by both order ID and active `shopId`.
- The query now loads the order's shift and rejects the operation unless that shift belongs to the requesting cashier.
- A focused regression test verifies that another cashier cannot discount the order and that no update is issued after denial.

**Verification for sections 19–20:** CI run [#51431063323](https://github.com/Ayob1371/shop-monorepo/actions/runs/51431063323) completed successfully on commit `30fd94ad06df3aa05f9891e01fd26f6779fe28df`. It includes the delivery permission migration, lockfile changes, finance/order/delivery updates, Prisma validation and generation, empty-database migration replay, schema drift check, TypeScript, and all configured unit tests.

**Remaining limitation:** the current CI unit-test command does not provide broad integration coverage. Delivery and orders still need a full endpoint/service matrix, and the repository still needs production build/lint, security scanning, two-tenant adversarial integration tests, and agent runtime validation before Phase 00 can close.


## 21. Reservation customer tenant ownership

The reservation creation path already scopes overlap detection and reservation creation by `shopId`, but it previously accepted any `customerId` without verifying that the customer belonged to the selected shop.

Remediation:
- Before checking availability or creating a reservation, the service now looks up the customer by both `customerId` and active `shopId`.
- A missing or cross-shop customer is rejected with a typed forbidden error.
- A regression test verifies the exact tenant predicate and confirms no reservation is created after denial.

**Verification:** CI run [#51431474404](https://github.com/Ayob1371/shop-monorepo/actions/runs/51431474404) completed successfully on commit `1b2919da72779ed1d45aabcf222259e6894e70a4`. Migration replay, drift check, Prisma generation, typecheck, and all configured unit tests passed.

**Newly confirmed schema blocker:** the current Prisma schema has no restaurant-table model. `Reservation.tableId` is a plain scalar without a relation or foreign key, and `Reservation.customerId` is also not a Prisma relation. The service now validates customer ownership, but it cannot prove that the supplied table ID exists or belongs to the selected shop. A tenant-owned restaurant-table model and a safe migration/backfill plan are required before reservation workflows can be considered production-ready. The no-show worker and reservation lifecycle also remain in the broader worker audit.


## 22. Shift opening authorization

The orders router previously allowed any authenticated user with an active shop context to open a cashier shift. This included tenant roles such as support, kitchen, waiter, and inventory staff that should not automatically operate the cash drawer.

Remediation:
- Added the dedicated `SHIFT_OPEN` permission to the Prisma enum through an additive migration.
- Granted it to `CASHIER` and `MANAGER`; shop `ADMIN` and platform `SUPER_ADMIN` inherit it via `ALL_PERMISSIONS`.
- Changed the `openShift` endpoint to use the auth module's permission-aware, tenant-bound procedure.
- Added role-matrix tests for allowed and denied roles.
- The route continues to require a resolved active shop before calling the service.

**Verification:** CI run [#51432054103](https://github.com/Ayob1371/shop-monorepo/actions/runs/51432054103) completed successfully on commit `9adacff980f2ba5583a3a24cd7e4ed1817e43e8b`. All migrations replayed on disposable PostgreSQL, the drift gate passed, Prisma Client generation and TypeScript succeeded, and the configured unit tests passed.

**Remaining orders limitation:** this is a narrow shift-opening guard, not a complete orders authorization model. Reservation table ownership is still unprovable until a tenant-owned table model is added, and all routes, services, and workers still require a complete call-site audit.


## 23. Inventory deduction permission and worker tenant boundaries

The inventory router previously used the core authentication-only `protectedProcedure` for both stock deduction and status lookup. The deduction route did not apply the inventory permission matrix or warehouse allow-list at the procedure boundary, and it did not verify that the supplied warehouse belonged to the active shop. The worker's recipe lookup also did not require the menu item itself to belong to the same shop.

Remediation:
- The inventory router now uses the auth module's permission-aware, tenant-bound procedure.
- Enqueuing stock deduction requires `INVENTORY_ADJUST` and checks the requested warehouse against the membership warehouse allow-list.
- The router also confirms the warehouse and referenced order belong to the active shop before queueing.
- Reading deduction status requires `INVENTORY_READ` and filters the order by active `shopId`.
- The worker-side service revalidates warehouse ownership before processing.
- Recipe lookup now requires the recipe's menu item and its ingredients to belong to the same shop.
- Cross-shop warehouse errors are treated as permanent business failures rather than retried system failures.
- Added unit tests for cross-shop warehouse rejection and menu-item/ingredient tenant predicates.
- Added the auth module workspace dependency and updated the lockfile.

**Verification:** CI run [#51432737637](https://github.com/Ayob1371/shop-monorepo/actions/runs/51432737637) completed successfully on commit `6f6fb0926cb5e98368ff332408bc55dca3d0d482`. Schema validation, all migration replays, drift detection, Prisma Client generation, TypeScript, and configured unit tests passed.

**Remaining inventory limitations:** the test suite validates the service predicates but does not start a real Redis/BullMQ worker or execute a full order-to-stock integration flow. Warehouse membership provisioning, worker retry/failure behavior, idempotency under duplicate jobs, and all inventory direct-query paths remain part of the full audit.


## 24. Analytics cross-tenant report isolation

The analytics router already required an active tenant and a read scope, but the shift-performance service explicitly queried shifts without `shopId`. Its comments acknowledged that it returned data across all tenants. Top-product analytics also treated `shopId` as optional and looked up product names without a tenant predicate.

Remediation:
- `getShiftPerformance` now requires `shopId` and filters both shifts and their included orders by that shop.
- The router passes the active shop to the service.
- `getTopProducts` now requires `shopId` rather than accepting an unscoped call.
- Order-item aggregation and product-name lookup both filter by the active shop.
- Added service tests asserting the tenant predicate on each query.

**Verification:** CI run [#51433296323](https://github.com/Ayob1371/shop-monorepo/actions/runs/51433296323) completed successfully on commit `0dd8751958e50d58d4196d9b53ff00fb0664d66f`. Prisma migration replay, schema drift check, client generation, typecheck, and unit tests all passed.

**Remaining analytics limitations:** the tests assert query construction but do not validate real multi-tenant datasets, large-data aggregation correctness, or report authorization against every role. Build/lint and two-tenant integration evidence remain open.


## 25. Catalog recipe tenant ownership

The catalog recipe service previously used unscoped variant lookups and accepted arbitrary ingredient IDs when replacing a recipe. A shop-scoped variant could therefore be linked to an ingredient owned by another shop. Direct product lookup also had a nullable-shop fallback that could become an unscoped query if called outside its router guard.

Remediation:
- Recipe variant reads and writes now fail closed without an active `shopId` and query variants by both ID and shop.
- Recipe writes verify every ingredient ID belongs to the same shop before deleting existing recipe rows or inserting replacements.
- Recipe reads reject legacy recipe rows that reference ingredients from another shop.
- Direct recipe-detail lookup now requires a shop and scopes through the recipe's menu item.
- Product creation and lookup fail closed without an active shop; product lookup no longer substitutes an undefined tenant filter.
- Added regression tests for cross-shop recipe variants, ingredient writes, and ingredient reads.

**Verification:** CI run [#51434116737](https://github.com/Ayob1371/shop-monorepo/actions/runs/51434116737) completed successfully on commit `a6c6a39ac28a964940d55c527aa7afe3cd9f58b2`, including typecheck and all configured unit tests.

## 26. Critical blocker — legacy Aram router

A static review of `server/aram/aramRouter.ts` (approximately 1,400 lines) found multiple high-risk paths that are not safe for a multi-tenant production release. No partial code patch was applied because the public customer, loyalty, coupon, support, staff, POS, and kitchen workflows require a coordinated tenancy and identity design.

Confirmed issues include:

- Its custom `requirePermission` checks a role matrix through `authedProcedure` rather than the tenant-bound permission procedure. `OPS_STAFF` and section gates also use authentication-only procedures.
- Public menu reads are not scoped to the host shop. Public dine-in order submission hardcodes `shopId: 'aram-main'` and selects the first kitchen warehouse globally.
- Public order status uses order ID alone; staff kitchen/POS reads and mutations use order ID alone and omit active `shopId` predicates.
- Shift opening/closing in this router does not consistently bind shifts to the active shop.
- Staff list, creation, password reset, update, deletion, customer listing, section access, account locking, activity, and login-audit queries operate on global users/logs rather than the active shop's memberships. The create endpoint currently accepts `SUPER_ADMIN` as a requested role.
- Public club status accepts a phone number and returns loyalty points, subscription details, and recent transactions without verifying possession of that phone number.
- Public loyalty earning trusts caller-supplied amount and order ID rather than verifying a paid order in the active shop.
- Public support ticket lookup/reply uses phone number or ticket ID without a verified customer session/token; this permits ticket-data exposure and unauthorized replies.
- Ratings, coupons, contest entries, and several related operations are not consistently scoped to the host shop. Coupon usage is also not atomically bounded against concurrent redemptions.

**Release decision:** this router is a **critical Phase 00 blocker**. It must not be considered tenant-safe or production-ready. Before enabling it for multiple restaurants, the router needs a coordinated redesign using `ctx.shop.id` for public host-bound operations, tenant-bound procedures for staff, explicit membership-scoped staff management, verified customer identity for private loyalty/support data, and shop-scoped reads/writes for orders, shifts, ratings, coupons, and inventory. The related data models must also be reviewed for tenant keys and constraints. A full endpoint matrix and two-tenant adversarial tests are required before this blocker can close.


## 27. Aram router — bounded operational tenant remediation

A bounded first remediation was applied to the Aram-specific router without claiming the entire plugin is fixed:

- Replaced its custom global-role permission check with the auth module's tenant-bound permission procedure.
- Changed staff/section operational gates to require tenant context.
- Public menu reads now use the host-resolved `ctx.shop.id`.
- Public dine-in order submission now derives `shopId` from the host, filters menu items and kitchen warehouse by that shop, and no longer writes the hardcoded `aram-main` tenant.
- Public order status and receipt lookup now filter by host shop.
- Kitchen and POS order lists, order transitions, payment, discount, finalization, and shift open/close now filter or write by the active shop.
- Aram inventory overview, movement, ingredient, and warehouse queries now use the active shop; the `aram-main` fallback was removed from stock writes.
- Menu-name lookups are tenant-filtered.

**Verification:** CI run [#51434669404](https://github.com/Ayob1371/shop-monorepo/actions/runs/51434669404) completed successfully on commit `fb2b9c5012f67ca310627e281eb419c6fc339715`. Schema validation, migration replay, drift, Prisma generation, typecheck, and unit tests passed.

**Critical blocker remains open:** the Aram router still contains globally scoped staff-management queries and customer features. In particular, club status/loyalty earning, public support ticket lookup/replies, ratings, coupons/contest entries, site settings/courtyard configuration, pulse counts, and staff management are not fully shop-scoped or protected by verified customer identity. Several underlying models (`Rating`, `Coupon`, `ContestEntry`, `SupportTicket`, `SiteSetting`, `CourtyardSpace`) lack tenant keys. The staff-create path still accepts a `SUPER_ADMIN` role and does not provision a shop membership. The router must remain a critical Phase 00 blocker until its data model, identity verification, and every endpoint are redesigned and covered by two-tenant adversarial tests.
