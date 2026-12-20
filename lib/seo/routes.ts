/**
 * Route registry for SEO: one source for titles, descriptions, canonical paths and sitemap membership.
 *
 * This file must stay dependency-free (no imports, only erasable TypeScript) because scripts/check-seo.mjs loads it
 * directly with Node. Do not import the product catalogue or Next.js modules here.
 */

export const SITE_URL = "https://ssc.phixl.online";

export type RouteKind = "home" | "guide" | "policy" | "noindex";
export type RouteLang = "en" | "mr";

export interface RouteDef {
  path: string;
  title: string;
  description: string;
  h1: string;
  /** Short name for breadcrumbs, footer and related-guide links. */
  shortName: string;
  lang: RouteLang;
  kind: RouteKind;
  /** ISO dates. `modified` changes only when the page content really changes. */
  published: string;
  modified: string;
  inSitemap: boolean;
}

const PUBLISHED = "2026-12-05";
/** Last content change of the home page and the five guides (v1.3: Marathi + Semi-English bundle). Feeds sitemap lastmod and Article dateModified. */
const MODIFIED = "2026-12-05";

export const GUIDE_PATHS = {
  timeTable: "/maharashtra-ssc-board-time-table-2027/",
  studyPlan: "/maharashtra-ssc-study-plan-2027/",
  papers: "/maharashtra-ssc-question-papers-revision-plan-2027/",
  marathi: "/dahavi-velapatrak-2027/",
  gapDays: "/maharashtra-ssc-2027-gap-days-between-papers/",
} as const;

export const ROUTES: readonly RouteDef[] = [
  {
    path: "/",
    title: "दहावी 2027 अभ्यास प्लॅनर ₹149 | मराठी + Semi-English",
    description:
      "SSC 2027 प्लॅनर: मराठी माध्यम + Semi-English माध्यम, दोन्ही आवृत्त्या एकाच ₹149 मध्ये. 52 पाने, फक्त 16 प्रिंट, रोज 45 मिनिटे. लगेच डाउनलोड.",
    h1: "रोजचा अभ्यास आता ठरलेला.",
    shortName: "Home",
    lang: "mr",
    kind: "home",
    published: PUBLISHED,
    modified: MODIFIED,
    inSitemap: true,
  },
  {
    path: GUIDE_PATHS.timeTable,
    title: "Maharashtra SSC Time Table 2027: Subject-Wise Exam Dates",
    description:
      "Maharashtra SSC (Class 10) board time table 2027: every paper from 15 Feb to 15 Mar, shift timings, practical and oral dates, and what to do next.",
    h1: "Maharashtra SSC Board Time Table 2027 (Class 10): Subject-Wise Exam Dates",
    shortName: "SSC 2027 time table",
    lang: "en",
    kind: "guide",
    published: PUBLISHED,
    modified: MODIFIED,
    inSitemap: true,
  },
  {
    path: GUIDE_PATHS.studyPlan,
    title: "Maharashtra SSC Study Plan 2027: 60-Day Revision Timetable",
    description:
      "A 60-day SSC 2027 study plan for Maharashtra Board Class 10: weekly targets, 45-minute sessions, a free 3-day sample timetable and an exam-window plan.",
    h1: "Maharashtra SSC Study Plan 2027: A 60-Day Timetable That Ends on 15 March",
    shortName: "60-day SSC study plan",
    lang: "en",
    kind: "guide",
    published: PUBLISHED,
    modified: MODIFIED,
    inSitemap: true,
  },
  {
    path: GUIDE_PATHS.papers,
    title: "SSC Question Paper Practice Plan 2027 | Maharashtra Board",
    description:
      "How to use Maharashtra SSC question papers with answers in the last 60 days: which papers, how many, a mock-test calendar and a mistake log that works.",
    h1: "Maharashtra SSC Question Papers 2027: A Practice Plan for the Last 60 Days",
    shortName: "Question paper practice plan",
    lang: "en",
    kind: "guide",
    published: PUBLISHED,
    modified: MODIFIED,
    inSitemap: true,
  },
  {
    path: GUIDE_PATHS.marathi,
    title: "दहावी वेळापत्रक 2027: परीक्षा तारखा व अभ्यास नियोजन",
    description:
      "दहावी 2027 महाराष्ट्र बोर्ड वेळापत्रक: 15 फेब्रुवारी ते 15 मार्च सर्व पेपरच्या तारखा, मराठी माध्यमासाठी रोजचे अभ्यास नियोजन आणि 3 दिवसांचा मोफत नमुना.",
    h1: "दहावी वेळापत्रक 2027 (महाराष्ट्र बोर्ड): परीक्षा तारखा आणि अभ्यास नियोजन",
    shortName: "दहावी वेळापत्रक 2027",
    lang: "mr",
    kind: "guide",
    published: PUBLISHED,
    modified: MODIFIED,
    inSitemap: true,
  },
  {
    path: GUIDE_PATHS.gapDays,
    title: "SSC 2027 Gap Days Between Papers: Day-by-Day Plan",
    description:
      "How many days you get between each Maharashtra SSC 2027 paper on the Hindi, Sanskrit and composite paths, plus a 4-session routine for each gap day.",
    h1: "SSC 2027 Gap Days Between Papers: How Many You Get and How to Use Them",
    shortName: "Gap days between papers",
    lang: "en",
    kind: "guide",
    published: PUBLISHED,
    modified: MODIFIED,
    inSitemap: true,
  },
  {
    path: "/privacy/",
    title: "Privacy Policy | PHIXL SSC 2027",
    description: "What information PHIXL collects when you buy a digital product on ssc.phixl.online, why, and who else handles it.",
    h1: "Privacy policy",
    shortName: "Privacy",
    lang: "en",
    kind: "policy",
    published: "2026-12-03",
    modified: "2026-12-05",
    inSitemap: true,
  },
  {
    path: "/terms/",
    title: "Terms of Use and Sale | PHIXL SSC 2027",
    description: "The terms that apply when you use ssc.phixl.online and buy a digital product from PHIXL.",
    h1: "Terms of use and sale",
    shortName: "Terms",
    lang: "en",
    kind: "policy",
    published: "2026-12-01",
    modified: "2026-12-01",
    inSitemap: true,
  },
  {
    path: "/refund-policy/",
    title: "Refund and Cancellation Policy | PHIXL SSC 2027",
    description: "When PHIXL refunds a digital product order, when it does not, how to ask, and how refunds are paid.",
    h1: "Refund and cancellation policy",
    shortName: "Refund policy",
    lang: "en",
    kind: "policy",
    published: "2026-12-01",
    modified: "2026-12-01",
    inSitemap: true,
  },
  { path: "/checkout/", title: "Checkout", description: "", h1: "", shortName: "Checkout", lang: "en", kind: "noindex", published: PUBLISHED, modified: PUBLISHED, inSitemap: false },
  { path: "/success/", title: "Order status", description: "", h1: "", shortName: "Order status", lang: "en", kind: "noindex", published: PUBLISHED, modified: PUBLISHED, inSitemap: false },
  { path: "/failed/", title: "Payment failed", description: "", h1: "", shortName: "Payment failed", lang: "en", kind: "noindex", published: PUBLISHED, modified: PUBLISHED, inSitemap: false },
  { path: "/payment-pending/", title: "Payment pending", description: "", h1: "", shortName: "Payment pending", lang: "en", kind: "noindex", published: PUBLISHED, modified: PUBLISHED, inSitemap: false },
];

export function getRoute(path: string): RouteDef {
  const route = ROUTES.find((r) => r.path === path);
  if (!route) throw new Error(`Unknown route: ${path}`);
  return route;
}

/** The five guide pages, in the order they are listed in the footer and the hub. */
export const GUIDE_ROUTES: readonly RouteDef[] = ROUTES.filter((r) => r.kind === "guide");

/** Absolute URL for a route path. */
export function absoluteUrl(path: string): string {
  return `${SITE_URL}${path}`;
}
