import { PRODUCT, formatPrice } from "@/lib/config";
import { Tick } from "@/components/landing/ui";
import type { RouteLang } from "@/lib/seo/routes";

/** Trust anchors shown under every guide CTA. Static text, so it is in the HTML Google reads. */
export function TrustStrip({ lang, tone = "light" }: { lang: RouteLang; tone?: "light" | "dark" }) {
  const price = formatPrice(PRODUCT.pricePaise);
  const items =
    lang === "mr"
      ? [
          "UPI · GPay · PhonePe · कार्ड (Razorpay)",
          "लगेच डाउनलोड, ईमेलवरही कॉपी",
          "बोर्डाने तारीख बदलल्यास 48 तासांत मोफत सुधारित फाइल्स",
          "52 पाने, फक्त 16 प्रिंट",
          `एकदाच ${price}, सबस्क्रिप्शन नाही`,
        ]
      : [
          "UPI · GPay · PhonePe · cards via Razorpay",
          "Instant download, plus a copy by email",
          "Free revised files within 48 hours if the Board changes a date",
          "52 pages, print only 16",
          `One-time ${price}, no subscription`,
        ];
  return (
    <ul className={`mt-4 grid gap-x-6 gap-y-1.5 text-[0.9375rem] font-medium leading-snug sm:grid-cols-2 ${tone === "dark" ? "text-cream/85" : "text-ink-900/80"}`}>
      {items.map((i) => (
        <li key={i} className="flex gap-2">
          <Tick className={`mt-0.5 h-[1.05rem] w-[1.05rem] ${tone === "dark" ? "text-marigold" : "text-teal"}`} />
          <span>{i}</span>
        </li>
      ))}
    </ul>
  );
}
