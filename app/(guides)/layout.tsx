import type { ReactNode } from "react";
import { SiteFooter } from "@/components/Shell";
import { GuideHeader } from "@/components/seo/GuideHeader";
import { homeFontVariables } from "@/components/landing/fonts";

/**
 * Frame for the free guide pages. Reuses the home page type system (Noto Serif Devanagari, Mukta) so Marathi text renders
 * well. Each page renders its own <main>, so the language attribute can sit on it.
 */
export default function GuidesLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`home ${homeFontVariables} flex min-h-full flex-1 flex-col bg-cream font-body text-[1.0625rem] leading-[1.6] text-ink antialiased`}>
      <GuideHeader />
      {children}
      <SiteFooter />
    </div>
  );
}
