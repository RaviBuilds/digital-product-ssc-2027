"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { DownloadLink, OrderStage, OrderStatusResponse } from "@phixl/shared-types";
import { PRODUCT } from "@/lib/config";
import { verifyPayment } from "@/lib/razorpay";
import { fetchProduct } from "@/lib/api";
import { trackPurchaseOnce } from "@/lib/metaPixel";
import {
  MAX_POLL_SECONDS,
  adoptFragmentSession,
  clearPaymentProof,
  fetchOrderStatus,
  getOrderSessionSnapshot,
  nextPollDelaySeconds,
  subscribeOrderSession,
} from "@/lib/orderStatus";

/**
 * The only place that tells a customer their payment worked and shows download buttons. It shows what the SERVER says,
 * read from GET /v1/orders/:reference/status with a capability token. Reaching this URL proves nothing.
 *
 * Polling is controlled: the first poll is immediate, then the delay grows (3s, 4.5s, 7s ... capped at 15s), it pauses
 * while the tab is hidden, it stops as soon as the status is terminal, and it gives up after five minutes with a calm
 * message. If the first server verification could not finish, this page asks the server to verify again a few times
 * (at most four, 20 seconds apart); the server, not this page, decides.
 */

const OPEN_HINT: { match: (t: string) => boolean; text: string }[] = [
  { match: (t) => t === "application/pdf", text: "Opens in any PDF reader." },
  { match: (t) => t === "text/html", text: "Save the file, then open it in a web browser such as Chrome, Safari, Edge or Firefox." },
];

function Support({ email, reference }: { email?: string; reference?: string }) {
  const address = email || PRODUCT.email.supportEmail;
  return (
    <p className="text-sm text-slate-600">
      Need help? Write to <a className="underline" href={`mailto:${address}`}>{address}</a>
      {reference ? <> and quote your order reference <span className="font-mono font-semibold">{reference}</span></> : null}.
    </p>
  );
}

/**
 * Bundle editions. A download whose asset slug ends in "-semi" is Semi-English; everything else is Marathi Medium.
 * Orders for releases up to v1.2 have no "-semi" files and keep the single flat list.
 */
const EDITIONS = [
  { id: "mr", heading: "मराठी माध्यम (Marathi Medium)", match: (slug: string) => !/-semi$/.test(slug) },
  { id: "semi", heading: "Semi-English (Maths & Science in English)", match: (slug: string) => /-semi$/.test(slug) },
] as const;

function DownloadItem({ d }: { d: DownloadLink }) {
  return (
    <li className="rounded-lg border border-slate-200 p-4">
      <p className="font-semibold">{d.label}</p>
      <p className="text-sm text-slate-500">{d.fileName}</p>
      <p className="mt-1 text-sm text-slate-600">{OPEN_HINT.find((h) => h.match(d.contentType))?.text}</p>
      {/* A plain link: the browser downloads it because the server answers with Content-Disposition: attachment. */}
      <a
        href={d.url}
        rel="noopener noreferrer"
        className="mt-3 inline-flex min-h-12 items-center justify-center rounded-lg bg-indigo-700 px-5 font-semibold text-white"
      >
        Download {d.label}
      </a>
    </li>
  );
}

function Downloads({ downloads, expires }: { downloads: DownloadLink[]; expires?: string }) {
  const groups = EDITIONS.map((e) => ({ ...e, items: downloads.filter((d) => e.match(d.slug)) }));
  const grouped = groups.every((g) => g.items.length > 0);
  return (
    <section aria-label="Your files" className="space-y-3">
      {grouped ? (
        groups.map((g) => (
          <div key={g.id} className="space-y-3" role="group" aria-label={g.heading}>
            <h2 className="border-b-2 border-slate-200 pb-1 text-lg font-bold text-indigo-900">
              {g.heading} <span className="text-sm font-semibold text-slate-500">· {g.items.length} files</span>
            </h2>
            <ul className="space-y-3">
              {g.items.map((d) => (
                <DownloadItem key={d.slug} d={d} />
              ))}
            </ul>
          </div>
        ))
      ) : (
        <ul className="space-y-3">
          {downloads.map((d) => (
            <DownloadItem key={d.slug} d={d} />
          ))}
        </ul>
      )}
      {expires && (
        <p className="text-sm text-slate-600">
          These links are personal to your order and work until {new Date(expires).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}. Please do not share them.
        </p>
      )}
    </section>
  );
}

function EmailLine({ status }: { status: NonNullable<OrderStatusResponse["email"]>["status"] }) {
  const text =
    status === "sent"
      ? "We have also emailed your files to the address you verified."
      : status === "failed"
        ? "We could not email your files. You can download them here, or contact support to have them resent."
        : "We are also emailing your files to the address you verified. If it does not arrive soon, use the buttons above.";
  return <p className="text-sm text-slate-700">{text}</p>;
}

/** Stages where the server has confirmed the payment. A refunded order is not reported as a purchase. */
const PAID_STAGES: ReadonlySet<OrderStage> = new Set([
  "payment_verified",
  "fulfilment_processing",
  "fulfilment_ready",
  "fulfilment_delayed",
  "fulfilment_unavailable",
]);

export function OrderStatusView() {
  // undefined = still reading the browser session (server render); null = none found.
  const session = useSyncExternalStore(subscribeOrderSession, getOrderSessionSnapshot, () => undefined);
  const [status, setStatus] = useState<OrderStatusResponse | null>(null);
  const [gone, setGone] = useState(false);
  const [timedOut, setTimedOut] = useState(false);

  // Picks up the hand-off from checkout (#ref=...&t=...), stores it and clears the address bar. The store then notifies React.
  useEffect(() => {
    adoptFragmentSession();
  }, []);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const startedAt = Date.now();
    let polls = 0;
    let verifies = 0;
    let lastVerifyAt = 0;

    const schedule = (seconds: number) => {
      if (Date.now() - startedAt + seconds * 1000 > MAX_POLL_SECONDS * 1000) {
        setTimedOut(true);
        return;
      }
      timer = setTimeout(tick, seconds * 1000);
    };

    async function tick() {
      if (cancelled) return;
      if (document.hidden) {
        timer = setTimeout(tick, 2000); // no network while the tab is in the background
        return;
      }
      const r = await fetchOrderStatus(session!.orderReference, session!.statusToken, controller.signal);
      if (cancelled) return;
      if (r.kind === "gone") {
        setGone(true);
        return;
      }
      if (r.kind === "busy") return schedule(r.retryAfterSeconds);
      if (r.kind === "error") return schedule(nextPollDelaySeconds(undefined, polls++));

      setStatus(r.status);
      if (r.status.terminal) {
        if (r.status.stage !== "payment_failed") clearPaymentProof();
        return; // stop: nothing more will change without outside action
      }
      if (r.status.stage === "payment_pending" && session!.payment && verifies < 4 && Date.now() - lastVerifyAt > 20_000) {
        verifies++;
        lastVerifyAt = Date.now();
        await verifyPayment(session!.orderReference, session!.payment); // the next status read shows the server's conclusion
        if (cancelled) return;
      }
      schedule(nextPollDelaySeconds(r.status.pollAfterSeconds, polls++));
    }

    void tick();
    return () => {
      cancelled = true;
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [session]);

  // Ad Purchase event, once per paid order. The amount comes from order creation; a session adopted without it falls back
  // to the current product price.
  const paidReference = status && PAID_STAGES.has(status.stage) ? status.orderReference : null;
  const productSlug = status?.productSlug;
  const knownAmount = session?.amountPaise;
  useEffect(() => {
    if (!paidReference || !productSlug) return;
    if (knownAmount != null) {
      trackPurchaseOnce(paidReference, knownAmount);
      return;
    }
    const controller = new AbortController();
    fetchProduct(productSlug, controller.signal)
      .then((p) => trackPurchaseOnce(paidReference, p.pricePaise))
      .catch(() => {});
    return () => controller.abort();
  }, [paidReference, productSlug, knownAmount]);

  const ref = status?.orderReference ?? session?.orderReference;

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 py-10">
      <h1 className="text-2xl font-bold">
        {status?.stage === "fulfilment_ready"
          ? "Your files are ready"
          : status?.stage === "refunded"
            ? "Order refunded"
            : status?.stage === "payment_failed"
              ? "Payment not completed"
              : "Order status"}
      </h1>

      {session === undefined && <p aria-busy="true">Loading…</p>}

      {session === null && (
        <div className="space-y-2">
          <p>We could not find an order in this browser session.</p>
          <p>If you have paid, your download links are in the confirmation email we sent to the address you verified. If you cannot find it, contact support.</p>
          <Support />
          <Link className="underline" href="/">Back to the product page</Link>
        </div>
      )}

      {session && gone && (
        <div className="space-y-2" role="alert">
          <p>This status link has expired or is not valid. Your payment, if you made one, is not affected.</p>
          <p>Check your email for your download links, or contact support.</p>
          <Support reference={session.orderReference} />
        </div>
      )}

      {session && !gone && !status && !timedOut && (
        <p role="status" aria-live="polite" aria-busy="true">Checking your order…</p>
      )}

      {status && !gone && (
        <div role="status" aria-live="polite" className="space-y-4">
          {ref && (
            <p className="text-sm">
              Order reference: <span className="font-mono font-semibold">{ref}</span>. Keep it for support.
            </p>
          )}

          {status.stage === "payment_pending" && (
            <>
              <p>We are confirming your payment with the payment provider. This usually takes a few seconds. Please keep this page open and do not pay again.</p>
              <p className="text-sm text-slate-600">Downloads are released only after the payment is confirmed by our server.</p>
            </>
          )}

          {(status.stage === "payment_verified" || status.stage === "fulfilment_processing") && (
            <p>Your payment is confirmed. We are preparing your files now. This page will update by itself.</p>
          )}

          {status.stage === "fulfilment_ready" && status.downloads && (
            <>
              <p>Your payment is confirmed. Download your files below.</p>
              <Downloads downloads={status.downloads} expires={status.downloadsExpireAt} />
              {status.email && <EmailLine status={status.email.status} />}
            </>
          )}

          {(status.stage === "fulfilment_delayed" || status.stage === "fulfilment_unavailable") && (
            <>
              <p>Your payment is confirmed, but we could not prepare your files automatically. You do not need to pay again.</p>
              <Support email={status.supportEmail} reference={status.orderReference} />
            </>
          )}

          {status.stage === "payment_failed" && (
            <>
              <p>That payment attempt did not go through. You can try again from checkout.</p>
              <Link className="underline" href="/checkout/">Back to checkout</Link>
              <Support email={status.supportEmail} reference={status.orderReference} />
            </>
          )}

          {status.stage === "refunded" && (
            <>
              <p>This order has been refunded, so its downloads are no longer available.</p>
              <Support email={status.supportEmail} reference={status.orderReference} />
            </>
          )}
        </div>
      )}

      {session && !gone && timedOut && !status?.terminal && (
        <div role="status" className="space-y-2 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          <p>This is taking longer than expected. Your payment is safe and you do not need to pay again.</p>
          <p>We will email your files to the address you verified once everything is confirmed. You can also refresh this page in a few minutes.</p>
          <Support email={status?.supportEmail} reference={session.orderReference} />
        </div>
      )}
    </div>
  );
}
