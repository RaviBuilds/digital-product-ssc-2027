"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Shell } from "@/components/Shell";
import { useT } from "@/components/landing/i18n";
import { useProduct } from "@/lib/api";
import { PRODUCT_SLUG, formatPrice } from "@/lib/config";
import { isAcceptableEmail, isValidIndianMobile, normalizeMobileInput, toE164 } from "@/lib/phone";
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
import { orderPath } from "@/lib/savedOrder";
import { trackInitiateCheckout } from "@/lib/metaPixel";

/** idle -> creating (server order) -> open (Razorpay window) -> forwarding (callback + server verification) */
type PayState = "idle" | "creating" | "open" | "forwarding";
/** Picks the Marathi or English string for the current language (Marathi is the default, `?lang=en` switches). */
type Tr = (en: string, mr: string) => string;

interface Notice {
  tone: "error" | "info";
  text: string;
}

/**
 * Checkout state kept in sessionStorage (this tab only) so a reload of an in-app browser (WhatsApp, Instagram, Facebook) lands back on the
 * same form and, crucially, reuses the same idempotency key, so a reload or a double tap can never create a second order. The key is replaced
 * as soon as the phone or email changes (a different purchase intent), and the whole record expires after 12 minutes.
 */
const STATE_KEY = `phixl_checkout_state_${PRODUCT_SLUG}`;
const CHECKOUT_TRACKED_KEY = `phixl_checkout_tracked_${PRODUCT_SLUG}`;
const STATE_TTL_MS = 12 * 60 * 1000;

interface SavedState {
  phone: string;
  email: string;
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
      typeof s.phone === "string" &&
      typeof s.email === "string" &&
      typeof s.idempotencyKey === "string" &&
      /^[A-Za-z0-9_-]{16,64}$/.test(s.idempotencyKey) &&
      typeof s.savedAt === "number" &&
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

export default function Checkout() {
  const state = useProduct();
  const t: Tr = useT();
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pay, setPay] = useState<PayState>("idle");
  // Reused for a retry of the SAME phone + email; replaced when either changes. Mirrored in sessionStorage (see STATE_KEY).
  const idempotencyKey = useRef("");
  const keyFor = useRef({ phone: "", email: "" });
  // Synchronous guard: state updates are async, so a fast double click could otherwise start two orders.
  const submitLock = useRef(false);
  const returnedFromRazorpay = useRef(false);
  const phoneInput = useRef<HTMLInputElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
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

  const phoneValid = isValidIndianMobile(phone);
  const emailValid = isAcceptableEmail(email);
  const showPhoneError = phone !== "" ? !phoneValid && (phoneTouched || phone.length >= 10) : phoneTouched;
  const showEmailError = email.trim() !== "" && !emailValid && emailTouched;

  // Restore the form (and the idempotency key) after a reload. Runs once on mount, after hydration, so the static HTML and first render match.
  useEffect(() => {
    const saved = loadState();
    if (!saved) return;
    idempotencyKey.current = saved.idempotencyKey;
    keyFor.current = { phone: saved.phone, email: saved.email.trim().toLowerCase() };
    /* Reading sessionStorage during render would break static-export hydration, so the restore must happen here. */
    /* eslint-disable react-hooks/set-state-in-effect */
    setPhone(saved.phone);
    setEmail(saved.email);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  // Early InitiateCheckout: the product is ready, the buyer is on the checkout page.
  const productReady = state.status === "ready";
  useEffect(() => {
    if (productReady) trackCheckoutOnce();
    // trackCheckoutOnce is idempotent and only reads the latest product through `state`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productReady]);

  /**
   * Razorpay returned from a payment. The browser's callback is only a claim. This hands the claim to the server, asks the
   * server to verify it (signature plus an authenticated Razorpay read) and then moves to the success page, which shows only
   * what the server reports. A pending answer, a gateway timeout or a lost connection are not failures: the webhook and
   * scheduled reconciliation can still confirm the payment, and the success page keeps checking.
   */
  async function finish(order: { orderReference: string; statusToken: string; amountPaise: number }, response: RazorpaySuccess) {
    setPay("forwarding");
    // Kept for the success page (this tab only). `fresh` marks a purchase completed here: only that may send the Purchase ad event.
    saveOrderSession({ orderReference: order.orderReference, statusToken: order.statusToken, amountPaise: order.amountPaise, fresh: true, payment: response });
    // The order exists and is paid or being confirmed: the next purchase must use a new key.
    clearState();
    idempotencyKey.current = "";
    await forwardCallback(order.orderReference, response);
    const outcome = await verifyWithRetry(order.orderReference, response);
    if (outcome.kind === "paid" && outcome.orderToken) {
      // The permanent link. A full page load (not router.push) so the head script keeps the token out of analytics and the history stays clean.
      window.location.assign(orderPath(order.orderReference, outcome.orderToken));
      return;
    }
    switch (outcome.kind) {
      case "invalid":
        // The signature or pairing did not check out. Nothing is released.
        router.push(`/failed/?reason=verification&ref=${encodeURIComponent(order.orderReference)}`);
        return;
      case "failed":
        router.push(`/failed/?ref=${encodeURIComponent(order.orderReference)}`);
        return;
      default:
        // pending or unavailable (timeout), or paid without a recovery token: the success page shows the verified state and keeps checking.
        router.push(`/success/#ref=${encodeURIComponent(order.orderReference)}&t=${encodeURIComponent(order.statusToken)}`);
    }
  }

  async function startPayment() {
    if (submitLock.current || pay !== "idle" || state.status !== "ready") return;
    setPhoneTouched(true);
    setEmailTouched(true);
    if (!phoneValid) {
      phoneInput.current?.focus();
      return;
    }
    if (!emailValid) {
      emailInput.current?.focus();
      return;
    }
    submitLock.current = true;
    trackCheckoutOnce();
    setNotice(null);
    setPay("creating");

    const cleanEmail = email.trim().toLowerCase();
    // One idempotency key per (phone, email). The same inputs after a reload or a retry reuse it; changed inputs are a new purchase intent.
    if (!idempotencyKey.current || keyFor.current.phone !== phone || keyFor.current.email !== cleanEmail) {
      idempotencyKey.current = crypto.randomUUID();
      keyFor.current = { phone, email: cleanEmail };
    }
    saveState({ phone, email, idempotencyKey: idempotencyKey.current });

    try {
      const order = await createOrder({
        phone: toE164(phone),
        email: cleanEmail,
        // Paying is the acceptance of the Terms and the refund policy, stated directly above the button. The server records the time and policy version.
        acceptedTerms: true,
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
              "The payment window was closed. You have not been charged. You can pay again whenever you are ready.",
              "पेमेंट विंडो बंद झाली. तुमच्याकडून पैसे घेतलेले नाहीत. तयार असाल तेव्हा पुन्हा पेमेंट करू शकता.",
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
        case "invalid_request":
          setPhoneTouched(true);
          setEmailTouched(true);
          setNotice({
            tone: "error",
            text: t(
              "Please check your mobile number and email and try again.",
              "कृपया तुमचा मोबाईल नंबर आणि ईमेल तपासून पुन्हा प्रयत्न करा.",
            ),
          });
          break;
        case "idempotency_conflict":
          // The key belongs to an earlier order with other details. Start a fresh attempt.
          clearState();
          idempotencyKey.current = "";
          setNotice({ tone: "info", text: t("Please tap the pay button once more.", "कृपया पेमेंट बटन पुन्हा एकदा दाबा.") });
          break;
        case "order_not_payable":
          // An order for this key already exists and is no longer open (paid or being confirmed). If this tab holds its token, the
          // success page shows it; otherwise it explains what to do.
          clearState();
          idempotencyKey.current = "";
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

  const busy = pay !== "idle";
  const primaryButton = "min-h-14 w-full rounded-lg bg-[#C4006B] px-4 text-lg font-bold text-white hover:bg-[#9f0057] disabled:opacity-60";
  const fieldClass = "mt-1 block min-h-12 w-full rounded-lg border bg-white px-3 text-base text-[#102a4c] disabled:bg-[#102a4c]/5";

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

              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void startPayment();
                }}
                noValidate
              >
                <div>
                  <label htmlFor="phone" className="block text-sm font-semibold text-[#102a4c]">
                    {t("WhatsApp / Mobile Number", "WhatsApp / मोबाईल नंबर")}
                  </label>
                  <input
                    ref={phoneInput}
                    id="phone"
                    name="phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    required
                    placeholder={t("e.g. 9876543210", "उदा. 9876543210")}
                    value={phone}
                    disabled={busy}
                    aria-invalid={showPhoneError}
                    aria-describedby="phone-help phone-error"
                    onChange={(e) => setPhone(normalizeMobileInput(e.target.value))}
                    onBlur={() => setPhoneTouched(true)}
                    className={`${fieldClass} ${showPhoneError ? "border-red-600" : "border-[#102a4c]/40"}`}
                  />
                  <p id="phone-help" className="mt-1 text-sm text-[#102a4c]/75">
                    {t("For your order record and support (no OTP needed)", "तुमच्या ऑर्डर रेकॉर्ड आणि सपोर्टसाठी (OTP लागत नाही)")}
                  </p>
                  <p id="phone-error" role={showPhoneError ? "alert" : undefined} className="mt-1 text-sm font-medium text-red-700">
                    {showPhoneError &&
                      t(
                        "Please enter a valid 10-digit Indian mobile number (e.g. 9876543210).",
                        "कृपया 10 अंकी वैध भारतीय मोबाईल नंबर टाका (उदा. 9876543210).",
                      )}
                  </p>
                </div>

                <div>
                  <label htmlFor="email" className="block text-sm font-semibold text-[#102a4c]">
                    {t("Email Address (Optional)", "ईमेल पत्ता (ऐच्छिक)")}
                  </label>
                  <input
                    ref={emailInput}
                    id="email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={email}
                    disabled={busy}
                    aria-invalid={showEmailError}
                    aria-describedby="email-help email-error"
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => setEmailTouched(true)}
                    className={`${fieldClass} ${showEmailError ? "border-red-600" : "border-[#102a4c]/40"}`}
                  />
                  <p id="email-help" className="mt-1 text-sm text-[#102a4c]/75">
                    {t(
                      "Write it if you also want a copy of all 6 files by email. Leave it empty if you do not.",
                      "ईमेलवरही सर्व 6 फाइल्सची कॉपी हवी असल्यास लिहा — नसेल तर रिकामे सोडा",
                    )}
                  </p>
                  <p id="email-error" role={showEmailError ? "alert" : undefined} className="mt-1 text-sm font-medium text-red-700">
                    {showEmailError && t("Please enter a valid email address, or leave it empty.", "कृपया वैध ईमेल पत्ता टाका किंवा रिकामे सोडा.")}
                  </p>
                </div>

                {notice && (
                  <div
                    role={notice.tone === "error" ? "alert" : "status"}
                    className={`rounded-lg p-3 text-sm ${notice.tone === "error" ? "bg-red-50 text-red-900" : "bg-[#102a4c]/5 text-[#102a4c]"}`}
                  >
                    {notice.text}
                  </div>
                )}

                <button type="submit" disabled={busy} aria-busy={busy} className={primaryButton}>
                  {pay === "creating"
                    ? t("Preparing secure payment…", "सुरक्षित पेमेंट तयार होत आहे…")
                    : pay === "open"
                      ? t("Payment window open…", "पेमेंट विंडो उघडी आहे…")
                      : pay === "forwarding"
                        ? t("Confirming with the store…", "स्टोअरसोबत खात्री करत आहे…")
                        : t(`Pay ${formatPrice(state.product.pricePaise)} & Download Instantly`, `${formatPrice(state.product.pricePaise)} भरा आणि लगेच डाउनलोड करा`)}
                </button>

                <p className="text-center text-xs text-[#102a4c]/75">
                  {t("By paying you accept the ", "पेमेंट करून तुम्ही ")}
                  <a className="underline" href="/terms/">{t("Terms", "अटी")}</a>
                  {t(" and the ", " आणि ")}
                  <a className="underline" href="/refund-policy/">{t("refund and cancellation policy", "परतावा व रद्दीकरण धोरण")}</a>
                  {t(".", " मान्य करता.")}
                </p>

                <div className="space-y-1 text-center text-sm text-[#102a4c]">
                  <p className="font-semibold">
                    {t("UPI · GPay · PhonePe · Card · Secure payment by Razorpay", "UPI · GPay · PhonePe · कार्ड · Razorpay द्वारे सुरक्षित पेमेंट")}
                  </p>
                  <p>
                    {t(
                      "Instant download of 6 files after payment (Marathi + Semi-English)",
                      "पेमेंटनंतर लगेच 6 फाइल्स डाउनलोड (मराठी + Semi-English)",
                    )}
                  </p>
                  <p className="text-xs text-[#102a4c]/75">
                    {t("Independent planner. Not an official Board publication.", "स्वतंत्र प्लॅनर — बोर्डाचे अधिकृत प्रकाशन नाही")}
                  </p>
                </div>

                <p className="text-xs text-[#102a4c]/65">
                  {t(
                    "Payment is made in Razorpay's secure window. You never enter card or UPI details on this site.",
                    "पेमेंट Razorpay च्या सुरक्षित विंडोमध्ये होते. कार्ड किंवा UPI तपशील या साइटवर कधीही टाकावे लागत नाहीत.",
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
