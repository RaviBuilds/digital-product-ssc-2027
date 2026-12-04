import type { ReactNode } from "react";

/** Small typography primitives for the guide pages. Server components; no client JS. */

export function H2({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className="mt-12 scroll-mt-20 font-display text-[1.6rem] font-semibold leading-tight text-ink-900 text-balance sm:text-[2rem]">
      {children}
    </h2>
  );
}

export function H3({ children }: { children: ReactNode }) {
  return <h3 className="mt-7 font-display text-xl font-semibold leading-snug text-ink-900 sm:text-[1.4rem]">{children}</h3>;
}

export function P({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`mt-4 max-w-[68ch] text-[1.0625rem] leading-relaxed text-ink ${className}`}>{children}</p>;
}

export function UL({ children }: { children: ReactNode }) {
  return <ul className="mt-4 max-w-[68ch] list-disc space-y-2 pl-6 text-[1.0625rem] leading-relaxed text-ink marker:text-saffron">{children}</ul>;
}

export function OL({ children }: { children: ReactNode }) {
  return <ol className="mt-4 max-w-[68ch] list-decimal space-y-2 pl-6 text-[1.0625rem] leading-relaxed text-ink marker:font-bold marker:text-saffron-deep">{children}</ol>;
}

/** Highlighted box for key facts and answers. */
export function Callout({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <aside className="mt-6 rounded-[10px] border border-ink-900/15 border-l-4 border-l-marigold bg-sheet p-4 sm:p-5">
      {title && <p className="font-display text-lg font-semibold text-ink-900">{title}</p>}
      <div className={`${title ? "mt-2" : ""} text-[1.0625rem] leading-relaxed text-ink`}>{children}</div>
    </aside>
  );
}

/** Horizontally scrollable table wrapper so wide tables never break the layout on phones. */
export function TableWrap({ children, caption }: { children: ReactNode; caption?: string }) {
  return (
    <figure className="mt-5">
      <div className="overflow-x-auto rounded-[10px] border border-ink-900/15 bg-sheet">{children}</div>
      {caption && <figcaption className="mt-2 text-[0.9375rem] leading-snug text-ink/75">{caption}</figcaption>}
    </figure>
  );
}

export const TH = "border-b-2 border-ink-900 bg-cream px-3 py-2.5 text-left text-[0.9375rem] font-bold text-ink-900 align-bottom";
export const TD = "border-b border-ink-900/10 px-3 py-2.5 align-top text-[1rem] leading-snug text-ink";

/** External link: opens in a new tab and stays followed (these are citations). */
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener" className="font-semibold text-ink-900 underline decoration-marigold decoration-2 underline-offset-4">
      {children}
    </a>
  );
}
