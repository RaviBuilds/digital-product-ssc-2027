/**
 * Product reads from D1. D1 is the source of truth for price, status, release and assets.
 * R2 keys are never selected here, so they cannot reach an API response.
 */
import type { PublicProduct } from "@phixl/shared-types";

interface ProductRow {
  id: string;
  slug: string;
  domain: string;
  name: string;
  description: string;
  price_paise: number;
  currency: string;
  active: number;
  current_release: string;
  config_json: string;
}

interface AssetRow {
  slug: string;
  label: string;
  file_name: string;
}

export interface ProductRecord {
  active: boolean;
  product: PublicProduct;
  /** Server-side only. Not part of the public API response. */
  email: { fromAddress: string; replyTo: string };
}

function supportEmailFrom(configJson: string): string {
  try {
    const cfg = JSON.parse(configJson) as { email?: { supportEmail?: unknown } };
    return typeof cfg.email?.supportEmail === "string" ? cfg.email.supportEmail : "";
  } catch {
    return "";
  }
}

function emailSenderFrom(configJson: string): { fromAddress: string; replyTo: string } {
  try {
    const cfg = JSON.parse(configJson) as { email?: { fromAddress?: unknown; replyTo?: unknown } };
    return {
      fromAddress: typeof cfg.email?.fromAddress === "string" ? cfg.email.fromAddress : "orders@mail.phixl.online",
      replyTo: typeof cfg.email?.replyTo === "string" ? cfg.email.replyTo : "",
    };
  } catch {
    return { fromAddress: "orders@mail.phixl.online", replyTo: "" };
  }
}

/** Returns the product (active or not) or null when the slug does not exist. */
export async function findProductBySlug(
  db: D1Database,
  slug: string,
): Promise<ProductRecord | null> {
  const row = await db
    .prepare(
      `SELECT id, slug, domain, name, description, price_paise, currency, active, current_release, config_json
       FROM products WHERE slug = ?`,
    )
    .bind(slug)
    .first<ProductRow>();
  if (!row) return null;

  const { results } = await db
    .prepare(
      `SELECT a.slug, a.label, a.file_name
       FROM product_assets a
       JOIN product_releases r ON r.id = a.release_id
       WHERE a.product_id = ? AND r.version = ? AND a.active = 1
       ORDER BY a.slug`,
    )
    .bind(row.id, row.current_release)
    .all<AssetRow>();

  return {
    active: row.active === 1,
    product: {
      id: row.id,
      slug: row.slug,
      domain: row.domain,
      name: row.name,
      description: row.description,
      pricePaise: row.price_paise,
      currency: row.currency as PublicProduct["currency"],
      currentRelease: row.current_release,
      assets: results.map((a) => ({ slug: a.slug, label: a.label, fileName: a.file_name })),
      supportEmail: supportEmailFrom(row.config_json),
    },
    email: emailSenderFrom(row.config_json),
  };
}

/** Hostnames of active, registered products. Used for CORS. */
export async function listActiveProductDomains(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT domain FROM products WHERE active = 1")
    .all<{ domain: string }>();
  return results.map((r) => r.domain);
}
