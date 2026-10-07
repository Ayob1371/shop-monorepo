'use client';

/**
 * Language primitive for the whole app: a tiny external store plus a
 * React hook. Feature modules keep their own per-language strings;
 * this file only owns WHICH language is active.
 *
 * Persistence: localStorage. SSR snapshot is always 'fa', so server
 * HTML is Persian and a stored 'en' applies right after hydration.
 */
import { useSyncExternalStore } from 'react';

export type Lang = 'fa' | 'en';
export type Dir = 'rtl' | 'ltr';

const STORAGE_KEY = 'shop_lang';
const DEFAULT_LANG: Lang = 'fa';

let current: Lang = DEFAULT_LANG;
const listeners = new Set<() => void>();

function isLang(value: unknown): value is Lang {
  return value === 'fa' || value === 'en';
}

function persist(lang: Lang): void {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Private mode / storage disabled — language just won't persist.
  }
}

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang): void {
  if (lang === current) return;
  current = lang;
  persist(lang);
  for (const listener of listeners) listener();
}

export function toggleLang(): void {
  setLang(current === 'fa' ? 'en' : 'fa');
}

export function subscribeLang(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function dirOf(lang: Lang): Dir {
  return lang === 'fa' ? 'rtl' : 'ltr';
}

export interface LanguageState {
  lang: Lang;
  dir: Dir;
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
}

export function useLang(): LanguageState {
  const lang = useSyncExternalStore(subscribeLang, getLang, () => DEFAULT_LANG);
  return { lang, dir: dirOf(lang), setLang, toggleLang };
}