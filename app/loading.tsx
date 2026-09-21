'use client';

import { Spinner } from '@ui';

/**
 * Root-segment loading shell: Next shows it during navigation for every
 * route that has no local loading.tsx (a local file overrides this one).
 * Dormant until melt day, when pages start awaiting real tRPC data.
 *
 * 'use client' on purpose: this file pulls the @ui door, which
 * transitively carries the lang store (useSyncExternalStore) — the
 * bundler rejects a Server-Component import of that door. A pure
 * spinner loses nothing by rendering client-side.
 */
export default function Loading() {
  return (
    <div className="grid min-h-dvh place-items-center" role="status">
      <span className="sr-only">در حال بارگذاری…</span>
      <Spinner />
    </div>
  );
}
