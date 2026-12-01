"use client";

import { PRODUCT } from "@/lib/config";
import { useT } from "./i18n";
import { Container } from "./ui";

/** Short, factual note on who is behind the planner and how to reach them. No testimonials or claims. */
export function CreatorNote() {
  const t = useT();
  const email = PRODUCT.email.supportEmail;
  return (
    <section aria-labelledby="why-built" className="bg-white py-10 md:py-12">
      <Container>
        <div className="mx-auto max-w-3xl rounded-2xl border border-line bg-paper p-5 md:p-6">
          <h2 id="why-built" className="text-lg font-extrabold text-navy">
            {t("Why we built this planner", "आम्ही हा प्लॅनर का बनवला")}
          </h2>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-ink">
            <li>
              {t(
                "Built independently around the official 2027 board timetable, not copied from any publisher.",
                "अधिकृत 2027 बोर्ड वेळापत्रकाभोवती स्वतंत्रपणे तयार केलेला, कोणत्याही प्रकाशकाकडून घेतलेला नाही.",
              )}
            </li>
            <li>
              {t(
                "Its weekly cards and mistake log follow practice testing and spaced revision, two techniques rated high-utility in Dunlosky et al. (2013).",
                "आठवड्याची कार्डे आणि चुकांची नोंद सराव चाचण्या आणि अंतराने उजळणी या तंत्रांवर आधारित आहेत. Dunlosky आणि इतर (2013) यांच्या संशोधनात ही दोन्ही तंत्रे उपयुक्त ठरली आहेत.",
              )}
            </li>
            <li>
              {t("Questions or a date that does not match? Write to us directly: ", "प्रश्न आहे किंवा तारीख जुळत नाही? थेट लिहा: ")}
              <a className="font-semibold text-navy underline underline-offset-2" href={`mailto:${email}`}>
                {email}
              </a>
            </li>
          </ul>
        </div>
      </Container>
    </section>
  );
}
