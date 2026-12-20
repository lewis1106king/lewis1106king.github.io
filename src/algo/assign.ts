import { movedMeters, type LatLng } from '../domain/rules';
import { canReturnHome, energyWh, type AirframeSpec } from './energy';
import { centroid } from './geo';

export type AssignPolicy = 'nearest' | 'weighted';

export type AssignDrone = {
  id: string;
  lat: number | null;
  lng: number | null;
  battery: number | null;
  speedMps: number;
  linkQuality: number;
  fault: boolean;
  lost: boolean;
  missionProgress: number;
  spec: AirframeSpec;
  home: LatLng | null;
};

export type AssignTask = {
  id: string;
  path: LatLng[];
  priority: number;
  remainingM: number;
};

export type ScoreBreakdown = {
  droneId: string;
  blocked: string | null;
  distanceM: number;
  etaS: number;
  battery: number;
  energyWh: number;
  progress: number;
  performance: number;
  link: number;
  fault: number;
  priority: number;
  rthSafe: boolean;
  score: number;
  reasons: string[];
};

export type AssignResult = {
  taskId: string;
  droneId: string | null;
  policy: AssignPolicy;
  ranking: ScoreBreakdown[];
};

export const ASSIGN_WEIGHTS = {
  distance: 0.18,
  eta: 0.14,
  battery: 0.16,
  energy: 0.12,
  progress: 0.08,
  performance: 0.08,
  link: 0.10,
  fault: 0.08,
  priority: 0.04,
  rth: 0.02,
};

const WEIGHTS = ASSIGN_WEIGHTS;

function originOf(task: AssignTask): LatLng | null {
  return centroid(task.path);
}

function nearestScore(drone: AssignDrone, task: AssignTask): ScoreBreakdown {
  const origin = originOf(task);
  const distance = origin && drone.lat !== null && drone.lng !== null
    ? movedMeters(origin, { lat: drone.lat, lng: drone.lng })
    : Number.POSITIVE_INFINITY;
  const blocked = drone.lost || drone.fault ? '기체 이상 또는 통신 두절' : null;
  return {
    droneId: drone.id,
    blocked,
    distanceM: distance,
    etaS: drone.speedMps > 0 ? distance / drone.speedMps : Number.POSITIVE_INFINITY,
    battery: drone.battery ?? 0,
    energyWh: 0,
    progress: drone.missionProgress,
    performance: drone.speedMps,
    link: drone.linkQuality,
    fault: drone.fault || drone.lost ? 1 : 0,
    priority: task.priority,
    rthSafe: true,
    score: blocked ? Number.POSITIVE_INFINITY : distance,
    reasons: blocked ? [blocked] : [`거리 ${Math.round(distance)}m`],
  };
}

function norm(value: number, max: number): number {
  if (!Number.isFinite(value) || max <= 0) return 1;
  return Math.min(1, Math.max(0, value / max));
}

export function scoreDrone(drone: AssignDrone, task: AssignTask, fleet: AssignDrone[]): ScoreBreakdown {
  const origin = originOf(task);
  const distance = origin && drone.lat !== null && drone.lng !== null
    ? movedMeters(origin, { lat: drone.lat, lng: drone.lng })
    : Number.POSITIVE_INFINITY;
  const speed = Math.max(0.5, drone.speedMps || drone.spec.cruiseMps);
  const eta = distance / speed;
  const battery = drone.battery ?? 70;
  const energy = energyWh(distance + task.remainingM, speed, drone.spec);
  const home = drone.home ?? (drone.lat !== null && drone.lng !== null ? { lat: drone.lat, lng: drone.lng } : origin);
  const homeM = home && drone.lat !== null && drone.lng !== null
    ? movedMeters(home, { lat: drone.lat, lng: drone.lng })
    : distance;
  // Hard block only if the drone cannot reach the task and still return home.
  // Completing the whole leftover survey on one pack is scored, not blocked.
  const rthSafe = canReturnHome({
    batteryPct: battery,
    distanceHomeM: homeM,
    remainingMissionM: distance,
    spec: drone.spec,
    speedMps: speed,
  });
  const reasons: string[] = [];
  let blocked: string | null = null;
  if (drone.lost) blocked = '통신 두절';
  else if (drone.fault) blocked = '기체 이상';
  else if (drone.battery !== null && drone.battery < 18) blocked = '배터리 부족';
  else if (!rthSafe) blocked = '안전 복귀 불가';
  else if (drone.linkQuality < 0.2) blocked = '통신 품질 부족';
  if (blocked) reasons.push(blocked);

  const maxDist = Math.max(1, ...fleet.map((item) => {
    if (!origin || item.lat === null || item.lng === null) return 1;
    return movedMeters(origin, { lat: item.lat, lng: item.lng });
  }));
  const maxEta = Math.max(1, maxDist / 4);
  const maxEnergy = Math.max(1, ...fleet.map((item) => energyWh(maxDist + task.remainingM, item.spec.cruiseMps, item.spec)));
  const score = blocked ? Number.POSITIVE_INFINITY : (
    WEIGHTS.distance * norm(distance, maxDist)
    + WEIGHTS.eta * norm(eta, maxEta)
    + WEIGHTS.battery * (1 - battery / 100)
    + WEIGHTS.energy * norm(energy, maxEnergy)
    + WEIGHTS.progress * drone.missionProgress
    + WEIGHTS.performance * (1 - speed / Math.max(speed, drone.spec.maxMps))
    + WEIGHTS.link * (1 - drone.linkQuality)
    + WEIGHTS.fault * (drone.fault ? 1 : 0)
    + WEIGHTS.priority * (1 - Math.min(1, task.priority))
    + WEIGHTS.rth * (rthSafe ? 0 : 1)
  );
  if (!blocked) {
    reasons.push(`거리 ${Math.round(distance)}m`);
    reasons.push(`도착 ${Math.round(eta)}초`);
    reasons.push(`배터리 ${Math.round(battery)}%`);
    reasons.push(`예상 전력 ${energy.toFixed(1)}Wh`);
    reasons.push(`통신 ${(drone.linkQuality * 100).toFixed(0)}%`);
    reasons.push(rthSafe ? '복귀 가능' : '복귀 여유 부족');
  }
  return {
    droneId: drone.id,
    blocked,
    distanceM: distance,
    etaS: eta,
    battery,
    energyWh: energy,
    progress: drone.missionProgress,
    performance: speed,
    link: drone.linkQuality,
    fault: drone.fault || drone.lost ? 1 : 0,
    priority: task.priority,
    rthSafe,
    score,
    reasons,
  };
}

export function assignTask(task: AssignTask, drones: AssignDrone[], policy: AssignPolicy): AssignResult {
  const ranking = drones
    .map((drone) => policy === 'nearest' ? nearestScore(drone, task) : scoreDrone(drone, task, drones))
    .sort((left, right) => {
      if (left.score !== right.score) return left.score - right.score;
      return left.droneId.localeCompare(right.droneId);
    });
  const winner = ranking.find((item) => !item.blocked && Number.isFinite(item.score)) ?? null;
  return { taskId: task.id, droneId: winner?.droneId ?? null, policy, ranking };
}

export function assignMany(tasks: AssignTask[], drones: AssignDrone[], policy: AssignPolicy): AssignResult[] {
  const load = new Map(drones.map((drone) => [drone.id, 0]));
  const results: AssignResult[] = [];
  const ordered = [...tasks].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  for (const task of ordered) {
    const adjusted = drones.map((drone) => ({
      ...drone,
      missionProgress: Math.min(1, drone.missionProgress + (load.get(drone.id) ?? 0) * 0.15),
    }));
    const result = assignTask(task, adjusted, policy);
    if (result.droneId) load.set(result.droneId, (load.get(result.droneId) ?? 0) + 1);
    results.push(result);
  }
  return results;
}
