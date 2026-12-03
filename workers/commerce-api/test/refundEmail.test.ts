import { describe, expect, it } from "vitest";
import { REQUEUE_FAILED_JOB } from "../src/fulfilmentCore";
import { buildRefundEmail } from "../src/refundEmail";
import { API, BUYER_EMAIL, PAY, REF, harness, paidAndFulfilled, type Harness } from "./helpers/fulfilmentHarness";

const jobs = (h: Harness, type = "refund_confirmation") => h.rows("SELECT * FROM fulfilment_jobs WHERE job_type = ? ORDER BY created_at, id", type);

describe("refund.processed enqueues one refund_confirmation job", () => {
  it("creates exactly one pending job keyed by the Razorpay refund id, in the same batch as the refund", async () => {
    const h = await harness();
    await h.verify();
    expect((await h.hook(h.refundEvent())).status).toBe(200);
    expect(jobs(h)).toHaveLength(1);
    expect(jobs(h)[0]).toMatchObject({
      order_id: "ord_1",
      job_type: "refund_confirmation",
      job_key: "refund_confirmation:rfnd_Full1",
      refund_id: "rfnd_Full1",
      status: "pending",
      attempts: 0,
    });
    expect(h.count("refunds")).toBe(1);
  });

  it("is not cancelled by the full refund that created it (only the unsent order confirmation is)", async () => {
    const h = await harness();
    await h.verify();
    await h.hook(h.refundEvent());
    expect(jobs(h, "order_confirmation")[0]).toMatchObject({ status: "cancelled", last_error_code: "order_refunded" });
    expect(jobs(h)[0].status).toBe("pending");
  });

  it("a replayed webhook (same event id) and a second event for the same refund create no second job or email", async () => {
    const h = await harness();
    await h.verify();
    await h.hook(h.refundEvent(), { eventId: "evt_same" });
    expect(((await (await h.hook(h.refundEvent(), { eventId: "evt_same" })).json()) as { duplicate?: boolean }).duplicate).toBe(true);
    await h.hook(h.refundEvent(), { eventId: "evt_other_id_same_refund" });
    expect(jobs(h)).toHaveLength(1);
    await h.runOutbox();
    await h.runOutbox();
    expect(h.mail.calls.filter((c) => c.subject.includes("Refund"))).toHaveLength(1);
    expect(jobs(h)[0].status).toBe("sent");
  });

  it("a refund event that is ignored (unknown order, wrong status) enqueues nothing", async () => {
    const h = await harness();
    await h.verify();
    const bad = h.refundEvent();
    (bad.payload.refund as { entity: { status: string } }).entity.status = "pending";
    expect((await h.hook(bad)).status).toBe(200);
    expect(jobs(h)).toHaveLength(0);
    expect(h.count("refunds")).toBe(0);
  });

  it("two different partial refunds each get their own job", async () => {
    const h = await harness();
    await paidAndFulfilled(h);
    await h.hook(h.refundEvent(3000, "rfnd_Part1"));
    await h.hook(h.refundEvent(2000, "rfnd_Part2"));
    expect(jobs(h).map((j) => j.refund_id).sort()).toEqual(["rfnd_Part1", "rfnd_Part2"]);
  });
});

describe("refund email delivery", () => {
  it("sends one bilingual email with product, order reference, refund id and amount, and no download link", async () => {
    const h = await harness();
    await h.verify();
    await h.hook(h.refundEvent());
    expect(await h.runOutbox()).toMatchObject({ claimed: 1, sent: 1 });
    expect(h.mail.calls).toHaveLength(1);
    const m = h.mail.calls[0];
    expect(m).toMatchObject({ to: BUYER_EMAIL, from: "orders@mail.phixl.online", attachments: [] });
    expect(m.subject).toContain("परतावा");
    expect(m.subject).toContain("Refund Processed");
    expect(m.subject).toContain(REF);
    for (const body of [m.text, m.html]) {
      expect(body).toContain("SSC 2027");
      expect(body).toContain(REF);
      expect(body).toContain("rfnd_Full1");
      expect(body).toContain("₹99");
      expect(body).toContain("परतावा");
      expect(body).toContain("5 ते 7 कामकाजाच्या दिवसांत");
      expect(body).toContain("Your refund has been processed");
      expect(body).toContain("within 5 to 7 working days");
      expect(body).not.toContain("/v1/download/");
      expect(body).not.toContain(API);
    }
    expect(m.idempotencyKey).toBe("refund_confirmation:rfnd_Full1:0");
    expect(jobs(h)[0]).toMatchObject({ status: "sent", attachment_mode: null });
    expect(jobs(h)[0].provider_message_id).toBeTruthy();
  });

  it("works for an order that was already delivered, and the delivered order job and token state are untouched except the revoke", async () => {
    const h = await harness();
    await paidAndFulfilled(h);
    await h.hook(h.refundEvent());
    await h.runOutbox();
    expect(h.mail.calls).toHaveLength(2);
    const m = h.mail.calls[1];
    expect(m.text).toContain("rfnd_Full1");
    expect(m.text).toContain("download links for this order are now switched off");
    expect(jobs(h, "order_confirmation")[0].status).toBe("sent");
    expect(h.rows("SELECT revoked_reason FROM download_tokens")[0].revoked_reason).toBe("full_refund");
  });

  it("a partial refund email shows the partial amount and does not say that access is switched off", async () => {
    const h = await harness();
    await paidAndFulfilled(h);
    await h.hook(h.refundEvent(3000, "rfnd_Part1"));
    await h.runOutbox();
    const m = h.mail.calls[1];
    expect(m.text).toContain("₹30");
    expect(m.text).toContain("rfnd_Part1");
    expect(m.text).not.toContain("switched off");
    expect(m.text).not.toContain("बंद झाल्या");
  });

  it("retries after a provider outage with the same idempotency key, then sends", async () => {
    const h = await harness();
    await h.verify();
    await h.hook(h.refundEvent());
    h.mail.script.push("down");
    expect(await h.runOutbox()).toMatchObject({ retry: 1 });
    expect(jobs(h)[0]).toMatchObject({ status: "retry", last_error_code: "email_provider_server_error" });
    h.advance(61);
    expect(await h.runOutbox()).toMatchObject({ sent: 1 });
    expect(h.mail.calls.map((c) => c.idempotencyKey)).toEqual(["refund_confirmation:rfnd_Full1:0", "refund_confirmation:rfnd_Full1:0"]);
    expect(h.mail.delivered.size).toBe(1);
  });

  it("a timeout after the provider accepted the email does not deliver a second one on retry", async () => {
    const h = await harness();
    await h.verify();
    await h.hook(h.refundEvent());
    h.mail.script.push("timeout_after_accept");
    await h.runOutbox();
    h.advance(61);
    await h.runOutbox();
    expect(h.mail.delivered.size).toBe(1);
    expect(jobs(h)[0].status).toBe("sent");
  });

  it("a permanent provider rejection fails the job without touching the refund or the order; an operator requeue can resend", async () => {
    const h = await harness();
    await h.verify();
    await h.hook(h.refundEvent());
    h.mail.script.push("rejected");
    await h.runOutbox();
    const job = jobs(h)[0];
    expect(job.status).toBe("failed");
    expect(h.one("SELECT status FROM orders WHERE id='ord_1'").status).toBe("refunded");
    expect(h.count("refunds", "status='processed'")).toBe(1);
    // The order is refunded (not 'paid'), and the requeue still works for a refund job.
    const res = h.sqlite.prepare(REQUEUE_FAILED_JOB).run(job.id as string, new Date(h.clock.now).toISOString(), 0);
    expect(Number(res.changes)).toBe(1);
    expect(await h.runOutbox()).toMatchObject({ sent: 1 });
  });

  it("fails (not retried forever) when the refund row is missing", async () => {
    const h = await harness();
    await h.verify();
    await h.hook(h.refundEvent());
    h.sqlite.exec("PRAGMA foreign_keys = OFF; DELETE FROM refunds;");
    expect(await h.runOutbox()).toMatchObject({ failed: 1 });
    expect(jobs(h)[0].last_error_code).toBe("refund_missing");
    expect(h.mail.calls).toHaveLength(0);
  });

  it("the webhook response is not held up by the email, which is sent right after through the outbox nudge", async () => {
    const h = await harness();
    await h.verify();
    const ex = h.execCtx();
    const res = await h.hook(h.refundEvent(), { execCtx: ex.ctx });
    expect(res.status).toBe(200);
    await ex.settle();
    expect(h.mail.calls.filter((c) => c.subject.includes("Refund Processed"))).toHaveLength(1);
    expect(jobs(h)[0].status).toBe("sent");
  });

  it("never logs the customer's email address or the refund email body", async () => {
    const h = await harness();
    await h.verify();
    const spies = (["log", "warn", "error"] as const).map((k) => ({ k, calls: [] as string[] }));
    const originals = spies.map((s) => console[s.k]);
    spies.forEach((s) => {
      console[s.k] = (...a: unknown[]) => void s.calls.push(a.map(String).join(" "));
    });
    try {
      await h.hook(h.refundEvent());
      await h.runOutbox();
    } finally {
      spies.forEach((s, i) => (console[s.k] = originals[i]));
    }
    const logged = spies.flatMap((s) => s.calls).join("\n");
    expect(logged).not.toContain(BUYER_EMAIL);
    expect(logged).not.toContain("within 5 to 7 working days");
  });
});

describe("buildRefundEmail", () => {
  const base = { productName: "SSC 2027 Marathi Study Planner", orderReference: "PHX-ABC", refundId: "rfnd_X1", amountPaise: 9900, currency: "INR", fullRefund: true, supportEmail: "help@example.com" };

  it("lists the four fields with the exact labels", () => {
    const { text } = buildRefundEmail(base);
    for (const line of ["Product: SSC 2027 Marathi Study Planner", "Order Reference: PHX-ABC", "Refund ID: rfnd_X1", "Refunded Amount: ₹99"]) expect(text).toContain(line);
  });

  it("escapes HTML in values and links the support address", () => {
    const { html } = buildRefundEmail({ ...base, productName: "<script>alert(1)</script>", supportEmail: "help@example.com" });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain('<a href="mailto:help@example.com">help@example.com</a>');
  });

  it("omits the support sentence when no support address is configured", () => {
    const { text, html } = buildRefundEmail({ ...base, supportEmail: "" });
    expect(text).not.toContain("write to");
    expect(html).not.toContain("mailto:");
  });

  it("formats a non-rupee amount without the rupee sign", () => {
    expect(buildRefundEmail({ ...base, currency: "USD" }).text).toContain("99.00 USD");
  });
});

describe("migration 0007", () => {
  it("accepts the three job types, rejects others, and requires refund_id for a refund job", async () => {
    const h = await harness();
    const ins = (type: string, key: string, refund: string | null) =>
      h.sqlite
        .prepare("INSERT INTO fulfilment_jobs (id, order_id, job_type, job_key, refund_id, next_attempt_at, created_at, updated_at) VALUES (?, 'ord_1', ?, ?, ?, 'x', 'x', 'x')")
        .run(`j_${key}`, type, key, refund);
    expect(() => ins("operator_resend", "k1", null)).not.toThrow();
    expect(() => ins("refund_confirmation", "k2", "rfnd_1")).not.toThrow();
    expect(() => ins("refund_confirmation", "k3", null)).toThrow();
    expect(() => ins("something_else", "k4", null)).toThrow();
    expect(() => ins("refund_confirmation", "k2", "rfnd_1")).toThrow(); // duplicate job_key
    void PAY;
  });
});
