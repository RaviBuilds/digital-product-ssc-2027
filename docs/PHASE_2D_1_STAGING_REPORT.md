# Phase 2D.1: staging environment and end-to-end delivery validation

## Result

Staging resources are **now created and deployed** (update 2026-11-26): D1 with migrations 0001..0006, private R2 bucket, Worker and Pages
project on workers.dev and pages.dev, fixture product seeded and published, basic API checks passed (fixture 200, SSC slug 404, unsigned webhook 400,
CORS allowed only for the Pages origin). Still pending: the owner-supplied Razorpay Test keys and Resend key, the Razorpay Test Mode webhook, and
review of the URLs and inventory. Registering the webhook, setting those secrets and receiving real email need the owner's access. Consequently the real-webhook, real-email, browser and refund
validations are **NOT RUN** (see `docs/STAGING_END_TO_END_TEST_REPORT.md`). No test was marked passed from synthetic evidence.

## Evidence categories

- **Automated tests:** 309 Worker tests passed (was 300). Lint, both typechecks and the default and staging Next.js builds passed.
- **Local integration:** the Phase 2D local run (real local Worker, D1, R2) is as reported in `PHASE_2D_FULFILMENT_REPORT.md`. It was not repeated here.
- **Actual staging webhook:** NOT RUN.
- **Actual email received:** NOT RUN.
- **Browser tests:** NOT RUN. **Android tests:** NOT RUN. **Refund tests on staging:** NOT RUN.

## Exact staging URLs

API `https://phixl-commerce-api-staging.write2ravi14.workers.dev`, storefront `https://phixl-staging.pages.dev`. No custom domain, DNS or nameserver change. The public sales domain `ssc.phixl.online` was not deployed or touched.

## What changed

| Change | Files |
| --- | --- |
| Independent download allowance per asset (10 each by default). Migration `0006` adds `download_asset_counts` plus triggers that keep `download_tokens.download_count` as a total. `max_downloads` now means per asset. Operator reissue is unchanged and gives a fresh token with fresh counters. | `migrations/0006_per_asset_download_counters.sql`, `src/downloads.ts` |
| Staging email allowlist enforced by the Worker for OTP and fulfilment mail, fail closed, permanent (non-retried) failure for blocked recipients | `src/email.ts`, `src/index.ts` |
| `EXTRA_ALLOWED_ORIGINS` (staging/development only, HTTPS only) for a Pages preview origin | `src/index.ts` |
| 256-bit random row ids for new download-token rows and new orders (the status and download tokens are HMACs of these ids). Older rows keep 96 bits and keep working | `src/security.ts`, `src/downloadTokens.ts`, `src/orders.ts` |
| Confirmation email rewritten in simple Marathi with English labels, your proposed greeting and subject, per-file allowance wording, no OTP | `src/confirmationEmail.ts` |
| Staging fixture product (`fixture-planner`, release `stg1`, assets `a4`, `phone`, `html`), outside the production catalogue and only buildable with `NEXT_PUBLIC_APP_ENV=staging` | `packages/product-catalog/src/staging.ts`, `lib/config.ts` |
| Idempotent staging-only seed, config isolation check, npm scripts, worker `deploy:staging` and `db:migrate:staging` | `scripts/staging-seed.mjs`, `scripts/staging-check.mjs`, `scripts/lib/staging.mjs` |
| Staging section of `wrangler.toml` (allowlist, origins, notes), `.env.staging.example`, ignore rules for nested `node_modules` and `.wrangler` | `wrangler.toml`, `.gitignore` |
| FAQ entry on the allowance and its limits | `packages/product-catalog/src/index.ts` |

Not rewritten: payment, webhook, outbox and token code that already worked locally.

## Requirement-by-requirement notes

- **Token security.** Download token = HMAC-SHA-256(`DOWNLOAD_TOKEN_SECRET`, `download-token:v1:` + row id), 256 bits. New row ids have 256 bits of
  CSPRNG entropy (`crypto.getRandomValues`, 32 bytes). Only a second keyed hash is stored. Rotation of the secret invalidates all issued links
  (documented in `STAGING_RESOURCE_INVENTORY.md`). A key-version overlap was **not** implemented, with the reason and the design recorded there.
  Existing fixture links are unaffected by this phase because derivation did not change.
- **Rate limits** are unchanged and still applied: OTP, order creation, payment verification, status reads and downloads (300 per 15 minutes per IP hash).
- **Refund and product policy** (kept as is; enforced by code and tests): a full refund revokes all future download access; a partial refund keeps access
  unless a separately approved policy says otherwise; withdrawing a product does not revoke prior purchasers; superseded releases stay available to
  their original buyers; an order stays pinned to the purchased release. Files already downloaded and email attachments already delivered
  **cannot be recalled**. The `/terms` and `/refund-policy` pages are still the owner's placeholders. I did not write legal text. The final
  pages must state the five rules above and the no-recall statement in plain, unambiguous words.
- **Existing local order `PHX-R1HD35DZZSFDEBB70YYT`** (paid, draft v1.1): not fulfilled, no tokens, no candidate upload, pin unchanged, no email, not refunded. Kept as a payment-verification record.
- **Git.** The folder was not a repository. Initialised at `E:\phixl-digital-store` only (`git rev-parse --show-toplevel` confirms), branch `main`, **no commit made, no remote, nothing pushed**.
  `.dev.vars`, `.env*` (except the two `.example` files), `.wrangler`, `node_modules`, `.next`, `out` and generated files are ignored (checked with `git check-ignore`). A scan of the 100 trackable
  files found no key-shaped values. `E:\Digital Products` was not touched.
- **Production boundary:** no production D1 or R2 use, no v1.1 candidate upload, no Live Mode, no live credential change, no site publication, no mail to a real customer, no cron enabled.

## Remaining production blockers

1. Staging must be created and the NOT RUN items in the end-to-end report performed, in particular the real signed webhook, the real email in Gmail, the browser flow and the refund.
2. Final Terms and Refund pages from the owner, stating the policy rules and the no-recall statement.
3. Final v1.1 planner files and their human sign-offs; upload and publish them to the production bucket only after that.
4. Production D1 and R2 created and migrated (0001..0006); the production `database_id` in `wrangler.toml` is still the zero placeholder.
5. Production secrets (`DOWNLOAD_TOKEN_SECRET`, `OTP_HASH_SECRET`, Resend, and Razorpay **Live** keys and webhook secret) and a deliberate, approved move out of Test Mode. The Worker currently refuses anything but Test Mode.
6. Decision and approval for the production cron trigger (procedure in the inventory).
7. DNS and custom domains for `ssc.phixl.online` and `api.phixl.online` without changing nameservers or root records.
8. Migrate the local D1 to 0006 before local use (not done here, to leave the local â‚¹99 data untouched).

## What the owner needs to do next

`wrangler login`, then follow "Deploy sequence" in `docs/STAGING_RESOURCE_INVENTORY.md`, then the Razorpay dashboard procedure there. After that the end-to-end plan can be run and this report updated.
