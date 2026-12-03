import { describe, expect, it, vi } from "vitest";
import { createWorker, type Env } from "../src/index";
import { assertTestMode, resolveRazorpayCredentials } from "../src/razorpay";

const TEST_KEY = { keyId: "rzp_test_AbC123", keySecret: "secret" };
const LIVE_KEY = { keyId: "rzp_live_AbC123", keySecret: "secret" };

describe("resolveRazorpayCredentials", () => {
  it("test mode: allowed in every environment with a test key, refused with a live key", () => {
    for (const ENVIRONMENT of ["development", "staging", "production"]) {
      expect(resolveRazorpayCredentials({ RAZORPAY_MODE: "test", ENVIRONMENT }, TEST_KEY)).toEqual(TEST_KEY);
      expect(resolveRazorpayCredentials({ RAZORPAY_MODE: "test", ENVIRONMENT }, LIVE_KEY)).toBeNull();
    }
  });

  it("live mode: allowed only on production with a live key", () => {
    expect(resolveRazorpayCredentials({ RAZORPAY_MODE: "live", ENVIRONMENT: "production" }, LIVE_KEY)).toEqual(LIVE_KEY);
  });

  it("live mode is refused on development and staging even with a live key", () => {
    for (const ENVIRONMENT of ["development", "staging", "", undefined, "Production", "prod"]) {
      expect(resolveRazorpayCredentials({ RAZORPAY_MODE: "live", ENVIRONMENT }, LIVE_KEY)).toBeNull();
    }
  });

  it("live mode with a test key (or a missing key or secret) is refused", () => {
    const env = { RAZORPAY_MODE: "live", ENVIRONMENT: "production" };
    expect(resolveRazorpayCredentials(env, TEST_KEY)).toBeNull();
    expect(resolveRazorpayCredentials(env, {})).toBeNull();
    expect(resolveRazorpayCredentials(env, { keyId: LIVE_KEY.keyId })).toBeNull();
    expect(resolveRazorpayCredentials(env, { keyId: "rzp_live_", keySecret: "s" })).toBeNull();
    expect(resolveRazorpayCredentials(env, { keyId: "rzp_live_a b", keySecret: "s" })).toBeNull();
  });

  it("any other or missing mode is refused", () => {
    for (const RAZORPAY_MODE of ["", "LIVE", "Test", "prod", undefined]) {
      expect(resolveRazorpayCredentials({ RAZORPAY_MODE, ENVIRONMENT: "production" }, LIVE_KEY)).toBeNull();
      expect(resolveRazorpayCredentials({ RAZORPAY_MODE, ENVIRONMENT: "production" }, TEST_KEY)).toBeNull();
    }
  });

  it("assertTestMode itself is unchanged: it never accepts live", () => {
    expect(assertTestMode("live", LIVE_KEY)).toBeNull();
    expect(assertTestMode("test", LIVE_KEY)).toBeNull();
  });
});

describe("webhook mode gate", () => {
  const call = async (env: Record<string, string | undefined>) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const full = { RAZORPAY_WEBHOOK_SECRET: "webhook_secret_different_from_key_secret", RAZORPAY_KEY_SECRET: "key_secret", ...env } as unknown as Env;
    // No signature header: a request that passes the gate is rejected as 400 signature_missing, a refused mode is 500.
    const res = await createWorker().fetch(new Request("https://api.phixl.online/v1/webhooks/razorpay", { method: "POST", body: "{}" }), full);
    return res.status;
  };

  it("test mode passes the gate everywhere", async () => {
    expect(await call({ ENVIRONMENT: "development", RAZORPAY_MODE: "test" })).toBe(400);
    expect(await call({ ENVIRONMENT: "production", RAZORPAY_MODE: "test" })).toBe(400);
  });

  it("live mode passes the gate on production with a live key only", async () => {
    expect(await call({ ENVIRONMENT: "production", RAZORPAY_MODE: "live", RAZORPAY_KEY_ID: LIVE_KEY.keyId })).toBe(400);
    expect(await call({ ENVIRONMENT: "production", RAZORPAY_MODE: "live", RAZORPAY_KEY_ID: TEST_KEY.keyId })).toBe(500);
    expect(await call({ ENVIRONMENT: "production", RAZORPAY_MODE: "live" })).toBe(500);
    expect(await call({ ENVIRONMENT: "staging", RAZORPAY_MODE: "live", RAZORPAY_KEY_ID: LIVE_KEY.keyId })).toBe(500);
    expect(await call({ ENVIRONMENT: "development", RAZORPAY_MODE: "live", RAZORPAY_KEY_ID: LIVE_KEY.keyId })).toBe(500);
  });
});
