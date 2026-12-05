import type { Metadata } from "next";
import type { ReactNode } from "react";

/** Transactional page: keep it out of search results. `follow` stays on so crawlers can still reach the links on it. */
export const metadata: Metadata = { robots: { index: false, follow: true }, referrer: "no-referrer" };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}