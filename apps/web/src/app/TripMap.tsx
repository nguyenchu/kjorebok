"use client";
import { useEffect, useRef } from "react";
import type { GpsPoint, TripStop } from "@kjorebok/shared";

interface Props {
  route: GpsPoint[];
  stops?: TripStop[] | null;
}

/** "Stopp 4 min · 12:03" */
function stopLabel(stop: TripStop) {
  const minutes = Math.max(1, Math.round(stop.seconds / 60));
  const time = new Date(stop.start).toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" });
  return `Stopp ${minutes} min · ${time}`;
}

export default function TripMap({ route, stops }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current || route.length === 0) return;

    let map: any;
    let cancelled = false;

    import("leaflet").then((L) => {
      if (cancelled || !containerRef.current) return;

      // Fix default marker icons
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      });

      const latlngs = route.map((p) => [p.lat, p.lng] as [number, number]);
      map = L.map(containerRef.current).fitBounds(L.latLngBounds(latlngs), { padding: [24, 24] });

      const satellite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
        attribution: "Tiles © Esri",
        maxZoom: 19,
      }).addTo(map);
      const streets = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap",
      });
      L.control.layers({ Satellitt: satellite, Kart: streets }, undefined, { position: "topright" }).addTo(map);

      L.polyline(latlngs, { color: "#ffffff", weight: 8, opacity: 0.9, lineCap: "round", lineJoin: "round" }).addTo(map);
      L.polyline(latlngs, { color: "#2563eb", weight: 5, opacity: 1, lineCap: "round", lineJoin: "round" }).addTo(map);

      if (latlngs.length > 0) {
        L.circleMarker(latlngs[0], { radius: 7, color: "#16a34a", fillColor: "#16a34a", fillOpacity: 1 }).addTo(map);
        L.circleMarker(latlngs[latlngs.length - 1], { radius: 7, color: "#dc2626", fillColor: "#dc2626", fillOpacity: 1 }).addTo(map);
      }

      for (const stop of stops ?? []) {
        L.circleMarker([stop.lat, stop.lng], { radius: 6, color: "#b45309", fillColor: "#f59e0b", fillOpacity: 1, weight: 2 })
          .bindTooltip(stopLabel(stop))
          .addTo(map);
      }
    });

    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [route, stops]);

  if (route.length === 0) {
    return (
      <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#94a3b8" }}>
        Ingen GPS-punkter registrert
      </div>
    );
  }

  return <div ref={containerRef} style={{ height: "100%", borderRadius: "inherit" }} />;
}
