/**
 * Renders one JSON-LD block. `<` is escaped so a value can never close the script tag early (Next.js JSON-LD guide).
 * Server component: the markup is in the static HTML.
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
