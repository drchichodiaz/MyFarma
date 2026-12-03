"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import Supercluster from "supercluster";
import { createMap, maplibregl, markerElement } from "@/components/map/maplibre";
import type { Status } from "@/lib/status";

export type MapPoint = {
  slug: string;
  name: string;
  chainName: string;
  lat: number;
  lng: number;
  status: Status | null;
  label: string;
};

type Props = { i: number; on: boolean };
type Cluster = { any: boolean };

function pinElement(p: MapPoint, onOpen: () => void) {
  const el = markerElement("", "button");
  el.title = `${p.chainName} ${p.name}`;
  const body = document.createElement("span");
  body.className = `mf-pin-body mf-pin-${p.status ?? "NONE"}`;
  body.textContent = p.label;
  el.append(body);
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    onOpen();
  });
  return el;
}

/**
 * Mapa de resultados: sucursales agrupadas cuando están muy juntas (supercluster, recalculado al
 * mover el mapa). El grupo es verde si alguna tiene existencia; un clic acerca el mapa.
 */
export default function ResultsMap({
  points,
  center,
  medSlug,
}: {
  points: MapPoint[];
  center: [number, number];
  medSlug: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  useEffect(() => {
    const bounds = new maplibregl.LngLatBounds([center[1], center[0]], [center[1], center[0]]);
    for (const p of points) bounds.extend([p.lng, p.lat]);
    const map = createMap({
      container: ref.current!,
      bounds,
      fitBoundsOptions: { padding: 48, maxZoom: 15 },
      scrollZoom: false,
    });

    // Punto azul con «Tú», encima de los pines: no se confunde con un grupo verde.
    const me = markerElement(
      '<span class="mf-me pulse"></span><span class="mf-me-label">Tú</span>',
    );
    me.title = "Tu ubicación";
    me.style.zIndex = "3";
    new maplibregl.Marker({ element: me }).setLngLat([center[1], center[0]]).addTo(map);

    const index = new Supercluster<Props, Cluster>({
      radius: 44,
      maxZoom: 16,
      map: (props) => ({ any: props.on }),
      reduce: (acc, props) => {
        acc.any = acc.any || props.any;
      },
    });
    index.load(
      points.map((p, i) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
        properties: { i, on: p.status === "AVAILABLE" || p.status === "LOW" },
      })),
    );

    const shown = new Map<string, maplibregl.Marker>();
    const render = () => {
      const b = map.getBounds();
      const features = index.getClusters(
        [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
        Math.round(map.getZoom()),
      );
      const keep = new Set<string>();
      for (const f of features) {
        const [lng, lat] = f.geometry.coordinates;
        const props = f.properties;
        const key = "cluster" in props ? `c${props.cluster_id}` : `p${props.i}`;
        keep.add(key);
        if (shown.has(key)) continue;
        let el: HTMLElement;
        if ("cluster" in props) {
          const id = props.cluster_id;
          el = markerElement(
            `<span class="mf-cluster ${props.any ? "mf-cluster-on" : ""}">${props.point_count}</span>`,
            "button",
          );
          el.title = `${props.point_count} sucursales: acercar`;
          el.addEventListener("click", (e) => {
            e.stopPropagation();
            map.easeTo({ center: [lng, lat], zoom: index.getClusterExpansionZoom(id) });
          });
        } else {
          const p = points[props.i];
          el = pinElement(p, () => routerRef.current.push(`/m/${medSlug}/${p.slug}`));
        }
        shown.set(key, new maplibregl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map));
      }
      for (const [key, marker] of shown) {
        if (!keep.has(key)) {
          marker.remove();
          shown.delete(key);
        }
      }
    };
    render();
    map.on("moveend", render);

    return () => map.remove();
  }, [points, center, medSlug]);

  return <div ref={ref} className="size-full" />;
}
