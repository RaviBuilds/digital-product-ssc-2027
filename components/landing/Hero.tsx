"use client";

import { BuyButton } from "./BuyButton";
import { useT } from "./i18n";
import { useStore } from "./ProductContext";
import { Container, CoverImage } from "./ui";
import { WhatsAppShare } from "./WhatsAppShare";
import { formatPrice } from "@/lib/config";

function TrustItem({ children }: { children: string }) {
  return (
    <li className="flex items-start gap-1.5">
      <svg aria-hidden viewBox="0 0 20 20" className="mt-[0.2rem] h-3.5 w-3.5 shrink-0 text-[#0b6b3a]" fill="currentColor">
        <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 9.7a1 1 0 1 1 1.4-1.4l3.8 3.8 6.8-6.8a1 1 0 0 1 1.4 0Z" />
      </svg>
      <span>{children}</span>
    </li>
  );
}

/** Live price, loading skeleton, or a calm inline retry card. The Buy button stays available in every state. */
function PurchaseCard() {
  const store = useStore();
  const t = useT();
  return (
    <div className="rounded-2xl border border-line bg-white p-5 shadow-[0_10px_30px_-16px_rgba(16,42,76,0.25)]">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("Planner price", "प्लॅनरची किंमत")}</p>
          {store.status === "ready" ? (
            <p className="text-4xl font-extrabold text-navy">{formatPrice(store.product.pricePaise)}</p>
          ) : store.status === "loading" ? (
            <div
              aria-busy="true"
              aria-label={t("Loading price", "किंमत लोड होत आहे")}
              className="mt-1 h-10 w-28 animate-pulse rounded-lg bg-line"
            />
          ) : (
            <p className="text-lg font-bold text-navy">{t("Price unavailable", "किंमत उपलब्ध नाही")}</p>
          )}
        </div>
        <div className="flex max-w-[11rem] flex-col items-end gap-2 text-right">
          <span className="rounded-full border border-[#0b6b3a]/30 bg-[#ecf8f1] px-2.5 py-1 text-xs font-bold text-[#0b6b3a]">
            {t("One-time payment • No subscription", "एकदाच पेमेंट • सबस्क्रिप्शन नाही")}
          </span>
          <p className="text-xs leading-snug text-muted">
            {t("A4 PDF + Phone PDF + searchable HTML", "A4 PDF + फोन PDF + शोधता येणारा HTML")}
          </p>
        </div>
      </div>

      {store.status === "error" && (
        <div
          role="status"
          className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-saffron-soft px-4 py-3 text-sm text-saffron-ink"
        >
          <span>{t("Connecting to the store is taking longer than usual.", "स्टोअरशी जोडण्यास नेहमीपेक्षा जास्त वेळ लागत आहे.")}</span>
          <button
            type="button"
            onClick={store.retry}
            className="shrink-0 rounded-lg border border-saffron-ink/30 bg-white px-3 py-1.5 font-semibold text-saffron-ink transition hover:bg-saffron-soft"
          >
            {t("Retry connection", "पुन्हा प्रयत्न करा")}
          </button>
        </div>
      )}

      <div id="hero-cta" className="mt-4">
        <BuyButton size="lg" className="w-full">
          {t("Buy Now — Instant Download", "आत्ताच खरेदी करा — लगेच डाउनलोड")}
        </BuyButton>
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-medium leading-snug text-ink">
        <TrustItem>{t("UPI / GPay / PhonePe / Cards", "UPI / GPay / PhonePe / कार्ड")}</TrustItem>
        <TrustItem>{t("Instant Download + Email Copy", "लगेच डाउनलोड + ईमेल कॉपी")}</TrustItem>
        <TrustItem>{t("48-Hr Free Board Date Updates", "बोर्ड तारीख बदलल्यास 48 तासांत मोफत अपडेट")}</TrustItem>
      </ul>

      <div className="mt-3 border-t border-line pt-3">
        <WhatsAppShare />
      </div>
    </div>
  );
}

export function Hero() {
  const t = useT();
  return (
    <section className="relative border-b border-line bg-paper">
      <Container className="grid gap-8 py-10 lg:grid-cols-12 lg:items-center lg:gap-10 lg:py-14">
        <div className="min-w-0 lg:col-span-5 lg:row-start-1 lg:self-end">
          <p className="inline-block max-w-full rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold text-navy">
            {t(
              "Maharashtra SSC Board 2027 • Marathi Medium (प्रथम भाषा: मराठी)",
              "महाराष्ट्र SSC बोर्ड 2027 • मराठी माध्यम (प्रथम भाषा: मराठी)",
            )}
          </p>
          <p lang="mr" className="mt-5 inline-block rounded-md bg-saffron-soft px-2.5 py-1 text-base font-bold text-saffron-ink">
            दहावी 2027 अभ्यास प्लॅनर
          </p>
          <h1 className="mt-3 text-3xl font-extrabold leading-[1.15] tracking-tight text-navy sm:text-4xl xl:text-[2.6rem]">
            {t(
              "A complete day-by-day SSC 2027 study system. Start any day. It works right up to the final 15 March 2027 exam.",
              "SSC 2027 साठी रोजचा संपूर्ण अभ्यास आराखडा. कोणत्याही दिवशी सुरू करा. 15 मार्च 2027 च्या शेवटच्या पेपरपर्यंत उपयोगी.",
            )}
          </h1>
          <p className="mt-4 text-base leading-relaxed text-ink md:text-lg">
            {t(
              "Stop guessing what to study each day. Get an A4 printable planner (print only 16–17 pages), a mobile-friendly PDF and a searchable HTML companion, mapped to the 2027 board timetable.",
              "रोज काय अभ्यासायचे हा अंदाज थांबवा. A4 प्रिंट प्लॅनर (फक्त 16–17 पाने प्रिंट करा), मोबाइलवर वाचता येणारा PDF आणि शोधता येणारा HTML साथीदार, सर्व 2027 च्या बोर्ड वेळापत्रकानुसार.",
            )}
          </p>
          <p className="mt-4 rounded-xl border border-amber-300 bg-saffron-soft px-4 py-3 text-sm font-medium leading-relaxed text-saffron-ink">
            <span className="font-bold">{t("Late start? ", "उशिरा सुरू करताय? ")}</span>
            {t(
              "Starting in Dec or Jan? Complete setup in 2 days and jump straight into the current week's card—no need to make up past weeks.",
              "डिसेंबर किंवा जानेवारीत सुरू करताय? 2 दिवसांत सेटअप पूर्ण करा आणि थेट चालू आठवड्याच्या कार्डवर या. मागील आठवडे भरून काढायची गरज नाही.",
            )}{" "}
            <span className="text-xs font-semibold">{t("(Pages 10 & 42)", "(पाने 10 व 42)")}</span>
          </p>
        </div>

        {/* Visual: mobile shows it directly under the copy; desktop shows it in the right column */}
        <div className="min-w-0 lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1">
          <CoverImage priority />
        </div>

        <div className="min-w-0 lg:col-span-5 lg:row-start-2 lg:self-start">
          <PurchaseCard />
          <p className="mt-3 rounded-lg border border-line bg-white px-3 py-2 text-xs font-medium leading-relaxed text-ink">
            {t(
              "Independent study planner. Not published by, endorsed by or affiliated with MSBSHSE or any government body.",
              "स्वतंत्र अभ्यास प्लॅनर. MSBSHSE किंवा कोणत्याही सरकारी संस्थेने प्रकाशित, मान्य किंवा संलग्न केलेले नाही.",
            )}
          </p>
        </div>
      </Container>
    </section>
  );
}
