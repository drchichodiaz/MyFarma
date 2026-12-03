import { layers, namedFlavor } from "@protomaps/basemaps";
import * as maplibregl from "maplibre-gl";
import type { MapOptions, StyleSpecification } from "maplibre-gl";
import { Protocol } from "pmtiles";

/**
 * Mapa propio: Panamá en un solo archivo PMTiles servido por Caddy en /tiles (sin depender de
 * los servidores de teselas de OpenStreetMap). El navegador pide por rangos solo lo que ve.
 * Al regenerar el archivo, cambia el nombre: se guarda en caché por un año.
 */
export const TILES_PATH = "/tiles/panama-2026-12.pmtiles";

/** En desarrollo se puede apuntar a otro archivo (p. ej. un build de Protomaps) sin tenerlo local. */
const TILES_URL = process.env.NEXT_PUBLIC_MAP_TILES;

/** Capas con íconos (sprites) que no servimos; además compiten con los pines de farmacias. */
const HIDDEN = new Set(["pois", "roads_shields", "roads_oneway"]);

let registered = false;

function style(dark: boolean): StyleSpecification {
  const origin = window.location.origin;
  const base = layers("protomaps", namedFlavor(dark ? "dark" : "light"), { lang: "es" })
    .filter((l) => !HIDDEN.has(l.id))
    .map((l) => {
      if (l.type !== "symbol" || !l.layout || !("icon-image" in l.layout)) return l;
      // Los pueblos llevan un punto de sprite: se quita y queda solo el nombre.
      const layout = { ...l.layout };
      delete layout["icon-image"];
      return { ...l, layout };
    });
  return {
    version: 8,
    glyphs: `${origin}/map/fonts/{fontstack}/{range}.pbf`,
    sources: {
      protomaps: {
        type: "vector",
        url: `pmtiles://${TILES_URL || origin + TILES_PATH}`,
        attribution:
          '<a href="https://protomaps.com">Protomaps</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      },
    },
    layers: base,
  };
}

/** Crea un mapa con el estilo de MyFarma (claro u oscuro según el sistema) y zoom abajo a la derecha. */
export function createMap(options: Omit<MapOptions, "style">) {
  if (!registered) {
    // Copiado a public/ en dev y build (scripts/copy-map-worker.mjs); la versión evita cachés viejas.
    maplibregl.setWorkerUrl(
      `${window.location.origin}/map/maplibre-gl-worker.mjs?v=${maplibregl.getVersion()}`,
    );
    maplibregl.addProtocol("pmtiles", new Protocol().tile);
    registered = true;
  }
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const map = new maplibregl.Map({
    style: style(dark),
    // Panamá con un margen: fuera de eso no hay teselas.
    maxBounds: [
      [-84.5, 6.3],
      [-76.5, 10.5],
    ],
    minZoom: 6,
    maxZoom: 19,
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    ...options,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
  return map;
}

/**
 * Elemento de un marcador HTML de tamaño cero: el contenido se dibuja con CSS (`.mf-pin-body`,
 * `.mf-target`…) desplazado respecto de la coordenada, igual que antes con Leaflet.
 */
export function markerElement(html: string, tag: "div" | "button" = "div") {
  const el = document.createElement(tag);
  el.className = "mf-pin";
  if (el instanceof HTMLButtonElement) el.type = "button";
  el.innerHTML = html;
  return el;
}

export { maplibregl };
