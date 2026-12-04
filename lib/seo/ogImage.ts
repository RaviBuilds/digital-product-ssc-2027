import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Open Graph image. Prefers the 1200x630 JPG the owner exports to public/og/ (WhatsApp previews are unreliable with the
 * 2752x1536 WebP). Falls back to the existing cover until that file exists. Server-side only (reads the file system at build).
 */
const PREFERRED = { path: "/og/ssc-2027-planner-1200x630.jpg", width: 1200, height: 630, type: "image/jpeg" } as const;
const FALLBACK = { path: "/cover-laptop.webp", width: 2752, height: 1536, type: "image/webp" } as const;

const chosen = existsSync(join(process.cwd(), "public", PREFERRED.path)) ? PREFERRED : FALLBACK;

export const OG_IMAGE = {
  url: chosen.path,
  width: chosen.width,
  height: chosen.height,
  alt: "SSC 2027 Marathi Study Planner: A4 print PDF, phone PDF and searchable HTML",
};

export function ogImageAbsoluteUrl(siteUrl: string): string {
  return `${siteUrl}${chosen.path}`;
}
