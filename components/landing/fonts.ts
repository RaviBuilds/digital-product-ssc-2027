import { Kalam, Mukta, Noto_Serif_Devanagari } from "next/font/google";

/**
 * Home page type system. Scoped to the landing page wrapper so checkout and policy pages keep the root fonts.
 * Noto Serif Devanagari: display serif with correct reph and conjunct shaping (Eczar broke र्च, र्ड in Chrome).
 * Mukta: body text, very legible Marathi at small sizes. Kalam: handwriting, used sparingly for pen notes.
 */
export const displayFont = Noto_Serif_Devanagari({
  subsets: ["devanagari", "latin"],
  variable: "--font-eczar",
  display: "swap",
});

export const bodyFont = Mukta({
  subsets: ["devanagari", "latin"],
  weight: ["400", "500", "700", "800"],
  variable: "--font-mukta",
  display: "swap",
});

export const handFont = Kalam({
  subsets: ["devanagari", "latin"],
  weight: ["400", "700"],
  variable: "--font-kalam",
  display: "swap",
  preload: false,
});

export const homeFontVariables = `${displayFont.variable} ${bodyFont.variable} ${handFont.variable}`;
