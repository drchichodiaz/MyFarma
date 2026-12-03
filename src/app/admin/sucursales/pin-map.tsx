"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef } from "react";
import { MapContainer, Marker, TileLayer, ZoomControl, useMap, useMapEvents } from "react-leaflet";

type Point = { lat: number; lng: number };

const targetIcon = L.divIcon({
  className: "mf-pin",
  html: '<span class="mf-target"></span>',
  iconSize: [0, 0],
});

const originalIcon = L.divIcon({
  className: "mf-pin",
  html: '<span class="mf-target mf-target-old"></span>',
  iconSize: [0, 0],
});

/** Un clic en el mapa mueve el punto ahí. */
function ClickToMove({ onMove }: { onMove: (p: Point) => void }) {
  useMapEvents({ click: (e) => onMove({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/** Si el punto sale de la vista (lo pegaron a mano), el mapa lo sigue. */
function Follow({ point }: { point: Point }) {
  const map = useMap();
  useEffect(() => {
    if (!map.getBounds().pad(-0.1).contains([point.lat, point.lng])) {
      map.panTo([point.lat, point.lng]);
    }
  }, [map, point]);
  return null;
}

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
  const markerRef = useRef<L.Marker>(null);
  const handlers = useMemo(
    () => ({
      dragend: () => {
        const m = markerRef.current;
        if (m) onMove(m.getLatLng());
      },
    }),
    [onMove],
  );
  const moved = original.lat !== point.lat || original.lng !== point.lng;

  return (
    <MapContainer
      center={[original.lat, original.lng]}
      zoom={18}
      maxZoom={19}
      scrollWheelZoom
      zoomControl={false}
      className="size-full"
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        maxZoom={19}
      />
      <ZoomControl position="bottomright" />
      {moved && (
        <Marker
          position={[original.lat, original.lng]}
          icon={originalIcon}
          interactive={false}
          keyboard={false}
        />
      )}
      <Marker
        ref={markerRef}
        position={[point.lat, point.lng]}
        icon={targetIcon}
        draggable
        autoPan
        eventHandlers={handlers}
        title="Arrástrame a la puerta de la farmacia"
      />
      <ClickToMove onMove={onMove} />
      <Follow point={point} />
    </MapContainer>
  );
}
