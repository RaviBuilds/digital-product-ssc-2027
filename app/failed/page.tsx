"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { PRODUCT } from "@/lib/config";

function Failed() {
  const params = useSearchParams();
  const reason = params.get("reason");
  const ref = params.get("ref");
  return (
    <div className="mx-auto max-w-2xl space-y-3 px-4 py-10">
      <h1 className="text-2xl font-bold">{reason === "verification" ? "We could not verify this payment" : "Payment failed"}</h1>
      {reason === "verification" ? (
        <p>
          The payment details could not be matched to your order, so no files were released. Please do not pay again. If money was taken from your account,
          contact support so we can check it.
        </p>
      ) : (
        <p>Your payment was not completed. You can try again from the checkout page. If you were charged, contact support.</p>
      )}
      {ref && (
        <p className="text-sm">
          Order reference: <span className="font-mono font-semibold">{ref}</span>
        </p>
      )}
      <p className="text-sm text-slate-600">
        Support: <a className="underline" href={`mailto:${PRODUCT.email.supportEmail}`}>{PRODUCT.email.supportEmail}</a>
      </p>
      <Link className="underline" href="/checkout/">Back to checkout</Link>
    </div>
  );
}

export default function Page() {
  return (
    <Shell>
      <Suspense fallback={<div className="mx-auto max-w-2xl px-4 py-10">Loading…</div>}>
        <Failed />
      </Suspense>
    </Shell>
  );
}