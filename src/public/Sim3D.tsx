import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

maplibregl.setWorkerUrl(maplibreWorker);
import type { SimSnapshot } from '../sim/engine';

export default function Sim3D({
  snap,
  followId,
  fpv,
}: {
  snap: SimSnapshot | null;
  followId: string | null;
  fpv: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markers = useRef<Map<string, maplibregl.Marker>>(new Map());
  const [label, setLabel] = useState('3D 지형 불러오는 중');

  useEffect(() => {
    if (!host.current || mapRef.current) return undefined;
    const map = new maplibregl.Map({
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
    mapRef.current = map;
    map.on('load', () => {
      try {
        map.setTerrain({ source: 'dem', exaggeration: 1.2 });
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
            'fill-extrusion-opacity': 0.72,
          },
        });
        setLabel((current) => `${current} 건물 입체는 OpenFreeMap 벡터 타일입니다.`);
      } catch {
        setLabel((current) => `${current} 건물 타일을 불러오지 못해 건물은 표시하지 않습니다. 모의 건물이 아닙니다.`);
      }
      map.addSource('footprints', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: 'footprints',
        type: 'fill',
        source: 'footprints',
        paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.18 },
      });
    });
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
    map.on('error', () => {
      setLabel((current) => current.includes('가상') ? current : '지도 일부를 불러오지 못했습니다. 표시 중인 지형은 확인이 필요합니다.');
    });
    return () => {
      markers.current.forEach((marker) => marker.remove());
      markers.current.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !snap) return;
    const live = new Set<string>();
    snap.drones.forEach((drone) => {
      live.add(drone.id);
      let marker = markers.current.get(drone.id);
      if (!marker) {
        const el = document.createElement('div');
        el.className = 'drone3d';
        el.innerHTML = `<i></i><b>${drone.callsign}</b>`;
        el.style.setProperty('--drone', drone.lost || drone.fault ? '#EF4444' : '#7DD3FC');
        marker = new maplibregl.Marker({ element: el }).setLngLat([drone.lng, drone.lat]).addTo(map);
        markers.current.set(drone.id, marker);
      } else {
        marker.setLngLat([drone.lng, drone.lat]);
      }
      const blade = marker.getElement().querySelector('i');
      if (blade) blade.style.transform = `rotate(${drone.heading}deg)`;
      marker.getElement().style.opacity = drone.lost || drone.fault ? '0.45' : '1';
      marker.getElement().style.setProperty('--drone', drone.lost || drone.fault ? '#EF4444' : '#7DD3FC');
      marker.getElement().style.filter = drone.lost || drone.fault ? 'hue-rotate(-40deg)' : 'none';
      const slot = snap.drones.findIndex((item) => item.id === drone.id);
      marker.setOffset([(slot - 1) * 22, -Math.min(28, drone.alt * 0.4)]);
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
      }
    }
    const target = snap.drones.find((drone) => drone.id === followId) ?? snap.drones[0];
    if (target && (followId || fpv)) {
      map.easeTo({
        center: [target.lng, target.lat],
        zoom: fpv ? 17.2 : 15.6,
        pitch: fpv ? 78 : 62,
        bearing: fpv ? target.heading : map.getBearing(),
        duration: 700,
      });
    }
  }, [snap, followId, fpv]);

  return (
    <div className="sim-map-wrap">
      <div ref={host} className="sim-map sim-3d" />
      <p className="tile-note">{label} · 드론은 이 화면용으로 그린 쿼드콥터 도형이며 프로펠러가 회전합니다.</p>
    </div>
  );
}
