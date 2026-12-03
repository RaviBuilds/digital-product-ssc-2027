"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { trackPixel } from "@/lib/metaPixel";

/**
 * The base code sends the PageView for the first page. Client-side navigations (home to /checkout/, checkout to
 * /success/) do not reload the document, so this sends a PageView for each later route change.
 */
export function MetaPixelRouteTracker() {
  const pathname = usePathname();
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (previous.current !== null && previous.current !== pathname) trackPixel("PageView");
    previous.current = pathname;
  }, [pathname]);
  return null;
}
