import Link from "next/link";
import { JsonLd } from "@/components/site/json-ld";
import { medicationUse } from "@/lib/med-uses";
import { tile } from "@/lib/status";
import {
  getMedication,
  getMedicationAbout,
  type MedicationSummary,
} from "@/server/services/catalog";

/** Fila de chips para cambiar de medicamento sin volver a buscar. */
export function MedSwitcher({ meds, current }: { meds: MedicationSummary[]; current: string }) {
  return (
    <nav
      className="-mx-1 flex [scrollbar-width:none] gap-2 overflow-x-auto px-1 pb-2"
      aria-label="Cambiar medicamento"
    >
      {meds.map((m) => {
        const on = m.slug === current;
        return (
          <Link
            key={m.slug}
            href={`/m/${m.slug}`}
            aria-current={on ? "page" : undefined}
            className={`chip shrink-0 ${on ? "chip-on" : ""}`}
          >
            <span className={`size-2.5 rounded-full ring-1 ring-black/10 ${tile(m.color)}`} />
            {m.activeIngredient}{" "}
            <span className="font-mono text-[11px] opacity-70">{m.strength}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Esqueleto de Resultados: mismas proporciones que el contenido real, sin saltos de layout. */
export function ResultsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando resultados">
      <div className="skeleton mt-3 h-[22rem] rounded-[2rem] sm:h-[24rem]" />
      <div className="skeleton mt-6 h-10 w-48" />
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="order-2 flex flex-col gap-3 lg:order-1">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="skeleton h-44 rounded-[1.4rem]" />
          ))}
        </div>
        {/* En el celular el mapa empieza cerrado: una barra; en computadora, el mapa entero. */}
        <div className="skeleton order-1 h-[6.75rem] rounded-[2rem] lg:order-2 lg:aspect-[4/3] lg:h-auto" />
      </div>
    </div>
  );
}

/**
 * "Sobre este medicamento": para qué se usa, receta, marcas y los otros medicamentos de la misma
 * condición. Útil para quien llega desde Google y para que Google entienda la página (Drug y
 * migas de pan en JSON-LD). Solo lee el catálogo (en caché), no la ubicación.
 */
export async function MedAbout({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [med, about] = await Promise.all([getMedication(slug), getMedicationAbout(slug)]);
  if (!med || !about) return null;

  const name = `${med.activeIngredient} ${med.strength}`;
  const use = medicationUse(med.activeIngredient);
  const aliases = about.aliases;
  const first = about.conditions[0];
  const url = `https://myfarma.net/m/${slug}`;

  return (
    <section className="mt-10 rounded-[2rem] bg-surface p-6 shadow-soft sm:p-8">
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "Drug",
            name,
            nonProprietaryName: med.activeIngredient,
            activeIngredient: med.activeIngredient,
            dosageForm: med.form,
            ...(aliases.length && { alternateName: aliases }),
            prescriptionStatus: med.requiresRx
              ? "https://schema.org/PrescriptionOnly"
              : "https://schema.org/OTC",
            ...(use && { description: use }),
            url,
          },
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Inicio", item: "https://myfarma.net/" },
              ...(first
                ? [
                    {
                      "@type": "ListItem",
                      position: 2,
                      name: first.name,
                      item: `https://myfarma.net/c/${first.slug}`,
                    },
                  ]
                : []),
              { "@type": "ListItem", position: first ? 3 : 2, name, item: url },
            ],
          },
        ]}
      />
      <h2 className="font-display text-2xl font-extrabold tracking-tight">Sobre {name}</h2>
      {use && <p className="mt-2 max-w-3xl text-muted">{use}</p>}

      <dl className="mt-4 flex flex-wrap gap-2 text-sm">
        <div className="pill bg-surface2">
          <dt className="sr-only">Receta</dt>
          <dd>{med.requiresRx ? "Requiere receta médica" : "Se vende sin receta"}</dd>
        </div>
        <div className="pill bg-surface2">
          <dt className="sr-only">Presentación</dt>
          <dd>
            {med.form}
            {med.pack && ` · ${med.pack}`}
          </dd>
        </div>
        {aliases.length > 0 && (
          <div className="pill bg-surface2">
            <dt className="inline">También se busca como:</dt>{" "}
            <dd className="inline">{aliases.join(", ")}</dd>
          </div>
        )}
      </dl>

      {about.conditions.map(
        (c) =>
          c.others.length > 0 && (
            <div key={c.slug} className="mt-5">
              <h3 className="text-sm font-extrabold">
                Otros medicamentos para{" "}
                <Link href={`/c/${c.slug}`} className="text-brand underline">
                  {c.name.toLowerCase()}
                </Link>
              </h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {c.others.map((o) => (
                  <li key={o.slug}>
                    <Link href={`/m/${o.slug}`} className="chip">
                      {o.activeIngredient} {o.strength}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ),
      )}

      <p className="mt-5 text-xs text-muted">
        Información general. Sigue siempre las indicaciones de tu médico y no cambies tu tratamiento
        por tu cuenta.
      </p>
    </section>
  );
}
