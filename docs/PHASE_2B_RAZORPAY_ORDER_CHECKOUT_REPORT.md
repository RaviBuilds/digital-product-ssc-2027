# Phase 2B report: Razorpay Test Mode order creation and checkout

Scope: server-side order creation and Razorpay Standard Checkout in Test Mode. The browser callback is recorded as **unverified**. No signature verification, no webhooks, no downloads, no live payments, no deployment. The completed OTP code (`otp.ts`, `email.ts`, `resendClient.ts`, `lib/otp.ts`) was not changed.

## Status at a glance

| Area | Status |
|---|---|
| `POST /v1/orders` (Worker) | Built. 39 new tests passing against real SQLite |
| `POST /v1/payments/callback` (Worker) | Built. Records an unverified claim, order becomes `pending`, never `paid` |
| Migration `0003_razorpay_orders.sql` | Applied to the Wrangler **local** D1. Row counts unchanged. Remote untouched |
| Checkout UI (Razorpay Standard Checkout) | Built. Lint, type-check and static build pass |
| **Actual Razorpay Test Mode run** | **Not run.** No Razorpay keys exist in `.dev.vars`. See section 8 |
| Git | Project is still not a Git repository. Nothing initialised or committed |

## 1. Files

| File | Change |
|---|---|
| `workers/commerce-api/src/orders.ts` | New. Order creation, idempotency, reconciliation, callback recording |
| `workers/commerce-api/src/razorpay.ts` | New. Orders API client: timeout, response validation, Test Mode guard |
| `workers/commerce-api/src/index.ts` | Two routes added, `POST /v1/orders` removed from the 501 stub list |
| `workers/commerce-api/src/schemas.ts` | `createOrderSchema`, `paymentCallbackSchema` added |
| `workers/commerce-api/migrations/0003_razorpay_orders.sql` | New, additive |
| `workers/commerce-api/test/orders.test.ts` | New, 39 tests |
| `packages/shared-types/src/index.ts` | `CreateOrderResponse`, `PaymentCallbackResponse` added |
| `lib/razorpay.ts` | New. Order call, script loader, checkout opener, callback forwarding |
| `app/checkout/page.tsx` | Payment flow wired in. OTP logic untouched |
| `app/payment-pending/page.tsx` | Now shows a "pending verification" state with the order reference |
| `.env.example`, `.dev.vars.example` | Razorpay guidance. Removed the unused `NEXT_PUBLIC_RAZORPAY_KEY_ID` line |

## 2. API endpoints

Errors use the existing body `{"error":{"code","message","details?"}}`.

### `POST /v1/orders`

Request (strict schema, unknown keys rejected, max 2 KB):

```json
{ "productSlug": "ssc-2027", "email": "buyer@example.com",
  "emailVerificationToken": "<from verify-otp>", "acceptedTerms": true,
  "idempotencyKey": "<16-64 chars, A-Za-z0-9_->" }
```

Because the schema is strict, `amount`, `price`, `currency` or `status` in the request are rejected with `invalid_request`. There is no way to send a price.

Success `200` (public data only):

```json
{ "orderReference": "PHX-...", "razorpayOrderId": "order_...", "keyId": "rzp_test_...",
  "amountPaise": 9900, "currency": "INR", "productName": "...", "email": "buyer@example.com" }
```

| Status | `error.code` | When |
|---|---|---|
| 400 | `invalid_request`, `invalid_json` | Schema failure (field names only are echoed) |
| 400 | `terms_not_accepted` | `acceptedTerms` is not `true`. The verification token is **not** consumed |
| 400 | `verification_invalid` | Unknown token, or token for another email or product |
| 409 | `verification_consumed` | Token already used by an order with a different key |
| 410 | `verification_expired` | Verified more than 30 minutes ago |
| 409 | `idempotency_conflict` | Key already belongs to a different verification or email |
| 409 | `order_not_payable` | The order already returned from payment. `details.orderReference` is included |
| 404 | `product_not_found` | Unknown or inactive product |
| 403 | `origin_not_permitted_for_product` | Production only |
| 429 | `rate_limited` | 20 order requests per IP per hour (D1, server-side) |
| 502 / 504 | `payment_provider_error` / `payment_provider_timeout` | Razorpay failed or did not answer. `details.retryable: true`. Retry with the same key |
| 500 | `server_misconfigured` | Secrets missing, mode is not `test`, or the key is not `rzp_test_...` |

### `POST /v1/payments/callback`

Request: `{ orderReference, razorpayOrderId, razorpayPaymentId, razorpaySignature }` (strict, format-checked: `PHX-` + 20 chars, `order_...`, `pay_...`, 64 hex).
Success `200`: `{ "received": true, "orderReference": "...", "verification": "pending" }`. It never says the payment succeeded.
Errors: `404 order_not_found` (same answer for an unknown reference and a mismatched Razorpay order id), `409 payment_conflict` (payment id already attached to another order), `429 rate_limited` (60 per IP per 15 minutes), plus the validation errors above.

## 3. Database changes

Inspected first. `orders` already had `order_reference`, `product_id`, `customer_email`, `amount_paise`, `currency`, `status`, `razorpay_order_id` (UNIQUE), `created_at`, `updated_at`, and `payments` already had `signature_verified`. Migration `0003` only adds what was missing:

| Addition | Why |
|---|---|
| `orders.idempotency_key` + unique partial index | One order per retry key |
| `orders.verification_id` + unique partial index | One order per consumed verification. This is the guard against two payable orders from one token |
| `orders.consent_accepted_at`, `orders.consent_policy_version` | Consent record, stamped by the server |
| `payments.callback_signature` | Keeps the unverified signature for Phase 2C |

Applied with `wrangler d1 migrations apply phixl-commerce --local` after copying `.wrangler/state` to `.wrangler/state-backup-phase2b-<timestamp>`. Counts before and after were identical: 1 product, 1 release, 2 assets, 0 orders, 0 payments, 2 verifications, price 9900. A test also runs 0001, 0002, inserts an order and a payment, applies 0003, and checks both survive. The remote database was not touched. No card number, CVV or UPI PIN is stored, and none ever reaches the Worker.

## 4. Razorpay order flow

1. Browser calls `POST /v1/orders` with email, verification token, `acceptedTerms`, and an idempotency key.
2. Worker validates the schema, the active product (D1), the origin (production), and consent. It hashes the token and loads the verification, which must match this product and email.
3. If an order already exists for the key or the verification, it resumes that order (section 5). Otherwise it checks the verification is verified, unconsumed, not invalidated, and less than 30 minutes old.
4. One D1 batch inserts the local order and marks the verification consumed. The amount is `products.price_paise` from D1. Currency is INR. Consent time is the server clock, and the policy version is the constant `POLICY_VERSION = "terms-refund-v1"` in `orders.ts`.
5. Worker calls Razorpay `POST /v1/orders` with `receipt = order reference` and notes containing only the reference and product slug (no email). It validates the response: id format, amount equals ours, currency INR, receipt equals ours.
6. The Razorpay order id is stored with a conditional update, and the public checkout data is returned.
7. The browser loads `https://checkout.razorpay.com/v1/checkout.js`, opens Razorpay's window with the public Key ID, order id, amount, currency, product name and the verified email (prefilled and read-only), and card or UPI entry happens only inside Razorpay's window.
8. On return, the browser forwards the callback to `POST /v1/payments/callback` (3 attempts on network failure) and navigates to `/payment-pending/?ref=...`. Order status becomes `pending`. Nothing is marked paid and no download is created.

## 5. Idempotency and reconciliation

| Risk | Protection | Test |
|---|---|---|
| Double click | Browser: synchronous lock plus a disabled button. Server: unique indexes. Two simultaneous requests give one local order, one Razorpay order, identical responses | yes |
| Browser retry | Same key returns the same order with no second Razorpay call | yes |
| Two keys for one token | One order is created, the other request gets `409` | yes |
| Duplicate token consumption | Order insert and `consumed_at` are one atomic batch. The insert only succeeds for an unconsumed verification | yes |
| Key reused with another verification or email | `409 idempotency_conflict` | yes |
| Razorpay timeout after it created the order | The local order is kept with `razorpay_order_id = NULL`. The retry first asks Razorpay for an order with this receipt (`GET /v1/orders?receipt=...`) and adopts it. No second order is created | yes |
| Razorpay timeout before creation | The retry creates the order once | yes |
| Reconciled order has a different amount | Not adopted. `502`, local order left for manual review | yes |

**Reconciliation strategy.** The local order is the durable anchor. Its reference is the Razorpay receipt, so any Razorpay order can be matched to a local order without relying on the lost response. Recovery happens on the customer's retry. The browser keeps the key in memory while the page is open, so the retry is the same click. If the page is reloaded, the customer verifies again and a new order is created. The old `created` order with no payment stays unpaid and harmless. Orders stuck with `razorpay_order_id IS NULL` can be found with `SELECT * FROM orders WHERE status='created' AND razorpay_order_id IS NULL`. A scheduled sweep that reconciles them is a Phase 2C item.

## 6. Checkout integration

"Continue to payment" is enabled only when the backend returned a verification token, the terms box is ticked, the product loaded (the API returns 404 for an inactive product), and no payment step is in progress. The server re-checks all of this independently.

- **Dismissal:** closing the window shows "You have not been charged" and re-enables the button. A retry uses the same key and returns the same order.
- **Failed attempt inside the window:** a notice is shown and Razorpay lets the customer retry there.
- **Network errors:** order creation has a 20 s timeout. A blocked or offline Razorpay script gives a retryable message. If the callback cannot be forwarded, the pending page tells the customer not to pay again and to contact support with the reference.
- **Expired or spent verification:** the page returns to the email step with a clear message.
- The key is refused in the browser unless it starts with `rzp_test_`.
- No "Payment Successful" state exists anywhere. The `/success` page is unchanged and unreachable from this flow.

## 7. Security

- **Test Mode only.** The Worker refuses to call Razorpay unless `RAZORPAY_MODE=test` and the key id matches `rzp_test_...` (tested, including `live`, empty mode and `rzp_live_` keys).
- **Secrets:** `RAZORPAY_KEY_SECRET` is read only in the Worker (`.dev.vars` locally, `wrangler secret put` in production). A scan of `out/` for secret names and key shapes found nothing. Only the public Key ID is returned, by the API.
- **Amount:** from D1 only. The request schema rejects any amount field. Razorpay's response is checked against it.
- **CORS is not authentication.** Origin checks are a browser guard. Real protection is the verification-token check, schema validation and server-side rate limits.
- **Logging:** only the failure kind, HTTP status, Razorpay error code and order reference are logged. A test confirms the key id, key secret, verification token, email and OTP secret never appear in logs.
- **Callback is a claim.** The signature is stored with `signature_verified = 0`. `order_not_payable` stops a returned order from reopening checkout. The browser cannot overwrite a later server status such as `paid` (tested).

## 8. Test results (actual)

| Command | Result |
|---|---|
| `npm run lint` | exit 0, no warnings |
| `npx tsc --noEmit -p workers/commerce-api` | exit 0 |
| `npm run test:worker` | 3 files, **95 tests passed** (8 product, 48 OTP, 39 new payment tests). The earlier 56 still pass |
| `npm run build` | `Compiled successfully`, `Finished TypeScript`, 11 static pages, exit 0 |
| `wrangler d1 migrations list --local` | `No migrations to apply!` |

New tests cover: correct server-side amount, rejection of browser amount, unknown and inactive product, wrong email and wrong product tokens, unknown and malformed tokens, expired token, already-consumed token, missing terms (token not burned), double click, concurrent keys, duplicate key, failed order creation, Razorpay API error, timeout before and after creation, invalid Razorpay response, live-mode refusal, log contents, the Razorpay client (auth header, validation, timeout, network error), and the callback cases.

**Actual Razorpay Test Mode results: none.** `.dev.vars` has `OTP_HASH_SECRET` and `RESEND_API_KEY` only. I did not receive Razorpay keys and did not ask for them in chat. All Razorpay behaviour above is verified against a fake client and a fake `fetch`, not against Razorpay's servers. The browser checkout window and a Test Mode card or UPI payment have **not** been exercised. Nothing here proves the real Razorpay request shape is accepted.

Not covered by automated tests: the React checkout page (the project has no frontend test runner, only lint, types and build) and behaviour on Cloudflare's real edge.

## 9. Failed cases and known limitations

- No test failed. The Razorpay-dependent paths are untested against the real service (above).
- A reloaded page loses the in-memory token and key. The customer verifies again and gets a new order. The old unpaid order remains.
- The callback endpoint is unauthenticated by design, so anyone who knows an order reference and its Razorpay order id could attach a fake payment id and move the order to `pending`. `pending` unlocks nothing, but Phase 2C must treat every `payments` row with `signature_verified = 0` as a claim and must fetch the payment from Razorpay.
- `POLICY_VERSION` is a placeholder constant. The terms and refund pages are still draft placeholders. Bump it whenever the owner publishes final text.
- Rate-limit numbers (20 orders per hour, 60 callbacks per 15 minutes) are my defaults.

## 10. Owner steps to run it in Test Mode

```powershell
# 1. Razorpay dashboard, Test Mode: generate a key pair. Edit the ignored file yourself; do not paste keys in chat.
notepad E:\phixl-digital-store\workers\commerce-api\.dev.vars
#    add:  RAZORPAY_KEY_ID=rzp_test_...
#          RAZORPAY_KEY_SECRET=<test secret>
# 2. Restart the Worker so it loads the file
cd E:\phixl-digital-store\workers\commerce-api; npx wrangler dev
# 3. Frontend
cd E:\phixl-digital-store; npm run dev
# 4. Verify an email in /checkout, tick the terms, press Continue to payment, and pay with a Razorpay test card or UPI test ID
```

Production deployment is not part of this phase. Do not run `wrangler secret put` for Razorpay or `d1 migrations apply --remote` yet.

## 11. Remaining Phase 2C requirements

1. `POST /v1/payments/verify`: HMAC-SHA256 of `order_id|payment_id` with the key secret, compared in constant time, then fetch the payment from Razorpay and check status `captured`, amount, currency and order id.
2. Webhook `POST /v1/webhooks/razorpay` with `RAZORPAY_WEBHOOK_SECRET`, signature check, and idempotency through `webhook_events`.
3. Move the order to `paid`, set `payments.signature_verified`, and make a single transition so a duplicate callback and webhook cannot fulfil twice.
4. Order status endpoint, success page, download tokens, confirmation email.
5. A reconciliation sweep for orders with `razorpay_order_id IS NULL` and for `pending` orders whose callback never arrived.
6. Final Terms and Refund Policy text, then bump `POLICY_VERSION`.
