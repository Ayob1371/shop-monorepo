# ECC Adoption Blueprint for shop-monorepo

**Status:** Proposal / repository assessment  
**Target:** `Ayob1371/shop-monorepo`  
**Base branch:** `main`  
**Scope:** Engineering workflow and AI-agent governance only. This document does not authorize application behavior, schema, or production-data changes.

## 1. Repository facts verified from main

The repository README describes the product as the restaurant operations and commerce system for the traditional restaurant «آرام». Its current documented stack and configuration include:

- Next.js 16.3.1 App Router, React 19, TypeScript, Tailwind CSS 4, Framer Motion.
- tRPC 11, Prisma 6, PostgreSQL, BullMQ and Redis.
- pnpm workspaces with `apps/*`, `packages/*`, and `modules/*`.
- Root application areas for customer ordering, QR/table ordering, cart, order tracking, reservations, customer club, support, receipts/printing, POS, kitchen, shifts, inventory, staff and administration.
- Domain areas visible in the Prisma schema include orders, reservations, shifts, authentication, catalog, inventory, recipes, accounting ledger, and purchasing.
- Root `AGENTS.md` currently contains Next.js-generated agent guidance. `CLAUDE.md` imports it with `@AGENTS.md`.
- Current GitHub Actions CI installs with frozen pnpm lockfile, generates Prisma Client, runs TypeScript checking and Vitest. The workflow does not currently run a production build or a dedicated security scan.

These are observations from the current `main` branch, not assumptions from earlier project summaries. Re-check them before any implementation task because the repository can change.

## 1.1 Initial tooling audit (verified from `main`)

The following repository-level tooling details were checked after the initial assessment:

- Root scripts expose `build: next build`, `lint: next lint`, `test: vitest run`, and `dev`; there is no dedicated root `typecheck` script.
- The current CI invokes TypeScript directly with `pnpm exec tsc --noEmit`, generates Prisma Client, and runs Vitest. It does not invoke the root lint or build scripts.
- Vitest is configured for Node and includes only `modules/**/__tests__/**/*.test.ts`.
- An ESLint flat config exists at the root and composes Next.js Core Web Vitals and TypeScript presets.
- No root `prettier.config.js` was found at the checked path. This is not proof that no formatting convention exists elsewhere; inspect editor settings and repository guidance before choosing a formatter.
- The workspace is declared in both the root package manifest and `pnpm-workspace.yaml`; CI pins pnpm 10 and Node.js 22.
- The root `lint` script points to `next lint`. Because this project uses Next.js 16, verify that command against the installed CLI before treating lint as a working quality gate; do not silently replace it during ECC setup.

These are static configuration observations. They do not establish that build, lint, or all tests currently pass. Execute the commands in CI or a controlled development environment before marking them green.

## 1.2 Extended Phase 0 audit (verified from the ECC branch)

A second repository pass inspected the recursive file tree, representative module manifests, the existing order test suite, Prisma migrations, README onboarding guidance, and the CI run associated with the current ECC branch head.

- The repository contains one discovered Vitest suite: `modules/orders/src/__tests__/orders.test.ts`. It covers selected order/shift/reservation validation and security cases. The file begins with `// @ts-nocheck`, so its assertions are useful but it should not be treated as evidence of broad typed test coverage.
- The configured Vitest include pattern is narrower than a general monorepo test convention: it discovers only `modules/**/__tests__/**/*.test.ts`. The current tree search found that one suite under that pattern.
- Prisma migrations are present. The inspected migration set contains an initial migration and a reservation-overlap exclusion constraint migration; schema changes must continue to use reviewed migration files rather than relying on `db push` as a production change process.
- Representative module manifests (orders and inventory) expose local `type-check` scripts, while the database package exposes Prisma generate/migrate and type-check scripts. Root CI currently typechecks the repository directly rather than invoking every workspace package script independently.
- The only workflow file currently present under `.github/workflows` is `ci.yml`. No repository-level formatter config, Dependabot config, CodeQL workflow, or dedicated secret/dependency scanning workflow was found in the recursive tree checked for this audit. This is a bounded repository-tree observation, not a claim about external GitHub account settings.
- Root `README.md` currently documents a fixed demo administrator login. Treat that as a security-sensitive onboarding issue: do not copy the credential into agent instructions, examples, prompts, or test fixtures; before any public/production use, replace the fixed credential flow with a safe, environment-specific bootstrap process and verify whether the documented account/password remains valid. This ECC audit records the finding but does not change authentication or seed behavior.
- GitHub Actions run **#537** for the current branch commit completed successfully. Its only job, `typecheck + test`, completed dependency installation, Prisma Client generation, TypeScript checking, and Vitest successfully. This is a real CI result for those checks only; it does not establish that build, lint, formatting, security scanning, migration deployment, or runtime behavior pass.

### Phase 0 evidence and remaining gaps

| Area | Evidence | Status |
|---|---|---|
| Product / stack / module map | README and repository tree inspected | Complete (static) |
| Agent guidance | `AGENTS.md` and `CLAUDE.md` inspected; generated Next.js block preserved | Complete |
| Scripts / workspace / lockfile | Root and representative workspace manifests inspected | Complete (static) |
| Tests | Vitest config and sole discovered suite inspected | Partial; coverage and quality need expansion |
| Lint / formatting | ESLint config found; root lint command needs Next.js 16 runtime verification; no formatter config found | Partial |
| Database migrations | Two migrations and migration lock found | Partial; migration SQL review and clean-database replay not executed |
| Security / secrets automation | No dedicated repository workflow/config found; README bootstrap credential concern recorded | Gap |
| Runtime verification | CI #537 typecheck + test succeeded | Partial; build/lint/security/runtime not covered |

Phase 0 is therefore **not yet 100% complete**. The static inventory is substantially complete, but runtime verification, broader test coverage review, migration replay validation, and the security/quality-gate decision remain open.

## 2. Adoption principles

1. **Keep ECC selective.** Do not install or copy its entire catalog of agents and skills. Load only capabilities relevant to this repository and the current task.
2. **Harness-neutral project policy.** Store durable project rules in repository documentation that can be consumed by more than one coding assistant. Add harness-specific adapters only where necessary.
3. **No blind code changes.** Every task starts with repository inspection and a written plan; implementation follows tests and explicit acceptance criteria.
4. **Preserve Next.js-generated instructions.** Do not replace or delete the generated block in root `AGENTS.md`.
5. **Protect the existing product and data.** No production database access, destructive migrations, secret exposure, or live deployment as part of an ordinary coding task.
6. **Branch and PR workflow.** Work on an isolated branch, run verification, summarize changed files and risks, then open a PR. Do not push implementation directly to `main`.
7. **Human approval for consequential operations.** Hooks may run safe local checks automatically; they must not auto-merge, deploy, alter production data, rotate credentials, or perform destructive operations.

## 3. ECC capability mapping

| ECC capability | Repository-specific use | Adoption |
|---|---|---|
| Planning / architecture agents | Break work into bounded tasks, inspect dependencies, record decisions | Adopt |
| TypeScript / Next.js skills | Follow installed Next.js 16 documentation and existing App Router patterns | Adopt selectively |
| Prisma / database skills | Review schema relations, tenant scoping, migrations, Decimal handling and transaction boundaries | Adopt |
| TDD / test skills | Add or update Vitest tests before behavior changes; run typecheck and tests | Adopt |
| Code review agents | Independent review for correctness, regressions, authorization and data isolation | Adopt |
| Security skills / AgentShield | Audit agent instructions, hooks, MCP configuration, permissions and secrets; separately review application security | Adopt with explicit review |
| Memory / continuous learning | Persist decisions, domain invariants, known pitfalls and reusable workflows in versioned docs | Adopt selectively |
| Hooks | Run deterministic, fast, non-destructive checks at appropriate lifecycle points | Later phase |
| Parallel agents / worktrees | Use only for independent tasks with non-overlapping files and clear integration ownership | Limited |
| Unrelated language / platform skills | Skills for stacks not used in this repository | Do not install |

## 4. Project-specific agent roles

Start with a small role set. These are responsibilities, not a requirement to run multiple agents on every task.

- **Project planner / architect:** scopes work, reads relevant docs and code, checks module boundaries, records decisions.
- **Next.js / frontend specialist:** App Router, React, Tailwind, accessibility, responsive UI and existing design conventions.
- **Backend / API specialist:** tRPC procedures, validation, authorization and service boundaries.
- **Database specialist:** Prisma schema, PostgreSQL constraints, transactions, indexes, migrations and tenant isolation.
- **Restaurant-domain specialist:** order lifecycle, POS, table/QR service, reservations, kitchen workflow, shifts, inventory, recipes, purchasing and receipts.
- **Test / quality specialist:** Vitest, type checking, regression coverage and CI.
- **Security reviewer:** authentication, authorization, input validation, secrets, audit logging and cross-shop data access.
- **Independent code reviewer:** reviews the final diff from a fresh context and does not assume the implementation is correct.

For small changes, combine roles rather than spawning all of them.

## 5. Domain invariants that agents must respect

These are review prompts, not claims that the current implementation already satisfies them:

- Every shop-scoped read and write must enforce the authenticated user's authorized shop scope. Never infer a shop by selecting the first available record.
- Order, payment, stock movement, shift cash, and ledger changes must be transactionally consistent where the domain requires it.
- Replayed jobs, webhooks, retries, or duplicate requests must not create duplicate financial or inventory effects; use idempotency where appropriate.
- Financial values must use exact decimal arithmetic and explicit currency/unit conventions; do not use floating-point arithmetic for money.
- Posted accounting records must have auditable correction/reversal behavior rather than silent mutation.
- Inventory consumption must be traceable to its source operation and recipe/version assumptions.
- Role checks must be enforced server-side, not only by hiding UI elements.
- Receipt printing and external device access must fail safely and provide a usable fallback.
- Any schema change must include migration and compatibility analysis; do not assume test data is production data.

## 6. Standard engineering loop

For every non-trivial task:

1. **Inspect:** read the relevant project instructions, module code, schema, tests, and current git diff.
2. **Plan:** state scope, files likely to change, invariants, risks, and acceptance criteria.
3. **Test first:** add or update the smallest meaningful regression test.
4. **Implement:** make the smallest coherent change; avoid unrelated refactors.
5. **Verify:** run relevant tests, `pnpm exec tsc --noEmit`, Prisma validation/generation when schema changes, and the repository CI-equivalent checks.
6. **Review independently:** inspect the diff for authorization, tenant isolation, transaction safety, data loss, performance and UX regressions.
7. **Document:** update the relevant domain or decision record when behavior, architecture, or operational assumptions change.
8. **Report:** list changed files, commands and results, known limitations, and the PR link. Never report a check as passed unless it actually ran successfully.

## 7. Rollout phases

### Phase 0 — Baseline audit
- [x] Read current README, package scripts, workspace configuration, root agent instructions, CI workflow and Prisma schema.
- [x] Identify the product's actual current domain and stack.
- [x] Record ECC adoption principles and repository-specific mapping.
- [x] Inspect the repository tree, current test convention, lint configuration, formatting/security workflow files, and existing Prisma migration inventory.
- [ ] Verify lint/build behavior in the actual Node 22 + pnpm 10 environment; CI currently covers typecheck and tests only.
- [ ] Review test coverage and migration replay against a disposable clean database.
- [ ] Decide and remediate the fixed demo-admin bootstrap credential before public/production onboarding.

### Phase 1 — Durable project instructions
- [ ] Extend repository guidance without removing the Next.js-generated block.
- [ ] Define task intake, acceptance criteria, safe command policy and completion report.
- [ ] Define architecture and domain documentation locations.

### Phase 2 — Selective skills and role definitions
- [ ] Select only applicable ECC skills for this stack.
- [ ] Define concise project roles and their boundaries.
- [ ] Add restaurant-domain and accounting-specific checklists.

### Phase 3 — Safe automation
- [ ] Introduce only deterministic local hooks.
- [ ] Start with formatting / focused tests / type checking where supported.
- [ ] Avoid slow or duplicative checks on every keystroke.
- [ ] Audit every hook and permission before enabling it.

### Phase 4 — CI and quality gates
- [ ] Verify current scripts and lockfile behavior.
- [ ] Evaluate build, Prisma validation, lint, dependency and secret scanning gates.
- [ ] Add gates incrementally only after they are reproducible locally.

### Phase 5 — Pilot and measure
- [ ] Pilot ECC on one bounded, low-risk task.
- [ ] Compare defect rate, review findings, test coverage, time and token/context overhead.
- [ ] Keep only components that measurably improve reliability or delivery.

## 8. Out of scope until separately planned

- Rewriting the application architecture.
- Changing the Prisma schema or applying migrations.
- Installing every ECC agent, skill, hook or MCP server.
- Enabling autonomous production deployments or database writes.
- Merging this adoption work into `main` without review.

## 9. Definition of done

ECC is considered successfully adapted only when the repository has clear durable instructions, a small relevant capability set, safe verification automation, documented domain invariants, and a repeatable task-to-PR workflow that improves quality without making development slower or more fragmented.
