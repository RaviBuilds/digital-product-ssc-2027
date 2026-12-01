# Phase 2A report: email OTP verification

Scope: customer email OTP verification before payment. No Razorpay, no orders, no PDF upload, no production deploy, no product activation, no user accounts or passwords. Phase 1 and 1.5 work was not redone.

## Status at a glance

| Area | Status |
|---|---|
| Worker endpoints `send-otp` and `verify-otp` | Built, 35 new unit tests passing |
| Schema (migration `0002`) | Applied to Wrangler local D1, data preserved |
| Checkout UI | Built, lint and static build pass |
| Live end-to-end check against the running local Worker | **Not run.** The Worker must be restarted to load `.dev.vars` (see Blockers) |
| Real email delivery through Resend | **Not tested. Not passed.** No `RESEND_API_KEY` in `.dev.vars` and the sender domain's verification is unknown (see Blockers) |
| Git | Project is still **not a Git repository**. Nothing initialised, staged or committed |

## 1. Architecture

```
Browser (checkout)            Worker (api)                         D1                    Resend
  | POST /v1/email/send-otp     |                                    |                      |
  |---------------------------->| schema -> product active? ->       |                      |
  |                             | IP limit -> email limit -> cooldown|<-- rate_limit_events |
  |                             | generate OTP (CSPRNG)              |                      |
  |                             | send email ------------------------------------------------>|
  |                             |   rejected? -> no OTP stored, 502, cooldown released         |
  |                             | batch: invalidate old OTPs + store HMAC of new OTP --------->| email_verifications
  |<----- { ok, expiresIn, resendAfter }  (never the code)                                     |
  | POST /v1/email/verify-otp   |                                    |                      |
  |---------------------------->| schema -> IP limit -> find active OTP for (product,email)    |
  |                             | atomic attempts+1 -> constant-time HMAC compare             |
  |                             | atomic verified_at + token hash                             |
  |<----- { verified, verificationToken, expiresIn }                                           |
```

Key properties:

- **Server-side enforcement.** Every limit and check runs in the Worker against D1. The frontend countdown and disabled buttons are convenience only. CORS only controls which browser origins may read responses and is not treated as authentication.
- **No plaintext OTP anywhere durable.** The code exists in memory and in the email. D1 stores `HMAC-SHA256(OTP_HASH_SECRET, "otp:<productId>:<email>:<code>")`, so a hash is bound to the product and email. A test scans every cell of every table to confirm the code is absent. It is not returned in JSON and not logged (a test asserts this against all `console.*` output).
- **Verification token.** On success the API returns a random 256-bit token. D1 stores only `HMAC(secret, "vtoken:" + token)`. Phase 2B order creation must call `consumeVerification()` (`src/otp.ts`) which atomically sets `consumed_at` once, only for the same product and email, and only within 30 minutes of verification. A frontend "verified" flag is never consulted. The function is built and tested but not yet wired to any route, because orders are Phase 2B.
- **Email privacy.** `send-otp` returns the identical body for any email. It does not say whether the email has bought or been seen before.
- **Client IP.** Taken only from `CF-Connecting-IP`. `X-Forwarded-For` and `X-Real-IP` are ignored (tested). Outside production a missing header falls back to `127.0.0.1` because `wrangler dev` does not set it. In production a missing header returns 400. The IP is stored only as `HMAC(secret, "ip:<ip>")` (tested: the raw IP appears in no table).

## 2. Database changes

Inspected the existing `email_verifications` table first. It already had `otp_hash`, `attempts`, `max_attempts`, `expires_at`, `verified_at`, `consumed_at`, `request_ip_hash`, plus lookup indexes. `0001_init.sql` was not edited. It was insufficient in three ways, so `migrations/0002_email_otp.sql` adds:

| Addition | Why |
|---|---|
| `email_verifications.invalidated_at` | Marks an OTP superseded, expired or locked. `consumed_at` keeps its meaning "used by an order" |
| `email_verifications.verification_token_hash` (+ unique partial index) | Server-side proof of verification for Phase 2B |
| table `rate_limit_events(id, bucket, key_hash, created_at)` + indexes | Per-IP and per-email limits, including attempts that never produce an OTP |

Applied with `npx wrangler d1 migrations apply phixl-commerce --local`. Before and after: 1 product, 1 release, 2 assets, 0 orders, price 9900. Local D1 was not reset. `migrations list` afterwards: `No migrations to apply!`. The remote database was not touched.

## 3. Endpoints

Shared error body for every failure: `{"error":{"code","message","details?"}}`.

### `POST /v1/email/send-otp`

Request (strict schema, unknown keys rejected, max body 2 KB): `{ "productSlug": "ssc-2027", "email": "buyer@example.com" }`. The email is trimmed, lower-cased, max 254 characters.

Success `200`: `{ "ok": true, "expiresInSeconds": 600, "resendAfterSeconds": 60 }`

| Status | `error.code` | When |
|---|---|---|
| 400 | `invalid_json`, `invalid_request` | Bad JSON or schema failure. `details.fields` lists field names only, never values |
| 400 | `client_ip_unavailable` | Production request without `CF-Connecting-IP` |
| 403 | `origin_not_allowed`, `origin_not_permitted_for_product` | Unregistered origin, or another product's origin in production |
| 404 | `product_not_found` | Unknown or inactive product |
| 413 | `payload_too_large` | Body over 2 KB |
| 429 | `otp_cooldown` | Resend within 60 s. `Retry-After` header and `details.retryAfterSeconds` |
| 429 | `rate_limited` | Per-email or per-IP hourly limit. Same retry fields |
| 502 | `email_delivery_failed` | Resend rejected or was unreachable. "We could not send the verification email. Please try again." |
| 500 | `server_misconfigured` | `OTP_HASH_SECRET` missing. Fails closed |

### `POST /v1/email/verify-otp`

Request: `{ "productSlug", "email", "otp": "123456" }` (`otp` must be exactly six digits, a string).

Success `200`: `{ "verified": true, "verificationToken": "<random>", "expiresInSeconds": 1800 }`

| Status | `error.code` | When |
|---|---|---|
| 400 | `otp_invalid` | Wrong code, no active code, wrong product or email, already used. `details.attemptsRemaining` when known |
| 410 | `otp_expired` | Past 10 minutes. The record is invalidated |
| 429 | `otp_attempts_exceeded` | Fifth wrong attempt, or later attempts. The OTP is locked even if the right code follows |
| 429 | `rate_limited` | Too many verification attempts from this IP |
| 400/403/404/413/500 | as above | Same validation, origin, product and secret checks |

## 4. OTP lifecycle

1. **Issue.** Six digits from `crypto.getRandomValues` with rejection sampling (no modulo bias), valid 10 minutes (`OTP_TTL_MINUTES`), at most 5 attempts (`OTP_MAX_ATTEMPTS`). Both are read from Worker vars and clamped.
2. **Send first, store second.** The email goes out before anything is stored. If Resend rejects, no OTP row exists, the failure is logged (status only) in `email_delivery_logs`, the cooldown slot is released, and a still-valid earlier OTP stays valid.
3. **Supersede.** On success one D1 batch marks all older active OTPs for the same product and email `invalidated_at` and inserts the new row. Only the newest code works.
4. **Verify.** `attempts` is incremented by a conditional `UPDATE ... WHERE attempts < max_attempts AND active AND not expired ... RETURNING`, so simultaneous guesses cannot exceed the limit. The hash comparison uses WebCrypto `verify` (constant time). `verified_at` is set by a conditional `UPDATE ... WHERE verified_at IS NULL`, so of two simultaneous correct submissions exactly one succeeds.
5. **Consume.** Phase 2B order creation calls `consumeVerification()`. It succeeds once.

Active means `verified_at`, `consumed_at` and `invalidated_at` are all NULL.

## 5. Rate limits (all enforced in the Worker)

| Limit | Value | Mechanism |
|---|---|---|
| Resend cooldown per email+product | 60 s | `rate_limit_events` bucket `otp_cooldown`, one slot |
| Sends per email+product | 5 per hour | bucket `otp_send_email`, key is an HMAC |
| Sends per IP | 20 per hour | bucket `otp_send_ip`, key is an HMAC |
| Verification attempts per OTP | 5 | `email_verifications.attempts` |
| Verification attempts per IP | 30 per 15 min | bucket `otp_verify_ip` |
| Expired OTP | invalidated on first use after expiry | |

Each slot is taken by a single `INSERT ... SELECT ... WHERE count < limit` statement, so two simultaneous requests cannot both take the last slot (tested with parallel requests). Events older than 24 hours are pruned on each send. These are my chosen numbers, not ones you specified. They are constants in `src/otp.ts` (`LIMITS`).

## 6. Resend configuration

- Sender: `orders@mail.phixl.online` (from the product's D1 `config_json`, same as the catalogue). Reply-to: `write2ravi14@gmail.com`.
- Subject: `तुमचा PHIXL verification code`. The body is the agreed Marathi text, with a plain-text part and an HTML part (`lang="mr"`, large monospaced code).
- Code: `src/email.ts`. `ResendProvider` calls `POST https://api.resend.com/emails` with an 8 s timeout. Its error messages contain only the HTTP status, never the key or the code.
- The `EmailProvider` interface lets tests inject a fake. No DNS, API key or network is needed for any unit test.
- The literal example `123456` from the brief appears only in test fixtures. Production codes are random.

## 7. Secret names

| Name | Where | Needed for |
|---|---|---|
| `RESEND_API_KEY` | `.dev.vars` locally, `wrangler secret put` in production | Sending email |
| `OTP_HASH_SECRET` | `.dev.vars` locally, `wrangler secret put` in production | HMAC of OTPs, IPs, emails, verification tokens |

`workers/commerce-api/.dev.vars` now exists locally with a randomly generated `OTP_HASH_SECRET` (a throwaway local value) and no `RESEND_API_KEY`. It is ignored by Git (`.dev.vars` is in `.gitignore`). `.dev.vars.example` holds placeholders only. A scan of all non-generated files for Resend, Razorpay and 64-hex secret patterns found nothing. The built browser bundle contains no secret names or key-shaped strings. **Do not paste keys into source files or chat. Edit `.dev.vars` yourself.**

## 8. Frontend (`/checkout`)

One email input (no confirm field). States: initial email, sending, code sent (with a 60 s resend countdown), code entry (numeric keypad, one-time-code autofill), verifying, verified ("✓ Email verified"), expired, too many attempts, rate limited, email delivery failed with Retry, and network failure with Retry. Shows the product name and the D1-backed price. Mobile-friendly: 48 px touch targets, 16 px text so iOS does not zoom.

"Continue to payment" stays disabled until the API returns `verified: true`, and also needs the terms box ticked. Editing the email resets verification. Clicking it only shows a note, because Razorpay is not implemented. The verification token is held in memory and is not persisted anywhere in the browser.

Checked in headless Edge against the built page: 1 email input, no confirm field, product name loaded from the API, "Send verification code" disabled, "Continue to payment" disabled, no code field before sending.

## 9. Automated test results (actual)

| Command | Result |
|---|---|
| `npm run lint` | exit 0, no output |
| `npm run build` | `Compiled successfully`, `Finished TypeScript`, `Generating static pages (11/11)`, exit 0 |
| `npx tsc --noEmit -p workers/commerce-api` | exit 0 |
| `npm run test:worker` | 2 files, 43 tests passed (8 existing product tests + 35 OTP tests) |
| `wrangler d1 migrations list phixl-commerce --local` | `No migrations to apply!` |

The 35 OTP tests run against a real SQLite engine (Node's built-in `node:sqlite`) loaded with the actual migration files, plus a fake email provider and a controllable clock. Covered: valid generation, normalisation, no OTP in JSON, no plaintext OTP or raw IP in any table, correct OTP, incorrect OTP with attempts left, expired OTP, five-attempt lockout, cooldown, simultaneous duplicate sends, per-email limit with a sliding window, per-IP limit with spoofed headers, invalidation after resend, product mismatch, email mismatch, email-service failure (no row stored, immediate retry allowed, earlier OTP kept), one-time consumption, simultaneous verification, simultaneous consumption, unverified and stale customers rejected, schema rejections, missing secret fails closed, production requires the Cloudflare IP, origin enforcement, and log contents. I also temporarily broke two guards (the attempt cap and old-OTP invalidation) and confirmed the tests failed, then restored the code.

## 10. Real email delivery test: not done

I did **not** send a real email and this item is **not passed**. Reasons:

- There is no `RESEND_API_KEY` in `.dev.vars`.
- I cannot confirm that `mail.phixl.online` is verified in Resend (SPF and DKIM records). Until it is, Resend rejects sends from that sender, which the Worker reports as `email_delivery_failed`.

The live local checks in `scripts/check-product-api.mjs` (`npm run check:api`) also did not run for OTP. The owner's running `wrangler dev` started before `.dev.vars` existed, so it correctly fails closed with `server_misconfigured`. The script printed `SKIP` for that group. The product checks still pass. I tried to start a second Worker instance to cover this and the tool environment blocked starting a server, so I stopped there.

## 11. Exact owner setup commands

```powershell
# 1. Add your Resend key to the ignored local file (edit it yourself; do not commit or share it)
notepad E:\phixl-digital-store\workers\commerce-api\.dev.vars
#    add a line:  RESEND_API_KEY=<your Resend API key>

# 2. In the Resend dashboard, add and verify the domain mail.phixl.online (DNS records), then
#    confirm orders@mail.phixl.online is allowed to send.

# 3. Restart the Worker so it loads .dev.vars (stop the old one with Ctrl+C first)
cd E:\phixl-digital-store\workers\commerce-api
npx wrangler dev

# 4. Second terminal: run the live checks (no email is sent)
cd E:\phixl-digital-store
npm run check:api

# 5. One real delivery test to your OWN inbox (sends one email; the code is never printed)
node scripts/check-product-api.mjs --deliver you@example.com
#    then open the checkout page locally and enter the code from your inbox:
npm run build        # then serve /out on http://localhost:3000, or use `npm run dev`

# 6. Production only, later (do not run now):
#    npx wrangler secret put RESEND_API_KEY
#    npx wrangler secret put OTP_HASH_SECRET
#    npx wrangler d1 migrations apply phixl-commerce --remote
```

## 12. Git

`git rev-parse --show-toplevel` still returns `fatal: not a git repository`, so the owner has not initialised Git here. I did not initialise, stage or commit anything. `.gitignore` excludes `.env*`, `.dev.vars` and `.dev.vars.*` (except the example), and `/workers/*/.wrangler/`. Please approve `git init` when ready.

## 13. Known limitations

- **Different error for expired and unknown codes.** `otp_expired` and `otp_attempts_exceeded` are only returned when a code was issued for that email and product. Someone who knows an email could tell that a code was requested for it recently. This is needed for the customer messages you asked for. It does not reveal whether the email has bought anything.
- **Cooldown responses are per email.** Anyone can trigger the 60 s cooldown for someone else's address by requesting a code, which also emails that person. The per-email hourly limit (5) and per-IP limit (20) bound this. A CAPTCHA or Cloudflare Turnstile would be the next step if abuse appears.
- **Rate limits live in D1.** Under heavy load, Cloudflare's own rate-limiting or WAF rules in front of the Worker would be cheaper. A limit counted with one statement is atomic, but D1 latency applies.
- **Only the newest OTP works,** and a customer who requests several codes quickly is limited by the cooldown. Codes from unfinished sends (email provider rejected) are never stored.
- **The verification token is returned to the browser** and must be sent with order creation in Phase 2B. If the page reloads, the customer verifies again. This is deliberate, because nothing is stored in the browser.
- `consumeVerification()` is tested but has no caller until Phase 2B.
- The numbers in section 5 are my defaults. Tell me if you want different values.
- The checkout page still uses the catalogue's copy for the footer and support email. Only the price, name and assets come from the API.
- Not verified: behaviour on Cloudflare's real edge (`CF-Connecting-IP` handling, Resend from a deployed Worker). Only local and unit-level checks were run.
