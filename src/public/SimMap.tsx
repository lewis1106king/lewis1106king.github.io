import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { DEFAULT_CAMERA, footprintMeters } from '../algo/camera';
import type { SimSnapshot } from '../sim/engine';

const COLORS = ['#38BDF8', '#FBBF24', '#34D399', '#F472B6', '#A78BFA', '#FB7185', '#2DD4BF', '#F97316', '#818CF8', '#E879F9'];

function colorOf(index: number): string {
  return COLORS[index % COLORS.length];
}

function droneIcon(color: string, heading: number, failed: boolean): L.DivIcon {
  const fill = failed ? '#EF4444' : color;
  return L.divIcon({
    className: 'sim-drone',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<span style="transform:rotate(${heading}deg);color:${fill}" aria-hidden="true"><svg viewBox="0 0 32 32" width="28" height="28"><path fill="currentColor" d="M16 3l3.2 8.2L28 14l-8.8 2.6L16 29l-3.2-12.4L4 14l8.8-2.8z"/></svg></span>`,
  });
}

export default function SimMap({
  snap,
  satellite,
  faultAt,
  home,
  onPick,
}: {
  snap: SimSnapshot | null;
  satellite: boolean;
  faultAt?: { lat: number; lng: number } | null;
  home: { lat: number; lng: number };
  onPick?: (point: { lat: number; lng: number }) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const tilesRef = useRef<L.TileLayer | null>(null);
  const markers = useRef<Map<string, L.Marker>>(new Map());
  const shown = useRef<Map<string, { lat: number; lng: number; heading: number }>>(new Map());
  const target = useRef<Map<string, { lat: number; lng: number; heading: number; failed: boolean; color: string }>>(new Map());
  const fitted = useRef(false);
  const [mapReady, setMapReady] = useState(false);
  const [tileNote, setTileNote] = useState('지도 불러오는 중');
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  useEffect(() => {
    if (!host.current || mapRef.current) return undefined;
    const map = L.map(host.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
    map.setView([home.lat, home.lng], 16);
    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);
    map.on('click', (event) => onPickRef.current?.({ lat: event.latlng.lat, lng: event.latlng.lng }));
    setMapReady(true);
    let frame = 0;
    const tick = () => {
      for (const [id, goal] of target.current) {
        const now = shown.current.get(id) ?? goal;
        const lat = now.lat + (goal.lat - now.lat) * 0.22;
        const lng = now.lng + (goal.lng - now.lng) * 0.22;
        const heading = goal.heading;
        shown.current.set(id, { lat, lng, heading });
        const marker = markers.current.get(id);
        if (marker) {
          marker.setLatLng([lat, lng]);
          marker.setIcon(droneIcon(goal.color, heading, goal.failed));
        }
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    const resize = () => map.invalidateSize();
    window.setTimeout(resize, 80);
    window.addEventListener('resize', resize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      tilesRef.current = null;
      markers.current.clear();
      shown.current.clear();
      target.current.clear();
      fitted.current = false;
      setMapReady(false);
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    tilesRef.current?.remove();
    let failed = 0;
    const streets = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap',
      maxZoom: 19,
    });
    const tiles = satellite
      ? L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Tiles © Esri',
        maxZoom: 18,
      })
      : streets;
    tiles.on('tileerror', () => {
      failed += 1;
      if (failed === 3 && satellite && map.hasLayer(tiles)) {
        map.removeLayer(tiles);
        streets.addTo(map);
        tilesRef.current = streets;
        setTileNote('위성 지도를 불러오지 못해 기본 지도를 표시합니다');
      } else if (failed >= 3) {
        setTileNote('지도 그림을 불러오지 못했습니다. 구역과 드론은 계속 표시합니다');
      }
    });
    tiles.on('load', () => setTileNote(satellite ? '위성 지도' : '기본 지도'));
    tiles.addTo(map);
    tilesRef.current = tiles;
    window.setTimeout(() => map.invalidateSize(), 60);
  }, [satellite, mapReady]);

  useEffect(() => {
    fitted.current = false;
  }, [home.lat, home.lng]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer || !snap || !mapReady) return;
    layer.clearLayers();
    const bounds = L.latLngBounds([]);
    for (const cell of snap.cells) {
      const photo = cell.state === 'photographed' || cell.state === 'reviewing' || cell.state === 'confirmed';
      const confirmed = cell.state === 'confirmed';
      const recheck = cell.state === 'recheck';
      L.rectangle([[cell.south, cell.west], [cell.north, cell.east]], {
        stroke: false,
        fillColor: confirmed ? '#22C55E' : recheck ? '#F97316' : photo ? '#38BDF8' : '#64748B',
        fillOpacity: confirmed ? 0.45 : photo ? 0.32 : recheck ? 0.4 : 0.12,
        interactive: false,
      }).addTo(layer);
    }
    snap.partitions.forEach((part, index) => {
      const ring = part.path.map((point) => [point.lat, point.lng] as [number, number]);
      ring.forEach((point) => bounds.extend(point));
      L.polygon(ring, { color: colorOf(index), weight: 2, fill: false }).addTo(layer);
    });
    L.circleMarker([home.lat, home.lng], { radius: 6, color: '#F8FAFC', fillColor: '#0F172A', fillOpacity: 1, weight: 2 })
      .bindTooltip('가상 이륙 지점')
      .addTo(layer);
    if (faultAt) {
      L.circleMarker([faultAt.lat, faultAt.lng], { radius: 9, color: '#FECACA', fillColor: '#EF4444', fillOpacity: 0.9, weight: 2 })
        .bindTooltip('장애 위치')
        .addTo(layer);
    }
    const live = new Set<string>();
    snap.drones.forEach((drone) => bounds.extend([drone.lat, drone.lng]));
    bounds.extend([home.lat, home.lng]);
    snap.drones.forEach((drone, index) => {
      live.add(drone.id);
      const planned = drone.path.map((point) => [point.lat, point.lng] as [number, number]);
      if (planned.length > 1) L.polyline(planned, { color: colorOf(index), weight: 1, opacity: 0.45, dashArray: '4 6' }).addTo(layer);
      const trail = drone.trail.map((point) => [point.lat, point.lng] as [number, number]);
      if (trail.length > 1) L.polyline(trail, { color: colorOf(index), weight: 2, opacity: 0.9 }).addTo(layer);
      if (drone.flying && drone.alt > 8) {
        const foot = footprintMeters(drone.alt, DEFAULT_CAMERA);
        const dLat = (foot.height / 2) / 111_320;
        const dLng = (foot.width / 2) / (111_320 * Math.cos((drone.lat * Math.PI) / 180) || 1);
        L.rectangle([[drone.lat - dLat, drone.lng - dLng], [drone.lat + dLat, drone.lng + dLng]], {
          color: colorOf(index),
          weight: 1,
          fillOpacity: 0.08,
          interactive: false,
        }).addTo(layer);
      }
      target.current.set(drone.id, {
        lat: drone.lat,
        lng: drone.lng,
        heading: drone.heading,
        failed: drone.lost || drone.fault || drone.battery <= 15,
        color: colorOf(index),
      });
      if (!markers.current.has(drone.id)) {
        const marker = L.marker([drone.lat, drone.lng], { icon: droneIcon(colorOf(index), drone.heading, drone.lost || drone.fault), keyboard: false });
        marker.addTo(map);
        markers.current.set(drone.id, marker);
        shown.current.set(drone.id, { lat: drone.lat, lng: drone.lng, heading: drone.heading });
      }
    });
    for (const [id, marker] of markers.current) {
      if (!live.has(id)) {
        marker.remove();
        markers.current.delete(id);
        target.current.delete(id);
        shown.current.delete(id);
      }
    }
    if (!fitted.current && bounds.isValid()) {
      map.fitBounds(bounds.pad(0.18));
      fitted.current = true;
    }
  }, [snap, faultAt, home.lat, home.lng, mapReady]);

  useEffect(() => {
    fitted.current = false;
  }, [home.lat, home.lng]);

  return (
    <div className="sim-map-wrap">
      <div ref={host} className="sim-map" role="img" aria-label="모의 수색 지도. 실제 비행이 아닙니다." />
      <p className="tile-note">{tileNote}</p>
    </div>
  );
}
