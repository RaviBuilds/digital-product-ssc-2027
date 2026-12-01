"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Minimal EN / मराठी switch. A module-level store (no provider needed) persisted in localStorage.
 * The server and the first client render always use "en", so a static export hydrates cleanly;
 * a saved "mr" choice is applied right after hydration.
 */
export type Lang = "en" | "mr";

const KEY = "phixl-lang";
const listeners = new Set<() => void>();
let current: Lang = "en";
let loaded = false;

function read(): Lang {
  try {
    return window.localStorage.getItem(KEY) === "mr" ? "mr" : "en";
  } catch {
    return "en";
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
  return useSyncExternalStore(subscribe, getSnapshot, () => "en");
}

/** `t(english, marathi)`: both strings are required, so a missing translation is a type error. */
export function useT() {
  const lang = useLang();
  return useCallback(<T,>(en: T, mr: T): T => (lang === "mr" ? mr : en), [lang]);
}
