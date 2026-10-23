'use client';

import { useEffect, useSyncExternalStore } from 'react';
import {
  fetchSessionUser,
  login as loginRequest,
  logout as logoutRequest,
  register as registerRequest,
  type SessionUser,
} from '../data/authApi';

export type SessionStatus = 'checking' | 'authenticated' | 'guest';

/**
 * Discriminated union, not a wide interface — `status === 'authenticated'`
 * is what makes `user` non-null, and TypeScript now knows it too.
 * (CI run #1: TS2322 in AuthPanel taught us this.)
 */
export type SessionState =
  | { status: 'checking'; user: null }
  | { status: 'authenticated'; user: SessionUser }
  | { status: 'guest'; user: null };

const SERVER_SNAPSHOT: SessionState = { status: 'checking', user: null };

let state: SessionState = SERVER_SNAPSHOT;
let bootstrapped = false;
const listeners = new Set<() => void>();

function setState(next: SessionState): void {
  state = next;
  syncRoleCookie(next);
  for (const listener of listeners) listener();
}

/**
 * Keeps the lightweight `aram_role` cookie in lockstep with the session.
 * The token itself lives in localStorage, invisible to the edge — this
 * cookie is what middleware.ts reads to keep staff surfaces closed to the
 * general public. Cleared on guest, refreshed on every authenticated
 * state change (bootstrap, login, role change).
 */
function syncRoleCookie(next: SessionState): void {
  if (typeof document === 'undefined') return;
  if (next.status === 'authenticated') {
    document.cookie = `aram_role=${encodeURIComponent(next.user.role)}; path=/; max-age=604800; samesite=lax`;
  } else {
    document.cookie = 'aram_role=; path=/; max-age=0; samesite=lax';
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getState(): SessionState {
  return state;
}

/**
 * Resolves the initial session exactly once per app lifetime:
 * no token → guest; stored token → validated via auth.me.
 * A transient network failure during bootstrap lands on guest — the
 * login form is the recovery path for every failure mode.
 */
async function bootstrap(): Promise<void> {
  if (bootstrapped) return;
  bootstrapped = true;

  const user = await fetchSessionUser().catch(() => null);
  setState(
    user === null
      ? { status: 'guest', user: null }
      : { status: 'authenticated', user },
  );
}

/** Credential flow: persist token → hydrate the full session user → announce. */
export async function login(mobile: string, password: string): Promise<void> {
  await loginRequest(mobile, password);
  const user = await fetchSessionUser();
  if (user === null) {
    throw new Error('Session could not be established after login.');
  }
  setState({ status: 'authenticated', user });
}

/** Registration = auto-login: same hydration path as login(). */
export async function register(input: {
  name: string;
  mobile: string;
  password: string;
}): Promise<void> {
  await registerRequest(input);
  const user = await fetchSessionUser();
  if (user === null) {
    throw new Error('Session could not be established after registration.');
  }
  setState({ status: 'authenticated', user });
}

/** Exits to guest state after the (best-effort) server-side revoke. */
export async function logout(): Promise<void> {
  await logoutRequest();
  setState({ status: 'guest', user: null });
}

export function useSession(): SessionState {
  useEffect(() => {
    void bootstrap();
  }, []);

  return useSyncExternalStore(subscribe, getState, () => SERVER_SNAPSHOT);
}
