import type { AssignPolicy } from '../algo/assign';
import type { SimSnapshot } from './engine';


export type MissionOutcome = 'photo_complete' | 'timeout' | 'stalled' | 'incomplete';

export type RunMetrics = {
  policy: AssignPolicy;
  droneCount: number;
  seed: number;
  failKind: string | null;
  searchTimeS: number;
  completion: number;
  searchConfirm: number;
  overlapRatio: number;
  distanceByDroneM: number[];
  batteryUsedPct: number[];
  detectS: number | null;
  reassignS: number | null;
  recoverS: number | null;
  outcome: MissionOutcome;
  success: boolean;
  timedOut: boolean;
};

export function metricsOf(
  snapshot: SimSnapshot,
  policy: AssignPolicy,
  droneCount: number,
  seed: number,
  startBattery: number[],
  maxTimeS: number,
  failKind: string | null = null,
): RunMetrics {
  const visited = snapshot.cells.filter((cell) => cell.visits > 0).length;
  const overlap = snapshot.cells.filter((cell) => (cell.seenBy?.length ?? 0) > 1).length;
  const completion = snapshot.progress.photo;
  const detectS = snapshot.detectAt;
  const reassignS = snapshot.detectAt !== null && snapshot.reassignAt !== null
    ? Math.max(0, snapshot.reassignAt - snapshot.detectAt)
    : null;
  const recoverS = snapshot.reassignAt !== null && snapshot.recoverAt !== null
    ? Math.max(0, snapshot.recoverAt - snapshot.reassignAt)
    : null;
  const timedOut = snapshot.t >= maxTimeS - 1e-6;
  const photoComplete = completion >= 0.999;
  const flying = snapshot.drones.some((drone) => drone.flying && !drone.lost && !drone.fault);
  let outcome: MissionOutcome = 'incomplete';
  if (photoComplete) outcome = 'photo_complete';
  else if (timedOut) outcome = 'timeout';
  else if (!flying) outcome = 'stalled';
  return {
    policy,
    droneCount,
    seed,
    failKind,
    searchTimeS: snapshot.t,
    completion,
    searchConfirm: snapshot.progress.search,
    overlapRatio: visited ? overlap / visited : 0,
    distanceByDroneM: snapshot.drones.map((drone) => drone.distanceM),
    batteryUsedPct: snapshot.drones.map((drone, index) => Math.max(0, (startBattery[index] ?? 90) - drone.battery)),
    detectS,
    reassignS,
    recoverS,
    outcome,
    timedOut,
    // 성공은 촬영 완료율이 사실상 100%이고 시간 제한 안에 끝난 경우만 인정한다.
    success: photoComplete && !timedOut,
  };
}

export function mean(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function stdev(values: number[]): number {
  if (values.length < 2) return 0;
  const avg = mean(values);
  const variance = values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}