'use client';

import { useEffect, useSyncExternalStore } from 'react';
import type { Locale } from './copy';

const STORAGE_KEY = 'shop_locale';
const SERVER_SNAPSHOT: Locale = 'fa';

let current: Locale = SERVER_SNAPSHOT;
let hydrated = false;
const listeners = new Set<() => void>();

function setState(next: Locale): void {
  current = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Reads the persisted choice once per app lifetime (same pattern as session). */
function bootstrap(): void {
  if (hydrated) return;
  hydrated = true;

  const stored = window.localStorage.getItem(STORAGE_KEY);
  if ((stored === 'fa' || stored === 'en') && stored !== current) {
    setState(stored);
  }
}

export function setLocale(next: Locale): void {
  window.localStorage.setItem(STORAGE_KEY, next);
  setState(next);
}

export function useLocale(): { locale: Locale; setLocale: (next: Locale) => void } {
  useEffect(() => {
    bootstrap();
  }, []);

  return {
    locale: useSyncExternalStore(subscribe, () => current, () => SERVER_SNAPSHOT),
    setLocale,
  };
}
