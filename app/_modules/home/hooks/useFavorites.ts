'use client';

/**
 * Favorites store — persisted to localStorage (favorites survive visits).
 * Same external-store pattern; STABLE server snapshot (infinite-loop lesson).
 */
import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'shop_favorites';
const EMPTY: string[] = [];
const listeners = new Set<() => void>();

let cache: string[] | null = null;

function loadAll(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY;
    return parsed.filter((id): id is string => typeof id === 'string');
  } catch {
    return EMPTY;
  }
}

function persist(ids: string[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Private mode — favorites stay session-only.
  }
}

function getAll(): string[] {
  if (cache === null) cache = loadAll();
  return cache;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function toggleFavorite(itemId: string): void {
  const current = getAll();
  const next = current.includes(itemId)
    ? current.filter((id) => id !== itemId)
    : [...current, itemId];
  persist(next);
  cache = next;
  for (const listener of listeners) listener();
}

export function useFavorites(): { favoriteIds: string[]; isFavorite: (id: string) => boolean } {
  const favoriteIds = useSyncExternalStore(subscribe, getAll, () => EMPTY);
  return {
    favoriteIds,
    isFavorite: (id: string) => favoriteIds.includes(id),
  };
}
