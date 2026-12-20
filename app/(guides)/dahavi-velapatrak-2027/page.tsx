import Link from "next/link";
import { GuideCta } from "@/components/seo/GuideCta";
import { ExamTable } from "@/components/seo/ExamTable";
import { GuidePage } from "@/components/seo/GuidePage";
import { Callout, H2, H3, OL, P, TD, TH, TableWrap, UL } from "@/components/seo/prose";
import { SampleSchedule } from "@/components/seo/SampleSchedule";
import { PACES, PHASES } from "@/components/landing/content";
import { WeeklyCard } from "@/components/landing/Previews";
import { PATH_INFO, TIMETABLE_SOURCE, gapDays, pathLine } from "@/lib/seo/examSchedule";
import { buildMetadata } from "@/lib/seo/metadata";
import { GUIDE_PATHS } from "@/lib/seo/routes";

const PATH = GUIDE_PATHS.marathi;
export const metadata = buildMetadata(PATH);

const linkClass = "font-semibold text-ink-900 underline decoration-marigold decoration-2 underline-offset-4";

export default function Page() {
  const a = gapDays("A");
  const b = gapDays("B");
  const c = gapDays("C");
  return (
    <GuidePage
      path={PATH}
      updatedNote={`बोर्डाच्या ${TIMETABLE_SOURCE.noticeDate} च्या वेळापत्रकानुसार तपासले`}
      summary={
        <>
          दहावीची लेखी परीक्षा सोमवार, 15 फेब्रुवारी 2027 ला सुरू होऊन सोमवार, 15 मार्च 2027 ला संपते. प्रात्यक्षिक, तोंडी परीक्षा आणि अंतर्गत मूल्यमापन 28 जानेवारी ते 13 फेब्रुवारी 2027
          दरम्यान होते. खाली सर्व पेपरच्या तारखा आणि उरलेल्या दिवसांचे अभ्यास नियोजन दिले आहे.
        </>
      }
    >
      <H2>दहावी बोर्ड परीक्षा वेळापत्रक 2027</H2>
      <P>बोर्डाने {TIMETABLE_SOURCE.releasedLabelMr} रोजी प्रसिद्ध केलेले वेळापत्रक, तारखेनुसार.</P>
      <ExamTable lang="mr" />

      <H2>पेपरची वेळ आणि प्रात्यक्षिक परीक्षा</H2>
      <UL>
        <li>सकाळचे सत्र: 11:00 ते 2:00. दुपारचे सत्र: 3:00 ते 6:00 (15 फेब्रुवारीला फक्त जर्मन आणि फ्रेंच).</li>
        <li>प्रात्यक्षिक, तोंडी, श्रेणी आणि अंतर्गत मूल्यमापन: 28 जानेवारी ते 13 फेब्रुवारी 2027, तुमच्या शाळेत. तुमच्या विषयांच्या तारखा वर्गशिक्षकांकडून विचारून घ्या.</li>
        <li>प्रत्येक पेपरची अचूक वेळ आणि केंद्र हॉल तिकिटावर पाहा.</li>
      </UL>

      <H2>मराठी माध्यम: तुमच्या पेपरचा क्रम</H2>
      <P>गणित, विज्ञान आणि सामाजिक शास्त्रांचे पेपर सर्व मार्गांसाठी सारखेच आहेत. फरक फक्त भाषा विषयांच्या पेपरचा आहे. तुमचे विषय हॉल तिकिटावरून पक्के करा.</P>
      <H3>{PATH_INFO.A.mr}</H3>
      <P>
        {pathLine("A", "mr")}. 15 फेब्रुवारी ते 15 मार्च या काळात पेपर नसलेले दिवस: {a.totalGapDays}.
      </P>
      <H3>{PATH_INFO.B.mr}</H3>
      <P>
        {pathLine("B", "mr")}. पेपर नसलेले दिवस: {b.totalGapDays}.
      </P>
      <H3>{PATH_INFO.C.mr}</H3>
      <P>
        {pathLine("C", "mr")}. पेपर नसलेले दिवस: {c.totalGapDays}.
      </P>
      <P>
        या मधल्या दिवसांचे रोजचे नियोजन इंग्रजीत येथे आहे:{" "}
        <Link href={GUIDE_PATHS.gapDays} lang="en" className={linkClass}>
          Gap days between papers
        </Link>
        .
      </P>

      <H2>दहावी अभ्यास नियोजन: उरलेल्या दिवसांचे 4 टप्पे</H2>
      <TableWrap>
        <table className="w-full min-w-[30rem] border-collapse">
          <thead>
            <tr>
              <th className={TH}>टप्पा</th>
              <th className={TH}>तारखा</th>
              <th className={TH}>काय करायचे</th>
            </tr>
          </thead>
          <tbody>
            {PHASES.map((p) => (
              <tr key={p.n}>
                <td className={`${TD} whitespace-nowrap font-bold text-ink-900`}>
                  {p.n}. {p.weeksMr}
                </td>
                <td className={`${TD} whitespace-nowrap`}>{p.datesMr}</td>
                <td className={TD}>
                  <span className="font-bold text-ink-900">{p.marathi}.</span> {p.englishMr}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>

      <H2>रोज किती अभ्यास करावा?</H2>
      <P>1 सत्र म्हणजे 45 मिनिटे अभ्यास आणि 10 मिनिटे विश्रांती. तुमच्या आठवड्याला झेपेल असा वेग निवडा.</P>
      <TableWrap>
        <table className="w-full min-w-[26rem] border-collapse">
          <thead>
            <tr>
              <th className={TH}>वेग</th>
              <th className={TH}>आठवड्याला सत्रे</th>
              <th className={TH}>आठवड्याला अभ्यासाचा वेळ</th>
            </tr>
          </thead>
          <tbody>
            {PACES.map((p) => (
              <tr key={p.id}>
                <td className={`${TD} font-bold text-ink-900`}>{p.marathi}</td>
                <td className={TD}>{p.perWeek}</td>
                <td className={TD}>{p.hoursMr}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>

      <H2>3 दिवसांचे मोफत नमुना वेळापत्रक</H2>
      <P>मध्यम वेगाने, शाळेच्या दिवशी तीन दिवस असे दिसू शकतात.</P>
      <SampleSchedule lang="mr" />

      <GuideCta
        guide={PATH}
        position="mid"
        href="/#previews"
        heading="हे 3 दिवस झाले. प्लॅनरमध्ये 15 मार्चपर्यंतचे सगळे 106 दिवस ठरलेले आहेत."
        body="30 नोव्हेंबर 2026 ते 15 मार्च 2027 पर्यंतचा प्रत्येक दिवस, तुमचे विषय, सत्रे आणि गॅप दिवसांचा क्रम आधीच लिहिलेला."
        button="नमुना पाने पाहा"
        lang="mr"
      />

      <H3>प्लॅनरचे एक पान: आठवड्याचे कार्ड</H3>
      <div className="mt-4">
        <WeeklyCard />
      </div>

      <Callout title="गणित आणि विज्ञान इंग्रजीतून शिकता? Semi-English आवृत्ती समाविष्ट">
        Semi-English विद्यार्थ्यांसाठी तारखा आणि 52 पानांचा आराखडा तोच आहे. फक्त गणित व विज्ञानाची नावे इंग्रजीत आहेत आणि पालकांसाठी मराठी अर्थ पाने 3, 5 आणि 43 वर दिले आहेत.
        एकाच ₹149 च्या खरेदीत मराठी माध्यम आणि Semi-English माध्यम, दोन्ही आवृत्त्या मिळतात.
      </Callout>

      <H2>पालकांनी काय करावे?</H2>
      <OL>
        <li>रोज &quot;किती तास अभ्यास केलास?&quot; विचारण्याऐवजी विचारा: &quot;या आठवड्याचे कार्ड काय सांगते?&quot;</li>
        <li>अभ्यासाच्या सत्रांमध्ये फोन दुसऱ्या खोलीत ठेवा.</li>
        <li>रविवारी 15 मिनिटे एकत्र बसून पुढच्या आठवड्याचे धडे ठरवा.</li>
        <li>झोप पुरेशी होईल याची काळजी घ्या. थकलेल्या मनाने केलेला अभ्यास टिकत नाही.</li>
        <li>प्रत्येक पेपरच्या आदल्या दिवशी हॉल तिकिट, पेन आणि इतर साहित्य एकत्र तपासा.</li>
      </OL>
      <P>
        आणखी माहिती इंग्रजीत:{" "}
        <Link href={GUIDE_PATHS.studyPlan} lang="en" className={linkClass}>
          60-day SSC study plan
        </Link>{" "}
        आणि{" "}
        <Link href={GUIDE_PATHS.timeTable} lang="en" className={linkClass}>
          English: SSC 2027 time table
        </Link>
        .
      </P>
    </GuidePage>
  );
}
