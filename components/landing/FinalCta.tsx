"use client";

import Link from "next/link";
import { BuyButton } from "./BuyButton";
import { useT } from "./i18n";
import { PriceBlock } from "./Price";
import { useLivePrice } from "./ProductContext";
import { AiLabel, Container, Tick, useNumeral } from "./ui";
import { WhatsAppShare } from "./WhatsAppShare";

/** Closing offer: the planner in a parent's hands, the price, the three purchase steps and the refund promise. */
export function FinalCta() {
  const t = useT();
  const num = useNumeral();
  const price = useLivePrice();
  const trust = [
    t("UPI, GPay, PhonePe or card", "UPI, GPay, PhonePe किंवा कार्ड"),
    t("Instant download, copy by email", "लगेच डाउनलोड, ईमेलवरही कॉपी"),
    t("Free update if the Board changes a date", "बोर्डाने तारीख बदलल्यास मोफत अपडेट"),
  ];
  const steps = [
    t("Verify your email and pay", "ईमेल व्हेरिफाय करा, पैसे भरा"),
    t("Download all 6 files: Marathi + Semi-English", "सहाही फाइल्स डाउनलोड करा: मराठी + Semi-English"),
    t("Pick the path (Page 5), print 16–17 pages, start", "मार्ग निवडा (पान 5), 16–17 पाने प्रिंट करा, सुरू करा"),
  ];

  return (
    <section id="buy" aria-labelledby="buy-title" className="bg-ink-900 py-16 text-cream grain-dark md:py-24">
      <Container>
        <div className="grid grid-cols-[minmax(0,0.72fr)_minmax(0,1fr)] gap-x-5 gap-y-8 md:grid-cols-12 md:gap-x-10 md:gap-y-8">
          <div className="col-span-2 md:col-span-7 md:col-start-6 md:row-start-1">
            <p className="font-hand text-xl text-marigold">{t("SSC 2027 Study Planner", "दहावी 2027 अभ्यास प्लॅनर")}</p>
            <h2
              id="buy-title"
              className="mt-2 font-display text-[2.3rem] font-bold leading-[1.15] tracking-[-0.01em] text-balance sm:text-5xl md:text-[3.4rem]"
            >
              {t(
                <>
                  This evening can <span className="text-marigold">go differently.</span>
                </>,
                <>
                  आजची संध्याकाळ <span className="text-marigold">वेगळी असू शकते.</span>
                </>,
              )}
            </h2>
            <p className="mt-4 max-w-xl text-[1.0625rem] leading-relaxed text-cream/80 md:text-lg">
              {t(
                "Download now, print 16 pages, and your child starts with the current week. No catching up on the weeks gone by.",
                "आत्ताच डाउनलोड करा, 16 पाने प्रिंट करा, आणि मूल चालू आठवड्यापासून सुरू करते. मागचे आठवडे भरून काढायचे नाहीत.",
              )}
            </p>
          </div>

          <figure className="col-start-1 row-start-2 min-w-0 md:col-span-5 md:col-start-1 md:row-span-3 md:row-start-1 md:self-center">
            <div className="overflow-hidden rounded-2xl ring-1 ring-cream/15 md:mr-auto md:max-w-[22rem]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/media/ssc-planner-mother-booklet.webp"
                srcSet="/media/ssc-planner-mother-booklet-480.webp 480w, /media/ssc-planner-mother-booklet.webp 900w"
                sizes="(max-width: 768px) 100vw, 420px"
                alt="Mother holding printed A4 SSC 2027 Study Planner booklet"
                width={900}
                height={1200}
                loading="lazy"
                decoding="async"
                className="aspect-[3/4] w-full rounded-2xl object-cover object-top"
              />
            </div>
            <figcaption>
              <AiLabel className="mt-2 block text-cream/50" />
            </figcaption>
          </figure>

          <div className="col-start-2 row-start-2 min-w-0 self-center md:col-span-7 md:col-start-6 md:row-start-2 md:flex md:items-center md:gap-10 md:border-y md:border-cream/15 md:py-6">
            <PriceBlock tone="dark" className="md:shrink-0" />
            <ul className="mt-4 space-y-2.5 border-t border-cream/15 pt-4 md:mt-0 md:border-l md:border-t-0 md:pl-10 md:pt-0">
              {trust.map((x) => (
                <li key={x} className="flex gap-2 text-[0.9375rem] font-bold leading-snug text-cream">
                  <Tick className="mt-px h-[1.15rem] w-[1.15rem] text-marigold" />
                  <span>{x}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="col-span-2 row-start-3 min-w-0 md:col-span-7 md:col-start-6 md:row-start-3">
            <BuyButton variant="onDark" size="lg" arrow className="w-full sm:w-auto sm:min-w-[22rem]">
              {price ? t(`Download now for ${price}`, `${price} मध्ये आत्ताच डाउनलोड करा`) : t("Download now", "आत्ताच डाउनलोड करा")}
            </BuyButton>
            <p className="mt-3 text-[0.875rem] leading-relaxed text-cream/70">
              {t("Charged but no working files? We refund you. ", "पैसे कापले गेले पण फाइल्स मिळाल्या नाहीत? आम्ही पैसे परत करतो. ")}
              <Link href="/refund-policy/" className="font-bold text-cream underline decoration-cream/40 underline-offset-4 hover:decoration-cream">
                {t("Refund policy", "परतावा धोरण")}
              </Link>
            </p>

            <ol className="mt-8 grid gap-4 border-t border-cream/15 pt-6 sm:grid-cols-3 sm:gap-6">
              {steps.map((s, i) => (
                <li key={s} className="flex gap-3 sm:block">
                  <span aria-hidden className="font-display text-[1.6rem] font-semibold leading-none text-marigold">
                    {num(i + 1)}
                  </span>
                  <span className="text-[0.9375rem] font-semibold leading-snug text-cream/85 sm:mt-2 sm:block">{s}</span>
                </li>
              ))}
            </ol>

            <div className="mt-8">
              <WhatsAppShare tone="dark" label={t("Send this to other parents on WhatsApp", "वर्गातील इतर पालकांना WhatsApp वर पाठवा")} />
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
