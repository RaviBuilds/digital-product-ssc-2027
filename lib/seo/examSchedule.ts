/**
 * SSC 2027 exam data for the guide pages. Every table on S1, S4 and S5 renders from here so dates cannot drift.
 * Source: the Board's time table notice dated 07/11/2026 on mahahsscboard.in (owner verifies before deploy).
 *
 * Dependency-free on purpose: scripts/check-seo.mjs can load it directly with Node.
 */

export const TIMETABLE_SOURCE = {
  released: "2026-11-07",
  releasedLabel: "7 November 2026",
  releasedLabelMr: "7 नोव्हेंबर 2026",
  noticeDate: "07/11/2026",
  noticeTitle: "Time Table - Secondary School Certificate Examination Feb-March 2027 (Std. 10th - SSC)",
  url: "https://mahahsscboard.in",
} as const;

export const PRACTICALS = { start: "2027-01-28", end: "2027-02-13" } as const;
export const WRITTEN = { start: "2027-02-15", end: "2027-03-15" } as const;
export const SHIFTS = {
  morning: { en: "11:00 AM to 2:00 PM", mr: "सकाळी 11:00 ते 2:00" },
  afternoon: { en: "3:00 PM to 6:00 PM", mr: "दुपारी 3:00 ते 6:00" },
} as const;

export type Shift = keyof typeof SHIFTS;
export type PathId = "A" | "B" | "C";

export interface ExamRow {
  /** ISO date. */
  date: string;
  paper: { en: string; mr: string };
  shift: Shift;
  /** Which of the three Marathi-medium paths (and the core papers) this row belongs to. */
  tag: "first" | "other" | "vocational" | "marathi2" | "sanskrit" | "english" | "hindi" | "composite" | "core";
}

export const EXAM_SCHEDULE: readonly ExamRow[] = [
  {
    date: "2027-02-15",
    paper: {
      en: "First Language (Marathi, Hindi, Urdu, Gujarati, Kannada, Tamil, Telugu, Malayalam, Sindhi, Bengali, Punjabi)",
      mr: "प्रथम भाषा (मराठी, हिंदी, उर्दू, गुजराती, कन्नड, तमिळ, तेलुगू, मलयाळम, सिंधी, बंगाली, पंजाबी)",
    },
    shift: "morning",
    tag: "first",
  },
  { date: "2027-02-15", paper: { en: "German, French", mr: "जर्मन, फ्रेंच" }, shift: "afternoon", tag: "other" },
  { date: "2027-02-16", paper: { en: "Vocational subjects", mr: "व्यावसायिक विषय" }, shift: "morning", tag: "vocational" },
  {
    date: "2027-02-18",
    paper: {
      en: "Second/Third Language (Marathi, Kannada, Tamil, Telugu, Malayalam, Sindhi, Bengali, Punjabi; Marathi Composite)",
      mr: "द्वितीय/तृतीय भाषा (मराठी, कन्नड, तमिळ, तेलुगू, मलयाळम, सिंधी, बंगाली, पंजाबी; मराठी संयुक्त)",
    },
    shift: "morning",
    tag: "marathi2",
  },
  {
    date: "2027-02-20",
    paper: {
      en: "Second/Third Language (Urdu, Gujarati, Sanskrit, Pali, Ardhamagadhi, Persian, Arabic, Avesta, Pahlavi, Russian)",
      mr: "द्वितीय/तृतीय भाषा (उर्दू, गुजराती, संस्कृत, पाली, अर्धमागधी, फारसी, अरबी, अवेस्ता, पहलवी, रशियन)",
    },
    shift: "morning",
    tag: "sanskrit",
  },
  {
    date: "2027-02-22",
    paper: { en: "First Language English; Third Language English", mr: "प्रथम भाषा इंग्रजी; तृतीय भाषा इंग्रजी" },
    shift: "morning",
    tag: "english",
  },
  {
    date: "2027-02-24",
    paper: { en: "Second/Third Language Hindi; Hindi Composite", mr: "द्वितीय/तृतीय भाषा हिंदी; हिंदी संयुक्त" },
    shift: "morning",
    tag: "hindi",
  },
  {
    date: "2027-02-26",
    paper: { en: "Second/Third Language Composite Course", mr: "द्वितीय/तृतीय भाषा संयुक्त अभ्यासक्रम" },
    shift: "morning",
    tag: "composite",
  },
  { date: "2027-03-02", paper: { en: "Mathematics Part I (Algebra)", mr: "गणित भाग 1 (बीजगणित)" }, shift: "morning", tag: "core" },
  { date: "2027-03-04", paper: { en: "Mathematics Part II (Geometry)", mr: "गणित भाग 2 (भूमिती)" }, shift: "morning", tag: "core" },
  { date: "2027-03-08", paper: { en: "Science and Technology Part I", mr: "विज्ञान व तंत्रज्ञान भाग 1" }, shift: "morning", tag: "core" },
  { date: "2027-03-11", paper: { en: "Science and Technology Part II", mr: "विज्ञान व तंत्रज्ञान भाग 2" }, shift: "morning", tag: "core" },
  {
    date: "2027-03-13",
    paper: {
      en: "Social Sciences Paper I (History and Political Science)",
      mr: "सामाजिक शास्त्रे पेपर 1 (इतिहास व राज्यशास्त्र)",
    },
    shift: "morning",
    tag: "core",
  },
  {
    date: "2027-03-15",
    paper: { en: "Social Sciences Paper II (Geography)", mr: "सामाजिक शास्त्रे पेपर 2 (भूगोल)" },
    shift: "morning",
    tag: "core",
  },
];

const WEEKDAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAYS_MR = ["रविवार", "सोमवार", "मंगळवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_MR = ["जानेवारी", "फेब्रुवारी", "मार्च", "एप्रिल", "मे", "जून", "जुलै", "ऑगस्ट", "सप्टेंबर", "ऑक्टोबर", "नोव्हेंबर", "डिसेंबर"];

function parts(iso: string): { y: number; m: number; d: number; dow: number } {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d, dow: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

export function weekday(iso: string, lang: "en" | "mr"): string {
  const { dow } = parts(iso);
  return lang === "mr" ? WEEKDAYS_MR[dow] : WEEKDAYS_EN[dow];
}

/** "15 Feb" or "15 फेब्रुवारी". */
export function shortDate(iso: string, lang: "en" | "mr"): string {
  const { m, d } = parts(iso);
  return `${d} ${lang === "mr" ? MONTHS_MR[m - 1] : MONTHS_EN[m - 1]}`;
}

/** Whole days from `fromIso` to `toIso` (negative if `toIso` is earlier). */
export function daysBetween(fromIso: string, toIso: string): number {
  const a = parts(fromIso);
  const b = parts(toIso);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
}

export function addDays(iso: string, n: number): string {
  const { y, m, d } = parts(iso);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
}

/** Tags of the rows that make up each Marathi-medium path. Core papers are shared by all three. */
const PATH_TAGS: Record<PathId, readonly ExamRow["tag"][]> = {
  A: ["first", "english", "hindi", "core"],
  B: ["first", "sanskrit", "english", "core"],
  C: ["first", "english", "hindi", "composite", "core"],
};

export const PATH_INFO: Record<PathId, { en: string; mr: string; codes: string }> = {
  A: { en: "Path A: Marathi + Hindi + English", mr: "मार्ग A: मराठी + हिंदी + इंग्रजी", codes: "01, 15, 17, 71, 72, 73" },
  B: { en: "Path B: Marathi + Sanskrit + English", mr: "मार्ग B: मराठी + संस्कृत + इंग्रजी", codes: "01, 27, 17, 71, 72, 73" },
  C: {
    en: "Path C: Marathi + Hindi Composite + Sanskrit Composite + English",
    mr: "मार्ग C: मराठी + हिंदी संयुक्त + संस्कृत संयुक्त + इंग्रजी",
    codes: "01, B, D, 17, 71, 72, 73",
  },
};

/** The papers a student on this path sits, in date order. */
export function pathPapers(path: PathId): ExamRow[] {
  const tags = PATH_TAGS[path];
  return EXAM_SCHEDULE.filter((r) => tags.includes(r.tag));
}

/** Short paper name for a day-by-day table, for example "English" or "Algebra", instead of the Board's long wording. */
export function shortPaper(row: ExamRow, path: PathId, lang: "en" | "mr"): string {
  const mr = lang === "mr";
  switch (row.tag) {
    case "first":
      return mr ? "मराठी (प्रथम भाषा)" : "Marathi (First Language)";
    case "english":
      return mr ? "इंग्रजी" : "English";
    case "hindi":
      return path === "C" ? (mr ? "हिंदी संयुक्त" : "Hindi Composite") : mr ? "हिंदी" : "Hindi";
    case "sanskrit":
      return mr ? "संस्कृत" : "Sanskrit";
    case "composite":
      return mr ? "संयुक्त अभ्यासक्रम" : "Composite Course";
    default:
      return mr ? row.paper.mr : row.paper.en;
  }
}

/** One line listing the papers of a path in date order, for example "Marathi (First Language) 15 Feb, English 22 Feb, ...". */
export function pathLine(path: PathId, lang: "en" | "mr"): string {
  return pathPapers(path)
    .map((r) => `${shortPaper(r, path, lang)} ${shortDate(r.date, lang)}`)
    .join(", ");
}
export interface DayRow {
  date: string;
  /** The paper on this date, or null for a gap day. */
  paper: ExamRow | null;
  /** For gap days: position in the run of gap days, how long the run is, and the paper that follows it. */
  gapIndex?: number;
  gapRun?: number;
  nextPaper?: ExamRow;
}

export interface GapSummary {
  days: DayRow[];
  papers: number;
  totalGapDays: number;
  /** Longest run of gap days, with the paper that follows it. */
  longestRun: { length: number; before: ExamRow };
  /** Gap days directly after the first paper, and directly before Algebra (2 Mar). */
  afterFirstPaper: number;
  beforeAlgebra: number;
}

export function gapDays(path: PathId): GapSummary {
  const papers = pathPapers(path);
  const byDate = new Map(papers.map((p) => [p.date, p]));
  const days: DayRow[] = [];
  const total = daysBetween(WRITTEN.start, WRITTEN.end) + 1;
  for (let i = 0; i < total; i++) days.push({ date: addDays(WRITTEN.start, i), paper: byDate.get(addDays(WRITTEN.start, i)) ?? null });

  let i = 0;
  let longest: { length: number; before: ExamRow } | null = null;
  while (i < days.length) {
    if (days[i].paper) {
      i++;
      continue;
    }
    let j = i;
    while (j < days.length && !days[j].paper) j++;
    const run = j - i;
    const next = days[j]?.paper;
    if (next) {
      for (let k = i; k < j; k++) {
        days[k].gapIndex = k - i + 1;
        days[k].gapRun = run;
        days[k].nextPaper = next;
      }
      if (!longest || run > longest.length) longest = { length: run, before: next };
    }
    i = j;
  }

  const first = papers[0];
  const algebra = papers.find((p) => p.date === "2027-03-02")!;
  const firstIdx = days.findIndex((d) => d.date === first.date);
  let after = 0;
  for (let k = firstIdx + 1; k < days.length && !days[k].paper; k++) after++;
  const algebraIdx = days.findIndex((d) => d.date === algebra.date);
  let before = 0;
  for (let k = algebraIdx - 1; k >= 0 && !days[k].paper; k--) before++;

  return {
    days,
    papers: papers.length,
    totalGapDays: days.filter((d) => !d.paper).length,
    longestRun: longest!,
    afterFirstPaper: after,
    beforeAlgebra: before,
  };
}

/** Planner figures from components/landing/content.ts (PATHS[].gapSummary). Used only by the dev assertion. */
const PLANNER_GAPS: Record<PathId, { after: number; before: number }> = {
  A: { after: 6, before: 5 },
  B: { after: 4, before: 7 },
  C: { after: 6, before: 3 },
};
const EXPECTED_TOTALS: Record<PathId, number> = { A: 20, B: 20, C: 19 };

/** Throws if the schedule data disagrees with the planner's own gap-day figures. Runs at build and in check-seo. */
export function assertScheduleMatchesPlanner(): void {
  for (const id of ["A", "B", "C"] as const) {
    const g = gapDays(id);
    if (g.totalGapDays !== EXPECTED_TOTALS[id]) throw new Error(`Path ${id}: expected ${EXPECTED_TOTALS[id]} gap days, got ${g.totalGapDays}`);
    if (g.afterFirstPaper !== PLANNER_GAPS[id].after) throw new Error(`Path ${id}: gap days after Marathi are ${g.afterFirstPaper}, planner says ${PLANNER_GAPS[id].after}`);
    if (g.beforeAlgebra !== PLANNER_GAPS[id].before) throw new Error(`Path ${id}: gap days before Algebra are ${g.beforeAlgebra}, planner says ${PLANNER_GAPS[id].before}`);
  }
}
