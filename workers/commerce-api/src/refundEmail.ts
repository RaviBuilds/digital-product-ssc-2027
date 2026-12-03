/**
 * Refund confirmation email (bilingual: Marathi, then English). Sent by the fulfilment outbox once a refund.processed webhook
 * has been recorded. It carries no download link, no token and no payment secret: only the product name, the order reference,
 * the Razorpay refund id and the refunded amount.
 */
import { esc, formatAmount } from "./confirmationEmail";

export interface RefundEmailInput {
  productName: string;
  orderReference: string;
  refundId: string;
  amountPaise: number;
  currency: string;
  /** True when this refund brought the order to refunded (downloads are switched off). */
  fullRefund: boolean;
  supportEmail: string;
}

export const REFUND_SUBJECT_PREFIX = "PHIXL परतावा प्रक्रिया पूर्ण (Refund Processed)";

const MR_INTRO = "नमस्कार! तुमचा परतावा (Refund) प्रक्रिया करून पूर्ण झाला आहे.";
const EN_INTRO = "Hello! Your refund has been processed.";
const MR_TIMING = "ही रक्कम तुमच्या बँक / कार्ड स्टेटमेंटमध्ये 5 ते 7 कामकाजाच्या दिवसांत दिसेल.";
const EN_TIMING = "The amount will reflect in your bank / card statement within 5 to 7 working days.";
const MR_ACCESS = "या ऑर्डरच्या डाउनलोड लिंक्स आता बंद झाल्या आहेत. आधी डाउनलोड केलेल्या किंवा ईमेलमध्ये जोडलेल्या फाइल्स परत घेता येत नाहीत.";
const EN_ACCESS = "The download links for this order are now switched off. Files already downloaded or attached to an earlier email cannot be recalled.";
const mrSupport = (s: string, ref: string) => `काही प्रश्न असल्यास ${s} वर संपर्क करा आणि तुमचा Order Reference ${ref} कळवा.`;
const enSupport = (s: string, ref: string) => `If you have any questions, write to ${s} and quote your Order Reference ${ref}.`;

export function buildRefundEmail(i: RefundEmailInput): { subject: string; html: string; text: string } {
  const amount = formatAmount(i.amountPaise, i.currency);
  const subject = `${REFUND_SUBJECT_PREFIX} - ${i.orderReference}`;
  const fields: [string, string][] = [
    ["Product", i.productName],
    ["Order Reference", i.orderReference],
    ["Refund ID", i.refundId],
    ["Refunded Amount", amount],
  ];

  const text = [
    "PHIXL",
    "",
    MR_INTRO,
    MR_TIMING,
    ...(i.fullRefund ? [MR_ACCESS] : []),
    ...(i.supportEmail ? ["", mrSupport(i.supportEmail, i.orderReference)] : []),
    "",
    ...fields.map(([k, v]) => `${k}: ${v}`),
    "",
    "----------------------------------------",
    "",
    EN_INTRO,
    EN_TIMING,
    ...(i.fullRefund ? [EN_ACCESS] : []),
    ...(i.supportEmail ? ["", enSupport(i.supportEmail, i.orderReference)] : []),
    "",
    "PHIXL",
  ].join("\n");

  const rows = fields
    .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#6b7280;">${esc(k)}</td><td style="padding:4px 0;font-weight:600;">${esc(v)}</td></tr>`)
    .join("");
  const para = (s: string, extra = "") => `<p style="margin:0 0 10px;${extra}">${esc(s)}</p>`;
  const support = (s: string, ref: string, build: (s: string, ref: string) => string) =>
    s ? `<p style="margin:0 0 10px;font-size:14px;">${esc(build("\u0000", ref)).replace("\u0000", `<a href="mailto:${esc(s)}">${esc(s)}</a>`)}</p>` : "";

  const html = `<!doctype html>
<html lang="mr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:'Noto Sans Devanagari','Mukta',Arial,sans-serif;color:#1f2937;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;overflow:hidden;">
      <tr><td style="background:#4338ca;color:#ffffff;padding:16px 24px;font-size:20px;font-weight:700;letter-spacing:1px;">PHIXL</td></tr>
      <tr><td style="padding:24px;font-size:16px;line-height:1.6;">
        ${para(MR_INTRO, "font-weight:700;")}
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px;font-size:15px;">${rows}</table>
        ${para(MR_TIMING)}
        ${i.fullRefund ? para(MR_ACCESS, "font-size:14px;color:#6b7280;") : ""}
        ${support(i.supportEmail, i.orderReference, mrSupport)}
        <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;">
        ${para(EN_INTRO, "font-weight:700;")}
        ${para(EN_TIMING)}
        ${i.fullRefund ? para(EN_ACCESS, "font-size:14px;color:#6b7280;") : ""}
        ${support(i.supportEmail, i.orderReference, enSupport)}
        <p style="margin:16px 0 0;color:#6b7280;font-size:14px;">PHIXL</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;

  return { subject, html, text };
}
