import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { colorOf } from './SimMap';
import { createDroneLayer, type DronePose } from './droneLayer';

maplibregl.setWorkerUrl(maplibreWorker);
import type { SimSnapshot } from '../sim/engine';

function turnToward(current: number, goal: number, amount: number): number {
  let delta = goal - current;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  return current + delta * amount;
}

function quadHtml(callsign: string, color: string): string {
  return `<span class="sim-drone-body" style="color:${color}" aria-hidden="true"><svg viewBox="0 0 48 48" width="42" height="42"><g class="rotor"><circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 6.5v11M6.5 12h11" stroke="currentColor" stroke-width="1.4"/></g><g class="rotor"><circle cx="36" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M36 6.5v11M30.5 12h11" stroke="currentColor" stroke-width="1.4"/></g><g class="rotor"><circle cx="12" cy="36" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 30.5v11M6.5 36h11" stroke="currentColor" stroke-width="1.4"/></g><g class="rotor"><circle cx="36" cy="36" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M36 30.5v11M30.5 36h11" stroke="currentColor" stroke-width="1.4"/></g><rect x="18" y="18" width="12" height="12" rx="2" fill="currentColor"/><path d="M24 7l4.5 8h-9z" fill="#F8FAFC"/></svg></span><b>${callsign}</b>`;
}

export default function Sim3D({
  snap,
  followId,
  fpv,
  fitArea = false,
  quality = 'normal',
  cameraMode = 'overview',
  autoCamera = true,
  onUserMove,
}: {
  snap: SimSnapshot | null;
  followId: string | null;
  fpv: boolean;
  fitArea?: boolean;
  quality?: 'low' | 'normal' | 'high';
  cameraMode?: 'overview' | 'follow' | 'chase' | 'fault' | 'result';
  autoCamera?: boolean;
  onUserMove?: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markers = useRef<Map<string, maplibregl.Marker>>(new Map());
  const shown = useRef<Map<string, { lat: number; lng: number; heading: number }>>(new Map());
  const target = useRef<Map<string, { lat: number; lng: number; heading: number; failed: boolean; color: string; callsign: string }>>(new Map());
  const [label, setLabel] = useState('3D 지형 불러오는 중');
  const [failed, setFailed] = useState(false);
  const fitted = useRef<string | null>(null);
  const poses = useRef<DronePose[]>([]);
  const poseMeta = useRef<Map<string, { alt: number; failed: boolean; color: string; selected: boolean }>>(new Map());
  const layerRef = useRef<ReturnType<typeof createDroneLayer> | null>(null);
  const userMove = useRef(onUserMove);
  userMove.current = onUserMove;

  useEffect(() => {
    if (!host.current || mapRef.current) return undefined;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) {
      setFailed(true);
      setLabel('이 브라우저는 3D를 지원하지 않습니다. 2D 지도를 사용하세요.');
      return undefined;
    }
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
      container: host.current,
      style: {
        version: 8,
        sources: {
          sat: {
            type: 'raster',
            tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
            tileSize: 256,
            attribution: 'Tiles © Esri',
          },
          dem: {
            type: 'raster-dem',
            tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
            encoding: 'terrarium',
            tileSize: 256,
            maxzoom: 13,
          },
        },
        layers: [{ id: 'sat', type: 'raster', source: 'sat' }],
      },
      center: [127.003, 37.502],
      zoom: 15,
      pitch: 62,
      maxPitch: 80,
      });
    } catch {
      setFailed(true);
      setLabel('3D 지도를 시작하지 못했습니다. 2D 지도를 사용하세요.');
      return undefined;
    }
    mapRef.current = map;
    const markUserMove = () => userMove.current?.();
    map.on('dragstart', markUserMove);
    map.on('zoomstart', (event) => { if (event.originalEvent) markUserMove(); });
    map.on('rotatestart', (event) => { if (event.originalEvent) markUserMove(); });
    map.on('pitchstart', (event) => { if (event.originalEvent) markUserMove(); });
    map.on('load', () => {
      try {
        map.setTerrain({ source: 'dem', exaggeration: 1 });
        setLabel('실제 지형 높이 · Terrarium DEM.');
      } catch {
        setLabel('지형을 불러오지 못해 평평한 가상 지형으로 표시합니다.');
      }
      try {
        map.addSource('openmaptiles', { type: 'vector', url: 'https://tiles.openfreemap.org/planet' });
        map.addLayer({
          id: 'buildings',
          type: 'fill-extrusion',
          source: 'openmaptiles',
          'source-layer': 'building',
          paint: {
            'fill-extrusion-color': '#cbd5e1',
            'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8],
            'fill-extrusion-opacity': 0.42,
          },
        });
        setLabel((current) => `${current} 건물 입체는 OpenFreeMap 벡터 타일입니다.`);
      } catch {
        setLabel((current) => `${current} 건물 타일을 불러오지 못해 건물은 표시하지 않습니다. 모의 건물이 아닙니다.`);
      }
      const layer = createDroneLayer(() => poses.current, quality);
      layer.setMap(map);
      layerRef.current = layer;
      if (!map.getLayer('teams-drones')) map.addLayer(layer);
      map.addSource('footprints', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: 'footprints',
        type: 'fill',
        source: 'footprints',
        paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.18 },
      });
    });
    let frame = 0;
    const tick = () => {
      for (const [id, goal] of target.current) {
        const now = shown.current.get(id) ?? goal;
        const lat = now.lat + (goal.lat - now.lat) * 0.2;
        const lng = now.lng + (goal.lng - now.lng) * 0.2;
        const heading = turnToward(now.heading, goal.heading, 0.16);
        shown.current.set(id, { lat, lng, heading });
        const meta = poseMeta.current.get(id);
        if (meta) {
          const pose = poses.current.find((item) => item.id === id);
          if (pose) {
            pose.lat = lat;
            pose.lng = lng;
            pose.heading = heading;
            pose.alt = meta.alt;
            pose.failed = meta.failed;
            pose.color = meta.color;
            pose.selected = meta.selected;
          }
        }
        const marker = markers.current.get(id);
        if (!marker) continue;
        marker.setLngLat([lng, lat]);
        const body = marker.getElement().querySelector('.sim-drone-body') as HTMLElement | null;
        if (body) {
          body.style.transform = `rotate(${heading}deg)`;
          body.style.color = goal.failed ? '#EF4444' : goal.color;
        }
      }
      mapRef.current?.triggerRepaint();
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    let frames = 0;
    let last = performance.now();
    const measure = (now: number) => {
      frames += 1;
      if (now - last >= 2000) {
        const fps = frames / ((now - last) / 1000);
        if (fps < 40) {
          map.setPixelRatio(1);
          setLabel((current) => `${current} 초당 ${fps.toFixed(0)}프레임이라 화질을 낮췄습니다. 2D 지도를 권합니다.`);
        }
        return;
      }
      window.requestAnimationFrame(measure);
    };
    window.requestAnimationFrame(measure);
    let tileFails = 0;
    map.on('error', () => {
      tileFails += 1;
      if (tileFails >= 4) {
        try {
          map.setStyle({
            version: 8,
            sources: {},
            layers: [{ id: 'local', type: 'background', paint: { 'background-color': '#132033' } }],
          });
          setLabel('외부 지형을 불러오지 못해 로컬 가상 지형을 표시합니다. 실제 지형이 아닙니다.');
        } catch {
          setLabel('지도 일부를 불러오지 못했습니다. 표시 중인 지형은 확인이 필요합니다.');
        }
      } else {
        setLabel((current) => current.includes('가상') ? current : '지도 일부를 불러오지 못했습니다. 표시 중인 지형은 확인이 필요합니다.');
      }
    });
    return () => {
      window.cancelAnimationFrame(frame);
      markers.current.forEach((marker) => marker.remove());
      markers.current.clear();
      shown.current.clear();
      target.current.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !snap) return;
    const live = new Set<string>();
    snap.drones.forEach((drone, index) => {
      live.add(drone.id);
      const failed = drone.lost || drone.fault;
      const color = colorOf(index);
      target.current.set(drone.id, { lat: drone.lat, lng: drone.lng, heading: drone.heading, failed, color, callsign: drone.callsign });
      let marker = markers.current.get(drone.id);
      if (!marker) {
        const el = document.createElement('div');
        el.className = `drone3d${failed ? ' is-failed' : ''}`;
        el.innerHTML = `<b>${drone.callsign}${failed ? ' · 장애' : ''}</b>`;
        marker = new maplibregl.Marker({ element: el }).setLngLat([drone.lng, drone.lat]).addTo(map);
        markers.current.set(drone.id, marker);
        shown.current.set(drone.id, { lat: drone.lat, lng: drone.lng, heading: drone.heading });
      }
      marker.getElement().style.opacity = failed ? '0.7' : '1';
      const slot = index;
      marker.setOffset([(slot - 1) * 18, -Math.min(28, drone.alt * 0.4)]);
    });
    const features = snap.drones.filter((drone) => drone.flying && drone.alt > 8).map((drone) => {
      const d = 0.00018;
      return {
        type: 'Feature' as const,
        properties: {},
        geometry: {
          type: 'Polygon' as const,
          coordinates: [[
            [drone.lng - d, drone.lat - d],
            [drone.lng + d, drone.lat - d],
            [drone.lng + d, drone.lat + d],
            [drone.lng - d, drone.lat + d],
            [drone.lng - d, drone.lat - d],
          ]],
        },
      };
    });
    const source = map.getSource('footprints') as maplibregl.GeoJSONSource | undefined;
    source?.setData({ type: 'FeatureCollection', features });
    for (const [id, marker] of markers.current) {
      if (!live.has(id)) {
        marker.remove();
        markers.current.delete(id);
        target.current.delete(id);
        shown.current.delete(id);
      }
    }
    const fitKey = `${autoCamera}:${cameraMode}`;
    if (autoCamera && fitArea && snap.partitions.length && fitted.current !== fitKey) {
      const bounds = new maplibregl.LngLatBounds();
      snap.partitions.forEach((part) => part.path.forEach((point) => bounds.extend([point.lng, point.lat])));
      if (!bounds.isEmpty()) {
        map.fitBounds(bounds, { padding: { top: 88, bottom: 176, left: 36, right: 36 }, duration: 800, pitch: 52, maxZoom: 16.5 });
        fitted.current = fitKey;
      }
    }
    poses.current = snap.drones.map((drone, index) => {
      const shownPose = shown.current.get(drone.id);
      const failed = drone.lost || drone.fault;
      const color = colorOf(index);
      poseMeta.current.set(drone.id, { alt: drone.alt, failed, color, selected: drone.id === followId });
      return {
        id: drone.id,
        lng: shownPose?.lng ?? drone.lng,
        lat: shownPose?.lat ?? drone.lat,
        alt: drone.alt,
        heading: shownPose?.heading ?? drone.heading,
        color,
        failed,
        selected: drone.id === followId,
      };
    });
    map.triggerRepaint();
    if (!autoCamera) return;
    const follow = snap.drones.find((drone) => drone.id === followId) ?? snap.drones[0];
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = reduce ? 0 : 900;
    if (cameraMode === 'fault' && follow) {
      map.easeTo({ center: [follow.lng, follow.lat], zoom: 16.2, pitch: 58, duration });
    } else if ((cameraMode === 'follow' || cameraMode === 'chase' || fpv) && follow) {
      map.easeTo({
        center: [follow.lng, follow.lat],
        zoom: cameraMode === 'chase' || fpv ? 17 : 16.2,
        pitch: cameraMode === 'chase' || fpv ? 72 : 60,
        bearing: cameraMode === 'chase' || fpv ? follow.heading : map.getBearing(),
        duration,
      });
    } else if (follow && followId) {
      map.easeTo({ center: [follow.lng, follow.lat], zoom: 15.6, pitch: 62, duration });
    }
  }, [snap, followId, fpv, fitArea, cameraMode, autoCamera]);

  return (
    <div className="sim-map-wrap">
      {failed ? <p className="sim-message">3D를 시작하지 못했습니다. 2D 지도로 같은 시뮬레이션을 볼 수 있습니다.</p> : <div ref={host} className="sim-map sim-3d" />}
      <p className="tile-note">{label} · 드론 모양은 화면용 쿼드콥터 도형입니다. 실제 비행 물리 모델이 아닙니다.</p>
    </div>
  );
}
