# Local Runtime PoC — Step 01: Explicit Inventory Worker Lifecycle

**Branch:** `docs/accounting-phase-1-audit`  
**Implementation commit:** `2bef25cfe217f1b718d73c70c179bb595d226354`  
**Status:** Code change committed; CI and runtime behavior not yet verified.

## Change delivered

The inventory queue and worker no longer create Redis connections merely because the API router imports the inventory module.

### Files changed

- `modules/inventory/queue.ts`
  - Replaced module-level Redis and BullMQ instances with `getRedisConnection()` and `getInventoryQueue()`.
  - Redis connection and Queue are created lazily when a worker starts or an inventory job is actually enqueued.
  - Added a resource-close helper for orderly shutdown scenarios.
- `modules/inventory/router.ts`
  - The enqueue mutation now calls `getInventoryQueue()` only after validating the authenticated shop and order.
  - Read-only inventory status requests do not initialize Redis.
- `modules/inventory/worker.ts`
  - Removed the unconditional `startInventoryWorker()` call at the bottom of the module.
  - Exporting/importing worker implementation no longer starts a background process.
  - Added an explicit worker error listener.
- `modules/inventory/worker-entry.ts`
  - New executable entrypoint starts the worker intentionally.
  - Handles SIGINT/SIGTERM and closes the worker, Redis connection, and Prisma client.
- Root `package.json`
  - Development command now runs `next dev` and the explicit `dev:inventory-worker` process.
  - Added `dev:inventory-worker` for independent worker development.

## Expected behavior after verification

- Importing `server/router.ts` should no longer open a Redis connection.
- Starting the API alone should not start the inventory worker.
- Calling `inventory.enqueueOrderDeduction` still requires Redis and will initialize the queue lazily.
- The development command continues to start both web and worker processes, but as explicitly separate processes.

## Important limitations

This change is **not** an offline inventory implementation and does not make Redis optional for inventory deduction. If Redis is unavailable, enqueueing a deduction still fails; this change only removes the eager connection side effect.

The existing inventory workflow still publishes directly to BullMQ after a separate database lookup. It is not atomically coupled to the order mutation and is not a transactional outbox. Do not treat it as a durable cloud/edge synchronization mechanism.

The root production `start` script still starts only `next start`. A production worker packaging/supervision strategy remains to be designed and verified separately; this commit does not silently change production startup behavior.

## Verification still required

- CI: install, Prisma generation, typecheck, unit tests, and build.
- Import test: importing the API router with Redis stopped must not attempt a Redis connection.
- Worker lifecycle test: explicit worker entrypoint starts and handles SIGTERM cleanly.
- Integration test: with local PostgreSQL and Redis running, enqueue and process a test inventory deduction.
- Regression test: the existing development command starts web and worker without duplicate worker instances.

## Next implementation step

Add an application readiness/health endpoint that reports application, PostgreSQL, and Redis status independently, without making Redis a prerequisite for starting the API process. Then add a local-runtime smoke-test profile. Durable PostgreSQL outbox work should follow as a separate schema and transaction design.
