"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { LazyMap } from "./lazy-map";
import type { MapPoint } from "./results-map";

const DESKTOP = "(min-width: 1024px)";

/**
 * Mapa de resultados. En computadora se ve al lado de la lista, como siempre.
 * En el celular primero va la lista: el mapa (Leaflet + teselas, lo más pesado de la página)
 * solo se descarga si la persona toca "Ver en el mapa".
 */
export function MapPanel({
  points,
  center,
  medSlug,
  overlay,
  legend,
}: {
  points: MapPoint[];
  center: [number, number];
  medSlug: string;
  /** "Cerca de …" y "Usar mi ubicación": sobre el mapa, o en la barra si está cerrado. */
  overlay: React.ReactNode;
  legend: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [desktop, setDesktop] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(DESKTOP);
    const sync = () => setDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Cerrado en el celular: el mapa no existe (display: none) y su JS no se pide.
  const visible = open ? "" : "hidden lg:block";

  return (
    <div className="overflow-hidden rounded-[2rem] bg-surface p-2 shadow-soft">
      <div
        className={`relative isolate aspect-[4/3] w-full overflow-hidden rounded-[1.6rem] ${visible}`}
      >
        {desktop || open ? (
          <LazyMap points={points} center={center} medSlug={medSlug} />
        ) : (
          <div className="skeleton size-full rounded-none" />
        )}
        <div className="absolute top-3 left-3 z-[500] flex flex-col items-start gap-2">
          {overlay}
        </div>
      </div>

      {!open && (
        <div className="flex flex-col gap-2 p-2 lg:hidden">
          <div className="flex min-w-0 items-start gap-2 overflow-hidden">{overlay}</div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-ink px-4 py-2.5 text-sm font-extrabold text-bg shadow-soft transition active:scale-[.98]"
          >
            <Icon name="map" className="size-4" />
            Ver en el mapa
          </button>
        </div>
      )}

      <div className={visible}>{legend}</div>
    </div>
  );
}
