/**
 * Indian mobile number normalisation (server side). The storefront has a twin in lib/phone.ts; keep them in step.
 *
 * Accepts what people actually type or paste: spaces, hyphens, dots, brackets, a leading "+91", "91" (12 digits in total) or "0"
 * (11 digits in total). The remaining 10 digits must be a valid mobile number (first digit 6 to 9).
 * Returns the national 10 digits, or null.
 */
export function nationalIndianMobile(raw: string): string | null {
  const stripped = raw.trim().replace(/[\s\-.()]/g, "");
  if (!/^\+?\d+$/.test(stripped)) return null;
  let digits = stripped.replace(/^\+/, "");
  if (stripped.startsWith("+") && !digits.startsWith("91")) return null; // a non-Indian country code
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** Stored and sent to Razorpay as `+91XXXXXXXXXX`. */
export function normalizeIndianMobile(raw: string): string | null {
  const national = nationalIndianMobile(raw);
  return national ? `+91${national}` : null;
}
