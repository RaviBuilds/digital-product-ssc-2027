import type { Metadata, Viewport } from "next";
import { Noto_Sans_Devanagari, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { PRODUCT } from "@/lib/config";
import { META_PIXEL_ID, metaPixelBaseCode } from "@/lib/metaPixel";
import { handoffScript } from "@/lib/handoff";
import { MetaPixelRouteTracker } from "@/components/MetaPixelRouteTracker";
import { GA_ID, googleTagBaseCode } from "@/lib/analytics";
import { JsonLd } from "@/components/seo/JsonLd";
import { graph, organizationNode, websiteNode } from "@/lib/seo/schema";
import { OG_IMAGE } from "@/lib/seo/ogImage";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
  // The landing page uses its own fonts (components/landing/fonts.ts). These load on demand for checkout, policy and guide pages.
  preload: false,
});

const devanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-deva",
  display: "swap",
  preload: false,
});

const description =
  "Day-by-day SSC 2027 study planner in two editions, Marathi Medium and Semi-English Medium (Maths and Science in English): A4 print PDF, phone PDF and searchable HTML for one price. Instant download.";

export const metadata: Metadata = {
  title: PRODUCT.seo.title,
  description,
  metadataBase: new URL(`https://${PRODUCT.domain}`),
  icons: { icon: "/logo.png", apple: "/logo.png" },
  // Search Console HTML-tag verification. Emitted only when the owner sets the token at build time.
  ...(process.env.NEXT_PUBLIC_GSC_VERIFICATION ? { verification: { google: process.env.NEXT_PUBLIC_GSC_VERIFICATION } } : {}),
  openGraph: {
    type: "website",
    siteName: "PHIXL",
    title: "दहावी 2027 अभ्यास प्लॅनर | SSC 2027 Marathi + Semi-English Study Planner",
    description,
    images: [OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: PRODUCT.seo.title,
    description,
    images: [OG_IMAGE.url],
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
        {/* First, before any tag: moves the order token out of the /success/ address bar so analytics never see it (lib/handoff.ts). */}
        <script id="order-handoff" dangerouslySetInnerHTML={{ __html: handoffScript }} />
        {META_PIXEL_ID && <script id="meta-pixel" dangerouslySetInnerHTML={{ __html: metaPixelBaseCode(META_PIXEL_ID) }} />}
        {GA_ID && <script id="google-tag" dangerouslySetInnerHTML={{ __html: googleTagBaseCode(GA_ID) }} />}
      </head>
      <body className="flex min-h-full flex-col bg-paper font-sans text-ink">
        {GA_ID.startsWith("GTM-") && (
          <noscript>
            <iframe src={`https://www.googletagmanager.com/ns.html?id=${GA_ID}`} height="0" width="0" style={{ display: "none", visibility: "hidden" }} title="Google Tag Manager" />
          </noscript>
        )}
        <JsonLd data={graph(organizationNode(), websiteNode())} />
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
