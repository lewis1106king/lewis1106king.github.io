import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { DEFAULT_CAMERA, footprintMeters } from '../algo/camera';
import type { SimSnapshot } from '../sim/engine';

const COLORS = ['#38BDF8', '#FBBF24', '#34D399', '#F472B6', '#A78BFA', '#FB7185', '#2DD4BF', '#F97316', '#818CF8', '#E879F9'];

function colorOf(index: number): string {
  return COLORS[index % COLORS.length];
}

function droneIcon(color: string, heading: number, failed: boolean, callsign: string): L.DivIcon {
  const fill = failed ? '#EF4444' : color;
  return L.divIcon({
    className: `sim-drone${failed ? ' is-failed' : ''}`,
    iconSize: [52, 62],
    iconAnchor: [26, 22],
    html: `<span class="sim-drone-body" style="transform:rotate(${heading}deg);color:${fill}" aria-hidden="true"><svg viewBox="0 0 48 48" width="44" height="44"><circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="36" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="36" r="6" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="36" cy="36" r="6" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M18 18h12v12H18z" fill="currentColor"/><path d="M24 8v32M8 24h32" stroke="currentColor" stroke-width="2"/><path d="M24 4l4 8h-8z" fill="#F8FAFC"/></svg></span><b>${callsign}</b>`,
  });
}

function areaBounds(snap: SimSnapshot | null, home: { lat: number; lng: number }): L.LatLngBounds {
  const bounds = L.latLngBounds([]);
  if (snap) {
    for (const part of snap.partitions) {
      for (const point of part.path) bounds.extend([point.lat, point.lng]);
    }
    for (const cell of snap.cells) {
      bounds.extend([cell.south, cell.west]);
      bounds.extend([cell.north, cell.east]);
    }
  }
  if (!bounds.isValid()) bounds.extend([home.lat, home.lng]);
  return bounds;
}

export default function SimMap({
  snap,
  satellite,
  faultAt,
  home,
  onPick,
  camera = 'area',
  stage = false,
}: {
  snap: SimSnapshot | null;
  satellite: boolean;
  faultAt?: { lat: number; lng: number } | null;
  home: { lat: number; lng: number };
  onPick?: (point: { lat: number; lng: number }) => void;
  camera?: 'area' | 'fault';
  stage?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const tilesRef = useRef<L.TileLayer | null>(null);
  const markers = useRef<Map<string, L.Marker>>(new Map());
  const shown = useRef<Map<string, { lat: number; lng: number; heading: number }>>(new Map());
  const target = useRef<Map<string, { lat: number; lng: number; heading: number; failed: boolean; color: string }>>(new Map());
  const fitted = useRef('');
  const iconKey = useRef<Map<string, string>>(new Map());
  const [mapReady, setMapReady] = useState(false);
  const [tileNote, setTileNote] = useState('지도 불러오는 중');
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  useEffect(() => {
    if (!host.current || mapRef.current) return undefined;
    const map = L.map(host.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false, zoomSnap: 0, zoomDelta: 0.25 });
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
          const key = `${goal.color}|${Math.round(heading)}|${goal.failed ? 1 : 0}`;
          if (iconKey.current.get(id) !== key) {
            marker.setIcon(droneIcon(goal.color, heading, goal.failed, id));
            iconKey.current.set(id, key);
          }
        }
      }
      const placed: Array<{ x: number; y: number; dx: number; dy: number; el: HTMLElement }> = [];
      for (const marker of markers.current.values()) {
        const point = map.latLngToContainerPoint(marker.getLatLng());
        const el = marker.getElement();
        if (!el) continue;
        let dx = 0;
        let dy = 18;
        for (const other of placed) {
          if (Math.hypot(point.x + dx - (other.x + other.dx), point.y + dy - (other.y + other.dy)) < 46) {
            dx += 28;
            dy += 16;
          }
        }
        const label = el.querySelector('b');
        if (label) label.style.transform = `translate(${dx}px, ${dy}px)`;
        placed.push({ x: point.x, y: point.y, dx, dy, el });
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    const resize = () => {
      map.invalidateSize();
      fitted.current = '';
    };
    window.setTimeout(resize, 80);
    window.setTimeout(resize, 400);
    window.addEventListener('resize', resize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      tilesRef.current = null;
      markers.current.clear();
      iconKey.current.clear();
      shown.current.clear();
      target.current.clear();
      fitted.current = '';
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
    host.current?.classList.toggle('dim-sat', satellite);
    window.setTimeout(() => map.invalidateSize(), 60);
  }, [satellite, mapReady]);

  useEffect(() => {
    fitted.current = '';
  }, [home.lat, home.lng]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer || !snap || !mapReady) return;
    layer.clearLayers();
    const colorById = new Map(snap.drones.map((drone, index) => [drone.id, colorOf(index)]));
    for (const cell of snap.cells) {
      const photo = cell.state === 'photographed' || cell.state === 'reviewing' || cell.state === 'confirmed';
      const confirmed = cell.state === 'confirmed';
      const recheck = cell.state === 'recheck';
      if (!photo && !recheck) continue;
      const owner = cell.lastBy ? colorById.get(cell.lastBy) : undefined;
      const padLat = (cell.north - cell.south) * 0.04;
      const padLng = (cell.east - cell.west) * 0.04;
      L.rectangle([[cell.south - padLat, cell.west - padLng], [cell.north + padLat, cell.east + padLng]], {
        stroke: false,
        fillColor: recheck ? '#FB923C' : confirmed ? '#34D399' : owner ?? '#7DD3FC',
        fillOpacity: confirmed ? 0.42 : recheck ? 0.34 : 0.36,
        interactive: false,
      }).addTo(layer);
    }
    snap.partitions.forEach((part, index) => {
      const ring = part.path.map((point) => [point.lat, point.lng] as [number, number]);
      L.polygon(ring, { color: colorOf(index), weight: 3, opacity: 0.95, fillColor: colorOf(index), fillOpacity: 0.08 }).addTo(layer);
    });
    L.circleMarker([home.lat, home.lng], { radius: 6, color: '#F8FAFC', fillColor: '#0F172A', fillOpacity: 1, weight: 2 })
      .bindTooltip('가상 이륙 지점')
      .addTo(layer);
    if (faultAt) {
      L.circleMarker([faultAt.lat, faultAt.lng], { radius: 16, color: '#FECACA', fillColor: '#EF4444', fillOpacity: 0.18, weight: 2, className: 'fault-pulse' })
        .addTo(layer);
      L.circleMarker([faultAt.lat, faultAt.lng], { radius: 7, color: '#FECACA', fillColor: '#EF4444', fillOpacity: 0.95, weight: 2 })
        .bindTooltip('장애 위치')
        .addTo(layer);
    }
    const handoff = snap.lastAssign.at(-1);
    const receiver = handoff?.droneId ? snap.drones.find((drone) => drone.id === handoff.droneId) : null;
    const lost = snap.drones.find((drone) => drone.lost || drone.fault);
    if (receiver && lost && snap.reassignAt !== null) {
      const part = snap.partitions.find((item) => item.id === handoff?.taskId);
      const ring = part?.path ?? [];
      const targetPoint = ring.length
        ? { lat: ring.reduce((sum, point) => sum + point.lat, 0) / ring.length, lng: ring.reduce((sum, point) => sum + point.lng, 0) / ring.length }
        : { lat: lost.lat, lng: lost.lng };
      L.polyline([[receiver.lat, receiver.lng], [targetPoint.lat, targetPoint.lng]], {
        color: '#F8FAFC',
        weight: 3,
        opacity: 0.9,
        dashArray: '8 8',
        className: 'handoff-line',
      }).addTo(layer);
    }
    const live = new Set<string>();
    snap.drones.forEach((drone, index) => {
      live.add(drone.id);
      const planned = drone.path.map((point) => [point.lat, point.lng] as [number, number]);
      if (planned.length > 1) L.polyline(planned, { color: colorOf(index), weight: 2, opacity: 0.45 }).addTo(layer);
      const trail = drone.trail.map((point) => [point.lat, point.lng] as [number, number]);
      if (trail.length > 1) {
        L.polyline(trail, { color: colorOf(index), weight: 7, opacity: 0.22, lineCap: 'round', lineJoin: 'round' }).addTo(layer);
        L.polyline(trail, { color: colorOf(index), weight: 3.5, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }).addTo(layer);
      }
      if (drone.flying && drone.alt > 8) {
        const foot = footprintMeters(drone.alt, DEFAULT_CAMERA);
        const dLat = (foot.height / 2) / 111_320;
        const dLng = (foot.width / 2) / (111_320 * Math.cos((drone.lat * Math.PI) / 180) || 1);
        L.rectangle([[drone.lat - dLat, drone.lng - dLng], [drone.lat + dLat, drone.lng + dLng]], {
          color: colorOf(index),
          weight: 1.5,
          opacity: 0.85,
          fillOpacity: 0.1,
          interactive: false,
        }).addTo(layer);
      }
      const failed = drone.lost || drone.fault || drone.battery <= 15;
      target.current.set(drone.id, {
        lat: drone.lat,
        lng: drone.lng,
        heading: drone.heading,
        failed,
        color: colorOf(index),
      });
      if (!markers.current.has(drone.id)) {
        const marker = L.marker([drone.lat, drone.lng], { icon: droneIcon(colorOf(index), drone.heading, failed, drone.callsign), keyboard: false });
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
    const bounds = areaBounds(snap, home);
    const key = `${camera}:${camera === 'fault' && faultAt ? `${faultAt.lat.toFixed(5)},${faultAt.lng.toFixed(5)}` : 'area'}:${Math.round(map.getSize().x)}`;
    if (bounds.isValid() && fitted.current !== key) {
      map.invalidateSize();
      if (camera === 'fault' && faultAt) {
        map.flyTo([faultAt.lat, faultAt.lng], 18, { duration: 0.9, easeLinearity: 0.18 });
      } else {
        map.flyToBounds(bounds.pad(0.03), {
          duration: 0.9,
          easeLinearity: 0.18,
          paddingTopLeft: stage ? [36, 88] : [24, 24],
          paddingBottomRight: stage ? [36, 176] : [24, 24],
          maxZoom: 19,
        });
      }
      fitted.current = key;
      host.current?.setAttribute('data-fit', key);
    }
  }, [snap, faultAt, home.lat, home.lng, mapReady, camera]);

  return (
    <div className="sim-map-wrap">
      <div ref={host} className="sim-map" role="img" aria-label="모의 수색 지도. 실제 비행이 아닙니다." />
      <p className="tile-note">{tileNote}</p>
    </div>
  );
}
