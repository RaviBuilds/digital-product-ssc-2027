"use client";

import { useSyncExternalStore } from "react";
import { useT } from "@/components/landing/i18n";
import { getSavedOrderSnapshot, orderPath, subscribeSavedOrder } from "@/lib/savedOrder";

/**
 * Slim bar at the top of the home page for a returning buyer: this browser remembers a paid order (saved by the success page), so offer the
 * way straight back to all the files. Renders nothing when there is no saved order, and on the server (so the static page is unchanged).
 * A plain <a> (full page load), because the link carries the recovery token and the head script must run to keep it out of analytics.
 */
export function PaidOrderBanner() {
  const t = useT();
  const saved = useSyncExternalStore(subscribeSavedOrder, getSavedOrderSnapshot, () => null);
  if (!saved) return null;
  return (
    <div className="border-b border-[#128C7E]/40 bg-[#E7F6F3] px-4 py-2 text-center text-sm font-semibold text-[#0b4f47]">
      <a href={orderPath(saved.orderRef, saved.orderToken)} className="underline underline-offset-2">
        {t(
          "You have already bought your SSC 2027 planner — reopen all 6 files →",
          "तुमचा दहावी 2027 प्लॅनर खरेदी केलेला आहे — सर्व 6 फाइल्स पुन्हा उघडा →",
        )}
      </a>
    </div>
  );
}
