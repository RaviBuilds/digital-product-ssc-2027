import { Shell } from "@/components/Shell";
import { ProductProvider } from "@/components/landing/ProductContext";
import { Navbar } from "@/components/landing/Navbar";
import { Hero } from "@/components/landing/Hero";
import { Metrics } from "@/components/landing/Metrics";
import { PathChecker } from "@/components/landing/PathChecker";
import { Bundle } from "@/components/landing/Bundle";
import { Previews } from "@/components/landing/Previews";
import { Roadmap } from "@/components/landing/Roadmap";
import { Audience } from "@/components/landing/Audience";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { Faq } from "@/components/landing/Faq";
import { FinalCta } from "@/components/landing/FinalCta";
import { StickyBuyBar } from "@/components/landing/StickyBuyBar";
import { CreatorNote } from "@/components/landing/CreatorNote";
import { LangSync } from "@/components/landing/LangSync";

export default function Home() {
  return (
    <ProductProvider>
      <LangSync />
      <Navbar />
      <div className="flex flex-1 flex-col pb-20 md:pb-0">
      <Shell header={false}>
        <Hero />
        <Metrics />
        <PathChecker />
        <Bundle />
        <Previews />
        <Roadmap />
        <Audience />
        <HowItWorks />
        <CreatorNote />
        <Faq />
        <FinalCta />
      </Shell>
      </div>
      <StickyBuyBar />
    </ProductProvider>
  );
}
