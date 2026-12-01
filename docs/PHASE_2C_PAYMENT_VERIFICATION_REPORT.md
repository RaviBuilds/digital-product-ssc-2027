# Phase 2C report: payment verification, webhooks and order reconciliation

Scope: Razorpay Test Mode only. Phases 2A and 2B were not rebuilt. No Live Mode, no PDF upload, no download token, no fulfilment email, no deployment.

## 1. Result in one paragraph

The Worker now confirms a payment in three independent ways, and they all end in the same atomic, idempotent database transition: the browser's checkout signature plus an authenticated Razorpay fetch (`POST /v1/payments/verify`), a signed Razorpay webhook (`POST /v1/webhooks/razorpay`), and a server-side reconciliation job. The owner's existing ₹99 Test Mode payment was recovered into the local D1 with the explicit `--apply` CLI step. It is now `paid` locally, after the signature, the gateway payment and the gateway order all matched. **A real signed Razorpay webhook has not been delivered or processed yet.** The webhook is covered by signed synthetic requests in tests only.

## 2. State of the existing ₹99 test transaction

| | Before Phase 2C | After the `--apply` check |
|---|---|---|
| Local order `PHX-R1HD35DZZSFDEBB70YYT` | `pending`, `paid_at` null | `paid`, `paid_at` 2026-11-26T13:56:52.084Z (server clock) |
| Local payment `pay_U4opHO2JxDjbuk` | `callback_received`, `signature_verified` 0, method and `captured_at` empty | `captured`, `signature_verified` 1, method `card`, `captured_at` 2026-11-26T13:22:31Z (gateway), `confirmed_via` `reconciliation` |
| Razorpay payment | `captured`, card, ₹99 | unchanged (read only) |
| Razorpay order `order_U4ojKb5zU0JZuf` | `paid`, amount_paid 9900, amount_due 0 | unchanged (read only) |
| Download tokens / fulfilment emails | 0 / 0 | 0 / 0 |

How it was reached: the dry run passed first (stored checkout signature valid for `order_U4ojKb5zU0JZuf|pay_U4opHO2JxDjbuk`; payment id, order ids, receipt, amount 9900, INR and both statuses matched). Then migration `0004` was applied locally, then `--apply` ran once. A second `--apply` reported "already reconciled" and changed nothing. All original purchase, amount and consent fields are unchanged. Backups: `workers/commerce-api/.wrangler/state-backup-phase2c-20261126192555/` (whole local state, before the migration) and a `.pre-reconcile-...bak` copy of the database file (before the transition).

Letter O versus digit 0: the receipt compare is exact and case-sensitive. A reference with a letter O in place of the zero is not found locally, and a gateway receipt with a letter O is rejected as `receipt_mismatch` (tested).

## 3. Signature verification design (`POST /v1/payments/verify`)

Request: `orderReference`, `razorpayPaymentId`, `razorpaySignature`. `razorpayOrderId` is optional and only a consistency check. Extra fields are rejected.

1. Rate limit (30 per 15 minutes per client IP hash). Look up the local order. It must have a stored Razorpay order id.
2. If the browser sent an order id and it differs from the stored one: 409. The browser's id is never used as the authority.
3. `HMAC-SHA256(RAZORPAY_KEY_SECRET, stored_razorpay_order_id + "|" + razorpay_payment_id)` must equal the signature. The comparison is WebCrypto `verify()` (constant time). A missing signature fails schema validation. Wrong length, non-hex or upper-case input returns false before any comparison.
4. The payment id must not belong to another order, and an order already paid by a different payment is refused.
5. Persist "signature verified, order still pending" before calling the gateway. A gateway outage then leaves the order pending with the fact recorded.
6. Call the Razorpay API (section 4). Only after every check passes does section 5 run.

A valid signature alone never marks anything paid. The key secret, the signature and API credentials are never logged or returned (tested by scanning responses and console output).

## 4. Payment API checks

After the signature passes, the existing Razorpay client (same 10 second timeout and error classes) makes authenticated `GET /payments/:id` and `GET /orders/:id`. Responses are schema-validated. The shared rule `evaluateGatewayCapture` requires all of:

- payment id equals the expected id; payment `order_id` and order `id` equal the stored Razorpay order id
- order `receipt` equals the local order reference (exact)
- payment amount and order amount equal the local amount in paise; currency INR everywhere
- payment status exactly `captured` and `captured` true; not refunded (status or `amount_refunded >= amount`)
- order status `paid`, `amount_paid` equals the local amount, `amount_due` is 0

Outcomes: `authorized` or any non-captured state returns HTTP 202 `pending` and leaves the order pending. `failed` records a failed payment, returns 402 and leaves the order pending. Any mismatch returns 409 and changes nothing. Timeout, network error, 429 or Razorpay 5xx returns 503 with `Retry-After: 30` and `retryable: true`. A Razorpay 4xx returns 502 with `retryable: false`. Live mode or a live key is refused before any request.

## 5. State transition rules

All transitions are conditional `UPDATE` statements run in one D1 batch (one transaction). The Worker, the webhook, the reconciler and the CLI all use the same statements from `src/paymentCore.ts`.

| Event | Payment | Order |
|---|---|---|
| Capture confirmed | `callback_received`, `authorized`, `created` or `failed` -> `captured`. `captured_at` and method from the gateway. Never touches `captured`, `partially_refunded` or `refunded`. A second captured payment for the same order is refused. | `created` or `pending` -> `paid`, only if a captured payment with the same id, amount and currency exists. `paid_at` is the server clock and is never overwritten. |
| Failure | open states or `failed` -> `failed`. **Never downgrades** `captured` or refunded states. | unchanged (the customer can retry on the same Razorpay order) |
| Partial refund | -> `partially_refunded`, total recomputed from the `refunds` table | stays `paid` (not treated as a full refund) |
| Full refund | -> `refunded` | -> `refunded` |
| Repeated verification | no-op | no-op, no second transition, gateway not called again |

`failed -> captured` is allowed on purpose: Razorpay documents a `payment.failed` followed by `payment.captured` for the same payment (UPI retries). A refunded order is never reopened by a late capture. Order status `failed` is not used; failed payments keep the order `pending`.

## 6. Webhook verification (`POST /v1/webhooks/razorpay`)

1. `RAZORPAY_WEBHOOK_SECRET` must exist and must differ from `RAZORPAY_KEY_SECRET`, otherwise 500 (the key secret is never a fallback). `RAZORPAY_MODE` must be `test`.
2. The raw body bytes are read once (256 KB cap). `X-Razorpay-Signature` must equal `HMAC-SHA256(webhook secret, raw bytes)`, constant time. The body is not decoded, parsed or re-serialised before this check. Missing signature: 400. Invalid: 401. Nothing is written before it passes.
3. Then the event id header, the JSON envelope and the event are handled.

Events and payload shapes were checked against the current Razorpay docs (payments, orders and refunds webhook pages, and the validation page) before writing each handler:

| Event | Payload used | Extra checks |
|---|---|---|
| `payment.captured` | `payload.payment.entity` | status `captured` and `captured` true; amount and currency equal the local order; not refunded; known order by `order_id`; payment id not attached elsewhere; no other captured payment for the order |
| `order.paid` | `payment.entity` and `order.entity` | the above, plus order id, receipt equal to the local reference, status `paid`, `amount_paid` equal, `amount_due` 0 |
| `payment.failed` | `payment.entity` | never applied to a captured or refunded payment |
| `refund.processed` | `refund.entity` and `payment.entity` | refund status `processed`, refund belongs to that payment, amount not larger than the order |

Other events (for example `payment.authorized`) are recorded as `ignored` and acknowledged.

## 7. Event deduplication and durability

- `webhook_events` (existing table) has `UNIQUE (provider, provider_event_id)`. The id comes from `X-Razorpay-Event-Id`.
- The business change and the `processed` mark are one D1 batch. If it fails, the event is marked `failed` (best effort) and the response is 500, so Razorpay redelivers. A 2xx is returned only after that batch committed, or after a verified event was durably recorded as `ignored`. If the event row itself cannot be written, the response is 500.
- A redelivery of a `processed` or `ignored` event is acknowledged as a duplicate and does nothing. A `received` or `failed` event is processed again.
- Concurrent duplicates: statements are idempotent and monotonic, so four simultaneous deliveries of one event produce one event row, one payment row and one transition (tested).
- Out of order: `payment.failed` after `payment.captured` is ignored; `order.paid` after `payment.captured` is a no-op; a capture after a full refund is ignored; a refund before the capture creates the payment row, and the later capture still pays the order.
- Retention is minimal. `webhook_events` stores the event id, type, a SHA-256 of the body, a status and a short reason code. The payload, which carries the customer's email and phone, is never stored or logged (tested).

## 8. Reconciliation service

`reconcilePendingOrders` finds orders in `pending` with a Razorpay order id and a payment in `callback_received` or `authorized`, older than 2 minutes, at most 20 per run. It fetches the payment and order, applies the same evaluation and the same transition, and requires the stored browser signature to verify if one is stored. It reads only this account's records through the Worker's own Test Mode credentials.

It has **no HTTP route**. It runs from the Worker `scheduled` handler (Cron Trigger). Probes of `/v1/reconcile`, `/v1/admin/reconcile` and `/v1/payments/reconcile` return 404 (tested). The cron line in `wrangler.toml` is commented out, so nothing runs on a schedule until staging is configured.

## 9. Database changes

Migration `0004_payment_verification.sql`, additive only. Earlier migrations were not edited and no row was rewritten.

- `payments.amount_refunded_paise INTEGER NOT NULL DEFAULT 0`
- `payments.confirmed_via` (`checkout_verify`, `webhook`, `reconciliation`). `signature_verified` still means the checkout signature only, so a webhook-confirmed payment has `signature_verified = 0`. Phase 2D must decide eligibility from `orders.status = 'paid'` and payment status, not from that flag.
- New table `refunds` (unique `razorpay_refund_id`, amount, currency, status) and indexes.
- `webhook_events` needed no change.

Tested on a copy of the 0001-0003 schema with rows (rows unchanged afterwards), on a fresh database from zero (all four migrations apply), and on the real local database (`1 order, 1 payment` kept).

## 10. CLI reconciliation instructions

```
npm run reconcile:test-payment -- --order-reference PHX-R1HD35DZZSFDEBB70YYT            # dry run, read-only
npm run reconcile:test-payment -- --order-reference PHX-R1HD35DZZSFDEBB70YYT --apply    # local transition
```

- Dry run opens the local database read-only, verifies the stored checkout signature, makes two authenticated GETs, prints a field-by-field comparison and a redacted report (no secrets, signatures or email). Exit 0 means every check passed.
- `--apply` copies the database file, then runs the shared atomic statements in one transaction. It refuses (exit 1, no change) if the payment is not captured, the signature is invalid, the order id or receipt differs, amount or currency differ, the payment is refunded, the payment is attached to another order, or there is not exactly one local payment.
- Local D1 under `.wrangler/state` only (no remote option, unknown flags exit 2). A key that is not `rzp_test_` is refused before any request. Only GET requests are possible.

## 11. Test results

| Check | Result |
|---|---|
| Worker typecheck (`tsc --noEmit`) | pass |
| Full Worker suite (`vitest run`) | 194 passed, 0 failed (39 orders, 48 OTP, 8 products, 99 new Phase 2C) |
| Frontend lint (`eslint`) | pass |
| Static build (`next build`) | pass, 9 static routes |
| `npm run check:api` against the running local Worker | pass (real email delivery step skipped, as before) |
| Local API checks against the running dev Worker | bad signature 400, missing signature 400, valid signature on the reconciled order 200 idempotent, letter-O reference 404, webhook 500 `server_misconfigured` (no webhook secret locally), `/v1/reconcile` 404, downloads still 501 |
| D1 migrations | fresh database from zero and the existing local database both pass |
| Existing transaction dry run, then `--apply`, then repeat | dry run passed, apply succeeded, repeat reported already reconciled |

The new tests cover: valid, invalid, missing, malformed, wrong-order and wrong-payment signatures; replay; timing-safe comparison inputs; captured, authorized-only, failed, amount, currency, order-id, receipt, refund, timeout and 5xx gateway cases; webhook valid, invalid, modified and missing signatures; duplicate and concurrent duplicate event ids; out-of-order `payment.failed`; `order.paid` after `payment.captured`; partial and full refunds; database failure with a successful redelivery; no tokens and no fulfilment emails in any flow.

Two deliberate code breaks confirmed the tests have teeth: removing the receipt check failed 6 tests, and removing the "failure cannot overwrite a captured payment" guard in the SQL failed 1 test. The first attempt at the second break survived, because the handler's own pre-check hid it. That exposed a gap, so the SQL statements now also have direct tests that skip the pre-checks.

## 12. Not verified, and decisions you should know about

- **Real webhook delivery is not verified.** No signed webhook has been received from Razorpay. `RAZORPAY_WEBHOOK_SECRET` is not in the local `.dev.vars`, so the local Worker answers webhooks with 500 until it is added.
- **The checkout page does not call `/v1/payments/verify` yet.** The frontend was not changed (Phases 2A/2B not rebuilt). A new payment today is settled only by the webhook or by reconciliation, not by the success page. Wiring it is Phase 2D step 1.
- **`captured_at` is the best gateway time available.** Razorpay's payment entity has no capture timestamp. The value is the payment's `created_at` (verify, reconciliation) or the event time (webhook).
- **Webhook payloads are snapshots.** A `payment.captured` that arrives after a refund we have not heard about yet can mark the order paid until the refund event arrives. This is harmless while nothing is released. Phase 2D must re-check refund state before each release.
- **A partial refund leaves the order `paid`.** Whether a partial refund should revoke access is a policy decision for Phase 2D.
- Rate limits: verify 30 per 15 minutes per client. The webhook has none, because the signature check is the gate and runs before any write.
- No remote database exists yet: `wrangler.toml` still has the placeholder `database_id`. Migration `0004` has not been applied to any remote database.

## 13. Remaining deployment and staging steps (nothing here was done)

1. Create an isolated staging D1: `npx wrangler d1 create phixl-commerce-staging`. Add an `[env.staging]` block to `wrangler.toml` with its own `database_id`, a staging R2 bucket and `RAZORPAY_MODE = "test"`. Do not point it at a production database.
2. `npx wrangler d1 migrations apply DB --env staging --remote`, then seed products.
3. Set staging secrets in your own terminal (`wrangler secret put <NAME> --env staging`): `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (Test Mode), `OTP_HASH_SECRET`, `RESEND_API_KEY`, and a new `RAZORPAY_WEBHOOK_SECRET`. Generate the webhook secret as a random value that is **different from the key secret** (for example `openssl rand -hex 32`).
4. Deploy the staging Worker. For local webhook testing instead, put the same secret in `.dev.vars` and run a secure tunnel (for example `cloudflared tunnel --url http://localhost:8787`).
5. In the Razorpay Dashboard, in Test Mode: Settings, Webhooks, Add new webhook. URL `https://<staging host or tunnel>/v1/webhooks/razorpay` (HTTPS only; never register localhost). Paste the secret. Select `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`.
6. Send a test event from the dashboard (or make a Test Mode payment). Check delivery logs in the dashboard, `npx wrangler tail --env staging`, and `webhook_events` in the staging database (`processed`, `ignored` or `failed` with a reason).
7. Test duplicate delivery by resending the same event from the dashboard. Expect HTTP 200 with `"duplicate": true` and no second change.
8. Only then enable the Cron Trigger by uncommenting `[triggers]` in the staging environment.

Do not claim webhook delivery passes until step 6 has actually shown a processed event.

## 14. Phase 2D: secure PDF delivery and fulfilment, exact next steps

1. **Frontend:** after Checkout succeeds, post the callback and then `POST /v1/payments/verify`. On 202 or 503 show "confirming" and poll. Never show success from the browser callback alone.
2. **`GET /v1/orders/:ref/status`:** read-only status for the success page (currently 501).
3. **Fulfilment step, idempotent:** one function that runs after a paid transition (called from verify, webhook and reconciliation). It runs only when `orders.status = 'paid'`, the payment is `captured` and not fully refunded. It creates one download token (256-bit random, only its HMAC stored with `DOWNLOAD_TOKEN_SECRET`, expiry and max downloads from the existing variables) and one `order_confirmation` row in `email_delivery_logs`. The existing unique index already allows one confirmation per order. Add a unique rule for one active token per order.
4. **Email sender:** a scheduled outbox worker that sends `pending` and `failed` rows through Resend with backoff.
5. **PDFs:** upload the planner PDFs to a **staging** R2 bucket first, insert `product_assets` and `product_releases` rows, then promote to the production bucket.
6. **`GET /v1/download/:token/:assetSlug`:** hash the token, check expiry, count and revocation, re-check that the order is paid and the payment is not refunded, check the asset belongs to the order's product, increment `download_count` atomically, stream from R2.
7. **Refunds:** on a full refund, revoke the order's tokens in the same batch as the refund transition. Decide the partial refund policy.
8. **Tests:** double verification and webhook plus verify racing must create one token and one email; a refunded order must not download; a failed email must retry without a second token.
