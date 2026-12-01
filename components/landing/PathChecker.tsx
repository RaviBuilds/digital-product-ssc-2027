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
      className={`w-full rounded-xl border px-4 py-3 text-left transition duration-200 ${
        selected
          ? "border-navy bg-navy text-white shadow-md"
          : "border-line bg-white text-ink hover:border-navy/40 hover:bg-paper"
      }`}
    >
      <span className="block text-sm font-semibold">{children}</span>
      {sub && <span className={`mt-0.5 block text-xs ${selected ? "text-white/80" : "text-muted"}`}>{sub}</span>}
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
      eyebrow={t("Find your path", "तुमचा मार्ग शोधा")}
      title={t("Check your path and weekly pace", "तुमचा मार्ग आणि आठवड्याचा वेग तपासा")}
      intro={t(
        "Pick your language combination and the time you can give each week. The page numbers and session count below are what the planner contains for that choice.",
        "तुमची भाषा जोडी आणि दर आठवड्याला देऊ शकणारा वेळ निवडा. त्या निवडीसाठी प्लॅनरमध्ये कोणती पाने आणि किती सत्रे आहेत ते खाली दिसेल.",
      )}
    >
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-2">
          <div role="radiogroup" aria-labelledby="step1" className="space-y-2">
            <h3 id="step1" className="text-sm font-bold text-navy">
              {t("Step 1 — Select your 2nd/3rd language", "पायरी 1 — तुमची दुसरी/तिसरी भाषा निवडा")}
            </h3>
            {PATHS.map((p) => (
              <Choice key={p.id} selected={p.id === pathId} onSelect={() => setPathId(p.id)}>
                {lang === "mr" ? p.mr.option : p.option}
              </Choice>
            ))}
          </div>
          <div role="radiogroup" aria-labelledby="step2" className="space-y-2">
            <h3 id="step2" className="text-sm font-bold text-navy">
              {t("Step 2 — Select your available pace", "पायरी 2 — तुमचा उपलब्ध वेग निवडा")}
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
                {p.id === "balanced" && t(" (recommended start)", " (सुरुवातीसाठी सुचवलेले)")}
              </Choice>
            ))}
          </div>
        </div>

        <div
          aria-live="polite"
          className="rounded-2xl border border-line bg-white p-6 shadow-[0_10px_30px_-18px_rgba(16,42,76,0.3)] lg:col-span-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-saffron-ink px-3 py-1 text-sm font-bold text-white">{pt.badge}</span>
            <span className="text-sm font-semibold text-navy">{pt.languages}</span>
          </div>
          <p className="mt-3 text-sm text-muted">
            {t("Hall Ticket codes: ", "हॉल तिकिट कोड: ")}
            <span className="font-semibold text-ink">{pt.codes}</span>
          </p>

          <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-paper p-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{t("Print only", "फक्त प्रिंट")}</dt>
              <dd className="mt-1 text-2xl font-extrabold text-navy">
                {path.printPages} {t("pages", "पाने")}
              </dd>
              <dd className="text-xs text-muted">{t("of 52, marked छापा", "52 पैकी, छापा खूण असलेली")}</dd>
            </div>
            <div className="rounded-xl border border-line bg-paper p-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{t("Exam-gap plan", "परीक्षेतील गॅप योजना")}</dt>
              <dd className="mt-1 text-xl font-extrabold leading-tight text-navy">{pt.gapPage}</dd>
            </div>
            <div className="rounded-xl border border-line bg-paper p-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{t("Guided sessions", "मार्गदर्शित सत्रे")}</dt>
              <dd className="mt-1 text-2xl font-extrabold text-navy">{pace.total}</dd>
              <dd className="text-xs text-muted">{t("across Weeks 1–11", "आठवडे 1–11 मध्ये")}</dd>
            </div>
          </dl>

          <p className="mt-5 rounded-xl border border-amber-200 bg-saffron-soft p-4 text-sm leading-relaxed text-saffron-ink">
            <span className="font-bold">{t("Exam gap days: ", "परीक्षेतील गॅप दिवस: ")}</span>
            {pt.gapSummary}.
          </p>
          <p className="mt-3 text-xs text-muted">
            {lang === "mr"
              ? `1 सत्र = 45 मिनिटे अभ्यास + 10 मिनिटे विश्रांती. ${pace.marathi}: ${pace.perWeek} सत्रे/आठवडा (${pace.hoursMr}).`
              : `1 session = 45 min study + 10 min break. ${pace.english} pace: ${pace.perWeek} sessions/week (${pace.hours}).`}
          </p>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5">
            <BuyButton variant="primary" className="w-full sm:w-auto">
              {t("Buy the planner", "प्लॅनर खरेदी करा")}
            </BuyButton>
            <WhatsAppShare
              extraLine={`${path.badge}: ${path.option} • ${path.printPages} pages to print / ${path.printPages} पाने प्रिंट करायची`}
            />
          </div>
        </div>
      </div>
    </Section>
  );
}
