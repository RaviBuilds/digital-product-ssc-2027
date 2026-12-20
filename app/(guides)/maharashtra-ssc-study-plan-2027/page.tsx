import Link from "next/link";
import { GuideCta } from "@/components/seo/GuideCta";
import { GuidePage } from "@/components/seo/GuidePage";
import { Callout, H2, H3, OL, P, TD, TH, TableWrap } from "@/components/seo/prose";
import { SampleSchedule } from "@/components/seo/SampleSchedule";
import { PACES, PHASES } from "@/components/landing/content";
import { WeeklyCard } from "@/components/landing/Previews";
import { WRITTEN, daysBetween, shortDate } from "@/lib/seo/examSchedule";
import { buildMetadata } from "@/lib/seo/metadata";
import { GUIDE_PATHS } from "@/lib/seo/routes";

const PATH = GUIDE_PATHS.studyPlan;
export const metadata = buildMetadata(PATH);

const linkClass = "font-semibold text-ink-900 underline decoration-marigold decoration-2 underline-offset-4";

/** Start dates for the "how many days are left" table. Counted from the exam dates at build time. */
const START_DATES = ["2026-12-15", "2027-01-01", "2027-01-15", "2027-02-01"] as const;

export default function Page() {
  return (
    <GuidePage
      path={PATH}
      summary={
        <>
          From mid-December you have about 60 days before the first SSC paper on 15 February 2027. Split them into four blocks: finish pending chapters, revise and test the core
          subjects, practise language papers alongside school practicals, then follow a fixed routine through the exam window. Study in 45-minute sessions with 10-minute breaks.
        </>
      }
    >
      <H2>How many days are left?</H2>
      <P>
        Days to the first written paper ({shortDate(WRITTEN.start, "en")}) and to the last ({shortDate(WRITTEN.end, "en")}), counted from four common start dates. Check the dates against the{" "}
        <Link href={GUIDE_PATHS.timeTable} className={linkClass}>
          SSC 2027 time table
        </Link>
        .
      </P>
      <TableWrap>
        <table className="w-full min-w-[26rem] border-collapse">
          <thead>
            <tr>
              <th className={TH}>If you start on</th>
              <th className={TH}>Days to 15 Feb 2027</th>
              <th className={TH}>Days to 15 Mar 2027</th>
            </tr>
          </thead>
          <tbody>
            {START_DATES.map((d) => (
              <tr key={d}>
                <td className={`${TD} font-bold text-ink-900`}>{shortDate(d, "en")}</td>
                <td className={TD}>{daysBetween(d, WRITTEN.start)}</td>
                <td className={TD}>{daysBetween(d, WRITTEN.end)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>

      <H2>The 60-day plan in four blocks</H2>
      <P>The blocks follow the order of the exam window: the core subjects get their revision and mock papers first, and the languages come closest to their papers.</P>
      <TableWrap>
        <table className="w-full min-w-[30rem] border-collapse">
          <thead>
            <tr>
              <th className={TH}>Block</th>
              <th className={TH}>Dates</th>
              <th className={TH}>What to do</th>
            </tr>
          </thead>
          <tbody>
            {PHASES.map((p) => (
              <tr key={p.n}>
                <td className={`${TD} whitespace-nowrap font-bold text-ink-900`}>
                  {p.n}. {p.weeks}
                </td>
                <td className={`${TD} whitespace-nowrap`}>{p.dates}</td>
                <td className={TD}>{p.english}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      <P>If you start later, join the plan at the block that matches today&apos;s date and skip the earlier ones.</P>

      <H2>How many hours a day? Pick a pace</H2>
      <P>One session is 45 minutes of study followed by a 10-minute break. Choose the pace your week can actually hold.</P>
      <TableWrap>
        <table className="w-full min-w-[26rem] border-collapse">
          <thead>
            <tr>
              <th className={TH}>Pace</th>
              <th className={TH}>Sessions a week</th>
              <th className={TH}>Study time a week</th>
            </tr>
          </thead>
          <tbody>
            {PACES.map((p) => (
              <tr key={p.id}>
                <td className={`${TD} font-bold text-ink-900`}>{p.english}</td>
                <td className={TD}>{p.perWeek}</td>
                <td className={TD}>{p.hours}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>

      <H2>How to split sessions across the six subjects</H2>
      <P>
        Every subject has its own written paper, so give each of the six (Maths, Science, Social Science, Marathi, your second language and English) a place in the week. Put more
        sessions on the subjects that you find hardest, not on the ones you enjoy.
      </P>
      <Callout title="The Sunday rule">
        On Sunday, choose next week&apos;s chapters. Chapters that keep appearing in your mistake log go first.
      </Callout>

      <H2>Free 3-day sample timetable</H2>
      <P>Here is what three study days can look like at the Balanced pace on a school day.</P>
      <SampleSchedule lang="en" />

      <GuideCta
        guide={PATH}
        position="mid"
        href="/#previews"
        heading="This was 3 days. The planner has all 106 already set."
        body="Every day from 30 November 2026 to 15 March 2027, with your subjects, sessions and gap-day routines already written in."
        button="See sample pages"
        lang="en"
      />

      <H3>A page from the planner: the weekly card</H3>
      <div className="mt-4">
        <WeeklyCard />
      </div>

      <Callout title="Studying Maths and Science in English? Semi-English edition included">
        Semi-English students get the same dates and the same 52-page plan with English labels for Maths and Science, plus Marathi notes for parents on pages 3, 5 and 43.
        Both editions come in the one ₹149 purchase.
      </Callout>

      <H2>Starting late? December, January or February</H2>
      <P>
        It is not too late. Start on any day, finish the setup in two days, and go straight to the current week. You do not need to make up the weeks you missed. The plan keeps
        working up to the last paper on 15 March 2027.
      </P>

      <H2>Three rules that keep a 60-day plan on track</H2>
      <OL>
        <li>
          <strong>Fixed sessions.</strong> Work in 45-minute sessions with 10-minute breaks, and decide the sessions for tomorrow before you sleep tonight.
        </li>
        <li>
          <strong>Sunday planning.</strong> Spend 15 minutes choosing the next week&apos;s chapters, so no evening starts with &quot;what should I study?&quot;.
        </li>
        <li>
          <strong>A mistake log.</strong> Write each mistake with a reason: did not understand, careless slip, ran out of time, or still to learn. Repeated mistakes decide next week&apos;s chapters.
        </li>
      </OL>
      <P>
        Next, plan how you will practise: see the{" "}
        <Link href={GUIDE_PATHS.papers} className={linkClass}>
          question paper practice plan
        </Link>
        . In the exam window itself, learn{" "}
        <Link href={GUIDE_PATHS.gapDays} className={linkClass}>
          what to do on each gap day
        </Link>
        .
      </P>
      <P>
        Parents can read the schedule in Marathi:{" "}
        <Link href={GUIDE_PATHS.marathi} lang="mr" className={linkClass}>
          मराठीत वाचा: दहावी वेळापत्रक 2027
        </Link>
        .
      </P>
    </GuidePage>
  );
}
