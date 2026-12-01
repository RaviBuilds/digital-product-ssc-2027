"use client";

import { PHASES } from "./content";
import { useLang, useT } from "./i18n";
import { Section } from "./ui";

export function Roadmap() {
  const t = useT();
  const lang = useLang();
  return (
    <Section
      id="plan"
      tone="navy"
      eyebrow={t("चार टप्पे", "चार टप्पे")}
      title={t("The 4-phase roadmap (30 Nov 2026 – 15 Mar 2027)", "4 टप्प्यांचा आराखडा (30 नोव्हें 2026 – 15 मार्च 2027)")}
      intro={t(
        "Each phase has one job, so every week you know what to work on. Joining later? Start in the phase you are in today.",
        "प्रत्येक टप्प्याचे एकच काम आहे, त्यामुळे दर आठवड्याला काय करायचे ते कळते. उशिरा सुरू करताय? आज ज्या टप्प्यात आहात तिथूनच सुरुवात करा.",
      )}
    >
      <ol className="relative space-y-6 border-l-2 border-white/20 pl-6 md:grid md:grid-cols-4 md:gap-4 md:space-y-0 md:border-l-0 md:pl-0">
        {PHASES.map((p) => (
          <li key={p.n} className="relative md:pt-6">
            <span className="absolute -left-[2.15rem] top-1 flex h-7 w-7 items-center justify-center rounded-full bg-amber-300 text-sm font-bold text-navy ring-4 ring-navy md:-top-0 md:left-0">
              {p.n}
            </span>
            <span aria-hidden className="absolute left-7 right-2 top-3 hidden h-0.5 bg-white/20 md:block" />
            <div className="h-full rounded-2xl border border-white/15 bg-white/[0.06] p-5 transition duration-200 hover:-translate-y-0.5 hover:bg-white/10 md:mt-4">
              <p lang="mr" className="text-sm font-bold text-amber-300">
                टप्पा {p.n}
              </p>
              <p className="mt-1 text-lg font-extrabold text-white">{lang === "mr" ? p.datesMr : p.dates}</p>
              <p className="text-xs font-semibold text-white/75">{lang === "mr" ? p.weeksMr : p.weeks}</p>
              <p lang="mr" className="mt-3 text-sm font-semibold text-white">
                {p.marathi}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-white/85">{lang === "mr" ? p.englishMr : p.english}</p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}
