"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { DownloadLink, OrderStage, OrderStatusResponse } from "@phixl/shared-types";
import { PRODUCT } from "@/lib/config";
import { verifyPayment } from "@/lib/razorpay";
import { fetchProduct } from "@/lib/api";
import { trackPurchaseOnce } from "@/lib/metaPixel";
import { useT } from "@/components/landing/i18n";
import {
  MAX_POLL_SECONDS,
  adoptSession,
  clearPaymentProof,
  fetchOrderStatus,
  getAdoptionSnapshot,
  getOrderSessionSnapshot,
  nextPollDelaySeconds,
  saveOrderSession,
  subscribeAdoption,
  subscribeOrderSession,
} from "@/lib/orderStatus";
import { clearSavedOrder, getSavedOrderSnapshot, orderPath, saveOrder } from "@/lib/savedOrder";

/**
 * The only place that tells a customer their payment worked and shows download buttons. It shows what the SERVER says,
 * read from GET /v1/orders/:reference/status with a capability token. Reaching this URL proves nothing.
 *
 * Where the order comes from, in priority order: the permanent link (/success/?order=...&token=..., moved into sessionStorage by a
 * head script), the checkout hand-off, this tab's session, and finally the order saved in this browser (localStorage), so a buyer who
 * closed the tab lands back on their files.
 *
 * Polling is controlled: the first poll is immediate, then the delay grows (3s, 4.5s, 7s ... capped at 15s), it pauses
 * while the tab is hidden, it stops as soon as the status is terminal, and it gives up after five minutes with a calm
 * message. If the first server verification could not finish, this page asks the server to verify again a few times
 * (at most four, 20 seconds apart); the server, not this page, decides.
 */

type Tr = (en: string, mr: string) => string;

const navy = "text-[#102a4c]";

function Support({ t, email, reference }: { t: Tr; email?: string; reference?: string }) {
  const address = email || PRODUCT.email.supportEmail;
  return (
    <p className="text-sm text-[#102a4c]/80">
      {t("Need help? Write to ", "मदत हवी आहे? ")}
      <a className="underline" href={`mailto:${address}`}>{address}</a>
      {t(reference ? " and quote your order reference " : ".", reference ? " वर लिहा आणि तुमचा ऑर्डर रेफरन्स " : " वर लिहा.")}
      {reference && (
        <>
          <span className="font-mono font-semibold">{reference}</span>
          {t(".", " सोबत द्या.")}
        </>
      )}
    </p>
  );
}

/**
 * Bundle editions. A download whose asset slug ends in "-semi" is Semi-English; everything else is Marathi Medium.
 * Orders for releases up to v1.2 have no "-semi" files and keep the single flat list.
 */
const EDITIONS = [
  { id: "mr", en: "Marathi Medium", mr: "मराठी माध्यम", match: (slug: string) => !/-semi$/.test(slug) },
  { id: "semi", en: "Semi-English (Maths & Science in English)", mr: "Semi-English (Maths & Science in English)", match: (slug: string) => /-semi$/.test(slug) },
] as const;

function openHint(contentType: string, t: Tr): string {
  if (contentType === "application/pdf") return t("Opens in any PDF reader.", "कोणत्याही PDF reader मध्ये उघडते.");
  if (contentType === "text/html")
    return t(
      "Save the file, then open it in a web browser such as Chrome, Safari, Edge or Firefox.",
      "फाइल सेव्ह करा, मग Chrome, Safari, Edge किंवा Firefox सारख्या browser मध्ये उघडा.",
    );
  return "";
}

function DownloadItem({ d, t }: { d: DownloadLink; t: Tr }) {
  return (
    <li className="rounded-lg border border-[#102a4c]/15 bg-white p-4">
      <p className={`font-semibold ${navy}`}>{d.label}</p>
      <p className="text-sm text-[#102a4c]/60">{d.fileName}</p>
      <p className="mt-1 text-sm text-[#102a4c]/75">{openHint(d.contentType, t)}</p>
      {/* A plain link: the browser downloads it because the server answers with Content-Disposition: attachment. */}
      <a
        href={d.url}
        rel="noopener noreferrer"
        className="mt-3 inline-flex min-h-12 items-center justify-center rounded-lg bg-[#102a4c] px-5 font-semibold text-white"
      >
        {t(`Download ${d.label}`, `${d.label} डाउनलोड करा`)}
      </a>
    </li>
  );
}

function Downloads({ downloads, refreshed, t }: { downloads: DownloadLink[]; refreshed: boolean; t: Tr }) {
  const groups = EDITIONS.map((e) => ({ ...e, items: downloads.filter((d) => e.match(d.slug)) }));
  const grouped = groups.every((g) => g.items.length > 0);
  return (
    <section aria-label={t("Your files", "तुमच्या फाइल्स")} className="space-y-4">
      {grouped ? (
        groups.map((g) => {
          const heading = t(g.en, g.mr);
          return (
            <div key={g.id} className="space-y-3" role="group" aria-label={heading}>
              <h2 className={`border-b-2 border-[#102a4c]/15 pb-1 text-lg font-bold ${navy}`}>
                {heading} {t(`— ${g.items.length} files`, `— ${g.items.length} फाइल्स`)}
              </h2>
              <ul className="space-y-3">
                {g.items.map((d) => (
                  <DownloadItem key={d.slug} d={d} t={t} />
                ))}
              </ul>
            </div>
          );
        })
      ) : (
        <ul className="space-y-3">
          {downloads.map((d) => (
            <DownloadItem key={d.slug} d={d} t={t} />
          ))}
        </ul>
      )}
      <p className="text-sm text-[#102a4c]/75">
        {refreshed
          ? t(
              "Each download link works for about 3 days. Reopen this page or your saved link any time to get fresh links. Please do not share them.",
              "प्रत्येक डाउनलोड लिंक सुमारे 3 दिवस चालते. नवीन लिंकसाठी हे पेज किंवा तुमची सेव्ह केलेली लिंक कधीही पुन्हा उघडा. कृपया ती इतरांना देऊ नका.",
            )
          : t("These links are personal to your order. Please do not share them.", "या लिंक्स फक्त तुमच्या ऑर्डरसाठी आहेत. कृपया इतरांना देऊ नका.")}
      </p>
    </section>
  );
}

/** Top confirmation banner. Case A: the buyer gave an email. Case B: phone only (or the email could not be sent). */
function ConfirmationBanner({ status, t }: { status: OrderStatusResponse; t: Tr }) {
  const email = status.customerEmail?.trim() ?? "";
  const emailFailed = status.email?.status === "failed";
  const n = status.downloads?.length ?? 6;
  return (
    <div role="status" className="space-y-1 rounded-xl border-2 border-green-700 bg-green-50 p-4 text-green-950">
      {email && !emailFailed ? (
        <p className="text-base font-semibold leading-relaxed">
          {t(
            `Payment successful! We have sent all ${n} download links to ${email}. You can also download all files right below.`,
            `पेमेंट यशस्वी! सर्व ${n} फाइल्सची लिंक तुमच्या ${email} या ईमेलवर पाठवली आहे. तुम्ही खालील बटनांवरूनही सर्व फाइल्स आत्ताच डाउनलोड करू शकता.`,
          )}
        </p>
      ) : (
        <>
          <p className="text-base font-semibold leading-relaxed">
            {t(
              `Payment successful! Download all ${n} files below. Tap the green button below to save this link to your WhatsApp so you never lose access.`,
              `पेमेंट यशस्वी! खालील सर्व ${n} फाइल्स आत्ताच डाउनलोड करा. ही स्क्रीन चुकून बंद झाली तरी हरवू नये म्हणून खालील हिरव्या बटनाने लिंक स्वतःच्या WhatsApp वर सेव्ह करा.`,
            )}
          </p>
          {email && emailFailed && (
            <p className="text-sm">
              {t(`We could not email your files to ${email}. Please download them below.`, `${email} वर ईमेल पाठवता आली नाही. कृपया खालून डाउनलोड करा.`)}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** Copies text. Falls back to a hidden textarea for in-app browsers without the async clipboard API. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** One tap to save the permanent link in the buyer's own WhatsApp ("Message yourself"), plus a plain copy button. */
function SaveLinkBar({ status, orderToken, t }: { status: OrderStatusResponse; orderToken: string; t: Tr }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const ref = status.orderReference;
  const link = `https://${PRODUCT.domain}${orderPath(ref, orderToken)}`;
  const n = status.downloads?.length ?? 6;
  const message = `माझा दहावी (SSC) 2027 अभ्यास प्लॅनर (मराठी + Semi-English) — सर्व ${n} फाइल्सची डाउनलोड लिंक:\n${link}\nOrder ID: ${ref}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(message)}`;

  async function copy() {
    if (await copyText(link)) {
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 3000);
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-[#102a4c]/15 bg-white p-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 flex-1 items-center justify-center rounded-lg bg-[#128C7E] px-4 text-center text-base font-bold text-white hover:bg-[#0e6e63]"
        >
          {t("Save Download Link on WhatsApp", "डाउनलोड लिंक स्वतःच्या WhatsApp वर सेव्ह करा")}
        </a>
        <button
          type="button"
          onClick={copy}
          className="inline-flex min-h-12 items-center justify-center rounded-lg border-2 border-[#102a4c] bg-white px-4 font-semibold text-[#102a4c] sm:w-40"
        >
          {copied ? t("Link copied ✓", "लिंक कॉपी झाली ✓") : t("Copy Link", "लिंक कॉपी करा")}
        </button>
      </div>
      <p aria-live="polite" className="sr-only">{copied ? t("Link copied", "लिंक कॉपी झाली") : ""}</p>
      <p className="text-sm text-[#102a4c]/80">
        {t(
          'When WhatsApp opens, send it to "You (Message Yourself)" or to a family chat. All files stay saved there.',
          'WhatsApp उघडल्यावर "You (Message Yourself)" किंवा घरच्या चॅटमध्ये Send करा — सर्व 6 फाइल्स कायम सेव्ह राहतील.',
        )}
      </p>
    </div>
  );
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
  const t: Tr = useT();
  // undefined = still reading the browser session (server render); null = none found.
  const session = useSyncExternalStore(subscribeOrderSession, getOrderSessionSnapshot, () => undefined);
  // False until the first adoption pass has looked in the URL hand-off, this tab and the saved order, so "no order found" never flashes.
  const adopted = useSyncExternalStore(subscribeAdoption, getAdoptionSnapshot, () => false);
  const [status, setStatus] = useState<OrderStatusResponse | null>(null);
  const [gone, setGone] = useState(false);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    adoptSession();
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
        // A 24 hour status token that has expired: the long-lived recovery token saved in this browser may still open the same order.
        const saved = getSavedOrderSnapshot();
        if (saved && saved.orderRef === session!.orderReference && saved.orderToken !== session!.statusToken) {
          saveOrderSession({ orderReference: saved.orderRef, statusToken: saved.orderToken });
          return;
        }
        if (saved && saved.orderToken === session!.statusToken) clearSavedOrder(); // the saved link itself is no longer valid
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

  // Remember a paid order in this browser, so the page (and the home page) can reopen it after the tab was closed.
  useEffect(() => {
    if (!status) return;
    if (status.stage === "refunded") {
      clearSavedOrder();
      return;
    }
    if (PAID_STAGES.has(status.stage) && status.orderToken) {
      saveOrder({
        orderRef: status.orderReference,
        orderToken: status.orderToken,
        email: status.customerEmail ?? "",
        phone: status.customerPhone ?? "",
        productSlug: status.productSlug,
      });
    }
  }, [status]);

  // Ad Purchase event, once per order and ONLY for a purchase completed in this tab (session.fresh). Reopening a saved link, a restored
  // order or a link opened on another device never counts, and a per-order flag in localStorage stops a repeat in the same browser.
  const paidReference = status && PAID_STAGES.has(status.stage) ? status.orderReference : null;
  const productSlug = status?.productSlug;
  const fresh = session?.fresh === true;
  const knownAmount = session?.amountPaise;
  useEffect(() => {
    if (!paidReference || !productSlug || !fresh) return;
    if (knownAmount != null) {
      trackPurchaseOnce(paidReference, knownAmount);
      return;
    }
    const controller = new AbortController();
    fetchProduct(productSlug, controller.signal)
      .then((p) => trackPurchaseOnce(paidReference, p.pricePaise))
      .catch(() => {});
    return () => controller.abort();
  }, [paidReference, productSlug, fresh, knownAmount]);

  const ref = status?.orderReference ?? session?.orderReference;
  const loading = !adopted || session === undefined;
  const ready = status?.stage === "fulfilment_ready" && !!status.downloads;
  const paid = !!status && PAID_STAGES.has(status.stage);

  return (
    <div className="bg-[#FFF8EC]">
      <div className={`mx-auto max-w-2xl space-y-4 px-4 py-10 ${navy}`}>
        <h1 className="text-2xl font-bold">
          {status?.stage === "fulfilment_ready"
            ? t("Your files are ready", "तुमच्या फाइल्स तयार आहेत")
            : status?.stage === "refunded"
              ? t("Order refunded", "ऑर्डरचा परतावा झाला")
              : status?.stage === "payment_failed"
                ? t("Payment not completed", "पेमेंट पूर्ण झाले नाही")
                : t("Order status", "ऑर्डर स्थिती")}
        </h1>

        {loading && <p aria-busy="true">{t("Loading…", "लोड होत आहे…")}</p>}

        {!loading && session === null && (
          <div className="space-y-2">
            <p>{t("We could not find an order in this browser.", "या ब्राउझरमध्ये आम्हाला कोणतीही ऑर्डर सापडली नाही.")}</p>
            <p>
              {t(
                "If you have paid, open the saved download link from your WhatsApp or email. If you cannot find it, contact support with your registered mobile number or Razorpay Payment ID.",
                "तुम्ही पेमेंट केले असल्यास, तुमच्या WhatsApp किंवा ईमेलमधील सेव्ह केलेली डाउनलोड लिंक उघडा. ती सापडत नसल्यास, तुमचा नोंदणीकृत मोबाईल नंबर किंवा Razorpay Payment ID सोबत सपोर्टशी संपर्क साधा.",
              )}
            </p>
            <Support t={t} />
            <Link className="underline" href="/">{t("Back to the product page", "उत्पादन पानावर परत जा")}</Link>
          </div>
        )}

        {session && gone && (
          <div className="space-y-2" role="alert">
            <p>
              {t(
                "This link has expired or is not valid. Your payment, if you made one, is not affected.",
                "ही लिंक संपली आहे किंवा वैध नाही. तुम्ही पेमेंट केले असल्यास त्यावर परिणाम झालेला नाही.",
              )}
            </p>
            <p>
              {t(
                "Open the saved link from your WhatsApp or email, or contact support with your registered mobile number or Razorpay Payment ID.",
                "तुमच्या WhatsApp किंवा ईमेलमधील सेव्ह केलेली लिंक उघडा, किंवा तुमचा नोंदणीकृत मोबाईल नंबर / Razorpay Payment ID सोबत सपोर्टशी संपर्क साधा.",
              )}
            </p>
            <Support t={t} reference={session.orderReference} />
          </div>
        )}

        {!loading && session && !gone && !status && !timedOut && (
          <p role="status" aria-live="polite" aria-busy="true">{t("Checking your order…", "तुमची ऑर्डर तपासत आहे…")}</p>
        )}

        {status && !gone && (
          <div className="space-y-4" aria-live="polite">
            {/* 1. The confirmation, first, above every download button. */}
            {ready && <ConfirmationBanner status={status} t={t} />}

            {/* 2. Save the permanent link in the buyer's own WhatsApp, directly under the banner. */}
            {paid && status.orderToken && <SaveLinkBar status={status} orderToken={status.orderToken} t={t} />}

            {ref && (
              <p className="text-sm">
                {t("Order reference: ", "ऑर्डर रेफरन्स: ")}
                <span className="font-mono font-semibold">{ref}</span>
                {t(". Keep it for support.", ". सपोर्टसाठी जपून ठेवा.")}
              </p>
            )}

            {status.stage === "payment_pending" && (
              <>
                <p>
                  {t(
                    "We are confirming your payment with the payment provider. This usually takes a few seconds. Please keep this page open and do not pay again.",
                    "आम्ही पेमेंट प्रदात्याकडे तुमचे पेमेंट तपासत आहोत. यास सहसा काही सेकंद लागतात. हे पेज उघडे ठेवा आणि पुन्हा पेमेंट करू नका.",
                  )}
                </p>
                <p className="text-sm text-[#102a4c]/75">
                  {t("Downloads are released only after the payment is confirmed by our server.", "आमच्या सर्व्हरने पेमेंट निश्चित केल्यानंतरच डाउनलोड मिळतात.")}
                </p>
              </>
            )}

            {(status.stage === "payment_verified" || status.stage === "fulfilment_processing") && (
              <p>
                {t(
                  "Your payment is confirmed. We are preparing your files now. This page will update by itself.",
                  "तुमचे पेमेंट निश्चित झाले आहे. आम्ही तुमच्या फाइल्स तयार करत आहोत. हे पेज आपोआप अपडेट होईल.",
                )}
              </p>
            )}

            {ready && status.downloads && <Downloads downloads={status.downloads} refreshed={!!status.orderToken} t={t} />}

            {(status.stage === "fulfilment_delayed" || status.stage === "fulfilment_unavailable") && (
              <>
                <p>
                  {t(
                    "Your payment is confirmed, but we could not prepare your files automatically. You do not need to pay again.",
                    "तुमचे पेमेंट निश्चित झाले आहे, पण आम्ही तुमच्या फाइल्स आपोआप तयार करू शकलो नाही. पुन्हा पेमेंट करण्याची गरज नाही.",
                  )}
                </p>
                <Support t={t} email={status.supportEmail} reference={status.orderReference} />
              </>
            )}

            {status.stage === "payment_failed" && (
              <>
                <p>
                  {t(
                    "That payment attempt did not go through. You can try again from checkout.",
                    "तो पेमेंट प्रयत्न यशस्वी झाला नाही. तुम्ही चेकआउटमधून पुन्हा प्रयत्न करू शकता.",
                  )}
                </p>
                <Link className="underline" href="/checkout/">{t("Back to checkout", "चेकआउटवर परत जा")}</Link>
                <Support t={t} email={status.supportEmail} reference={status.orderReference} />
              </>
            )}

            {status.stage === "refunded" && (
              <>
                <p>
                  {t(
                    "This order has been refunded, so its downloads are no longer available.",
                    "या ऑर्डरचा परतावा झाला आहे, त्यामुळे तिचे डाउनलोड आता उपलब्ध नाहीत.",
                  )}
                </p>
                <Support t={t} email={status.supportEmail} reference={status.orderReference} />
              </>
            )}

            {/* Email confirmation detail for an order that has an email (nothing is shown for a phone-only order). */}
            {ready && status.email && status.customerEmail && status.email.status === "failed" && (
              <p className="text-sm">
                {t(
                  "We could not email your files. You can download them here, or contact support to have them resent.",
                  "आम्ही तुमच्या फाइल्स ईमेल करू शकलो नाही. तुम्ही त्या येथून डाउनलोड करू शकता, किंवा पुन्हा पाठवण्यासाठी सपोर्टशी संपर्क साधा.",
                )}
              </p>
            )}
          </div>
        )}

        {session && !gone && timedOut && !status?.terminal && (
          <div role="status" className="space-y-2 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
            <p>
              {t(
                "This is taking longer than expected. Your payment is safe and you do not need to pay again.",
                "यास अपेक्षेपेक्षा जास्त वेळ लागत आहे. तुमचे पेमेंट सुरक्षित आहे आणि पुन्हा पेमेंट करण्याची गरज नाही.",
              )}
            </p>
            <p>
              {t(
                "If you gave an email, we will send your files there once everything is confirmed. You can also refresh this page in a few minutes.",
                "तुम्ही ईमेल दिला असल्यास, सर्व निश्चित झाल्यावर आम्ही फाइल्स तिथे पाठवू. काही मिनिटांनी हे पेज रिफ्रेश करूनही पाहू शकता.",
              )}
            </p>
            <Support t={t} email={status?.supportEmail} reference={session.orderReference} />
          </div>
        )}
      </div>
    </div>
  );
}
