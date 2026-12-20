-- One-off price cutover for the active SSC 2027 product: Rs 99 (9900 paise) -> Rs 149 (14900 paise).
-- Touches ONLY products.price_paise / updated_at for slug 'ssc-2027'. It never reads or writes `orders` or `payments`,
-- so past buyers' recorded amounts (9900) stay accurate. Idempotent: re-running changes nothing once the price is 14900.
-- Not a migration: do not place it in workers/commerce-api/migrations.
UPDATE products
SET price_paise = 14900,
    updated_at  = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE slug = 'ssc-2027'
  AND price_paise <> 14900;
