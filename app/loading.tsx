import { Spinner } from '@ui';

/**
 * Root-segment loading shell: Next shows it during navigation for every
 * route that has no local loading.tsx (a local file overrides this one).
 * Dormant today — all module data is mock and renders instantly — but it
 * comes alive on melt day, when pages start awaiting real tRPC data.
 */
export default function Loading() {
  return (
    <div className="grid min-h-dvh place-items-center" role="status">
      <span className="sr-only">در حال بارگذاری…</span>
      <Spinner />
    </div>
  );
}
