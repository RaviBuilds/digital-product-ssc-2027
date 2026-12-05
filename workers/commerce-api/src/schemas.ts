import { z } from "zod";
import { normalizeIndianMobile } from "./phone";

const productSlug = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "invalid slug");

/** Trimmed and lower-cased so the stored/compared value is already normalised. */
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const sendOtpSchema = z.strictObject({ productSlug, email });

export const verifyOtpSchema = z.strictObject({
  productSlug,
  email,
  otp: z.string().trim().regex(/^\d{6}$/, "must be six digits"),
});

/** Required. Normalised to `+91XXXXXXXXXX`; anything that is not a valid Indian mobile number is rejected. */
const phone = z
  .string()
  .max(32)
  .transform((v, ctx) => {
    const n = normalizeIndianMobile(v);
    if (!n) {
      ctx.addIssue({ code: "custom", message: "invalid Indian mobile number" });
      return z.NEVER;
    }
    return n;
  });

/** Optional. Empty or missing means "no email"; otherwise trimmed, lower-cased and validated. Always yields a string ("" when absent). */
const optionalEmail = z
  .union([z.literal(""), z.null(), z.undefined(), z.string()])
  .transform((v) => (v ?? "").trim().toLowerCase())
  .pipe(z.union([z.literal(""), z.string().max(254).pipe(z.email())]));

/**
 * Strict: any extra key (for example an `amount`) is rejected. The browser cannot supply a price.
 * `acceptedTerms` is a boolean here so the handler can answer "terms_not_accepted" specifically.
 * There is no pre-payment email verification: `phone` is required, `email` is optional. `emailVerificationToken` is still ACCEPTED
 * (and ignored) so a storefront tab that was open before this release does not get a 400.
 */
export const createOrderSchema = z.strictObject({
  productSlug,
  phone,
  email: optionalEmail.optional().transform((v) => v ?? ""),
  emailVerificationToken: z.string().max(128).optional(),
  acceptedTerms: z.boolean(),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, "invalid key"),
});

export const paymentCallbackSchema = z.strictObject({
  orderReference: z.string().regex(/^PHX-[0-9A-Z]{20}$/),
  razorpayOrderId: z.string().regex(/^order_[A-Za-z0-9]{1,40}$/),
  razorpayPaymentId: z.string().regex(/^pay_[A-Za-z0-9]{1,40}$/),
  razorpaySignature: z.string().regex(/^[0-9a-f]{64}$/),
});

/**
 * POST /v1/payments/verify. The authoritative Razorpay order id is the one STORED in D1 for the order reference.
 * `razorpayOrderId` is optional and only used to detect a mismatch; it is never used to compute or accept anything.
 * Missing or malformed signatures fail schema validation here.
 */
export const verifyPaymentSchema = z.strictObject({
  orderReference: z.string().regex(/^PHX-[0-9A-Z]{20}$/),
  razorpayPaymentId: z.string().regex(/^pay_[A-Za-z0-9]{1,40}$/),
  razorpaySignature: z.string().regex(/^[0-9a-f]{64}$/),
  razorpayOrderId: z.string().regex(/^order_[A-Za-z0-9]{1,40}$/).optional(),
});

export type SendOtpInput = z.infer<typeof sendOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;

/** Field paths only. Never echo submitted values (they may contain an OTP or an email). */
export function issuePaths(error: z.ZodError): string[] {
  return [...new Set(error.issues.map((i) => i.path.join(".") || "(body)"))];
}
