"use client";

import { useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/icon";
import { track } from "@/lib/analytics";

/**
 * «Compartir» de un medicamento: en el celular abre el menú del sistema (WhatsApp, Facebook…);
 * donde no existe (casi todas las computadoras), WhatsApp Web y copiar el enlace.
 */
const noSubscribe = () => () => {};

export function ShareButton({ path, text }: { path: string; text: string }) {
  // null en el servidor; en el navegador, si existe el menú de compartir del sistema.
  const native = useSyncExternalStore<boolean | null>(
    noSubscribe,
    () => typeof navigator.share === "function",
    () => null,
  );
  const [copied, setCopied] = useState(false);

  const url = () => `${window.location.origin}${path}`;
  const chip =
    "inline-flex items-center gap-1.5 rounded-full bg-white/60 px-3 py-1.5 text-xs font-extrabold text-ink transition hover:bg-white/90 active:scale-[.97]";

  if (native === false) {
    return (
      <span className="inline-flex gap-1.5">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url()}`)}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track("compartir", { via: "whatsapp" })}
          className={chip}
        >
          <Icon name="chat" className="size-3.5" />
          WhatsApp
        </a>
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(url()).catch(() => {});
            setCopied(true);
            track("compartir", { via: "copiar" });
            setTimeout(() => setCopied(false), 2000);
          }}
          className={chip}
        >
          <Icon name={copied ? "check" : "share"} className="size-3.5" />
          <span aria-live="polite">{copied ? "Copiado" : "Copiar enlace"}</span>
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      // Antes de saber si hay menú del sistema se muestra igual, para que no salte el diseño.
      onClick={async () => {
        try {
          await navigator.share({ text, url: url() });
          track("compartir", { via: "sistema" });
        } catch {
          // Cancelado por la persona: nada que hacer.
        }
      }}
      className={chip}
    >
      <Icon name="share" className="size-3.5" />
      Compartir
    </button>
  );
}
