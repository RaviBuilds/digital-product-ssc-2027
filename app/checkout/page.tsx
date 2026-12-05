"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Shell } from "@/components/Shell";
import { useT } from "@/components/landing/i18n";
import { useProduct } from "@/lib/api";
import { PRODUCT_SLUG, formatPrice } from "@/lib/config";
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
/** Picks the Marathi or English string for the current language (Marathi is the default, `?lang=en` switches). */
type Tr = (en: string, mr: string) => string;

/** What the customer sees when a step fails. `action` says how they recover. */
interface Notice {
  tone: "error" | "info";
  text: string;
  action?: "retry-send" | "new-code";
}

/**
 * OTP progress kept in sessionStorage so a reload of the in-app browser (for example while the parent opens Gmail to read
 * the code) lands back on the same step. It lives in this tab only and expires after 12 minutes, so a stale token is never reused.
 */
const STATE_KEY = `phixl_checkout_state_${PRODUCT_SLUG}`;
const CHECKOUT_TRACKED_KEY = `phixl_checkout_tracked_${PRODUCT_SLUG}`;
const STATE_TTL_MS = 12 * 60 * 1000;

interface SavedState {
  email: string;
  step: "code" | "verified";
  verificationToken: string | null;
  idempotencyKey: string;
  savedAt: number;
}

function saveState(s: Omit<SavedState, "savedAt">): void {
  try {
    window.sessionStorage.setItem(STATE_KEY, JSON.stringify({ ...s, savedAt: Date.now() } satisfies SavedState));
  } catch {
    // Storage blocked or full: checkout still works, it just cannot survive a reload.
  }
}

function clearState(): void {
  try {
    window.sessionStorage.removeItem(STATE_KEY);
  } catch {
    // see above
  }
}

function loadState(): SavedState | null {
  try {
    const raw = window.sessionStorage.getItem(STATE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<SavedState> | null;
    const valid =
      s !== null &&
      typeof s === "object" &&
      typeof s.email === "string" &&
      s.email.length > 0 &&
      (s.step === "code" || (s.step === "verified" && typeof s.verificationToken === "string" && s.verificationToken.length > 0)) &&
      typeof s.savedAt === "number" &&
      typeof s.idempotencyKey === "string" &&
      Date.now() - s.savedAt >= 0 &&
      Date.now() - s.savedAt < STATE_TTL_MS;
    if (!valid) {
      clearState();
      return null;
    }
    return s as SavedState;
  } catch {
    clearState();
    return null;
  }
}

function describe(err: unknown, t: Tr): { notice: Notice; cooldown?: number; phaseHint?: "email" | "code" } {
  if (!(err instanceof OtpError)) {
    return { notice: { tone: "error", text: t("Something went wrong. Please try again.", "काहीतरी चुकले. कृपया पुन्हा प्रयत्न करा.") } };
  }
  const code: OtpErrorCode = err.code;
  switch (code) {
    case "otp_invalid":
      return {
        notice: {
          tone: "error",
          text:
            err.attemptsRemaining !== undefined
              ? t(
                  `That code is not correct. ${err.attemptsRemaining} ${err.attemptsRemaining === 1 ? "attempt" : "attempts"} left.`,
                  `कोड बरोबर नाही. ${err.attemptsRemaining} प्रयत्न शिल्लक.`,
                )
              : t("That code is not correct.", "कोड बरोबर नाही."),
        },
      };
    case "otp_expired":
      return {
        notice: {
          tone: "error",
          text: t("This code has expired. Request a new code.", "या कोडची मुदत संपली आहे. नवा कोड मागवा."),
          action: "new-code",
        },
      };
    case "otp_attempts_exceeded":
      return {
        notice: {
          tone: "error",
          text: t("Too many incorrect attempts. Request a new code.", "खूप चुकीचे प्रयत्न झाले. नवा कोड मागवा."),
          action: "new-code",
        },
      };
    case "otp_cooldown":
      return {
        notice: { tone: "info", text: t("Please wait a moment before requesting another code.", "दुसरा कोड मागवण्यापूर्वी थोडा वेळ थांबा.") },
        cooldown: err.retryAfterSeconds,
        phaseHint: "code",
      };
    case "rate_limited":
      return {
        notice: {
          tone: "error",
          text: err.retryAfterSeconds
            ? t(
                `Too many requests. Please try again in ${Math.ceil(err.retryAfterSeconds / 60)} minute(s).`,
                `खूप विनंत्या झाल्या. ${Math.ceil(err.retryAfterSeconds / 60)} मिनिटांनी पुन्हा प्रयत्न करा.`,
              )
            : t("Too many requests. Please try again later.", "खूप विनंत्या झाल्या. कृपया नंतर पुन्हा प्रयत्न करा."),
        },
        cooldown: err.retryAfterSeconds,
      };
    case "email_delivery_failed":
      return {
        notice: {
          tone: "error",
          text: t("We could not send the verification email. Please try again.", "पडताळणी ईमेल पाठवता आला नाही. कृपया पुन्हा प्रयत्न करा."),
          action: "retry-send",
        },
      };
    case "invalid_request":
      return { notice: { tone: "error", text: t("Please check the email address and try again.", "कृपया ईमेल पत्ता तपासून पुन्हा प्रयत्न करा.") } };
    case "product_not_found":
      return { notice: { tone: "error", text: t("This product is not available for purchase right now.", "हे उत्पादन सध्या खरेदीसाठी उपलब्ध नाही.") } };
    case "network":
      return { notice: { tone: "error", text: err.message, action: "retry-send" } };
    default:
      return { notice: { tone: "error", text: err.message } };
  }
}

export default function Checkout() {
  const state = useProduct();
  const t: Tr = useT();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [phase, setPhase] = useState<Phase>("email");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [cooldown, setCooldown] = useState(0);
  // Kept in memory and mirrored to sessionStorage (see STATE_KEY). The server stores just a hash and re-checks it when the order is created.
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [pay, setPay] = useState<PayState>("idle");
  const router = useRouter();
  // One key per verified email session. A retry sends the same key, so the server returns the same order.
  const idempotencyKey = useRef("");
  // Synchronous guard: state updates are async, so a fast double click could otherwise start two orders.
  const submitLock = useRef(false);
  const returnedFromRazorpay = useRef(false);
  // InitiateCheckout is sent once per checkout visit, as soon as the product is ready. The ref guards re-renders and
  // strict-mode effect replays; the sessionStorage flag stops a webview reload (same tab, same session) from sending it again.
  const checkoutTracked = useRef(false);

  function trackCheckoutOnce() {
    if (checkoutTracked.current || state.status !== "ready") return;
    checkoutTracked.current = true;
    try {
      const at = Number(window.sessionStorage.getItem(CHECKOUT_TRACKED_KEY));
      if (at && Date.now() - at < STATE_TTL_MS) return;
      window.sessionStorage.setItem(CHECKOUT_TRACKED_KEY, String(Date.now()));
    } catch {
      // Storage blocked: the in-page ref still limits this visit to one event.
    }
    trackInitiateCheckout(state.product.pricePaise);
  }

  const emailLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  // Restore OTP progress after a reload. Runs once on mount, after hydration, so the static HTML and first render match.
  useEffect(() => {
    const saved = loadState();
    if (!saved) return;
    idempotencyKey.current = saved.idempotencyKey || crypto.randomUUID();
    /* Reading sessionStorage during render would break static-export hydration, so the restore must happen here. */
    /* eslint-disable react-hooks/set-state-in-effect */
    setEmail(saved.email);
    if (saved.step === "verified" && saved.verificationToken) {
      setVerificationToken(saved.verificationToken);
      setPhase("verified");
    } else {
      setPhase("code");
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  // Early InitiateCheckout: the product is ready, the buyer is on the checkout page.
  const productReady = state.status === "ready";
  useEffect(() => {
    if (productReady) trackCheckoutOnce();
    // trackCheckoutOnce is idempotent and only reads the latest product through `state`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productReady]);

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
      const minutes = Math.round(res.expiresInSeconds / 60);
      setNotice({
        tone: "info",
        text: t(
          `We sent a 6-digit code to ${email.trim()}. It is valid for ${minutes} minutes.`,
          `${email.trim()} वर 6 अंकी कोड पाठवला आहे. तो ${minutes} मिनिटे वैध आहे.`,
        ),
      });
      setPhase("code");
      saveState({ email: email.trim(), step: "code", verificationToken: null, idempotencyKey: "" });
    } catch (err) {
      const d = describe(err, t);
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
      saveState({ email: email.trim(), step: "verified", verificationToken: res.verificationToken, idempotencyKey: idempotencyKey.current });
    } catch (err) {
      const d = describe(err, t);
      setNotice(d.notice);
      setOtp("");
      setPhase("code");
    }
  }

  function changeEmail() {
    clearState();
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
    // The email verification is spent once the order exists. Do not restore it after leaving this page.
    clearState();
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
          setNotice({
            tone: "info",
            text: t(
              "The payment window was closed. You have not been charged. You can continue to payment again.",
              "पेमेंट विंडो बंद झाली. तुमच्याकडून पैसे घेतलेले नाहीत. तुम्ही पुन्हा पेमेंटकडे जाऊ शकता.",
            ),
          });
        },
        onAttemptFailed: () =>
          setNotice({
            tone: "error",
            text: t(
              "That payment attempt did not go through. You can try again in the payment window.",
              "हा पेमेंट प्रयत्न यशस्वी झाला नाही. तुम्ही पेमेंट विंडोमध्ये पुन्हा प्रयत्न करू शकता.",
            ),
          }),
      });
    } catch (err) {
      submitLock.current = false;
      setPay("idle");
      if (!(err instanceof OrderError)) {
        setNotice({ tone: "error", text: t("Something went wrong. Please try again.", "काहीतरी चुकले. कृपया पुन्हा प्रयत्न करा.") });
        return;
      }
      switch (err.code) {
        case "verification_invalid":
        case "verification_expired":
        case "verification_consumed":
        case "idempotency_conflict":
          // Start over with a fresh email check. The server will not reuse a spent verification.
          clearState();
          setVerificationToken(null);
          idempotencyKey.current = "";
          setPhase("email");
          setOtp("");
          setNotice({
            tone: "error",
            text: t(
              "Your email verification is no longer valid. Please verify your email again.",
              "तुमची ईमेल पडताळणी आता वैध नाही. कृपया ईमेल पुन्हा पडताळा.",
            ),
          });
          break;
        case "order_not_payable":
          // An order for this verification already exists and is no longer open. Its status needs the token that was
          // issued when it was created; if this tab has it the status page shows it, otherwise it explains what to do.
          clearState();
          submitLock.current = true;
          router.push("/success/");
          break;
        case "release_unavailable":
          setNotice({
            tone: "error",
            text: t(
              "This product is not available for purchase right now. You have not been charged.",
              "हे उत्पादन सध्या खरेदीसाठी उपलब्ध नाही. तुमच्याकडून पैसे घेतलेले नाहीत.",
            ),
          });
          break;
        case "rate_limited":
          setNotice({
            tone: "error",
            text: t("Too many attempts. Please wait a few minutes and try again.", "खूप प्रयत्न झाले. काही मिनिटे थांबून पुन्हा प्रयत्न करा."),
          });
          break;
        default:
          // Includes payment_provider_error / timeout and network. The same key makes a retry safe.
          setNotice({ tone: "error", text: err.message });
      }
    }
  }

  const primaryButton = "min-h-12 w-full rounded-lg bg-[#C4006B] font-semibold text-white hover:bg-[#9f0057] disabled:opacity-50";
  const secondaryButton = "min-h-12 w-full rounded-lg border border-[#102a4c]/40 font-medium text-[#102a4c] disabled:opacity-50";
  const fieldClass = "mt-1 block min-h-12 w-full rounded-lg border border-[#102a4c]/40 bg-white px-3 text-base text-[#102a4c] disabled:bg-[#102a4c]/5";

  return (
    <Shell>
      <div className="bg-[#FFF8EC]">
        <div className="mx-auto max-w-lg space-y-6 px-4 py-10">
          <h1 className="text-2xl font-bold text-[#102a4c]">{t("Checkout", "चेकआउट")}</h1>

          {state.status === "loading" && (
            <p aria-busy="true" className="rounded-lg border border-[#102a4c]/20 bg-white p-4 text-[#102a4c]/70">
              {t("Loading product details…", "उत्पादनाची माहिती लोड होत आहे…")}
            </p>
          )}

          {state.status === "error" && (
            <div role="alert" className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
              <p>{state.message}</p>
              <div className="flex gap-4">
                <button type="button" onClick={state.retry} className="underline">{t("Try again", "पुन्हा प्रयत्न करा")}</button>
                <Link href="/" className="underline">{t("Back to the product page", "उत्पादन पानावर परत जा")}</Link>
              </div>
            </div>
          )}

          {state.status === "ready" && (
            <div className="space-y-5 rounded-2xl border-2 border-[#102a4c] bg-white p-5 shadow-sm">
              <div className="border-b border-[#102a4c]/15 pb-4">
                <p className="font-semibold text-[#102a4c]">{state.product.name}</p>
                {/* The amount is rendered from the API response (D1). There is no input that can change it. */}
                <p className="text-2xl font-bold text-[#102a4c]">{formatPrice(state.product.pricePaise)}</p>
                <p className="mt-2 text-sm text-[#102a4c]/80">
                  {t(
                    "Marathi + Semi-English dual-edition bundle: 6 files (A4 PDF, Phone PDF, Searchable HTML × 2 editions), by download and email.",
                    "मराठी + Semi-English दोन्ही आवृत्त्यांचा बंडल: 6 फाइल्स (A4 PDF, फोन PDF, सर्चेबल HTML × 2 आवृत्त्या), डाउनलोड आणि ईमेलद्वारे.",
                  )}
                </p>
              </div>

              <form className="space-y-4" onSubmit={(e) => e.preventDefault()} noValidate>
                <div>
                  <label htmlFor="email" className="block text-sm font-medium text-[#102a4c]">{t("Email", "ईमेल")}</label>
                  <input
                    id="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    value={email}
                    disabled={phase !== "email" && phase !== "sending"}
                    onChange={(e) => setEmail(e.target.value)}
                    className={fieldClass}
                  />
                  {(phase === "code" || phase === "verifying" || phase === "verified") && (
                    <button type="button" onClick={changeEmail} disabled={pay !== "idle"} className="mt-1 text-sm text-[#102a4c] underline disabled:opacity-50">
                      {t("Change email", "ईमेल बदला")}
                    </button>
                  )}
                </div>

                {phase === "email" || phase === "sending" ? (
                  <button type="button" onClick={requestCode} disabled={!emailLooksValid || busy || cooldown > 0} className={primaryButton}>
                    {phase === "sending"
                      ? t("Sending code…", "कोड पाठवत आहे…")
                      : cooldown > 0
                        ? t(`Try again in ${cooldown}s`, `${cooldown}s नंतर पुन्हा प्रयत्न करा`)
                        : t("Send verification code", "पडताळणी कोड पाठवा")}
                  </button>
                ) : null}

                {(phase === "code" || phase === "verifying") && (
                  <div className="space-y-3">
                    <p className="rounded-lg bg-[#F2A31B]/20 p-3 text-sm font-medium text-[#102a4c]">
                      {t(
                        "The code will arrive in your email. Open Gmail, copy the 6-digit code and come back to this page.",
                        "कोड तुमच्या ईमेलवर येईल. Gmail उघडा, 6 अंकी कोड कॉपी करा आणि या पानावर परत या.",
                      )}
                    </p>
                    <div>
                      <label htmlFor="otp" className="block text-sm font-medium text-[#102a4c]">{t("Verification code", "पडताळणी कोड")}</label>
                      <input
                        id="otp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]*"
                        maxLength={6}
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        className={`${fieldClass} text-center text-xl tracking-[0.5em]`}
                      />
                    </div>
                    <button type="button" onClick={submitCode} disabled={otp.length !== 6 || busy} className={primaryButton}>
                      {phase === "verifying" ? t("Verifying…", "पडताळत आहे…") : t("Verify email", "ईमेल पडताळा")}
                    </button>
                    <button type="button" onClick={requestCode} disabled={cooldown > 0 || busy} className={secondaryButton}>
                      {cooldown > 0 ? t(`Resend code in ${cooldown}s`, `${cooldown}s मध्ये कोड पुन्हा पाठवा`) : t("Resend code", "कोड पुन्हा पाठवा")}
                    </button>
                  </div>
                )}

                {phase === "verified" && (
                  <p role="status" className="rounded-lg bg-green-50 p-3 font-medium text-green-900">
                    {t("✓ Email verified: ", "✓ ईमेल पडताळला: ")}{email.trim()}
                  </p>
                )}

                {notice && (
                  <div
                    role={notice.tone === "error" ? "alert" : "status"}
                    className={`rounded-lg p-3 text-sm ${notice.tone === "error" ? "bg-red-50 text-red-900" : "bg-[#102a4c]/5 text-[#102a4c]"}`}
                  >
                    <p>{notice.text}</p>
                    {notice.action === "retry-send" && (
                      <button type="button" onClick={requestCode} disabled={busy} className="mt-2 underline">{t("Retry", "पुन्हा प्रयत्न करा")}</button>
                    )}
                    {notice.action === "new-code" && (
                      <button type="button" onClick={requestCode} disabled={busy || cooldown > 0} className="mt-2 underline">
                        {cooldown > 0 ? t(`Send a new code in ${cooldown}s`, `${cooldown}s मध्ये नवा कोड पाठवा`) : t("Send a new code", "नवा कोड पाठवा")}
                      </button>
                    )}
                  </div>
                )}

                <label className="flex items-start gap-2 text-sm text-[#102a4c]">
                  <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 size-5 accent-[#C4006B]" />
                  <span>
                    {t("I accept the ", "मी ")}
                    <a className="underline" href="/terms/">{t("Terms", "अटी")}</a>
                    {t(" and the ", " आणि ")}
                    <a className="underline" href="/refund-policy/">{t("refund and cancellation policy", "परतावा व रद्दीकरण धोरण")}</a>
                    {t(".", " मान्य करतो/करते.")}
                  </span>
                </label>

                <button type="button" disabled={!canContinue} onClick={startPayment} aria-busy={pay !== "idle"} className={primaryButton}>
                  {pay === "creating"
                    ? t("Preparing secure payment…", "सुरक्षित पेमेंट तयार होत आहे…")
                    : pay === "open"
                      ? t("Payment window open…", "पेमेंट विंडो उघडी आहे…")
                      : pay === "forwarding"
                        ? t("Confirming with the store…", "स्टोअरसोबत खात्री करत आहे…")
                        : t("Continue to payment", "पेमेंटकडे जा")}
                </button>

                <div className="space-y-1 text-center text-sm text-[#102a4c]">
                  <p className="font-semibold">
                    {t("UPI · GPay · PhonePe · Card · Secure payment by Razorpay", "UPI · GPay · PhonePe · कार्ड · Razorpay द्वारे सुरक्षित पेमेंट")}
                  </p>
                  <p>{t("Instant download after payment + a copy by email", "पेमेंटनंतर लगेच डाउनलोड + ईमेलवर कॉपी")}</p>
                  <p className="text-xs text-[#102a4c]/75">
                    {t("Independent planner. Not an official Board publication.", "स्वतंत्र प्लॅनर — बोर्डाचे अधिकृत प्रकाशन नाही")}
                  </p>
                </div>

                <p className="text-xs text-[#102a4c]/65">
                  {t(
                    "Payment is made in Razorpay's secure window. You never enter card or UPI details on this site. The server re-checks your email verification and consent before any order is created.",
                    "पेमेंट Razorpay च्या सुरक्षित विंडोमध्ये होते. कार्ड किंवा UPI तपशील या साइटवर कधीही टाकावे लागत नाहीत. ऑर्डर तयार होण्यापूर्वी सर्व्हर तुमची ईमेल पडताळणी आणि संमती पुन्हा तपासतो.",
                  )}
                </p>
              </form>
            </div>
          )}
        </div>
      </div>
    </Shell>
  );
}
