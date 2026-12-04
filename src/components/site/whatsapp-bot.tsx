import { Icon } from "@/components/ui/icon";
import { BOT_NUMBER, botLink, formatWhatsapp } from "@/lib/whatsapp";

/**
 * Enlaces al bot de WhatsApp (src/worker/whatsapp-patients.ts): el mensaje ya escrito hace que
 * el bot responda al toque con dónde hay. Evento Umami `whatsapp-bot` con `donde`.
 */
export const BOT_PHONE = formatWhatsapp(BOT_NUMBER);

/** Línea corta bajo el buscador de la portada. */
export function WhatsappBotChip() {
  return (
    <a
      href={botLink("Hola, busco un medicamento")}
      target="_blank"
      rel="noopener noreferrer"
      data-umami-event="whatsapp-bot"
      data-umami-event-donde="portada"
      className="inline-flex items-center gap-2 rounded-full bg-white/55 px-4 py-2 text-sm font-extrabold transition hover:bg-white/85 active:scale-[.98]"
    >
      <Icon name="chat" className="size-4" />
      ¿Prefieres WhatsApp? Pregúntanos al {BOT_PHONE}
    </a>
  );
}

/** Tarjeta en la ficha de un medicamento: preguntar por ese medicamento y pedir aviso sin cuenta. */
export function WhatsappBotCard({ medName }: { medName: string }) {
  return (
    <a
      href={botLink(`Hola, busco ${medName}`)}
      target="_blank"
      rel="noopener noreferrer"
      data-umami-event="whatsapp-bot"
      data-umami-event-donde="medicamento"
      className="group relative overflow-hidden rounded-[1.4rem] bg-tteal p-5 text-tileink transition hover:-translate-y-1 hover:shadow-lift"
    >
      <span className="inline-flex items-center gap-1.5 rounded-full bg-tileink px-3 py-1 text-[11px] font-extrabold text-tteal">
        <Icon name="chat" className="size-3.5" />
        WhatsApp
      </span>
      <span className="mt-2 block max-w-[17rem] font-display text-2xl leading-tight font-extrabold">
        Pregúntanos por WhatsApp
      </span>
      <span className="mt-1 block max-w-[19rem] text-sm font-medium opacity-80">
        Te decimos dónde hay {medName} y te avisamos cuando lo reporten. Sin crear cuenta.
      </span>
      <span className="mt-3 inline-flex items-center gap-2 text-xs font-extrabold transition-all group-hover:gap-3">
        {BOT_PHONE} <Icon name="arrow" className="size-4" />
      </span>
      <span className="tile-ic absolute -right-2 -bottom-3 opacity-90">
        <Icon name="chat" className="size-24" />
      </span>
    </a>
  );
}
