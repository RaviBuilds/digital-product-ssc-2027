import { EXAM_SCHEDULE, SHIFTS, shortDate, weekday } from "@/lib/seo/examSchedule";
import type { RouteLang } from "@/lib/seo/routes";
import { TD, TH, TableWrap } from "./prose";

/** The Board's subject-wise time table, rendered from lib/seo/examSchedule.ts. */
export function ExamTable({ lang }: { lang: RouteLang }) {
  const mr = lang === "mr";
  return (
    <TableWrap caption={mr ? "स्रोत: बोर्डाचे 07/11/2026 चे वेळापत्रक. अंतिम तारखा शाळेचे वेळापत्रक व हॉल तिकिटावरून तपासा." : "Source: the Board's time table notice dated 07/11/2026. Confirm final dates with your school and Hall Ticket."}>
      <table className="w-full min-w-[34rem] border-collapse">
        <thead>
          <tr>
            <th className={TH}>{mr ? "तारीख" : "Date"}</th>
            <th className={TH}>{mr ? "वार" : "Day"}</th>
            <th className={TH}>{mr ? "विषय" : "Paper"}</th>
            <th className={TH}>{mr ? "सत्र" : "Shift"}</th>
          </tr>
        </thead>
        <tbody>
          {EXAM_SCHEDULE.map((r) => (
            <tr key={`${r.date}-${r.paper.en}`}>
              <td className={`${TD} whitespace-nowrap font-bold text-ink-900`}>
                <time dateTime={r.date}>{shortDate(r.date, lang)}</time>
              </td>
              <td className={`${TD} whitespace-nowrap`}>{weekday(r.date, lang)}</td>
              <td className={TD}>{mr ? r.paper.mr : r.paper.en}</td>
              <td className={`${TD} whitespace-nowrap`}>
                {r.shift === "morning" ? (mr ? "सकाळ" : "Morning") : mr ? "दुपार" : "Afternoon"}
                <span className="block text-[0.8125rem] text-ink/65">{mr ? SHIFTS[r.shift].mr : SHIFTS[r.shift].en}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}
