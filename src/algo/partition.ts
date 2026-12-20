import type { LatLng } from '../domain/rules';
import { boundsOf, centroid, pointInPolygon, ringAreaM2, toXY } from './geo';

export type Partition = {
  id: string;
  index: number;
  path: LatLng[];
  areaM2: number;
  center: LatLng;
};

function clipHalfPlane(path: LatLng[], keep: (point: LatLng) => boolean, intersect: (a: LatLng, b: LatLng) => LatLng): LatLng[] {
  if (path.length < 3) return [];
  const out: LatLng[] = [];
  for (let index = 0; index < path.length; index += 1) {
    const current = path[index];
    const previous = path[(index + path.length - 1) % path.length];
    const currentIn = keep(current);
    const previousIn = keep(previous);
    if (currentIn) {
      if (!previousIn) out.push(intersect(previous, current));
      out.push(current);
    } else if (previousIn) {
      out.push(intersect(previous, current));
    }
  }
  return out.filter((point, index, list) => {
    const next = list[(index + 1) % list.length];
    return Math.abs(point.lat - next.lat) > 1e-10 || Math.abs(point.lng - next.lng) > 1e-10;
  });
}

function lerpEdge(a: LatLng, b: LatLng, t: number): LatLng {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

function clipVertical(path: LatLng[], west: number, east: number): LatLng[] {
  const afterWest = clipHalfPlane(
    path,
    (point) => point.lng >= west - 1e-12,
    (a, b) => lerpEdge(a, b, (west - a.lng) / ((b.lng - a.lng) || 1e-12)),
  );
  return clipHalfPlane(
    afterWest,
    (point) => point.lng <= east + 1e-12,
    (a, b) => lerpEdge(a, b, (east - a.lng) / ((b.lng - a.lng) || 1e-12)),
  );
}

function clipHorizontal(path: LatLng[], south: number, north: number): LatLng[] {
  const afterSouth = clipHalfPlane(
    path,
    (point) => point.lat >= south - 1e-12,
    (a, b) => lerpEdge(a, b, (south - a.lat) / ((b.lat - a.lat) || 1e-12)),
  );
  return clipHalfPlane(
    afterSouth,
    (point) => point.lat <= north + 1e-12,
    (a, b) => lerpEdge(a, b, (north - a.lat) / ((b.lat - a.lat) || 1e-12)),
  );
}

/** Split a polygon into N strips along the longer axis. Empty clips are dropped. */
export function partitionPolygon(path: LatLng[], parts: number, minStripM = 0): Partition[] {
  let count = Math.max(1, Math.min(16, Math.floor(parts)));
  if (path.length < 3) return [];
  if (count === 1) {
    const center = centroid(path);
    if (!center) return [];
    return [{ id: 'p0', index: 0, path, areaM2: ringAreaM2(path), center }];
  }
  const box = boundsOf(path);
  if (!box) return [];
  const origin = { lat: box.south, lng: box.west };
  const width = toXY(origin, { lat: box.south, lng: box.east }).x;
  const height = toXY(origin, { lat: box.north, lng: box.west }).y;
  const vertical = width >= height;
  const spanM = vertical ? width : height;
  if (minStripM > 0) count = Math.max(1, Math.min(count, Math.floor(spanM / minStripM) || 1));
  if (count === 1) {
    const only = centroid(path);
    if (!only) return [];
    return [{ id: 'p0', index: 0, path, areaM2: ringAreaM2(path), center: only }];
  }
  const partitions: Partition[] = [];
  for (let index = 0; index < count; index += 1) {
    const clipped = vertical
      ? clipVertical(path, box.west + ((box.east - box.west) * index) / count, box.west + ((box.east - box.west) * (index + 1)) / count)
      : clipHorizontal(path, box.south + ((box.north - box.south) * index) / count, box.south + ((box.north - box.south) * (index + 1)) / count);
    if (clipped.length < 3) continue;
    const area = ringAreaM2(clipped);
    if (area < 20) continue;
    const center = centroid(clipped);
    if (!center || !pointInPolygon(path, center) && area < 80) continue;
    partitions.push({
      id: `p${partitions.length}`,
      index: partitions.length,
      path: clipped,
      areaM2: area,
      center: center ?? clipped[0],
    });
  }
  return partitions.length ? partitions : partitionPolygon(path, 1);
}
