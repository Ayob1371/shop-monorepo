'use client';

import { useEffect, useSyncExternalStore } from 'react';
import {
  fetchSessionUser,
  login as loginRequest,
  logout as logoutRequest,
  type SessionUser,
} from '../data/authApi';

export type SessionStatus = 'checking' | 'authenticated' | 'guest';

export interface SessionState {
  status: SessionStatus;
  user: SessionUser | null;
}

const SERVER_SNAPSHOT: SessionState = { status: 'checking', user: null };

let state: SessionState = SERVER_SNAPSHOT;
let bootstrapped = false;
const listeners = new Set<() => void>();

function setState(next: SessionState): void {
  state = next;
  for (const listener of listeners) listener();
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
  setState({ status: user === null ? 'guest' : 'authenticated', user });
}

/** Credential flow: persist token → hydrate the full session user → announce. */
export async function login(email: string, password: string): Promise<void> {
  await loginRequest(email, password);
  const user = await fetchSessionUser();
  if (user === null) {
    throw new Error('Session could not be established after login.');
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
