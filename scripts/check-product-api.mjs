#!/usr/bin/env node
/**
 * Integration check against a running local Worker (`npx wrangler dev` in workers/commerce-api,
 * with the local D1 migrated and seeded). Not part of the unit tests because it needs the server.
 *   node scripts/check-product-api.mjs [baseUrl] [--deliver you@example.com]`n *`n * --deliver sends ONE real verification email through Resend to the address you give (use your own inbox).`n * It needs RESEND_API_KEY in workers/commerce-api/.dev.vars and a verified sender domain. The code is never`n * printed; read it from your inbox and verify it in the checkout page.
 */
const args = process.argv.slice(2);
const deliverIdx = args.indexOf("--deliver");
const deliverTo = deliverIdx >= 0 ? args[deliverIdx + 1] : null;
const base = args.find((a, i) => !a.startsWith("--") && i !== deliverIdx + 1) ?? "http://127.0.0.1:8787";
let failed = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  (${extra})` : ""}`);
  if (!ok) failed++;
};
const get = (path, origin) =>
  fetch(base + path, { headers: origin ? { Origin: origin } : {} });

const res = await get("/v1/products/ssc-2027", "http://localhost:3000");
const body = await res.json();
check("GET /v1/products/ssc-2027 returns 200", res.status === 200, String(res.status));
check("amount is 14900 paise", body.pricePaise === 14900, String(body.pricePaise));
check("currency is INR", body.currency === "INR", body.currency);
check("current release is v1.3", body.currentRelease === "v1.3", body.currentRelease);
check(
  "exposes six assets (3 Marathi + 3 Semi-English)",
  JSON.stringify(body.assets?.map((a) => a.slug)) === JSON.stringify(["a4", "phone", "html", "a4-semi", "phone-semi", "html-semi"]),
);
check("no storage keys in response", !/r2_key|storageFile|products\/ssc-2027\//.test(JSON.stringify(body)));
check("CORS allows localhost:3000 in dev", res.headers.get("access-control-allow-origin") === "http://localhost:3000");

const unknown = await get("/v1/products/does-not-exist");
const unknownBody = await unknown.json();
check("unknown slug returns 404", unknown.status === 404, String(unknown.status));
check("404 uses shared error format", unknownBody?.error?.code === "product_not_found");

const bad = await get("/v1/products/ssc-2027", "https://evil.example");
check("unregistered origin returns 403", bad.status === 403, String(bad.status));
check("no CORS header for unregistered origin", bad.headers.get("access-control-allow-origin") === null);

const root = await get("/");
check("root returns shared 404 (expected, no root route)", root.status === 404);

// ---- Email OTP (Phase 2A). None of these checks needs a real email provider. ----
const postJson = (path, body, origin = "http://localhost:3000") =>
  fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify(body),
  });

const probe = await postJson("/v1/email/send-otp", { productSlug: "ssc-2027", email: "not-an-email" });
const probeBody = await probe.json();
if (probeBody?.error?.code === "server_misconfigured") {
  console.log("SKIP  OTP checks: Worker has no OTP_HASH_SECRET. Restart `wrangler dev` so it loads workers/commerce-api/.dev.vars");
} else {
  check("send-otp rejects an invalid email with 400", probe.status === 400 && probeBody.error.code === "invalid_request");
  check("validation error does not echo the submitted value", !JSON.stringify(probeBody).includes("not-an-email"));

  const unknownProduct = await postJson("/v1/email/send-otp", { productSlug: "no-such-product", email: "a@example.com" });
  check("send-otp for unknown product returns 404", unknownProduct.status === 404, String(unknownProduct.status));

  const extra = await postJson("/v1/email/send-otp", { productSlug: "ssc-2027", email: "a@example.com", price: 1 });
  check("send-otp rejects unexpected fields", extra.status === 400, String(extra.status));

  const badOtp = await postJson("/v1/email/verify-otp", { productSlug: "ssc-2027", email: "a@example.com", otp: "12ab56" });
  check("verify-otp rejects a malformed code with 400", badOtp.status === 400, String(badOtp.status));

  const noOtp = await postJson("/v1/email/verify-otp", { productSlug: "ssc-2027", email: "nobody@example.com", otp: "123456" });
  const noOtpBody = await noOtp.json();
  check("verify-otp with no issued code returns 400 otp_invalid", noOtp.status === 400 && noOtpBody.error.code === "otp_invalid", String(noOtp.status));

  const evil = await postJson("/v1/email/send-otp", { productSlug: "ssc-2027", email: "a@example.com" }, "https://evil.example");
  check("send-otp from unregistered origin returns 403", evil.status === 403, String(evil.status));

  if (deliverTo) {
    const sent = await postJson("/v1/email/send-otp", { productSlug: "ssc-2027", email: deliverTo });
    const sentBody = await sent.json();
    const leaked = /\b\d{6}\b/.test(JSON.stringify(sentBody));
    if (sent.status === 200) {
      check("real delivery: Resend accepted the email (check your inbox)", true, `expires in ${sentBody.expiresInSeconds}s`);
    } else {
      check("real delivery: Resend accepted the email", false, `${sent.status} ${sentBody?.error?.code}`);
    }
    check("send-otp response contains no code", !leaked);
  } else {
    console.log("SKIP  real email delivery (run with --deliver you@example.com once Resend is configured)");
  }
}
process.exitCode = failed ? 1 : 0;
