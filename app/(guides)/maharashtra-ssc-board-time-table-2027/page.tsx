import Link from "next/link";
import { ExamTable } from "@/components/seo/ExamTable";
import { GuideCta } from "@/components/seo/GuideCta";
import { GuidePage } from "@/components/seo/GuidePage";
import { Callout, ExternalLink, H2, H3, OL, P, UL } from "@/components/seo/prose";
import { PATH_INFO, TIMETABLE_SOURCE, gapDays, pathLine } from "@/lib/seo/examSchedule";
import { buildMetadata } from "@/lib/seo/metadata";
import { GUIDE_PATHS } from "@/lib/seo/routes";

const PATH = GUIDE_PATHS.timeTable;
export const metadata = buildMetadata(PATH);

const linkClass = "font-semibold text-ink-900 underline decoration-marigold decoration-2 underline-offset-4";

export default function Page() {
  const a = gapDays("A");
  const b = gapDays("B");
  const c = gapDays("C");
  return (
    <GuidePage
      path={PATH}
      updatedNote={`Checked against the Board's time table notice dated ${TIMETABLE_SOURCE.noticeDate}`}
      summary={
        <>
          The Maharashtra SSC (Class 10) written exams run from Monday 15 February to Monday 15 March 2027. Practical, oral and internal assessments are from 28 January
          to 13 February. Most papers are in the morning shift, 11:00 AM to 2:00 PM. The Board released the time table on {TIMETABLE_SOURCE.releasedLabel}.
        </>
      }
    >
      <Callout title="SSC 2027 time table at a glance">
        <UL>
          <li>
            <strong>Written exams:</strong> 15 February to 15 March 2027 (Monday to Monday).
          </li>
          <li>
            <strong>Practical, oral, graded and internal assessments:</strong> 28 January to 13 February 2027, at your school.
          </li>
          <li>
            <strong>Shifts:</strong> morning 11:00 AM to 2:00 PM, afternoon 3:00 PM to 6:00 PM (only German and French on 15 February).
          </li>
          <li>
            <strong>Released:</strong> {TIMETABLE_SOURCE.releasedLabel} on mahahsscboard.in, under Latest Notifications.
          </li>
        </UL>
      </Callout>

      <H2>Maharashtra SSC time table 2027: full subject-wise dates</H2>
      <P>Every written paper in date order, as listed in the Board&apos;s notice.</P>
      <ExamTable lang="en" />

      <H2>Your papers in order: Marathi-medium language paths</H2>
      <P>
        Marathi-medium students sit Marathi, English and a second language that is Hindi, Sanskrit or a composite course. The Maths, Science and Social Science papers
        are the same on every path. Your own Hall Ticket decides your papers.
      </P>
      <H3>{PATH_INFO.A.en}</H3>
      <P>{pathLine("A", "en")}. That is {a.totalGapDays} days without a paper between 15 February and 15 March.</P>
      <H3>{PATH_INFO.B.en}</H3>
      <P>{pathLine("B", "en")}. That is {b.totalGapDays} days without a paper.</P>
      <H3>{PATH_INFO.C.en}</H3>
      <P>{pathLine("C", "en")}. That is {c.totalGapDays} days without a paper.</P>
      <P>
        Those free days matter as much as the papers. See{" "}
        <Link href={GUIDE_PATHS.gapDays} className={linkClass}>
          how many gap days you get between papers
        </Link>{" "}
        and what to do on each one.
      </P>

      <GuideCta
        guide={PATH}
        position="mid"
        href="/#previews"
        heading="Your dates are fixed. Now fix your days."
        body="The planner turns these dates into a day-by-day schedule of 45-minute sessions, from 30 November 2026 to 15 March 2027."
        button="See sample pages"
        lang="en"
      />

      <H2>SSC 2027 practical, oral and internal assessment dates</H2>
      <P>
        Practicals, orals and internal assessments for Class 10 take place from 28 January to 13 February 2027, before the written papers begin. Your school fixes the exact
        slot for each subject, so ask your class teacher for your dates and write them next to your study plan.
      </P>

      <H2>SSC 2027 exam timings and exam-day checklist</H2>
      <P>The morning shift runs from 11:00 AM to 2:00 PM and the afternoon shift from 3:00 PM to 6:00 PM. Check your Hall Ticket for the time of each paper.</P>
      <UL>
        <li>Keep your Hall Ticket safe and check the date, subject and centre the evening before.</li>
        <li>Pack pens, pencils, a geometry box and any other items your school has listed.</li>
        <li>Reach the centre early, and follow the instructions your school and the Board give.</li>
        <li>Sleep well the night before. A calm last evening helps more than one extra chapter.</li>
      </UL>

      <H2>SSC hall ticket 2027</H2>
      <P>
        The Board sends Class 10 hall tickets to schools, and students collect them there, usually in January. The date for 2027 has not been announced, so this page does not
        guess one. It will be updated when the Board publishes it.
      </P>

      <H2>How to download the official time table PDF</H2>
      <OL>
        <li>
          Open the Board&apos;s website, <ExternalLink href={TIMETABLE_SOURCE.url}>mahahsscboard.in</ExternalLink>, and go to Latest Notifications.
        </li>
        <li>
          Find the notice titled &quot;{TIMETABLE_SOURCE.noticeTitle}&quot;, dated {TIMETABLE_SOURCE.noticeDate}.
        </li>
        <li>Open the PDF and save it. No login is needed.</li>
      </OL>

      <H2>What this time table means for your study plan</H2>
      <P>
        Languages come first in the exam window, and Maths, Science and Social Science come last, so the core subjects get the longest preparation time. Work backwards from the
        dates above with a{" "}
        <Link href={GUIDE_PATHS.studyPlan} className={linkClass}>
          60-day study plan built on these dates
        </Link>
        .
      </P>
      <P>
        Parents can read this in Marathi:{" "}
        <Link href={GUIDE_PATHS.marathi} lang="mr" className={linkClass}>
          मराठीत वाचा: दहावी वेळापत्रक 2027
        </Link>
        .
      </P>
    </GuidePage>
  );
}
