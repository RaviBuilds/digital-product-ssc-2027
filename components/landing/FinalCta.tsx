"use client";

import { BuyButton } from "./BuyButton";
import { useT } from "./i18n";
import { useLivePrice } from "./ProductContext";
import { Container } from "./ui";
import { WhatsAppShare } from "./WhatsAppShare";
import { PRODUCT } from "@/lib/config";

export function FinalCta() {
  const t = useT();
  const price = useLivePrice();
  return (
    <section className="bg-paper pb-14 pt-2 md:pb-20">
      <Container>
        <div className="rounded-3xl bg-navy px-6 py-10 text-white shadow-[0_24px_60px_-24px_rgba(16,42,76,0.6)] md:px-12 md:py-14">
          <span className="inline-block rounded-full bg-amber-300 px-3 py-1 text-xs font-bold text-navy">SSC 2027 • v1.1</span>
          <h2 lang="mr" className="mt-4 text-2xl font-extrabold leading-tight md:text-4xl">
            दहावी 2027 अभ्यास प्लॅनर
          </h2>
          <p className="mt-2 max-w-2xl text-base text-white/85 md:text-lg">
            {t(
              "Start any day. The plan works right up to the final 15 March 2027 exam, and a late start means jumping into the current week, not catching up.",
              "कोणत्याही दिवशी सुरू करा. 15 मार्च 2027 च्या शेवटच्या पेपरपर्यंत प्लॅन उपयोगी पडतो. उशिरा सुरू केल्यास चालू आठवड्यापासून सुरुवात करा, मागचे भरून काढायचे नाही.",
            )}
          </p>
          <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center">
            {price && <p className="text-4xl font-extrabold">{price}</p>}
            <BuyButton variant="onDark" size="lg">
              {t("Buy Now", "आत्ताच खरेदी करा")}
            </BuyButton>
          </div>
          <p className="mt-3 text-sm text-white/85">{t("One-time payment • No subscription", "एकदाच पेमेंट • सबस्क्रिप्शन नाही")}</p>
          <p className="mt-4 text-sm text-white/85">
            {t("Questions? Write to ", "प्रश्न आहेत? लिहा: ")}
            <a className="font-semibold underline" href={`mailto:${PRODUCT.email.supportEmail}`}>
              {PRODUCT.email.supportEmail}
            </a>
          </p>
          <div className="mt-4 inline-block rounded-lg bg-white px-3 py-2">
            <WhatsAppShare />
          </div>
        </div>
      </Container>
    </section>
  );
}
