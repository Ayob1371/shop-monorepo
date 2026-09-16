// Public door of the transport layer — feature modules import from here ONLY.
import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@/server/router';

export { trpc, trpcClient, tokenStore } from './Provider';

/**
 * Inferred procedure outputs — keeps frontend types in lockstep with the
 * frozen backend baseline. If the backend contract changes, tsc flags it here.
 */
export type RouterOutputs = inferRouterOutputs<AppRouter>;
