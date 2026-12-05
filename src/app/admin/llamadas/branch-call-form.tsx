"use client";

import { useActionState, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { CALL_FIELD, PRICE_FIELD, summarizeCall } from "@/lib/call-sheet";
import { money, timeAgo } from "@/lib/format";
import { statusMeta, type Status } from "@/lib/status";
import { saveBranchCallAction, type CallSheetState } from "../actions";

type Med = {
  id: number;
  activeIngredient: string;
  strength: string;
  form: string;
  scarceInCss: boolean;
  status: Status | null;
  priceCents: number | null;
  confirmedAt: number | null;
};

const CHOICES: { value: Status; label: string; on: string }[] = [
  { value: "AVAILABLE", label: "Hay", on: "bg-ok text-onstat" },
  { value: "LOW", label: "Pocas", on: "bg-warn text-onstat" },
  { value: "OUT", label: "No hay", on: "bg-bad text-onstat" },
];

/** Lo que dijo una sucursal por teléfono: varios medicamentos, cada uno con su precio. */
export function BranchCallForm({
  branchId,
  meds,
  now,
  returnFields,
}: {
  branchId: number;
  meds: Med[];
  now: number;
  /** Filtro de la lista y siguiente sucursal, para volver al mismo lugar después de guardar. */
  returnFields: ReactNode;
}) {
  const [picks, setPicks] = useState<Record<number, Status>>({});
  const [state, action, pending] = useActionState<CallSheetState, FormData>(saveBranchCallAction, {
    status: "idle",
  });

  const pick = (id: number, status: Status) =>
    setPicks((p) => {
      const next = { ...p };
      if (next[id] === status) delete next[id];
      else next[id] = status;
      return next;
    });
  const entries = Object.entries(picks).map(([id, status]) => ({
    branchId: Number(id),
    status,
  }));

  const scarce = meds.filter((m) => m.scarceInCss);
  const others = meds.filter((m) => !m.scarceInCss);
  const row = (m: Med) => {
    const current = statusMeta(m.status);
    const chosen = picks[m.id];
    return (
      <li key={m.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-bold">
            {m.activeIngredient} {m.strength}
            <span className="ml-1.5 text-xs font-semibold text-muted">{m.form}</span>
          </div>
          <div className="mt-1 text-xs">
            <span className={`pill ${current.pill}`}>{current.label}</span>
            {m.confirmedAt && (
              <span className="ml-2 text-muted">
                {timeAgo(new Date(m.confirmedAt), now)}
                {m.priceCents != null && ` · ${money(m.priceCents)}`}
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {chosen && chosen !== "OUT" && (
            <label className="input flex w-32 items-center gap-1.5 py-2">
              <span className="font-mono text-xs font-semibold text-muted">B/.</span>
              <span className="sr-only">Precio de {m.activeIngredient} (opcional)</span>
              <input
                name={`${PRICE_FIELD}${m.id}`}
                inputMode="decimal"
                autoComplete="off"
                placeholder="precio"
                className="min-w-0 flex-1 bg-transparent font-mono text-sm outline-none placeholder:text-muted/70"
              />
            </label>
          )}
          <div
            role="radiogroup"
            aria-label={`Estado de ${m.activeIngredient} ${m.strength}`}
            className="flex gap-1 rounded-full bg-surface2 p-1"
          >
            {CHOICES.map((c) => {
              const on = chosen === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => pick(m.id, c.value)}
                  className={`min-h-11 rounded-full px-3.5 text-sm font-bold transition ${on ? c.on : "text-muted hover:bg-surface hover:text-ink"}`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>
      </li>
    );
  };

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="branchId" value={branchId} />
      {returnFields}
      {Object.entries(picks).map(([id, status]) => (
        <input key={id} type="hidden" name={`${CALL_FIELD}${id}`} value={status} />
      ))}

      <div>
        <h4 className="mb-2 text-sm font-extrabold">Pregunta primero por los escasos</h4>
        <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-[1.6rem] bg-surface shadow-soft">
          {scarce.map(row)}
        </ul>
      </div>

      <details className="group">
        <summary className="cursor-pointer text-sm font-extrabold">
          Otros medicamentos ({others.length})
        </summary>
        <ul className="mt-2 flex flex-col divide-y divide-line overflow-hidden rounded-[1.6rem] bg-surface shadow-soft">
          {others.map(row)}
        </ul>
      </details>

      <div className="sticky bottom-24 z-10 flex flex-col gap-3 rounded-[1.6rem] bg-surface p-4 shadow-lift sm:flex-row sm:items-center md:bottom-4">
        <div className="min-w-0 flex-1 text-sm">
          {entries.length ? (
            <b>
              {entries.length} por guardar: {summarizeCall(entries)}
            </b>
          ) : (
            <span className="text-muted">Marca lo que te dijeron de cada medicamento.</span>
          )}
          {state.status === "error" && (
            <p role="alert" className="mt-1 font-semibold text-bad">
              {state.message}
            </p>
          )}
        </div>
        <button
          type="submit"
          disabled={pending || !entries.length}
          className="btn-primary justify-center disabled:opacity-50"
        >
          <Icon name="check" className="size-4" />
          {pending ? "Guardando…" : "Guardar y seguir"}
        </button>
      </div>
    </form>
  );
}
