"use client";

import type { ReactNode } from "react";
import { useLang } from "./i18n";

/** Landing page wrapper: carries the chosen language (for Devanagari typography and screen readers) and the page fonts. */
export function HomeFrame({ fontClass, children }: { fontClass: string; children: ReactNode }) {
  const lang = useLang();
  return (
    <div
      lang={lang}
      className={`home ${fontClass} flex min-h-full flex-1 flex-col bg-cream font-body text-[1.0625rem] leading-[1.6] text-ink antialiased`}
    >
      {children}
    </div>
  );
}
