/**
 * Order recovery token, fresh download links on every revisit, phone-only orders (no email), and the recovery link in the email.
 * Drives the real Worker against a real SQLite database (see helpers/fulfilmentHarness.ts).
 */
import { describe, expect, it } from "vitest";
import { deriveStatusToken } from "../src/orders";
import {
  RECOVERY_TOKEN_EXPIRES_AT,
  RECOVERY_TOKEN_EXPIRES_AT_SECONDS,
  RECOVERY_TOKEN_FORMAT,
  signRecoveryToken,
  verifyRecoveryToken,
} from "../src/recoveryToken";
import { SSC_FIXTURE_ASSETS } from "./helpers/sqliteD1";
import { BUYER_EMAIL, OTP_SECRET, REF, TOKEN_SECRET, harness, paidAndFulfilled, sign, type Harness } from "./helpers/fulfilmentHarness";

/** Exam season: inside the recovery token's validity window (the default harness clock is in 2030, after it). */
const SEASON = Date.parse("2027-01-05T10:00:00.000Z");

type Status = {
  stage: string;
  orderToken?: string;
  customerEmail?: string;
  customerPhone?: string;
  amountPaise?: number;
  currency?: string;
  release?: string;
  email?: { status: string };
  downloads?: { slug: string; url: string }[];
  downloadsExpireAt?: string;
};

async function season(opts: Parameters<typeof harness>[0] = {}): Promise<Harness> {
  const h = await harness(opts);
  h.clock.now = SEASON;
  return h;
}
const statusToken = (id = "ord_1") => deriveStatusToken(OTP_SECRET, id);
const json = async (res: Response) => (await res.json()) as Status;

describe("recovery token (unit)", () => {
  it("is bound to the order reference and product slug, expires on 2027-03-31T23:59:59Z, and cannot be edited", async () => {
    expect(RECOVERY_TOKEN_EXPIRES_AT).toBe("2027-03-31T23:59:59Z");
    const token = await signRecoveryToken(TOKEN_SECRET, REF, "ssc-2027");
    expect(token).toMatch(RECOVERY_TOKEN_FORMAT);
    expect(token.split(".")[1]).toBe(String(RECOVERY_TOKEN_EXPIRES_AT_SECONDS));
    const now = new Date(SEASON);
    expect(await verifyRecoveryToken(TOKEN_SECRET, REF, "ssc-2027", token, now)).toBe(true);
    // wrong order, wrong product, wrong secret
    expect(await verifyRecoveryToken(TOKEN_SECRET, "PHX-ZZZZZZZZZZZZZZZZZZZZ", "ssc-2027", token, now)).toBe(false);
    expect(await verifyRecoveryToken(TOKEN_SECRET, REF, "other-product", token, now)).toBe(false);
    expect(await verifyRecoveryToken("another-secret", REF, "ssc-2027", token, now)).toBe(false);
    // extending the expiry by one second invalidates the signature
    const [v, exp, sig] = token.split(".");
    expect(await verifyRecoveryToken(TOKEN_SECRET, REF, "ssc-2027", `${v}.${Number(exp) + 1}.${sig}`, now)).toBe(false);
    // a flipped signature character
    expect(await verifyRecoveryToken(TOKEN_SECRET, REF, "ssc-2027", `${v}.${exp}.${sig.slice(0, -1)}${sig.endsWith("0") ? "1" : "0"}`, now)).toBe(false);
    expect(await verifyRecoveryToken(TOKEN_SECRET, REF, "ssc-2027", "", now)).toBe(false);
    expect(await verifyRecoveryToken("", REF, "ssc-2027", token, now)).toBe(false);
  });

  it("is valid up to the expiry and refused from then on", async () => {
    const token = await signRecoveryToken(TOKEN_SECRET, REF, "ssc-2027");
    const exp = RECOVERY_TOKEN_EXPIRES_AT_SECONDS * 1000;
    expect(await verifyRecoveryToken(TOKEN_SECRET, REF, "ssc-2027", token, new Date(exp - 1000))).toBe(true);
    expect(await verifyRecoveryToken(TOKEN_SECRET, REF, "ssc-2027", token, new Date(exp))).toBe(false);
    expect(await verifyRecoveryToken(TOKEN_SECRET, REF, "ssc-2027", token, new Date(exp + 86_400_000))).toBe(false);
  });

  it("refuses a correctly signed token whose expiry is later than the cap", async () => {
    const late = RECOVERY_TOKEN_EXPIRES_AT_SECONDS + 86_400 * 30;
    const sig = sign(TOKEN_SECRET, `order-recovery:v1:${REF}:ssc-2027:${late}`);
    expect(await verifyRecoveryToken(TOKEN_SECRET, REF, "ssc-2027", `v1.${late}.${sig}`, new Date(SEASON))).toBe(false);
  });
});

describe("POST /v1/payments/verify returns the recovery token", () => {
  it("gives a paid order an orderToken that opens the order, and a pending order none", async () => {
    const h = await season();
    h.g.payment.status = "authorized";
    h.g.payment.captured = false;
    const pending = await h.verify();
    expect(pending.status).toBe(202);
    expect(((await pending.json()) as { orderToken?: string }).orderToken).toBeUndefined();

    h.g.payment.status = "captured";
    h.g.payment.captured = true;
    const paid = (await (await h.verify()).json()) as { status: string; orderToken: string; orderReference: string };
    expect(paid.status).toBe("paid");
    expect(paid.orderToken).toMatch(RECOVERY_TOKEN_FORMAT);
    expect(await verifyRecoveryToken(TOKEN_SECRET, paid.orderReference, "ssc-2027", paid.orderToken, new Date(SEASON))).toBe(true);
  });

  it("returns the same token again for a repeated verify (stateless, deterministic)", async () => {
    const h = await season();
    const a = (await (await h.verify()).json()) as { orderToken: string };
    const b = (await (await h.verify()).json()) as { orderToken: string };
    expect(b.orderToken).toBe(a.orderToken);
  });
});

describe("GET /v1/orders/:ref/status with the recovery token", () => {
  it("returns the full order summary and all downloads, and the token is also returned to the status-token holder", async () => {
    const h = await season();
    await paidAndFulfilled(h);
    const viaStatusToken = await json(await h.status(REF, await statusToken()));
    expect(viaStatusToken.orderToken).toMatch(RECOVERY_TOKEN_FORMAT);

    const res = await h.status(REF, viaStatusToken.orderToken);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await json(res);
    expect(body).toMatchObject({
      orderReference: REF,
      orderToken: viaStatusToken.orderToken,
      customerEmail: BUYER_EMAIL,
      customerPhone: "",
      amountPaise: 9900,
      currency: "INR",
      release: "v1.1",
      stage: "fulfilment_ready",
      email: { status: "sent" },
    });
    expect(body.downloads).toHaveLength(SSC_FIXTURE_ASSETS.length);
    // Never a secret, internal id or R2 key.
    const text = JSON.stringify(body);
    for (const forbidden of ["ord_", "prod_", "products/", "rzp_", TOKEN_SECRET, OTP_SECRET, "razorpay_secret"]) expect(text).not.toContain(forbidden);
  });

  it("works weeks later, after the 24 hour status token AND the 72 hour download links have expired, and mints fresh working links", async () => {
    const h = await season();
    await paidAndFulfilled(h);
    const first = await json(await h.status(REF, await statusToken()));
    const oldExpiry = first.downloadsExpireAt!;
    const firstUrl = first.downloads![0].url;
    const recovery = first.orderToken!;

    // The harness seeds a fixed 2030 expiry; make the status token a real 24 hour one, as POST /v1/orders does.
    h.sqlite.prepare("UPDATE orders SET status_token_expires_at = ?").run(new Date(h.clock.now + 24 * 3600_000).toISOString());
    h.advance(40 * 86_400); // 40 days: mid February 2027
    // the short-lived credentials are dead ...
    expect((await h.status(REF, await statusToken())).status).toBe(404);
    expect((await h.download(firstUrl.split("/")[5], first.downloads![0].slug)).status).toBe(410);
    // ... the recovery link is not
    const again = await json(await h.status(REF, recovery));
    expect(again.stage).toBe("fulfilment_ready");
    expect(again.downloads).toHaveLength(SSC_FIXTURE_ASSETS.length);
    expect(again.downloadsExpireAt! > oldExpiry).toBe(true);
    // a short-lived window again: 72 hours from this visit
    expect(again.downloadsExpireAt).toBe(new Date(h.clock.now + 72 * 3600_000).toISOString());
    for (const d of again.downloads!) {
      const dl = await h.download(d.url.split("/")[5], d.slug);
      expect(dl.status, d.slug).toBe(200);
      await dl.arrayBuffer();
    }
    // still exactly one active token for the order
    expect(h.rows("SELECT * FROM download_tokens WHERE revoked_at IS NULL")).toHaveLength(1);
  });

  it("every revisit extends the window, so a link opened just before expiry is renewed", async () => {
    const h = await season();
    await paidAndFulfilled(h);
    const recovery = (await json(await h.status(REF, await statusToken()))).orderToken!;
    h.advance(71 * 3600); // one hour left on the emailed links
    const body = await json(await h.status(REF, recovery));
    expect(body.downloadsExpireAt).toBe(new Date(h.clock.now + 72 * 3600_000).toISOString());
    expect(h.rows("SELECT * FROM download_tokens")).toHaveLength(1);
  });

  it("rotates the download token when a file's allowance is used up, without deleting anything", async () => {
    const h = await season();
    await paidAndFulfilled(h);
    const first = await json(await h.status(REF, await statusToken()));
    const recovery = first.orderToken!;
    const slug = first.downloads![0].slug;
    const oldToken = first.downloads![0].url.split("/")[5];
    for (let i = 0; i < 10; i++) {
      const r = await h.download(oldToken, slug);
      expect(r.status).toBe(200);
      await r.arrayBuffer();
    }
    expect((await h.download(oldToken, slug)).status).toBe(429); // allowance used up

    const again = await json(await h.status(REF, recovery));
    const newToken = again.downloads![0].url.split("/")[5];
    expect(newToken).not.toBe(oldToken);
    const ok = await h.download(newToken, slug);
    expect(ok.status).toBe(200);
    await ok.arrayBuffer();

    const all = h.rows("SELECT id, revoked_at, revoked_reason, reissued_from_id FROM download_tokens ORDER BY created_at");
    expect(all).toHaveLength(2);
    expect(all[0]).toMatchObject({ revoked_reason: "recovery_refresh" });
    expect(all[0].revoked_at).not.toBeNull();
    expect(all[1]).toMatchObject({ revoked_at: null, reissued_from_id: all[0].id });
    // the old per-file counters are kept as the audit trail
    expect(h.rows("SELECT * FROM download_asset_counts WHERE token_id = ?", all[0].id as string)).toHaveLength(1);
  });

  it("simultaneous revisits leave exactly one active download token", async () => {
    const h = await season();
    await paidAndFulfilled(h);
    const first = await json(await h.status(REF, await statusToken()));
    const slug = first.downloads![0].slug;
    const oldToken = first.downloads![0].url.split("/")[5];
    for (let i = 0; i < 10; i++) await (await h.download(oldToken, slug)).arrayBuffer();
    const results = await Promise.all([1, 2, 3, 4].map(() => h.status(REF, first.orderToken!)));
    for (const r of results) expect(r.status).toBe(200);
    expect(h.rows("SELECT * FROM download_tokens WHERE revoked_at IS NULL")).toHaveLength(1);
  });

  it("creates the download token on first recovery visit if fulfilment never ran, independent of the email job", async () => {
    const h = await season();
    expect((await h.verify()).status).toBe(200);
    expect(h.rows("SELECT * FROM download_tokens")).toHaveLength(0); // outbox has not run
    const token = await signRecoveryToken(TOKEN_SECRET, REF, "ssc-2027");
    const body = await json(await h.status(REF, token));
    expect(body.stage).toBe("fulfilment_ready");
    expect(body.downloads).toHaveLength(SSC_FIXTURE_ASSETS.length);
    expect(h.rows("SELECT * FROM download_tokens")).toHaveLength(1);
  });

  it("refuses: no token, a tampered token, another order's token, another product's token and an expired token (all the same 404)", async () => {
    const h = await season();
    await paidAndFulfilled(h);
    const good = (await json(await h.status(REF, await statusToken()))).orderToken!;
    const otherOrder = await signRecoveryToken(TOKEN_SECRET, "PHX-ZZZZZZZZZZZZZZZZZZZZ", "ssc-2027");
    const otherProduct = await signRecoveryToken(TOKEN_SECRET, REF, "other-product");
    const [v, exp, sig] = good.split(".");
    const tampered = `${v}.${Number(exp) + 1}.${sig}`;
    const bodies = new Set<string>();
    for (const t of [null, "", otherOrder, otherProduct, tampered, `${v}.${exp}.${"0".repeat(64)}`, "v1.12345.zz"]) {
      const res = await h.status(REF, t);
      expect(res.status, String(t)).toBe(404);
      bodies.add(await res.text());
    }
    expect(bodies.size).toBe(1);
    // the same recovery token on a different order reference
    expect((await h.status("PHX-ZZZZZZZZZZZZZZZZZZZZ", good)).status).toBe(404);
    // after 2027-03-31
    h.clock.now = Date.parse("2027-04-01T00:00:00.000Z");
    expect((await h.status(REF, good)).status).toBe(404);
  });

  it("never releases files for a refunded order, even with a valid recovery token", async () => {
    const h = await season();
    await paidAndFulfilled(h);
    const recovery = (await json(await h.status(REF, await statusToken()))).orderToken!;
    h.refund();
    const body = await json(await h.status(REF, recovery));
    expect(body.stage).toBe("refunded");
    expect(body.downloads).toBeUndefined();
    expect(body.orderToken).toBeUndefined();
    expect(h.rows("SELECT * FROM download_tokens WHERE revoked_at IS NULL")).toHaveLength(0);
  });

  it("does not hand the token to an order that is not paid, and does not create downloads", async () => {
    const h = await season();
    const body = await json(await h.status(REF, await statusToken()));
    expect(body.stage).toBe("payment_pending");
    expect(body.orderToken).toBeUndefined();
    expect(body.downloads).toBeUndefined();
    // a recovery token for an unpaid order is signable, but opens nothing
    const forged = await signRecoveryToken(TOKEN_SECRET, REF, "ssc-2027");
    const viaRecovery = await json(await h.status(REF, forged));
    expect(viaRecovery.downloads).toBeUndefined();
    expect(h.rows("SELECT * FROM download_tokens")).toHaveLength(0);
  });

  it("the old orders (no phone column value, real email) keep working", async () => {
    const h = await season();
    expect(h.one("SELECT customer_phone FROM orders").customer_phone).toBeNull();
    await paidAndFulfilled(h);
    const body = await json(await h.status(REF, await statusToken()));
    expect(body).toMatchObject({ stage: "fulfilment_ready", customerEmail: BUYER_EMAIL, customerPhone: "" });
  });
});

describe("confirmation email", () => {
  it("contains the permanent recovery link and the grouped files", async () => {
    const h = await season();
    await paidAndFulfilled(h);
    expect(h.mail.calls).toHaveLength(1);
    const mail = h.mail.calls[0];
    expect(mail.to).toBe(BUYER_EMAIL);
    const token = await signRecoveryToken(TOKEN_SECRET, REF, "ssc-2027");
    const url = `https://ssc.phixl.online/success/?order=${REF}&token=${token}`;
    expect(mail.text).toContain(url);
    expect(mail.html).toContain(`href="${url.replace(/&/g, "&amp;")}"`);
    // the individual download links are still there
    expect(mail.text).toContain("/v1/download/");
    expect(mail.html).toContain("31 मार्च 2027");
  });
});

describe("phone-only orders (no email)", () => {
  async function phoneOnly(h: Harness) {
    h.sqlite.prepare("UPDATE orders SET customer_email = '', customer_phone = '+919876543210'").run();
    expect((await h.verify()).status).toBe(200);
    return h.runOutbox();
  }

  it("skips the email without error, marks fulfilment succeeded, and still releases downloads", async () => {
    const h = await season({ seedOrder: false });
    await h.seedOrder({ email: "" });
    const summary = await phoneOnly(h);
    expect(summary).toMatchObject({ claimed: 1, sent: 1, retry: 0, failed: 0 });
    expect(h.mail.calls).toHaveLength(0); // the provider is never called
    expect(h.one("SELECT status, attachment_mode, provider_message_id, last_error_code FROM fulfilment_jobs")).toEqual({
      status: "sent",
      attachment_mode: "skipped_no_email",
      provider_message_id: null,
      last_error_code: null,
    });

    const body = await json(await h.status(REF, await statusToken()));
    expect(body).toMatchObject({ stage: "fulfilment_ready", customerEmail: "", customerPhone: "+919876543210" });
    expect(body.email).toBeUndefined(); // no email delivery to report
    expect(body.downloads).toHaveLength(SSC_FIXTURE_ASSETS.length);
    const dl = await h.download(body.downloads![0].url.split("/")[5], body.downloads![0].slug);
    expect(dl.status).toBe(200);
    await dl.arrayBuffer();
  });

  it("treats a whitespace-only email the same as none", async () => {
    const h = await season({ seedOrder: false });
    await h.seedOrder({ email: "   " });
    expect(await phoneOnly(h)).toMatchObject({ sent: 1, failed: 0 });
    h.sqlite.prepare("UPDATE orders SET customer_email = '   '").run();
    expect(h.mail.calls).toHaveLength(0);
  });

  it("skips the refund email too, without error", async () => {
    const h = await season({ seedOrder: false });
    await h.seedOrder({ email: "" });
    await phoneOnly(h);
    h.refund();
    // a refund_confirmation job exists from the refund statements
    const summary = await h.runOutbox();
    expect(summary.failed).toBe(0);
    expect(h.mail.calls).toHaveLength(0);
    const refundJob = h.rows("SELECT status, attachment_mode FROM fulfilment_jobs WHERE job_type = 'refund_confirmation'");
    for (const j of refundJob) expect(j).toEqual({ status: "sent", attachment_mode: "skipped_no_email" });
  });

  it("the recovery link works for a phone-only order", async () => {
    const h = await season({ seedOrder: false });
    await h.seedOrder({ email: "" });
    await phoneOnly(h);
    const token = await signRecoveryToken(TOKEN_SECRET, REF, "ssc-2027");
    h.advance(10 * 86_400);
    const body = await json(await h.status(REF, token));
    expect(body.stage).toBe("fulfilment_ready");
    expect(body.downloads).toHaveLength(SSC_FIXTURE_ASSETS.length);
  });
});
