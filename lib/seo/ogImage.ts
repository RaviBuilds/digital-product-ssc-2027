import { existsSync } from "node:fs";
import { join } from "node:path";
import { DESKTOP_IMAGE, IMAGE_ALT, OG_IMAGE_FILE } from "./images";

/**
 * Open Graph image. Prefers the 1200x630 JPG in public/og/ (WhatsApp previews are unreliable with the
 * 2752x1536 WebP). Falls back to the desktop product shot if that file is missing. Server-side only (reads the file system at build).
 */
const PREFERRED = OG_IMAGE_FILE;
const FALLBACK = { src: DESKTOP_IMAGE.src, width: DESKTOP_IMAGE.width, height: DESKTOP_IMAGE.height, type: "image/webp" } as const;

const chosen = existsSync(join(process.cwd(), "public", PREFERRED.src)) ? PREFERRED : FALLBACK;

export const OG_IMAGE = {
  url: chosen.src,
  width: chosen.width,
  height: chosen.height,
  alt: IMAGE_ALT.og,
};

export function ogImageAbsoluteUrl(siteUrl: string): string {
  return `${siteUrl}${chosen.src}`;
}
