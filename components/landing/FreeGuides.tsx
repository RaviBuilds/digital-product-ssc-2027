"use client";

import Link from "next/link";
import { GUIDE_PATHS } from "@/lib/seo/routes";
import { useT } from "./i18n";
import { Section } from "./ui";

/**
 * Links from the home page to the five free guides. The hrefs are static, so the links are in the HTML in either language
 * and crawlers can follow them. Text switches with the Marathi / EN toggle.
 */
export function FreeGuides() {
  const t = useT();
  const guides = [
    {
      href: GUIDE_PATHS.marathi,
      title: t("दहावी वेळापत्रक 2027 (Marathi)", "दहावी वेळापत्रक 2027"),
      blurb: t("All paper dates and a study plan, in Marathi.", "सर्व पेपरच्या तारखा आणि अभ्यास नियोजन, मराठीत."),
    },
    {
      href: GUIDE_PATHS.timeTable,
      title: t("SSC 2027 time table", "SSC 2027 वेळापत्रक (इंग्रजी)"),
      blurb: t("Subject-wise dates, shifts and practical dates.", "विषयवार तारखा, सत्रे आणि प्रात्यक्षिकांच्या तारखा."),
    },
    {
      href: GUIDE_PATHS.studyPlan,
      title: t("60-day SSC study plan", "60 दिवसांचा SSC अभ्यास आराखडा"),
      blurb: t("Four blocks, three paces and a free 3-day sample.", "चार टप्पे, तीन वेग आणि 3 दिवसांचा मोफत नमुना."),
    },
    {
      href: GUIDE_PATHS.gapDays,
      title: t("Gap days between papers", "दोन पेपरमधले दिवस"),
      blurb: t("How many days you get on each path, and a routine for each.", "प्रत्येक मार्गात किती दिवस मिळतात आणि त्यांचा क्रम."),
    },
    {
      href: GUIDE_PATHS.papers,
      title: t("Question paper practice plan", "प्रश्नपत्रिका सराव आराखडा"),
      blurb: t("Which papers to solve, how many, and when.", "कोणत्या प्रश्नपत्रिका, किती आणि कधी सोडवायच्या."),
    },
  ];
  return (
    <Section
      id="guides"
      tone="sheet"
      kicker={t("Free guides", "मोफत मार्गदर्शक")}
      title={t("SSC 2027: free guides.", "SSC 2027: मोफत माहिती.")}
      intro={t(
        "Exam dates, study plans and practice plans. Free to read, no sign-up.",
        "परीक्षेच्या तारखा, अभ्यास आणि सरावाचे आराखडे. वाचायला मोफत, साइन-अप नाही.",
      )}
    >
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {guides.map((g) => (
          <li key={g.href}>
            <Link
              href={g.href}
              className="flex h-full min-h-28 flex-col justify-between rounded-[10px] border border-ink-900/15 bg-cream p-5 transition hover:border-ink-900/40"
            >
              <span className="font-display text-[1.2rem] font-semibold leading-snug text-ink-900">{g.title}</span>
              <span className="mt-2 text-[0.9375rem] leading-snug text-ink/80">{g.blurb}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
