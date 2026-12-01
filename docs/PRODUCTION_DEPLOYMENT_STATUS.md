# Production deployment status

Date: 2026-12-01. Mode: **Razorpay Test Mode only. Live Mode is off.** The SSC product is **inactive**, so the production API refuses every browser origin.

## What exists in production (Cloudflare account `write2ravi14`)

| Item | Value | State |
| --- | --- | --- |
| Worker | `phixl-commerce-api`, `https://phixl-commerce-api.write2ravi14.workers.dev` | Deployed 2026-12-01 (`wrangler deploy --env production`), no cron, no custom domain |
| D1 | `phixl-commerce`, id `0bc55d32-4b7e-4de3-9976-c6dc07484d47` | Migrations 0001 to 0006 applied. 1 product (`ssc-2027`, `active = 0`, INR 99), release `v1.1` as **draft**, 3 asset rows with no files, 0 orders |
| R2 | `phixl-digital-products` | Created, private (no public access, no r2.dev, no custom domain), empty |
| Secrets set | `OTP_HASH_SECRET`, `DOWNLOAD_TOKEN_SECRET` | Random 256-bit values generated and uploaded by the agent; never printed. **Do not rotate casually**: rotating `DOWNLOAD_TOKEN_SECRET` invalidates every issued link |
| Secrets missing | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RESEND_API_KEY` | Owner sets these (see below). Until then payments, webhooks and email fail closed |
| Config | `[env.production]` in `workers/commerce-api/wrangler.toml` | `ENVIRONMENT = "production"`, `RAZORPAY_MODE = "test"`. The top-level block is the local-dev default and must not be deployed |
| Isolation check | `node scripts/staging-check.mjs --isolation` | Passes (now reads `[env.production]`, and fails if production is not `production` or not `test` mode) |
| Policy pages | `/terms`, `/refund-policy`, `/privacy` | Drafted 2026-12-01 (see "Owner review"). Consent version bumped to `terms-refund-v2` |

Smoke test on 2026-12-01 (before any secrets for Razorpay or Resend): unknown token returns 404, webhook without secret returns 500 (fails closed), and every browser origin returns 403 because no product is active. The 403 is intended.

## API hostname: decision needed

`phixl.online` uses Hostinger parking nameservers. A Worker custom domain requires the zone to be active on Cloudflare, so `api.phixl.online` **cannot** be attached with a DNS record at Hostinger. Options:

1. **Launch on the workers.dev URL** (configured now; no DNS change). Customer emails and the Razorpay webhook use `https://phixl-commerce-api.write2ravi14.workers.dev`. Links already emailed keep working if a custom domain is added later, because the workers.dev address stays live.
2. Move `phixl.online` nameservers to Cloudflare. Rejected for now: the root domain hosts another app and the rule is never to change it.
3. Cloudflare partial (CNAME) setup or Cloudflare for SaaS custom hostnames. Needs a paid plan or an extra Cloudflare-hosted domain.

Do not proxy the API through the storefront host: the Worker requires `CF-Connecting-IP` in production for per-client rate limits, and a proxy would give every customer the proxy's address.

## Owner steps, in order

1. **Secrets** (run in your own terminal, in `workers/commerce-api`; each command prompts and hides the value; never paste into chat or files):
   ```
   npx wrangler secret put RAZORPAY_KEY_ID         --env production   # rzp_test_...
   npx wrangler secret put RAZORPAY_KEY_SECRET     --env production
   npx wrangler secret put RAZORPAY_WEBHOOK_SECRET --env production   # a NEW random value, used again in step 2
   npx wrangler secret put RESEND_API_KEY          --env production
   ```
2. **Razorpay Test Mode webhook** for production: URL `https://phixl-commerce-api.write2ravi14.workers.dev/v1/webhooks/razorpay`, secret = the value from step 1, events exactly `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`. Keep the staging webhook as it is. Razorpay delivered `refund.processed` about 14 minutes late on staging, so allow for that.
3. **Storefront on Vercel** (project for `ssc.phixl.online`): build `npm run build`, output directory `out`, environment `NEXT_PUBLIC_PRODUCT_SLUG=ssc-2027` and `NEXT_PUBLIC_API_BASE_URL=https://phixl-commerce-api.write2ravi14.workers.dev`. Do not set `NEXT_PUBLIC_APP_ENV`. A lookup on 2026-12-01 returned no DNS record for `ssc.phixl.online`; confirm the record is saved at Hostinger and has propagated.
4. **Final v1.1 planner files** and the six human sign-offs. Upload with `npm run upload:assets` (production needs `--confirm-production ssc-2027@v1.1`), then publish with `npm run release` (needs `--confirm`). Do not publish before the sign-offs.
5. **Activate the product** (agent, on request): `UPDATE products SET active = 1 WHERE slug = 'ssc-2027'` on the production D1. Only after steps 1 to 4.
6. **One real Test Mode purchase on production**, then a full refund, checked as on staging.
7. **Live Mode** is a separate approval: Razorpay account activation, Live keys, a Live webhook with its own secret, and a code change (the Worker currently refuses anything but Test Mode). Then one small Live payment and refund.

## Owner review: policy pages

The agent wrote these pages. They are drafts for the owner, not legal advice. The wording rests on these choices, which are the owner's to change:

- Refunds only for non-delivery, unusable files, duplicate payment or an order cancelled by PHIXL. No refund for change of mind after delivery. Request within 7 days; reply target 2 working days.
- Links last 72 hours; 10 downloads per file; a full refund ends access; a partial refund does not; delivered files and attachments cannot be recalled.
- Jurisdiction: India, courts in Maharashtra. Support address: the product's support email.
- No legal entity name, address or GST number appears, because none exists in the project. Add them if you have them.

## Known open items

- **F5:** refunds are applied only by the `refund.processed` webhook; there is no polling fallback. A late or lost event leaves a refunded order's links working until expiry (72 hours).
- Test 12 (Android), test 14 (scheduled email retry; cron is off), the browser half of test 10, and operator reissue on staging were not run. See `STAGING_END_TO_END_TEST_REPORT.md`.
- The production build bundles the unused staging fixture catalogue text (`fixture-planner`, "STAGING TEST") in four JS chunks. It cannot be selected without `NEXT_PUBLIC_APP_ENV=staging`. No secret or key appears in `out/`.
