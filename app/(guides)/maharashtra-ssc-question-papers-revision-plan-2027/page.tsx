import Link from "next/link";
import { GuideCta } from "@/components/seo/GuideCta";
import { GuidePage } from "@/components/seo/GuidePage";
import { Callout, ExternalLink, H2, H3, OL, P, TD, TH, TableWrap, UL } from "@/components/seo/prose";
import { MistakeLog } from "@/components/landing/Previews";
import { buildMetadata } from "@/lib/seo/metadata";
import { GUIDE_PATHS } from "@/lib/seo/routes";
import { TIMETABLE_SOURCE } from "@/lib/seo/examSchedule";

const PATH = GUIDE_PATHS.papers;
export const metadata = buildMetadata(PATH);

const linkClass = "font-semibold text-ink-900 underline decoration-marigold decoration-2 underline-offset-4";

const CALENDAR = [
  { week: "1", dates: "4–10 Jan", papers: "Algebra ×2, Geometry ×2" },
  { week: "2", dates: "11–17 Jan", papers: "Science I ×2, Science II ×2" },
  { week: "3", dates: "18–24 Jan", papers: "History and Political Science ×2, Geography ×2" },
  {
    week: "4–6",
    dates: "25 Jan–14 Feb",
    papers: "Marathi, English, and Hindi or Sanskrit ×2 each, plus one more of each core paper. Practicals and orals happen at school in this window (28 Jan–13 Feb).",
  },
] as const;

export default function Page() {
  return (
    <GuidePage
      path={PATH}
      ctaNote="The planner does not include question papers."
      summary={
        <>
          Solve at least three timed papers for each written paper before 15 February 2027, starting with Maths in the first week of January. Check every answer against the model
          answer or your teacher&apos;s key, and log each mistake by type. This page does not host question-paper PDFs. It lists where to get them and how to use them.
        </>
      }
    >
      <H2>Where to get Maharashtra SSC question papers with answers</H2>
      <UL>
        <li>
          <strong>The Board&apos;s website,</strong> <ExternalLink href={TIMETABLE_SOURCE.url}>mahahsscboard.in</ExternalLink>, for the sample papers and notices the Board publishes.
        </li>
        <li>
          <strong>Your school&apos;s prelim and unit-test papers,</strong> with the teacher&apos;s answer key. These match what your teachers expect.
        </li>
        <li>
          <strong>Balbharati textbooks</strong> (<ExternalLink href="https://ebalbharati.in">ebalbharati.in</ExternalLink>): the exercises and review questions in each chapter.
        </li>
      </UL>
      <P>
        Papers on other websites may be incomplete or have wrong answers, so check any answer key against your textbook or your teacher before you trust it.
      </P>

      <H2>Check your paper pattern</H2>
      <P>
        Before you start, ask your teacher for the paper blueprint of each subject: how the marks are split across sections and how many questions have a choice. Solve each paper
        in the same section order the Board uses.
      </P>

      <H2>How many papers to solve, and when</H2>
      <P>
        Aim for three timed papers for each of the nine written papers (Marathi, your second language, English, Algebra, Geometry, Science I, Science II, History and Political Science,
        Geography). That is about 27 papers between 4 January and 14 February.
      </P>
      <TableWrap caption="Mock-test calendar. If you start late, halve the number of papers and keep the order.">
        <table className="w-full min-w-[28rem] border-collapse">
          <thead>
            <tr>
              <th className={TH}>Week</th>
              <th className={TH}>Dates (2027)</th>
              <th className={TH}>Papers to solve (timed)</th>
            </tr>
          </thead>
          <tbody>
            {CALENDAR.map((r) => (
              <tr key={r.week}>
                <td className={`${TD} font-bold text-ink-900`}>{r.week}</td>
                <td className={`${TD} whitespace-nowrap`}>{r.dates}</td>
                <td className={TD}>{r.papers}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>

      <GuideCta
        guide={PATH}
        position="mid"
        href="/#previews"
        heading="The planner tells you which paper to solve on which day"
        body="It also keeps the mistake log. It is a schedule to use with your own question papers, not a set of papers."
        button="See sample pages"
        lang="en"
      />

      <H2>How to solve a paper under exam conditions</H2>
      <OL>
        <li>Sit down at 11:00 AM on a weekend, because most SSC papers start in the morning shift.</li>
        <li>Use the full time allowed and stop when it is up. Keep your phone in another room.</li>
        <li>Answer in the order the Board&apos;s paper uses, and draw every diagram, map and graph the question asks for.</li>
        <li>Mark the questions you skipped or guessed before you look at the answers.</li>
      </OL>

      <H2>How to check a paper and keep a mistake log</H2>
      <P>
        Go through every answer against the key. For each mistake, write the subject, the chapter, what went wrong and the reason: did not understand, careless slip, ran out of time,
        or still to learn. Then solve the question again a few days later. Chapters that appear again and again go to the top of your Sunday planning.
      </P>
      <H3>A page from the planner: the mistake log</H3>
      <div className="mt-4">
        <MistakeLog />
      </div>

      <H2>Common mistakes in the last 60 days</H2>
      <UL>
        <li>Reading answers instead of writing them.</li>
        <li>Skipping diagrams, maps and graphs because they take time.</li>
        <li>Solving papers before revising the chapter, which only shows what you already know you do not know.</li>
        <li>Not timing the paper, so the real exam is the first time you feel the clock.</li>
      </UL>
      <Callout>
        Plan the weeks around these papers with the{" "}
        <Link href={GUIDE_PATHS.studyPlan} className={linkClass}>
          60-day SSC study plan
        </Link>
        , and check the date of each paper in the{" "}
        <Link href={GUIDE_PATHS.timeTable} className={linkClass}>
          exam dates for every paper
        </Link>
        .
      </Callout>
    </GuidePage>
  );
}
