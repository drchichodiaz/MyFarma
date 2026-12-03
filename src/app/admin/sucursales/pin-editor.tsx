"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { useFormStatus } from "react-dom";
import { Icon } from "@/components/ui/icon";
import { branchPoint } from "@/lib/geo";
import { distanceKm } from "@/lib/geo-math";
import { directionsUrl } from "@/lib/maps";
import { setBranchCoordsAction } from "../actions";

const PinMap = dynamic(() => import("./pin-map"), {
  ssr: false,
  loading: () => <div className="skeleton size-full rounded-none" />,
});

type Point = { lat: number; lng: number };

/** "8.98123, -79.52123" (lo que copia Google Maps con clic derecho) → punto, o null. */
function parsePasted(text: string) {
  const [lat, lng] = text.split(/[,\s]+/).filter(Boolean);
  return branchPoint(lat, lng);
}

const fmt = (p: Point) => `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`;

export function PinEditor({
  branch,
}: {
  branch: {
    id: number;
    name: string;
    chainName: string;
    address: string;
    lat: number;
    lng: number;
    placeId: string | null;
    checked: boolean;
  };
}) {
  const original = { lat: branch.lat, lng: branch.lng };
  const [point, setPoint] = useState<Point>(original);
  const [text, setText] = useState(fmt(original));
  const [invalid, setInvalid] = useState(false);

  const move = useCallback((p: Point) => {
    const exact = branchPoint(p.lat, p.lng);
    if (!exact) return;
    setPoint(exact);
    setText(fmt(exact));
    setInvalid(false);
  }, []);

  const movedM = Math.round(distanceKm(original, point) * 1000);

  return (
    <form
      action={setBranchCoordsAction}
      className="overflow-hidden rounded-[2rem] bg-surface shadow-soft"
    >
      <input type="hidden" name="branchId" value={branch.id} />
      <input type="hidden" name="lat" value={point.lat} />
      <input type="hidden" name="lng" value={point.lng} />

      <div className="flex flex-wrap items-start justify-between gap-3 p-5">
        <div className="min-w-0">
          <div className="eyebrow">{branch.chainName}</div>
          <h2 className="font-display text-2xl font-extrabold tracking-tight">{branch.name}</h2>
          <p className="text-sm text-muted">{branch.address}</p>
        </div>
        {branch.checked ? (
          <span className="pill bg-ok/15 text-ok">
            <Icon name="check" className="size-3.5" />
            Revisada
          </span>
        ) : (
          <span className="pill bg-warn/15 text-warn">Sin revisar</span>
        )}
      </div>

      <div className="h-[22rem] sm:h-[28rem]">
        <PinMap original={original} point={point} onMove={move} />
      </div>

      <div className="flex flex-col gap-4 p-5">
        <p className="text-sm text-muted">
          Arrastra el punto (o haz clic en el mapa) hasta la entrada de la farmacia. También puedes
          pegar las coordenadas que copia Google Maps con clic derecho.
        </p>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="flex flex-col gap-1.5 text-sm font-extrabold">
            Coordenadas
            <input
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                const p = parsePasted(e.target.value);
                setInvalid(!p);
                if (p) setPoint(p);
              }}
              inputMode="decimal"
              spellCheck={false}
              aria-invalid={invalid}
              className="input py-3 font-mono text-sm"
            />
          </label>
          <a
            href={directionsUrl({ ...original, placeId: branch.placeId })}
            target="_blank"
            rel="noreferrer"
            className="btn-ghost justify-center"
          >
            <Icon name="map" className="size-4" />
            Ver en Google Maps
          </a>
        </div>
        {invalid && (
          <p className="text-sm font-semibold text-bad" role="alert">
            Escribe latitud y longitud dentro de Panamá, por ejemplo «8.98123, -79.52123».
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-muted">
            {movedM > 0 ? `Lo moviste ${movedM.toLocaleString("es-PA")} m.` : "Sin mover."}
          </span>
          <div className="flex flex-wrap gap-2">
            {movedM > 0 && (
              <button type="button" className="btn-ghost" onClick={() => move(original)}>
                Deshacer
              </button>
            )}
            <SaveButton moved={movedM > 0} disabled={invalid} />
          </div>
        </div>
      </div>
    </form>
  );
}

function SaveButton({ moved, disabled }: { moved: boolean; disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn-primary" disabled={disabled || pending}>
      <Icon name="check" className="size-4" />
      {pending ? "Guardando…" : moved ? "Guardar punto y seguir" : "Está bien así, seguir"}
    </button>
  );
}
