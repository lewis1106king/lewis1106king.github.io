import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { DEFAULT_CAMERA, footprintMeters } from '../algo/camera';
import type { SimSnapshot } from '../sim/engine';

export const DRONE_COLORS = ['#38BDF8', '#FBBF24', '#34D399', '#F472B6', '#A78BFA', '#FB7185', '#2DD4BF', '#F97316', '#818CF8', '#E879F9'];

export function colorOf(index: number): string {
  return DRONE_COLORS[index % DRONE_COLORS.length];
}

function droneIcon(color: string, heading: number, failed: boolean, callsign: string, selected: boolean): L.DivIcon {
  const fill = failed ? '#EF4444' : color;
  return L.divIcon({
    className: `sim-drone${failed ? ' is-failed' : ''}${selected ? ' is-selected' : ''}`,
    iconSize: [56, 68],
    iconAnchor: [28, 24],
    html: `<span class="sim-drone-body" style="transform:rotate(${heading}deg);color:${fill}" aria-hidden="true"><svg viewBox="0 0 48 48" width="46" height="46"><g class="rotor"><circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 6.5v11M6.5 12h11" stroke="currentColor" stroke-width="1.4"/></g><g class="rotor"><circle cx="36" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M36 6.5v11M30.5 12h11" stroke="currentColor" stroke-width="1.4"/></g><g class="rotor"><circle cx="12" cy="36" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 30.5v11M6.5 36h11" stroke="currentColor" stroke-width="1.4"/></g><g class="rotor"><circle cx="36" cy="36" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M36 30.5v11M30.5 36h11" stroke="currentColor" stroke-width="1.4"/></g><rect x="18" y="18" width="12" height="12" rx="2" fill="currentColor"/><path d="M24 7l4.5 8h-9z" fill="#F8FAFC"/></svg></span><b>${callsign}</b>`,
  });
}

function turnToward(current: number, goal: number, amount: number): number {
  let delta = goal - current;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  return current + delta * amount;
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
  padTop,
  padBottom,
  basemap,
  autoCamera = true,
  selectedId = null,
  handoffId = null,
  showHandoff = true,
  onUserMove,
}: {
  snap: SimSnapshot | null;
  satellite: boolean;
  faultAt?: { lat: number; lng: number } | null;
  home: { lat: number; lng: number };
  onPick?: (point: { lat: number; lng: number }) => void;
  camera?: 'area' | 'fault';
  stage?: boolean;
  padTop?: number;
  padBottom?: number;
  basemap?: 'satellite' | 'streets' | 'local';
  autoCamera?: boolean;
  selectedId?: string | null;
  handoffId?: string | null;
  showHandoff?: boolean;
  onUserMove?: () => void;
}) {
  const mapKind = basemap ?? (satellite ? 'satellite' : 'streets');
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const tilesRef = useRef<L.TileLayer | null>(null);
  const markers = useRef<Map<string, L.Marker>>(new Map());
  const shown = useRef<Map<string, { lat: number; lng: number; heading: number }>>(new Map());
  const target = useRef<Map<string, { lat: number; lng: number; heading: number; failed: boolean; color: string; selected: boolean }>>(new Map());
  const fitted = useRef('');
  const iconKey = useRef<Map<string, string>>(new Map());
  const [mapReady, setMapReady] = useState(false);
  const [tileNote, setTileNote] = useState('지도 불러오는 중');
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const onUserMoveRef = useRef(onUserMove);
  onUserMoveRef.current = onUserMove;
  const autoCameraRef = useRef(autoCamera);
  autoCameraRef.current = autoCamera;

  useEffect(() => {
    if (!host.current || mapRef.current) return undefined;
    const map = L.map(host.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false, touchZoom: true, dragging: true, zoomSnap: 0, zoomDelta: 0.25 });
    map.setView([home.lat, home.lng], 16);
    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);
    map.on('click', (event) => onPickRef.current?.({ lat: event.latlng.lat, lng: event.latlng.lng }));
    map.on('dragstart', () => onUserMoveRef.current?.());
    map.on('zoomstart', (event) => {
      if ((event as L.LeafletEvent & { originalEvent?: Event }).originalEvent) onUserMoveRef.current?.();
    });
    host.current.addEventListener('touchstart', (event) => {
      if (event.touches.length > 1) onUserMoveRef.current?.();
    }, { passive: true });
    setMapReady(true);
    let frame = 0;
    const tick = () => {
      for (const [id, goal] of target.current) {
        const now = shown.current.get(id) ?? goal;
        const lat = now.lat + (goal.lat - now.lat) * 0.22;
        const lng = now.lng + (goal.lng - now.lng) * 0.22;
        const heading = turnToward(now.heading, goal.heading, 0.16);
        shown.current.set(id, { lat, lng, heading });
        const marker = markers.current.get(id);
        if (marker) {
          marker.setLatLng([lat, lng]);
          const key = `${goal.color}|${goal.failed ? 1 : 0}|${goal.selected ? 1 : 0}`;
          if (iconKey.current.get(id) !== key) {
            marker.setIcon(droneIcon(goal.color, heading, goal.failed, id, goal.selected));
            iconKey.current.set(id, key);
          }
          const body = marker.getElement()?.querySelector('.sim-drone-body') as HTMLElement | null;
          if (body) body.style.transform = `rotate(${heading}deg)`;
        }
      }
      const placed: Array<{ x: number; y: number; dx: number; dy: number; el: HTMLElement }> = [];
      for (const marker of markers.current.values()) {
        const point = map.latLngToContainerPoint(marker.getLatLng());
        const el = marker.getElement();
        if (!el) continue;
        let dx = (placed.length - 1) * 36;
        let dy = -36 - placed.length * 18;
        for (const other of placed) {
          if (Math.hypot(point.x + dx - (other.x + other.dx), point.y + dy - (other.y + other.dy)) < 64) {
            dx += placed.length % 2 === 0 ? 40 : -40;
            dy -= 22;
          }
        }
        const size = map.getSize();
        dx = Math.max(12 - point.x, Math.min(dx, size.x - 12 - point.x));
        dy = Math.max(12 - point.y, Math.min(dy, size.y - 12 - point.y));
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
    const resizeEarly = window.setTimeout(resize, 80);
    const resizeLate = window.setTimeout(resize, 400);
    window.addEventListener('resize', resize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(resizeEarly);
      window.clearTimeout(resizeLate);
      window.removeEventListener('resize', resize);
      try { map.remove(); } catch { /* 지도 해제 중 위치 계산이 비어도 화면 전환은 계속한다. */ }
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
    const previous = tilesRef.current;
    let failed = 0;
    host.current?.classList.toggle('dim-sat', mapKind === 'satellite');
    host.current?.classList.toggle('local-map', mapKind === 'local');
    if (mapKind === 'local') {
      previous?.remove();
      tilesRef.current = null;
      setTileNote('로컬 도식 지도 · 외부 지도 그림 없음');
      window.setTimeout(() => map.invalidateSize(), 60);
      return;
    }
    const streets = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap',
      maxZoom: 19,
    });
    const tiles = mapKind === 'satellite'
      ? L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Tiles © Esri',
        maxZoom: 18,
      })
      : streets;
    tiles.on('tileerror', () => {
      failed += 1;
      if (failed >= 3) {
        map.removeLayer(tiles);
        tilesRef.current = null;
        host.current?.classList.add('local-map');
        setTileNote('외부 지도를 불러오지 못해 로컬 도식 지도를 표시합니다');
      }
    });
    tiles.on('load', () => {
      if (previous && map.hasLayer(previous)) map.removeLayer(previous);
      setTileNote(mapKind === 'satellite' ? '위성 지도' : '기본 지도');
    });
    tiles.addTo(map);
    tilesRef.current = tiles;
    window.setTimeout(() => map.invalidateSize(), 60);
  }, [mapKind, mapReady]);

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
      const overlap = (cell.seenBy?.length ?? 0) > 1;
      const owner = cell.lastBy ? colorById.get(cell.lastBy) : undefined;
      const padLat = (cell.north - cell.south) * 0.02;
      const padLng = (cell.east - cell.west) * 0.02;
      if (!photo && !recheck) {
        L.rectangle([[cell.south, cell.west], [cell.north, cell.east]], {
          stroke: false,
          fillColor: '#94A3B8',
          fillOpacity: 0.08,
          interactive: false,
        }).addTo(layer);
        continue;
      }
      L.rectangle([[cell.south - padLat, cell.west - padLng], [cell.north + padLat, cell.east + padLng]], {
        stroke: overlap,
        color: '#F8FAFC',
        weight: overlap ? 1 : 0,
        dashArray: overlap ? '2 3' : undefined,
        fillColor: recheck ? '#FB923C' : confirmed ? '#34D399' : owner ?? '#7DD3FC',
        fillOpacity: overlap ? 0.55 : confirmed ? 0.4 : recheck ? 0.32 : 0.3,
        interactive: false,
      }).addTo(layer);
    }
    const handoffTask = snap.reassignAt !== null ? snap.lastAssign.at(-1)?.taskId : null;
    snap.partitions.forEach((part, index) => {
      const ring = part.path.map((point) => [point.lat, point.lng] as [number, number]);
      const reassigned = part.id === handoffTask;
      L.polygon(ring, {
        color: colorOf(index),
        weight: reassigned ? 3.5 : 2.5,
        opacity: 0.95,
        dashArray: reassigned ? '7 5' : undefined,
        fillColor: colorOf(index),
        fillOpacity: reassigned ? 0.16 : 0.06,
      }).addTo(layer);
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
    if (showHandoff && receiver && lost && snap.reassignAt !== null) {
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
      if (planned.length > 1) L.polyline(planned, { color: colorOf(index), weight: 1.5, opacity: 0.22, dashArray: '5 7' }).addTo(layer);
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
        selected: drone.id === selectedId || drone.id === handoffId,
      });
      if (!markers.current.has(drone.id)) {
        const marker = L.marker([drone.lat, drone.lng], { icon: droneIcon(colorOf(index), drone.heading, failed, drone.callsign, drone.id === selectedId || drone.id === handoffId), keyboard: false });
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
    const key = `${camera}:${autoCamera ? 'auto' : 'hold'}:${camera === 'fault' && faultAt ? `${faultAt.lat.toFixed(5)},${faultAt.lng.toFixed(5)}` : 'area'}:${Math.round(map.getSize().x)}x${Math.round(map.getSize().y)}:${padTop ?? 0}x${padBottom ?? 0}`;
    if (autoCamera && bounds.isValid() && fitted.current !== key) {
      map.invalidateSize();
      const focus = camera === 'fault' && faultAt ? L.latLngBounds(bounds.getSouthWest(), bounds.getNorthEast()) : bounds;
      if (camera === 'fault' && faultAt) {
        focus.extend([faultAt.lat, faultAt.lng]);
        const taskId = snap.lastAssign.at(-1)?.taskId;
        const lost = snap.drones.find((drone) => drone.lost || drone.fault);
        const part = snap.partitions.find((item) => item.id === taskId || item.id === lost?.partitionId);
        part?.path.forEach((point) => focus.extend([point.lat, point.lng]));
      }
      map.flyToBounds(focus.pad(camera === 'fault' ? 0.18 : 0.03), {
        duration: 1.1,
        easeLinearity: 0.18,
        paddingTopLeft: stage ? [28, padTop ?? 72] : [24, 24],
        paddingBottomRight: stage ? [28, padBottom ?? 280] : [24, 24],
        maxZoom: camera === 'fault' ? 17 : 19,
      });
      fitted.current = key;
      host.current?.setAttribute('data-fit', key);
    }
  }, [snap, faultAt, home.lat, home.lng, mapReady, camera, autoCamera, selectedId, handoffId, showHandoff, stage, padTop, padBottom]);

  return (
    <div className="sim-map-wrap">
      <div ref={host} className="sim-map" role="img" aria-label="모의 수색 지도. 실제 비행이 아닙니다." />
      <p className="tile-note">{tileNote}</p>
    </div>
  );
}
