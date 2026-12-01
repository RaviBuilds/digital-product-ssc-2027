# Staging end-to-end test report

**Status: one real staging purchase (Razorpay Test Mode) was completed in a browser and verified against the staging D1, Razorpay
and R2. Result: core payment, webhook, fulfilment, email and file integrity checks PASSED. Two items could not be confirmed or do not
match the expected design (section 0.5). The retry, refund, failure-path, Android, expiry and per-asset-allowance tests are still NOT RUN.**

Legend: **PASSED** = performed and observed. **NOT RUN** = not performed. **NOT VERIFIED** = attempted or considered, evidence
unavailable. Every PASSED line names its evidence source.

Evidence sources used below:

- **Browser** and **Gmail**: observations reported by the owner. The agent did not see these itself.
- **D1**: read-only `SELECT` queries run by the agent against the remote `phixl-commerce-staging` database (binding `DB`, staging
  Worker `phixl-commerce-api-staging`).
- **Razorpay API**: read-only `GET` calls run by the agent with the Test Mode key.
- **R2**: read-only `wrangler r2 object get --remote` on bucket `phixl-digital-products-staging`.
- **Local hashes**: SHA-256 computed by the agent with `Get-FileHash` on the files in `E:\staging-dl-check\`.
- **Code**: reading the Worker source under `workers/commerce-api/src` to interpret the D1 rows.

Nothing was changed during this verification. No webhook was retried, no payment or order was created, no email was sent, no refund
was issued, and no D1/R2 write was made. All tokens, secrets and signatures are redacted; only key presence, lengths and ids that are
not credentials appear here.

## 0. Verified staging purchase: order `PHX-BDJJT78147AJBK384XG7`

Test date: 2026-11-26 (UTC). Product: `fixture-planner`, release `stg1`, price 9900 paise (INR 99.00). Customer: `write2ravi14@gmail.com`.

### 0.1 Confirmed by the owner in the browser and Gmail (not independently re-observed)

| Check | Source | Result |
| --- | --- | --- |
| Razorpay Test Mode Checkout showed "Payment Successful" | Browser | Confirmed by owner |
| Success page displayed all three downloads | Browser | Confirmed by owner |
| Confirmation email from `orders@mail.phixl.online` arrived | Gmail | Confirmed by owner |
| Email carried three attachments | Gmail | Confirmed by owner |
| A4 PDF, Phone PDF and HTML companion opened successfully | Local | Confirmed by owner |

### 0.2 Order, payment and Razorpay (checks 1 and 2)

| Check | Evidence | Result |
| --- | --- | --- |
| Exactly one order with this reference exists, status `paid`, amount 9900 INR, `paid_at` 2026-11-26T18:21:21.242Z, `refunded_at` null | D1 `orders` | PASSED |
| Order pinned to product `prod_staging_fixture_planner`, release `rel_fixture-planner_stg1` (`stg1`); consent `terms-refund-v1` recorded at order creation | D1 `orders` | PASSED |
| Order's `razorpay_order_id` is `order_U4tpuCXDadyUsx`; Razorpay reports this order `paid`, amount 9900, amount_paid 9900, amount_due 0, INR, receipt `PHX-BDJJT78147AJBK384XG7` (matches our order reference), 1 attempt | Razorpay API | PASSED |
| Exactly one payment row: `pay_U4tui9tMAJP9SI`, status `captured`, card, 9900 INR, `amount_refunded_paise` 0, `confirmed_via` = `webhook` | D1 `payments` | PASSED |
| Razorpay reports the same payment `captured`, `captured` true, 9900 INR, card, order id `order_U4tpuCXDadyUsx`, `amount_refunded` 0, not international | Razorpay API | PASSED |
| Razorpay lists exactly one payment on the order (the same `pay_...`); D1 amount, currency, payment id and order id all equal Razorpay's | Razorpay API vs D1 | PASSED |

### 0.3 Webhook and fulfilment job (checks 3 and 4)

| Check | Evidence | Result |
| --- | --- | --- |
| Two webhook events recorded for this order: `payment.captured` (event `U4tuxZwX0sxLdp`, received 18:21:21.242Z) and `order.paid` (event `U4tuxpMy0Q8se9`, received 18:21:21.489Z). Both `status = processed`, no error. These are the only rows in `webhook_events` | D1 `webhook_events` | PASSED |
| Each event has a distinct event id and a stored SHA-256 payload hash (payload itself is never stored by design) | D1 `webhook_events` | PASSED |
| Signature validation of the webhook | Code + D1 | **PASSED by inference.** The handler in `webhooks.ts` returns 400/401 and writes no `webhook_events` row until `HMAC-SHA256(RAZORPAY_WEBHOOK_SECRET, raw body)` equals `X-Razorpay-Signature`. Rows exist with `processed` status, so the signature check passed. The agent did not see the raw request or headers |
| The order became `paid` through the webhook, not only the browser callback | D1 `payments.confirmed_via = webhook`; `orders.paid_at` equals the `payment.captured` receipt time to the millisecond | PASSED |
| Razorpay's own webhook delivery log (HTTP status, attempt count, retries) | Not checked. Needs the Razorpay dashboard (Settings, Webhooks) | **NOT VERIFIED** |
| Exactly one fulfilment job for the order: `job_fc8cddf4...`, type `order_confirmation`, key `order_confirmation:<order id>` (unique), status `sent`, attempts 1, no error code, `attachment_mode = all`, `idempotency_epoch` 0, created 18:21:21.242Z, sent 18:21:24.361Z | D1 `fulfilment_jobs` | PASSED |
| The second webhook (`order.paid`, arrived 247 ms after the first) did not create a second job | D1: 1 job in the table; 0 orders with more than one job | PASSED |

### 0.4 Email (check 5)

| Check | Evidence | Result |
| --- | --- | --- |
| The Worker recorded a provider message id `01a21917-4187-7b8e-88f8-05fd6d0419cd` on the job after exactly 1 attempt, status `sent` | D1 `fulfilment_jobs` | PASSED (Resend accepted the request) |
| The email reached the Gmail inbox from `orders@mail.phixl.online` with three attachments | Gmail (owner) | PASSED (owner-observed) |
| Resend's own delivery status for that message id (`delivered`, bounce, complaint) | The Resend key in `.dev.vars` is send-only. `GET /emails/{id}` returned HTTP 401 `restricted_api_key`. No other key was tried | **NOT VERIFIED via API.** Check the message in the Resend dashboard (Emails), or use a full-access key |
| Exactly one confirmation email for the order | D1: one job with one provider message id, attempts 1; 0 orders with a repeat confirmation | PASSED |
| `email_delivery_logs` has no row for the confirmation email | The table's only row is the OTP email (kind `otp`, sent, 1 attempt, `order_id` null, 18:15:27Z). Code: only `otp.ts` writes this table. Fulfilment emails are recorded in `fulfilment_jobs`. Not a defect | NOTE |

### 0.5 Download tokens (check 6): matches the code, differs from the "three tokens" expectation

| Check | Evidence | Result |
| --- | --- | --- |
| The order has exactly **one** `download_tokens` row (id `dlt_b002...0f8b`, redacted), not three | D1 `download_tokens` | **DIFFERS from the brief.** The design is one token per order with a separate allowance counter per asset (migration 0006, `download_asset_counts`). Three files are served by one token plus a slug |
| Token binding: `order_id` = this order, `product_id` = `prod_staging_fixture_planner`, `release_id` = `rel_fixture-planner_stg1` (equals `orders.product_release_id`) | D1 | PASSED |
| Token state: stored as a 64-hex keyed hash (raw token never stored), expires 2026-11-29T18:21:22.942Z (72 h), `max_downloads` 10 per asset, not revoked, not reissued | D1 | PASSED |
| Asset binding: the release `stg1` is `published`, `is_current` 1, and has exactly three active assets: `a4` (A4 PDF), `phone` (Phone PDF), `html` (Searchable HTML companion). Download route checks that the slug belongs to the order's pinned release | D1 `product_assets`; code `downloads.ts` | PASSED |
| **No download was counted.** `download_tokens.download_count` is 0, `last_downloaded_at` null, and `download_asset_counts` has 0 rows. The route is the only code that writes these (`downloads.ts`, `CONSUME_DOWNLOAD`) | D1 | **UNEXPLAINED. See finding F1** |

### 0.6 File hashes (check 7)

| File | Bytes | Local SHA-256 (`E:\staging-dl-check\`) | R2 read-back SHA-256 | D1 `product_assets.sha256` | Match |
| --- | --- | --- | --- | --- | --- |
| `phixl-staging-test-a4.pdf` | 680 | `0457f136ecd15d0f9fb7bc6d4fa8fe8f07e5e9565d5889234024c406a44d52bd` | same | same | PASSED |
| `phixl-staging-test-phone.pdf` | 683 | `d436832412d133003e78348bb62aa8b0c86d695b1eb83fe43460a12efee0831e` | same | same | PASSED |
| `phixl-staging-test-companion(1).html` | 317 | `a7605f7eac5886aa8a0cb4cac48dc32cfae6a22ef874cd8f9db3583adb73e2ec` | same | same | PASSED |

All three local files are byte-identical to the objects in the staging R2 bucket (`products/fixture-planner/stg1/...`) and to the
hashes and sizes recorded in D1 when the release was uploaded (17:08Z). The `(1)` in the HTML file name means a file with that name
already existed in the download folder when it was saved. The agent cannot tell from the hash whether the files came from the Gmail
attachments or from the success-page buttons (see F1).

### 0.7 Duplicate scan (check 8), whole staging database

| Table | Rows | Duplicate result |
| --- | --- | --- |
| `orders` | 1 | 0 duplicate Razorpay order ids; this is the only order |
| `payments` | 1 | 0 duplicate Razorpay payment ids; 0 orders with more than one payment |
| `download_tokens` | 1 | 0 orders with more than one token |
| `download_asset_counts` | 0 | n/a |
| `fulfilment_jobs` | 1 | 0 orders with more than one job; job key unique |
| `webhook_events` | 2 | 0 duplicate provider event ids (two different events, both expected) |
| `email_delivery_logs` | 1 | 1 OTP row; 0 repeat confirmation rows |
| `email_verifications` | 1 | 1 OTP, verified and consumed, 1 attempt, not invalidated |
| `refunds` | 0 | none |

Result: PASSED. No duplicate order, payment, token, job, webhook event or email exists. Schema migrations 0001 to 0006 are all
recorded in `d1_migrations`.

Event timeline (UTC, 2026-11-26), from D1 and Razorpay:

| Time | Event |
| --- | --- |
| 18:15:27 | OTP email sent (D1) |
| 18:16:33 | Order created, consent recorded (D1) |
| 18:21:07 | Payment created at Razorpay (Razorpay API) |
| 18:21:20 | Payment captured at Razorpay (Razorpay API and D1 `captured_at`) |
| 18:21:21.242 | `payment.captured` webhook received, order `paid`, fulfilment job created (D1) |
| 18:21:21.489 | `order.paid` webhook received and processed (D1) |
| 18:21:22.942 | Download token created (D1) |
| 18:21:24.361 | Job `sent`, email accepted by Resend (D1) |
| 18:21:33.504 | Payment row updated again. `signature_verified` is 1 while `callback_signature` is empty. Consistent with the browser callback's checkout signature being recorded after the webhook had already captured the payment (`MARK_SIGNATURE_VERIFIED`). Inference from code, not directly observed |

### 0.8 Findings to resolve

- **F1 (resolved, see 0.9): the Worker's download route served no file for the first order because all files came from Gmail. A repeat-download defect was then found and fixed (D1).**  Original text: The owner downloaded all three files and the hashes
  match, yet D1 shows zero downloads counted. Possible explanations: the files were saved from the Gmail attachments (attachment
  mode was `all`, which fits); or the success-page buttons did not go through `GET /v1/download/:token/:asset`; or a counting defect.
  Answer needed from the owner: were the three files in `E:\staging-dl-check\` saved from Gmail, from the success page, or both?
  If any came from the success page, that is a defect. Until then **test 9's "each file downloaded from the success page" and
  test 3's "download route returns each file" stay NOT VERIFIED**. Do not click the download buttons yet if the count is to be
  inspected cleanly; each click increments a per-asset counter.
- **F2 (resolved by owner screenshot, 2026-12-01): Resend dashboard (Emails, last 15 days) lists both fulfilment emails ("... Download Links", 5 days ago and 1 hour ago) and all OTP emails as Delivered.** The message id is not visible in the list view, so the two fulfilment emails are matched by subject, recipient and time, not by id. Original text: Resend delivery status not confirmed through the API. Use the Resend dashboard for message
  `01a21917-4187-7b8e-88f8-05fd6d0419cd`, or supply a full-access key for a read-only check.
- **F3 (note): the brief expected three download tokens; the system creates one token with three per-asset counters.** Update the test
  plan wording, not the system, unless one token per file is a requirement.
- **F4 (resolved for order 2, owner screenshot 2026-12-01): Razorpay Test Mode, Webhook Detail, past 3 hours, shows `payment.captured` (`U6lADq5xLqWJqr`) and `order.paid` (`U6lAEFZILjJJ3z`) at 16:35:34 IST (11:05Z), both HTTP 200.** The ids equal the `provider_event_id` values stored in staging D1 `webhook_events` (both `processed`, no error), so Razorpay delivery, Worker acceptance and signature validation agree for order 2. A second owner screenshot (past 7 days) shows order 1's events too: `U4tuxZwX0sxLdp` (`payment.captured`) and `U4tuxpMy0Q8se9` (`order.paid`), both HTTP 200 at 26 Nov 23:51:21 IST (18:21Z), equal to the ids in D1. **F4 is closed for both orders.** Original text: Razorpay's webhook delivery log was not inspected. Signature validation is proven by the stored rows, not by the
  log.

- **F5 (open, production risk): refund revocation depends on one webhook event with no fallback, and Razorpay delivered it about 14 minutes after the refund.** The Worker writes a refund only when a signed `refund.processed` webhook arrives (`reconcile.ts` examines pending orders only). On staging the event arrived and was handled correctly, but until it did (15:06Z to 15:20Z) the refunded order stayed `paid` and its links kept working. If an event is delayed longer or lost in production, a refunded customer keeps access until the token expires (72 hours). Consider a scheduled refund reconciliation (fetch refunds for captured orders) and an operator procedure for manual revocation. Earlier text in this report that called the event missing was written before it arrived.

Stopped here as instructed. No retries, payments, emails or refunds were performed.

## 0.9 Second staging purchase and the download-route defect (2026-12-01)

Order `PHX-QBXNMSHQVG0W59A8QEPM` (fixture `stg1`, INR 99, same customer). D1: order `paid` 11:05:33Z, one captured payment, one
fulfilment job `sent` (1 attempt), one download token pinned to `stg1`, expiry 2026-12-04. Owner screenshots (Browser, Outlook):
success page showed all three downloads; the email arrived with the Marathi text, three links and three attachments.

| Check | Evidence | Result |
| --- | --- | --- |
| First download of each file from the success page (A4, phone, HTML) | Owner reports success in the browser. D1 `download_asset_counts` rows for `a4`, `phone`, `html` written at 11:10:25 to 11:10:41Z. The agent did not see these downloads | PASSED (owner-observed, counters consistent) |
| **Repeat download of the same file (A4 clicked a second time)** | Browser showed `403 download_not_available`; D1 showed the counter had still moved (A4 = 2 of 10, token total 4) | **FAILED. Defect D1** |
| Repeat download after the fix | Owner clicked "Download A4 PDF" again after the fix was deployed to staging. Browser saved `phixl-staging-test-a4-1.pdf`, 680 bytes. D1: A4 counter 2 to 3, phone and HTML unchanged (1, 1), token total 5. The file's Windows download record names the staging Worker host, not Gmail | PASSED |
| SHA-256 of that file | Local `Get-FileHash` = `0457f136...44d52bd`, equal to the D1 and R2 value in section 0.6 | PASSED |

**Defect D1 (fixed on staging).** `handleDownload` treated `meta.changes !== 1` after the counting upsert as "lost a race" and
returned `403 download_not_available`. Migration 0006's triggers keep `download_tokens.download_count` in step, and D1 counts those
trigger writes in `changes`, so a counted download could report more than 1 and be refused after the counter was already
incremented. Cause is inferred from the code, the D1 rows and the fix working; the Worker log line is identical for all three
denial paths and could not distinguish them. The local tests missed it because Node's SQLite `changes` excludes trigger writes.
Fix: `CONSUME_DOWNLOAD` now ends in `RETURNING download_count` and the route treats "no row returned" as the lost-race case. The
test D1 shim now counts trigger writes like D1 does; with it the old code failed 15 tests, and the fixed code passes all 309.
`tsc --noEmit` passes. Deployed to `phixl-commerce-api-staging` only (version `e86a1873...`). Production was not touched.

Counter note: failed attempts before the fix used some allowance on this staging order (A4 3, phone 1, HTML 1 of 10 each).

Still open from this purchase:

- ~~Outlook attachment sizes~~ **Resolved.** Outlook listed 809, 818 and 450 bytes, but the three attachments saved from the
  second email (`E:\staging-dl-check-2\`) are 680, 683 and 317 bytes with SHA-256 equal to the D1 and R2 values in section 0.6
  (local `Get-FileHash`). The Outlook figures were a display difference, not a content difference. PASSED.
- Repeat download of the phone and HTML files after the fix has not been exercised. The code path is shared with A4.
## 1. Automated tests (Worker, in-memory SQLite built from the real migrations, fake Razorpay/Resend/R2)

Run (earlier phase): `npm --prefix workers/commerce-api test`. Result: **309 passed, 0 failed (7 files)**. This is code correctness
only. It is not evidence about Cloudflare, Razorpay or Resend. It was not re-run in this verification.

New or changed in Phase 2D.1:

| Area | Result |
| --- | --- |
| Per-asset download counters: one asset exhausted, the other two keep their full allowance; concurrent downloads cannot exceed the per-asset limit; the "last allowance" race and refund/revocation races still stop the stream | PASSED |
| Token-level `download_count` stays a correct derived total (trigger-maintained) | PASSED |
| Staging email allowlist: allowed address sent (case/space-insensitive), any other address blocked for OTP and fulfilment mail, empty/missing/garbage list blocks everything, a blocked recipient is a permanent outbox failure (never retried) | PASSED |
| Download token row ids carry 256 bits (`dlt_` + 64 hex); ordinary ids unchanged | PASSED |
| Extra CORS origins accepted on staging only, `http://` and non-URL values rejected, ignored in production | PASSED |
| Marathi confirmation email: greeting, subject, labels, three links, HTML-open instructions, support email, no OTP, no storage key | PASSED |

Existing coverage that already satisfies requirements in the Phase 2D.1 brief (unchanged): the order reference alone never
authorises a status read (no token, wrong token, another order's token and an expired token are the same 404); downloads appear only at
`fulfilment_ready`; token expiry, invalidation and reissue; full refund revokes the token, cancels pending/retry jobs and blocks new
fulfilment; partial refund keeps access; duplicate webhook/callback/reconciliation cannot create a second job; draft and superseded
release handling.

## 2. Local checks run in an earlier phase

| Check | Result |
| --- | --- |
| `npm run lint` | PASSED |
| `npx tsc --noEmit` (storefront) and `tsc --noEmit` (Worker) | PASSED |
| `next build` default (SSC) | PASSED. No staging text in `out/index.html` |
| `next build` with `NEXT_PUBLIC_PRODUCT_SLUG=fixture-planner NEXT_PUBLIC_APP_ENV=staging` | PASSED. Staging marker present |
| `next build` with the fixture slug and no staging flag | Fails as designed ("needs NEXT_PUBLIC_APP_ENV=staging") |
| `staging-check.mjs --isolation` | PASSED (separate Worker, D1 and bucket names; no cron active) |
| `staging-seed.mjs --apply` | Refuses while placeholders remain, as designed |
| Staging seed SQL applied twice to an in-memory SQLite built from migrations 0001..0006 | PASSED. 1 product, 1 release (draft), 3 assets after each run |
| Generated fixture files against the upload script's validators | PASSED (PDF header and `%%EOF`; HTML doctype and UTF-8) |

Not done: the local wrangler D1 (which holds the owner's INR 1,199 order) was not migrated to 0006 and was not touched.
Run `npm --prefix workers/commerce-api run db:migrate:local` before using the local Worker again.

## 3. Staging test plan and current status

| # | Test | Result |
| --- | --- | --- |
| 1 | Staging resources created, secrets set, migrations 0001..0006 applied to the staging D1 | PASSED for D1 (all six migrations in `d1_migrations`, 2026-11-26 16:45Z) and for the Worker answering webhooks and sending mail. The full six-secret list was not re-audited |
| 2 | Fixture seeded, three files uploaded with SHA-256 read-back, release published | PASSED (D1: release `stg1` published 17:09Z; three assets with size and SHA-256; R2 read-back equals D1) |
| 3 | R2 read-back through the Worker binding (download route returns each file) | R2 objects verified directly with wrangler (PASSED). Through the Worker download route: PASSED on the second order (section 0.9) |
| 4 | Real Razorpay Test Mode webhook received at `/v1/webhooks/razorpay` and its raw-body signature validated | PASSED by inference from stored rows (section 0.3). Razorpay delivery log not checked (F4) |
| 5 | Webhook marks the correct staging D1 order `paid`; exactly one fulfilment job; webhook event record inspected | PASSED (section 0.3) |
| 6 | Razorpay "Retry" of the same delivery: no second job, no second email | NOT RUN on the deployed Worker (2026-12-01, owner decision to accept). Razorpay does not allow dashboard retries of 200-acknowledged events, and the dashboard stores `null` for the request body and headers, so the exact signed payload cannot be replayed (the Worker keeps only a SHA-256 of each payload by design, and the staging webhook secret is not available to the agent). Evidence instead: (a) each staging purchase received two different events (`payment.captured` then `order.paid`, about 250 ms apart) for the same payment and ended with exactly one fulfilment job and one email; (b) duplicate event ids are rejected by the unique `provider_event_id` constraint, answered `200 {"received":true,"duplicate":true}`, covered by the automated tests only. A real redelivery should be tried once in production Test Mode if Razorpay allows it by then |
| 7 | Real Resend request, sender `orders@mail.phixl.online`; Gmail inspected for three links, PDF attachments, HTML instructions, no OTP | Resend accepted the send (D1) and Gmail received three attachments (owner). Subject, Marathi text, three links, reply-to and "no OTP in the email" not inspected by the agent. Resend delivery status NOT VERIFIED (F2) |
| 8 | Allowlist enforced on the deployed Worker (a non-allowlisted address is refused) | PASSED for OTP mail (2026-12-01): `POST /v1/email/send-otp` on the staging Worker for two `.invalid` addresses returned HTTP 502; D1 `email_verifications` unchanged (2 rows); two new `email_delivery_logs` rows, `failed`, 1 attempt, `recipient_not_allowlisted`, `provider_message_id` null (Resend was never called). Fulfilment mail is not separately exercisable on the deployed Worker: an order needs a verified OTP for the address, which the allowlist blocks. That path is covered by the automated allowlist tests. The two failed log rows remain in staging D1 (addresses `allowlist-test@example.invalid`, `allowlist-test2@example.invalid`) |
| 9 | Browser flow: landing, checkout, email OTP, terms, Razorpay Checkout, payment, status polling, fulfilment-ready page, three download buttons, files downloaded, hashes compared | Browser steps confirmed by owner. OTP row verified and consumed (D1). File hashes PASSED. Download-button path PASSED on the second order (section 0.9). Chrome/Firefox, not stated |
| 10 | Success page shows no download before the backend reports `fulfilment_ready`; a bearer status token is required | API half PASSED (2026-12-01): `GET /v1/orders/:reference/status` on the staging Worker without a token returned the same HTTP 404 for an unpaid order, a paid order and a non-existent reference. Browser half (private window, `/success/?ref=...`) NOT RUN yet; the owner has not reported it |
| 11 | Failed payment and abandoned payment paths in the browser | PASSED (owner-observed, D1-checked, 2026-12-01). Failed payment: Razorpay Test Mode window showed "Payment could not be completed" with a retry option; order `PHX-17W167EG6K5Q8X7FPR1K` stayed `created` with no payment row, no fulfilment job, no download token, no new webhook event, and no fulfilment email. Abandoned payment (same order, window closed with the X): checkout page showed "The payment window was closed. You have not been charged. You can continue to payment again.", email stayed verified, and D1 was unchanged (3 orders: 2 paid, 1 created; 2 payments, 2 jobs, 2 tokens, 4 webhook events, 0 refunds). The app's own `/failed/` page (shown only when a payment fails verification) was not displayed in either run and remains untested in the browser. Resend list not re-checked by the agent after this run |
| 12 | Android browser tests | NOT RUN |
| 13 | Full refund of a separate staging fixture order, signed `refund.processed` event, order `refunded`, token revoked, old links 403, pending/retry jobs cancelled | PASSED (2026-12-01). Order `PHX-JAKBMS8S3877ZP4WND0X` (payment `pay_U6oy6EYcoHXOFW`, 0 downloads beforehand, job `sent` 1 attempt, one live token) was fully refunded from the Razorpay Test Mode dashboard at about 15:06Z (refund `rfnd_U6pGgfFtCAzeex`, INR 99.00, `processed`). Razorpay delivered `refund.processed` (`U6pVSd8wdUU6az`) at 15:20:26Z, about 14 minutes later, HTTP 200. D1 afterwards: order `refunded` (`refunded_at` 15:20:26Z), payment `refunded` with 9900 refunded, one `refunds` row `rfnd_U6pGgfFtCAzeex` 9900 `processed`, token revoked (0 live, 1 revoked), webhook row `processed` with no error, no new fulfilment job or email (3 jobs, all `sent`). Old link opened in the browser by the owner: `download_revoked`, "This download link is no longer active.", no file, and the refused request was not counted. Pending/retry job cancellation was not exercised (the job had already been sent); covered by automated tests only |
| 14 | Scheduled retry: force a temporary email failure, order stays paid, downloads work, retry scheduled, exactly one successful email | NOT RUN |
| 15 | Token expiry, invalidation and reissue on staging | PARTLY PASSED (2026-12-01), on the deployed Worker with order 2's token: row set to an expired time returned HTTP 410, `revoked_at` set returned 403, and the restored row (original expiry 2026-12-04T11:05:35.810Z, `revoked_at` null) served the file again (200). These simulate the states by editing the token row, not by the operator procedure. **Reissue NOT RUN:** it needs the staging `DOWNLOAD_TOKEN_SECRET` to hash a new token, which the agent does not have; it is covered by the automated tests only |
| 16 | Per-asset allowance on staging: exhaust A4, phone and HTML still download | PASSED (2026-12-01), order 2 (limit 10 per file): A4 allowed 7 further downloads (3 to 10), the next returned HTTP 429, a refused request did not count; phone and HTML still returned 200 afterwards. All served files matched their stored SHA-256. D1: A4 10, phone 2, HTML 2, token total 14 (15 after one later restore check) |

Not to be done in any case: refunding the existing local INR 1,199 order `PHX-R1HD35DZZSFDEBB70YYT`, live refunds, Live Mode,
sending to any address other than the owner's, uploading v1.1 candidate files.
