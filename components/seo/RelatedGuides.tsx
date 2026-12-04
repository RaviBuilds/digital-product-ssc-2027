import Link from "next/link";
import { GUIDE_ROUTES, type RouteLang } from "@/lib/seo/routes";
import { H2 } from "./prose";

/** "More free SSC 2027 guides": links to the other four guides. Labels follow the language of each target page. */
export function RelatedGuides({ currentPath, lang }: { currentPath: string; lang: RouteLang }) {
  const others = GUIDE_ROUTES.filter((r) => r.path !== currentPath);
  return (
    <nav aria-labelledby="related-title">
      <H2 id="related-title">{lang === "mr" ? "आणखी मोफत मार्गदर्शक" : "More free SSC 2027 guides"}</H2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {others.map((r) => (
          <li key={r.path}>
            <Link
              href={r.path}
              className="flex min-h-14 items-center rounded-[10px] border border-ink-900/15 bg-sheet px-4 py-3 text-[1.0625rem] font-bold leading-snug text-ink-900 hover:border-ink-900/40"
            >
              <span lang={r.lang}>{r.shortName}</span>
              {r.lang !== lang && <span className="ml-2 text-[0.8125rem] font-semibold text-ink/60">({r.lang === "en" ? "English" : "मराठी"})</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
