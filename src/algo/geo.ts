import { movedMeters, type LatLng } from '../domain/rules';

export type XY = { x: number; y: number };

export function metersPerDeg(lat: number): { lat: number; lng: number } {
  return { lat: 111_320, lng: 111_320 * Math.cos((lat * Math.PI) / 180) || 1 };
}

export function toXY(origin: LatLng, point: LatLng): XY {
  const scale = metersPerDeg(origin.lat);
  return {
    x: (point.lng - origin.lng) * scale.lng,
    y: (point.lat - origin.lat) * scale.lat,
  };
}

export function fromXY(origin: LatLng, point: XY): LatLng {
  const scale = metersPerDeg(origin.lat);
  return {
    lat: origin.lat + point.y / scale.lat,
    lng: origin.lng + point.x / scale.lng,
  };
}

export function ringAreaM2(path: LatLng[]): number {
  if (path.length < 3) return 0;
  const origin = path[0];
  const xy = path.map((point) => toXY(origin, point));
  let sum = 0;
  for (let index = 0; index < xy.length; index += 1) {
    const next = xy[(index + 1) % xy.length];
    sum += xy[index].x * next.y - next.x * xy[index].y;
  }
  return Math.abs(sum) / 2;
}

export function ringLengthM(path: LatLng[], closed = false): number {
  if (path.length < 2) return 0;
  let total = 0;
  for (let index = 1; index < path.length; index += 1) total += movedMeters(path[index - 1], path[index]);
  if (closed) total += movedMeters(path[path.length - 1], path[0]);
  return total;
}

export function centroid(path: LatLng[]): LatLng | null {
  if (!path.length) return null;
  return {
    lat: path.reduce((sum, point) => sum + point.lat, 0) / path.length,
    lng: path.reduce((sum, point) => sum + point.lng, 0) / path.length,
  };
}

export function boundsOf(path: LatLng[]): { south: number; north: number; west: number; east: number } | null {
  if (!path.length) return null;
  return {
    south: Math.min(...path.map((point) => point.lat)),
    north: Math.max(...path.map((point) => point.lat)),
    west: Math.min(...path.map((point) => point.lng)),
    east: Math.max(...path.map((point) => point.lng)),
  };
}

export function pointInPolygon(path: LatLng[], point: LatLng): boolean {
  if (path.length < 3) return false;
  let hit = false;
  for (let index = 0, previous = path.length - 1; index < path.length; previous = index, index += 1) {
    const a = path[index];
    const b = path[previous];
    const crosses = (a.lng > point.lng) !== (b.lng > point.lng)
      && point.lat < ((b.lat - a.lat) * (point.lng - a.lng)) / ((b.lng - a.lng) || 1e-12) + a.lat;
    if (crosses) hit = !hit;
  }
  return hit;
}

export function pathLengthM(path: LatLng[]): number {
  return ringLengthM(path, false);
}

export function offsetPoint(from: LatLng, headingDeg: number, meters: number): LatLng {
  const rad = (headingDeg * Math.PI) / 180;
  const scale = metersPerDeg(from.lat);
  return {
    lat: from.lat + (Math.cos(rad) * meters) / scale.lat,
    lng: from.lng + (Math.sin(rad) * meters) / scale.lng,
  };
}

export function headingDeg(from: LatLng, to: LatLng): number {
  const y = Math.sin(((to.lng - from.lng) * Math.PI) / 180) * Math.cos((to.lat * Math.PI) / 180);
  const x = Math.cos((from.lat * Math.PI) / 180) * Math.sin((to.lat * Math.PI) / 180)
    - Math.sin((from.lat * Math.PI) / 180) * Math.cos((to.lat * Math.PI) / 180) * Math.cos(((to.lng - from.lng) * Math.PI) / 180);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function lerp(from: LatLng, to: LatLng, t: number): LatLng {
  return { lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
