# SEO Phase 1 build report

Branch `seo-guides-2027`. Built from `SEO_STRATEGY_AND_IMPLEMENTATION.md`, Sections E1 to E13, plus the owner decisions given at the start of the pass. Nothing was pushed, merged or deployed.

## Result

| Check | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run build` (production, `NEXT_PUBLIC_GA_ID=GTM-M7J6MPH6`) | Passes, TypeScript clean, 18 static pages |
| `npm run check:seo` (production) | Passed, 13 routes |
| Staging build (`NEXT_PUBLIC_APP_ENV=staging`, `fixture-planner`) + `check:seo -- --staging` | Passed. `robots.txt` is `Disallow: /`; no `fbevents.js`; no Google tag |
| Checker negative test | A deliberately wrong canonical in `out/` made the check fail with exit 1; restored, it passed again |
| `out/` left as | Production build |

The check script verifies, per route: one `<title>` equal to the registry value and at most 60 characters; description equal to the registry value and at most 155; canonical and `og:url` equal to `https://ssc.phixl.online<path>`; one `<h1>`; JSON-LD parses and has the expected types; FAQ count in JSON-LD equals the visible `<details>` count; `noindex` on the four transactional pages; no duplicate titles; the naming rules from B.5; every internal link resolves to a file in `out/`; `sitemap.xml` lists exactly the sitemap routes; `robots.txt` has the Sitemap line; `_headers` sets `noindex` for `*.pages.dev`; the exam schedule data matches the planner's own gap-day figures (20, 20 and 19).

## Owner decisions applied

1. **P2 items, both done.** `components/landing/Price.tsx` shows the catalogue price while the API call is in flight (verified: `₹99` is in `out/index.html`, no skeleton). `components/seo/StickyGuideCta.tsx` is on every guide (phones only, appears after 40% scroll, reports position `sticky`).
2. **Google tag wired.** `lib/analytics.ts` reads `NEXT_PUBLIC_GA_ID` with the same gating as the Meta Pixel (production build, not staging) and only accepts `GTM-…` or `G-…` IDs.
   - `GTM-` loads `https://www.googletagmanager.com/gtm.js?id=<ID>` asynchronously and sets `window.dataLayer`, `gtag()` and `gtag('js', new Date())`. It also pushes `gtm.start` and the `gtm.js` event, which the standard GTM snippet sends and GTM triggers rely on. A GTM `<noscript>` iframe is added under the same gating.
   - `G-` loads `gtag/js?id=<ID>` and calls `gtag('js', …)` and `gtag('config', '<ID>')`.
   - `GuideCta.tsx` and `StickyGuideCta.tsx` fire `gtag('event', 'guide_cta_click', {guide, position, destination})` and the Meta custom event `GuideCtaClick` with the same parameters.
   - `app/privacy/page.tsx` section 3 now has a Google (Tag Manager and Analytics) paragraph, the closing sentence mentions Google usage measurement, and "Last updated" is 5 December 2026.
3. **Semi-English:** no page, schema, FAQ or CTA mentions Semi-English. Everything says Marathi medium.
4. **`metadataBase`:** `app/layout.tsx` sets `metadataBase: new URL(`https://${PRODUCT.domain}`)`. For the `ssc-2027` product that is `https://ssc.phixl.online`, and the built HTML confirms it: canonical and `og:url` are absolute `https://ssc.phixl.online/...` on every page. I kept it derived from the catalogue instead of hard-coding the string, so the staging fixture (`staging-ssc.phixl.online`) still resolves to its own domain.
5. **Guardrails:** the Worker, checkout and payment logic, catalogue prices, `PRODUCT.seo` and the two untracked images in `public/` are untouched. No push, merge or deploy.

## Files

**Created**
- `lib/seo/routes.ts`, `lib/seo/examSchedule.ts` (dependency-free so the check script can load them), `lib/seo/schema.ts`, `lib/seo/faqs.ts`, `lib/seo/metadata.ts`, `lib/seo/ogImage.ts`
- `lib/analytics.ts`
- `components/seo/`: `JsonLd`, `GuidePage`, `GuideHeader`, `Breadcrumbs`, `GuideCta`, `StickyGuideCta`, `TrustStrip`, `FaqList`, `RelatedGuides`, `ExamTable`, `GapDaysTable`, `SampleSchedule`, `prose`
- `components/landing/FreeGuides.tsx`
- `app/(guides)/layout.tsx` and five pages: `maharashtra-ssc-board-time-table-2027`, `maharashtra-ssc-study-plan-2027`, `maharashtra-ssc-question-papers-revision-plan-2027`, `dahavi-velapatrak-2027`, `maharashtra-ssc-2027-gap-days-between-papers`
- `app/sitemap.ts`, `app/robots.ts`, `public/_headers`
- `app/checkout/layout.tsx`, `app/success/layout.tsx`, `app/failed/layout.tsx`, `app/payment-pending/layout.tsx` (noindex, follow)
- `scripts/check-seo.mjs`, `docs/SEO_PHASE_1_BUILD_REPORT.md`

**Modified**
- `app/layout.tsx`: removed the inherited `openGraph.url: "/"`; Search Console verification (only when `NEXT_PUBLIC_GSC_VERIFICATION` is set); Google tag; Organization and WebSite JSON-LD
- `app/page.tsx`: full metadata with canonical, Product JSON-LD, `FreeGuides` section
- `app/privacy/page.tsx`, `app/terms/page.tsx`, `app/refund-policy/page.tsx`: own title, description and canonical (privacy also the Google paragraph)
- `components/Shell.tsx`: footer row of the five guides
- `components/landing/Previews.tsx`: `export` added to `WeeklyCard`, `ExamGap`, `MistakeLog` (no behaviour change)
- `components/landing/Price.tsx`: catalogue-price fallback
- `lib/metaPixel.ts`: `trackCustomPixel`
- `package.json`: `check:seo`; `.env.example`: `NEXT_PUBLIC_GA_ID=GTM-M7J6MPH6` and an empty `NEXT_PUBLIC_GSC_VERIFICATION`

## Deviations from the blueprint

- **Added `components/seo/GuidePage.tsx`,** a shared frame (breadcrumb, H1, summary, FAQ, bottom CTA, related guides, disclaimer, JSON-LD, sticky bar), and `components/seo/prose.tsx`. This avoids repeating the frame five times. Each page still places its own mid CTA after its first free block.
- **Paper-pattern table (C.3) left out.** The blueprint says to publish it only after the owner confirms the 80/20 split (task O1), which has not been confirmed. The page tells readers to ask their teacher for each subject's blueprint instead.
- **Policy pages got their own titles and descriptions,** not only a canonical, so they no longer share the home title. They are registered in `lib/seo/routes.ts` with `kind: "policy"`.
- **Exam-day checklist** drops "transparent bottle" and similar specifics that the blueprint listed without a source. It now says "any other items your school has listed".
- **Open Graph image** is still the 2752×1536 WebP fallback because `public/og/ssc-2027-planner-1200x630.jpg` does not exist yet (owner task O3). `lib/seo/ogImage.ts` switches to the JPG automatically on the next build once the file is added.
- **The optional hub `FAQPage` JSON-LD** was not added. The home page has `Product`, `Organization` and `WebSite` only.
- **`check:seo` runs with `--experimental-strip-types`,** like the other scripts here. Node prints a harmless `MODULE_TYPELESS_PACKAGE_JSON` warning.

## Not done, and needs the owner

- **Visual check at 375 px and 1280 px** (Marathi conjuncts, table scrolling, sticky bar, CTA targets) was not done: there is no browser in this environment. Run `npx serve out` and look at the five guides before deploying.
- **O1: verify the dates** against the Board PDF dated 07/11/2026. Secondary sources disagree on the last paper (11 vs 15 March). The pages use 15 March, as the planner does.
- **O2:** the GTM ID is set in `.env.example`. A build only includes the tag if `NEXT_PUBLIC_GA_ID` is set in the shell that runs `npm run build` (`.env.local` does not set it, and I did not edit it). The Search Console token is still needed for `NEXT_PUBLIC_GSC_VERIFICATION`.
- **GTM page views:** with a GTM container, page views for client-side navigation need a History Change trigger in the container (or GA4 enhanced measurement in the GA4 stream). The code does not send route-change events itself.
- **O3** (OG image), **O4** (native-speaker proofread of the Marathi page and CTAs) and **O6** (optional author note) remain open.
- **`googled03bdba31c4d8774.html`** appeared untracked in the repo root during this pass. It is a Search Console HTML-file verification file that I did not create. It is in the root, not in `public/`, so it would not be served. I left it uncommitted and unmoved. If you want to use file verification, move it to `public/` yourself; the planned HTML-tag verification needs no file.
- **Deploy** (E14) is the owner's step: production build with `NEXT_PUBLIC_GA_ID` set, then `npx wrangler pages deploy ..\..\out --project-name phixl-ssc --branch main` from `workers/commerce-api`. After deploying, confirm `curl -I https://phixl-ssc.pages.dev/` returns `X-Robots-Tag: noindex`.
