import { gapDays, shortDate, shortPaper, weekday, type PathId } from "@/lib/seo/examSchedule";
import { TD, TH, TableWrap } from "./prose";

/** Day-by-day table for one path, 15 Feb to 15 Mar: either the paper, or "Gap day n of m before <next paper>". */
export function GapDaysTable({ path, lang }: { path: PathId; lang: "en" | "mr" }) {
  const mr = lang === "mr";
  const { days } = gapDays(path);
  return (
    <TableWrap>
      <table className="w-full min-w-[28rem] border-collapse">
        <thead>
          <tr>
            <th className={TH}>{mr ? "तारीख" : "Date"}</th>
            <th className={TH}>{mr ? "वार" : "Day"}</th>
            <th className={TH}>{mr ? "या दिवशी" : "On this day"}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.date} className={d.paper ? "bg-marigold-soft/60" : ""}>
              <td className={`${TD} whitespace-nowrap font-bold text-ink-900`}>
                <time dateTime={d.date}>{shortDate(d.date, lang)}</time>
              </td>
              <td className={`${TD} whitespace-nowrap`}>{weekday(d.date, lang)}</td>
              <td className={TD}>
                {d.paper ? (
                  <span className="font-bold text-ink-900">
                    {mr ? "पेपर: " : "Paper: "}
                    {shortPaper(d.paper, path, lang)}
                  </span>
                ) : (
                  <span>
                    {mr
                      ? `गॅप दिवस ${d.gapRun} पैकी ${d.gapIndex}, पुढचा पेपर: ${shortPaper(d.nextPaper!, path, lang)} (${shortDate(d.nextPaper!.date, lang)})`
                      : `Gap day ${d.gapIndex} of ${d.gapRun}, before ${shortPaper(d.nextPaper!, path, lang)} (${shortDate(d.nextPaper!.date, lang)})`}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}
