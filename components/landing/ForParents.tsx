"use client";

import { useT } from "./i18n";
import { AiLabel, Section, Tick, useNumeral } from "./ui";

/** What the planner asks of a parent, and what it gives the child. Facts from the parent section, Pages 43–46. */
export function ForParents() {
  const t = useT();
  const num = useNumeral();
  const points = [
    {
      title: t("The Sunday card, about 10 minutes", "रविवारचे कार्ड, सुमारे 10 मिनिटे"),
      body: t(
        "The card shows how the week went, so there is no need to chase your child every day.",
        "आठवडा कसा गेला ते कार्डवर दिसते. रोज मागे लागायची गरज नाही.",
      ),
    },
    {
      title: t("Every exam date on one page", "परीक्षेच्या सर्व तारखा एका पानावर"),
      body: t(
        "15 February to 15 March 2027 on a single sheet you can keep where the whole family sees it.",
        "15 फेब्रुवारी ते 15 मार्च 2027, एकाच पानावर. घरात सगळ्यांना दिसेल तिथे लावा.",
      ),
    },
    {
      title: t("Home rules, signed by both", "घरचे नियम, दोघांची सही"),
      body: t(
        "Phone and sleep rules that you and your child agree on together, then sign.",
        "फोन आणि झोपेचे नियम तुम्ही आणि मूल मिळून ठरवता, आणि दोघे सही करता.",
      ),
    },
    {
      title: t("Help if stress shows", "ताण दिसला तर मदत"),
      body: t(
        "The parent section lists the free Tele-MANAS helpline.",
        "पालक विभागात Tele-MANAS मोफत हेल्पलाइनची माहिती दिली आहे.",
      ),
    },
  ];
  const child = [
    t("45-minute sessions with a 10-minute break built in", "45 मिनिटांची सत्रे, मध्ये 10 मिनिटांची विश्रांती"),
    t("Missed a day? Recovery rules on Page 42", "एक दिवस चुकला? सावरण्याचे नियम पान 42 वर"),
    t("Gap days end with rest and the next day's prep", "गॅप दिवसाचा शेवट आराम आणि उद्याच्या तयारीने"),
  ];

  return (
    <Section
      id="parents"
      index={2}
      tone="sheet"
      kicker={t("For parents", "पालकांसाठी")}
      title={t("Your part: about 10 minutes a week.", "पालकांचे काम: आठवड्यातून 10 मिनिटे.")}
      intro={t(
        "Your child does the studying. You look at the Sunday card and help where it is needed.",
        "अभ्यास मूल करते. तुम्ही रविवारी कार्ड पाहा आणि गरज असेल तिथे साथ द्या.",
      )}
    >
      <div className="grid gap-12 md:grid-cols-12 md:gap-8">
        <figure className="md:col-span-5">
          <div className="-rotate-[1.5deg] bg-white p-2 shadow-photo ring-1 ring-ink-900/5 sm:p-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/media/ssc-planner-weekly-routine.webp"
              srcSet="/media/ssc-planner-weekly-routine-480.webp 480w, /media/ssc-planner-weekly-routine.webp 900w"
              sizes="(max-width: 768px) 100vw, 450px"
              alt="Mother and 10th grade daughter planning weekly SSC 2027 study schedule"
              width={900}
              height={1200}
              loading="lazy"
              decoding="async"
              className="aspect-[3/4] w-full rounded-2xl object-cover object-top"
            />
          </div>
          <figcaption className="mt-4 flex items-baseline justify-between gap-3 px-1">
            <span className="font-hand text-lg leading-snug text-ink-900/75">{t("Parent section · Pages 43–46", "पालक विभाग · पाने 43–46")}</span>
            <AiLabel className="shrink-0 text-ink/50" />
          </figcaption>
        </figure>

        <div className="md:col-span-7 md:pl-4">
          <ol className="divide-y divide-ink-900/12 border-y border-ink-900/12">
            {points.map((p, i) => (
              <li key={p.title} className="grid grid-cols-[2.75rem_1fr] gap-x-3 py-5 sm:grid-cols-[3.5rem_1fr] md:py-6">
                <span aria-hidden className="font-display text-[2.1rem] font-semibold leading-none text-marigold sm:text-[2.6rem]">
                  {num(i + 1)}
                </span>
                <div>
                  <h3 className="font-display text-[1.3rem] font-semibold leading-snug text-ink-900 sm:text-[1.45rem]">{p.title}</h3>
                  <p className="mt-1 text-[1rem] leading-relaxed text-ink">{p.body}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-8 rounded-[10px] bg-cream p-5 ring-1 ring-ink-900/10 sm:p-6">
            <h3 className="font-hand text-[1.35rem] font-bold leading-tight text-ink-900">{t("And for your child", "आणि मुलासाठी")}</h3>
            <ul className="mt-3 space-y-2.5">
              {child.map((c) => (
                <li key={c} className="flex gap-2.5 text-[1rem] font-semibold leading-snug text-ink-900">
                  <Tick className="mt-0.5 text-teal" />
                  <span>{c}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </Section>
  );
}
