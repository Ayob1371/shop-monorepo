'use client';

/**
 * Theme primitive — same external-store pattern as the language store:
 * one tiny store owning WHICH theme is active; components only consume
 * semantic tokens, so flipping the store re-paints the whole app.
 *
 * Persistence: localStorage ('shop_theme'). An inline pre-hydration
 * script in app/layout.tsx applies the stored value to <html data-theme>
 * BEFORE first paint, so a stored theme never flashes the default.
 */
import { useSyncExternalStore } from 'react';

export type ThemeId = 'sea' | 'bagh';

const STORAGE_KEY = 'shop_theme';
const DEFAULT_THEME: ThemeId = 'sea';

let current: ThemeId = DEFAULT_THEME;
let hydrated = false;
const listeners = new Set<() => void>();

function isTheme(value: unknown): value is ThemeId {
  return value === 'sea' || value === 'bagh';
}

function applyToDocument(theme: ThemeId): void {
  if (theme === DEFAULT_THEME) {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = theme;
  }
}

function persist(theme: ThemeId): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Private mode — theme stays session-only.
  }
}

/** Runs once on first client mount — picks up a stored theme. */
export function hydrateTheme(): void {
  if (hydrated) return;
  hydrated = true;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isTheme(stored) && stored !== current) {
      current = stored;
      applyToDocument(current);
      for (const listener of listeners) listener();
    }
  } catch {
    // Storage unavailable — keep the default.
  }
}

export function getTheme(): ThemeId {
  return current;
}

export function setTheme(theme: ThemeId): void {
  if (theme === current) return;
  current = theme;
  persist(theme);
  // Soft cross-fade: flag the <html> for one transition window.
  try {
    const root = document.documentElement;
    root.classList.add('theme-swap');
    applyToDocument(theme);
    window.setTimeout(() => root.classList.remove('theme-swap'), 500);
  } catch {
    applyToDocument(theme);
  }
  for (const listener of listeners) listener();
}

export function toggleTheme(): void {
  setTheme(current === 'sea' ? 'bagh' : 'sea');
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface ThemeState {
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
  toggleTheme: () => void;
}

export function useTheme(): ThemeState {
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => DEFAULT_THEME);
  return { theme, setTheme, toggleTheme };
}
