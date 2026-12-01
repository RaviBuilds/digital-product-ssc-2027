"use client";

import { useT } from "./i18n";
import { Card, Section } from "./ui";

export function HowItWorks() {
  const t = useT();
  const steps = [
    {
      title: t("Verify and pay", "व्हेरिफाय करा आणि पैसे भरा"),
      body: t("Verify your email and complete the secure payment.", "तुमचा ईमेल व्हेरिफाय करा आणि सुरक्षित पेमेंट पूर्ण करा."),
    },
    {
      title: t("Download all 3 files", "सर्व 3 फाइल्स डाउनलोड करा"),
      body: t(
        "Download them on the confirmation page right away. A copy also arrives in your inbox.",
        "कन्फर्मेशन पानावर लगेच डाउनलोड करा. एक कॉपी तुमच्या इनबॉक्समध्येही येते.",
      ),
    },
    {
      title: t("Pick your path and start", "मार्ग निवडा आणि सुरू करा"),
      body: t(
        "Choose your Path (Page 5), print only the 16–17 pages marked छापा, and begin your first 45-minute session.",
        "तुमचा मार्ग निवडा (पान 5), छापा खूण असलेली फक्त 16–17 पाने प्रिंट करा आणि पहिले 45 मिनिटांचे सत्र सुरू करा.",
      ),
    },
  ];
  return (
    <Section eyebrow={t("How it works", "हे कसे चालते")} title={t("Three simple steps", "तीन सोप्या पायऱ्या")}>
      <ol className="grid gap-5 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={i}>
            <Card className="h-full">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-navy text-base font-bold text-white">
                {i + 1}
              </span>
              <h3 className="mt-4 text-lg font-bold text-navy">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink">{s.body}</p>
            </Card>
          </li>
        ))}
      </ol>
    </Section>
  );
}
