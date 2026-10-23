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

/**
 * Normalizes any mobile typing (Persian/Arabic digits, +98, spaces) to the
 * canonical 11-digit form BEFORE it hits the wire — the keyboard is numeric
 * but users paste anything.
 */
export function normalizeMobileInput(raw: string): string {
  return raw
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\D/g, '')
    .replace(/^98(?=9\d{9}$)/, '0')
    .replace(/^9(?=\d{9}$)/, '0')
    .slice(0, 11);
}

export const MOBILE_PATTERN = /^09\d{9}$/;

/** Exchanges mobile+password for a token; persists the token on success. */
export async function login(mobile: string, password: string): Promise<LoginResult> {
  const result = await trpcClient.auth.login.mutate({ mobile, password });
  tokenStore.set(result.token);
  return result;
}

/** Customer self-registration (loyalty club path) — auto-login on success. */
export async function register(input: {
  name: string;
  mobile: string;
  password: string;
}): Promise<LoginResult> {
  const result = await trpcClient.auth.register.mutate(input);
  tokenStore.set(result.token);
  return result;
}

/** Change own password — available to every signed-in role in its panel. */
export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  await trpcClient.auth.changePassword.mutate(input);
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
