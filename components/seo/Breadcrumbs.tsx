import Link from "next/link";
import type { RouteDef } from "@/lib/seo/routes";

/** Visible breadcrumb. The BreadcrumbList JSON-LD (lib/seo/schema.ts) is built from the same route. */
export function Breadcrumbs({ route }: { route: RouteDef }) {
  const home = route.lang === "mr" ? "मुख्य पान" : "Home";
  return (
    <nav aria-label={route.lang === "mr" ? "ब्रेडक्रंब" : "Breadcrumb"} className="text-[0.9375rem] text-ink/75">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <li>
          <Link href="/" className="font-semibold underline decoration-marigold decoration-2 underline-offset-4 hover:text-ink-900">
            {home}
          </Link>
        </li>
        <li aria-hidden>›</li>
        <li aria-current="page" className="font-semibold text-ink-900">
          {route.shortName}
        </li>
      </ol>
    </nav>
  );
}
