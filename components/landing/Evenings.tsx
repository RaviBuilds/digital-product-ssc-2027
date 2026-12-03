"use client";

import { useT } from "./i18n";
import { Section, Tick } from "./ui";

/** Before and after, written on a ruled notebook page: the questions at home change once the day is planned. */
export function Evenings() {
  const t = useT();
  const before = [
    t("What should I study today?", "आज काय अभ्यास करायचा?"),
    t("How many hours did you study?", "किती तास अभ्यास केलास?"),
    t("The exam is close. How much is left?", "पेपर जवळ आला, अजून किती बाकी?"),
  ];
  const after = [
    {
      text: t("Today's sessions are already on the weekly card.", "आजची सत्रे आठवड्याच्या कार्डवर आधीच लिहिलेली."),
      ref: t("Pages 18–28", "पाने 18–28"),
    },
    {
      text: t("“What does this week's card say?”", "“या आठवड्याचे कार्ड काय सांगते?”"),
      ref: t("Parent section", "पालक विभाग"),
    },
    {
      text: t("Every gap day between papers has a set routine.", "दोन पेपरमधल्या प्रत्येक दिवसाचा क्रम ठरलेला."),
      ref: t("Pages 36–40", "पाने 36–40"),
    },
  ];

  return (
    <Section
      id="evenings"
      index={1}
      kicker={t("Evenings at home", "घरातली संध्याकाळ")}
      title={t("The evening questions change.", "संध्याकाळचे प्रश्न बदलतात.")}
      intro={t(
        "What to do each day is already written in the planner, so the questions at home change too.",
        "रोज काय करायचे ते प्लॅनरमध्ये आधीच लिहिलेले असते. त्यामुळे घरात विचारायचे प्रश्नही बदलतात.",
      )}
    >
      <div className="ruled shadow-sheet overflow-hidden rounded-[6px] ring-1 ring-ink-900/10 md:grid md:grid-cols-2">
        <div className="pb-[2.75rem] pl-[3.4rem] pr-5 pt-[2.75rem] md:pr-10">
          <div className="translate-y-[0.5rem]">
            <p className="text-[0.8125rem] font-extrabold uppercase leading-[2.75rem] tracking-[0.16em] text-pen">{t("Before", "आधी")}</p>
            <ul className="font-hand text-[1.3rem] leading-[2.75rem] text-ink/75 md:text-[1.45rem]">
              {before.map((b) => (
                <li key={b}>
                  <span className="pen-strike">{b}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="pb-[2.75rem] pl-[3.4rem] pr-5 md:border-l-2 md:border-dashed md:border-ink-900/15 md:pl-10 md:pr-10 md:pt-[2.75rem]">
          <div className="translate-y-[0.5rem]">
            <p className="text-[0.8125rem] font-extrabold uppercase leading-[2.75rem] tracking-[0.16em] text-teal">
              {t("With the planner", "प्लॅनरसोबत")}
            </p>
            <ul className="leading-[2.75rem]">
              {after.map((a) => (
                <li key={a.ref} className="flex gap-2.5">
                  <Tick className="mt-3 text-teal" />
                  <span className="text-[1.0625rem] font-bold text-ink-900 md:text-lg">
                    {a.text}{" "}
                    <span className="whitespace-nowrap rounded-[4px] bg-marigold-soft px-1.5 py-0.5 align-middle text-[0.75rem] font-bold leading-none text-saffron-deep">
                      {a.ref}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </Section>
  );
}
