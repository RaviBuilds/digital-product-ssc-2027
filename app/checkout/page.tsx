"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Shell } from "@/components/Shell";
import { useProduct } from "@/lib/api";
import { formatPrice } from "@/lib/config";
import { OtpError, sendOtp, verifyOtp, type OtpErrorCode } from "@/lib/otp";
import {
  OrderError,
  createOrder,
  forwardCallback,
  loadCheckoutScript,
  openCheckout,
  verifyWithRetry,
  type RazorpaySuccess,
} from "@/lib/razorpay";
import { saveOrderSession } from "@/lib/orderStatus";
import { trackInitiateCheckout } from "@/lib/metaPixel";

type Phase = "email" | "sending" | "code" | "verifying" | "verified";
/** idle -> creating (server order) -> open (Razorpay window) -> forwarding (callback + server verification) */
type PayState = "idle" | "creating" | "open" | "forwarding";

/** What the customer sees when a step fails. `action` says how they recover. */
interface Notice {
  tone: "error" | "info";
  text: string;
  action?: "retry-send" | "new-code";
}

function describe(err: unknown): { notice: Notice; cooldown?: number; phaseHint?: "email" | "code" } {
  if (!(err instanceof OtpError)) {
    return { notice: { tone: "error", text: "Something went wrong. Please try again." } };
  }
  const code: OtpErrorCode = err.code;
  switch (code) {
    case "otp_invalid":
      return {
        notice: {
          tone: "error",
          text:
            err.attemptsRemaining !== undefined
              ? `That code is not correct. ${err.attemptsRemaining} ${err.attemptsRemaining === 1 ? "attempt" : "attempts"} left.`
              : "That code is not correct.",
        },
      };
    case "otp_expired":
      return { notice: { tone: "error", text: "This code has expired. Request a new code.", action: "new-code" } };
    case "otp_attempts_exceeded":
      return { notice: { tone: "error", text: "Too many incorrect attempts. Request a new code.", action: "new-code" } };
    case "otp_cooldown":
      return {
        notice: { tone: "info", text: "Please wait a moment before requesting another code." },
        cooldown: err.retryAfterSeconds,
        phaseHint: "code",
      };
    case "rate_limited":
      return {
        notice: {
          tone: "error",
          text: err.retryAfterSeconds
            ? `Too many requests. Please try again in ${Math.ceil(err.retryAfterSeconds / 60)} minute(s).`
            : "Too many requests. Please try again later.",
        },
        cooldown: err.retryAfterSeconds,
      };
    case "email_delivery_failed":
      return { notice: { tone: "error", text: "We could not send the verification email. Please try again.", action: "retry-send" } };
    case "invalid_request":
      return { notice: { tone: "error", text: "Please check the email address and try again." } };
    case "product_not_found":
      return { notice: { tone: "error", text: "This product is not available for purchase right now." } };
    case "network":
      return { notice: { tone: "error", text: err.message, action: "retry-send" } };
    default:
      return { notice: { tone: "error", text: err.message } };
  }
}

export default function Checkout() {
  const state = useProduct();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [phase, setPhase] = useState<Phase>("email");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [cooldown, setCooldown] = useState(0);
  // Held in memory only. The server stores just a hash and re-checks it when the order is created.
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [pay, setPay] = useState<PayState>("idle");
  const router = useRouter();
  // One key per verified email session. A retry sends the same key, so the server returns the same order.
  const idempotencyKey = useRef("");
  // Synchronous guard: state updates are async, so a fast double click could otherwise start two orders.
  const submitLock = useRef(false);
  const returnedFromRazorpay = useRef(false);
  // InitiateCheckout is sent once per checkout visit: on email verification or on Continue to payment, whichever comes first.
  const checkoutTracked = useRef(false);

  function trackCheckoutOnce() {
    if (checkoutTracked.current || state.status !== "ready") return;
    checkoutTracked.current = true;
    trackInitiateCheckout(state.product.pricePaise);
  }

  const emailLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  async function requestCode() {
    setNotice(null);
    setOtp("");
    setPhase("sending");
    try {
      const res = await sendOtp(email.trim());
      setCooldown(res.resendAfterSeconds);
      setNotice({ tone: "info", text: `We sent a 6-digit code to ${email.trim()}. It is valid for ${Math.round(res.expiresInSeconds / 60)} minutes.` });
      setPhase("code");
    } catch (err) {
      const d = describe(err);
      setNotice(d.notice);
      if (d.cooldown) setCooldown(d.cooldown);
      setPhase(d.phaseHint ?? "email");
    }
  }

  async function submitCode() {
    setNotice(null);
    setPhase("verifying");
    try {
      const res = await verifyOtp(email.trim(), otp);
      setVerificationToken(res.verificationToken);
      idempotencyKey.current = crypto.randomUUID();
      setPhase("verified");
      trackCheckoutOnce();
    } catch (err) {
      const d = describe(err);
      setNotice(d.notice);
      setOtp("");
      setPhase("code");
    }
  }

  function changeEmail() {
    setPhase("email");
    setOtp("");
    setNotice(null);
    setVerificationToken(null);
    idempotencyKey.current = "";
  }

  const busy = phase === "sending" || phase === "verifying";
  // Enabled only when the backend confirmed the email, the terms box is ticked and the product loaded
  // (the API returns 404 for an inactive product, so "ready" means purchasable). The server re-checks all of it.
  const canContinue =
    state.status === "ready" && phase === "verified" && verificationToken !== null && agreed && pay === "idle";

  /**
   * Razorpay returned from a payment. The browser's callback is only a claim. This hands the claim to the server, asks the
   * server to verify it (signature plus an authenticated Razorpay read) and then moves to the status page, which shows only
   * what the server reports. A pending answer, a gateway timeout or a lost connection are not failures: the webhook and
   * scheduled reconciliation can still confirm the payment, and the status page keeps checking.
   */
  async function finish(order: { orderReference: string; statusToken: string; amountPaise: number }, response: RazorpaySuccess) {
    setPay("forwarding");
    // Kept for the status page (this tab only). The token is a capability for this one order and is never put in a query string.
    saveOrderSession({ orderReference: order.orderReference, statusToken: order.statusToken, amountPaise: order.amountPaise, payment: response });
    await forwardCallback(order.orderReference, response);
    const outcome = await verifyWithRetry(order.orderReference, response);
    const hand = `#ref=${encodeURIComponent(order.orderReference)}&t=${encodeURIComponent(order.statusToken)}`;
    switch (outcome.kind) {
      case "invalid":
        // The signature or pairing did not check out. Nothing is released. Do not keep the proof around.
        router.push(`/failed/?reason=verification&ref=${encodeURIComponent(order.orderReference)}`);
        return;
      case "failed":
        router.push(`/failed/?ref=${encodeURIComponent(order.orderReference)}`);
        return;
      default:
        // paid, pending or unavailable (timeout): the status page shows the verified state and keeps checking.
        router.push(`/success/${hand}`);
    }
  }

  async function startPayment() {
    if (submitLock.current || !canContinue || !verificationToken || state.status !== "ready") return;
    submitLock.current = true;
    trackCheckoutOnce();
    setNotice(null);
    setPay("creating");
    try {
      const order = await createOrder({
        email: email.trim(),
        verificationToken,
        acceptedTerms: agreed,
        idempotencyKey: idempotencyKey.current,
      });
      await loadCheckoutScript();
      returnedFromRazorpay.current = false;
      setPay("open");
      openCheckout(order, state.product.name, {
        onReturned: (r) => {
          returnedFromRazorpay.current = true;
          void finish(order, r);
        },
        onDismiss: () => {
          if (returnedFromRazorpay.current) return;
          submitLock.current = false;
          setPay("idle");
          setNotice({ tone: "info", text: "The payment window was closed. You have not been charged. You can continue to payment again." });
        },
        onAttemptFailed: () =>
          setNotice({ tone: "error", text: "That payment attempt did not go through. You can try again in the payment window." }),
      });
    } catch (err) {
      submitLock.current = false;
      setPay("idle");
      if (!(err instanceof OrderError)) {
        setNotice({ tone: "error", text: "Something went wrong. Please try again." });
        return;
      }
      switch (err.code) {
        case "verification_invalid":
        case "verification_expired":
        case "verification_consumed":
        case "idempotency_conflict":
          // Start over with a fresh email check. The server will not reuse a spent verification.
          setVerificationToken(null);
          idempotencyKey.current = "";
          setPhase("email");
          setOtp("");
          setNotice({ tone: "error", text: "Your email verification is no longer valid. Please verify your email again." });
          break;
        case "order_not_payable":
          // An order for this verification already exists and is no longer open. Its status needs the token that was
          // issued when it was created; if this tab has it the status page shows it, otherwise it explains what to do.
          submitLock.current = true;
          router.push("/success/");
          break;
        case "release_unavailable":
          setNotice({ tone: "error", text: "This product is not available for purchase right now. You have not been charged." });
          break;
        case "rate_limited":
          setNotice({ tone: "error", text: "Too many attempts. Please wait a few minutes and try again." });
          break;
        default:
          // Includes payment_provider_error / timeout and network. The same key makes a retry safe.
          setNotice({ tone: "error", text: err.message });
      }
    }
  }

  return (
    <Shell>
      <div className="mx-auto max-w-lg space-y-6 px-4 py-10">
        <h1 className="text-2xl font-bold">Checkout</h1>

        {state.status === "loading" && (
          <p aria-busy="true" className="rounded-lg border border-slate-200 p-4 text-slate-500">
            Loading product details…
          </p>
        )}

        {state.status === "error" && (
          <div role="alert" className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            <p>{state.message}</p>
            <div className="flex gap-4">
              <button type="button" onClick={state.retry} className="underline">Try again</button>
              <Link href="/" className="underline">Back to the product page</Link>
            </div>
          </div>
        )}

        {state.status === "ready" && (
          <>
            <div className="rounded-lg border border-slate-200 p-4">
              <p className="font-semibold">{state.product.name}</p>
              {/* The amount is rendered from the API response (D1). There is no input that can change it. */}
              <p className="text-2xl font-bold">{formatPrice(state.product.pricePaise)}</p>
              <p className="mt-2 text-sm text-slate-600">
                You receive: {new Intl.ListFormat("en", { style: "long", type: "conjunction" }).format(state.product.assets.map((a) => a.label))}, by download and email.
              </p>
            </div>

            <form className="space-y-4" onSubmit={(e) => e.preventDefault()} noValidate>
              <div>
                <label htmlFor="email" className="block text-sm font-medium">Email</label>
                <input
                  id="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  required
                  value={email}
                  disabled={phase !== "email" && phase !== "sending"}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 block min-h-12 w-full rounded-lg border border-slate-300 px-3 text-base disabled:bg-slate-100"
                />
                {(phase === "code" || phase === "verifying") && (
                  <button type="button" onClick={changeEmail} className="mt-1 text-sm underline">Change email</button>
                )}
              </div>

              {phase === "email" || phase === "sending" ? (
                <button
                  type="button"
                  onClick={requestCode}
                  disabled={!emailLooksValid || busy || cooldown > 0}
                  className="min-h-12 w-full rounded-lg bg-indigo-700 font-semibold text-white disabled:opacity-50"
                >
                  {phase === "sending" ? "Sending code…" : cooldown > 0 ? `Try again in ${cooldown}s` : "Send verification code"}
                </button>
              ) : null}

              {(phase === "code" || phase === "verifying") && (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="otp" className="block text-sm font-medium">Verification code</label>
                    <input
                      id="otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]*"
                      maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      className="mt-1 block min-h-12 w-full rounded-lg border border-slate-300 px-3 text-center text-xl tracking-[0.5em]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={submitCode}
                    disabled={otp.length !== 6 || busy}
                    className="min-h-12 w-full rounded-lg bg-indigo-700 font-semibold text-white disabled:opacity-50"
                  >
                    {phase === "verifying" ? "Verifying…" : "Verify email"}
                  </button>
                  <button
                    type="button"
                    onClick={requestCode}
                    disabled={cooldown > 0 || busy}
                    className="min-h-12 w-full rounded-lg border border-slate-300 font-medium disabled:opacity-50"
                  >
                    {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
                  </button>
                </div>
              )}

              {phase === "verified" && (
                <p role="status" className="rounded-lg bg-green-50 p-3 font-medium text-green-900">
                  ✓ Email verified: {email.trim()}
                </p>
              )}

              {notice && (
                <div
                  role={notice.tone === "error" ? "alert" : "status"}
                  className={`rounded-lg p-3 text-sm ${notice.tone === "error" ? "bg-red-50 text-red-900" : "bg-indigo-50 text-indigo-900"}`}
                >
                  <p>{notice.text}</p>
                  {notice.action === "retry-send" && (
                    <button type="button" onClick={requestCode} disabled={busy} className="mt-2 underline">Retry</button>
                  )}
                  {notice.action === "new-code" && (
                    <button type="button" onClick={requestCode} disabled={busy || cooldown > 0} className="mt-2 underline">
                      {cooldown > 0 ? `Send a new code in ${cooldown}s` : "Send a new code"}
                    </button>
                  )}
                </div>
              )}

              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 size-5" />
                <span>I accept the <a className="underline" href="/terms/">Terms</a> and the <a className="underline" href="/refund-policy/">refund and cancellation policy</a>.</span>
              </label>

              <button
                type="button"
                disabled={!canContinue}
                onClick={startPayment}
                aria-busy={pay !== "idle"}
                className="min-h-12 w-full rounded-lg bg-indigo-700 font-semibold text-white disabled:opacity-50"
              >
                {pay === "creating"
                  ? "Preparing secure payment…"
                  : pay === "open"
                    ? "Payment window open…"
                    : pay === "forwarding"
                      ? "Confirming with the store…"
                      : "Continue to payment"}
              </button>
              <p className="text-xs text-slate-500">
                Payment is made in Razorpay&apos;s secure window. You never enter card or UPI details on this site. The server re-checks your email verification and consent before any order is created.
              </p>
            </form>
          </>
        )}
      </div>
    </Shell>
  );
}
