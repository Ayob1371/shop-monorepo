# Local Runtime PoC — Step 03: Local Dependency Stack

**Status:** Local PostgreSQL/Redis Compose profile and loopback-only app command are committed. This is a repeatable local dependency setup, not yet an offline-order acceptance test.

## Files

- `docker-compose.local-runtime.yml`: PostgreSQL 16 and Redis 7 with persistent named volumes.
- `.env.local-runtime.example`: local-only connection values; copy to the root `.env`.
- Root script `pnpm dev:local`: starts Next.js bound to `127.0.0.1` and the inventory worker as separate processes.

## Prerequisites

- Docker Engine with Docker Compose v2.
- Node.js 22 and pnpm 10 (matching the CI toolchain).
- Project dependencies installed with pnpm.

## Start

From the repository root:

```bash
cp .env.local-runtime.example .env
docker compose -f docker-compose.local-runtime.yml up -d --wait
pnpm install --frozen-lockfile
pnpm exec prisma generate --schema=packages/database/prisma/schema.prisma
pnpm exec prisma migrate deploy --schema=packages/database/prisma/schema.prisma
pnpm dev:local
```

In another terminal, check readiness:

```bash
curl -i http://127.0.0.1:3000/api/health
```

Expected healthy result: HTTP 200 with both `database` and `redis` set to `ok`.

## Local service boundaries

- PostgreSQL is published only on host loopback port `54329`.
- Redis is published only on host loopback port `6389`.
- The app's local development HTTP listener is bound to `127.0.0.1`, not the LAN.
- PostgreSQL and Redis data use named Docker volumes and survive `docker compose down`.
- Redis enables AOF persistence with `appendfsync everysec`; this is a development profile, not a durability guarantee for financial or inventory events.
- The sample credentials and JWT secret are for local development only. Never reuse them for a shared, exposed, or production deployment.

## Stop and reset

Stop the app with Ctrl+C, then:

```bash
docker compose -f docker-compose.local-runtime.yml down
```

This preserves the named data volumes. To intentionally erase all local database and Redis data:

```bash
docker compose -f docker-compose.local-runtime.yml down -v
```

The `down -v` command is destructive and must not be used if local data is needed.

## What this PoC proves — and does not prove

It provides a reproducible local PostgreSQL/Redis environment and a loopback-only app startup command. The health endpoint checks dependency reachability.

It does **not** yet prove:
- that a real authenticated restaurant order can be created while WAN is disconnected;
- that order, payment, stock deduction, and ledger effects are durable and recover correctly after a crash;
- that Redis queue publication is atomic with PostgreSQL business writes;
- that an Edge node can synchronize with Cloud after reconnection;
- that the application is packaged as an installer or supervised production service.

The next acceptance test must create a real order using local application data, stop WAN access while keeping loopback services available, verify the order and its dependent business state, restart app/worker, and verify persistence and idempotency. Do not describe the product as offline-capable until that test passes.
