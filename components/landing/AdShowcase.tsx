"use client";

import { HeroVideo } from "./HeroVideo";
import { useT } from "./i18n";
import { Container } from "./ui";

/** The ad film, right under the hero. Poster only until tapped, so it costs nothing on first load. */
export function AdShowcase() {
  const t = useT();

  return (
    <section className="bg-cream pb-12 lg:pb-20">
      <Container>
        <div className="relative mx-auto max-w-[340px]">
          <HeroVideo />
          <p aria-hidden className="absolute -left-44 top-16 hidden w-40 -rotate-[5deg] font-hand text-lg leading-snug text-ink-900/70 xl:block">
            {t("See how it works, in 44 seconds", "44 सेकंदात पाहा, प्लॅनर कसा वापरायचा")}
            <svg viewBox="0 0 90 46" className="mt-1 ml-16 h-10 w-20 text-ink-900/60" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 6c18 2 40 12 56 30" />
              <path d="M47 36.5 61 37l-1.8-13.6" />
            </svg>
          </p>
        </div>
      </Container>
    </section>
  );
}
