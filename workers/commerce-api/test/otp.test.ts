import { afterEach, describe, expect, it, vi } from "vitest";
import { createWorker, type Env } from "../src/index";
import { redact } from "../src/resendClient";
import { EmailDeliveryError, ResendProvider, otpHtml, otpSubject, otpText, type EmailProvider, type OtpEmail } from "../src/email";
import { consumeVerification, LIMITS } from "../src/otp";
import { generateOtp } from "../src/security";
import { createTestDb, seedSscProduct } from "./helpers/sqliteD1";

const SECRET = "unit-test-secret-not-a-real-credential";
const ORIGIN = "http://localhost:3000";
const EMAIL = "buyer@example.com";

function setup(opts: { environment?: string; secret?: string | undefined; productActive?: number } = {}) {
  const t = createTestDb();
  seedSscProduct(t.sqlite, { active: opts.productActive });
  const sent: OtpEmail[] = [];
  const state = { fail: false, now: Date.parse("2030-01-01T10:00:00.000Z") };
  const provider: EmailProvider = {
    async sendOtp(email) {
      if (state.fail) throw new EmailDeliveryError("Resend email failed", { kind: "invalid_payload", status: 422, providerName: "validation_error", providerMessage: "m", requestId: "req_1", errorName: null, cause: null });
      sent.push(email);
      return { messageId: `msg_${sent.length}` };
    },
  };
  const worker = createWorker({ emailProvider: provider, now: () => new Date(state.now) });
  const env = {
    ENVIRONMENT: opts.environment ?? "development",
    DB: t.db,
    OTP_HASH_SECRET: "secret" in opts ? opts.secret : SECRET,
    OTP_TTL_MINUTES: "10",
    OTP_MAX_ATTEMPTS: "5",
  } as unknown as Env;

  const post = (path: string, body: unknown, ip: string | null = "203.0.113.7", extra: Record<string, string> = {}) =>
    worker.fetch(
      new Request(`https://api.phixl.online${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: ORIGIN, ...(ip ? { "CF-Connecting-IP": ip } : {}), ...extra },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      env,
    );
  const send = (email = EMAIL, slug = "ssc-2027", ip?: string | null) =>
    post("/v1/email/send-otp", { productSlug: slug, email }, ip);
  const verify = (otp: string, email = EMAIL, slug = "ssc-2027", ip?: string | null) =>
    post("/v1/email/verify-otp", { productSlug: slug, email, otp }, ip);
  const advance = (ms: number) => (state.now += ms);
  const lastOtp = () => sent[sent.length - 1].otp;
  const wrongCode = () => (lastOtp() === "000000" ? "111111" : "000000");
  return { ...t, sent, state, send, verify, post, advance, lastOtp, wrongCode, env };
}

afterEach(() => vi.restoreAllMocks());

describe("OTP generation", () => {
  it("produces uniformly formatted six-digit codes, including leading zeros", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      const otp = generateOtp();
      expect(otp).toMatch(/^\d{6}$/);
      seen.add(otp[0]);
    }
    expect(seen.size).toBeGreaterThan(8); // first digit varies, incl. 0
  });
});

describe("POST /v1/email/send-otp", () => {
  it("sends a valid OTP, returns no code, and stores only a hash", async () => {
    const s = setup();
    const res = await s.send();
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text);
    expect(body).toEqual({ ok: true, expiresInSeconds: 600, resendAfterSeconds: 60 });
    expect(s.sent).toHaveLength(1);
    const otp = s.lastOtp();
    expect(otp).toMatch(/^\d{6}$/);
    expect(text).not.toContain(otp); // never in the response

    const row = s.sqlite.prepare("SELECT * FROM email_verifications").get() as Record<string, unknown>;
    expect(row.otp_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.attempts).toBe(0);
    expect(row.max_attempts).toBe(5);
    expect(row.product_id).toBe("prod_ssc_2027");
    expect(row.expires_at).toBe("2030-01-01T10:10:00.000Z");
    expect(row.verified_at).toBeNull();
    expect(row.consumed_at).toBeNull();
    // The IP is stored only as an HMAC, never raw.
    expect(row.request_ip_hash).toMatch(/^[0-9a-f]{64}$/);
    // The plaintext OTP and raw IP exist in no table cell.
    const cells = s.allCellValues();
    expect(cells).not.toContain(otp);
    expect(cells.join("\n")).not.toContain("203.0.113.7");
  });

  it("normalises the email and sends from the configured sender", async () => {
    const s = setup();
    await s.send("  Buyer@Example.COM ");
    expect(s.sent[0].to).toBe("buyer@example.com");
    expect(s.sent[0].from).toBe("orders@mail.phixl.online");
    expect(s.sent[0].replyTo).toBe("write2ravi14@gmail.com");
    expect((s.sqlite.prepare("SELECT email FROM email_verifications").get() as { email: string }).email).toBe("buyer@example.com");
  });

  it("returns the same response for a first-time and a repeat email", async () => {
    const s = setup();
    const a = await (await s.send("new@example.com")).json();
    const b = await (await s.send("other@example.com")).json();
    expect(a).toEqual(b);
  });

  it("enforces the 60 second resend cooldown", async () => {
    const s = setup();
    expect((await s.send()).status).toBe(200);
    s.advance(30_000);
    const blocked = await s.send();
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("30");
    const body = (await blocked.json()) as { error: { code: string; details: { retryAfterSeconds: number } } };
    expect(body.error.code).toBe("otp_cooldown");
    expect(body.error.details.retryAfterSeconds).toBe(30);
    expect(s.sent).toHaveLength(1);
    s.advance(31_000);
    expect((await s.send()).status).toBe(200);
    expect(s.sent).toHaveLength(2);
  });

  it("lets only one of two simultaneous requests through", async () => {
    const s = setup();
    const [a, b] = await Promise.all([s.send(), s.send()]);
    expect([a.status, b.status].sort()).toEqual([200, 429]);
    expect(s.sent).toHaveLength(1);
    const active = s.sqlite.prepare("SELECT count(*) AS n FROM email_verifications WHERE invalidated_at IS NULL").get() as { n: number };
    expect(active.n).toBe(1);
  });

  it("limits sends per email per hour", async () => {
    const s = setup();
    for (let i = 0; i < LIMITS.sendPerEmail.limit; i++) {
      expect((await s.send()).status).toBe(200);
      s.advance(61_000);
    }
    const res = await s.send();
    expect(res.status).toBe(429);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("rate_limited");
    expect(s.sent).toHaveLength(5);
    // A different email from a different IP is unaffected.
    expect((await s.send("someone.else@example.com", "ssc-2027", "198.51.100.9")).status).toBe(200);
    // The window slides: an hour later the original email can request again.
    s.advance(3_600_000);
    expect((await s.send()).status).toBe(200);
  });

  it("limits sends per IP per hour and ignores spoofed forwarding headers", async () => {
    const s = setup();
    for (let i = 0; i < LIMITS.sendPerIp.limit; i++) {
      const res = await s.post(
        "/v1/email/send-otp",
        { productSlug: "ssc-2027", email: `user${i}@example.com` },
        "203.0.113.50",
        { "X-Forwarded-For": `10.0.0.${i}`, "X-Real-IP": `10.1.0.${i}` },
      );
      expect(res.status).toBe(200);
    }
    const blocked = await s.post(
      "/v1/email/send-otp",
      { productSlug: "ssc-2027", email: "one.more@example.com" },
      "203.0.113.50",
      { "X-Forwarded-For": "192.0.2.200" },
    );
    expect(blocked.status).toBe(429);
    expect((await s.send("fresh@example.com", "ssc-2027", "203.0.113.51")).status).toBe(200);
  });

  it("invalidates the previous OTP when a new one is issued", async () => {
    const s = setup();
    await s.send();
    const first = s.lastOtp();
    s.advance(61_000);
    await s.send();
    const second = s.lastOtp();
    expect(second).not.toBe(first);
    const old = await s.verify(first);
    expect(old.status).toBe(400);
    expect((await s.verify(second)).status).toBe(200);
  });

  it("does not store an OTP when the provider rejects the email, and allows an immediate retry", async () => {
    const s = setup();
    s.state.fail = true;
    const res = await s.send();
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("email_delivery_failed");
    expect(body.error.message).toMatch(/try again/i);
    expect(s.sqlite.prepare("SELECT count(*) AS n FROM email_verifications").get()).toEqual({ n: 0 });
    const log = s.sqlite.prepare("SELECT status, kind FROM email_delivery_logs").get() as { status: string; kind: string };
    expect(log).toEqual({ status: "failed", kind: "otp" });

    s.state.fail = false; // no waiting: the cooldown slot was released
    expect((await s.send()).status).toBe(200);
  });

  it("keeps the previous OTP valid if the replacement email fails", async () => {
    const s = setup();
    await s.send();
    const first = s.lastOtp();
    s.advance(61_000);
    s.state.fail = true;
    expect((await s.send()).status).toBe(502);
    expect((await s.verify(first)).status).toBe(200);
  });

  it("rejects inactive and unknown products", async () => {
    const inactive = setup({ productActive: 0 });
    expect((await inactive.send()).status).toBe(404);
    expect(inactive.sent).toHaveLength(0);
    const s = setup();
    expect((await s.send(EMAIL, "no-such-product")).status).toBe(404);
  });

  it("validates the request with schemas and never echoes submitted values", async () => {
    const s = setup();
    const bad = await s.post("/v1/email/send-otp", { productSlug: "ssc-2027", email: "not-an-email" });
    expect(bad.status).toBe(400);
    const body = (await bad.json()) as { error: { code: string; details: { fields: string[] } } };
    expect(body.error.code).toBe("invalid_request");
    expect(body.error.details.fields).toEqual(["email"]);
    expect(JSON.stringify(body)).not.toContain("not-an-email");

    expect((await s.post("/v1/email/send-otp", { productSlug: "ssc-2027" })).status).toBe(400);
    expect((await s.post("/v1/email/send-otp", { productSlug: "ssc-2027", email: EMAIL, price: 1 })).status).toBe(400);
    expect((await s.post("/v1/email/send-otp", { productSlug: "BAD SLUG", email: EMAIL })).status).toBe(400);
    expect((await s.post("/v1/email/send-otp", "{nope")).status).toBe(400);
    expect((await s.post("/v1/email/send-otp", "x".repeat(5000))).status).toBe(413);
    expect(s.sent).toHaveLength(0);
  });

  it("fails closed when the OTP hash secret is not configured", async () => {
    const s = setup({ secret: undefined });
    const res = await s.send();
    expect(res.status).toBe(500);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("server_misconfigured");
    expect(s.sent).toHaveLength(0);
  });

  it("requires the Cloudflare client IP in production", async () => {
    const s = setup({ environment: "production" });
    const res = await s.post("/v1/email/send-otp", { productSlug: "ssc-2027", email: EMAIL }, null, {
      "X-Forwarded-For": "1.2.3.4",
      Origin: "https://ssc.phixl.online",
    });
    expect(res.status).toBe(400);
    expect(s.sent).toHaveLength(0);
  });

  it("rejects an unregistered origin and a different product's origin in production", async () => {
    const s = setup({ environment: "production" });
    const evil = await s.post("/v1/email/send-otp", { productSlug: "ssc-2027", email: EMAIL }, "203.0.113.7", { Origin: "https://evil.example" });
    expect(evil.status).toBe(403);
    const other = await s.post("/v1/email/send-otp", { productSlug: "ssc-2027", email: EMAIL }, "203.0.113.7", { Origin: "https://other.phixl.online" });
    expect(other.status).toBe(403);
  });
});

describe("POST /v1/email/verify-otp", () => {
  it("accepts the correct OTP and returns a verification token whose hash is stored", async () => {
    const s = setup();
    await s.send();
    const res = await s.verify(s.lastOtp());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { verified: boolean; verificationToken: string; expiresInSeconds: number };
    expect(body.verified).toBe(true);
    expect(body.verificationToken.length).toBeGreaterThanOrEqual(40);
    expect(body.expiresInSeconds).toBe(1800);
    const row = s.sqlite.prepare("SELECT * FROM email_verifications").get() as Record<string, unknown>;
    expect(row.verified_at).toBe("2030-01-01T10:00:00.000Z");
    expect(row.consumed_at).toBeNull();
    expect(row.verification_token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(s.allCellValues()).not.toContain(body.verificationToken);
  });

  it("rejects an incorrect OTP and reports remaining attempts", async () => {
    const s = setup();
    await s.send();
    const res = await s.verify(s.wrongCode());
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string; details: { attemptsRemaining: number } } };
    expect(body.error.code).toBe("otp_invalid");
    expect(body.error.details.attemptsRemaining).toBe(4);
    expect(JSON.stringify(body)).not.toContain(s.lastOtp());
  });

  it("rejects an expired OTP and invalidates it", async () => {
    const s = setup();
    await s.send();
    const otp = s.lastOtp();
    s.advance(10 * 60_000 + 1000);
    const res = await s.verify(otp);
    expect(res.status).toBe(410);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("otp_expired");
    const row = s.sqlite.prepare("SELECT invalidated_at, verified_at FROM email_verifications").get() as Record<string, unknown>;
    expect(row.invalidated_at).not.toBeNull();
    expect(row.verified_at).toBeNull();
  });

  it("locks the OTP after five wrong attempts, even if the right code follows", async () => {
    const s = setup();
    await s.send();
    const right = s.lastOtp();
    const wrong = s.wrongCode();
    for (let i = 0; i < 4; i++) expect((await s.verify(wrong)).status).toBe(400);
    const fifth = await s.verify(wrong);
    expect(fifth.status).toBe(429);
    expect(((await fifth.json()) as { error: { code: string } }).error.code).toBe("otp_attempts_exceeded");
    const after = await s.verify(right);
    expect(after.status).not.toBe(200);
    expect((s.sqlite.prepare("SELECT verified_at FROM email_verifications").get() as { verified_at: unknown }).verified_at).toBeNull();
  });

  it("cannot be verified twice", async () => {
    const s = setup();
    await s.send();
    const otp = s.lastOtp();
    expect((await s.verify(otp)).status).toBe(200);
    expect((await s.verify(otp)).status).toBe(400);
  });

  it("lets only one of two simultaneous correct submissions win", async () => {
    const s = setup();
    await s.send();
    const otp = s.lastOtp();
    const results = await Promise.all([s.verify(otp), s.verify(otp)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect((s.sqlite.prepare("SELECT count(*) AS n FROM email_verifications WHERE verified_at IS NOT NULL").get() as { n: number }).n).toBe(1);
  });

  it("does not let an OTP issued for one product verify another product", async () => {
    const s = setup();
    await s.send();
    const otp = s.lastOtp();
    const res = await s.verify(otp, EMAIL, "other-product");
    expect(res.status).toBe(400);
    // Same email, other product: nothing was issued there either.
    expect((s.sqlite.prepare("SELECT count(*) AS n FROM email_verifications WHERE verified_at IS NOT NULL").get() as { n: number }).n).toBe(0);
  });

  it("does not let another email verify with this email's code", async () => {
    const s = setup();
    await s.send();
    expect((await s.verify(s.lastOtp(), "someone.else@example.com")).status).toBe(400);
  });

  it("rate limits verification attempts per IP", async () => {
    const s = setup();
    for (let i = 0; i < LIMITS.verifyPerIp.limit; i++) {
      expect((await s.verify("123456", `nobody${i}@example.com`, "ssc-2027", "203.0.113.99")).status).toBe(400);
    }
    const blocked = await s.verify("123456", "nobody@example.com", "ssc-2027", "203.0.113.99");
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).not.toBeNull();
    expect((await s.verify("123456", "nobody@example.com", "ssc-2027", "203.0.113.100")).status).toBe(400);
  });

  it("validates the request body", async () => {
    const s = setup();
    for (const otp of ["12345", "1234567", "12ab56", "", " "]) {
      expect((await s.verify(otp)).status).toBe(400);
    }
    const res = await s.post("/v1/email/verify-otp", { productSlug: "ssc-2027", email: EMAIL, otp: 123456 });
    expect(res.status).toBe(400);
  });
});

describe("server-side verification (the order step)", () => {
  async function verified() {
    const s = setup();
    await s.send();
    const body = (await (await s.verify(s.lastOtp())).json()) as { verificationToken: string };
    return { s, token: body.verificationToken };
  }
  const args = (token: string, over: Record<string, unknown> = {}) => ({
    token,
    productId: "prod_ssc_2027",
    email: EMAIL,
    now: new Date("2030-01-01T10:05:00.000Z"),
    ...over,
  });

  it("consumes a verification exactly once", async () => {
    const { s, token } = await verified();
    expect(await consumeVerification(s.db, SECRET, args(token))).toBe(true);
    expect(await consumeVerification(s.db, SECRET, args(token))).toBe(false);
    expect((s.sqlite.prepare("SELECT consumed_at FROM email_verifications").get() as { consumed_at: unknown }).consumed_at).not.toBeNull();
  });

  it("lets only one of two simultaneous consumers succeed", async () => {
    const { s, token } = await verified();
    const r = await Promise.all([consumeVerification(s.db, SECRET, args(token)), consumeVerification(s.db, SECRET, args(token))]);
    expect(r.filter(Boolean)).toHaveLength(1);
  });

  it("is bound to the product and the email", async () => {
    const { s, token } = await verified();
    expect(await consumeVerification(s.db, SECRET, args(token, { productId: "prod_other" }))).toBe(false);
    expect(await consumeVerification(s.db, SECRET, args(token, { email: "other@example.com" }))).toBe(false);
    expect(await consumeVerification(s.db, SECRET, args(token))).toBe(true);
  });

  it("rejects an unverified customer, guessed tokens and stale verifications", async () => {
    const unverified = setup();
    await unverified.send(); // OTP sent but never entered
    expect(await consumeVerification(unverified.db, SECRET, args("anything"))).toBe(false);
    expect(await consumeVerification(unverified.db, SECRET, args(""))).toBe(false);

    const { s, token } = await verified();
    expect(await consumeVerification(s.db, SECRET, args(token + "x"))).toBe(false);
    const late = new Date("2030-01-01T10:31:00.000Z"); // more than 30 minutes after verification
    expect(await consumeVerification(s.db, SECRET, args(token, { now: late }))).toBe(false);
  });
});

describe("logging", () => {
  it("never prints the OTP or the verification token", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const s = setup();
    s.state.fail = true;
    await s.send();
    s.state.fail = false;
    await s.send();
    const otp = s.lastOtp();
    await s.verify(s.wrongCode());
    const ok = (await (await s.verify(otp)).json()) as { verificationToken: string };
    const logged = spies.flatMap((sp) => sp.mock.calls.flat().map(String)).join("\n");
    expect(logged).not.toContain(otp);
    expect(logged).not.toContain(ok.verificationToken);
    expect(logged).not.toContain(EMAIL);
  });
});

describe("Resend provider (mocked fetch, no network or DNS)", () => {
  const mail: OtpEmail = { to: EMAIL, from: "orders@mail.phixl.online", replyTo: "write2ravi14@gmail.com", otp: "123456", ttlMinutes: 10 };

  it("posts the Marathi message with the right sender and reply-to", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "re_abc" }), { status: 200 }));
    const result = await new ResendProvider("re_test_key", fetchMock as unknown as typeof fetch).sendOtp(mail);
    expect(result.messageId).toBe("re_abc");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test_key");
    const sent = JSON.parse(init.body as string);
    expect(sent.from).toBe("PHIXL <orders@mail.phixl.online>");
    expect(sent.reply_to).toBe("write2ravi14@gmail.com");
    expect(sent.to).toEqual([EMAIL]);
    expect(sent.subject).toBe("तुमचा PHIXL verification code");
    expect(sent.text).toContain("तुमच्या ईमेलची खात्री करण्यासाठी हा कोड वापरा:");
    expect(sent.text).toContain("हा कोड 10 मिनिटांसाठी वैध आहे. हा कोड इतर कोणाशीही शेअर करू नका.");
    expect(sent.html).toContain("123456");
  });

  it("renders the subject and body from the agreed copy", () => {
    expect(otpSubject()).toBe("तुमचा PHIXL verification code");
    expect(otpText("654321", 10)).toContain("654321");
    expect(otpHtml("654321", 10)).toContain('lang="mr"');
  });
});

describe("Resend failure classification and safe diagnostics", () => {
  const mail: OtpEmail = { to: EMAIL, from: "orders@mail.phixl.online", replyTo: "write2ravi14@gmail.com", otp: "654321", ttlMinutes: 10 };
  const KEY = "re_unit_test_key_abcdefghijklmnop";
  const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    (async () => new Response(JSON.stringify(body), { status, headers })) as unknown as typeof fetch;
  const fail = async (fetchFn: typeof fetch, key: string = KEY) => {
    const err = await new ResendProvider(key, fetchFn).sendOtp(mail).catch((e) => e);
    expect(err).toBeInstanceOf(EmailDeliveryError);
    return err as EmailDeliveryError;
  };

  it("calls the global fetch as a free function (regression: 'Illegal invocation' in Workers)", async () => {
    let calledAsFreeFunction: boolean | null = null;
    vi.stubGlobal("fetch", function (this: unknown) {
      calledAsFreeFunction = this === undefined || this === globalThis;
      if (!calledAsFreeFunction) throw new TypeError("Illegal invocation: function called with incorrect `this` reference");
      return Promise.resolve(new Response(JSON.stringify({ id: "re_ok" }), { status: 200 }));
    });
    try {
      const result = await new ResendProvider(KEY).sendOtp(mail); // default fetch, as in production
      expect(result.messageId).toBe("re_ok");
      expect(calledAsFreeFunction).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reports a bug in our own code as 'unexpected', not as a timeout", async () => {
    const err = await fail((async () => {
      throw new TypeError("Illegal invocation: function called with incorrect `this` reference");
    }) as unknown as typeof fetch);
    expect(err.detail?.kind).toBe("unexpected");
    expect(err.detail?.errorName).toBe("TypeError");
    expect(err.detail?.kind).not.toBe("timeout");
  });

  it("distinguishes a real timeout from a connection failure", async () => {
    const timeout = await fail((async () => {
      throw new DOMException("The operation timed out", "TimeoutError");
    }) as unknown as typeof fetch);
    expect(timeout.detail).toMatchObject({ kind: "timeout", status: null, errorName: "TimeoutError" });

    const net = await fail((async () => {
      throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } });
    }) as unknown as typeof fetch);
    expect(net.detail).toMatchObject({ kind: "network", status: null, cause: "ENOTFOUND" });
  });

  it.each([
    ["invalid API key", 401, { name: "invalid_api_key", message: "API key is invalid" }, "invalid_api_key"],
    ["restricted API key", 401, { name: "restricted_api_key", message: "This API key is restricted to only send emails" }, "invalid_api_key"],
    ["unverified domain", 403, { name: "validation_error", message: "The mail.phixl.online domain is not verified. Please, add and verify your domain." }, "unverified_domain"],
    ["invalid sender", 422, { name: "invalid_from_address", message: "Invalid `from` field." }, "invalid_sender"],
    ["invalid payload", 422, { name: "validation_error", message: "Invalid `to` field." }, "invalid_payload"],
    ["rate limit", 429, { name: "rate_limit_exceeded", message: "Too many requests." }, "provider_rate_limited"],
    ["daily quota", 429, { name: "daily_quota_exceeded", message: "You have reached your daily email sending quota." }, "provider_rate_limited"],
    ["server error", 500, { name: "application_error", message: "Something went wrong." }, "provider_server_error"],
    ["bad gateway", 502, { message: "Bad gateway" }, "provider_server_error"],
  ])("classifies %s", async (_label, status, body, kind) => {
    const err = await fail(json(status, { statusCode: status, ...body }, { "x-request-id": "req_abc123" }));
    expect(err.detail?.kind).toBe(kind);
    expect(err.detail?.status).toBe(status);
    expect(err.detail?.providerName).toBe((body as { name?: string }).name ?? null);
    expect(err.detail?.requestId).toBe("req_abc123");
  });

  it("reports a missing API key without calling the network", async () => {
    const fetchSpy = vi.fn();
    const err = await fail(fetchSpy as unknown as typeof fetch, ""); // empty = not configured
    expect(err.detail?.kind).toBe("missing_api_key");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("redacts emails, keys and six-digit codes from provider messages", async () => {
    const err = await fail(
      json(403, { name: "validation_error", message: `Cannot send to ${EMAIL} with ${KEY} code 654321 Bearer ${KEY}` }),
    );
    const all = JSON.stringify(err.detail) + err.message;
    for (const secret of [EMAIL, KEY, "654321"]) expect(all).not.toContain(secret);
    expect(redact("write to a@b.co")).toBe("write to [email]");
  });

  it("keeps the customer response generic and logs only safe diagnostics", async () => {
    const spies = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const s = setup();
    const worker = createWorker({
      emailProvider: new ResendProvider(KEY, json(403, { name: "validation_error", message: `The mail.phixl.online domain is not verified. ${EMAIL}` }, { "x-request-id": "req_xyz" })),
      now: () => new Date(s.state.now),
    });
    const res = await worker.fetch(
      new Request("https://api.phixl.online/v1/email/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: ORIGIN, "CF-Connecting-IP": "203.0.113.7" },
        body: JSON.stringify({ productSlug: "ssc-2027", email: EMAIL }),
      }),
      s.env,
    );
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(JSON.parse(text).error.code).toBe("email_delivery_failed");
    for (const leak of ["domain", "verified", "validation_error", "Resend", "re_unit", "403", "req_xyz"]) expect(text).not.toContain(leak);

    const logged = spies.flatMap((sp) => sp.mock.calls.flat().map(String)).join("\n");
    expect(logged).toContain("kind=unverified_domain");
    expect(logged).toContain("http=403");
    expect(logged).toContain("name=validation_error");
    expect(logged).toContain("request_id=req_xyz");
    for (const secret of [KEY, "Bearer", EMAIL]) expect(logged).not.toContain(secret);

    const row = s.sqlite.prepare("SELECT status, last_error, provider_response FROM email_delivery_logs").get() as { status: string; last_error: string; provider_response: string };
    expect(row.status).toBe("failed");
    expect(row.last_error).toContain("unverified_domain");
    expect(row.last_error + row.provider_response).not.toContain(KEY);
    expect(row.last_error + row.provider_response).not.toContain(EMAIL);
  });
});