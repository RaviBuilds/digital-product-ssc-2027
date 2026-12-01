# PHIXL Digital Store

Reusable digital-product commerce. A static Next.js storefront (Cloudflare Pages) plus one shared Cloudflare Worker backend. First product: SSC 2027 Marathi Study Planner at https://ssc.phixl.online. See `docs/PHIXL_COMMERCE_ARCHITECTURE.md`.

The root domain `phixl.online` hosts a separate app. Never change it or its DNS.

## Frontend setup
```
npm install
copy .env.example .env.local
npm run build
```
`npm run build` writes the static export to `out/`. Start the local dev server with the `dev` script in `package.json`.
The product is chosen at build time by `NEXT_PUBLIC_PRODUCT_SLUG` (default `ssc-2027`).

## Worker setup
```
cd workers/commerce-api
npm install
copy .dev.vars.example .dev.vars
npx wrangler d1 create phixl-commerce
npm run db:migrate:local
cd ../..
npm run seed:sql > workers/commerce-api/seed.sql
cd workers/commerce-api
npx wrangler d1 execute DB --local --file=seed.sql
npm test
```
Fill `.dev.vars` with test values only and never commit it. Paste the id printed by `d1 create` into `wrangler.toml`. Add secrets for deployed environments with `wrangler secret put` (see the architecture doc). Do not paste credentials into chat or source files.

## Deploy frontend (Cloudflare Pages)
Build command `npm run build`, output directory `out`. Environment: `NEXT_PUBLIC_PRODUCT_SLUG=ssc-2027`, `NEXT_PUBLIC_API_BASE_URL=https://api.phixl.online`. Custom domain `ssc.phixl.online`.

## Status
Phases 1 to 2D are built in Test Mode: email OTP, Razorpay Test Mode checkout, verified payment state, and digital product fulfilment (secure downloads and email delivery). No live payments. Start with `docs/PHASE_2D_FULFILMENT_REPORT.md`; earlier reports are in `docs/`.
