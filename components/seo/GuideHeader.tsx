import Link from "next/link";
import { PRODUCT, formatPrice } from "@/lib/config";

/** Slim header for guide pages: logo to the home page, and a plain link to the planner. */
export function GuideHeader() {
  return (
    <header className="border-b border-ink-900/10 bg-cream/90">
      <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between gap-3 px-5 sm:h-16">
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="PHIXL home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={30} height={30} className="h-[30px] w-[30px] rounded-[8px]" />
          <span className="font-display text-[1.05rem] font-bold tracking-tight text-ink-900">PHIXL</span>
        </Link>
        <Link href="/" className="text-[0.9375rem] font-bold text-ink-900 underline decoration-marigold decoration-2 underline-offset-4">
          SSC 2027 Planner · {formatPrice(PRODUCT.pricePaise)}
        </Link>
      </div>
    </header>
  );
}
