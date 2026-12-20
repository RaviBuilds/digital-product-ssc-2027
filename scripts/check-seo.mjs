/**
 * Verifies the static export in out/ against the SEO blueprint (SEO_STRATEGY_AND_IMPLEMENTATION.md, Section E10).
 *
 *   npm run build && npm run check:seo             production build checks
 *   npm run check:seo -- --staging                 staging build checks (no indexing, no tracking tags)
 *
 * Reads lib/seo/routes.ts and lib/seo/examSchedule.ts directly (they have no imports), so Node needs type stripping:
 * the npm script passes --experimental-strip-types like the other scripts in this folder.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ROUTES, SITE_URL } from "../lib/seo/routes.ts";
import { assertScheduleMatchesPlanner } from "../lib/seo/examSchedule.ts";
import { COVER_IMAGE, DESKTOP_IMAGE, OG_IMAGE_FILE } from "../lib/seo/images.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "out");
const staging = process.argv.includes("--staging");

const failures = [];
const fail = (where, msg) => failures.push(`${where}: ${msg}`);
const len = (s) => Array.from(s).length;
const hasDevanagari = (s) => /[\u0900-\u097F]/.test(s);

function decode(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function readOut(rel) {
  const file = join(out, rel);
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}

function htmlFor(path) {
  return readOut(path === "/" ? "index.html" : `${path.slice(1)}index.html`);
}

/** Value of an attribute inside the first tag matching `tagRe`. */
function tagAttr(html, tagRe, attr) {
  const tag = html.match(tagRe)?.[0];
  if (!tag) return null;
  const m = tag.match(new RegExp(`${attr}="([^"]*)"`));
  return m ? decode(m[1]) : null;
}

function jsonLdBlocks(html) {
  const blocks = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      blocks.push(JSON.parse(m[1]));
    } catch (e) {
      blocks.push({ __error: String(e) });
    }
  }
  return blocks;
}

function nodeTypes(blocks) {
  const types = new Set();
  for (const b of blocks) for (const n of b["@graph"] ?? [b]) if (n["@type"]) types.add(n["@type"]);
  return types;
}

if (!existsSync(out)) {
  console.error("out/ does not exist. Run `npm run build` first.");
  process.exit(1);
}

try {
  assertScheduleMatchesPlanner();
} catch (e) {
  fail("examSchedule", String(e.message));
}

const robotsTxt = readOut("robots.txt");
const sitemapXml = readOut("sitemap.xml");

if (staging) {
  if (!robotsTxt || !/Disallow:\s*\//.test(robotsTxt)) fail("robots.txt", "staging build must contain `Disallow: /`");
  for (const r of ROUTES) {
    const html = htmlFor(r.path);
    if (!html) continue;
    if (html.includes("fbevents.js")) fail(r.path, "staging build must not load the Meta Pixel");
    if (html.includes("googletagmanager.com")) fail(r.path, "staging build must not load the Google tag");
  }
} else {
  const titles = new Map();
  for (const r of ROUTES) {
    const where = r.path;
    const html = htmlFor(r.path);
    if (!html) {
      fail(where, `out file missing (${r.path === "/" ? "index.html" : `${r.path.slice(1)}index.html`})`);
      continue;
    }

    const blocks = jsonLdBlocks(html);
    if (blocks.some((b) => b.__error)) fail(where, "a JSON-LD block does not parse");

    if (r.kind === "noindex") {
      const robots = tagAttr(html, /<meta name="robots"[^>]*>/, "content") ?? "";
      if (!/noindex/i.test(robots)) fail(where, `expected a robots meta with noindex, found "${robots}"`);
      continue;
    }

    const titleTags = [...html.matchAll(/<title>([\s\S]*?)<\/title>/g)];
    if (titleTags.length !== 1) fail(where, `expected exactly one <title>, found ${titleTags.length}`);
    const title = titleTags[0] ? decode(titleTags[0][1]) : "";
    if (title !== r.title) fail(where, `title is "${title}", expected "${r.title}"`);
    if (len(title) > 60) fail(where, `title is ${len(title)} characters (limit 60)`);
    if (titles.has(title)) fail(where, `title duplicates ${titles.get(title)}`);
    titles.set(title, where);

    const desc = tagAttr(html, /<meta name="description"[^>]*>/, "content") ?? "";
    if (desc !== r.description) fail(where, `description is "${desc}", expected "${r.description}"`);
    if (len(desc) > 155) fail(where, `description is ${len(desc)} characters (limit 155)`);

    const canonical = tagAttr(html, /<link rel="canonical"[^>]*>/, "href");
    if (canonical !== `${SITE_URL}${r.path}`) fail(where, `canonical is "${canonical}", expected "${SITE_URL}${r.path}"`);

    const h1s = (html.match(/<h1[\s>]/g) ?? []).length;
    if (h1s !== 1) fail(where, `expected exactly one <h1>, found ${h1s}`);

    const types = nodeTypes(blocks);
    if (!types.has("Organization") || !types.has("WebSite")) fail(where, "missing Organization / WebSite JSON-LD");

    if (r.kind === "home" || r.kind === "guide") {
      const ogUrl = tagAttr(html, /<meta property="og:url"[^>]*>/, "content");
      if (ogUrl !== `${SITE_URL}${r.path}`) fail(where, `og:url is "${ogUrl}", expected "${SITE_URL}${r.path}"`);
      if (!/<meta property="og:image"/.test(html)) fail(where, "missing og:image");
      const ogImage = tagAttr(html, /<meta property="og:image"[^>]*>/, "content");
      if (ogImage !== `${SITE_URL}${OG_IMAGE_FILE.src}`) fail(where, `og:image is "${ogImage}", expected "${SITE_URL}${OG_IMAGE_FILE.src}"`);
      const twImage = tagAttr(html, /<meta name="twitter:image"[^>]*>/, "content");
      if (twImage !== `${SITE_URL}${OG_IMAGE_FILE.src}`) fail(where, `twitter:image is "${twImage}", expected "${SITE_URL}${OG_IMAGE_FILE.src}"`);
    }
    if (r.kind === "home" || r.kind === "guide") {
      if (!existsSync(join(out, OG_IMAGE_FILE.src.slice(1)))) fail(where, `OG image file missing in out/: ${OG_IMAGE_FILE.src}`);
    }
    if (r.kind === "home") {
      if (!html.includes("Semi-English")) fail(where, 'home page does not mention "Semi-English"');
      for (const img of [COVER_IMAGE.src, DESKTOP_IMAGE.src, OG_IMAGE_FILE.src]) {
        if (!html.includes(img)) fail(where, `home HTML does not reference ${img}`);
        if (!existsSync(join(out, img.slice(1)))) fail(where, `image file missing in out/: ${img}`);
      }
      const product = jsonLdBlocks(html).flatMap((b) => b["@graph"] ?? [b]).find((n) => n["@type"] === "Product");
      const images = [product?.image ?? []].flat();
      if (!/Semi-English/.test(product?.name ?? "")) fail(where, "Product JSON-LD name does not mention Semi-English");
      for (const img of [OG_IMAGE_FILE.src, COVER_IMAGE.src]) if (!images.includes(`${SITE_URL}${img}`)) fail(where, `Product JSON-LD image is missing ${img}`);
    }
    // Superseded cover files and the staging folder must not be referenced anywhere in the built page.
    for (const old of ["cover-laptop.webp", "cover-mobile.webp", "media/planner-cover.webp", "updated media", "updated%20media", "ssc-2027-study-planner"]) {
      if (html.includes(old)) fail(where, `references removed image "${old}"`);
    }
    if (r.kind === "home" && !types.has("Product")) fail(where, "home page is missing Product JSON-LD");
    if (r.kind === "home" && !html.includes("₹149")) fail(where, "static HTML does not contain the price (₹149)");
    if (r.kind === "guide") {
      for (const t of ["Article", "BreadcrumbList", "FAQPage"]) if (!types.has(t)) fail(where, `missing ${t} JSON-LD`);
      const faqBlock = blocks.flatMap((b) => b["@graph"] ?? [b]).find((n) => n["@type"] === "FAQPage");
      const visible = (html.match(/<details[\s>]/g) ?? []).length;
      if (faqBlock && faqBlock.mainEntity.length !== visible) fail(where, `FAQPage has ${faqBlock.mainEntity.length} questions but ${visible} are visible`);
    }

    // Naming rules from Section B.5. Home and Marathi pages are exempt from the English-only rules.
    if (r.kind !== "home") {
      if (/planner/i.test(title)) fail(where, 'only "/" may use "planner" in its title');
    }
    if (r.kind === "guide" && r.lang === "en") {
      const combined = `${title} ${r.h1}`;
      if (/time table/i.test(combined) && !r.path.includes("time-table")) fail(where, 'only the time table page may use "time table" in its title or H1');
      if (/gap days/i.test(combined) && !r.path.includes("gap-days")) fail(where, 'only the gap days page may use "gap days" in its title or H1');
      if (hasDevanagari(`${title} ${r.h1} ${desc}`)) fail(where, "English pages must not use Devanagari in the title, H1 or description");
    }

    // Every internal link on the page must point at a file that exists in out/.
    for (const m of html.matchAll(/href="(\/[^"#?]*)/g)) {
      const href = decode(m[1]);
      if (href.startsWith("/_next/") || href === "/") continue;
      const asFile = href.endsWith("/") ? `${href.slice(1)}index.html` : href.slice(1);
      if (!existsSync(join(out, asFile))) fail(where, `broken internal link ${href}`);
    }
  }

  // Sitemap and robots.txt
  if (!sitemapXml) fail("sitemap.xml", "missing");
  else {
    const locs = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
    const expected = ROUTES.filter((r) => r.inSitemap)
      .map((r) => `${SITE_URL}${r.path}`)
      .sort();
    if (JSON.stringify(locs) !== JSON.stringify(expected)) fail("sitemap.xml", `URLs differ.\n    found:    ${locs.join(", ")}\n    expected: ${expected.join(", ")}`);
  }
  if (!robotsTxt) fail("robots.txt", "missing");
  else {
    if (!robotsTxt.includes(`Sitemap: ${SITE_URL}/sitemap.xml`)) fail("robots.txt", "missing the Sitemap line");
    if (/Disallow:\s*\//.test(robotsTxt)) fail("robots.txt", "production robots.txt must not disallow the site");
  }
  const headers = readOut("_headers");
  if (!headers) fail("_headers", "missing");
  else if (!/pages\.dev/.test(headers) || !/X-Robots-Tag:\s*noindex/.test(headers)) fail("_headers", "must set X-Robots-Tag: noindex for *.pages.dev");

  // Tracking: informational only, because it depends on the env the build ran with.
  const hubHtml = htmlFor("/") ?? "";
  console.log(`Meta Pixel in home HTML: ${hubHtml.includes("fbq('init','1768363301265463')") ? "yes" : "NO"}`);
  console.log(`Google tag in home HTML: ${hubHtml.includes("googletagmanager.com") ? "yes" : "no (NEXT_PUBLIC_GA_ID not set for this build)"}`);
}

if (failures.length) {
  console.error(`\nSEO check failed (${failures.length}):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`SEO check passed (${staging ? "staging" : "production"}), ${ROUTES.length} routes.`);
