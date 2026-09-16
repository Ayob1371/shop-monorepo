/**
 * The ONLY file in the auth module allowed to touch the transport layer.
 * Pure transport facts: no React, no UI state. Errors propagate raw —
 * components normalize them via shared's normalizeError.
 */
import { tokenStore, trpcClient, type RouterOutputs } from '@api';

/** Full session user shape — inferred from the frozen backend's auth.me. */
export type SessionUser = RouterOutputs['auth']['me'];

/** Login payload — note it lacks `name` (backend contract), so a fresh
 *  auth.me always follows a successful login to hydrate the session. */
export type LoginResult = RouterOutputs['auth']['login'];

/** Exchanges credentials for a token; persists the token on success. */
export async function login(email: string, password: string): Promise<LoginResult> {
  const result = await trpcClient.auth.login.mutate({ email, password });
  tokenStore.set(result.token);
  return result;
}

/** Revokes the server session; the local token is cleared even if the
 *  network call fails — being logged out locally is always safe. */
export async function logout(): Promise<void> {
  try {
    await trpcClient.auth.logout.mutate();
  } finally {
    tokenStore.clear();
  }
}

/**
 * Loads the session user for the stored token.
 * Returns null when there is no token, or the token is expired/revoked —
 * UNAUTHORIZED is an expected outcome here, modeled as null, not an error.
 * Any other failure (e.g. network) propagates to the caller.
 */
export async function fetchSessionUser(): Promise<SessionUser | null> {
  if (tokenStore.get() === null) return null;

  try {
    return await trpcClient.auth.me.query();
  } catch (error) {
    if (isUnauthorizedError(error)) {
      tokenStore.clear();
      return null;
    }
    throw error;
  }
}

function isUnauthorizedError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const data = (error as { data?: unknown }).data;
  if (typeof data !== 'object' || data === null) return false;
  return (data as { code?: unknown }).code === 'UNAUTHORIZED';
}
