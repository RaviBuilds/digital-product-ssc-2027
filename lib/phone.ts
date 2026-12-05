/**
 * Indian mobile number handling for checkout. The Worker has a twin (workers/commerce-api/src/phone.ts) that is the authority;
 * this copy only gives the buyer instant, friendly feedback. Keep the two in step.
 */

/**
 * Live normalisation while the buyer types or pastes. Keeps digits, then drops a leading country code (+91 / 91 when the
 * number is 12 digits) or trunk zero (0 when the number is 11 digits). A number that is still being typed is never altered:
 * "9198765432" (10 digits) is a valid mobile starting with 91, so the prefix is only removed once the length proves it.
 */
export function normalizeMobileInput(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

/** A national 10 digit Indian mobile number: starts with 6 to 9. */
export const isValidIndianMobile = (national: string): boolean => /^[6-9]\d{9}$/.test(national);

/** Format sent to the Worker and to Razorpay Checkout `prefill.contact`. */
export const toE164 = (national: string): string => `+91${national}`;

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** "" is valid (the email is optional). Otherwise a plain email shape; the Worker validates strictly. */
export const isAcceptableEmail = (email: string): boolean => email.trim() === "" || EMAIL_SHAPE.test(email.trim());
