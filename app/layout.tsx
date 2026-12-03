import type { Metadata, Viewport } from "next";
import { Noto_Sans_Devanagari, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { PRODUCT } from "@/lib/config";
import { META_PIXEL_ID, metaPixelBaseCode } from "@/lib/metaPixel";
import { MetaPixelRouteTracker } from "@/components/MetaPixelRouteTracker";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const devanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-deva",
  display: "swap",
});

const description =
  "Day-by-day SSC 2027 Marathi medium study planner: A4 print PDF, phone PDF and searchable HTML companion mapped to the 2027 board timetable. Instant download.";

export const metadata: Metadata = {
  title: PRODUCT.seo.title,
  description,
  metadataBase: new URL(`https://${PRODUCT.domain}`),
  icons: { icon: "/logo.png", apple: "/logo.png" },
  openGraph: {
    type: "website",
    siteName: "PHIXL",
    title: "दहावी 2027 अभ्यास प्लॅनर | SSC 2027 Marathi Study Planner",
    description,
    url: "/",
    images: [
      {
        url: "/cover-laptop.webp",
        width: 2752,
        height: 1536,
        alt: "SSC 2027 Marathi Study Planner: A4 print PDF, phone PDF and searchable HTML",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: PRODUCT.seo.title,
    description,
    images: ["/cover-laptop.webp"],
  },
};

export const viewport: Viewport = {
  themeColor: "#102a4c",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} ${devanagari.variable} h-full antialiased`}>
      <head>
        {META_PIXEL_ID && <script id="meta-pixel" dangerouslySetInnerHTML={{ __html: metaPixelBaseCode(META_PIXEL_ID) }} />}
      </head>
      <body className="flex min-h-full flex-col bg-paper font-sans text-ink">
        {META_PIXEL_ID && (
          <>
            <noscript>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img height="1" width="1" style={{ display: "none" }} alt="" src={`https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1`} />
            </noscript>
            <MetaPixelRouteTracker />
          </>
        )}
        {children}
      </body>
    </html>
  );
}
