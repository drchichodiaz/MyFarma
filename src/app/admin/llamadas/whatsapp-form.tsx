"use client";

import { useActionState } from "react";
import { Icon } from "@/components/ui/icon";
import { sendWhatsappNowAction, setBranchWhatsappAction, type WhatsappState } from "../actions";

/**
 * WhatsApp de la sucursal y su permiso para el mensaje semanal del bot. Se llena al final de
 * la llamada: «¿Les puedo escribir una vez por semana por WhatsApp?».
 */
export function WhatsappForm({
  branchId,
  whatsapp,
  suggested,
  optInLabel,
  optOutLabel,
  canSend,
}: {
  branchId: number;
  /** Número guardado, ya formateado ("+507 6639-4993"). */
  whatsapp: string | null;
  /** Celular de la ficha, si lo hay, para no tener que escribirlo. */
  suggested: string | null;
  optInLabel: string | null;
  optOutLabel: string | null;
  /** El bot está configurado y la sucursal aceptó. */
  canSend: boolean;
}) {
  const [state, save, saving] = useActionState<WhatsappState, FormData>(setBranchWhatsappAction, {
    status: "idle",
  });
  const [sent, send, sending] = useActionState<WhatsappState, FormData>(sendWhatsappNowAction, {
    status: "idle",
  });

  return (
    <div className="rounded-[1.6rem] bg-surface p-4 shadow-soft">
      <form action={save} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <input type="hidden" name="branchId" value={branchId} />
        <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-extrabold">
          <span className="inline-flex items-center gap-1.5">
            <Icon name="chat" className="size-4" />
            WhatsApp de la sucursal
          </span>
          <input
            name="whatsapp"
            inputMode="tel"
            autoComplete="off"
            defaultValue={whatsapp ?? suggested ?? ""}
            placeholder="6xxx-xxxx"
            className="input py-2.5 font-mono text-sm"
          />
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold sm:pb-3">
          <input
            type="checkbox"
            name="optIn"
            defaultChecked={Boolean(optInLabel)}
            className="size-5 accent-[rgb(var(--ok))]"
          />
          Aceptó el mensaje semanal
        </label>
        <button type="submit" disabled={saving} className="btn-ghost justify-center">
          {saving ? "Guardando…" : "Guardar"}
        </button>
      </form>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
        {optOutLabel ? (
          <span className="font-bold text-bad">Pidió no recibir más ({optOutLabel})</span>
        ) : optInLabel ? (
          <span className="font-bold text-ok">Aceptó {optInLabel}</span>
        ) : (
          <span className="text-muted">
            Pregunta al final: «¿Les puedo escribir una vez por semana por WhatsApp?»
          </span>
        )}
        {state.status === "saved" && <span className="font-semibold text-ok">Guardado.</span>}
        {state.status === "error" && (
          <span role="alert" className="font-semibold text-bad">
            {state.message}
          </span>
        )}
        {canSend && (
          <form action={send} className="ml-auto">
            <input type="hidden" name="branchId" value={branchId} />
            <button type="submit" disabled={sending} className="font-bold underline">
              {sent.status === "sent" ? "Enviado a la cola" : "Enviar el mensaje ahora"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
