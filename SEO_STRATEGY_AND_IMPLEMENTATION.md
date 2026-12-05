# SEO Strategy and Implementation Blueprint: ssc.phixl.online (SSC 2027)

Prepared: 5 December 2026 (planning only; no application code was changed).
Audience: the owner (review), then the implementing agent (build in one pass, Section E).

Product facts used throughout come from the repository (`components/landing/content.ts`, `components/landing/Metrics.tsx`, `components/landing/Previews.tsx`, `packages/product-catalog/src/index.ts`). Exam facts come from the sources listed in Appendix 2. Where the two disagree or a fact is unverified, the document says so.

---

## 0. Summary of decisions

1. **The site is already prerendered.** It is a Next.js 16.4.6 App Router static export (`output: "export"`) on Cloudflare Pages. Googlebot already gets full HTML. No SSR or prerender service is needed. The gaps are metadata, discovery and structured data: no `robots.txt`, no `sitemap.xml`, no canonical tags, no JSON-LD, transactional pages are indexable, and the `phixl-ssc.pages.dev` duplicate host is indexable.
2. **Use 5 spokes, not 4, and re-scope them.** Spoke 1 (time table) and Spoke 2 (exam date) target the same SERP, so they would cannibalize each other. Merge "time table" and "exam date" into Spoke 1. Turn Spoke 2 into the 60-day study-plan page. Replace the English "marathi medium study planner" spoke, which would cannibalize the home page, with a Marathi-script page. Add a "gap days between papers" page, because it is the planner's strongest differentiator and a low-competition query.
3. **Do not compete on head terms in 60 days.** "maharashtra ssc board time table 2027" is held by PW, Aakash, Vedantu, Indian Express, Times Now, Shiksha and Jagran. Spoke 1 still matters as the date reference every other page links to, and for long-tail variants. The fast wins are Marathi-script queries, the 60-day plan (the SERP is mostly Quora threads) and the gap-days query.
4. **FAQPage markup will not produce FAQ rich results.** Google limited them to government and health sites in August 2023 and, per several 2026 reports, stopped showing them entirely on 7 May 2026. Keep the visible FAQs and the JSON-LD (it is valid, harmless, and gives AI answer engines clean Q&A pairs), but do not plan CTR gains from FAQ snippets.
5. **Spoke 3 must not promise question-paper PDFs.** The planner does not include question papers (`content.ts` FAQ). Re-hosting board papers is a copyright risk. The page targets "how to practise with question papers" and links to official sources. This also avoids buyers purchasing under a false impression, which matters because the refund policy excludes change-of-mind refunds.

---

## Section A: Codebase audit findings

### A.1 Stack and rendering (verified)

| Item | Finding | Evidence |
|---|---|---|
| Framework | Next.js 16.4.6, React 19.3, App Router, TypeScript, Tailwind 4.3 | `package.json` |
| Rendering | Static export. Every route is prerendered to `out/<route>/index.html` at build time. Client components are also prerendered (their first render is in the HTML) | `next.config.ts` `output: "export"`; `out/index.html` is 96 KB with about 8,800 characters of visible text and 25 headings |
| URL format | `trailingSlash: true`, so canonical URLs end in `/` (for example `/terms/`) | `next.config.ts` |
| Hosting | Cloudflare Pages project `phixl-ssc`, direct upload with `wrangler pages deploy`, not Git-connected. Hosts: `ssc.phixl.online` and `phixl-ssc.pages.dev` | `docs/PRODUCTION_DEPLOYMENT_STATUS.md` lines 53 and 77 |
| Unsupported in static export | `next.config` `redirects`/`headers`/`rewrites`, middleware/proxy, ISR, request-time APIs | `node_modules/next/dist/docs/01-app/02-guides/static-exports.md` |
| Supported | `export const metadata`, `app/sitemap.ts`, `app/robots.ts` (emitted as static files), JSON-LD `<script>` in pages | Next.js docs in `node_modules/next/dist/docs/01-app/` |
| Routes today | `/`, `/checkout/`, `/success/`, `/failed/`, `/payment-pending/`, `/privacy/`, `/terms/`, `/refund-policy/` | `app/` |
| Language | Home defaults to Marathi (`DEFAULT_LANG = "mr"`), so the static HTML Google sees is Marathi. English appears only after a client-side toggle (`?lang=en` or localStorage), so the English copy is not indexable. `<html lang="en">` is static; `LangSync` changes it after hydration | `components/landing/i18n.ts`, `LangSync.tsx`, `app/layout.tsx` |

**Conclusion:** this is not a CSR SPA. Each new route added as a Server Component page with `export const metadata` will ship its own `<title>`, description, canonical, Open Graph tags and JSON-LD in the static HTML.

### A.2 What Googlebot sees on `/` today

```
<title>SSC 2027 Marathi Study Planner | PHIXL</title>                 English only; body is Marathi
<meta name="description" content="Day-by-day SSC 2027 Marathi medium ...">
<meta property="og:title" content="दहावी 2027 अभ्यास प्लॅनर | SSC 2027 Marathi Study Planner">
<meta property="og:url" content="https://ssc.phixl.online/">           inherited by EVERY page (set in root layout)
<meta property="og:image" content="https://ssc.phixl.online/<previous desktop cover, replaced in v1.3>"> 2752x1536 WebP
NO <link rel="canonical">
NO application/ld+json
NO robots meta (all pages indexable, including /checkout/ and /success/)
```

### A.3 Gaps, ranked by impact

| # | Gap | Impact | Fix (Section E step) |
|---|---|---|---|
| 1 | No `sitemap.xml` and no `robots.txt` (`out/` has neither) | Slower discovery of new spokes | `app/sitemap.ts`, `app/robots.ts` (E5) |
| 2 | No canonical tags anywhere | `phixl-ssc.pages.dev` and `ssc.phixl.online` serve identical HTML; tracking parameters (`?fbclid=`, `?lang=`) create duplicates | Per-page `alternates.canonical` (E3, E8, E9) |
| 3 | `phixl-ssc.pages.dev` (and preview hosts) are indexable | Duplicate-content split on a brand-new site | `public/_headers` with `X-Robots-Tag: noindex` for `*.pages.dev` (E6) |
| 4 | `/checkout/`, `/success/`, `/failed/`, `/payment-pending/` are indexable | Thin pages in the index; wasted crawl | `robots: { index: false, follow: true }` via folder `layout.tsx` (E4) |
| 5 | No informational pages | Nothing can rank for the researched queries | Five spokes (E8) |
| 6 | No JSON-LD | No Product, Organization, Article or Breadcrumb understanding | `lib/seo/schema.ts` + `JsonLd` component (E2, E8, E9) |
| 7 | Title is English while the indexed body is Marathi; no Marathi keyword in `<title>` | Weak match for Devanagari queries | New bilingual title on `/` (E9) |
| 8 | Price is not in the static HTML: `PriceBlock` renders a skeleton until `GET /v1/products/ssc-2027` returns | Google, link previews and slow phones see no "₹99" in the hero | Static catalog-price fallback (E9, optional P2) |
| 9 | Root layout sets `openGraph.url: "/"` for all pages | Every shared page claims to be the home page | Remove `url` from the layout; set per page (E3) |
| 10 | No Search Console verification or GA4 tag | Cannot request indexing or measure | `metadata.verification.google` from env; optional GA4 (E3, E7) |
| 11 | Open Graph image is a 2752x1536 WebP (235 KB) | Some WhatsApp clients fail on WebP previews; WhatsApp is the main sharing channel for this audience | Owner exports a 1200x630 JPG (< 300 KB) to `public/og/ssc-2027-planner-1200x630.jpg` (owner task O3) |
| 12 | `<html lang="en">` on Marathi content | Low. Google detects language from visible text and ignores `lang` | Wrap Marathi spoke content in `lang="mr"`; no root change |

### A.4 Meta Pixel (`1768363301265463`) audit

- `lib/metaPixel.ts` loads the base code only when `NODE_ENV === "production"` and `NEXT_PUBLIC_APP_ENV !== "staging"`. The ID defaults to `1768363301265463` and can be overridden with `NEXT_PUBLIC_META_PIXEL_ID`.
- `app/layout.tsx` injects the base code in `<head>` (one `PageView` per full page load) and a `<noscript>` image.
- `components/MetaPixelRouteTracker.tsx` sends one `PageView` per client-side route change and skips the first render, so there is no double count on load.
- Events in use: `PageView`, `InitiateCheckout` (`app/checkout/page.tsx` line 105), `Purchase` deduplicated by order reference (`components/OrderStatusView.tsx`).
- **New spokes need no pixel changes for PageView.** They live under the root layout, so they inherit the base code and the route tracker.
- **Missing:** a way to attribute purchases to guide pages. Add a `trackCustomPixel()` helper and send `GuideCtaClick` from every guide CTA (spec in D.3). Do not use the standard `ViewContent` event on guide pages, because it would mix content pages into product-view optimisation for ads.

### A.5 Other observations (out of SEO scope, for the owner)

- `release-files/ssc-2027/v1.2/` exists while the catalog says `currentRelease: "v1.1"` and page previews show "आवृत्ती 1.1".
- Two older untracked cover images were in `public/` when this blueprint was written. They were superseded in v1.3 and moved out of `public/` to the git-ignored `marketing-assets/archive/`.
- The product is a **52-page** planner in which **16 pages** (17 for the Custom Path) are marked छापा for printing. Page copy must say this, not "16-page planner".

---

## Section B: Final SEO architecture and keyword matrix

### B.1 Keyword research: validation and expansion

Search-volume numbers were not available (no keyword tool access). Demand and difficulty below are judgments from the supplied Trends/autocomplete data and from who ranks today (December 2026 searches). Validate them in Search Console after 7 days and in Google Keyword Planner.

| Cluster | Queries (supplied in **bold**, expansions plain) | Demand | Who ranks now | Difficulty for a new subdomain |
|---|---|---|---|---|
| Exam time table / date | **maharashtra ssc board time table 2027**, **10th board exam time table 2027**, **maharashtra ssc board exam date 2027**, **ssc board exam date 2027**, ssc time table 2027 pdf, maharashtra board 10th time table 2027 pdf download, ssc 2027 practical exam date, ssc hall ticket 2027 date, ssc exam time 2027 morning shift | Very high (breakout) | PW, Aakash, Vedantu, Indian Express, Times Now, Shiksha, Jagran, FreeJobAlert | Very hard on head terms. Medium on long-tail ("time table 2027 marathi medium hindi sanskrit", "practical exam date") |
| Question papers | **maharashtra ssc board question papers with answers pdf (download)**, ssc previous year question papers marathi medium, ssc model question paper 2027, how many question papers to solve before ssc, ssc paper pattern 2027, ssc marks distribution | Very high | Jagran Josh, maharashtrastudy.com, Oswal, studentbro, Shiksha | Very hard for "pdf download". Medium for "practice plan / how to solve" |
| Study plan (EN) | 60 days study plan for ssc board exam, 2 month study plan 10th maharashtra, how to study for 10th board in 2 months, ssc board exam 2027 preparation timetable, daily timetable for 10th student, how many hours should a 10th student study, is 2 months enough for ssc | Medium, rising Dec–Jan | Quora threads, Vedantu (course page) | **Low–medium. Best English opportunity** |
| Marathi script | **दहावी अभ्यास नियोजन 2027**, **दहावी वेळापत्रक 2027 महाराष्ट्र बोर्ड**, दहावी अभ्यास वेळापत्रक, दहावी परीक्षा वेळापत्रक 2027, दहावी बोर्ड परीक्षा 2027 तारीख, दहावीचा अभ्यास कसा करावा, 10वी वेळापत्रक 2027, दहावी सराव प्रश्नपत्रिका | High for "वेळापत्रक" (exam schedule intent); medium for "अभ्यास नियोजन" | Marathi news sites (Lokmat, Loksatta, Maharashtra Times, eSakal) for exam dates; little for study plans | Medium for exam dates, **low for study-plan wording** |
| Romanised Marathi / Semi-English | dahavi time table 2027, 10vi time table 2027, ssc vela patrak 2027, semi english 10th study plan, marathi medium 10th class | Low–medium | Mixed, thin | Low |
| Gap days | ssc 2027 gap between papers, maharashtra ssc 2027 holidays between papers, how many days gap in ssc exam 2027, दोन पेपरमधील सुट्ट्या | Medium, peaks late Jan–Feb | Almost nobody answers this per language path | **Low. Strongest differentiator** |
| Commercial (money page) | marathi medium 10th study planner, ssc 2027 study planner pdf, दहावी अभ्यास प्लॅनर, 10th study timetable pdf marathi | Low | Nobody specific | Low |

Important intent note: **"दहावी वेळापत्रक 2027"** without "अभ्यास" means the board **exam** schedule. **"दहावी अभ्यास वेळापत्रक"** means a **study** timetable. The Marathi spoke covers both, in that order, which is also how a parent moves from "when are the papers" to "how do we plan".

#### People Also Ask style questions to answer on-page

These are the questions this audience asks. Confirm which ones appear in live PAA boxes during the first week and add any new ones.

- When does the Maharashtra SSC board exam 2027 start and end?
- When are the SSC 2027 practical and oral exams?
- What are the SSC 2027 exam timings?
- When will the SSC hall ticket 2027 be released?
- How many days are there between SSC 2027 papers?
- Is 2 months enough to prepare for the SSC board exam?
- How many hours should a Class 10 student study every day?
- How many question papers should I solve before the board exam?
- Where can I get Maharashtra SSC question papers with answers?
- What is the SSC paper pattern and marks distribution?
- दहावीची परीक्षा 2027 कधी आहे? / दहावीचा अभ्यास कसा करावा? / दहावीसाठी रोज किती तास अभ्यास करावा?

### B.2 Verdict on the proposed 4-spoke cluster

| Proposed | Problem | Decision |
|---|---|---|
| Spoke 1 `/maharashtra-ssc-board-time-table-2027` | Good. Same SERP as "exam date 2027" | **Keep**; it owns both time table and exam date |
| Spoke 2 `/maharashtra-ssc-board-exam-date-2027-study-plan` | "exam date" in the slug and title competes with Spoke 1; "study plan" intent is different | **Re-scope** to the 60-day study plan: `/maharashtra-ssc-study-plan-2027/`. A slug without "60-day" stays accurate as the days run down |
| Spoke 3 `/maharashtra-ssc-question-papers-revision-plan-2027` | Searchers want PDFs we do not have | **Keep the slug**, target practice-plan intent, link to official sources, state plainly that no PDFs are hosted |
| Spoke 4 `/marathi-medium-10th-study-planner-2027` | Same commercial intent as `/` (title "SSC 2027 Marathi Study Planner"), so it would cannibalize the money page | **Replace** with the Marathi-script page `/dahavi-velapatrak-2027/`. "marathi medium 10th" stays a secondary keyword on `/` |
| (new) Spoke 5 | Gap days per language path is unique information and the planner's core feature (pages 36–40) | **Add** `/maharashtra-ssc-2027-gap-days-between-papers/` |

**5 spokes vs 4.** Five pages give five distinct intents with no shared primary keyword, and each one links to the others contextually. That is more topical coverage than four pages where two compete. A sixth page (for example a separate hall-ticket page) would be thin until the Board publishes hall-ticket details, so add it only when that news exists.

Slug rules: lowercase ASCII, hyphens, trailing slash. Devanagari slugs are avoided because they percent-encode into long, unreadable links when shared on WhatsApp.

### B.3 Architecture

```mermaid
graph TD
  HUB["/ (hub, money page)<br/>दहावी 2027 अभ्यास प्लॅनर ₹99"]
  S1["/maharashtra-ssc-board-time-table-2027/<br/>EN · exam dates"]
  S2["/maharashtra-ssc-study-plan-2027/<br/>EN · 60-day plan"]
  S3["/maharashtra-ssc-question-papers-revision-plan-2027/<br/>EN · paper practice"]
  S4["/dahavi-velapatrak-2027/<br/>MR · वेळापत्रक + नियोजन"]
  S5["/maharashtra-ssc-2027-gap-days-between-papers/<br/>EN · gap days"]
  CO["/checkout/ (noindex)"]

  HUB --> S1 & S2 & S3 & S4 & S5
  S1 --> S5 & S2 & S4
  S2 --> S1 & S3 & S5
  S3 --> S2 & S1
  S4 --> S5 & S2
  S5 --> S1 & S2
  S1 & S2 & S3 & S4 & S5 -->|mid CTA| HUB
  S1 & S2 & S3 & S4 & S5 -->|bottom CTA| CO
  HUB --> CO
```

### B.4 Keyword matrix

| Page | Lang | Primary keyword | Secondary keywords | Intent | Words |
|---|---|---|---|---|---|
| `/` | MR (+EN) | दहावी 2027 अभ्यास प्लॅनर / SSC 2027 Marathi medium study planner | marathi medium 10th class planner, ssc 2027 study planner pdf, 10th study timetable pdf marathi | Commercial / transactional | Existing page (about 1,500 words visible); add the guides section only |
| S1 time table | EN | maharashtra ssc board time table 2027 | maharashtra ssc board exam date 2027, ssc board exam date 2027, 10th board exam time table 2027 maharashtra, ssc time table 2027 pdf, ssc 2027 practical exam date, ssc exam timing 2027 | Informational (navigational-adjacent) | 1,200–1,600 |
| S2 study plan | EN | maharashtra ssc study plan 2027 / 60 days study plan for ssc board exam | 2 month study plan 10th, ssc 2027 preparation timetable, daily timetable for 10th student, how many hours should 10th student study | Informational with high purchase fit | 1,800–2,400 |
| S3 papers | EN | maharashtra ssc question paper practice plan 2027 | maharashtra ssc board question papers with answers (how to use), how many question papers to solve, ssc paper pattern 2027, ssc marks distribution | Informational | 1,400–1,800 |
| S4 Marathi | MR | दहावी वेळापत्रक 2027 महाराष्ट्र बोर्ड | दहावी अभ्यास वेळापत्रक 2027, दहावी अभ्यास नियोजन 2027, दहावी परीक्षा वेळापत्रक 2027, दहावीचा अभ्यास कसा करावा, 10वी वेळापत्रक 2027 | Informational, parents | 1,500–2,000 (Marathi) |
| S5 gap days | EN | ssc 2027 gap days between papers | maharashtra ssc 2027 holidays between papers, how many days gap ssc exam 2027, what to study between papers | Informational with high purchase fit | 1,200–1,600 |

Word counts are coverage targets, not ranking factors. Do not pad.

### B.5 Anti-cannibalization rules (implementing agent must follow)

1. One primary keyword per URL, used in that page's `<title>`, H1, first 100 words and slug. No other page uses that primary keyword in its title or H1.
2. Only S1 uses "time table 2027" or "exam date 2027" in a title or H1 in English. Other English pages mention dates in body text and link to S1 with the anchor "SSC 2027 time table".
3. Only S5 uses "gap days" in a title or H1. S1 and S4 show a short gap summary and link to S5.
4. Only `/` uses "planner" in a title or H1. Spokes use "plan", "timetable" or "practice plan" and refer to the product as "the PHIXL planner" in CTAs only.
5. S4 owns Devanagari queries. English pages may include short Marathi glosses (`<span lang="mr">`), but no Devanagari primary keyword in title, H1 or description.
6. No `hreflang` pairs. S4 is not a translation of any English page; it serves different queries.
7. Every page has a self-referencing canonical with trailing slash. No page canonicalises to another.
8. The full exam table appears in full on S1 (English) and S4 (Marathi) only. S2, S3 and S5 show only the rows they need.

---

## Section C: Page-by-page content and schema blueprint

### C.0 Rules for every guide page

**Rendering.** Server Component pages (no `"use client"` at page level), `export const metadata`, static text in the HTML. Do not use the `useT` language toggle on guides; one language per URL.

**Metadata pattern** (Next.js merges metadata shallowly, so `openGraph` and `twitter` must be complete on every page or they replace the layout's values):

```ts
export const metadata: Metadata = {
  title: { absolute: ROUTE.title },          // absolute: no template suffix
  description: ROUTE.description,
  alternates: { canonical: ROUTE.path },     // "/maharashtra-ssc-board-time-table-2027/"
  openGraph: {
    type: "article",
    url: ROUTE.path,
    siteName: "PHIXL",
    locale: ROUTE.lang === "mr" ? "mr_IN" : "en_IN",
    title: ROUTE.title,
    description: ROUTE.description,
    images: [OG_IMAGE],
  },
  twitter: { card: "summary_large_image", title: ROUTE.title, description: ROUTE.description, images: [OG_IMAGE.url] },
};
```

**Page frame, top to bottom:**
1. Guide header: logo link to `/`, a short "SSC 2027 Planner ₹99" link to `/`.
2. Breadcrumb: `Home › <short page name>` (visible and as `BreadcrumbList`).
3. H1, then a 2–3 sentence answer-first summary that answers the main query directly.
4. "Last updated: <date> · Checked against the Board's time table PDF dated 07/11/2026" (where dates appear).
5. Body sections (per page below).
6. Mid-page CTA (after the first free value block).
7. FAQ (visible `<details>`, same text as JSON-LD).
8. Bottom CTA with trust strip.
9. "More free SSC 2027 guides" (links to the other 4 spokes).
10. Disclaimer: "Independent guide. Not published by or affiliated with MSBSHSE. Verify dates with your school and Hall Ticket." (Marathi on S4: the existing footer sentence.)
11. Site footer (with the new guides links).

**Trust strip (reuse on every CTA):** UPI · GPay · PhonePe · cards via Razorpay | Instant download plus a copy by email | Free revised files within 48 hours if the Board changes a date | 52 pages, print only 16 | One-time ₹99, no subscription.

**Do not invent** testimonials, buyer counts, ratings, author credentials or "official" claims. There are no testimonials in the catalog (`testimonials: []`).

**Exam data source of truth:** `lib/seo/examSchedule.ts` (E2). Tables on S1, S4 and S5 render from it so dates cannot drift between pages.

**Official exam schedule (render from data; owner verifies against the Board PDF before deploy, task O1):**

| Date (2027) | Day | Paper | Shift |
|---|---|---|---|
| 15 Feb | Mon | First Language (Marathi, Hindi, Urdu, Gujarati, Kannada, Tamil, Telugu, Malayalam, Sindhi, Bengali, Punjabi) | Morning |
| 15 Feb | Mon | German, French | Afternoon |
| 16 Feb | Tue | Vocational subjects | Morning |
| 18 Feb | Thu | Second/Third Language (Marathi, Kannada, Tamil, Telugu, Malayalam, Sindhi, Bengali, Punjabi; Marathi Composite) | Morning |
| 20 Feb | Sat | Second/Third Language (Urdu, Gujarati, Sanskrit, Pali, Ardhamagadhi, Persian, Arabic, Avesta, Pahlavi, Russian) | Morning |
| 22 Feb | Mon | First Language English; Third Language English | Morning |
| 24 Feb | Wed | Second/Third Language Hindi; Hindi Composite | Morning |
| 26 Feb | Fri | Second/Third Language Composite Course | Morning |
| 2 Mar | Tue | Mathematics Part I (Algebra) | Morning |
| 4 Mar | Thu | Mathematics Part II (Geometry) | Morning |
| 8 Mar | Mon | Science and Technology Part I | Morning |
| 11 Mar | Thu | Science and Technology Part II | Morning |
| 13 Mar | Sat | Social Sciences Paper I (History and Political Science) | Morning |
| 15 Mar | Mon | Social Sciences Paper II (Geography) | Morning |

Morning shift 11:00 AM–2:00 PM, afternoon 3:00–6:00 PM. Practical, oral, graded and internal assessments: 28 Jan–13 Feb 2027. Time table released 7 Nov 2026 on mahahsscboard.in. PwD candidates: Arithmetic on 2 Mar and Physiology, Hygiene and Home Science on 8 Mar.

**Language paths (from `content.ts`), papers in order:**

| Path | Papers | Gap days | Notable gaps |
|---|---|---|---|
| A: Marathi + Hindi + English (codes 01, 15, 17, 71, 72, 73) | 15 Feb Marathi, 22 Feb English, 24 Feb Hindi, then Maths/Science/Social Science | 20 | 6 after Marathi (16–21 Feb), 5 before Algebra (25 Feb–1 Mar) |
| B: Marathi + Sanskrit + English (01, 27, 17, 71, 72, 73) | 15 Feb Marathi, 20 Feb Sanskrit, 22 Feb English, then core | 20 | 4 after Marathi (16–19 Feb), 7 before Algebra (23 Feb–1 Mar) |
| C: Marathi + Hindi Composite + Sanskrit Composite + English (01, B, D, 17, 71, 72, 73) | 15 Feb Marathi, 22 Feb English, 24 Feb Hindi Composite, 26 Feb Composite Course, then core | 19 | 6 after Marathi, 3 before Algebra (27 Feb–1 Mar) |
| Core (all paths) | 2 Mar Algebra, 4 Mar Geometry, 8 Mar Sci I, 11 Mar Sci II, 13 Mar Hist–Pol Sci, 15 Mar Geography | | 1, 3, 2, 1, 1 gap days between these |

Gap day = a day between 15 Feb and 15 Mar with no paper for that student. Computed values match the planner's own figures in `content.ts`. Compute them in code from the schedule; do not hard-code.

**Paper pattern (verify with the Board, task O1):** each subject is 100 marks: 80 written plus 20 internal/practical/oral. Maths is written as Algebra (40) and Geometry (40); Science as Part I (40) and Part II (40); Social Science as History–Political Science (40) and Geography (40). Pass mark is 35%. Several secondary sources agree on 80/20 and 35%; one (Shiksha) states 150 marks for Maths and Science, which conflicts. Publish only what the owner confirms.

---

### C.1 Spoke 1: `/maharashtra-ssc-board-time-table-2027/`

- **Title (56):** `Maharashtra SSC Time Table 2027: Subject-Wise Exam Dates`
- **Meta description (146):** `Maharashtra SSC (Class 10) board time table 2027: every paper from 15 Feb to 15 Mar, shift timings, practical and oral dates, and what to do next.`
- **H1:** Maharashtra SSC Board Time Table 2027 (Class 10): Subject-Wise Exam Dates
- **Answer-first summary:** The Maharashtra SSC (Class 10) written exams run from Monday 15 February to Monday 15 March 2027. Practical, oral and internal assessments are from 28 January to 13 February. Most papers are in the morning shift, 11:00 AM to 2:00 PM. The Board released the time table on 7 November 2026.

**Outline**
- H2 SSC 2027 time table at a glance (4-row key-facts box: written dates, practical dates, shifts, release date and source)
- H2 Maharashtra SSC time table 2027: full subject-wise dates (full table from data)
- H2 Your papers in order: Marathi-medium language paths
  - H3 Path A: Hindi (code 15)
  - H3 Path B: Sanskrit (code 27)
  - H3 Path C: Hindi and Sanskrit Composite
  - One line each plus "See how many gap days you get" link to S5
- H2 SSC 2027 practical, oral and internal assessment dates (28 Jan–13 Feb; held by your school; ask the school for your exact slot)
- H2 SSC 2027 exam timings and exam-day checklist (shifts; reach early; Hall Ticket, pens, geometry box, transparent bottle; follow school instructions)
- H2 SSC hall ticket 2027 (expected in January 2027 through schools; "we will update this page when the Board announces it"; no invented date)
- H2 How to download the official time table PDF (mahahsscboard.in → Latest Notifications → "Time Table - Secondary School Certificate Examination Feb-March 2027 (Std. 10th - SSC)", dated 07/11/2026; external link with `rel="noopener"`)
- **Mid CTA** (after the path section): "Your dates are fixed. Now fix your days." → `/#previews`
- H2 What this time table means for your study plan (days left; languages come first, Maths/Science last; link to S2 "60-day SSC study plan", S4 Marathi link "मराठीत वाचा: दहावी वेळापत्रक 2027")
- H2 FAQ
- **Bottom CTA** → `/checkout/`

**FAQ (visible and JSON-LD)**
1. *When does the Maharashtra SSC board exam 2027 start?* Written papers start on Monday 15 February 2027 with the First Language paper and end on Monday 15 March 2027 with Geography.
2. *When are the SSC 2027 practical and oral exams?* Practical, oral, graded and internal assessments run from 28 January to 13 February 2027 at your school, before the written papers begin.
3. *What are the SSC 2027 exam timings?* The morning shift is 11:00 AM to 2:00 PM and the afternoon shift is 3:00 PM to 6:00 PM. Almost every paper is in the morning. Check your Hall Ticket for the exact time of each paper.
4. *When will the SSC hall ticket 2027 be released?* The Board sends SSC hall tickets to schools, usually in January. Collect yours from your school. This page will be updated when the Board announces the date.
5. *Where can I download the official SSC 2027 time table PDF?* On mahahsscboard.in, under Latest Notifications, in the notice dated 07/11/2026 titled "Time Table - Secondary School Certificate Examination Feb-March 2027 (Std. 10th - SSC)".
6. *Is this the official time table?* No. This is an independent summary of the Board's published time table. Always confirm dates with your school's printed time table and your Hall Ticket.

**Schema:** `Article` (inLanguage `en-IN`), `BreadcrumbList`, `FAQPage`.

---

### C.2 Spoke 2: `/maharashtra-ssc-study-plan-2027/`

- **Title (58):** `Maharashtra SSC Study Plan 2027: 60-Day Revision Timetable`
- **Meta description (151):** `A 60-day SSC 2027 study plan for Maharashtra Board Class 10: weekly targets, 45-minute sessions, a free 3-day sample timetable and an exam-window plan.`
- **H1:** Maharashtra SSC Study Plan 2027: A 60-Day Timetable That Ends on 15 March
- **Answer-first summary:** From mid-December you have about 60 days before the first SSC paper on 15 February 2027. Split them into four blocks: finish pending chapters, revise and test the core subjects, practise language papers alongside school practicals, then follow a fixed routine through the exam window. Study in 45-minute sessions with 10-minute breaks.

**Outline**
- H2 How many days are left? (table: start date → days to 15 Feb → days to 15 Mar, rows for 15 Dec, 1 Jan, 15 Jan, 1 Feb; computed from data at build time)
- H2 The 60-day plan in four blocks (table, aligned with the planner's phases)
  - Until 3 Jan: complete pending chapters and do the first revision
  - 4–24 Jan: second revision plus mock papers. Maths in week 1, Science in week 2, Social Science in week 3
  - 25 Jan–14 Feb: language mock papers, school practicals and orals (28 Jan–13 Feb), final light Marathi revision
  - 15 Feb–15 Mar: exam window with a routine for each gap day (link to S5)
- H2 How many hours a day? Pick a pace (table: Light 12 sessions/week ≈ 9 hrs; Balanced 18 ≈ 13.5 hrs; Intensive 25 ≈ 18.75 hrs. These are the planner's three paces)
- H2 How to split sessions across the six subjects (all six written papers total 80 marks each, so allocate by weakness, not by marks; Sunday rule: choose next week's chapters and put chapters from the mistake log first)
- H2 Free 3-day sample timetable (Balanced pace, school day) — **free value block**

  | Time | Day 1 | Day 2 | Day 3 |
  |---|---|---|---|
  | 5:30–6:15 PM | Algebra: one pending chapter, textbook practice set | Geometry: one theorem set and 10 problems | Science II: one chapter and its diagrams |
  | 6:15–6:25 | Break | Break | Break |
  | 6:25–7:10 PM | Science I: revise one chapter, draw 2 diagrams | History & Pol Sci: one chapter, write 5 short answers | Geography: one chapter, map and graph practice |
  | Dinner | | | |
  | 8:00–8:45 PM | Marathi: one grammar topic and one writing task | English: one writing skill (letter or report) | Hindi or Sanskrit: one lesson and its grammar |
  | 8:45–9:00 PM | Tick today's boxes, write tomorrow's 3 sessions | Same | Same, plus 15 minutes on the mistake log |

  Caption: "A sample in the same 45-minute format the planner uses. The planner sets every day from 30 November 2026 to 15 March 2027."
- Embedded preview: the planner's weekly card (`WeeklyCard` from `Previews.tsx`), captioned "Page 18 of the planner: the weekly card".
- **Mid CTA** (directly after the sample): "This was 3 days. The planner has all 106 already set." → `/#previews`
- H2 Starting late? What to do in December, January or February (start any day; set up in 2 days; go straight to the current week; do not make up missed weeks)
- H2 Three rules that keep a 60-day plan on track (45+10 sessions; Sunday planning; a mistake log with 4 tags: समजले नव्हते, घाईत चूक, वेळ कमी पडला, अजून शिकायचे आहे)
- H2 FAQ
- **Bottom CTA** → `/checkout/`
- Links: S1 ("SSC 2027 time table"), S3 ("question paper practice plan"), S5 ("gap days between papers"), S4 ("मराठीत वाचा")

**FAQ**
1. *Is 60 days enough to prepare for the SSC board exam?* Yes, for most students, if school has covered most chapters. Use the first two to three weeks to finish pending chapters, then do two revision rounds and timed papers before 15 February.
2. *How many hours should a Class 10 student study daily in the last two months?* Two to three 45-minute sessions on school days and four to six on holidays is enough for most students. That is 12 to 25 sessions a week. Completing the planned sessions matters more than counting hours.
3. *Which subject should I start with?* Start with pending chapters in Maths and Science, because they need the most practice. Languages get their focused practice from late January, close to their papers in mid-February.
4. *What if I miss a day of my timetable?* Do not try to make it up. Continue with today's sessions and add the missed chapter to Sunday's planning for next week.
5. *Should I make my own timetable or use a ready one?* Either works if it gives fixed daily sessions and a weekly review. A ready plan saves the time and arguments spent deciding what to study each evening.

**Schema:** `Article`, `BreadcrumbList`, `FAQPage`.

---

### C.3 Spoke 3: `/maharashtra-ssc-question-papers-revision-plan-2027/`

- **Title (57):** `SSC Question Paper Practice Plan 2027 | Maharashtra Board`
- **Meta description (151):** `How to use Maharashtra SSC question papers with answers in the last 60 days: which papers, how many, a mock-test calendar and a mistake log that works.`
- **H1:** Maharashtra SSC Question Papers 2027: A Practice Plan for the Last 60 Days
- **Answer-first summary:** Solve at least three timed papers for each written paper before 15 February 2027, starting with Maths in the first week of January. Check every answer against the model answer or your teacher's key, and log each mistake by type. This page does not host question-paper PDFs; it lists where to get them and how to use them.

**Outline**
- H2 Where to get Maharashtra SSC question papers with answers (official Board website mahahsscboard.in for papers and notices it publishes; your school's prelim and unit-test papers with the teacher's key; Balbharati textbook exercises at ebalbharati.in. No third-party PDF links)
- H2 SSC 2027 paper pattern at a glance (table from C.0 paper pattern, only after owner confirmation)
- H2 How many papers to solve, and when — **free value block** (mock-test calendar)

  | Week | Dates | Papers to solve (timed) |
  |---|---|---|
  | 1 | 4–10 Jan | Algebra ×2, Geometry ×2 |
  | 2 | 11–17 Jan | Science I ×2, Science II ×2 |
  | 3 | 18–24 Jan | History–Pol Sci ×2, Geography ×2 |
  | 4–6 | 25 Jan–14 Feb | Marathi, English, Hindi/Sanskrit ×2 each, plus one more of each core paper; practicals and orals happen at school in this window |

  Target: about 27 timed papers (9 written papers × 3). Students who start late halve the count and keep the order.
- H2 How to solve a paper under exam conditions (sit at 11:00 AM on weekends to match the morning shift; full time; no phone; answer in the Board's order)
- H2 How to check a paper and keep a mistake log (four tags as in C.2; repeat-mistake chapters go into Sunday planning)
- Embedded preview: `MistakeLog` from `Previews.tsx`, captioned "Page 33 of the planner: the mistake log".
- **Mid CTA:** "The planner tells you which paper to solve on which day, and keeps the mistake log." → `/#previews`
- H2 Common mistakes in the last 60 days (only reading answers instead of writing them; skipping diagrams and maps; solving papers before revising the chapter; not timing papers)
- H2 FAQ
- **Bottom CTA** → `/checkout/`. CTA copy must say "The planner does not include question papers."
- Links: S2, S1

**FAQ**
1. *Where can I get Maharashtra SSC question papers with answers?* Use papers the Board publishes on mahahsscboard.in, your school's prelim and unit-test papers with the teacher's answer key, and the exercises in your Balbharati textbooks.
2. *How many question papers should I solve before the SSC board exam?* Aim for at least three timed papers for each written paper, about 27 in total, between early January and mid-February.
3. *When should I start solving papers?* After your first revision of a subject. Start Maths in the first week of January, Science in the second, Social Science in the third, and languages from late January.
4. *Should I time myself while solving papers?* Yes. Sit the full paper at 11:00 AM on weekends, because most SSC papers start then, and stop when time is up.
5. *Does the PHIXL planner include question papers?* No. It is a day-by-day schedule that tells you when to solve which paper and gives you a mistake log. Use it with your textbooks and school or Board papers.

**Schema:** `Article`, `BreadcrumbList`, `FAQPage`.

---

### C.4 Spoke 4 (Marathi): `/dahavi-velapatrak-2027/`

All visible content in Marathi. Wrap `<main>` in `lang="mr"`. The owner (or a native speaker) proofreads before deploy (task O4).

- **Title (51):** `दहावी वेळापत्रक 2027: परीक्षा तारखा व अभ्यास नियोजन`
- **Meta description (150):** `दहावी 2027 महाराष्ट्र बोर्ड वेळापत्रक: 15 फेब्रुवारी ते 15 मार्च सर्व पेपरच्या तारखा, मराठी माध्यमासाठी रोजचे अभ्यास नियोजन आणि 3 दिवसांचा मोफत नमुना.`
- **H1:** दहावी वेळापत्रक 2027 (महाराष्ट्र बोर्ड): परीक्षा तारखा आणि अभ्यास नियोजन
- **Answer-first summary:** दहावीची लेखी परीक्षा सोमवार, 15 फेब्रुवारी 2027 ला सुरू होऊन सोमवार, 15 मार्च 2027 ला संपते. प्रात्यक्षिक, तोंडी परीक्षा आणि अंतर्गत मूल्यमापन 28 जानेवारी ते 13 फेब्रुवारी 2027 दरम्यान होते. खाली सर्व पेपरच्या तारखा आणि उरलेल्या दिवसांचे अभ्यास नियोजन दिले आहे.

**Outline**
- H2 दहावी बोर्ड परीक्षा वेळापत्रक 2027 (full table in Marathi: तारीख, वार, विषय, सत्र. Subject names: प्रथम भाषा (मराठी), व्यावसायिक विषय, द्वितीय/तृतीय भाषा, इंग्रजी, हिंदी / हिंदी संयुक्त, संयुक्त अभ्यासक्रम, गणित भाग 1 (बीजगणित), गणित भाग 2 (भूमिती), विज्ञान व तंत्रज्ञान भाग 1, विज्ञान व तंत्रज्ञान भाग 2, सामाजिक शास्त्रे पेपर 1 (इतिहास व राज्यशास्त्र), सामाजिक शास्त्रे पेपर 2 (भूगोल). Weekdays: सोमवार … रविवार)
- H2 पेपरची वेळ आणि प्रात्यक्षिक परीक्षा (सकाळी 11 ते 2, दुपारी 3 ते 6; 28 जानेवारी ते 13 फेब्रुवारी)
- H2 मराठी माध्यम: तुमच्या पेपरचा क्रम (मार्ग A हिंदी, मार्ग B संस्कृत, मार्ग C संयुक्त; gap counts; link to S5 "दोन पेपरमधील दिवसांचे सविस्तर नियोजन (इंग्रजी)")
- H2 दहावी अभ्यास नियोजन: उरलेल्या दिवसांचे 4 टप्पे (use `PHASES[].marathi` / `englishMr` from `content.ts`)
- H2 रोज किती अभ्यास करावा? (कमी वेळ 12 सत्रे/आठवडा ≈ 9 तास; मध्यम वेळ 18 ≈ 13.5 तास; जास्त वेळ 25 ≈ 18.75 तास; 1 सत्र = 45 मिनिटे + 10 मिनिटे विश्रांती)
- H2 3 दिवसांचे मोफत नमुना वेळापत्रक (same grid as C.2, in Marathi: बीजगणित, विज्ञान भाग 1, मराठी व्याकरण व उपयोजित लेखन / भूमिती, इतिहास व राज्यशास्त्र, इंग्रजी लेखन / विज्ञान भाग 2, भूगोल नकाशा सराव, हिंदी किंवा संस्कृत) — **free value block**
- Embedded preview: `WeeklyCard` ("प्लॅनरचे पान 18: आठवड्याचे कार्ड")
- **Mid CTA:** "हे 3 दिवस झाले. प्लॅनरमध्ये 15 मार्चपर्यंतचे सगळे 106 दिवस ठरलेले आहेत." → `/#previews`
- H2 पालकांनी काय करावे? (5 short points: रोज "किती तास?" विचारण्याऐवजी "या आठवड्याचे कार्ड काय सांगते?" विचारा; अभ्यासाच्या वेळी फोन दुसऱ्या खोलीत; रविवारी 15 मिनिटे पुढच्या आठवड्याचे नियोजन एकत्र; झोप 7–8 तास; परीक्षेच्या आदल्या दिवशी बॅग व हॉल तिकिट तपासा)
- H2 नेहमी विचारले जाणारे प्रश्न
- **Bottom CTA (Marathi)** → `/checkout/`: "प्लॅनर घ्या · ₹99 · लगेच डाउनलोड"
- Links: S2, S5, S1 (labelled "English: SSC 2027 time table")

**FAQ (Marathi, visible and JSON-LD with `inLanguage: "mr"`)**
1. *दहावीची बोर्ड परीक्षा 2027 कधी सुरू होणार आहे?* लेखी परीक्षा सोमवार, 15 फेब्रुवारी 2027 रोजी प्रथम भाषेच्या पेपरने सुरू होते आणि सोमवार, 15 मार्च 2027 रोजी भूगोलाच्या पेपरने संपते.
2. *दहावीच्या प्रात्यक्षिक आणि तोंडी परीक्षा कधी आहेत?* प्रात्यक्षिक, तोंडी परीक्षा आणि अंतर्गत मूल्यमापन 28 जानेवारी ते 13 फेब्रुवारी 2027 दरम्यान तुमच्या शाळेत होते.
3. *दहावीच्या पेपरची वेळ काय आहे?* सकाळचे सत्र 11:00 ते 2:00 आणि दुपारचे सत्र 3:00 ते 6:00. जवळपास सर्व पेपर सकाळच्या सत्रात आहेत. प्रत्येक पेपरची अचूक वेळ हॉल तिकिटावर पाहा.
4. *दहावीसाठी रोज किती तास अभ्यास करावा?* शाळेच्या दिवशी 45 मिनिटांची 2 ते 3 सत्रे आणि सुट्टीच्या दिवशी 4 ते 6 सत्रे बहुतेक विद्यार्थ्यांना पुरेशी असतात. तास मोजण्यापेक्षा ठरवलेली सत्रे पूर्ण झाली का, ते पाहा.
5. *आता सुरू केले तर उशीर झाला का?* नाही. कोणत्याही दिवशी सुरू करा. चालू आठवड्याच्या नियोजनापासून सुरुवात करा. मागे राहिलेले आठवडे भरून काढायची गरज नाही.
6. *हे वेळापत्रक अधिकृत आहे का?* नाही. हे पान बोर्डाने 7 नोव्हेंबर 2026 रोजी प्रसिद्ध केलेल्या वेळापत्रकावर आधारित स्वतंत्र माहिती आहे. अंतिम तारखा शाळेचे छापील वेळापत्रक आणि हॉल तिकिटावरून तपासा.

**Schema:** `Article` (inLanguage `mr-IN`), `BreadcrumbList` (names in Marathi: "मुख्य पान" › "दहावी वेळापत्रक 2027"), `FAQPage`.

---

### C.5 Spoke 5: `/maharashtra-ssc-2027-gap-days-between-papers/`

- **Title (49):** `SSC 2027 Gap Days Between Papers: Day-by-Day Plan`
- **Meta description (148):** `How many days you get between each Maharashtra SSC 2027 paper on the Hindi, Sanskrit and composite paths, plus a 4-session routine for each gap day.`
- **H1:** SSC 2027 Gap Days Between Papers: How Many You Get and How to Use Them
- **Answer-first summary:** Between the first paper on 15 February and the last on 15 March 2027, a Marathi-medium student gets 19 or 20 days with no paper, depending on the second and third language. The longest gaps are 6 days after Marathi on the Hindi path and 7 days before Algebra on the Sanskrit path.

**Outline**
- H2 Gap days at a glance (table: path × total gap days × longest gap × gap before Algebra)
- H2 Path A (Hindi) day by day (table generated from data: each date 15 Feb–15 Mar marked "Paper: X" or "Gap day (n of m before Y)") — **free value block**
- H2 Path B (Sanskrit) day by day (same)
- H2 Path C (Composite) day by day (same)
- H2 The 4-session gap-day routine (sessions 1–2 revise the next paper; session 3 timed practice; session 4 go through mistakes; then rest and prepare: Hall Ticket, pens, instruments)
- Embedded preview: `ExamGap` ("Page 36 of the planner: the exam-window sequence")
- **Mid CTA:** "This page shows how many gap days you get. The planner assigns each one: which subject, which chapters, which session." → `/#previews`
- H2 When there is only one day between papers (3 Mar, 12 Mar, 14 Mar on every path; light revision, formula and diagram sheets, early sleep)
- H2 Different language, vocational subject or PwD paper? (vocational paper on 16 Feb; build your own sequence from your Hall Ticket; the planner's Custom Path has blank grids for this)
- H2 FAQ
- **Bottom CTA** → `/checkout/`
- Links: S1 ("full SSC 2027 time table"), S2

**FAQ**
1. *How many gap days are there between SSC 2027 papers?* For Marathi-medium students, 20 days on the Hindi path (A) and the Sanskrit path (B), and 19 days on the composite path (C), between 15 February and 15 March 2027.
2. *Which SSC 2027 paper has the longest gap before it?* On the Sanskrit path, Algebra on 2 March has 7 gap days before it (23 February to 1 March). On the Hindi path, English on 22 February has 6 gap days after the Marathi paper.
3. *What should I study on a gap day?* Spend most of the day on the next paper: two sessions of revision, one timed practice session and one session on your mistakes. Keep the evening for rest and getting your bag ready.
4. *How should I use a single day between two papers?* Keep it light: revise formulas, diagrams and key answers for the next paper, and sleep early. Do not start new topics.
5. *My subjects are different. How do I work out my gap days?* List your papers from your Hall Ticket in date order and count the days between them. The Board's full time table is on the SSC 2027 time table page.

**Schema:** `Article`, `BreadcrumbList`, `FAQPage`.

---

### C.6 Hub: `/` (minimal changes; the page is tuned for ad traffic)

- **Title (57):** `दहावी 2027 अभ्यास प्लॅनर ₹99 | SSC Marathi Medium Planner`
- **Meta description (139):** `SSC 2027 मराठी माध्यम दिवसावार अभ्यास प्लॅनर: रोज 45 मिनिटांची सत्रे, फक्त 16 पाने प्रिंट, बोर्ड वेळापत्रकानुसार नियोजन. ₹99, लगेच डाउनलोड.`
- Set these in `app/page.tsx` `metadata`, not in the catalog (`PRODUCT.seo` is also used by `scripts/seed-products.mjs` and `scripts/staging-seed.mjs`).
- **H1:** keep (`रोजचा अभ्यास आता ठरलेला.`). The hero sub-paragraph already contains "दहावी 2027 साठी दिवसावार अभ्यास प्लॅनर, बोर्डाच्या 2027 वेळापत्रकानुसार". Changing the H1 risks ad conversion for little SEO gain.
- **New section `FreeGuides`** between `<Faq />` and `<FinalCta />`: kicker "मोफत मार्गदर्शक / Free guides", title "SSC 2027: मोफत माहिती" / "SSC 2027: free guides", five cards linking to the spokes (bilingual via `useT`; the `href`s are static so links are crawlable in either language).
- **Static price fallback (P2):** while `useStore().status === "loading"`, render `formatPrice(PRODUCT.pricePaise)` instead of the skeleton, so "₹99" is in the HTML. The API still decides the charge at checkout.
- **Schema:** `Product` (below). Optional `FAQPage` built from the Marathi `FAQ_ORDER` entries, because the static HTML shows the Marathi FAQ.

### C.7 Structured data specs

Serialize with `JSON.stringify(data).replace(/</g, "\\u003c")` (Next.js JSON-LD guide). One `<script type="application/ld+json">` per page holding an `@graph`.

**Root layout (all pages):**
```json
{
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": "https://ssc.phixl.online/#org", "name": "PHIXL",
      "url": "https://ssc.phixl.online/", "logo": "https://ssc.phixl.online/logo.png",
      "email": "<PRODUCT.email.supportEmail>" },
    { "@type": "WebSite", "@id": "https://ssc.phixl.online/#website", "name": "PHIXL SSC 2027",
      "url": "https://ssc.phixl.online/", "inLanguage": ["mr-IN", "en-IN"],
      "publisher": { "@id": "https://ssc.phixl.online/#org" } }
  ]
}
```

**Hub `Product`:**
```json
{ "@type": "Product", "@id": "https://ssc.phixl.online/#product",
  "name": "SSC 2027 Marathi Study Planner (दहावी 2027 अभ्यास प्लॅनर)",
  "description": "<hub meta description>",
  "image": ["https://ssc.phixl.online/og/ssc-2027-planner-1200x630.jpg", "https://ssc.phixl.online/media/<portrait cover>.webp"],
  "sku": "ssc-2027", "brand": { "@type": "Brand", "name": "PHIXL" },
  "offers": { "@type": "Offer", "url": "https://ssc.phixl.online/", "price": "99", "priceCurrency": "INR",
    "availability": "https://schema.org/InStock", "seller": { "@id": "https://ssc.phixl.online/#org" },
    "hasMerchantReturnPolicy": { "@type": "MerchantReturnPolicy", "applicableCountry": "IN",
      "returnPolicyCategory": "https://schema.org/MerchantReturnNotPermitted",
      "merchantReturnLink": "https://ssc.phixl.online/refund-policy/" } } }
```
Price comes from `PRODUCT.pricePaise / 100` at build time. No `aggregateRating` or `review` until real reviews exist. A Rich Results Test warning about missing `shippingDetails` is expected for a digital product and is non-critical.

**Spoke `Article` + `BreadcrumbList` + `FAQPage`:**
```json
{ "@type": "Article", "@id": "<url>#article", "headline": "<H1>", "description": "<meta description>",
  "inLanguage": "en-IN | mr-IN", "datePublished": "<ROUTE.published>", "dateModified": "<ROUTE.modified>",
  "author": { "@id": "https://ssc.phixl.online/#org" }, "publisher": { "@id": "https://ssc.phixl.online/#org" },
  "image": "https://ssc.phixl.online/og/ssc-2027-planner-1200x630.jpg",
  "mainEntityOfPage": "<url>", "isPartOf": { "@id": "https://ssc.phixl.online/#website" } }
{ "@type": "BreadcrumbList", "itemListElement": [
  { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://ssc.phixl.online/" },
  { "@type": "ListItem", "position": 2, "name": "<short name>", "item": "<url>" } ] }
{ "@type": "FAQPage", "mainEntity": [ { "@type": "Question", "name": "<q>",
  "acceptedAnswer": { "@type": "Answer", "text": "<a>" } } ] }
```
The FAQ JSON-LD and the visible FAQ must come from the same array so they cannot differ.

### C.8 Conversion funnel

```
Google query ──> Spoke (free answer first)
                  ├─ mid CTA ──> /#previews (sample pages, price, trust) ──> /checkout/
                  ├─ bottom CTA ──> /checkout/  (secondary text link: "See what's inside" → /)
                  └─ related guides ──> other spokes (more value, then CTA again)
```

- **Why two destinations:** informational visitors are cold. The mid CTA sends them to the sample pages on `/`, which already do the persuasion. The bottom CTA catches readers who finished the page and are ready. Measure both with `GuideCtaClick` (`position: mid | bottom | sticky`) and move the bottom CTA to `/` if checkout abandonment from guides is high.
- **CTA copy (EN):** mid: "This was 3 days. The planner has all 106 already set. See sample pages →". Bottom: heading "Every study day up to 15 March, already planned", sub "52-page SSC 2027 Marathi medium planner. Print only 16 pages. A4 PDF, phone PDF and searchable HTML.", button "Get the planner · ₹99", trust strip below.
- **CTA copy (MR):** mid: "हे 3 दिवस झाले. प्लॅनरमध्ये 15 मार्चपर्यंतचे सगळे 106 दिवस ठरलेले आहेत. नमुना पाने पाहा →". Bottom button: "प्लॅनर घ्या · ₹99".
- **Free sample previews:** reuse `WeeklyCard`, `ExamGap` and `MistakeLog` from `Previews.tsx` (export them). They are HTML, so their Marathi text is crawlable and costs no image weight.
- **Content gating:** guides give the counts, structure and a 3-day sample for free. The planner gives the day-by-day assignment for all 106 days and every gap day. Keep that line on every page; it is the reason to buy.
- **Mobile sticky CTA (P2):** a small bottom bar on guides that appears after 40% scroll: "SSC 2027 planner · ₹99 · Get it" → `/checkout/`, `position: "sticky"`.
- **No UTM parameters on internal links.** They overwrite the session source in analytics. Attribution comes from `GuideCtaClick` and the referrer.

---

## Section D: Internal linking, Meta Pixel and sitemap specs

### D.1 Internal linking

**Global footer (`SiteFooter` in `components/Shell.tsx`, shown on every page):** add a "Free SSC 2027 guides / मोफत मार्गदर्शक" row above the policy links:

| Anchor text | Target |
|---|---|
| SSC 2027 time table | `/maharashtra-ssc-board-time-table-2027/` |
| 60-day SSC study plan | `/maharashtra-ssc-study-plan-2027/` |
| Question paper practice plan | `/maharashtra-ssc-question-papers-revision-plan-2027/` |
| दहावी वेळापत्रक 2027 (`lang="mr"`) | `/dahavi-velapatrak-2027/` |
| Gap days between papers | `/maharashtra-ssc-2027-gap-days-between-papers/` |

**Hub → spokes:** the `FreeGuides` section (C.6) plus the footer.

**Contextual spoke → spoke links (in body copy, descriptive anchors, each link once per page):**

| From | To | Anchor |
|---|---|---|
| S1 | S5 | how many gap days you get between papers |
| S1 | S2 | a 60-day study plan built on these dates |
| S1 | S4 | मराठीत वाचा: दहावी वेळापत्रक 2027 |
| S2 | S1 | SSC 2027 time table |
| S2 | S3 | question paper practice plan |
| S2 | S5 | what to do on each gap day |
| S3 | S2 | 60-day SSC study plan |
| S3 | S1 | exam dates for every paper |
| S4 | S5 | दोन पेपरमधील दिवसांचे नियोजन (English) |
| S4 | S2 | 60-day study plan (English) |
| S5 | S1 | full SSC 2027 time table |
| S5 | S2 | SSC study plan for the weeks before 15 February |

**Rules:** use `next/link` with trailing-slash `href`s; no `nofollow` on internal links; external links to mahahsscboard.in and ebalbharati.in use `target="_blank" rel="noopener"` (keep them followed; they are citations). Each spoke ends with a "More free SSC 2027 guides" block listing the other four.

### D.2 `sitemap.xml` and `robots.txt`

**`app/sitemap.ts`** (static export emits `out/sitemap.xml`):
```ts
import type { MetadataRoute } from "next";
import { SITE_URL, ROUTES } from "@/lib/seo/routes";
export const dynamic = "force-static";
export default function sitemap(): MetadataRoute.Sitemap {
  return ROUTES.filter((r) => r.inSitemap).map((r) => ({
    url: `${SITE_URL}${r.path}`,
    lastModified: r.modified,          // real content date, never new Date()
  }));
}
```
Included: `/`, the five spokes, `/privacy/`, `/terms/`, `/refund-policy/`. Excluded: `/checkout/`, `/success/`, `/failed/`, `/payment-pending/`. Omit `priority` and `changefreq`; Google ignores them. Change `modified` only when the page content really changes (for example when hall-ticket dates are announced).

**`app/robots.ts`:**
```ts
import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo/routes";
export const dynamic = "force-static";
export default function robots(): MetadataRoute.Robots {
  if (process.env.NEXT_PUBLIC_APP_ENV === "staging") return { rules: { userAgent: "*", disallow: "/" } };
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${SITE_URL}/sitemap.xml` };
}
```
Do not `Disallow` `/checkout/` and the other transactional pages. A disallowed page cannot be crawled, so Google would never see its `noindex`.

If either file fails to build under `output: "export"`, fall back to static `public/robots.txt` and `public/sitemap.xml` with the same content, and keep `lib/seo/routes.ts` as the source by generating them in a `prebuild` script.

**`public/_headers`** (Cloudflare Pages reads it from the uploaded output):
```
https://:project.pages.dev/*
  X-Robots-Tag: noindex

https://:version.:project.pages.dev/*
  X-Robots-Tag: noindex
```

**noindex on transactional pages:** add `layout.tsx` to `app/checkout/`, `app/success/`, `app/failed/`, `app/payment-pending/`:
```ts
import type { Metadata } from "next";
export const metadata: Metadata = { robots: { index: false, follow: true } };
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
```
(`checkout` and `failed` pages are `"use client"` and cannot export metadata themselves.)

### D.3 Meta Pixel route tracking

**No change** to the base code, the noscript image, `MetaPixelRouteTracker`, `InitiateCheckout` or `Purchase`.

**Add to `lib/metaPixel.ts`:**
```ts
/** Custom event (fbq trackCustom). Same gating and error handling as trackPixel. No personal data. */
export function trackCustomPixel(event: string, params?: Record<string, unknown>): void { /* fbq("trackCustom", event, params) */ }
```
**`GuideCtaClick`** from `components/seo/GuideCta.tsx` on click: `{ guide: "<path>", position: "mid" | "bottom" | "sticky", destination: "/#previews" | "/checkout/" | "/" }`. Fire it before navigation; `fbq` queues the request, so no `preventDefault` is needed.

**Verification (after build, before and after deploy):**
1. `out/<spoke>/index.html` contains `connect.facebook.net/en_US/fbevents.js` and `fbq('init','1768363301265463')` in a production build without `NEXT_PUBLIC_APP_ENV`. A staging build (`NEXT_PUBLIC_APP_ENV=staging`) must not contain it.
2. Meta Pixel Helper (Chrome) on a spoke: exactly one `PageView` on load.
3. Click a footer link from a spoke to another spoke: exactly one additional `PageView` (client navigation).
4. Click a guide CTA: `GuideCtaClick` with the right params, then `PageView` on `/` or `/checkout/`, then `InitiateCheckout` on checkout.
5. Events Manager → Test Events shows the same sequence with page URLs on `ssc.phixl.online`.
6. Create a custom conversion in Events Manager on `GuideCtaClick` so ads reporting can see guide-assisted traffic.

**GA4 (optional, only when the owner supplies a Measurement ID):** `lib/analytics.ts` loads `gtag.js` with `NEXT_PUBLIC_GA_ID`, same production-and-not-staging gating as the pixel. GA4 enhanced measurement records history-based page changes by default, so no route tracker is needed. Send `guide_cta_click` with the same params. Add a Google Analytics paragraph to `app/privacy/page.tsx` section 3 in the same release; the policy currently names only Razorpay, Resend, Cloudflare and Meta.

**Search Console verification:** use a URL-prefix property `https://ssc.phixl.online/` verified by HTML tag: root layout `metadata.verification = { google: process.env.NEXT_PUBLIC_GSC_VERIFICATION }` (emitted only when set). Do not use DNS verification; the README forbids changing the root domain's DNS.

---

## Section E: Step-by-step implementation checklist (for the implementing agent)

**Ground rules**
- Read before coding (Next.js 16 differs from older versions; see `AGENTS.md`): `node_modules/next/dist/docs/01-app/01-getting-started/14-metadata-and-og-images.md`, `.../03-api-reference/04-functions/generate-metadata.md` (sections `alternates`, `robots`, `verification`, "Merging"), `.../03-api-reference/03-file-conventions/01-metadata/sitemap.md`, `robots.md`, `.../02-guides/json-ld.md`, `.../02-guides/static-exports.md`.
- Do not change the Worker, checkout logic, payment code, product catalog prices or `PRODUCT.seo`.
- (Historical) Two older untracked cover images were left alone in Phase 1; v1.3 archived them under `marketing-assets/archive/`.
- Do not deploy. Deployment is the owner's step (E14).
- Use existing Tailwind tokens (`ink-900`, `cream`, `rani`, `marigold`, `teal`, `saffron-*`) and fonts (`homeFontVariables`, `font-display`, `font-body`). Minimum body text 17px for older readers.

**E1. Branch.** `git checkout -b seo-guides-2027`.

**E2. SEO data and helpers (new files)**
- `lib/seo/routes.ts`: `SITE_URL = "https://" + PRODUCT.domain`; `OG_IMAGE` (`/og/ssc-2027-planner-1200x630.jpg`, 1200×630, with fallback to the 2752×1536 desktop cover WebP if the JPG is not present yet); `ROUTES` array with `{ path, title, description, h1, shortName, lang: "en" | "mr", published, modified, inSitemap }` for `/`, the five spokes and the three policy pages. Titles and descriptions exactly as in Section C.
- `lib/seo/examSchedule.ts`: `EXAM_SCHEDULE` rows from C.0 (ISO date, weekday EN/MR, paper EN/MR, shift); `PRACTICALS = { start: "2027-01-28", end: "2027-02-13" }`; `SHIFTS`; `TIMETABLE_SOURCE = { released: "2026-11-07", url: "https://mahahsscboard.in" }`; `PATH_PAPERS` for A/B/C; `gapDays(path)` returning per-day rows and totals. Add a dev assertion that totals are A=20, B=20, C=19 and that the gaps after Marathi and before Algebra match `PATHS[].gapSummary` in `content.ts`.
- `lib/seo/schema.ts`: `organizationNode()`, `websiteNode()`, `productNode()`, `articleNode(route)`, `breadcrumbNode(route)`, `faqNode(items)`, `graph(...nodes)`.
- `components/seo/JsonLd.tsx`: renders `<script type="application/ld+json">` with `JSON.stringify(data).replace(/</g, "\\u003c")`.
- `lib/seo/faqs.ts`: FAQ arrays for the five spokes (text from Section C).

**E3. Root layout (`app/layout.tsx`)**
- Keep `title`/`description` defaults. Remove `openGraph.url`. Add `verification: { google: process.env.NEXT_PUBLIC_GSC_VERIFICATION }` only when the variable is set.
- Render `<JsonLd data={graph(organizationNode(), websiteNode())} />` in `<body>`.
- Do **not** add `alternates.canonical` here; every page would inherit the home canonical.
- Add `NEXT_PUBLIC_GSC_VERIFICATION=` and `NEXT_PUBLIC_GA_ID=` (empty, commented as public build-time values) to `.env.example`.

**E4. noindex layouts:** create `app/checkout/layout.tsx`, `app/success/layout.tsx`, `app/failed/layout.tsx`, `app/payment-pending/layout.tsx` (D.2). Add `alternates.canonical` metadata to `app/privacy/page.tsx`, `app/terms/page.tsx`, `app/refund-policy/page.tsx` (they are Server Components).

**E5. Crawl files:** `app/sitemap.ts`, `app/robots.ts` (D.2).

**E6. Cloudflare headers:** `public/_headers` (D.2).

**E7. Analytics:** add `trackCustomPixel` to `lib/metaPixel.ts`. GA4 (`lib/analytics.ts` + layout script + privacy policy paragraph) only if `NEXT_PUBLIC_GA_ID` is provided; otherwise skip and note it in the report.

**E8. Guide components and pages**
- Export `WeeklyCard`, `ExamGap`, `MistakeLog` from `components/landing/Previews.tsx` (add `export` only; no behaviour change).
- `components/seo/GuideHeader.tsx` (server): logo → `/`, link "SSC 2027 Planner · ₹99" → `/`.
- `components/seo/Breadcrumbs.tsx` (server).
- `components/seo/GuideCta.tsx` (client): props `{ guide, position, href, heading, body, button, lang }`; static price `formatPrice(PRODUCT.pricePaise)`; calls `trackCustomPixel("GuideCtaClick", …)`; includes the trust strip.
- `components/seo/TrustStrip.tsx`, `components/seo/FaqList.tsx` (server, `<details>`), `components/seo/RelatedGuides.tsx` (server, reads `ROUTES`), `components/seo/ExamTable.tsx` (`lang` prop), `components/seo/GapDaysTable.tsx` (`path` prop), `components/seo/SampleSchedule.tsx` (`lang` prop).
- Optional P2: `components/seo/StickyGuideCta.tsx` (client).
- `app/(guides)/layout.tsx`: nested layout (no `<html>`), wraps children in a `div` with `homeFontVariables`, cream background and `font-body`; renders `GuideHeader` above and `SiteFooter` below.
- Pages, each with `metadata` (C.0 pattern), `JsonLd` (`articleNode`, `breadcrumbNode`, `faqNode`) and the outline from Section C:
  - `app/(guides)/maharashtra-ssc-board-time-table-2027/page.tsx`
  - `app/(guides)/maharashtra-ssc-study-plan-2027/page.tsx`
  - `app/(guides)/maharashtra-ssc-question-papers-revision-plan-2027/page.tsx`
  - `app/(guides)/dahavi-velapatrak-2027/page.tsx` (`<main lang="mr">`)
  - `app/(guides)/maharashtra-ssc-2027-gap-days-between-papers/page.tsx`

**E9. Hub (`/`)**
- `app/page.tsx`: add `metadata` with the C.6 title and description, `alternates.canonical: "/"`, complete `openGraph` (type `website`, `url: "/"`, `locale: "mr_IN"`, image) and `twitter`. Render `<JsonLd data={graph(productNode())} />`.
- `components/landing/FreeGuides.tsx` (client, uses `useT`) inserted between `<Faq />` and `<FinalCta />`.
- `components/Shell.tsx` `SiteFooter`: add the guides row (D.1).
- P2: `components/landing/Price.tsx` loading state shows the catalog price (C.6).

**E10. SEO check script:** `scripts/check-seo.mjs` plus `"check:seo": "node scripts/check-seo.mjs"` in `package.json`. For every path in `ROUTES` (read the TS file with `--experimental-strip-types`, as other scripts do, or keep a JSON copy) it reads `out/<path>index.html` and fails if any of these is missing or wrong:
- exactly one `<title>` equal to the route title, and its length ≤ 60 code points
- `meta[name=description]` equal to the route description and ≤ 155 code points
- `link[rel=canonical]` equal to `https://ssc.phixl.online<path>`
- `og:url` equal to the canonical URL
- exactly one `<h1>`
- at least one `application/ld+json` block that parses as JSON; spokes contain `Article`, `BreadcrumbList` and `FAQPage`; `/` contains `Product`
- `/checkout/`, `/success/`, `/failed/`, `/payment-pending/` contain `noindex`
- `out/sitemap.xml` lists exactly the `inSitemap` routes; `out/robots.txt` contains the `Sitemap:` line; `out/_headers` exists
- no page except `/` uses the word "planner" in its `<title>`; no two titles share a primary keyword (B.5 rules 2–4)

**E11. Build and verify (PowerShell, repo root)**
```powershell
npm run lint
npm run build
npm run check:seo
Get-Content out\robots.txt
Get-Content out\sitemap.xml
Select-String -Path out\maharashtra-ssc-board-time-table-2027\index.html -Pattern 'rel="canonical"','application/ld\+json','fbevents.js'
$env:NEXT_PUBLIC_APP_ENV="staging"; $env:NEXT_PUBLIC_PRODUCT_SLUG="fixture-planner"; npm run build; Get-Content out\robots.txt; Remove-Item Env:NEXT_PUBLIC_APP_ENV, Env:NEXT_PUBLIC_PRODUCT_SLUG
npm run build   # rebuild production output last so out\ is not left as staging
```
Expected: staging `robots.txt` is `Disallow: /` and no `fbevents.js` in staging HTML; production `robots.txt` allows all and lists the sitemap.

Local preview: `npx serve out` and open each guide at 375 px and 1280 px widths. Check that Marathi conjuncts render (Noto Serif Devanagari / Mukta), tables scroll horizontally on phones, and every CTA goes to the right place.

**E12. Report.** Write `docs/SEO_PHASE_1_BUILD_REPORT.md` (matching the existing `docs/PHASE_*` reports): files changed, check results, anything skipped and why.

**E13. Commit** on the branch with a clear message. Do not push or merge without the owner.

**E14. Owner: deploy** (from `docs/PRODUCTION_DEPLOYMENT_STATUS.md`): production build with `NEXT_PUBLIC_PRODUCT_SLUG=ssc-2027` and the production `NEXT_PUBLIC_API_BASE_URL`, no `NEXT_PUBLIC_APP_ENV`, then from `workers/commerce-api`: `npx wrangler pages deploy ..\..\out --project-name phixl-ssc --branch main`.

### Owner tasks before deploy

| # | Task |
|---|---|
| O1 | Check every date in C.0 against the Board PDF dated 07/11/2026 on mahahsscboard.in. Secondary reports disagree on the last paper (Indian Express says 11 March; Aakash, PW and Times Now say 15 March, as does the planner). Confirm the 80/20 paper pattern |
| O2 | Provide the GSC HTML-tag token (`NEXT_PUBLIC_GSC_VERIFICATION`) and, if wanted, the GA4 Measurement ID |
| O3 | Export a 1200×630 JPG (< 300 KB) of the cover to `public/og/ssc-2027-planner-1200x630.jpg` |
| O4 | Native-speaker proofread of S4 and all Marathi CTAs |
| O5 | Confirm whether Semi-English students (Marathi as first language) can use the planner as-is. If yes, add one sentence to S2 and S4 and target "semi english 10th study plan" |
| O6 | Optional E-E-A-T: a 2–3 line "Who made this" note with a real name and relevant background. The agent must not invent one |

---

## Section F: 60-day indexing and growth plan

### F.1 Indexing (days 0–3)

1. Deploy. Open each new URL on `ssc.phixl.online` and confirm 200 status; confirm `https://phixl-ssc.pages.dev/` returns `X-Robots-Tag: noindex` (`curl -I`).
2. Search Console: add URL-prefix property, verify, submit `https://ssc.phixl.online/sitemap.xml`.
3. URL Inspection → Request indexing for `/` and the five spokes (6 requests; the daily quota is about 10 per property).
4. Bing Webmaster Tools: import from Search Console, submit the sitemap. In Cloudflare, Crawler Hints (IndexNow) only applies to proxied zones; `ssc.phixl.online` DNS is at Hostinger, so use Bing's manual URL submission instead.
5. Share each spoke once in the channels where parents already are (WhatsApp groups, Facebook parent groups). Real visits and links help discovery.

Requested pages are often indexed within 1–3 days for a small site, but Google does not guarantee it. If a page is "Discovered – currently not indexed" after 5 days, strengthen its internal links from `/` and re-request.

### F.2 Realistic ranking expectations

| Page | Likely in 14–21 days | Why |
|---|---|---|
| S4 दहावी वेळापत्रक / अभ्यास नियोजन | Page 1–2 for study-plan wording; page 2–4 for "दहावी वेळापत्रक 2027" | Few Marathi study-plan pages; Marathi news sites own exam-date wording |
| S5 gap days | Page 1–2 | Almost no direct answers per language path |
| S2 60-day plan | Page 1–2 for "60 days study plan ssc" variants | SERP is mostly Quora threads |
| S3 practice plan | Page 2+ for practice-plan queries; not ranking for "pdf download" | Strong incumbents; mismatched intent for PDF seekers |
| S1 time table | Not top 20 for the head term; possible for long-tail ("time table 2027 hindi sanskrit path", "practical exam date 2027") | Large education and news publishers |

### F.3 Week-by-week

| When | Action |
|---|---|
| Week 1 | Index. Check GSC Pages report daily. Answer the matching Quora questions ("how to study for SSC in 2 months") with genuine, useful answers that link to S2, disclosing that you made the planner |
| Week 2 | GSC Performance → Queries per page. Where a page has impressions but CTR < 2%, rewrite its title and description (keep the primary keyword). Add new PAA questions found in live SERPs to the FAQ |
| Week 3–4 | Expand the best-performing spoke by 300–500 words on the queries it already gets impressions for. Post a short YouTube video in Marathi (the existing 44-second ad cut works) on "दहावी अभ्यास वेळापत्रक 2027" with a link to S4 |
| January | When the Board announces hall tickets, update S1 and S4 (and their `modified` dates), then request re-indexing. Shift CTA copy to "X days left" wording |
| Late Jan–Feb | S5 peaks. Put it first in the hub's guides section and the footer. Keep CTAs focused on "every gap day assigned" |
| After 15 Mar | Sales window closes. Keep pages live and update them for SSC 2028 at the same URLs only if the year-free intent fits; otherwise create 2028 URLs and link from the 2027 pages |

### F.4 Measurement

- GSC: impressions, clicks, CTR and average position per spoke; query lists per page.
- Meta Events Manager: `GuideCtaClick` by `guide` and `position` → `InitiateCheckout` → `Purchase`.
- GA4 (if added): landing page × `guide_cta_click` × `purchase` (send a GA `purchase` event only if added with the same deduplication rule as the pixel).
- Decision rule after 14 days: if a guide gets clicks but no `GuideCtaClick`, move the mid CTA higher and sharpen the free-vs-paid line; if it gets `GuideCtaClick` but no `InitiateCheckout`, send its bottom CTA to `/` instead of `/checkout/`.

---

## Appendix 1: Files to create or modify

| Action | Path |
|---|---|
| Create | `lib/seo/routes.ts`, `lib/seo/examSchedule.ts`, `lib/seo/schema.ts`, `lib/seo/faqs.ts` |
| Create | `components/seo/JsonLd.tsx`, `GuideHeader.tsx`, `Breadcrumbs.tsx`, `GuideCta.tsx`, `TrustStrip.tsx`, `FaqList.tsx`, `RelatedGuides.tsx`, `ExamTable.tsx`, `GapDaysTable.tsx`, `SampleSchedule.tsx` (`StickyGuideCta.tsx` P2) |
| Create | `components/landing/FreeGuides.tsx` |
| Create | `app/(guides)/layout.tsx` and the five `app/(guides)/<slug>/page.tsx` |
| Create | `app/sitemap.ts`, `app/robots.ts` |
| Create | `app/checkout/layout.tsx`, `app/success/layout.tsx`, `app/failed/layout.tsx`, `app/payment-pending/layout.tsx` |
| Create | `public/_headers`, `scripts/check-seo.mjs`, `docs/SEO_PHASE_1_BUILD_REPORT.md` |
| Create (optional) | `lib/analytics.ts` |
| Modify | `app/layout.tsx` (verification, remove og url, Organization/WebSite JSON-LD) |
| Modify | `app/page.tsx` (metadata, Product JSON-LD, FreeGuides) |
| Modify | `app/privacy/page.tsx`, `app/terms/page.tsx`, `app/refund-policy/page.tsx` (canonical; privacy adds GA paragraph only if GA is added) |
| Modify | `components/Shell.tsx` (footer guides row) |
| Modify | `components/landing/Previews.tsx` (export three components) |
| Modify | `lib/metaPixel.ts` (`trackCustomPixel`) |
| Modify | `package.json` (`check:seo` script), `.env.example` (two empty public variables) |
| Modify (P2) | `components/landing/Price.tsx` (static price while loading) |

## Appendix 2: Sources

- Exam schedule, shifts, practical dates and PDF location: [Aakash News, Maharashtra SSC Time Table 2027](https://news.aakash.ac.in/school-boards/maharashtra-ssc-time-table-2027); cross-checked with [PW Maharashtra SSC Notification 2027](https://www.pw.live/msbshse/exams/maharashtra-ssc-notification), [Times Now](https://www.timesnownews.com/education/maharashtra-ssc-hsc-time-table-2027-released-check-class-10-12-exam-dates-article-156478848) and [Vedantu](https://www.vedantu.com/maharashtra-board/msbshse-class-10-date-sheet-time-table). Conflicting end date: [Indian Express](https://indianexpress.com/article/education/maharashtra-board-ssc-hsc-exam-dates-2027-out-check-msbshse-schedule-class-10th-12th-shift-timings-10954630/). Official source to verify: mahahsscboard.in.
- Paper pattern (80 + 20, 35% pass): [PW exam pattern](https://www.pw.live/state-prep/exams/maharashtra-ssc-exam-pattern), [Aakash grading system](https://www.aakash.ac.in/boards/maharashtra-board-class-10-result-2026-grading-system); conflicting figure: [Shiksha guide PDF](https://images.shiksha.com/mediadata/examGuides/examSectionGuide2081_Pattern_2026-11-08-03-00.pdf).
- FAQ rich results: [Google Search Central blog, August 2023](https://developers.google.com/search/blog/2023/08/howto-faq-changes); reports of full removal on 7 May 2026: [qck.co](https://qck.co/blog/faq-schema-not-showing-in-google), [greadme](https://www.greadme.com/blog/schemas/what-is-faqpage-schema-complete-guide). Google's FAQ documentation URL now redirects to its documentation-updates page.
- Competitor landscape: live searches on 5 December 2026 for the queries in B.1 (PW, Aakash, Vedantu, Jagran Josh, maharashtrastudy.com, Oswal, Quora results).
- `pages.dev` noindex via `_headers`: [Cloudflare Pages headers documentation](https://developers.cloudflare.com/pages/configuration/headers/).
- Next.js behaviour: local docs in `node_modules/next/dist/docs/01-app/` (static exports, metadata merging, sitemap, robots, JSON-LD).

Content from external sources was paraphrased for compliance with licensing restrictions.
