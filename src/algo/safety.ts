import { movedMeters, type LatLng } from '../domain/rules';
import { pointInPolygon } from './geo';

export type SafetyLevel = 'info' | 'caution' | 'warning' | 'critical';

export type SafetyAlert = {
  id: string;
  level: SafetyLevel;
  kind: 'collision' | 'battery' | 'comms' | 'gps' | 'geofence' | 'nfz' | 'rth';
  droneId: string | null;
  message: string;
};

export type SafetyDrone = {
  id: string;
  lat: number | null;
  lng: number | null;
  alt: number | null;
  battery: number | null;
  accuracy: number | null;
  lastHeardMs: number;
  lost: boolean;
  speed?: number | null;
  flying?: boolean;
};

export type Fence = {
  keepIn: LatLng[] | null;
  searchArea?: LatLng[] | null;
  noFly: LatLng[][];
};

export function collisionAlerts(drones: SafetyDrone[], minSepM = 18, nowMs = Date.now()): SafetyAlert[] {
  const alerts: SafetyAlert[] = [];
  for (let i = 0; i < drones.length; i += 1) {
    for (let j = i + 1; j < drones.length; j += 1) {
      const a = drones[i];
      const b = drones[j];
      if (a.lat === null || a.lng === null || b.lat === null || b.lng === null) continue;
      const gap = movedMeters({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng });
      const altGap = Math.abs((a.alt ?? 0) - (b.alt ?? 0));
      const moving = Boolean(a.flying || b.flying || (a.speed ?? 0) > 0.4 || (b.speed ?? 0) > 0.4);
      if (moving && (a.alt ?? 0) > 5 && (b.alt ?? 0) > 5 && gap < minSepM && altGap < 12) {
        alerts.push({
          id: `col-${a.id}-${b.id}`,
          level: gap < minSepM / 2 ? 'critical' : 'warning',
          kind: 'collision',
          droneId: a.id,
          message: `${a.id}와 ${b.id} 간격 ${Math.round(gap)}m. 충돌 위험.`,
        });
      }
    }
  }
  return alerts;
}

export function droneAlerts(drone: SafetyDrone, fence: Fence, nowMs: number, staleMs: number, batteryWarn: number): SafetyAlert[] {
  const alerts: SafetyAlert[] = [];
  const heardBefore = drone.lastHeardMs > 0;
  if (drone.lost || (heardBefore && nowMs - drone.lastHeardMs > staleMs) || (Boolean(drone.flying) && nowMs - drone.lastHeardMs > staleMs)) {
    alerts.push({
      id: `comms-${drone.id}`,
      level: 'critical',
      kind: 'comms',
      droneId: drone.id,
      message: `${drone.id} 통신 두절 또는 응답 없음.`,
    });
  }
  if (drone.battery !== null && drone.battery <= batteryWarn) {
    alerts.push({
      id: `bat-${drone.id}`,
      level: drone.battery <= 15 ? 'critical' : 'caution',
      kind: 'battery',
      droneId: drone.id,
      message: `${drone.id} 배터리 ${Math.round(drone.battery)}%.`,
    });
  }
  if (drone.accuracy !== null && drone.accuracy > 25) {
    alerts.push({
      id: `gps-${drone.id}`,
      level: 'warning',
      kind: 'gps',
      droneId: drone.id,
      message: `${drone.id} GPS 오차 ${Math.round(drone.accuracy)}m.`,
    });
  }
  if (drone.lat !== null && drone.lng !== null) {
    const here = { lat: drone.lat, lng: drone.lng };
    if (fence.keepIn && fence.keepIn.length >= 3 && (drone.alt ?? 0) > 5 && drone.flying && !pointInPolygon(fence.keepIn, here)) {
      alerts.push({
        id: `fence-${drone.id}`,
        level: 'critical',
        kind: 'geofence',
        droneId: drone.id,
        message: `${drone.id} 비행 제한 경계 이탈.`,
      });
    }
    if (fence.searchArea && fence.searchArea.length >= 3 && (drone.alt ?? 0) > 5 && drone.flying && !pointInPolygon(fence.searchArea, here)) {
      alerts.push({
        id: `search-${drone.id}`,
        level: 'caution',
        kind: 'geofence',
        droneId: drone.id,
        message: `${drone.id} 수색 구역 밖에 있습니다. 제한 구역 경보와는 다릅니다.`,
      });
    }
    fence.noFly.forEach((zone, index) => {
      if (zone.length >= 3 && pointInPolygon(zone, here)) {
        alerts.push({
          id: `nfz-${drone.id}-${index}`,
          level: 'critical',
          kind: 'nfz',
          droneId: drone.id,
          message: `${drone.id} 비행 제한 구역 진입.`,
        });
      }
    });
  }
  return alerts;
}

export function collectAlerts(
  drones: SafetyDrone[],
  fence: Fence,
  nowMs: number,
  staleMs = 12_000,
  batteryWarn = 25,
): SafetyAlert[] {
  const raw = [
    ...collisionAlerts(drones, 18, nowMs),
    ...drones.flatMap((drone) => droneAlerts(drone, fence, nowMs, staleMs, batteryWarn)),
  ];
  const seen = new Set<string>();
  return raw.filter((alert) => {
    const key = `${alert.kind}:${alert.droneId}:${alert.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
