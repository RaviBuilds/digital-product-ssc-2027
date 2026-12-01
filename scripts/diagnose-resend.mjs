#!/usr/bin/env node
/**
 * Local Resend diagnostic. Run from the project root:
 *
 *   node --experimental-strip-types scripts/diagnose-resend.mjs                  # checks only, sends nothing
 *   node --experimental-strip-types scripts/diagnose-resend.mjs --to you@example.com   # plus ONE test email
 *
 * Reads RESEND_API_KEY from workers/commerce-api/.dev.vars. It never prints the key, the Authorization
 * header or any OTP, and the test message contains no code. It talks to Resend directly, so it does not
 * touch the Worker, the OTP logic, rate limits or the database. It is a local command, not an API route.
 *
 * "Accepted by Resend" only means Resend queued the message. Delivery is confirmed when the owner
 * actually receives it in their inbox.
 */
import { readFileSync, existsSync } from "node:fs";
import { PRODUCTS } from "../packages/product-catalog/src/index.ts";
import { resendCall, summarize } from "../workers/commerce-api/src/resendClient.ts";

const args = process.argv.slice(2);
const toIdx = args.indexOf("--to");
const to = toIdx >= 0 ? args[toIdx + 1] : null;

const results = [];
const report = (status, name, detail = "") => {
  results.push(status);
  console.log(`${status.padEnd(5)} ${name}${detail ? `  ${detail}` : ""}`);
};

// ---- 1. Local configuration (values are never printed) ----
const varsPath = new URL("../workers/commerce-api/.dev.vars", import.meta.url);
if (!existsSync(varsPath)) {
  report("FAIL", ".dev.vars exists", "create workers/commerce-api/.dev.vars and add RESEND_API_KEY=...");
  process.exit(1);
}
const vars = Object.fromEntries(
  readFileSync(varsPath, "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
const apiKey = vars.RESEND_API_KEY;
report(apiKey ? "PASS" : "FAIL", "RESEND_API_KEY is set in .dev.vars", apiKey ? `(${apiKey.length} characters, starts with "re_": ${apiKey.startsWith("re_")})` : "");
report(vars.OTP_HASH_SECRET ? "PASS" : "FAIL", "OTP_HASH_SECRET is set in .dev.vars");
if (!apiKey) process.exit(1);

const product = PRODUCTS[0];
const sender = product.email.fromAddress;
const senderDomain = sender.split("@")[1];
console.log(`INFO  sender ${sender}, reply-to ${product.email.replyTo}`);

// ---- 2. Network reachability and key validity (no email is sent) ----
const domains = await resendCall(fetch, apiKey, { method: "GET", path: "/domains" });
if (domains.ok) {
  report("PASS", "Resend reachable and API key accepted (domains listed)");
  const list = Array.isArray(domains.body.data) ? domains.body.data : [];
  for (const d of list) console.log(`INFO  domain ${d.name}: status=${d.status}, region=${d.region ?? "n/a"}`);
  const match = list.find((d) => d.name === senderDomain);
  if (!match) {
    report("FAIL", `sender domain ${senderDomain} is added in Resend`, "add it in the Resend dashboard under Domains");
  } else if (match.status !== "verified") {
    report("FAIL", `sender domain ${senderDomain} is verified`, `status is "${match.status}". Finish the DNS records shown in the Resend dashboard`);
  } else {
    report("PASS", `sender domain ${senderDomain} is verified`);
  }
} else if (domains.failure.kind === "invalid_api_key" && domains.failure.providerName === "restricted_api_key") {
  report("INFO", "API key is send-only, so domains cannot be listed. The test send below will show domain problems");
} else {
  report("FAIL", "Resend reachable and API key accepted", summarize(domains.failure));
}

// ---- 3. One test delivery, only to an explicitly supplied address ----
if (!to) {
  console.log("SKIP  test delivery. Re-run with --to <your own email> to send one test message");
} else if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) {
  report("FAIL", "--to must be a single valid email address");
} else {
  const sent = await resendCall(fetch, apiKey, {
    method: "POST",
    path: "/emails",
    body: {
      from: `PHIXL <${sender}>`,
      to: [to],
      reply_to: product.email.replyTo,
      subject: "PHIXL email delivery test",
      text: "This is a PHIXL delivery test. It contains no verification code. You can delete it.",
    },
  });
  if (sent.ok) {
    report("PASS", "Resend accepted the test email", `(message id ${typeof sent.body.id === "string" ? sent.body.id : "n/a"})`);
    console.log("INFO  Accepted is not delivered. Check the inbox (and spam) of the address you supplied.");
  } else {
    report("FAIL", "Resend accepted the test email", summarize(sent.failure));
  }
}

process.exitCode = results.includes("FAIL") ? 1 : 0;
