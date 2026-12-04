import Link from "next/link";
import { botLink } from "@/lib/whatsapp";
import { Logo } from "./site-header";
import { BOT_PHONE } from "./whatsapp-bot";

const COLUMNS = [
  [
    "Qué es",
    "Un buscador comunitario de medicamentos escasos en Panamá, hecho por y para pacientes.",
  ],
  [
    "Qué no es",
    "MyFarma no vende medicamentos: informa dónde hay. Los medicamentos con receta se compran con receta.",
  ],
  [
    "De dónde salen los datos",
    "Las farmacias, de fuentes públicas; la existencia, de pacientes y de las tiendas en línea de las cadenas. Antes de ir, llama para confirmar.",
  ],
] as const;

export function SiteFooter() {
  return (
    <footer className="px-4 pt-16 pb-28 sm:px-6 md:pb-8">
      <div className="mx-auto max-w-6xl rounded-[2rem] bg-forest p-3 text-white sm:p-4">
        <div className="grid gap-6 px-3 pt-5 pb-6 text-sm sm:grid-cols-3 sm:px-5">
          {COLUMNS.map(([title, text]) => (
            <div key={title}>
              <div className="text-xs font-extrabold tracking-[.14em] text-lime uppercase">
                {title}
              </div>
              <p className="mt-2 text-white/75">{text}</p>
            </div>
          ))}
        </div>
        <nav
          aria-label="Pie de página"
          className="flex flex-wrap gap-x-5 gap-y-2 px-3 pb-5 text-sm font-semibold text-white/80 sm:px-5"
        >
          <Link href="/privacidad" className="hover:text-lime">
            Privacidad
          </Link>
          <Link href="/terminos" className="hover:text-lime">
            Condiciones de uso
          </Link>
          <a href="mailto:hola@myfarma.net" className="hover:text-lime">
            Contacto: hola@myfarma.net
          </a>
          <a
            href={botLink()}
            target="_blank"
            rel="noopener noreferrer"
            data-umami-event="whatsapp-bot"
            data-umami-event-donde="pie"
            className="hover:text-lime"
          >
            WhatsApp: {BOT_PHONE}
          </a>
          <Link href="/alertas" className="hover:text-lime">
            Alertas
          </Link>
          <Link href="/reportar" className="hover:text-lime">
            Reportar
          </Link>
        </nav>
        <div className="flex items-center gap-3 overflow-hidden rounded-[1.5rem] bg-lime px-5 py-5 text-limeink sm:gap-5 sm:px-8 sm:py-7">
          <Logo className="size-14 shrink-0 rounded-2xl bg-limeink p-2 sm:size-20 sm:p-3" />
          <span className="font-display text-[clamp(2.6rem,11vw,7.5rem)] leading-none font-black tracking-[-0.05em]">
            MyFarma
          </span>
        </div>
      </div>
    </footer>
  );
}
