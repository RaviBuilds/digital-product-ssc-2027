# Staging resource inventory

Status: **staging resources were created on 2026-11-26** (Cloudflare account `f8734cc0084d124e2a3006408a44d0f4`). The Razorpay Test Mode
webhook, the real payment and fulfilment test are still pending the owner's review. The owner has set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RESEND_API_KEY`. Nothing here points at a production resource, and `npm run staging:check` enforces that.

## Resources

| Resource | Name | Status | Create with |
| --- | --- | --- | --- |
| Worker | `phixl-commerce-api-staging` | DEPLOYED, `https://phixl-commerce-api-staging.write2ravi14.workers.dev`, no cron, no custom domain | `npm --prefix workers/commerce-api run deploy:staging` |
| D1 database | `phixl-commerce-staging` | CREATED (id `68a6f276-2fa0-4268-a09b-6c2b8f7e10f7`, APAC), migrations 0001..0006 applied, not yet seeded | `cd workers/commerce-api && npx wrangler d1 create phixl-commerce-staging`, then paste the id into `[[env.staging.d1_databases]]` |
| R2 bucket (private) | `phixl-digital-products-staging` | CREATED 2026-11-26, private (no public access, no custom domain, no r2.dev), 3 fixture assets uploaded and SHA-256 verified | `npx wrangler r2 bucket create phixl-digital-products-staging` (no public access, no custom domain, no r2.dev URL) |
| Pages project (frontend) | `phixl-staging` | DEPLOYED (direct upload), `https://phixl-staging.pages.dev`, built with `NEXT_PUBLIC_APP_ENV=staging` | Cloudflare dashboard, see "Frontend" |
| Razorpay webhook (Test Mode) | `<staging API origin>/v1/webhooks/razorpay` | REGISTERED in Test Mode by the owner (2026-11-26), events: payment.captured, payment.failed, order.paid, refund.processed. Secret held only in Razorpay and as the staging Worker secret | dashboard, see "Razorpay" |
| Resend | existing key, sender `orders@mail.phixl.online` | EXISTING (local use only so far) | n/a |

Production resources that staging must never touch: Worker `phixl-commerce-api`, D1 `phixl-commerce`, bucket
`phixl-digital-products`, domain `ssc.phixl.online`.

## URLs

| Purpose | Preferred | Fallback (use if the preferred one needs DNS changes) |
| --- | --- | --- |
| Staging API | `https://api-staging.phixl.online` | `https://phixl-commerce-api-staging.<account-subdomain>.workers.dev` |
| Staging storefront | `https://staging-ssc.phixl.online` | `https://<pages-project>.pages.dev` |

**Neither preferred domain is attached.** I could not check whether the `phixl.online` zone is on Cloudflare, and attaching a
domain needs an authenticated session. Attaching a *Worker custom domain* or a *Pages custom domain* for one new hostname adds a
single record and does not change nameservers or any root-domain record. If the dashboard proposes anything else (nameserver
change, apex record), stop and use the fallback URLs. If the Pages preview URL is used, put it in `EXTRA_ALLOWED_ORIGINS`
(see below), because the Worker only allows the product domain from D1 (`staging-ssc.phixl.online`) automatically.

## Staging configuration (already in `workers/commerce-api/wrangler.toml`, `[env.staging]`)

- `ENVIRONMENT=staging`, `RAZORPAY_MODE=test`. The Worker refuses live keys in any case.
- Own D1 binding `DB`, own R2 binding `FILES`. Bindings and vars are not inherited, so they are repeated.
- `PUBLIC_API_BASE_URL`: **placeholder, set to the staging Worker origin after the first deploy.**
- `STAGING_EMAIL_ALLOWLIST="write2ravi14@gmail.com"`: the Worker itself refuses to email any other address on staging (OTP and
  fulfilment mail). An empty value blocks every email.
- `EXTRA_ALLOWED_ORIGINS=""`: extra HTTPS browser origins (the Pages preview URL). Ignored in production.
- No `crons` trigger. See "Scheduled outbox".

## Secrets (per environment, never in files)

Set each with `npx wrangler secret put NAME --env staging` and paste the value when prompted. Do not paste values into chat or logs.

| Secret | Value for staging |
| --- | --- |
| `RAZORPAY_KEY_ID` | the existing Test Mode key id (`rzp_test_...`) |
| `RAZORPAY_KEY_SECRET` | the existing Test Mode key secret |
| `RAZORPAY_WEBHOOK_SECRET` | a NEW random string created for the staging webhook. Never the API key secret. Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `RESEND_API_KEY` | the existing Resend key (sending domain `mail.phixl.online` already verified) |
| `OTP_HASH_SECRET` | NEW random value, different from local and production |
| `DOWNLOAD_TOKEN_SECRET` | NEW random value, different from local and production |

Do not set `FULFILMENT_EMAIL_MODE` on staging: dry-run is honoured only when `ENVIRONMENT=development`, and a dry run is not real
email success.

## Razorpay Test Mode: webhook (dashboard procedure)

1. Dashboard, switch the mode toggle to **Test Mode** (top of the page). Confirm the banner says Test Mode.
2. Account & Settings, **Webhooks**, **Add New Webhook** (Test Mode).
3. Webhook URL: `<staging API origin>/v1/webhooks/razorpay`. HTTPS only. Do not register `localhost`.
4. Secret: the staging webhook secret generated above (same value you stored with `wrangler secret put RAZORPAY_WEBHOOK_SECRET --env staging`).
5. Active events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`. No others (the Worker ignores unknown events).
6. Save. Do not touch Live Mode.
7. Later, **Webhooks, your webhook, Logs** shows deliveries and has a **Retry** action. That is the control for the duplicate-delivery test.

## Deploy sequence

```
npm run staging:check -- --isolation          # isolation only, placeholders allowed
cd workers/commerce-api
npx wrangler login                             # interactive, owner only
npx wrangler d1 create phixl-commerce-staging  # paste the id into wrangler.toml
npx wrangler r2 bucket create phixl-digital-products-staging
npm run db:migrate:staging                     # applies 0001..0006 in order to the STAGING D1
# set the six secrets (above)
npm run deploy:staging                         # note the workers.dev URL, put it in PUBLIC_API_BASE_URL, deploy again
cd ../..
npm run staging:check                          # now also checks the placeholders are gone
node --experimental-strip-types scripts/staging-seed.mjs --apply
node scripts/upload-release-assets.mjs --product fixture-planner --release stg1 --dir workers/commerce-api/.wrangler/fixtures/staging --target staging
node scripts/release-admin.mjs publish --product fixture-planner --release stg1 --target staging --confirm fixture-planner@stg1
```

`staging-seed.mjs` has no target option. It is hard-wired to `--env staging`, refuses unless the staging config check passes, and
its SQL is `ON CONFLICT DO NOTHING`, so a rerun changes nothing. The fixture product is in `packages/product-catalog/src/staging.ts`,
which the production seed (`seed-products.mjs`) does not import. The upload script already verifies SHA-256 by reading each object
back from R2. The `--target staging` bucket name is fixed in `scripts/lib/common.mjs`.

## Frontend

Build variables are in `.env.staging.example`. In a Cloudflare Pages project connected to this repository (or by direct upload of `out/`):

```
NEXT_PUBLIC_PRODUCT_SLUG=fixture-planner
NEXT_PUBLIC_APP_ENV=staging
NEXT_PUBLIC_API_BASE_URL=<staging API origin>
```

Build command `npm run build`, output directory `out`. A build with `fixture-planner` and without `NEXT_PUBLIC_APP_ENV=staging`
fails on purpose (checked). Do not attach `ssc.phixl.online` to this project.

## Scheduled outbox (cron)

Currently commented out in both the production and the staging sections. To test on staging, uncomment only
`[env.staging.triggers] crons = ["*/5 * * * *"]`, redeploy staging, and remove it again afterwards if you do not want the
background runs. `npm run staging:check` fails if a trigger is active on production or (unnoticed) on staging.

To enable it on production **after written approval and a passed staging retry test**:
1. Re-read the cost note in `wrangler.toml` (about 8,640 invocations per month at 5 minutes, plus D1 and R2 work per run).
2. Uncomment `[triggers] crons = [...]` in the production section only, with the interval you chose.
3. `npx wrangler deploy` (production), then watch `npx wrangler tail` for the `[reconcile]` and `[fulfilment]` log lines.
4. To turn it off, comment the block again and redeploy.

## Rotating `DOWNLOAD_TOKEN_SECRET`

Download links are derived from the secret. **Changing it invalidates every link already issued** (the lookup hash no longer
matches), and the outbox then fails loudly with `token_secret_mismatch` instead of emailing a dead link. After a rotation, reissue
links for open orders with `node scripts/fulfilment-admin.mjs reissue --order-reference PHX-... --apply`. Overlapping old and new
secrets (a key-version field) is **not implemented**: it would touch the status route, the download route and the outbox, and
the project has no live customers whose links would be lost. If rotation without reissue becomes a requirement, add a
`key_version` column to `download_tokens` and a `DOWNLOAD_TOKEN_SECRET_PREVIOUS` secret that the lookup tries second.

## Staging secrets status (names only, values are never recorded)

| Secret | Status |
| --- | --- |
| RAZORPAY_WEBHOOK_SECRET | SET, random 256-bit, independent of the key secret. The value was not saved anywhere. **Rotate it in one step when registering the webhook** (generate, wrangler secret put ... --env staging, paste the same value into the Razorpay Test Mode webhook) |
| OTP_HASH_SECRET | SET, random 256-bit |
| DOWNLOAD_TOKEN_SECRET | SET, random 256-bit |
| RAZORPAY_KEY_ID | NOT SET (owner, Test Mode zp_test_...) |
| RAZORPAY_KEY_SECRET | NOT SET (owner, Test Mode) |
| RESEND_API_KEY | NOT SET (owner) |

## Database and fixture

Staging D1 id 68a6f276-2fa0-4268-a09b-6c2b8f7e10f7 (APAC). Migrations 0001..0006 applied. Seeded only ixture-planner (release stg1, published). The SSC product is not in the staging database.

## Webhook events the staging Worker actually handles (read from `src/webhooks.ts`, 2026-11-26)

Endpoint: `POST https://phixl-commerce-api-staging.write2ravi14.workers.dev/v1/webhooks/razorpay`. `SUPPORTED_EVENTS` has exactly four entries. Any other
verified event is recorded as `ignored` (`unsupported_event`) and answered 200.

| Event | Effect | Needed? |
| --- | --- | --- |
| `payment.captured` | Marks the payment captured and the order paid, if order, amount (INR) and capture status all match | Minimum, successful payment |
| `order.paid` | Same effect, and additionally checks the order entity (id, receipt, fully paid) | Optional. Redundant with `payment.captured`, safe to enable (handlers are idempotent) |
| `payment.failed` | Records a failure on an open payment. Never downgrades a captured or refunded payment. The order stays open for a retry | Minimum, failed payment |
| `refund.processed` | Records the refund (status must be `processed`, amount must not exceed the order) and revokes download access on a full refund | Minimum, refunds. The only code path that writes refunds |

Not handled (ignored if enabled): `payment.authorized`, `refund.created`, `refund.failed`, `refund.speed_changed`, `order.notification.*` and every other event.
The webhook also checks: `RAZORPAY_MODE` must be `test`; the webhook secret must exist and differ from the key secret; the HMAC-SHA256 of the raw body must match
`X-Razorpay-Signature`; `X-Razorpay-Event-Id` deduplicates deliveries. Select exactly the four events above in Test Mode.

## Token and download limits (read from code)

- Order id: 256 bits from `crypto.getRandomValues`. Status token: HMAC-SHA-256 of that id, 64 hex characters. Only a keyed hash is stored. Valid 24 hours.
- Download token: HMAC-SHA-256 of a 256-bit row id, 64 hex characters. Staging limits: 72 hours, 10 downloads per asset (`DOWNLOAD_TOKEN_TTL_HOURS`, `DOWNLOAD_MAX_COUNT`).
- Per-asset counting: table `download_asset_counts` (migration 0006), consumed by one conditional upsert that re-checks revoked, expiry, paid order, no refund and `count < max`.

## Email sender

Sender is per product, from D1 `products.config_json.email.fromAddress`. The staging fixture uses `orders@mail.phixl.online`, reply-to `write2ravi14@gmail.com`.
Sending goes through Resend, and on staging through the recipient allowlist. Whether `mail.phixl.online` is verified in Resend can only be confirmed in the Resend dashboard (Domains).