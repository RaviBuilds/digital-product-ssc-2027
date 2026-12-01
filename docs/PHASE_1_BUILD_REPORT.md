# Phase 1 Build Report

## Audit of the starting repository
- Next.js 16.4.6 (App Router, Turbopack), React 19.3, Tailwind 4.3.3, TypeScript 5. Blank create-next-app starter.
- The Git root is the parent folder `E:\Digital Products`, not `phixl-digital-store`. Sibling folders (`planner`, `sources`, `dist`, `docs`) are untracked or modified and were not touched.
- `next.config.ts` enabled `cacheComponents`, `partialPrefetching` and `experimental.agentFeedback`. These target the server runtime, so they were removed and `output: "export"` was added.
- `next/font/google` was removed from the layout in favour of a system font stack (works offline, no build-time font fetch).
- The existing Next.js setup was otherwise kept at the repo root.

## Files created or changed
- `next.config.ts`, `tsconfig.json` (path aliases), `.gitignore` (secrets), `.env.example`, `package.json` (scripts)
- `app/layout.tsx`, `app/page.tsx`, `app/globals.css`, `app/{checkout,success,failed,payment-pending,privacy,terms,refund-policy}/page.tsx`
- `components/Shell.tsx`, `lib/config.ts`
- `packages/shared-types/`, `packages/product-catalog/`
- `workers/commerce-api/`: `src/index.ts`, `wrangler.toml`, `migrations/0001_init.sql`, `.dev.vars.example`, `test/products.test.ts`, config files
- `scripts/seed-products.mjs`
- `docs/PHIXL_COMMERCE_ARCHITECTURE.md`, `docs/PHASE_1_BUILD_REPORT.md`, `README.md`

## Dependencies installed
Worker only (`workers/commerce-api`): `wrangler`, `vitest`, `typescript`, `@cloudflare/workers-types`. Frontend dependencies are unchanged.

## Build and test results
- `npm run build`: static export succeeded, 11 pages, output in `out/`.
- Worker `tsc --noEmit`: clean. `vitest run`: 4 of 4 pass (product lookup, no R2 key leak, CORS rejection including the root domain, preflight).
- The seed script generates SQL. The migration SQL has **not yet been applied** to a D1 database.
- A scan of `out/` found no secrets or R2 keys.

## Not done on purpose
No live payments, no real credentials, no PDFs uploaded to R2, no deployment, no DNS changes.

## Placeholders to replace
The landing previews and cover are marked as placeholders. The privacy, terms and refund pages are draft placeholders that the owner must supply. No testimonials exist, so that section is hidden.

## Cloudflare resources still needing dashboard setup
1. D1 database `phixl-commerce` (put its id in `wrangler.toml`), then apply migrations.
2. Private R2 bucket `phixl-digital-products` (no public access, no custom domain).
3. Worker `phixl-commerce-api` with custom domain `api.phixl.online`.
4. Pages project for `ssc.phixl.online` with `NEXT_PUBLIC_PRODUCT_SLUG=ssc-2027`.
5. Resend domain `mail.phixl.online` DNS records (new subdomain records only).

## Credentials still required
The owner enters these with `wrangler secret put`: Razorpay test key id and secret, a separate Razorpay webhook secret, and the Resend API key. `OTP_HASH_SECRET` and `DOWNLOAD_TOKEN_SECRET` are generated locally.

## Phase 2 next steps
1. Add schema validation, the error helper and D1-based rate limiting.
2. OTP send and verify with Resend and a keyed hash.
3. `POST /v1/orders` with Razorpay order creation and the email-verification check.
4. Checkout page: OTP UI, Razorpay Standard Checkout, email prefill.
5. `POST /v1/payments/verify` with signature and status check.
6. Webhook handler with raw-body verification and idempotency.
7. Download tokens, R2 streaming and `/success` polling.
8. Email outbox with scheduled retry.
9. Full test suite from section 15, then Razorpay Test Mode end to end.
10. Upload the approved v1.1 PDFs and replace placeholder content. Live keys only after all tests pass.

## Corrections after Phase 1.5

See docs/PHASE_1_5_INTEGRATION_REPORT.md. Items above that changed:

- Git root: the project has since moved to E:\phixl-digital-store, which is **not** a Git repository. The note about E:\Digital Products is out of date.
- Seed and migration: the migration is now applied to Wrangler's local D1, and the seed was run twice against that database (previously only tested on standalone SQLite).
- The Worker's GET /v1/products/:slug read a hardcoded catalogue in Phase 1. It now reads from D1.
