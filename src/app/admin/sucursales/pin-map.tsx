"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import { createMap, maplibregl, markerElement } from "@/components/map/maplibre";

type Point = { lat: number; lng: number };

/**
 * Mapa del editor de puntos: el marcador se arrastra o se mueve con un clic.
 * El punto gris es donde estaba antes, para comparar.
 */
export default function PinMap({
  original,
  point,
  onMove,
}: {
  original: Point;
  point: Point;
  onMove: (p: Point) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const targetRef = useRef<maplibregl.Marker | null>(null);
  const oldRef = useRef<HTMLElement | null>(null);
  const onMoveRef = useRef(onMove);
  useEffect(() => {
    onMoveRef.current = onMove;
  }, [onMove]);

  // El editor se monta de nuevo por sucursal (key), así que `original` no cambia aquí.
  useEffect(() => {
    const at: [number, number] = [original.lng, original.lat];
    const map = createMap({ container: ref.current!, center: at, zoom: 18 });

    const old = markerElement('<span class="mf-target mf-target-old"></span>');
    old.style.pointerEvents = "none";
    old.hidden = true;
    new maplibregl.Marker({ element: old }).setLngLat(at).addTo(map);

    const el = markerElement('<span class="mf-target"></span>');
    el.title = "Arrástrame a la puerta de la farmacia";
    const target = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(at).addTo(map);
    target.on("dragend", () => {
      const { lat, lng } = target.getLngLat();
      onMoveRef.current({ lat, lng });
    });
    map.on("click", (e: maplibregl.MapMouseEvent) =>
      onMoveRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng }),
    );

    mapRef.current = map;
    targetRef.current = target;
    oldRef.current = old;
    return () => map.remove();
  }, [original.lat, original.lng]);

  useEffect(() => {
    const map = mapRef.current;
    targetRef.current?.setLngLat([point.lng, point.lat]);
    if (oldRef.current) {
      oldRef.current.hidden = original.lat === point.lat && original.lng === point.lng;
    }
    // Si el punto sale de la vista (lo pegaron a mano), el mapa lo sigue.
    if (map) {
      const b = map.getBounds();
      const padLng = (b.getEast() - b.getWest()) * 0.1;
      const padLat = (b.getNorth() - b.getSouth()) * 0.1;
      const inside =
        point.lng > b.getWest() + padLng &&
        point.lng < b.getEast() - padLng &&
        point.lat > b.getSouth() + padLat &&
        point.lat < b.getNorth() - padLat;
      if (!inside) map.panTo([point.lng, point.lat]);
    }
  }, [point, original.lat, original.lng]);

  return <div ref={ref} className="size-full" />;
}
