/**
 * Image paths and alt text for the SSC 2027 Marathi + Semi-English planner (release v1.3).
 * Dependency-free so server code, client components and scripts/check-seo.mjs can all import it.
 */

/** Square-ish portrait cover, 1126x1359. Used in the hero, the "what you get" block and the sticky buy bar. */
export const COVER_IMAGE = {
  src: "/media/ssc-2027-marathi-semi-english-study-planner-cover.webp",
  jpg: "/media/ssc-2027-marathi-semi-english-study-planner-cover.jpg",
  width: 1126,
  height: 1359,
} as const;

/** Desktop product shot, 2752x1536 WebP. Open Graph fallback and JSON-LD secondary image. */
export const DESKTOP_IMAGE = {
  src: "/ssc-2027-marathi-semi-english-study-planner-desktop.webp",
  width: 2752,
  height: 1536,
} as const;

/** Mobile product shot, 1536x2752 WebP. */
export const MOBILE_IMAGE = {
  src: "/ssc-2027-marathi-semi-english-study-planner-mobile.webp",
  width: 1536,
  height: 2752,
} as const;

/** WhatsApp / Open Graph image, 1200x630 JPG under 300 KB. */
export const OG_IMAGE_FILE = {
  src: "/og/ssc-2027-marathi-semi-english-planner-1200x630.jpg",
  width: 1200,
  height: 630,
  type: "image/jpeg",
} as const;

/** Alt text in Marathi, then English, so it reads naturally for both audiences and carries both edition names. */
export const IMAGE_ALT = {
  cover:
    "दहावी 2027 अभ्यास प्लॅनरचे मुखपृष्ठ: मराठी माध्यम आणि Semi-English माध्यम (Maths & Science in English), दोन्ही आवृत्त्या एकाच खरेदीत, 30 नोव्हेंबर ते 15 मार्च",
  desktop:
    "SSC 2027 अभ्यास प्लॅनर, मराठी + Semi-English माध्यम: A4 प्रिंट PDF, फोन PDF आणि searchable HTML (Marathi and Semi-English study planner on laptop)",
  mobile:
    "SSC 2027 अभ्यास प्लॅनर फोनवर, मराठी + Semi-English माध्यम (Marathi and Semi-English study planner on mobile)",
  og: "SSC 2027 दहावी अभ्यास प्लॅनर: मराठी माध्यम + Semi-English माध्यम, दोन्ही आवृत्त्या, A4 PDF, फोन PDF आणि HTML (Marathi and Semi-English Study Planner)",
} as const;
