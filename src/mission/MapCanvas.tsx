import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { escapeHtml, type LatLng } from '../domain/rules';
import { taskLabel } from '../domain/rules';
import { cellCovers, searchGrid } from '../map/geo';
import { zoneCover } from '../domain/brief';
import type { CoverCell } from '../algo/coverage';
import { cellStateLabel } from '../algo/coverage';
import type { InterestPoint, LastSeen, Member, Waypoint, Zone } from './types';

const tone: Record<string, string> = {
  unverified: '#3182f6',
  confirmed: '#03b26c',
  recheck: '#ff9f0a',
  interrupted: '#f04452',
  completed: '#03b26c',
};

const marks: Record<string, string> = { person: '#03b26c', hazard: '#f04452', entry: '#3182f6', clue: '#ff9f0a' };

type MapCanvasProps = {
  zones: Zone[];
  points: InterestPoint[];
  members: Member[];
  waypoints?: Waypoint[];
  lastSeen?: LastSeen | null;
  focus?: { lat: number; lng: number; zoom: number; key: number } | null;
  locateKey?: number;
  selfId?: string;
  selectedZoneId?: string | null;
  draft?: LatLng[];
  base?: 'map' | 'sat';
  heading?: number | null;
  showLocate?: boolean;
  showTools?: boolean;
  showLegend?: boolean;
  gridMeters?: number;
  closeUp?: boolean;
  active?: boolean;
  onPick?: (point: LatLng) => void;
  onSelectZone?: (id: string) => void;
  onSelectMember?: (id: string) => void;
  onSelectPoint?: (id: string) => void;
  onVertex?: (index: number) => void;
  onBase?: (base: 'map' | 'sat') => void;
  onFullscreen?: () => void;
  onZoom?: (zoom: number) => void;
  cells?: CoverCell[];
  selectedMemberId?: string | null;
  alertMemberIds?: string[];
  onUndoVertex?: () => void;
  canUndoVertex?: boolean;
  compare?: { before: LatLng[]; after: LatLng[]; label: string } | null;
};

const cellTone: Record<string, string> = {
  unsearched: '#8a8175',
  in_progress: '#c9842a',
  photographed: '#3d6b8a',
  reviewing: '#6b5b95',
  confirmed: '#2f6b4f',
  recheck: '#a33b32',
};

export default function MapCanvas({
  zones,
  points,
  members,
  waypoints = [],
  lastSeen = null,
  focus = null,
  locateKey = 0,
  selfId,
  selectedZoneId,
  draft = [],
  base = 'map',
  heading = null,
  showLocate = false,
  showTools = false,
  showLegend = true,
  gridMeters = 40,
  closeUp = false,
  active = true,
  onPick,
  onSelectZone,
  onSelectMember,
  onSelectPoint,
  onVertex,
  onBase,
  onFullscreen,
  onZoom,
  cells = [],
  selectedMemberId = null,
  alertMemberIds = [],
  onUndoVertex,
  canUndoVertex = false,
  compare = null,
}: MapCanvasProps) {
  const [layers, setLayers] = useState({ grid: true, route: true, track: true, cover: true, follow: false, numbers: false });
  const hostRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const dynamicRef = useRef<L.LayerGroup | null>(null);
  const markerRef = useRef<Map<string, L.Marker>>(new Map());
  const trailRef = useRef<Map<string, L.Polyline>>(new Map());
  const streetsRef = useRef<L.TileLayer | null>(null);
  const aerialRef = useRef<L.TileLayer | null>(null);
  const fitted = useRef(false);
  const pickRef = useRef(onPick);
  const selectRef = useRef(onSelectZone);
  const memberRef = useRef(onSelectMember);
  const pointRef = useRef(onSelectPoint);
  const vertexRef = useRef(onVertex);
  const zoomRef = useRef(onZoom);
  pickRef.current = onPick;
  selectRef.current = onSelectZone;
  memberRef.current = onSelectMember;
  pointRef.current = onSelectPoint;
  vertexRef.current = onVertex;
  zoomRef.current = onZoom;
  const [zoom, setZoom] = useState(closeUp ? 17 : 7);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || mapRef.current) return undefined;
    const map = L.map(host, { zoomControl: false, attributionControl: true, maxZoom: 21 }).setView([36.5, 127.8], closeUp ? 17 : 7);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ imperial: false, metric: true, position: 'bottomleft' }).addTo(map);
    const streets = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 21,
      maxNativeZoom: 19,
      attribution: '&copy; OpenStreetMap',
    });
    const aerial = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 21,
      maxNativeZoom: 19,
      attribution: 'Tiles &copy; Esri',
    });
    streets.addTo(map);
    streetsRef.current = streets;
    aerialRef.current = aerial;
    layerRef.current = L.layerGroup().addTo(map);
    dynamicRef.current = L.layerGroup().addTo(map);
    map.on('click', (event) => pickRef.current?.({ lat: event.latlng.lat, lng: event.latlng.lng }));
    const remember = () => {
      const center = map.getCenter();
      frameRef.current?.setAttribute('data-lat', center.lat.toFixed(3));
      frameRef.current?.setAttribute('data-lng', center.lng.toFixed(3));
      const next = map.getZoom();
      setZoom(next);
      zoomRef.current?.(next);
    };
    map.on('moveend', remember);
    map.on('zoomend', remember);
    mapRef.current = map;
    const frame = window.requestAnimationFrame(() => map.invalidateSize());
    if (closeUp && zones.length === 0) map.locate({ setView: true, maxZoom: 19, enableHighAccuracy: true });
    return () => {
      window.cancelAnimationFrame(frame);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      dynamicRef.current = null;
      markerRef.current.clear();
      trailRef.current.clear();
    };
  }, [closeUp]);

  useEffect(() => {
    const map = mapRef.current;
    const streets = streetsRef.current;
    const aerial = aerialRef.current;
    if (!map || !streets || !aerial) return;
    if (base === 'sat') {
      if (map.hasLayer(streets)) map.removeLayer(streets);
      if (!map.hasLayer(aerial)) aerial.addTo(map);
    } else {
      if (map.hasLayer(aerial)) map.removeLayer(aerial);
      if (!map.hasLayer(streets)) streets.addTo(map);
    }
  }, [base]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    const started = performance.now();
    layer.clearLayers();
    zones.forEach((zone) => {
      if (zone.path.length < 3) return;
      const selected = zone.id === selectedZoneId;
      const cover = zoneCover(zone.path, members.flatMap((member) => member.trail), gridMeters);
      const bare = cover.total > 0 && cover.seen === 0;
      const color = bare ? '#ff9f0a' : zone.taskStatus === 'completed' ? tone.completed : zone.taskStatus === 'interrupted' ? tone.interrupted : tone[zone.observationStatus];
      const polygon = L.polygon(zone.path.map((point) => [point.lat, point.lng] as [number, number]), {
        color,
        weight: selected ? 3 : 2,
        fillColor: color,
        fillOpacity: selected ? 0.22 : 0.12,
      });
      const coverLabel = bare ? '미수색' : `수색 ${Math.round((cover.seen / Math.max(cover.total, 1)) * 100)}%`;
      polygon.bindTooltip(escapeHtml(`${zone.label} · ${taskLabel[zone.taskStatus]} · ${coverLabel}`), { permanent: false, direction: 'center', className: 'zone-label' });
      polygon.on('click', (event) => {
        if (pickRef.current) return;
        L.DomEvent.stopPropagation(event);
        selectRef.current?.(zone.id);
      });
      polygon.addTo(layer);
      if (selected && layers.grid) {
        const trails = members.flatMap((member) => member.trail);
        searchGrid(zone.path, gridMeters).forEach((cell) => {
          const seen = trails.some((point) => cellCovers(cell, point));
          L.rectangle([[cell.south, cell.west], [cell.north, cell.east]], {
            color: seen ? '#03b26c' : '#ffffff',
            weight: 1,
            fillColor: seen ? '#03b26c' : '#191f28',
            fillOpacity: seen ? 0.28 : 0.06,
          }).addTo(layer);
        });
        zone.path.forEach((point, index) => {
          const handle = L.circleMarker([point.lat, point.lng], { radius: 7, color: '#191f28', fillColor: '#fff', fillOpacity: 1, weight: 2 });
          handle.on('click', (event) => {
            L.DomEvent.stopPropagation(event);
            vertexRef.current?.(index);
          });
          handle.addTo(layer);
        });
      }
    });
    if (!fitted.current && zones.some((zone) => zone.path.length >= 3)) {
      const bounds = L.latLngBounds(zones.flatMap((zone) => zone.path.map((point) => [point.lat, point.lng] as [number, number])));
      map.fitBounds(bounds, { padding: [56, 56], maxZoom: 19 });
      fitted.current = true;
    }
    if (layers.cover) cells.forEach((cell) => {
      L.rectangle([[cell.south, cell.west], [cell.north, cell.east]], {
        color: cellTone[cell.state] ?? '#8a8175',
        weight: 1,
        fillColor: cellTone[cell.state] ?? '#8a8175',
        fillOpacity: cell.state === 'unsearched' ? 0.08 : 0.28,
      }).bindTooltip(`${cellStateLabel[cell.state]} · ${cell.id}`, { sticky: true }).addTo(layer);
    });
    if (draft.length) {
      const shape = draft.length >= 3
        ? L.polygon(draft.map((point) => [point.lat, point.lng] as [number, number]), { color: '#191f28', weight: 2, fillOpacity: 0.08 })
        : L.polyline(draft.map((point) => [point.lat, point.lng] as [number, number]), { color: '#191f28', dashArray: '6 6', weight: 2 });
      shape.addTo(layer);
      draft.forEach((point, index) => {
        L.circleMarker([point.lat, point.lng], { radius: 6, color: '#191f28', fillColor: '#fff', fillOpacity: 1, weight: 2 })
          .bindTooltip(String(index + 1))
          .addTo(layer);
      });
    }
    points.forEach((point) => {
      const marker = L.circleMarker([point.lat, point.lng], {
        radius: 8,
        color: '#fff',
        weight: 2,
        fillColor: marks[point.kind] ?? '#ff9f0a',
        fillOpacity: 1,
      }).bindTooltip(escapeHtml(point.label), { permanent: false, direction: 'top', className: 'zone-label' });
      marker.on('click', (event) => {
        L.DomEvent.stopPropagation(event);
        pointRef.current?.(point.id);
      });
      marker.addTo(layer);
    });
    if (lastSeen) {
      [lastSeen.radius, lastSeen.radius / 2].forEach((radius) => {
        L.circle([lastSeen.lat, lastSeen.lng], { radius, color: '#f04452', weight: 2, fillColor: '#f04452', fillOpacity: 0.04 }).addTo(layer);
      });
      L.circleMarker([lastSeen.lat, lastSeen.lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#f04452', fillOpacity: 1 })
        .bindTooltip('최종 목격', { permanent: true, direction: 'top', className: 'zone-label' })
        .addTo(layer);
    }
    const grouped = new Map<string, typeof waypoints>();
    waypoints.forEach((point) => {
      const key = point.assigneeId || 'all';
      grouped.set(key, [...(grouped.get(key) ?? []), point]);
    });
    if (layers.route) grouped.forEach((list, key) => {
      const ordered = [...list].sort((a, b) => a.order - b.order);
      if (ordered.length > 1) {
        const selected = !selectedMemberId || key === selectedMemberId;
        L.polyline(ordered.map((point) => [point.lat, point.lng] as [number, number]), {
          color: selected ? '#3B82F6' : '#64748b',
          weight: selected ? 3 : 1,
          opacity: selected ? 0.9 : 0.25,
          dashArray: '6 6',
        }).addTo(layer);
      }
    });
    if (layers.numbers && zoom >= 17 && waypoints.length <= 80) {
      waypoints.forEach((point, index) => {
        const done = point.step === 'confirmed';
        const current = point.step === 'enroute' || point.step === 'arrived' || point.step === 'shot';
        L.circleMarker([point.lat, point.lng], {
          radius: 8,
          color: '#fff',
          weight: 2,
          fillColor: done ? '#2f6b4f' : current ? '#8a4b2f' : '#8b95a1',
          fillOpacity: 1,
        }).bindTooltip(`${index + 1} ${point.label}`, { permanent: true, direction: 'top', className: 'zone-label' }).addTo(layer);
      });
    }
    if (compare?.before.length) {
      L.polyline(compare.before.map((point) => [point.lat, point.lng] as [number, number]), { color: '#94A3B8', weight: 3, dashArray: '2 8' }).bindTooltip(`이전 · ${compare.label}`).addTo(layer);
    }
    if (compare?.after.length) {
      L.polyline(compare.after.map((point) => [point.lat, point.lng] as [number, number]), { color: '#F59E0B', weight: 3 }).bindTooltip(`이후 · ${compare.label}`).addTo(layer);
    }
    frameRef.current?.setAttribute('data-layer-ms', String(Math.round(performance.now() - started)));
    frameRef.current?.setAttribute('data-layer-count', String(layer.getLayers().length));
  }, [zones, points, waypoints, lastSeen, draft, selectedZoneId, selfId, gridMeters, cells, layers, selectedMemberId, zoom, compare]);

  useEffect(() => {
    const map = mapRef.current;
    const dynamic = dynamicRef.current;
    if (!map || !dynamic) return;
    const started = performance.now();
    const live = new Set<string>();
    members.forEach((member) => {
      live.add(member.userId);
      if (layers.track && member.trail.length > 1) {
        const selected = !selectedMemberId || member.userId === selectedMemberId;
        const latlngs = member.trail.map((point) => [point.lat, point.lng] as [number, number]);
        const existing = trailRef.current.get(member.userId);
        if (existing) {
          existing.setLatLngs(latlngs);
          existing.setStyle({ color: selected ? '#22D3EE' : '#64748b', weight: selected ? 3 : 1, opacity: selected ? 0.85 : 0.25 });
        } else {
          const line = L.polyline(latlngs, { color: selected ? '#22D3EE' : '#64748b', weight: selected ? 3 : 1, opacity: selected ? 0.85 : 0.25 });
          line.addTo(dynamic);
          trailRef.current.set(member.userId, line);
        }
      }
      if (member.lat === null || member.lng === null) return;
      const mine = member.userId === selfId;
      const lost = member.droneStatus === 'lost';
      const color = alertMemberIds.includes(member.userId) || lost ? '#EF4444' : selectedMemberId === member.userId || mine ? '#3B82F6' : '#94A3B8';
      const icon = L.divIcon({
        className: 'drone-pin',
        html: `<i style="transform:rotate(${member.heading ?? 0}deg);border-bottom-color:${color}"></i>`,
        iconSize: [28, 28],
        iconAnchor: [14, 22],
      });
      const marker = markerRef.current.get(member.userId);
      if (marker) {
        marker.setLatLng([member.lat, member.lng]);
        marker.setIcon(icon);
      } else {
        const created = L.marker([member.lat, member.lng], { icon, zIndexOffset: 400 })
          .bindTooltip(escapeHtml(member.callsign), { permanent: false, direction: 'right', className: 'zone-label' });
        created.on('click', (event) => {
          L.DomEvent.stopPropagation(event);
          memberRef.current?.(member.userId);
        });
        created.addTo(dynamic);
        markerRef.current.set(member.userId, created);
      }
    });
    for (const [id, marker] of markerRef.current) {
      if (!live.has(id)) {
        marker.remove();
        markerRef.current.delete(id);
      }
    }
    if (layers.follow && selectedMemberId) {
      const target = members.find((member) => member.userId === selectedMemberId);
      if (target?.lat != null && target.lng != null) map.panTo([target.lat, target.lng]);
    }
    frameRef.current?.setAttribute('data-dynamic-ms', String(Math.round(performance.now() - started)));
  }, [members, layers.track, layers.follow, selectedMemberId, alertMemberIds, selfId]);

  useEffect(() => {
    if (!focus) return;
    mapRef.current?.flyTo([focus.lat, focus.lng], focus.zoom, { duration: 0.6 });
  }, [focus]);

  useEffect(() => {
    if (!locateKey) return;
    mapRef.current?.locate({ setView: true, maxZoom: 19, enableHighAccuracy: true });
  }, [locateKey]);

  useEffect(() => {
    if (!active) return undefined;
    const frame = window.requestAnimationFrame(() => mapRef.current?.invalidateSize());
    return () => window.cancelAnimationFrame(frame);
  }, [active]);

  const locate = () => mapRef.current?.locate({ setView: true, maxZoom: 19, enableHighAccuracy: true });

  return (
    <div className="map-frame" ref={frameRef} data-zoom={zoom} data-base={base}>
      <div ref={hostRef} className="map-canvas" />
      {showTools || showLocate ? (
        <div className="map-tools">
          {showLocate ? <button type="button" onClick={locate}>내 위치</button> : null}
          {showTools ? <button type="button" onClick={() => onBase?.(base === 'sat' ? 'map' : 'sat')}>{base === 'sat' ? '지도' : '위성'}</button> : null}
          {showTools ? <button type="button" onClick={onFullscreen}>전체화면</button> : null}
          <button type="button" onClick={() => setLayers((value) => ({ ...value, grid: !value.grid }))}>격자 {layers.grid ? '켜짐' : '꺼짐'}</button>
          <button type="button" onClick={() => setLayers((value) => ({ ...value, route: !value.route }))}>계획경로 {layers.route ? '켜짐' : '꺼짐'}</button>
          <button type="button" onClick={() => setLayers((value) => ({ ...value, track: !value.track }))}>궤적 {layers.track ? '켜짐' : '꺼짐'}</button>
          <button type="button" onClick={() => setLayers((value) => ({ ...value, cover: !value.cover }))}>촬영영역 {layers.cover ? '켜짐' : '꺼짐'}</button>
          <button type="button" onClick={() => setLayers((value) => ({ ...value, follow: !value.follow }))}>추적 {layers.follow ? '켜짐' : '꺼짐'}</button>
          <button type="button" onClick={() => setLayers((value) => ({ ...value, numbers: !value.numbers }))}>번호 {layers.numbers ? '켜짐' : '꺼짐'}</button>
          <button type="button" onClick={() => {
            const map = mapRef.current;
            if (!map || !zones.length) return;
            map.fitBounds(L.latLngBounds(zones.flatMap((zone) => zone.path.map((point) => [point.lat, point.lng] as [number, number]))), { padding: [40, 40] });
          }}>임무 맞춤</button>
          {canUndoVertex ? <button type="button" onClick={() => onUndoVertex?.()}>꼭짓점 되돌리기</button> : null}
          <i className="compass" style={{ transform: `rotate(${-(heading ?? 0)}deg)` }} aria-label="나침반" />
        </div>
      ) : null}
      {showTools && showLegend ? (
        <ul className="legend">
          <li><s style={{ background: '#3B82F6' }} />선택 기체</li>
          <li><s style={{ background: '#22D3EE' }} />실제 궤적</li>
          <li><s style={{ background: '#64748b' }} />계획 경로</li>
          <li><s style={{ background: '#EF4444' }} />경고 기체</li>
        </ul>
      ) : null}
    </div>
  );
}
