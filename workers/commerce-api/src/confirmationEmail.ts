/**
 * Phase 2D: purchase confirmation email content and the attachment policy.
 *
 * Nothing here knows about a specific product. Product name, asset labels, file names, content types, sender, reply-to,
 * support address and subject prefix all come from D1 (products.config_json, product_assets).
 *
 * Attachment policy (Resend: an email may be at most 40 MB INCLUDING attachments AFTER Base64 encoding;
 * https://resend.com/docs/dashboard/emails/attachments):
 *  1. Assets are ordered by sort_order. The lowest priority (highest sort_order) assets are dropped first.
 *  2. The longest PREFIX of that order whose estimated encoded size fits the budget is attached.
 *     Estimated size = Base64 size (4 bytes per 3, rounded up) + MIME line breaks + per-attachment headers + the bodies.
 *  3. The budget is a safety fraction of the provider limit, and a second, smaller cap bounds the raw bytes a Worker
 *     holds in memory at once (the Base64 string and the JSON body are copies of it).
 *  4. EVERY asset always gets a secure download link in the email, attached or not. An asset that is not attached
 *     (for example a large HTML companion) therefore stays downloadable.
 */

export const PROVIDER_LIMIT_BYTES = 40_000_000; // Resend: 40 MB per email, after Base64. 40,000,000 is the conservative reading of "MB".
export const SIZE_SAFETY_FRACTION = 0.85;
export const DEFAULT_MAX_ATTACHMENT_RAW_BYTES = 10 * 1024 * 1024;
const PER_ATTACHMENT_OVERHEAD = 1024;
const BODY_AND_HEADER_ALLOWANCE = 64 * 1024;

/** Base64 length of n raw bytes, plus the CRLF every 76 characters that MIME adds. */
export function encodedSize(rawBytes: number): number {
  const b64 = Math.ceil(rawBytes / 3) * 4;
  return b64 + Math.ceil(b64 / 76) * 2;
}

export type AttachmentMode = "all" | "partial" | "links_only";

export interface AttachmentPlan {
  attachSlugs: string[];
  mode: AttachmentMode;
  /** Estimated size of the whole message, bytes. Always at or below the provider limit when any attachment is included. */
  estimatedMessageBytes: number;
}

export function planAttachments(
  assets: { slug: string; sizeBytes: number }[],
  limits: { providerLimitBytes?: number; maxRawBytes?: number } = {},
): AttachmentPlan {
  const budget = Math.floor((limits.providerLimitBytes ?? PROVIDER_LIMIT_BYTES) * SIZE_SAFETY_FRACTION);
  const maxRaw = limits.maxRawBytes ?? DEFAULT_MAX_ATTACHMENT_RAW_BYTES;
  let total = BODY_AND_HEADER_ALLOWANCE;
  let raw = 0;
  const attach: string[] = [];
  for (const a of assets) {
    const cost = encodedSize(a.sizeBytes) + PER_ATTACHMENT_OVERHEAD;
    if (total + cost > budget || raw + a.sizeBytes > maxRaw) break;
    total += cost;
    raw += a.sizeBytes;
    attach.push(a.slug);
  }
  const mode: AttachmentMode = attach.length === assets.length && assets.length > 0 ? "all" : attach.length > 0 ? "partial" : "links_only";
  return { attachSlugs: attach, mode, estimatedMessageBytes: total };
}

/** Chunked so a multi-megabyte file does not blow the argument limit of String.fromCharCode. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

// ---------------------------------------------------------------------------------------------- product email config

export interface ProductEmailConfig {
  fromAddress: string;
  replyTo: string;
  supportEmail: string;
  subjectPrefix: string;
}

const DEFAULT_FROM = "orders@mail.phixl.online";
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

export function parseProductEmailConfig(configJson: string, productName: string): ProductEmailConfig {
  let email: Record<string, unknown> = {};
  try {
    const cfg = JSON.parse(configJson) as { email?: Record<string, unknown> };
    email = cfg.email && typeof cfg.email === "object" ? cfg.email : {};
  } catch {
    // Missing or invalid config: use defaults below.
  }
  const str = (k: string, fallback: string): string => (typeof email[k] === "string" && (email[k] as string).trim() ? (email[k] as string).trim() : fallback);
  const from = str("fromAddress", DEFAULT_FROM);
  const support = str("supportEmail", "");
  const reply = str("replyTo", support);
  return {
    fromAddress: EMAIL_RE.test(from) ? from : DEFAULT_FROM,
    replyTo: EMAIL_RE.test(reply) ? reply : "",
    supportEmail: EMAIL_RE.test(support) ? support : "",
    subjectPrefix: str("subjectPrefix", productName),
  };
}

// ---------------------------------------------------------------------------------------------- content
// The customer email is written in simple Marathi with familiar English labels (Order Reference, Download, PDF, HTML ...).
// It never contains an OTP, a payment secret or an R2 key.

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export const CONFIRMATION_GREETING = "नमस्कार! तुमचा PHIXL Digital Store मधील प्लॅनर तयार आहे.";
export const CONFIRMATION_SUBJECT = "तुमची PHIXL खरेदी यशस्वी झाली — Download Links";

/** How to open each kind of file. Keyed by content type, so any product with these file types gets the right help. */
const OPEN_HELP: { match: (contentType: string) => boolean; text: string }[] = [
  {
    match: (t) => t === "application/pdf",
    text: "PDF फाइल्स: कोणत्याही PDF reader मध्ये उघडा. फोनवर फाइलवर tap करा आणि तुमचा PDF viewer निवडा. Print करण्यासाठी PDF उघडून Print निवडा.",
  },
  {
    match: (t) => t === "text/html" || t === "application/xhtml+xml",
    text: "HTML फाइल: ही फाइल फोन किंवा कॉम्प्युटरमध्ये save करा. नंतर Chrome, Safari, Edge किंवा Firefox सारख्या browser मध्ये उघडा. फाइलवर tap किंवा double-click करा आणि विचारल्यास तुमचा browser निवडा.",
  },
];

/**
 * Bundle editions. A file whose asset slug ends in "-semi" belongs to the Semi-English edition; every other file is Marathi Medium.
 * Releases up to v1.2 have no "-semi" files, so they render as one flat list exactly as before.
 */
export const EDITION_HEADINGS = {
  mr: "मराठी माध्यम (Marathi Medium)",
  semi: "Semi-English (Maths & Science in English)",
} as const;
export type Edition = keyof typeof EDITION_HEADINGS;
export const editionOf = (slug: string): Edition => (/-semi$/.test(slug) ? "semi" : "mr");

/** Splits assets into the two edition sections, keeping catalogue order. Returns null when the bundle is single-edition. */
export function groupByEdition<T extends { slug: string }>(assets: readonly T[]): { edition: Edition; heading: string; items: T[] }[] | null {
  const mr = assets.filter((a) => editionOf(a.slug) === "mr");
  const semi = assets.filter((a) => editionOf(a.slug) === "semi");
  if (mr.length === 0 || semi.length === 0) return null;
  return [
    { edition: "mr", heading: EDITION_HEADINGS.mr, items: mr },
    { edition: "semi", heading: EDITION_HEADINGS.semi, items: semi },
  ];
}

export interface EmailAsset {
  slug: string;
  label: string;
  fileName: string;
  contentType: string;
  url: string;
  attached: boolean;
}

export interface ConfirmationInput {
  productName: string;
  orderReference: string;
  amountPaise: number;
  currency: string;
  paidAt: string | null;
  assets: EmailAsset[];
  linksExpireAt: string;
  /** Downloads allowed for EACH file. */
  maxDownloads: number;
  config: ProductEmailConfig;
  /** Permanent "open all my files" link (https://<product domain>/success/?order=<ref>&token=<recovery token>). Omitted if unavailable. */
  recoveryUrl?: string;
}

/** Marathi month names, Latin digits (familiar to most readers). */
const formatDate = (iso: string | null): string => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("mr-IN-u-nu-latn", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(d);
};
export const formatAmount = (paise: number, currency: string): string =>
  currency === "INR" ? `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : `${(paise / 100).toFixed(2)} ${currency}`;

export function buildConfirmationEmail(i: ConfirmationInput): { subject: string; html: string; text: string } {
  const purchased = formatDate(i.paidAt);
  const expires = formatDate(i.linksExpireAt);
  const amount = formatAmount(i.amountPaise, i.currency);
  const help = OPEN_HELP.filter((h) => i.assets.some((a) => h.match(a.contentType))).map((h) => h.text);
  const anyNotAttached = i.assets.some((a) => !a.attached);
  const subject = CONFIRMATION_SUBJECT;
  const support = i.config.supportEmail || i.config.replyTo;
  const attachedNote = "ईमेलसोबत attach केली आहे";
  const linkNote = "खालील Download link वापरा";
  const sizeNote = "ईमेलच्या size मर्यादेमुळे काही फाइल्स attach केलेल्या नाहीत. त्या खालील Download links वरून घ्या.";
  const linksNote = `हे links फक्त तुमच्या ऑर्डरसाठी आहेत. ते ${expires} पर्यंत चालतील आणि प्रत्येक फाइल जास्तीत जास्त ${i.maxDownloads} वेळा download करता येईल. कृपया हे links इतरांना देऊ नका.`;
  const fileCount = i.assets.length;
  const recoveryTitle = `सर्व ${fileCount} फाइल्स एका टॅपमध्ये पुन्हा उघडा`;
  const recoveryNote = "वरील Download links ची मुदत संपली तरी ही कायमची लिंक 31 मार्च 2027 पर्यंत चालेल. ही ईमेल जपून ठेवा आणि लिंक इतरांना देऊ नका.";
  const supportNote = (s: string) => `मदत हवी असल्यास ${s} वर लिहा आणि तुमचा Order Reference ${i.orderReference} सोबत द्या.`;

  const groups = groupByEdition(i.assets);
  const textLine = (a: EmailAsset) => [`- ${a.label} (${a.fileName}) - ${a.attached ? attachedNote : linkNote}`, `  ${a.url}`];
  const assetCard = (a: EmailAsset) => `<div style="margin:0 0 12px;padding:12px;border:1px solid #e5e7eb;border-radius:8px;">
          <div style="font-weight:600;">${esc(a.label)}</div>
          <div style="font-size:13px;color:#6b7280;">${esc(a.fileName)} &middot; ${a.attached ? attachedNote : linkNote}</div>
          <div style="margin-top:8px;"><a href="${esc(a.url)}" style="display:inline-block;background:#4338ca;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:6px;font-size:14px;">Download ${esc(a.label)}</a></div>
        </div>`;
  const assetsHtml = groups
    ? groups
        .map(
          (g) => `<p style="margin:16px 0 8px;font-weight:700;color:#4338ca;border-bottom:2px solid #e5e7eb;padding-bottom:4px;">${esc(g.heading)} &middot; ${g.items.length} फाइल्स</p>
        ${g.items.map(assetCard).join("\n        ")}`,
        )
        .join("\n        ")
    : i.assets.map(assetCard).join("\n        ");

  const text = [
    "PHIXL",
    "",
    CONFIRMATION_GREETING,
    "तुमचे पेमेंट यशस्वी झाले आहे. धन्यवाद!",
    "",
    `Product: ${i.productName}`,
    `Order Reference: ${i.orderReference}`,
    `Amount: ${amount}`,
    ...(purchased ? [`Purchase Date: ${purchased}`] : []),
    "",
    ...(i.recoveryUrl ? [`${recoveryTitle}:`, i.recoveryUrl, recoveryNote, ""] : []),
    "तुमच्या फाइल्स (Download Links):",
    ...(groups
      ? groups.flatMap((g) => ["", `${g.heading} - ${g.items.length} फाइल्स`, ...g.items.flatMap(textLine)])
      : i.assets.flatMap(textLine)),
    ...(anyNotAttached ? ["", sizeNote] : []),
    "",
    ...(help.length > 0 ? ["फाइल्स कशा उघडाव्यात:", ...help.map((h) => `- ${h}`), ""] : []),
    linksNote,
    ...(support ? ["", supportNote(support)] : []),
    "",
    "PHIXL",
  ].join("\n");

  const rows = (pairs: [string, string][]) =>
    pairs
      .filter(([, v]) => v)
      .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#6b7280;">${esc(k)}</td><td style="padding:4px 0;font-weight:600;">${esc(v)}</td></tr>`)
      .join("");

  const html = `<!doctype html>
<html lang="mr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:'Noto Sans Devanagari','Mukta',Arial,sans-serif;color:#1f2937;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;overflow:hidden;">
      <tr><td style="background:#4338ca;color:#ffffff;padding:16px 24px;font-size:20px;font-weight:700;letter-spacing:1px;">PHIXL</td></tr>
      <tr><td style="padding:24px;font-size:16px;line-height:1.6;">
        <p style="margin:0 0 4px;font-weight:700;">${esc(CONFIRMATION_GREETING)}</p>
        <p style="margin:0 0 12px;">तुमचे पेमेंट यशस्वी झाले आहे. धन्यवाद!</p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px;font-size:15px;">${rows([
          ["Product", i.productName],
          ["Order Reference", i.orderReference],
          ["Amount", amount],
          ["Purchase Date", purchased],
        ])}</table>
        ${i.recoveryUrl ? `<div style="margin:0 0 16px;padding:16px;border:2px solid #C4006B;border-radius:8px;background:#fff8ec;text-align:center;">
          <a href="${esc(i.recoveryUrl)}" style="display:inline-block;background:#C4006B;color:#ffffff;text-decoration:none;padding:14px 20px;border-radius:8px;font-size:16px;font-weight:700;">${esc(recoveryTitle)}</a>
          <p style="margin:10px 0 0;font-size:13px;color:#4b5563;">${esc(recoveryNote)}</p>
        </div>` : ""}
        <p style="margin:0 0 8px;font-weight:700;">तुमच्या फाइल्स (Download Links)</p>
        ${assetsHtml}
        ${anyNotAttached ? `<p style="margin:0 0 12px;font-size:14px;color:#6b7280;">${esc(sizeNote)}</p>` : ""}
        ${help.length > 0 ? `<p style="margin:16px 0 4px;font-weight:700;">फाइल्स कशा उघडाव्यात</p>${help.map((h) => `<p style="margin:0 0 8px;font-size:14px;">${esc(h)}</p>`).join("")}` : ""}
        <p style="margin:16px 0 8px;font-size:14px;color:#6b7280;">${esc(linksNote)}</p>
        ${support ? `<p style="margin:0 0 8px;font-size:14px;">मदत हवी असल्यास <a href="mailto:${esc(support)}">${esc(support)}</a> वर लिहा आणि तुमचा Order Reference ${esc(i.orderReference)} सोबत द्या.</p>` : ""}
        <p style="margin:16px 0 0;color:#6b7280;font-size:14px;">PHIXL</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;

  return { subject, html, text };
}