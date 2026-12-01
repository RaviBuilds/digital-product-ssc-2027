# Phase 2D report: digital product fulfilment, secure downloads and email delivery

Scope: Razorpay Test Mode only, local D1 and local R2 for everything that ran. Phases 2A, 2B and 2C were not rebuilt; Phase 2C's payment code is reused through its shared `paymentCore.ts` statements. No Live Mode, no deployment, no upload of the v1.1 candidate files, no production bucket or production D1 was touched.

## 1. Result in one paragraph

A payment confirmed by the backend (browser verify, signed webhook or reconciliation) now inserts one `fulfilment_jobs` row **in the same D1 transaction** that marks the order paid. A job worker re-checks eligibility, creates the order's one download token, and sends the confirmation email through Resend with an idempotency key. The success page reads a short-lived, token-authorised status endpoint and shows download buttons only when the server says the files are ready. Downloads stream from a private R2 bucket through the Worker and re-check payment, refund, release and allowance on every request. A full refund revokes the token and cancels unsent work. All of it ran locally against the real Worker, real local D1 and real local R2 with harmless fixtures (section 11). **Not verified: a real Razorpay webhook delivery, a real Resend fulfilment email, anything on staging, and the browser UI by hand** (section 13).

## 2. Payment-to-fulfilment flow

```
 Browser                      Worker (api.phixl.online)                        D1            R2 (private)    Resend
 -------                      -------------------------                        --            ------------    ------
 Razorpay Checkout returns
 order id, payment id, sig
   |-- POST /v1/payments/callback ---> record claim (unverified) ------------>  payments
   |-- POST /v1/payments/verify -----> HMAC(stored order id|payment id)
   |                                   + GET payment & order from Razorpay
   |                                   all fields match? ---------------------> ONE BATCH:
   |                                                                            payment -> captured
   |                                                                            order   -> paid
   |                                                                            INSERT fulfilment_jobs (unique key)
   |<-- 200 paid / 202 pending / 402 / 400,409 / 503
   |
   |   (independently)  Razorpay -> POST /v1/webhooks/razorpay (raw-body HMAC) --> same batch, same statements
   |   (independently)  scheduled reconciliation ------------------------------> same batch, same statements
   |
   |-- GET /v1/orders/:ref/status   Authorization: Bearer <status token>
   |     (poll, controlled interval)  read-only; nudges the outbox in the background
   |
 outbox run (after confirmation, after a status read, or from the scheduled trigger)
                                     claim job (conditional UPDATE + lease)
                                     eligibility from D1 (paid, captured, not refunded, product,
                                       release published + matches order, assets) ------------> reads
                                     HEAD every asset ---------------------------------------->  exists, size ok
                                     ensure ONE download token (hash only stored) ------------> download_tokens
                                     read attachments that fit, build email
                                     eligibility AGAIN, then send  ----------------------------------------------> Idempotency-Key
                                     job -> sent (or retry with backoff / failed)
   |
   |-- GET /v1/download/:token/:slug  token valid? unexpired? allowance? order paid? payment
                                     captured and not refunded? release matches? slug in manifest?
                                     R2 object exists? -> conditional UPDATE spends one download
                                     -> stream with attachment headers -------------------------> get
```

The browser callback never decides anything. `GET .../status` and the downloads only ever read what the backend recorded.

## 3. Database changes (migration `0005_fulfilment.sql`)

Additive. No table rebuilt, no earlier migration edited, no row deleted. The only write to existing rows is filling the new nullable `orders.product_release_id` from the `(product, release_version)` the order already named. It was applied to the real local D1, and a before/after comparison of the existing ₹99 order and its payment showed every original column identical.

| Change | Purpose |
|---|---|
| `product_releases.status` (`draft`, `published`, `superseded`), default `draft` | Only published or superseded releases are delivered. Every existing release became `draft`. |
| `product_assets.sort_order`, `size_bytes`, `sha256`, `uploaded_at` | Display order, email drop order, integrity metadata recorded by the upload script. |
| `orders.product_release_id` (FK), `status_token_hash`, `status_token_expires_at` | Pins each order to the exact release purchased. Holds only a keyed hash of the status token. |
| `download_tokens.release_id`, `revoked_reason`, `last_downloaded_at` | Binds a token to a release. Unique partial index: **one active token per order**. |
| New table `fulfilment_jobs` | The durable outbox (section 6). `job_key` unique, one confirmation per order unique. |
| Triggers | Release status only moves forward. Publishing needs every active asset uploaded and checksummed. Assets of a non-draft release cannot be updated, added or deleted. An order's release pin and version cannot change. |

## 4. Asset and release versioning

- An order is pinned to `product_release_id` and keeps `release_version` at creation. New orders are created only against the product's **current, published** release. A draft or a product with no release returns 409 `release_unavailable` before anything is written, so the email verification is not consumed.
- Files delivered to an order are the active assets of that pinned release. Assets of a published release are immutable (triggers), so the purchased manifest cannot drift. That is the "immutable release association".
- The asset count is data. Nothing assumes two or three files. Tests deliver 1, 2 and 3 assets for different products.
- The catalogue now lists three SSC v1.1 assets (A4 PDF, Phone PDF, searchable HTML companion), in that priority order. The local v1.1 release is a **draft with nothing uploaded**.
- `superseded` is my addition: a release that is no longer current but is still delivered to the customers who bought it. Draft is the only status that is never delivered.
- The legacy ₹99 test order references the draft v1.1 release. It is paid, has **no job, no token and no email**, and the system refuses to create one (`fulfilment-admin enqueue` refuses; the enqueue SQL requires a deliverable release). If you later publish v1.1, that order still gets nothing automatically. An operator would have to run `enqueue` on purpose.

## 5. Status endpoint and order-status token

`GET /v1/orders/:orderReference/status`, `Authorization: Bearer <token>`.

- The token is 256 bits, issued by `POST /v1/orders`, valid 24 hours, kept by the browser in `sessionStorage` and never in a query string. D1 stores only a keyed hash and the expiry.
- The reference alone never authorises. An unknown reference, a missing token, a wrong token, another order's token and an expired token all return the same 404 (tested for identical bodies).
- Stages: `payment_pending`, `payment_failed`, `payment_verified`, `fulfilment_processing`, `fulfilment_ready` (with `downloads`), `fulfilment_delayed`, `fulfilment_unavailable`, `refunded`. `email.status` is `queued`, `sending`, `retrying`, `sent` or `failed`.
- Never returned: customer email, internal ids, secrets, R2 keys, provider payloads (a test scans the response for all of these). `Cache-Control: no-store`. Rate limited per client.
- A retried `POST /v1/orders` returns the **same** status token (it is derived from the order, see section 7), so a double click or two tabs cannot invalidate each other.

Frontend polling (`components/OrderStatusView.tsx`, `lib/orderStatus.ts`): first poll immediately, then 3s growing by 1.5x to a 15s ceiling, paused while the tab is hidden, stopped at any terminal stage, abandoned after 5 minutes with a calm message. If the first server verification could not finish, the page asks the server to verify again at most 4 times, 20 seconds apart. 429 responses honour `Retry-After`.

Checkout (`app/checkout/page.tsx`) now: records the callback, calls `POST /v1/payments/verify` with up to 3 spaced attempts, then navigates by outcome. Paid, pending and gateway timeout go to `/success/` (which keeps checking). Invalid signature or pairing goes to `/failed/?reason=verification`. A declined payment goes to `/failed/`.

## 6. Outbox architecture

`fulfilment_jobs`: `job_key` unique (`order_confirmation:<order id>`), `job_type` (`order_confirmation`, `operator_resend`), `status` (`pending`, `processing`, `retry`, `sent`, `failed`, `cancelled`), `attempts`, `next_attempt_at`, `locked_until`, `lock_owner`, `last_error_code`, `provider_message_id`, `idempotency_epoch`, `attachment_mode`, timestamps.

- **Producer.** `captureStatements` (the Phase 2C shared statements) gained a fourth statement, `ENQUEUE_FULFILMENT_JOB`. It runs in the same D1 batch as the capture and the paid transition, for verify, webhook, reconciliation and the CLI. It inserts only if the order is paid, a captured payment exists and the pinned release is deliverable, and `ON CONFLICT DO NOTHING` covers both unique rules. A test drops the table and shows the order stays unpaid when the job cannot be written.
- **Consumer.** One conditional `UPDATE ... RETURNING` claims due jobs and sets a lease (`FULFILMENT_LEASE_SECONDS`, 120). Two racing runs claimed the job once (tested). A worker that dies leaves an expired lease that the next run recovers. Jobs whose attempts are used up become `failed` without losing the order.
- **Who runs it.** (a) The scheduled handler. (b) A background nudge (`waitUntil`) after a payment is confirmed and when a status read sees pending work. The webhook is acknowledged first; no email is sent before the response. Repeated polling cannot send a second email, because the claim is conditional (tested with six polls).
- **Retries.** Delay = `min(RETRY_MAX, RETRY_BASE * 2^(attempt-1))`, defaults 60s base, 3600s max, 8 attempts: 1, 2, 4, 8, 16, 32, 60 minutes. Everything fits inside Resend's 24 hour idempotency window. All values are configurable in `wrangler.toml`.
- **Failure never touches the order.** An email failure leaves the order `paid` and the download token valid. The token is created **before** the email is attempted. A missing R2 file delays fulfilment (retry) without creating a token.
- **Scheduled trigger: not enabled.** `wrangler.toml` documents `*/5 * * * *` (288 runs a day per Worker), its cost and limits, and the caveats. It is commented out for both the default and the staging environment.

Provider failure handling: timeout or network error is **ambiguous** (Resend may have accepted the message), so it retries with the **same** idempotency key (`order_confirmation:<order id>:<epoch>`), which Resend answers without sending again. Config errors (bad key, unverified domain) retry then fail for an operator. A rejected payload or an idempotency conflict fails at once.

## 7. Download tokens

- Random-looking and unguessable: 256 bits. Bound to one order, product and release. Valid only for the purchased manifest. Time limited (`DOWNLOAD_TOKEN_TTL_HOURS`, 72) and count limited (`DOWNLOAD_MAX_COUNT`, 10 downloads in total across the order's files). Revocable. **Only a keyed hash is stored** (`token_hash`). A test scans every D1 cell and finds neither the download token nor the status token.
- **Deviation from "random", on purpose.** The token is `HMAC-SHA-256(DOWNLOAD_TOKEN_SECRET, "download-token:v1:" + <96-bit random row id>)`, hex. It is unpredictable without the Worker secret and not computable from D1. Because it is a function of the row, the Worker can show the same links again (success page, retried email) without storing the plaintext and without minting a second token. The status token works the same way (keyed by `OTP_HASH_SECRET`).
- **Consequence you must know:** rotating `DOWNLOAD_TOKEN_SECRET` invalidates every issued token. The job then fails loudly (`token_secret_mismatch`) rather than emailing dead links (tested). Reissue after a rotation.
- **Per request** (`src/downloads.ts`): format check, per-client rate limit, token lookup by keyed hash, not revoked, not expired, allowance left, eligibility re-read from D1 (order `paid`, payment `captured`, no refund, product valid, release deliverable and equal to the order's version), token bound to that product and release, slug in the pinned manifest, R2 object exists with the recorded size, then **one conditional UPDATE** that re-checks revocation, expiry, allowance, order paid and no refunded payment before spending a download. The allowance is spent only after the file is confirmed to exist.
- Response: `Content-Type` from D1, `Content-Disposition: attachment` (ASCII fallback plus RFC 5987 name, injection-safe), `Content-Length` where the runtime provides it, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`, `Content-Security-Policy: default-src 'none'; sandbox`. No R2 key or URL appears in any response or log.
- **HTML companion** is delivered as a `.html` attachment (`text/html; charset=utf-8`). The email and the success page tell the customer to save it and open it in a web browser. Local note: the dev runtime drops `Content-Length` for compressed `text/html`; the PDFs carried it.
- The allowance is shared by all files of an order. Ten downloads covers a three-file purchase fetched about three times. Change `DOWNLOAD_MAX_COUNT` if you want more.
  > **Superseded in Phase 2D.1:** the allowance is now **10 downloads per asset**, counted independently (migration `0006`). Exhausting one file leaves the others untouched. See `PHASE_2D_1_STAGING_REPORT.md`.

## 8. Private R2 storage and the owner-controlled upload

Binding `FILES`. Buckets: production `phixl-digital-products`, staging `phixl-digital-products-staging`, both private (no public access, no custom domain, no `r2.dev` URL). Keys are release-specific, for example `products/ssc-2027/v1.1/planner-a4.pdf`, `planner-phone.pdf`, `planner-searchable.html`. The download handler reads the list from D1; no asset list is hard-coded. Buckets are fixed in `scripts/lib/common.mjs`, so a typo cannot point staging at production.

`scripts/upload-release-assets.mjs` (nothing runs automatically):

1. validates product slug and release and loads the asset list from D1;
2. requires the release to be a **draft** (published assets are immutable; a replacement must be a **new release version**);
3. finds each file by the last segment of its R2 key;
4. checks presence, non-empty, size cap (`--max-mb`), and type from the D1 `content_type` (PDF: `%PDF-` header and `%%EOF` trailer; HTML: valid UTF-8 starting `<!doctype html>` or `<html>`; any other type is refused);
5. computes SHA-256;
6. **refuses to overwrite**: if the bucket holds a different object it stops; an identical object is reported "already uploaded";
7. uploads with `Content-Type`, reads the object back and compares the hash;
8. records `size_bytes`, `sha256`, `uploaded_at` in D1.

`--dry-run` stops after step 6. Production needs `--confirm-production <slug>@<version>`. **The v1.1 candidate is PRE-PUBLICATION with six human sign-offs outstanding: do not run this against production for it.** `scripts/release-admin.mjs publish` (needs `--confirm`) makes a release current and published once every asset is uploaded, and supersedes the previous published release.

Verified locally (section 11): dry run, real upload with read-back, identical re-run, refusal to overwrite a different object (D1 untouched), refusal of a truncated PDF and a non-HTML "html", refusal after publication, refusal of production without confirmation, refusal for an unknown product.

## 9. Refund revocation

Uses the Phase 2C refund state machine unchanged. `refundStatements` gained two statements in the same batch:

- **Full refund** (order becomes `refunded`): active download tokens are revoked (`revoked_reason = full_refund`); `pending`, `processing`, `retry` and `failed` jobs become `cancelled`, so unsent confirmation email is cancelled. Downloads then answer 403 and the status page shows `refunded`.
- **Partial refund**: the order stays `paid`, the token stays valid, the job continues. This is the Phase 2C policy ("a partial refund leaves the order paid") and I did not revoke the whole product. Say so if you want a different rule, because it is a business decision.
- Refund state is re-read before the email is sent (a second eligibility check after the attachments are loaded) and on **every** download. A refund landing between the pre-checks and the allowance step is also stopped by the conditional UPDATE (tested with an injected refund).
- **Limit, stated plainly:** files already downloaded and attachments already delivered cannot be recalled. Revocation stops future downloads and unsent email. A refund that Razorpay has not yet reported to us (webhook delay) leaves a short window; reconciliation and the refund webhook close it.

## 10. Email

Resend, `orders@mail.phixl.online`, reply-to `write2ravi14@gmail.com`, both read from the product's `config_json` (not hard-coded). Branding "PHIXL", product name, order reference, amount, purchase date, every asset's label and file name, a secure link for **every** asset, support email, link expiry and download limit, and per-file-type opening help (PDF reader; save and open the HTML in a browser). English only: the copy needs your review, and a Marathi version if you want it.

**Attachment policy** (Resend docs, fetched this session: an email may be at most **40 MB including attachments after Base64 encoding**, and an `Idempotency-Key` header is remembered for **24 hours**, at most 256 characters):

- Order the assets by `sort_order` and attach the longest prefix whose estimated size fits. The estimate is Base64 size (4 bytes per 3, rounded up) plus MIME line breaks plus per-attachment headers plus an allowance for the bodies. The budget is 85% of 40,000,000 bytes, and a second cap (`EMAIL_MAX_ATTACHMENT_BYTES`, default 10 MiB) bounds raw bytes in Worker memory.
- All three fit: all three attached. The HTML does not fit: both PDFs attached and the HTML companion is a secure link. Nothing fits: links only. The HTML is always downloadable. All verified by tests that include the Base64 expansion.
- Customer email addresses, download tokens and file contents are never logged. A test runs a full retry, download, refusal and refund flow and scans every console line for the address, both tokens, the secrets and the R2 key.
- **Not verified:** CPU time. Base64-encoding attachments in a Worker is CPU heavy. Measure on staging with real file sizes before relying on attachments of several MB, and confirm your plan's CPU limit. The default 10 MiB cap is a guess to stay safe, not a measured number.

## 11. Local test results and demonstration

Automated, all green:

| Check | Result |
|---|---|
| Worker typecheck (`tsc --noEmit`) | pass |
| Worker tests (`vitest run`) | **300 passed, 0 failed**: 194 from Phases 2A to 2C (all still pass; two assertions updated for the new `statusToken` field and the migration list), 106 new |
| Frontend lint (`eslint`) | pass |
| Static build (`next build`) | pass, 9 static routes. The built frontend contains no secret, R2 host or storage key. |
| Migration 0005 on a legacy-shaped database, on an empty database, and on the real local D1 | pass. Legacy order and payment identical before and after. |

New test coverage includes: exactly one job from verify, from the webhook and from reconciliation; duplicate verify, duplicate webhook and concurrent verify plus webhook; job insert atomic with payment; draft release and unpinned order get no job; token and email created once, under racing processors and repeated polling; provider down then recovery with the exact backoff; an ambiguous timeout with the same idempotency key delivering once; attempt limit; lease recovery; missing and wrong-size R2 objects; paid, pending, expired, invalid, count-limited, cross-order, cross-product and wrong-slug downloads; HTML headers; one, two and three asset products; full and partial refunds, a refund mid-job and mid-download; status endpoint authorisation and content; email content and attachment policy; the Resend request shape through a faked `fetch`; operator resend, reissue, requeue; and log scanning.

**Mutation check.** As in Phase 2C, I broke rules one at a time and confirmed a test fails: no job insert in the paid batch (56 tests failed), job insert without the release check, no `ON CONFLICT` on the job or the token, revocation or job cancellation missing from refunds, no eligibility check in downloads, no re-check of paid, refund, allowance or revocation in the allowance statement, no second eligibility check before sending, a random idempotency key, status endpoint ignoring the token, and no release-version or payment-refunded check. Four initially survived (the allowance, the paid-and-not-refunded re-check and the revocation check inside the allowance statement, and the payment-refunded check in eligibility), so I added targeted tests that inject the race or the refunded payment row, and they now fail. Two redundancies cannot be isolated: the SQL expiry condition (a download handler uses one clock reading per request) and the claim's attempts cap (also enforced by the exhausted-job sweep). They are defence in depth. One mutation run also exposed that my restore step can fail on a locked file; I verified every file was restored (the suite is green on unmodified code).

**Local demonstration** (real Worker via `wrangler dev --test-scheduled` on port 8788, real local D1, real local R2 under miniflare, `FULFILMENT_EMAIL_MODE=dryrun`, fixtures only):

1. Fixture product `fixture-planner` with a draft release and three assets was created; the harmless files were uploaded to local R2 and checksummed; the release was published.
2. A paid fixture order was created through the **shared** `captureStatements`. Result: exactly one job per order (`pending`), the legacy ₹99 order still none.
3. `GET status` with the reference only: 404. Wrong token: 404. Right token: `payment_verified`, email `queued`.
4. The status read nudged the outbox. Next read: `fulfilment_ready`, email `sent`, **three** download links. D1 shows one job (`sent`, `mode=all`) and one active token.
5. All three assets downloaded with the expected headers and **byte-identical to the uploaded fixtures** (SHA-256 compared). The counter read 3/10.
6. Wrong slug, invalid token and another product's slug: 404.
7. Duplicate webhook (same event id) answered `duplicate: true`; a second event id for the same payment changed nothing; one job, one token.
8. A signed refund event for order 1: its download went from 200 to **403**, the token showed `revoked(full_refund)`, the status became `refunded`.
9. The first order's token against the second order's status: 404.

The email in the demonstration was **accepted by the dry-run provider**, so no real Resend message was sent in this phase. The webhook events in step 7 and 8 were synthetic, signed with a local-only secret that I added to the gitignored `.dev.vars`; they say nothing about real Razorpay delivery.

## 12. Retry and reissue procedure (no admin dashboard, no public reissue endpoint)

Operator-only commands against the local database (`scripts/fulfilment-admin.mjs`, dry run unless `--apply`, database copied first):

```
npm run fulfilment -- list [--status failed]
npm run fulfilment -- show    --order-reference PHX-...
npm run fulfilment -- requeue --order-reference PHX-... [--apply] [--new-idempotency-key]   # a FAILED job
npm run fulfilment -- resend  --order-reference PHX-... [--apply]   # same link, a new email on purpose
npm run fulfilment -- reissue --order-reference PHX-... [--apply]   # lost link or allowance used up: revoke, mint new, email
npm run fulfilment -- enqueue --order-reference PHX-... [--apply]   # a paid order that never got a job
```

- A customer who loses access or exhausts the allowance contacts support with the order reference; the operator verifies the buyer from the order record and runs `reissue`. The old link stops at once, a new token is created on the next outbox run and emailed. There is no endpoint a stranger can call.
- `requeue` reuses the idempotency key, so a repeat inside Resend's 24 hour window cannot duplicate. `--new-idempotency-key` accepts a possible duplicate email.
- `resend`, `reissue` and `enqueue` refuse an order that is unpaid, refunded or on a draft release (tested).
- **Remote (staging, production):** the CLI uses the local database file only. For a remote database run the equivalent through `wrangler d1 execute DB --remote --env staging`; the statements are the exported constants in `src/paymentCore.ts` and `src/fulfilmentCore.ts`. I did not build or test a remote path for these commands.
- Not applied to anything real: nothing here was run against the legacy ₹99 order.

## 13. What is NOT verified

- **A real signed Razorpay webhook has not been received or processed.** Still pending from Phase 2C. Do not state otherwise until step 6 of section 15 shows a `processed` event.
- **No real fulfilment email was sent through Resend.** The Resend request shape (headers, idempotency key, attachments, error classification) is covered by tests using a fake `fetch`, but real acceptance, delivery, the 40 MB limit in practice and Worker CPU time with attachments are untested.
- **Nothing exists on staging.** No staging D1, bucket, Worker or secrets were created.
- **The browser UI was not clicked through.** Lint, typecheck and the static build pass, and the dev server serves `/success/`, `/checkout/` and the built pages, but I did not drive Razorpay's checkout window or watch the polling page in a browser.
- `npm run check:api` was not re-run (it needs a clean local Worker; port 8787 is held by an older session of yours with stale environment).
- Cron behaviour on Cloudflare was not exercised, only wrangler's local test route.
- Scale: nothing was load-tested.

## 14. Decisions you should confirm

1. **Token derivation** (section 7): HMAC of a random row id, not a stored random value. Secret rotation invalidates tokens.
2. **Partial refund keeps access**, a full refund revokes (existing Phase 2C policy).
3. **"Product is valid"** means the product exists and matches the order. I did **not** require `active = 1`, so withdrawing a product from sale does not cut off people who already paid.
4. **`superseded`** releases remain deliverable. A recalled release would need another status.
5. **One allowance of 10 downloads per order**, shared across files. *(Superseded in Phase 2D.1: now per asset.)*
6. **Email copy is English** and needs your review.
7. The legacy ₹99 order stays unfulfilled even after v1.1 is published, unless an operator runs `enqueue`.

## 15. Staging setup (nothing here was run)

Staging must be isolated: its own Worker, D1, bucket and Razorpay Test Mode webhook secret. The `[env.staging]` block in `wrangler.toml` is written and bundles in `--dry-run`; fill in the two placeholders. Run these yourself, in your own terminal.

```
cd workers/commerce-api

# 1. Resources (isolated; never the production D1 or bucket)
npx wrangler d1 create phixl-commerce-staging                    # copy the id into [[env.staging.d1_databases]] database_id
npx wrangler r2 bucket create phixl-digital-products-staging     # private by default. Do not enable r2.dev or a custom domain.
npx wrangler d1 migrations apply DB --env staging --remote       # applies 0001 to 0005 to the staging database only

# 2. Secrets, staging only, Test Mode keys only (each prompts for the value)
npx wrangler secret put RAZORPAY_KEY_ID          --env staging   # rzp_test_...
npx wrangler secret put RAZORPAY_KEY_SECRET      --env staging
npx wrangler secret put RAZORPAY_WEBHOOK_SECRET  --env staging   # NEW random value, different from the key secret: openssl rand -hex 32
npx wrangler secret put OTP_HASH_SECRET          --env staging
npx wrangler secret put DOWNLOAD_TOKEN_SECRET    --env staging   # openssl rand -hex 32. Do not rotate casually (invalidates tokens).
npx wrangler secret put RESEND_API_KEY           --env staging

# 3. Deploy staging (this creates the workers.dev URL). Set PUBLIC_API_BASE_URL in [env.staging.vars] to that HTTPS origin, then deploy again.
npx wrangler deploy --env staging

# 4. Seed staging with ONLY harmless fixtures, not the SSC planner
#    (Phase 2D.1 replaced this manual step with `node scripts/staging-seed.mjs --apply`, which is staging-only and idempotent. Original text follows: the catalogue seed and the fixtures script are LOCAL helpers. For staging, insert a fixture product/release/assets with wrangler d1 execute --env staging --remote,
#    then upload fixture files with the upload script and publish the fixture release.)
node ../../scripts/upload-release-assets.mjs --product <fixture-slug> --release <fixture-version> --dir <fixture-folder> --target staging
node ../../scripts/release-admin.mjs publish --product <fixture-slug> --release <fixture-version> --target staging --confirm <fixture-slug>@<fixture-version>
```

**Register and verify the Razorpay Test Mode webhook over HTTPS (this is how the pending Phase 2C item gets closed):**

1. Razorpay Dashboard, switch to **Test Mode**, Settings, Webhooks, Add new webhook.
2. URL: `https://<staging origin>/v1/webhooks/razorpay`. HTTPS only; never register `localhost`.
3. Secret: the same value you stored as `RAZORPAY_WEBHOOK_SECRET` on staging.
4. Events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`.
5. Make a Test Mode payment through the staging storefront (or send a test event from the dashboard).
6. Check three places: the dashboard's delivery log shows 2xx; `npx wrangler tail --env staging` shows no `[webhook] processing failed`; and the staging database has the event: `npx wrangler d1 execute DB --env staging --remote --command "SELECT provider_event_id, event_type, status FROM webhook_events ORDER BY received_at DESC LIMIT 5"` returns `processed`. Resend the same event from the dashboard and expect `duplicate: true`.
7. Only after step 6, state that real webhook delivery works.

Then, on staging: pay a Test Mode order, confirm one job and one token, receive the email, download all files, resend the webhook, and refund the payment from the dashboard to see the download revoked. Enable the cron only after that, in staging first (`[env.staging.triggers]`).

## 16. Exact commands

All from the project root unless stated. Local only.

**Apply the migration to your local D1** (a copy of the local state was saved first, `workers/commerce-api/.wrangler/state-backup-phase2d-*`):
```
cd workers/commerce-api && npx wrangler d1 migrations apply DB --local
```

**Local R2 test uploads (harmless fixtures)**
```
npm run fixtures:local
node scripts/upload-release-assets.mjs --product fixture-planner --release fx1 --dir workers/commerce-api/.wrangler/fixtures/fixture-planner/fx1 --target local --dry-run
node scripts/upload-release-assets.mjs --product fixture-planner --release fx1 --dir workers/commerce-api/.wrangler/fixtures/fixture-planner/fx1 --target local
npm run release -- publish --product fixture-planner --release fx1 --target local --confirm fixture-planner@fx1
npm run release -- status --product fixture-planner --target local
```
(Local R2 lives under `workers/commerce-api/.wrangler/state`, so the upload script and `wrangler dev` share it. Run `wrangler dev` from `workers/commerce-api`.)

**Local outbox processing**
```
cd workers/commerce-api && npm run dev:scheduled        # terminal 1 (wrangler dev --test-scheduled). Use --port if 8787 is taken.
npm run fixtures:local -- --order --print-status-token  # terminal 2: a paid fixture order, one pending job
npm run fulfilment:process                              # calls wrangler's local /cdn-cgi/handler/scheduled route; localhost only
npm run fulfilment -- list
```
`FULFILMENT_EMAIL_MODE=dryrun` in `.dev.vars` (already added, gitignored) accepts the email without calling Resend and only works while `ENVIRONMENT=development`.

**Local download testing** (substitute your values; the status token comes from the fixture command above)
```
curl -H "Authorization: Bearer <status token>" http://127.0.0.1:8787/v1/orders/<PHX-reference>/status
curl -OJ "<one of the download urls from that response>"
```
The link host is `PUBLIC_API_BASE_URL` (`http://localhost:8787` locally); if your Worker runs on another port, replace the host in the URL.

**Resend email test (a real Test Mode email to an address you own)**
1. Remove `FULFILMENT_EMAIL_MODE=dryrun` from `.dev.vars` and restart `dev:scheduled`.
2. `npm run fixtures:local -- --order --email you@your-own-address.example`
3. `npm run fulfilment:process`, then check the inbox and `npm run fulfilment -- show --order-reference <ref>`.
This sends from `orders@mail.phixl.online` through your Resend account. It was not run in this phase.

**Staging resource setup / R2 fixture upload to staging:** section 15.

**Reissue and resend:** section 12.

## 17. Outstanding production blockers

1. The v1.1 planner candidate is PRE-PUBLICATION with six human sign-offs outstanding. It must not be uploaded to the production bucket or published until they are done. The local v1.1 release is a draft with nothing uploaded.
2. No staging environment exists, so nothing in this phase has run on Cloudflare. No remote D1 exists (the `database_id` is still the all-zero placeholder).
3. The real signed Razorpay webhook is unverified (section 15).
4. Real Resend fulfilment email, attachment size in practice and Worker CPU time are unverified.
5. The production Worker, secrets (including `DOWNLOAD_TOKEN_SECRET` and a separate `RAZORPAY_WEBHOOK_SECRET`), `PUBLIC_API_BASE_URL`, the custom domain and the Live Mode switch are all unconfigured, and Live Mode must stay off until you decide.
6. The cron trigger is deliberately off and untested.
7. The browser UI needs a manual pass (Test Mode payment, polling page, download buttons, failure and refund screens).
8. Business decisions in section 14, and review of the English email copy and refund policy wording.
9. A 24-hour caveat for support: Resend remembers an idempotency key for 24 hours, so a job requeued after that window could, in the rare case that the first send was actually accepted, produce a duplicate email.

## 18. Housekeeping notes

- Local D1 now also contains the fixture product `fixture-planner`, two fixture paid orders and their jobs and tokens. They are marked fixture, use `example.invalid` addresses and can be ignored. Nothing existing was deleted or changed (the ₹99 order, its payment, the draft v1.1 release and all earlier rows are as before, apart from the new nullable pin on the order and a third asset row and `sort_order` values on the draft release).
- I added `DOWNLOAD_TOKEN_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (a local-only synthetic one) and `FULFILMENT_EMAIL_MODE=dryrun` to the gitignored `workers/commerce-api/.dev.vars`. Values were never printed.
- An older `wrangler dev` (port 8787) and `next dev` (port 3000) of yours were left running and untouched. My Worker used port 8788 and has been stopped.
- I briefly broke `next build` by writing a byte-order mark into the two `package.json` files. It was fixed (2-space JSON, no BOM) and the build cache folders `.next/build` and `.next/cache` were cleared. `.next/dev` was left alone.
