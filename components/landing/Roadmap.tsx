"use client";

import { useSyncExternalStore } from "react";
import { PHASES } from "./content";
import { useLang, useT } from "./i18n";
import { InlineCta } from "./InlineCta";
import { Section, useNumeral } from "./ui";

const PLAN_START = Date.UTC(2026, 10, 30);
const noSubscription = () => () => {};

/** Today's date in India as YYYY-MM-DD. A string, so the snapshot stays stable within a day. */
function todayInIndia(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

/** Planner week (1–11) for a YYYY-MM-DD date, or null outside Weeks 1–11. Week 1 starts Monday 30 Nov 2026. */
function weekOf(day: string): number | null {
  const [y, m, d] = day.split("-").map(Number);
  const days = Math.floor((Date.UTC(y, m - 1, d) - PLAN_START) / 86_400_000);
  const week = Math.floor(days / 7) + 1;
  return days >= 0 && week <= 11 ? week : null;
}

export function Roadmap() {
  const t = useT();
  const lang = useLang();
  const num = useNumeral();
  // null on the server and during hydration; the real date right after, so the static HTML never goes stale.
  const today = useSyncExternalStore(noSubscription, todayInIndia, () => null);
  const week = today ? weekOf(today) : null;

  return (
    <Section
      id="plan"
      index={6}
      tone="navy"
      kicker={t("Four phases", "चार टप्पे")}
      title={t("30 November to 15 March, in four phases.", "30 नोव्हेंबर ते 15 मार्च, चार टप्पे.")}
      intro={t(
        "Each phase has one job. Starting late? Set up in 2 days and begin with the current week. You do not make up the weeks you missed (Pages 10 and 42).",
        "प्रत्येक टप्प्याचे एकच काम. उशिरा सुरू करताय? 2 दिवसांत सेटअप करा आणि चालू आठवड्यापासून सुरुवात करा. मागचे आठवडे भरून काढायचे नाहीत (पाने 10 व 42).",
      )}
    >
      <ol className="md:grid md:grid-cols-4 md:gap-4">
        {PHASES.map((p) => {
          const active = today != null && today >= p.start && today <= p.end;
          return (
            <li
              key={p.n}
              className="relative border-l-2 border-cream/15 pb-6 pl-6 last:pb-0 md:border-l-0 md:border-t-2 md:pb-0 md:pl-0 md:pt-7"
            >
              <span
                aria-hidden
                className={`absolute -left-[9px] top-6 h-4 w-4 rounded-full border-2 md:-top-[9px] md:left-0 ${
                  active ? "border-marigold bg-marigold" : "border-cream/40 bg-ink-900"
                }`}
              />
              <div
                className={`h-full rounded-[12px] p-5 transition ${
                  active ? "bg-marigold text-ink-900 shadow-[0_18px_40px_-20px_rgba(242,163,27,0.7)]" : "bg-cream/[0.04] text-cream ring-1 ring-cream/12"
                }`}
              >
                {active && (
                  <p className="mb-2 font-hand text-[1.15rem] font-bold leading-tight">
                    {week
                      ? t(`You are here · Week ${week}`, `आज तुम्ही इथे · आठवडा ${num(week)}`)
                      : t("You are here · exam window", "आज तुम्ही इथे · परीक्षेचा काळ")}
                  </p>
                )}
                <p className={`text-[0.8125rem] font-bold ${active ? "text-ink-900/75" : "text-marigold"}`}>
                  {t(`Phase ${p.n}`, `टप्पा ${p.n}`)} · {lang === "mr" ? p.weeksMr : p.weeks}
                </p>
                <p className="mt-1 font-display text-[1.6rem] font-semibold leading-tight">{lang === "mr" ? p.datesMr : p.dates}</p>
                <p lang="mr" className="mt-3 text-[1rem] font-bold leading-snug">
                  {p.marathi}
                </p>
                <p className={`mt-1.5 text-[0.9375rem] leading-relaxed ${active ? "text-ink-900/85" : "text-cream/75"}`}>
                  {lang === "mr" ? p.englishMr : p.english}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      <InlineCta
        tone="dark"
        className="mt-12"
        note={t("Starting late is fine. Begin with this week.", "उशिरा सुरू केले तरी चालते. याच आठवड्यापासून सुरुवात करा.")}
      />
    </Section>
  );
}
