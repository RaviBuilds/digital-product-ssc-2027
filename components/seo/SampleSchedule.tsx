import type { RouteLang } from "@/lib/seo/routes";
import { TD, TH, TableWrap } from "./prose";

type Row = { time: string; cells: [string, string, string] | null; label?: string };

const EN: { heads: [string, string, string, string]; rows: Row[]; caption: string } = {
  heads: ["Time", "Day 1", "Day 2", "Day 3"],
  rows: [
    { time: "5:30–6:15 PM", cells: ["Algebra: one pending chapter, textbook practice set", "Geometry: one theorem set and 10 problems", "Science II: one chapter and its diagrams"] },
    { time: "6:15–6:25 PM", cells: null, label: "Break" },
    { time: "6:25–7:10 PM", cells: ["Science I: revise one chapter, draw 2 diagrams", "History and Political Science: one chapter, write 5 short answers", "Geography: one chapter, map and graph practice"] },
    { time: "7:10–8:00 PM", cells: null, label: "Dinner and rest" },
    { time: "8:00–8:45 PM", cells: ["Marathi: one grammar topic and one writing task", "English: one writing skill (letter or report)", "Hindi or Sanskrit: one lesson and its grammar"] },
    { time: "8:45–9:00 PM", cells: ["Tick today's boxes, write tomorrow's 3 sessions", "Tick today's boxes, write tomorrow's 3 sessions", "Tick today's boxes, write tomorrow's 3 sessions, then 15 minutes on the mistake log"] },
  ],
  caption: "A sample in the same 45-minute format the planner uses (Balanced pace, school day). The planner sets every day from 30 November 2026 to 15 March 2027.",
};

const MR: typeof EN = {
  heads: ["वेळ", "दिवस 1", "दिवस 2", "दिवस 3"],
  rows: [
    { time: "सायं. 5:30–6:15", cells: ["बीजगणित: प्रलंबित एक धडा, पाठ्यपुस्तकातील सराव संच", "भूमिती: एक प्रमेय संच आणि 10 उदाहरणे", "विज्ञान भाग 2: एक धडा आणि त्यातील आकृत्या"] },
    { time: "सायं. 6:15–6:25", cells: null, label: "विश्रांती" },
    { time: "सायं. 6:25–7:10", cells: ["विज्ञान भाग 1: एका धड्याची उजळणी, 2 आकृत्या काढा", "इतिहास व राज्यशास्त्र: एक धडा, 5 छोटी उत्तरे लिहा", "भूगोल: एक धडा, नकाशा व आलेख सराव"] },
    { time: "सायं. 7:10–8:00", cells: null, label: "जेवण आणि आराम" },
    { time: "रात्री 8:00–8:45", cells: ["मराठी: एक व्याकरण घटक आणि एक लेखन सराव", "इंग्रजी: एक लेखन कौशल्य (पत्र किंवा अहवाल)", "हिंदी किंवा संस्कृत: एक पाठ आणि त्याचे व्याकरण"] },
    { time: "रात्री 8:45–9:00", cells: ["आजच्या चौकोनांवर खूण करा, उद्याची 3 सत्रे लिहा", "आजच्या चौकोनांवर खूण करा, उद्याची 3 सत्रे लिहा", "आजच्या चौकोनांवर खूण करा, उद्याची 3 सत्रे लिहा, मग 15 मिनिटे चुकांची नोंद"] },
  ],
  caption: "प्लॅनरच्या 45 मिनिटांच्या सत्रांसारखाच एक नमुना (मध्यम वेळ, शाळेचा दिवस). प्लॅनरमध्ये 30 नोव्हेंबर 2026 ते 15 मार्च 2027 पर्यंतचा प्रत्येक दिवस ठरलेला आहे.",
};

/** Free 3-day sample timetable (Balanced pace). The free value block on the study-plan and Marathi pages. */
export function SampleSchedule({ lang }: { lang: RouteLang }) {
  const d = lang === "mr" ? MR : EN;
  return (
    <TableWrap caption={d.caption}>
      <table className="w-full min-w-[36rem] border-collapse">
        <thead>
          <tr>
            {d.heads.map((h) => (
              <th key={h} className={TH}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {d.rows.map((r) =>
            r.cells ? (
              <tr key={r.time}>
                <td className={`${TD} whitespace-nowrap font-bold text-ink-900`}>{r.time}</td>
                {r.cells.map((c, i) => (
                  <td key={i} className={TD}>
                    {c}
                  </td>
                ))}
              </tr>
            ) : (
              <tr key={r.time} className="bg-cream/70">
                <td className={`${TD} whitespace-nowrap font-bold text-ink-900`}>{r.time}</td>
                <td colSpan={3} className={`${TD} text-ink/75`}>
                  {r.label}
                </td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </TableWrap>
  );
}
