import { Shell } from "@/components/Shell";
import { ProductProvider } from "@/components/landing/ProductContext";
import { HomeFrame } from "@/components/landing/HomeFrame";
import { homeFontVariables } from "@/components/landing/fonts";
import { Navbar } from "@/components/landing/Navbar";
import { Hero } from "@/components/landing/Hero";
import { AdShowcase } from "@/components/landing/AdShowcase";
import { Metrics } from "@/components/landing/Metrics";
import { Evenings } from "@/components/landing/Evenings";
import { ForParents } from "@/components/landing/ForParents";
import { Previews } from "@/components/landing/Previews";
import { Bundle } from "@/components/landing/Bundle";
import { PathChecker } from "@/components/landing/PathChecker";
import { Roadmap } from "@/components/landing/Roadmap";
import { Honest } from "@/components/landing/Honest";
import { Faq } from "@/components/landing/Faq";
import { FinalCta } from "@/components/landing/FinalCta";
import { StickyBuyBar } from "@/components/landing/StickyBuyBar";
import { LangSync } from "@/components/landing/LangSync";
import { PaidOrderBanner } from "@/components/PaidOrderBanner";
import { FreeGuides } from "@/components/landing/FreeGuides";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildMetadata } from "@/lib/seo/metadata";
import { getRoute } from "@/lib/seo/routes";
import { graph, productNode } from "@/lib/seo/schema";

export const metadata = buildMetadata("/");

/**
 * Landing page, ordered for a parent arriving from an ad: promise and price, the problem at home,
 * what the parent does, proof (pages), what is delivered, fit (path), timing (phases), honesty, questions, offer.
 */
export default function Home() {
  return (
    <ProductProvider>
      <JsonLd data={graph(productNode(getRoute("/").description))} />
      <HomeFrame fontClass={homeFontVariables}>
        <LangSync />
        <PaidOrderBanner />
        <Navbar />
        <div className="flex flex-1 flex-col pb-20 md:pb-0">
          <Shell header={false}>
            <Hero />
            <AdShowcase />
            <Metrics />
            <Evenings />
            <ForParents />
            <Previews />
            <Bundle />
            <PathChecker />
            <Roadmap />
            <Honest />
            <Faq />
            <FreeGuides />
            <FinalCta />
          </Shell>
        </div>
        <StickyBuyBar />
      </HomeFrame>
    </ProductProvider>
  );
}
