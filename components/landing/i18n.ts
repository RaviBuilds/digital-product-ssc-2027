"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Minimal मराठी / EN switch. A module-level store (no provider needed) persisted in localStorage.
 * Marathi is the default because the buyers are Marathi-medium families. The server and the first
 * client render always use the default, so a static export hydrates cleanly; a saved "en" choice is
 * applied right after hydration. A `?lang=en` or `?lang=mr` link (for ads) wins and is saved.
 */
export type Lang = "en" | "mr";

export const DEFAULT_LANG: Lang = "mr";
const KEY = "phixl-lang";
const listeners = new Set<() => void>();
let current: Lang = DEFAULT_LANG;
let loaded = false;

function isLang(v: string | null): v is Lang {
  return v === "en" || v === "mr";
}

function read(): Lang {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("lang");
    if (isLang(fromUrl)) {
      window.localStorage.setItem(KEY, fromUrl);
      return fromUrl;
    }
    const saved = window.localStorage.getItem(KEY);
    return isLang(saved) ? saved : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

function getSnapshot(): Lang {
  if (!loaded) {
    current = read();
    loaded = true;
  }
  return current;
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      current = read();
      callback();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

export function setLang(next: Lang): void {
  current = next;
  loaded = true;
  try {
    window.localStorage.setItem(KEY, next);
  } catch {
    // Storage can be blocked (private mode). The choice still applies for this visit.
  }
  listeners.forEach((l) => l());
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_LANG);
}

/** `t(english, marathi)`: both strings are required, so a missing translation is a type error. */
export function useT() {
  const lang = useLang();
  return useCallback(<T,>(en: T, mr: T): T => (lang === "mr" ? mr : en), [lang]);
}
