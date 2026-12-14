# Local Runtime Implementation Audit

**Branch:** `docs/accounting-phase-1-audit`  
**Audited commit:** `8ff8eef44b72ed32e90b53e5a80f386bf015441e`  
**Status:** Read-only code audit; no runtime or database implementation changed.

## Executive summary

The repository has a viable starting point for a local deployment: the Next.js request handler and Prisma data layer are in the same application, and the Prisma datasource is PostgreSQL. However, the current application is **not yet an offline-first runtime**. Import-time Redis construction, a BullMQ-backed inventory workflow, database-backed session validation, and the absence of an installer/service lifecycle mean that simply running the web app beside PostgreSQL is not sufficient.

The next safe step is a narrowly scoped local-runtime proof of concept (PoC), followed by replacement of business-critical queue durability with a PostgreSQL transactional outbox. Do not add production sync tables or accounting migrations as part of the initial runtime PoC.

## Findings from the current code

### 1. Application startup and HTTP entrypoint

- Root `package.json` starts `next dev` and `tsx watch modules/inventory/worker.ts` together in the development script.
- The production scripts are `next build` and `next start`; there is no documented service manager, local installer, health-check command, or managed worker startup.
- The tRPC Fetch handler is `app/api/trpc/[trpc]/route.ts`; it imports the shared `appRouter` and calls `createContext` for requests.
- `server/router.ts` imports `inventoryRouter`, which imports `modules/inventory/queue.ts`. Therefore the Redis queue module is part of the application module graph, not an optional worker-only dependency.

### 2. PostgreSQL and Prisma

- `packages/database/prisma/schema.prisma` declares PostgreSQL and reads `DATABASE_URL`.
- `packages/database/src/client.ts` constructs a shared PrismaClient at module load.
- `createContext` performs shop-domain resolution and, for authenticated requests, reads Session and User records from PostgreSQL. This is compatible with an offline local deployment only when the local PostgreSQL instance is running and the required tenant/user/session data is present locally.
- No root `.env.example` or Docker Compose file was found in the audited tree. Setup requirements are therefore not yet packaged as a repeatable local installation.

### 3. Redis and inventory queue are startup/runtime dependencies

- `modules/inventory/queue.ts` creates an IORedis connection and a BullMQ Queue at module load. Its default URL is local Redis at `127.0.0.1:6379`.
- `modules/inventory/router.ts` imports that queue and enqueues inventory deduction jobs.
- `modules/inventory/worker.ts` starts a BullMQ Worker and performs stock deduction in a PostgreSQL transaction.
- Because `server/router.ts` imports `inventoryRouter`, Redis is currently coupled to the web application's module graph. A local deployment must either provide local Redis for compatibility or first decouple queue initialization from router import/startup.
- BullMQ/Redis must not become the sole durable source of business events for offline sync. A PostgreSQL outbox should be committed in the same transaction as each business mutation; Redis may remain an optional delivery/processing accelerator.

### 4. Existing domain events are not a transactional outbox

- The current `DomainEvent` model contains only `id`, `eventName`, `payload`, and `timestamp`.
- `OrderService.finalizeOrder` writes an `ORDER_FINALIZED` DomainEvent in the same transaction as the order status update. This is useful audit/domain-event groundwork, but there is no delivery state, stable aggregate version, node identity, retry/lease metadata, destination acknowledgement, or consumer inbox/idempotency record.
- Inventory deduction is separately enqueued through BullMQ after an order lookup. The enqueue is not atomically committed with the business mutation. A process failure between database commit and queue publication can therefore leave work unscheduled.
- Do not reinterpret the existing DomainEvent table as an outbox without a deliberate schema and migration design.

### 5. Authentication and offline operation

- JWT verification is followed by live Session and User reads from the configured PostgreSQL database.
- For Solo/LAN/Edge operation, these reads can work offline only if authentication state is served by the local database. A cloud-only identity/session authority would break login/session validation during WAN loss.
- The current middleware cookie is a route-surface convenience, not the authoritative security check. Actual tRPC authorization still depends on the request context and database-backed session validation.
- Offline credential/session policy, revocation delay, device identity, and local permission-cache expiry require an explicit threat model before production rollout.

## Deployment implications

| Profile | Current feasibility | Missing work |
|---|---|---|
| Solo / single device | Not ready | Local PostgreSQL lifecycle, local Redis compatibility or queue decoupling, installer, backup/restore, health checks |
| LAN / on-premises | Not ready | Same local services on a LAN host, client configuration, LAN security, service supervision |
| Cloud-only | Closest to current web model | Production service/worker lifecycle and operational hardening; this profile is not offline-capable |
| Cloud + Local Edge | Not ready | Local PostgreSQL authority, durable outbox/inbox, sync worker, node identity, conflict/ownership policy, WAN-loss tests |

## Recommended implementation sequence

### Phase A — Local runtime PoC (no production schema changes)

1. Add a documented, reproducible local development/runtime profile with explicit PostgreSQL and Redis prerequisites.
2. Add a health/readiness check that separately reports application, PostgreSQL, and Redis availability.
3. Run the app and inventory worker as independently supervised processes; avoid starting a worker as an incidental side effect of importing a module.
4. Prove a local order read/write against local PostgreSQL with WAN disconnected, then restart the app and verify persistence.
5. Record the exact tested commands, supported OS assumptions, and failure behavior.

This first PoC may use local Redis to preserve the existing inventory workflow. It must not claim that sync is durable or that Edge synchronization is implemented.

### Phase B — Durable business work

1. Design an explicit PostgreSQL outbox with tenant, branch, installation/node, aggregate identity/version, event type, payload version, idempotency key, attempts, lease/next-attempt metadata, and delivery state.
2. Insert outbox records in the same database transaction as the business mutation.
3. Add an inbox with a unique event identity at each consumer and acknowledge only after the consumer transaction commits.
4. Move critical inventory deduction scheduling from direct queue publication to outbox-driven dispatch; Redis/BullMQ can remain a worker transport, not the source of truth.
5. Add crash-window, duplicate-delivery, lost-ACK, retry, and restart tests.

### Phase C — Edge sync

Implement only after the local runtime and durable work phases pass. Define one authoritative writer per branch for the MVP, data ownership, Cloud-to-Edge order handoff semantics, financial posting authority, and conflict behavior before writing synchronization migrations.

## Acceptance criteria for the first PoC

- The app starts against a local PostgreSQL instance without requiring a WAN connection.
- A local authenticated request can resolve a user/session using local data.
- A test order can be persisted and read back after an application restart.
- The existing inventory path either runs against explicitly local Redis or is clearly disabled with a safe, visible status; it must not silently lose work.
- Health checks distinguish app, database, and queue failures.
- No production accounting, ledger, or sync schema is changed by this PoC.
- Documentation clearly distinguishes tested PoC behavior from production and Edge-sync capabilities.

## Explicit non-goals

- No claim of active-active multi-master replication.
- No cloud-only offline guarantee.
- No direct database access from browser clients.
- No last-write-wins handling for money, stock, payments, or ledger entries.
- No conversion of legacy monetary values or assumptions about historical units.
