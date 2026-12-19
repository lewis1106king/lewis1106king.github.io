import { movedMeters, type LatLng } from '../domain/rules';
import { pointInPolygon } from './geo';

export type SafetyLevel = 'ok' | 'warn' | 'block';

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
};

export type Fence = {
  keepIn: LatLng[] | null;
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
      if (gap < minSepM && altGap < 12) {
        alerts.push({
          id: `col-${a.id}-${b.id}-${nowMs}`,
          level: gap < minSepM / 2 ? 'block' : 'warn',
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
  if (drone.lost || nowMs - drone.lastHeardMs > staleMs) {
    alerts.push({
      id: `comms-${drone.id}`,
      level: 'block',
      kind: 'comms',
      droneId: drone.id,
      message: `${drone.id} 통신 두절 또는 응답 없음.`,
    });
  }
  if (drone.battery !== null && drone.battery <= batteryWarn) {
    alerts.push({
      id: `bat-${drone.id}`,
      level: drone.battery <= 15 ? 'block' : 'warn',
      kind: 'battery',
      droneId: drone.id,
      message: `${drone.id} 배터리 ${Math.round(drone.battery)}%.`,
    });
  }
  if (drone.accuracy !== null && drone.accuracy > 25) {
    alerts.push({
      id: `gps-${drone.id}`,
      level: 'warn',
      kind: 'gps',
      droneId: drone.id,
      message: `${drone.id} GPS 오차 ${Math.round(drone.accuracy)}m.`,
    });
  }
  if (drone.lat !== null && drone.lng !== null) {
    const here = { lat: drone.lat, lng: drone.lng };
    if (fence.keepIn && fence.keepIn.length >= 3 && (drone.alt ?? 0) > 5 && !pointInPolygon(fence.keepIn, here)) {
      alerts.push({
        id: `fence-${drone.id}`,
        level: 'block',
        kind: 'geofence',
        droneId: drone.id,
        message: `${drone.id} 지오펜스 이탈.`,
      });
    }
    fence.noFly.forEach((zone, index) => {
      if (zone.length >= 3 && pointInPolygon(zone, here)) {
        alerts.push({
          id: `nfz-${drone.id}-${index}`,
          level: 'block',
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
  return [
    ...collisionAlerts(drones, 18, nowMs),
    ...drones.flatMap((drone) => droneAlerts(drone, fence, nowMs, staleMs, batteryWarn)),
  ];
}
