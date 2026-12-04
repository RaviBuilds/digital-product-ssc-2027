import Link from "next/link";
import { GapDaysTable } from "@/components/seo/GapDaysTable";
import { GuideCta } from "@/components/seo/GuideCta";
import { GuidePage } from "@/components/seo/GuidePage";
import { H2, H3, OL, P, TD, TH, TableWrap, UL } from "@/components/seo/prose";
import { ExamGap } from "@/components/landing/Previews";
import { PATH_INFO, gapDays, shortDate, shortPaper, type PathId } from "@/lib/seo/examSchedule";
import { buildMetadata } from "@/lib/seo/metadata";
import { GUIDE_PATHS } from "@/lib/seo/routes";

const PATH = GUIDE_PATHS.gapDays;
export const metadata = buildMetadata(PATH);

const linkClass = "font-semibold text-ink-900 underline decoration-marigold decoration-2 underline-offset-4";
const PATHS: readonly PathId[] = ["A", "B", "C"];

export default function Page() {
  const summaries = PATHS.map((id) => ({ id, g: gapDays(id) }));
  return (
    <GuidePage
      path={PATH}
      summary={
        <>
          Between the first paper on 15 February and the last on 15 March 2027, a Marathi-medium student gets 19 or 20 days with no paper, depending on the second language. The
          longest gaps are 6 days after Marathi on the Hindi path and 7 days before Algebra on the Sanskrit path.
        </>
      }
    >
      <H2>Gap days at a glance</H2>
      <P>
        A gap day is a day between 15 February and 15 March with no paper for you. These counts follow the Board&apos;s time table for the three common Marathi-medium paths.
      </P>
      <TableWrap>
        <table className="w-full min-w-[34rem] border-collapse">
          <thead>
            <tr>
              <th className={TH}>Path</th>
              <th className={TH}>Papers</th>
              <th className={TH}>Gap days</th>
              <th className={TH}>Longest gap</th>
              <th className={TH}>Gap days before Algebra</th>
            </tr>
          </thead>
          <tbody>
            {summaries.map(({ id, g }) => (
              <tr key={id}>
                <td className={`${TD} font-bold text-ink-900`}>{PATH_INFO[id].en}</td>
                <td className={TD}>{g.papers}</td>
                <td className={`${TD} font-bold text-ink-900`}>{g.totalGapDays}</td>
                <td className={TD}>
                  {g.longestRun.length} days, before {shortPaper(g.longestRun.before, id, "en")} ({shortDate(g.longestRun.before.date, "en")})
                </td>
                <td className={TD}>{g.beforeAlgebra}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      <P>
        The full list of paper dates is on the{" "}
        <Link href={GUIDE_PATHS.timeTable} className={linkClass}>
          full SSC 2027 time table
        </Link>
        . Your own Hall Ticket decides your papers.
      </P>

      {summaries.map(({ id }) => (
        <section key={id}>
          <H2>{`Path ${id} day by day: ${PATH_INFO[id].en.split(": ")[1]}`}</H2>
          <GapDaysTable path={id} lang="en" />
        </section>
      ))}

      <GuideCta
        guide={PATH}
        position="mid"
        href="/#previews"
        heading="This page shows how many gap days you get. The planner assigns each one."
        body="For every gap day, the planner says which subject, which chapters and which session, using the 4-session routine below."
        button="See sample pages"
        lang="en"
      />

      <H2>The 4-session gap-day routine</H2>
      <OL>
        <li>
          <strong>Sessions 1 and 2:</strong> revise the next paper, chapter by chapter.
        </li>
        <li>
          <strong>Session 3:</strong> a timed practice on that paper.
        </li>
        <li>
          <strong>Session 4:</strong> go through your mistakes from session 3.
        </li>
        <li>
          <strong>Then rest and prepare:</strong> Hall Ticket, pens, geometry box and bag, ready for tomorrow.
        </li>
      </OL>
      <H3>A page from the planner: the exam-window sequence</H3>
      <div className="mt-4">
        <ExamGap />
      </div>

      <H2>When there is only one day between papers</H2>
      <P>
        On every path there is exactly one day between Algebra (2 March) and Geometry (4 March), between Science II (11 March) and History and Political Science (13 March), and between History and Political Science and Geography (15 March). Those days are 3, 12 and 14 March. Keep them light: revise formulas, diagrams and key answers for the next paper, and sleep early. Do not start new topics.
      </P>

      <H2>Different language, vocational subject or a different paper?</H2>
      <P>
        Vocational subjects have their own paper on 16 February. If your subjects differ from the three paths above, list your papers from your Hall Ticket in date order and
        count the days between them. The planner&apos;s Custom Path has blank grids for exactly this.
      </P>
      <UL>
        <li>Count only days with no paper for you, not days with no paper for anyone.</li>
        <li>
          Plan the weeks before 15 February with the{" "}
          <Link href={GUIDE_PATHS.studyPlan} className={linkClass}>
            SSC study plan for the weeks before 15 February
          </Link>
          .
        </li>
      </UL>
    </GuidePage>
  );
}
