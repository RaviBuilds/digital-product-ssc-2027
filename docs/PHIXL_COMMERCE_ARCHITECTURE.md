# PHIXL Commerce Architecture

## Goals
One reusable commerce system for several digital products. Each product has its own subdomain, landing page, price, assets and order attribution. All products share one backend, one Razorpay merchant account and one payment integration.

## Domains
| Host | Purpose |
|---|---|
| `ssc.phixl.online` | Product site for slug `ssc-2027` (first product) |
| `ebook.phixl.online`, `marathi.phixl.online` | Future product sites (not registered yet) |
| `api.phixl.online` | Shared commerce Worker |
| `mail.phixl.online` | Resend sending domain (`orders@mail.phixl.online`) |
| `phixl.online` | **Reserved.** Hosts a separate photo-restoration app. Never modify this app or its DNS records. |

Only add new records for the subdomains above. `validateCatalog()` rejects any product whose domain is the root or the API host.

## Components
```
Browser (ssc.phixl.online, Cloudflare Pages, static Next.js export)
   |  HTTPS + CORS (registered product origins only)
   v
Cloudflare Worker  api.phixl.online   (workers/commerce-api)
   |-- D1  binding DB     orders, payments, OTPs, tokens, webhooks, email logs
   |-- R2  binding FILES  private bucket phixl-digital-products
   |-- Razorpay API / webhooks
   `-- Resend API
```
- The frontend holds only public config: `NEXT_PUBLIC_PRODUCT_SLUG`, `NEXT_PUBLIC_API_BASE_URL`, optionally the public Razorpay key id.
- The payment backend is **not** inside any Pages project.
- No database access, API secret or R2 credential exists in frontend code.
- `output: "export"` is used, so no Next.js server runtime is needed. vinext or other beta runtimes are not used. Adopting one would first require a documented reason.

## Catalogue
`packages/product-catalog` is the single source of truth. Fields: id, slug, domain, name, description, price in paise, currency, active, current release, landing config, assets, email config, SEO. The Worker imports it to validate product, price and permitted origin. `scripts/seed-products.mjs` generates D1 seed SQL from it.

R2 keys are derived server-side as `products/<slug>/<release>/<file>` (for example `products/ssc-2027/v1.1/planner-a4.pdf`). They are not in the public product response or the frontend bundle.

## Payment pipeline (Phase 2)
1. Buyer verifies email by OTP: 6 digits, 10-minute expiry, max 5 attempts, rate limited per email and IP, only a keyed hash stored, OTP never logged or returned.
2. `POST /v1/orders` requires a valid, unexpired verification record. The Worker looks the product up by slug, checks the request origin against the product's domain, takes the amount from the catalogue and creates the Razorpay order. The order row stores product id and slug. Any amount sent by the browser is ignored.
3. Frontend opens Razorpay Standard Checkout with the returned order id and public key id, prefilled with the verified email.
4. Checkout returns payment id, order id and signature. The frontend posts them to `POST /v1/payments/verify`.
5. The Worker verifies the HMAC signature with the key secret, then fetches the payment from Razorpay and checks status `captured`, amount, currency and order id.
6. Only then the order becomes `paid`. In the same D1 batch (Phase 2D) one `fulfilment_jobs` row is inserted. A job worker then creates the order's one download token (only a keyed hash stored, expiring, download-limited) and sends the confirmation email. See `docs/PHASE_2D_FULFILMENT_REPORT.md`.
7. `POST /v1/webhooks/razorpay` verifies the signature against the **raw body** using a separate webhook secret. Events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`. Each event is stored once (unique provider event id), so replays and out-of-order events never fulfil twice.
8. The browser success callback is never proof of payment. `/success` calls `GET /v1/orders/:ref/status` with a short-lived capability token (the order reference alone never authorises). If the payment is not captured it shows a pending state and polls again at a controlled interval until the status is terminal.

## Delivery
`GET /v1/download/:token/:assetSlug` hashes the token and re-checks, on every request, that the order is paid, the payment captured and not refunded, the token unrevoked, unexpired and under its limit FOR THAT ASSET (each asset has its own counter, default 10), the release is published and matches the order, and the asset belongs to the order's pinned release. The Worker streams the object from the private R2 bucket (`FILES`); no R2 URL, key or credential is ever exposed. Reissue (operator command) revokes the token and the next outbox run creates a new one.

## Email
Resend, from `orders@mail.phixl.online`, reply-to `write2ravi14@gmail.com`. Fulfilment email is driven by the `fulfilment_jobs` outbox (Phase 2D): a conditional claim with a lease, retries with configurable exponential backoff, a maximum attempt count and the provider's Idempotency-Key, so an email outage never loses a purchase or removes download access. One automatic confirmation per order is enforced by a unique index. (`email_delivery_logs` is still used by the OTP flow.) The confirmation email is written in simple Marathi with familiar English labels and never contains an OTP. No marketing mail without consent.

## Endpoints
| Method | Path | Responsibility | Phase 1 |
|---|---|---|---|
| GET | `/v1/products/:slug` | Public product data | Implemented |
| POST | `/v1/email/send-otp` | Send OTP | 501 |
| POST | `/v1/email/verify-otp` | Verify OTP | 501 |
| POST | `/v1/orders` | Create order | 501 |
| POST | `/v1/payments/verify` | Verify signature and status | Implemented in Phase 2C |
| POST | `/v1/webhooks/razorpay` | Webhook backup and reconciliation | Implemented in Phase 2C (raw-body HMAC, event dedupe) |
| GET | `/v1/download/:token/:assetSlug` | Stream asset from private R2 | Implemented in Phase 2D |
| GET | `/v1/orders/:orderReference/status` | Verified order status (bearer capability token) | Implemented in Phase 2D |

All inputs are validated with schemas. Errors share the shape `{ "error": { "code", "message" } }`. CORS allows only registered product domains. OTP, checkout and download routes are rate limited.

## Secrets
Names: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RESEND_API_KEY`, `OTP_HASH_SECRET`, `DOWNLOAD_TOKEN_SECRET`. Never commit `.dev.vars`. Never paste secrets in chat or source files. Add them in your own terminal:
```
cd workers/commerce-api
npx wrangler secret put RAZORPAY_KEY_ID
npx wrangler secret put RAZORPAY_KEY_SECRET
npx wrangler secret put RAZORPAY_WEBHOOK_SECRET
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put OTP_HASH_SECRET
npx wrangler secret put DOWNLOAD_TOKEN_SECRET
```
Wrangler prompts for each value. Generate the two random secrets with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

## Adding a product
1. Add a record to `packages/product-catalog/src/index.ts` (slug, subdomain, price, assets).
2. Run `npm run seed:sql` and apply the SQL to D1.
3. Upload the product's files to R2 under `products/<slug>/<release>/`.
4. Create a Pages project from the same repo with `NEXT_PUBLIC_PRODUCT_SLUG=<slug>` and attach the subdomain.

## Staging (Phase 2D.1)
A separate Worker (`phixl-commerce-api-staging`), D1 (`phixl-commerce-staging`) and private bucket (`phixl-digital-products-staging`) with Test Mode keys only and a Worker-enforced recipient allowlist (`STAGING_EMAIL_ALLOWLIST`). The harmless fixture product `fixture-planner` exists only in `packages/product-catalog/src/staging.ts`, outside `PRODUCTS`. See `docs/STAGING_RESOURCE_INVENTORY.md`.

## Going live
Use Razorpay Test Mode first. Do not enable live keys until the full test suite passes.
