"use client";

import { useState } from "react";
import { BuyButton } from "./BuyButton";
import { PACES, PATHS, type PaceId, type PathId } from "./content";
import { useLang, useT } from "./i18n";
import { Section } from "./ui";
import { WhatsAppShare } from "./WhatsAppShare";

function Choice({
  selected,
  onSelect,
  children,
  sub,
}: {
  selected: boolean;
  onSelect: () => void;
  children: React.ReactNode;
  sub?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`flex w-full items-center gap-3 rounded-[10px] px-4 py-3 text-left transition duration-200 ${
        selected ? "bg-ink-900 text-cream shadow-sheet" : "bg-sheet text-ink-900 ring-1 ring-ink-900/12 hover:ring-ink-900/30"
      }`}
    >
      <span
        aria-hidden
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${selected ? "border-marigold" : "border-ink-900/35"}`}
      >
        {selected && <span className="h-2.5 w-2.5 rounded-full bg-marigold" />}
      </span>
      <span className="min-w-0">
        <span className="block text-[1rem] font-bold leading-snug">{children}</span>
        {sub && <span className={`block text-[0.8125rem] leading-snug ${selected ? "text-cream/75" : "text-ink/65"}`}>{sub}</span>}
      </span>
    </button>
  );
}

export function PathChecker() {
  const t = useT();
  const lang = useLang();
  const [pathId, setPathId] = useState<PathId>("A");
  const [paceId, setPaceId] = useState<PaceId>("balanced");
  const path = PATHS.find((p) => p.id === pathId)!;
  const pace = PACES.find((p) => p.id === paceId)!;
  const pt = lang === "mr" ? path.mr : path;

  return (
    <Section
      id="path"
      index={5}
      kicker={t("Your child's path", "तुमचा मार्ग")}
      title={t("Pick your child's languages. See the plan.", "पाल्याची भाषा निवडा, प्लॅन लगेच दिसेल.")}
      intro={t(
        "Check the Hall Ticket for the 2nd and 3rd language. Below is exactly what the planner holds for that choice.",
        "हॉल तिकिटावरील दुसरी आणि तिसरी भाषा पाहा. त्या निवडीसाठी प्लॅनरमध्ये नेमके काय आहे ते खाली दिसेल.",
      )}
    >
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
        <div className="space-y-7 lg:col-span-5">
          <div role="radiogroup" aria-labelledby="step1" className="space-y-2">
            <h3 id="step1" className="mb-3 font-display text-[1.2rem] font-semibold text-ink-900">
              {t("1. Second and third language", "1. दुसरी / तिसरी भाषा")}
            </h3>
            {PATHS.map((p) => (
              <Choice key={p.id} selected={p.id === pathId} onSelect={() => setPathId(p.id)}>
                {lang === "mr" ? p.mr.option : p.option}
              </Choice>
            ))}
          </div>
          <div role="radiogroup" aria-labelledby="step2" className="space-y-2">
            <h3 id="step2" className="mb-3 font-display text-[1.2rem] font-semibold text-ink-900">
              {t("2. Time available each week", "2. आठवड्याला किती वेळ?")}
            </h3>
            {PACES.map((p) => (
              <Choice
                key={p.id}
                selected={p.id === paceId}
                onSelect={() => setPaceId(p.id)}
                sub={
                  lang === "mr"
                    ? `${p.perWeek} सत्रे/आठवडा • ${p.hoursMr}`
                    : `${p.english} • ${p.perWeek} sessions/wk • ${p.hours}`
                }
              >
                <span lang="mr">{p.marathi}</span>
                {p.id === "balanced" && (
                  <span className="ml-1.5 font-hand text-[0.95rem] font-normal">{t("(good place to start)", "(सुरुवातीसाठी सुचवलेले)")}</span>
                )}
              </Choice>
            ))}
          </div>
        </div>

        <div aria-live="polite" className="lg:col-span-7">
          <div className="relative rounded-[6px] bg-sheet p-5 shadow-sheet ring-1 ring-ink-900/10 sm:p-8">
            <div aria-hidden className="absolute inset-x-5 top-0 border-t-2 border-dashed border-ink-900/15 sm:inset-x-8" />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="rounded-[4px] bg-marigold px-2 pb-0.5 pt-1 text-[0.875rem] font-extrabold leading-none text-ink-900">{pt.badge}</span>
              <span className="text-[1rem] font-bold leading-snug text-ink-900">{pt.languages}</span>
            </div>
            <p className="mt-2 text-[0.875rem] text-ink/70">
              {t("Hall Ticket codes: ", "हॉल तिकिट कोड: ")}
              <span className="font-bold text-ink-900">{pt.codes}</span>
            </p>

            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-6 border-y border-ink-900/12 py-6 sm:grid-cols-3">
              <div>
                <dt className="text-[0.8125rem] font-bold text-ink/65">{t("Print only", "फक्त प्रिंट")}</dt>
                <dd className="mt-1 font-display text-[2.4rem] font-semibold leading-none text-ink-900">
                  {path.printPages}
                  <span className="ml-1.5 font-body text-base font-bold">{t("pages", "पाने")}</span>
                </dd>
                <dd className="mt-1 text-[0.8125rem] text-ink/65">{t("of 52, marked छापा", "52 पैकी, छापा खूण असलेली")}</dd>
              </div>
              <div>
                <dt className="text-[0.8125rem] font-bold text-ink/65">{t("Guided sessions", "मार्गदर्शित सत्रे")}</dt>
                <dd className="mt-1 font-display text-[2.4rem] font-semibold leading-none text-ink-900">{pace.total}</dd>
                <dd className="mt-1 text-[0.8125rem] text-ink/65">{t("across Weeks 1–11", "आठवडे 1–11 मध्ये")}</dd>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <dt className="text-[0.8125rem] font-bold text-ink/65">{t("Exam gap-day plan", "परीक्षेतील गॅप योजना")}</dt>
                <dd className="mt-1.5 font-display text-[1.35rem] font-semibold leading-snug text-ink-900">{pt.gapPage}</dd>
              </div>
            </dl>

            <p className="mt-5 text-[1rem] leading-relaxed text-ink-900">
              <span className="font-bold text-saffron-deep">{t("Gap days: ", "गॅप दिवस: ")}</span>
              {pt.gapSummary}.
            </p>
            <p className="mt-2 text-[0.8125rem] leading-relaxed text-ink/65">
              {lang === "mr"
                ? `1 सत्र = 45 मिनिटे अभ्यास + 10 मिनिटे विश्रांती. ${pace.marathi}: ${pace.perWeek} सत्रे/आठवडा (${pace.hoursMr}).`
                : `1 session = 45 min study + 10 min break. ${pace.english} pace: ${pace.perWeek} sessions/week (${pace.hours}).`}
            </p>

            <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
              <BuyButton arrow className="w-full sm:w-auto">
                {t("Get this plan", "हा प्लॅन घ्या")}
              </BuyButton>
              <WhatsAppShare
                label={t("Send this plan on WhatsApp", "हा प्लॅन WhatsApp वर पाठवा")}
                extraLine={`${path.badge}: ${path.option} • ${path.printPages} pages to print / ${path.printPages} पाने प्रिंट करायची`}
              />
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}
