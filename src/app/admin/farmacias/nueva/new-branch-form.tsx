"use client";

import dynamic from "next/dynamic";
import { startTransition, useActionState, useCallback, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { branchPoint } from "@/lib/geo";
import { panamaWhatsapp } from "@/lib/whatsapp";
import { createBranchAction, resolveMapsLinkAction, type NewBranchState } from "../../actions";

const PinMap = dynamic(() => import("../../sucursales/pin-map"), {
  ssr: false,
  loading: () => <div className="skeleton size-full rounded-none" />,
});

type Point = { lat: number; lng: number };

export function NewBranchForm({
  chains,
  canSend,
}: {
  chains: { id: number; name: string; branches: number }[];
  /** El bot de WhatsApp está configurado en este servidor. */
  canSend: boolean;
}) {
  const [state, dispatch, saving] = useActionState<NewBranchState, FormData>(createBranchAction, {
    status: "idle",
  });
  const [chainId, setChainId] = useState("new");
  /** Primer punto obtenido (el mapa se centra ahí) y el punto actual (se puede arrastrar). */
  const [origin, setOrigin] = useState<Point | null>(null);
  const [point, setPoint] = useState<Point | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [optIn, setOptIn] = useState(false);

  const place = (p: Point, meters: number | null) => {
    setOrigin(p);
    setPoint(p);
    setAccuracy(meters);
    setLocError(null);
  };

  const move = useCallback((p: Point) => {
    const exact = branchPoint(p.lat, p.lng);
    if (exact) setPoint(exact);
  }, []);

  function locate() {
    if (!("geolocation" in navigator)) {
      setLocError("Este navegador no da la ubicación. Pega el enlace de Maps.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const p = branchPoint(pos.coords.latitude, pos.coords.longitude);
        if (p) place(p, Math.round(pos.coords.accuracy));
        else setLocError("La ubicación sale fuera de Panamá.");
      },
      (err) => {
        setLocating(false);
        setLocError(
          err.code === err.PERMISSION_DENIED
            ? "No hay permiso de ubicación. Actívalo en el navegador o pega el enlace de Maps."
            : "No se pudo obtener la ubicación. Intenta de nuevo o pega el enlace de Maps.",
        );
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  }

  async function applyLink() {
    if (!link.trim()) return;
    setLocating(true);
    const r = await resolveMapsLinkAction(link);
    setLocating(false);
    if ("error" in r) setLocError(r.error);
    else place(r, null);
  }

  // Envío a mano (no con `action`): así React no vacía el formulario si vuelve con un error o
  // con el aviso de duplicado, y el botón que se tocó (guardar o enviar) viaja en `intent`.
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(e.currentTarget, submitter);
    startTransition(() => dispatch(data));
  }

  const isNew = chainId === "new";
  const nearby = state.status === "nearby" ? state.nearby : null;

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-3 rounded-[1.6rem] bg-surface p-5 shadow-soft">
        <label className="flex flex-col gap-1.5 text-sm font-extrabold">
          Cadena
          <select
            name="chainId"
            value={chainId}
            onChange={(e) => setChainId(e.target.value)}
            className="input py-3"
          >
            <option value="new">Independiente (nueva)</option>
            {chains.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.branches})
              </option>
            ))}
          </select>
        </label>
        {isNew && (
          <label className="flex flex-col gap-1.5 text-sm font-extrabold">
            Nombre de la farmacia
            <input
              name="chainName"
              required
              minLength={3}
              maxLength={60}
              autoComplete="off"
              placeholder="Farmacia San José"
              className="input py-3"
            />
          </label>
        )}
        <label className="flex flex-col gap-1.5 text-sm font-extrabold">
          {isNew ? "Barrio" : "Sucursal o barrio"}
          <input
            name="name"
            required
            minLength={2}
            maxLength={80}
            autoComplete="off"
            placeholder="Betania"
            className="input py-3"
          />
          <span className="text-xs font-normal text-muted">
            Sale junto al nombre: «Farmacia San José · Betania».
          </span>
        </label>
      </fieldset>

      <fieldset className="flex flex-col gap-3 overflow-hidden rounded-[1.6rem] bg-surface shadow-soft">
        <div className="flex flex-col gap-3 p-5 pb-0">
          <span className="text-sm font-extrabold">Ubicación</span>
          <button
            type="button"
            onClick={locate}
            disabled={locating}
            className="btn-primary justify-center"
          >
            <Icon name="locate" className="size-4" />
            {locating ? "Buscando…" : point ? "Volver a usar mi ubicación" : "Usar mi ubicación"}
          </button>
          <div className="flex gap-2">
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              aria-label="Enlace de Google Maps"
              placeholder="o pega el enlace de Google Maps"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              className="input min-w-0 flex-1 py-2.5 text-sm"
            />
            <button
              type="button"
              onClick={applyLink}
              disabled={locating || !link.trim()}
              className="btn-ghost shrink-0"
            >
              Usar
            </button>
          </div>
          {locError && (
            <p role="alert" className="text-sm font-semibold text-bad">
              {locError}
            </p>
          )}
          {point && (
            <p className="text-xs text-muted" role="status">
              <Icon name="check" className="mr-1 inline size-3.5 text-ok" />
              {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
              {accuracy != null && ` · ±${accuracy} m`}
              {accuracy != null && accuracy > 50 && (
                <b className="text-warn"> · poco preciso: arrastra el punto a la puerta</b>
              )}
            </p>
          )}
        </div>
        {origin && point ? (
          <>
            <div className="h-64">
              <PinMap
                key={`${origin.lat},${origin.lng}`}
                original={origin}
                point={point}
                onMove={move}
              />
            </div>
            <p className="px-5 pb-4 text-xs text-muted">
              Si el punto no cae en la puerta, arrástralo o toca el mapa.
            </p>
          </>
        ) : (
          <div className="pb-2" />
        )}
        <input type="hidden" name="lat" value={point?.lat ?? ""} />
        <input type="hidden" name="lng" value={point?.lng ?? ""} />
      </fieldset>

      <fieldset className="flex flex-col gap-3 rounded-[1.6rem] bg-surface p-5 shadow-soft">
        <label className="flex flex-col gap-1.5 text-sm font-extrabold">
          Dirección
          <input
            name="address"
            required
            minLength={3}
            maxLength={200}
            autoComplete="off"
            placeholder="Calle 50, frente al banco"
            className="input py-3"
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-extrabold">
            Teléfono
            <input
              name="phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={() => {
                if (!whatsapp && panamaWhatsapp(phone)) setWhatsapp(phone);
              }}
              inputMode="tel"
              autoComplete="off"
              placeholder="223-4567"
              className="input py-3 font-mono"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-extrabold">
            WhatsApp
            <input
              name="whatsapp"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              inputMode="tel"
              autoComplete="off"
              placeholder="6xxx-xxxx"
              className="input py-3 font-mono"
            />
          </label>
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-extrabold">
          Horario
          <input
            name="hours"
            maxLength={120}
            autoComplete="off"
            placeholder="Lun–Sáb 8:00–20:00"
            className="input py-3"
          />
        </label>
        <label className="flex items-start gap-3 rounded-2xl bg-surface2 p-3 text-sm font-semibold">
          <input
            type="checkbox"
            name="optIn"
            checked={optIn}
            onChange={(e) => setOptIn(e.target.checked)}
            className="mt-0.5 size-5 shrink-0 accent-[rgb(var(--ok))]"
          />
          <span>
            Aceptó el WhatsApp semanal
            <span className="block text-xs font-normal text-muted">
              «¿Les puedo escribir una vez por semana para confirmar si tienen los medicamentos que
              más faltan?»
            </span>
          </span>
        </label>
      </fieldset>

      {nearby && (
        <div role="alert" className="rounded-[1.6rem] bg-warn/15 p-5 text-sm">
          <p className="font-extrabold">Ya hay una farmacia a menos de 100 m:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {nearby.map((b) => (
              <li key={b.id}>
                <a href={`/admin/llamadas?sucursal=${b.id}`} className="font-bold underline">
                  {b.chainName} · {b.name}
                </a>{" "}
                <span className="text-muted">a {b.meters} m</span>
              </li>
            ))}
          </ul>
          <p className="mt-2">Si es la misma, ábrela. Si es otra, vuelve a guardar.</p>
          <input type="hidden" name="confirmNearby" value="1" />
        </div>
      )}
      {state.status === "error" && (
        <p role="alert" className="rounded-2xl bg-bad/10 p-4 text-sm font-semibold text-bad">
          {state.message}
        </p>
      )}

      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        {canSend && (
          <button
            type="submit"
            name="intent"
            value="send"
            disabled={saving || !point || !optIn}
            className="btn-primary flex-1 justify-center"
          >
            <Icon name="chat" className="size-4" />
            {saving ? "Guardando…" : "Guardar y enviar encuesta"}
          </button>
        )}
        <button
          type="submit"
          name="intent"
          value="save"
          disabled={saving || !point}
          className={`${canSend ? "btn-ghost" : "btn-primary"} flex-1 justify-center`}
        >
          {saving ? "Guardando…" : nearby ? "Es otra, guardar" : "Guardar"}
        </button>
      </div>
      {!point && <p className="text-center text-xs text-muted">Para guardar falta la ubicación.</p>}
    </form>
  );
}
