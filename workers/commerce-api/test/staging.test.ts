import { describe, expect, it, vi } from "vitest";
import { AllowlistedEmailProvider, EmailDeliveryError, parseEmailAllowlist, type ConfirmationEmail, type OtpEmail } from "../src/email";
import { classifyEmailFailure } from "../src/fulfilment";
import { allowedOrigins } from "../src/index";
import { randomId } from "../src/security";
import { TOKEN_ROW_ID_BYTES } from "../src/downloadTokens";

const OWNER = "write2ravi14@gmail.com";
const confirmation = (to: string): ConfirmationEmail => ({ to, from: "orders@mail.phixl.online", replyTo: OWNER, subject: "s", html: "h", text: "t", attachments: [], idempotencyKey: "k" });
const otp = (to: string): OtpEmail => ({ to, from: "orders@mail.phixl.online", replyTo: OWNER, otp: "123456", ttlMinutes: 10 });

function inner() {
  return { sendOtp: vi.fn(async () => ({ messageId: "o1" })), sendConfirmation: vi.fn(async () => ({ messageId: "c1" })) };
}

describe("staging email allowlist (enforced by the Worker)", () => {
  it("parses a messy list into normalised unique addresses", () => {
    expect([...parseEmailAllowlist(" Write2Ravi14@Gmail.com, ;a@b.co  write2ravi14@gmail.com nonsense")].sort()).toEqual(["a@b.co", OWNER]);
  });

  it("sends to an allowlisted address, ignoring case and spacing", async () => {
    const i = inner();
    const p = new AllowlistedEmailProvider(i, OWNER);
    await p.sendConfirmation(confirmation(" WRITE2RAVI14@gmail.com "));
    await p.sendOtp(otp(OWNER));
    expect(i.sendConfirmation).toHaveBeenCalledTimes(1);
    expect(i.sendOtp).toHaveBeenCalledTimes(1);
  });

  it("blocks any other recipient before the provider is called, for OTP and fulfilment mail", async () => {
    const i = inner();
    const p = new AllowlistedEmailProvider(i, OWNER);
    await expect(p.sendConfirmation(confirmation("customer@example.com"))).rejects.toBeInstanceOf(EmailDeliveryError);
    await expect(p.sendOtp(otp("customer@example.com"))).rejects.toBeInstanceOf(EmailDeliveryError);
    expect(i.sendConfirmation).not.toHaveBeenCalled();
    expect(i.sendOtp).not.toHaveBeenCalled();
  });

  it("fails closed: a missing or empty allowlist blocks every send", async () => {
    for (const raw of [undefined, "", "   ", "not-an-email"]) {
      const i = inner();
      await expect(new AllowlistedEmailProvider(i, raw).sendConfirmation(confirmation(OWNER))).rejects.toBeInstanceOf(EmailDeliveryError);
      expect(i.sendConfirmation).not.toHaveBeenCalled();
    }
  });

  it("a blocked recipient is a PERMANENT outbox failure, never retried", async () => {
    const err = await new AllowlistedEmailProvider(inner(), OWNER).sendConfirmation(confirmation("x@example.com")).catch((e) => e);
    expect(classifyEmailFailure(err)).toEqual({ kind: "failed", code: "email_provider_rejected" });
  });
});

describe("download token row id entropy", () => {
  it("token rows use at least 256 bits", () => {
    expect(TOKEN_ROW_ID_BYTES * 8).toBeGreaterThanOrEqual(256);
    const id = randomId("dlt", TOKEN_ROW_ID_BYTES);
    expect(id).toMatch(/^dlt_[0-9a-f]{64}$/);
    expect(randomId("dlt", TOKEN_ROW_ID_BYTES)).not.toBe(id);
  });
  it("ordinary row ids are unchanged (96 bits)", () => {
    expect(randomId("ord")).toMatch(/^ord_[0-9a-f]{24}$/);
  });
});

describe("staging CORS origins", () => {
  const db = { prepare: () => ({ all: async () => ({ results: [{ domain: "staging-ssc.phixl.online" }] }), bind() { return this; } }) } as unknown as D1Database;
  it("adds well-formed https extra origins on staging only", async () => {
    const extra = "https://phixl-staging.pages.dev, http://evil.example, javascript:alert(1), https://x.pages.dev";
    const staging = await allowedOrigins({ ENVIRONMENT: "staging", DB: db, EXTRA_ALLOWED_ORIGINS: extra });
    expect(staging).toContain("https://phixl-staging.pages.dev");
    expect(staging).toContain("https://x.pages.dev");
    expect(staging).not.toContain("http://evil.example");
    const prod = await allowedOrigins({ ENVIRONMENT: "production", DB: db, EXTRA_ALLOWED_ORIGINS: extra });
    expect(prod).not.toContain("https://phixl-staging.pages.dev");
  });
});
