import { Icon } from "@/components/ui/icon";

/** Consulta básica de Mi Farma Digital, la plataforma oficial de la CSS (existencia por policlínica). */
export const CSS_SEARCH_URL = "https://mifarmadigital.css.gob.pa/medicamentos/buscar/basica";

/**
 * Para asegurados: antes de buscar en farmacias privadas, ver si su policlínica lo tiene.
 * Solo un enlace a la plataforma oficial de la CSS (no leemos ni copiamos sus datos).
 */
export function CssCheck({ activeIngredient }: { activeIngredient: string }) {
  return (
    <a
      href={CSS_SEARCH_URL}
      target="_blank"
      rel="noopener"
      data-umami-event="css"
      className="group mt-4 flex items-center gap-4 rounded-[1.6rem] bg-surface p-4 shadow-soft transition hover:-translate-y-px hover:shadow-lift sm:p-5"
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-tblue text-tileink">
        <Icon name="shield" className="size-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg leading-tight font-extrabold">
          ¿Lo retiras por la CSS? Mira si hay en tu policlínica
        </span>
        <span className="mt-1 block text-sm text-muted">
          En Mi Farma Digital, la plataforma de la Caja, escribe «{activeIngredient}» y elige tu
          provincia y tu unidad.
        </span>
      </span>
      <Icon
        name="arrow"
        className="size-5 shrink-0 text-brand transition group-hover:translate-x-0.5"
      />
      <span className="sr-only">(se abre en otra pestaña)</span>
    </a>
  );
}
