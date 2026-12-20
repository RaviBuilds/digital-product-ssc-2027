"use client";

import { PRODUCT } from "@/lib/config";
import { useT } from "./i18n";
import { useLivePrice } from "./ProductContext";

/** Builds the pre-filled bilingual message a student can send to a parent. Exported for reuse and testing. */
export function buildShareMessage(price: string, extraLine?: string): string {
  const url = `https://${PRODUCT.domain}`;
  return [
    `SSC 2027 Marathi + Semi-English Study Planner (दहावी 2027 अभ्यास प्लॅनर) - ${price} one-time, no subscription.`,
    "- Both editions included: Marathi Medium + Semi-English Medium (6 files)",
    "- A4 printable (print only 16-17 pages) + Phone PDF + searchable HTML companion",
    "- Mapped to the 2027 Maharashtra Board timetable",
    "- Instant download + email copy",
    ...(extraLine ? [extraLine] : []),
    "",
    `दहावी 2027 अभ्यास प्लॅनर, मराठी + Semi-English दोन्ही आवृत्त्या - ${price} एकदाच, सबस्क्रिप्शन नाही. A4 प्रिंट (फक्त 16-17 पाने) + फोन PDF + HTML साथीदार. 2027 च्या बोर्ड वेळापत्रकानुसार.`,
    "",
    `${url}`,
    "Independent planner, not affiliated with MSBSHSE. / स्वतंत्र प्लॅनर, बोर्डाचे अधिकृत प्रकाशन नाही.",
  ].join("\n");
}

function WhatsAppIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="currentColor">
      <path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.9 9.9 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.2-1.15l-.3-.18-3.07.89.9-3-.2-.31a8.2 8.2 0 1 1 6.87 3.75Zm4.5-6.14c-.25-.12-1.46-.72-1.69-.8-.22-.08-.39-.12-.55.12-.16.25-.63.8-.78.96-.14.17-.29.18-.54.06-.25-.12-1.04-.38-1.98-1.22-.73-.65-1.23-1.46-1.37-1.7-.14-.25-.02-.38.1-.5.11-.11.25-.29.37-.43.12-.15.16-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47c-.16 0-.43.06-.65.31-.22.25-.86.84-.86 2.05 0 1.2.88 2.37 1 2.54.12.16 1.72 2.64 4.18 3.7.58.25 1.04.4 1.4.52.59.19 1.12.16 1.54.1.47-.07 1.46-.6 1.66-1.17.2-.58.2-1.07.14-1.18-.06-.1-.22-.16-.47-.29Z" />
    </svg>
  );
}

/** WhatsApp share link with a ready-to-send message. Students send it to a parent; parents send it to other parents. */
export function WhatsAppShare({
  extraLine,
  label,
  tone = "light",
  className = "",
}: {
  extraLine?: string;
  label?: string;
  tone?: "light" | "dark";
  className?: string;
}) {
  const t = useT();
  const livePrice = useLivePrice();
  const href = `https://wa.me/?text=${encodeURIComponent(buildShareMessage(livePrice ?? "₹149", extraLine))}`;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-2 text-[0.9375rem] font-bold underline decoration-1 underline-offset-4 transition hover:decoration-2 ${
        tone === "dark" ? "text-[#6ee7a8]" : "text-[#0b6b3a]"
      } ${className}`}
    >
      <WhatsAppIcon />
      <span>{label ?? t("Need a parent to pay? Share details on WhatsApp", "पालकांना दाखवायचे आहे? WhatsApp वर पाठवा")}</span>
    </a>
  );
}
