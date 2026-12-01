"use client";

import { useEffect } from "react";
import { useLang } from "./i18n";

/** Mirrors the chosen language onto <html lang> so Devanagari typography rules and screen readers follow it. */
export function LangSync() {
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
    return () => {
      document.documentElement.lang = "en";
    };
  }, [lang]);
  return null;
}
