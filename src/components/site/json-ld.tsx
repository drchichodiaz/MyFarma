/**
 * Datos estructurados (schema.org) para buscadores. `<` se escapa para que ningún texto de la
 * base pueda cerrar el <script>.
 */
export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
