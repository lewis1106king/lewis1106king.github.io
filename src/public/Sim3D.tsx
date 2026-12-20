import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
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
        setLabel('실제 지형 높이 · Terrarium DEM. 건물은 이 지도에 없습니다.');
      } catch {
        setLabel('지형을 불러오지 못해 평평한 가상 지형으로 표시합니다.');
      }
    });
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
        marker = new maplibregl.Marker({ element: el }).setLngLat([drone.lng, drone.lat]).addTo(map);
        markers.current.set(drone.id, marker);
      } else {
        marker.setLngLat([drone.lng, drone.lat]);
      }
      const blade = marker.getElement().querySelector('i');
      if (blade) blade.style.transform = `rotate(${drone.heading}deg)`;
      marker.getElement().style.opacity = drone.lost || drone.fault ? '0.45' : '1';
    });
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
        duration: 280,
      });
    }
  }, [snap, followId, fpv]);

  return (
    <div className="sim-map-wrap">
      <div ref={host} className="sim-map sim-3d" />
      <p className="tile-note">{label} · 프로펠러 표시는 단순 도형입니다.</p>
    </div>
  );
}
