# Local Runtime PoC — Step 02: Dependency Readiness Endpoint

**Branch:** `docs/accounting-phase-1-audit`  
**Implementation commit:** `cf946d619971c9cd6268b62d8d5bb9ad9608e655`  
**Status:** Endpoint committed; CI #146 passed for the preceding commit. Automated route coverage has now been added in `modules/runtime/__tests__/health.test.ts`; the new test commit still requires its own CI run. Live service checks remain outstanding.

## Endpoint

Added `GET /api/health` in `app/api/health/route.ts`.

It checks dependencies independently:

- PostgreSQL: executes `SELECT 1` through the shared Prisma client.
- Redis: creates a short-lived probe connection, performs `PING`, and disconnects.
- The Redis probe does not call `getInventoryQueue()`, create a BullMQ Queue, or start the inventory Worker.

## Response contract

- HTTP 200 and `status: "ok"` only when both dependencies respond successfully.
- HTTP 503 and `status: "degraded"` when either dependency is unavailable.
- The response identifies `database` and `redis` separately as `ok` or `unavailable`.
- Internal exception text, credentials, hostnames, and connection URLs are not returned.

Example healthy response:

```json
{
  "status": "ok",
  "checkedAt": "2026-12-14T12:00:00.000Z",
  "dependencies": {
    "database": "ok",
    "redis": "ok"
  }
}
```

## Design notes and limitations

This is a readiness/dependency endpoint, not a complete liveness and monitoring system. It intentionally treats Redis as required for full readiness because the current inventory enqueue workflow still depends on Redis. Other API routes may continue serving requests when Redis is unavailable, but inventory deduction enqueueing will fail.

The endpoint does not prove that a database is local, that the WAN is disconnected, that the app can complete an order offline, or that queued work is durable. Those require the local runtime smoke test and the later PostgreSQL outbox phase.

## Verification still required

- [x] CI #146: typecheck, Prisma generation/migration, and existing unit tests passed on commit `5d3019d`.
- [x] Added automated route tests for healthy dependencies, PostgreSQL failure, Redis connection failure, sanitized error output, and Redis probe cleanup.
- [ ] CI verification of the new route tests and live service checks.
- Test with PostgreSQL and Redis both available.
- Test with PostgreSQL available and Redis stopped: response must be 503 with database `ok` and Redis `unavailable`.
- Test with Redis available and PostgreSQL stopped: response must be 503 with Redis `ok` and database `unavailable`.
- Confirm repeated health probes do not leave persistent Redis connections.

## Next step

Automated route tests with mocked dependencies are now committed. Next, verify them in CI, then create a repeatable local smoke-test profile that starts PostgreSQL and Redis and validates persistence across an app restart.
