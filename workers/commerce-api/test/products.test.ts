import { describe, expect, it } from "vitest";
import worker, { type Env } from "../src/index";

interface FakeProduct {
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

const R2_KEY = "products/ssc-2027/v1.1/planner-a4.pdf";

/** Minimal in-memory D1 stand-in covering only the queries the product routes issue. */
function fakeDb(products: FakeProduct[]): D1Database {
  const assets = [
    { slug: "a4", label: "A4 PDF", file_name: "ssc-2027-planner-a4.pdf", r2_key: R2_KEY },
    { slug: "phone", label: "Phone PDF", file_name: "ssc-2027-planner-phone.pdf", r2_key: "x" },
  ];
  return {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...a: unknown[]) {
          args = a;
          return stmt;
        },
        async first() {
          return products.find((p) => p.slug === args[0]) ?? null;
        },
        async all() {
          if (sql.includes("FROM product_assets")) {
            // The real query never selects r2_key; mirror that.
            return { results: assets.map(({ slug, label, file_name }) => ({ slug, label, file_name })) };
          }
          return { results: products.filter((p) => p.active === 1).map((p) => ({ domain: p.domain })) };
        },
      };
      return stmt;
    },
  } as unknown as D1Database;
}

const ssc = (over: Partial<FakeProduct> = {}): FakeProduct => ({
  id: "prod_ssc_2027",
  slug: "ssc-2027",
  domain: "ssc.phixl.online",
  name: "SSC 2027 Marathi Study Planner",
  description: "d",
  price_paise: 14900,
  currency: "INR",
  active: 1,
  current_release: "v1.1",
  config_json: JSON.stringify({ email: { supportEmail: "support@example.test" } }),
  ...over,
});

const makeCall = (products: FakeProduct[], environment = "production") => {
  const env = { ENVIRONMENT: environment, DB: fakeDb(products) } as unknown as Env;
  return (path: string, init?: RequestInit) =>
    worker.fetch(new Request(`https://api.phixl.online${path}`, init), env);
};

describe("GET /v1/products/:slug (D1-backed)", () => {
  it("returns the product from D1 with the server-side price", async () => {
    const call = makeCall([ssc({ price_paise: 12300 })]);
    const res = await call("/v1/products/ssc-2027", {
      headers: { Origin: "https://ssc.phixl.online" },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.pricePaise).toBe(12300); // proves the value is not hardcoded
    expect(body.currency).toBe("INR");
    expect(body.currentRelease).toBe("v1.1");
    expect((body.assets as unknown[]).length).toBe(2);
    expect(JSON.stringify(body)).not.toContain("r2_key");
    expect(JSON.stringify(body)).not.toContain(R2_KEY);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://ssc.phixl.online");
  });

  it("404s for an unknown product using the shared error format", async () => {
    const res = await makeCall([ssc()])("/v1/products/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: { code: "product_not_found", message: "Product not found." },
    });
  });

  it("404s for an inactive product", async () => {
    const res = await makeCall([ssc({ active: 0 })])("/v1/products/ssc-2027");
    expect(res.status).toBe(404);
  });

  it("rejects unregistered origins, including the root domain", async () => {
    const call = makeCall([ssc()]);
    for (const origin of ["https://evil.example", "https://phixl.online"]) {
      const res = await call("/v1/products/ssc-2027", { headers: { Origin: origin } });
      expect(res.status).toBe(403);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    }
  });

  it("does not register the origin of an inactive product", async () => {
    const res = await makeCall([ssc({ active: 0 })])("/v1/products/ssc-2027", {
      headers: { Origin: "https://ssc.phixl.online" },
    });
    expect(res.status).toBe(403);
  });

  it("answers preflight for a registered origin", async () => {
    const res = await makeCall([ssc()])("/v1/orders", {
      method: "OPTIONS",
      headers: { Origin: "https://ssc.phixl.online" },
    });
    expect(res.status).toBe(204);
  });

  it("allows localhost:3000 only outside production", async () => {
    const dev = await makeCall([ssc()], "development")("/v1/products/ssc-2027", {
      headers: { Origin: "http://localhost:3000" },
    });
    expect(dev.status).toBe(200);
    const prod = await makeCall([ssc()], "production")("/v1/products/ssc-2027", {
      headers: { Origin: "http://localhost:3000" },
    });
    expect(prod.status).toBe(403);
  });

  it("returns the shared 404 format for unknown routes", async () => {
    const res = await makeCall([ssc()])("/");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_found", message: "Route not found." } });
  });
});
