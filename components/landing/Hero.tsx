"use client";

import { BuyButton } from "./BuyButton";
import { HeroVideo } from "./HeroVideo";
import { useT } from "./i18n";
import { PriceBlock } from "./Price";
import { useLivePrice } from "./ProductContext";
import { Container, Tick } from "./ui";
import { COVER_IMAGE, IMAGE_ALT } from "@/lib/seo/images";

export function Hero() {
  const t = useT();
  const price = useLivePrice();

  const facts = [
    t("Both editions included: 6 files", "दोन्ही आवृत्त्या समाविष्ट: 6 फाइल्स"),
    t("Print only 16 pages", "फक्त 16 पाने प्रिंट"),
    t("45-minute sessions", "रोज 45 मिनिटांची सत्रे"),
    t("Start any day", "आजपासून सुरू करा"),
  ];

  return (
    <section className="relative overflow-hidden bg-cream grain">
      <Container className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)] gap-x-4 gap-y-6 pb-12 pt-6 sm:gap-x-8 sm:pt-10 lg:grid-cols-12 lg:gap-x-10 lg:gap-y-8 lg:pb-24 lg:pt-16">
        {/* Message */}
        <div className="col-span-2 min-w-0 lg:col-span-7 lg:row-start-1">
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.8125rem] font-bold text-ink-900/75">
            <span className="rounded-[4px] bg-ink-900 px-1.5 pb-[3px] pt-[5px] font-display text-[0.75rem] leading-none tracking-wide text-cream">
              SSC 2027
            </span>
            <span>{t("Maharashtra Board · Marathi medium + Semi-English medium", "महाराष्ट्र बोर्ड · मराठी माध्यम + Semi-English माध्यम")}</span>
          </p>
          <p className="mt-6 font-hand text-[1.3rem] leading-normal text-ink/60 sm:text-2xl">
            <span className="pen-strike">{t("What should I study today?", "आज काय अभ्यास करायचा?")}</span>
          </p>
          <h1 className="mt-1.5 font-display text-[2.6rem] font-bold leading-[1.15] tracking-[-0.015em] text-ink-900 text-balance sm:text-6xl lg:text-[4.25rem] lg:leading-[1.08]">
            {t(
              <>
                Every study day, <span className="marker">already planned.</span>
              </>,
              <>
                रोजचा अभ्यास <span className="marker">आता ठरलेला.</span>
              </>,
            )}
          </h1>
          <p className="mt-4 max-w-xl text-[1.0625rem] leading-relaxed text-ink sm:mt-5 sm:text-xl">
            {t(
              "A day-by-day SSC 2027 planner, set to the Board's 2027 timetable. One ₹99 purchase includes both editions: Marathi Medium and Semi-English Medium (Maths and Science in English). Print 16 pages and every day up to the last paper is mapped out.",
              "दहावी 2027 साठी दिवसावार अभ्यास प्लॅनर, बोर्डाच्या 2027 वेळापत्रकानुसार. एकाच ₹99 मध्ये दोन्ही आवृत्त्या: मराठी माध्यम आणि Semi-English माध्यम (गणित व विज्ञान इंग्रजीत). फक्त 16 पाने प्रिंट करा, शेवटच्या पेपरपर्यंत रोजचे काम ठरलेले.",
            )}
          </p>
        </div>

        {/* Film: beside the offer on phones, in its own column on desktop */}
        <div className="col-start-1 row-start-2 min-w-0 lg:col-span-5 lg:col-start-8 lg:row-span-3 lg:row-start-1 lg:self-center">
          <div className="relative lg:ml-auto lg:max-w-[21.5rem]">
            <HeroVideo />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={COVER_IMAGE.src}
              alt={IMAGE_ALT.cover}
              width={COVER_IMAGE.width}
              height={COVER_IMAGE.height}
              decoding="async"
              loading="lazy"
              fetchPriority="low"
              className="pointer-events-none absolute -left-24 bottom-20 hidden w-40 -rotate-[7deg] rounded-[3px] shadow-photo ring-1 ring-ink-900/10 lg:block xl:-left-28 xl:w-44"
            />
            <p aria-hidden className="absolute -left-44 top-16 hidden w-40 -rotate-[5deg] font-hand text-lg leading-snug text-ink-900/70 xl:block">
              {t("See how it works, in 44 seconds", "44 सेकंदात पाहा, प्लॅनर कसा वापरायचा")}
              <svg viewBox="0 0 90 46" className="mt-1 ml-16 h-10 w-20 text-ink-900/60" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 6c18 2 40 12 56 30" />
                <path d="M47 36.5 61 37l-1.8-13.6" />
              </svg>
            </p>
          </div>
        </div>

        {/* Offer */}
        <div className="col-start-2 row-start-2 min-w-0 self-center lg:col-span-7 lg:col-start-1 lg:row-start-2 lg:flex lg:items-center lg:gap-8 lg:border-y lg:border-ink-900/15 lg:py-6">
          <PriceBlock className="lg:shrink-0" />
          <ul className="mt-4 space-y-2.5 border-t border-ink-900/15 pt-4 lg:mt-0 lg:flex-1 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            {facts.map((f) => (
              <li key={f} className="flex gap-2 text-[0.9375rem] font-bold leading-snug text-ink-900 sm:text-base">
                <Tick className="mt-px h-[1.15rem] w-[1.15rem] text-teal" />
                <span>{f}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Action */}
        <div id="hero-cta" className="col-span-2 row-start-3 min-w-0 lg:col-span-7 lg:col-start-1 lg:row-start-3">
          <BuyButton size="lg" arrow className="w-full sm:w-auto sm:min-w-[22rem]">
            {price ? t(`Download now for ${price}`, `${price} मध्ये आत्ताच डाउनलोड करा`) : t("Download now", "आत्ताच डाउनलोड करा")}
          </BuyButton>
          <p className="mt-3 text-[0.8125rem] font-medium leading-relaxed text-ink/70">
            {t(
              "UPI · GPay · PhonePe · cards. Instant download, with a copy by email.",
              "UPI · GPay · PhonePe · कार्ड. लगेच डाउनलोड, ईमेलवरही कॉपी.",
            )}
          </p>
          <p className="mt-1 text-[0.75rem] leading-relaxed text-ink/55">
            {t(
              "Independent planner. Not published by or affiliated with MSBSHSE.",
              "स्वतंत्र प्लॅनर. MSBSHSE चे अधिकृत प्रकाशन नाही, त्यांच्याशी संलग्न नाही.",
            )}
          </p>
        </div>
      </Container>
    </section>
  );
}
