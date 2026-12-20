import type { LatLng } from '../domain/rules';
import { DEFAULT_CAMERA, lineSpacingM, photoIntervalM, type CameraModel } from './camera';
import { boundsOf, headingDeg, pathLengthM, pointInPolygon } from './geo';

export type SurveyPlan = {
  waypoints: LatLng[];
  spacingM: number;
  photoEveryM: number;
  lengthM: number;
  altitudeM: number;
  camera: CameraModel;
};

function scanHits(path: LatLng[], lat: number): number[] {
  const hits: number[] = [];
  for (let index = 0; index < path.length; index += 1) {
    const start = path[index];
    const end = path[(index + 1) % path.length];
    const low = Math.min(start.lat, end.lat);
    const high = Math.max(start.lat, end.lat);
    if (lat <= low || lat > high || start.lat === end.lat) continue;
    const ratio = (lat - start.lat) / (end.lat - start.lat);
    hits.push(start.lng + ratio * (end.lng - start.lng));
  }
  hits.sort((left, right) => left - right);
  return hits.filter((value, index) => index === 0 || Math.abs(value - hits[index - 1]) > 1e-8);
}

function densify(from: LatLng, to: LatLng, stepM: number): LatLng[] {
  const length = pathLengthM([from, to]);
  if (length <= stepM) return [to];
  const steps = Math.max(1, Math.ceil(length / stepM));
  const points: LatLng[] = [];
  for (let index = 1; index <= steps; index += 1) {
    const t = index / steps;
    points.push({ lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t });
  }
  return points;
}

/**
 * Lawnmower coverage using camera FOV, altitude, and overlap.
 * Waypoints stay inside the polygon. No 36-point cap.
 */
export function coveragePath(
  path: LatLng[],
  altitudeM: number,
  camera: CameraModel = DEFAULT_CAMERA,
  maxPoints = 800,
): SurveyPlan {
  const empty: SurveyPlan = {
    waypoints: [],
    spacingM: 0,
    photoEveryM: 0,
    lengthM: 0,
    altitudeM,
    camera,
  };
  if (path.length < 3) return empty;
  const box = boundsOf(path);
  if (!box) return empty;
  const spacing = lineSpacingM(altitudeM, camera);
  const photoEvery = photoIntervalM(altitudeM, camera);
  const dLat = spacing / 111_320;
  const waypoints: LatLng[] = [];
  let flip = false;
  for (let lat = box.south + dLat / 2; lat < box.north - dLat / 8; lat += dLat) {
    const hits = scanHits(path, lat);
    const segment: LatLng[] = [];
    for (let index = 0; index + 1 < hits.length; index += 2) {
      const west = Math.min(hits[index], hits[index + 1]);
      const east = Math.max(hits[index], hits[index + 1]);
      if (east - west < 1e-7) continue;
      const a = { lat, lng: west };
      const b = { lat, lng: east };
      const mid = { lat, lng: (west + east) / 2 };
      if (!pointInPolygon(path, mid) && !pointInPolygon(path, a) && !pointInPolygon(path, b)) continue;
      segment.push(a, b);
    }
    if (!segment.length) continue;
    const ordered = flip ? [...segment].reverse() : segment;
    if (!waypoints.length) waypoints.push(ordered[0]);
    else if (pathLengthM([waypoints[waypoints.length - 1], ordered[0]]) > 0.5) {
      waypoints.push(...densify(waypoints[waypoints.length - 1], ordered[0], photoEvery));
    }
    for (let index = 1; index < ordered.length; index += 1) {
      waypoints.push(...densify(ordered[index - 1], ordered[index], photoEvery));
    }
    flip = !flip;
    if (waypoints.length >= maxPoints) break;
  }
  const clipped = waypoints.slice(0, maxPoints);
  return {
    waypoints: clipped,
    spacingM: spacing,
    photoEveryM: photoEvery,
    lengthM: pathLengthM(clipped),
    altitudeM,
    camera,
  };
}

export function estimateFlight(plan: SurveyPlan, speedMps: number): { distanceM: number; seconds: number } {
  const speed = Math.max(0.5, speedMps);
  return { distanceM: plan.lengthM, seconds: plan.lengthM / speed };
}

export function firstHeading(plan: SurveyPlan): number | null {
  if (plan.waypoints.length < 2) return null;
  return headingDeg(plan.waypoints[0], plan.waypoints[1]);
}
