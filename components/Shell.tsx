import type { ReactNode } from "react";
import Link from "next/link";
import { PRODUCT } from "@/lib/config";
import { GUIDE_ROUTES } from "@/lib/seo/routes";
import { RecoveryHelpLink } from "@/components/RecoveryHelpLink";

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-10 text-sm text-muted sm:px-6">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={32} height={32} className="h-8 w-8 rounded-lg" />
          <span className="font-extrabold text-navy">PHIXL</span>
          <span aria-hidden>•</span>
          <span>{PRODUCT.domain}</span>
        </div>
        <p className="rounded-xl border border-line bg-paper p-4 leading-relaxed">
          {PRODUCT.landing.disclaimer}{" "}
          <span lang="mr" className="font-semibold text-navy">
            स्वतंत्र प्लॅनर - बोर्डाचे अधिकृत प्रकाशन नाही
          </span>
        </p>
        <nav aria-label="Free SSC 2027 guides" className="space-y-2">
          <p className="font-bold text-navy">Free SSC 2027 guides <span lang="mr">/ मोफत मार्गदर्शक</span></p>
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            {GUIDE_ROUTES.map((r) => (
              <li key={r.path}>
                <Link className="underline underline-offset-2 hover:text-navy" href={r.path} lang={r.lang}>
                  {r.shortName}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
          <Link className="underline underline-offset-2 hover:text-navy" href="/privacy/">Privacy</Link>
          <Link className="underline underline-offset-2 hover:text-navy" href="/terms/">Terms</Link>
          <Link className="underline underline-offset-2 hover:text-navy" href="/refund-policy/">Refund and cancellation</Link>
          <a className="underline underline-offset-2 hover:text-navy" href={`mailto:${PRODUCT.email.supportEmail}`}>
            Support: {PRODUCT.email.supportEmail}
          </a>
        </nav>
        <RecoveryHelpLink />
      </div>
    </footer>
  );
}

/** Shared page frame. The landing page passes `header={false}` because it renders its own sticky navbar. */
export function Shell({ children, header = true }: { children: ReactNode; header?: boolean }) {
  return (
    <>
      {header && (
        <header className="border-b border-line bg-paper">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
            <Link href="/" className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="" width={32} height={32} className="h-8 w-8 rounded-lg" />
              <span className="text-base font-extrabold tracking-tight text-navy">PHIXL</span>
            </Link>
            <span className="text-xs text-muted">{PRODUCT.name}</span>
          </div>
        </header>
      )}
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </>
  );
}
