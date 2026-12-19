import type { AssignPolicy } from '../algo/assign';
import type { SimSnapshot } from './engine';

export type RunMetrics = {
  policy: AssignPolicy;
  droneCount: number;
  seed: number;
  searchTimeS: number;
  completion: number;
  overlapRatio: number;
  distanceByDroneM: number[];
  batteryUsedPct: number[];
  detectS: number | null;
  reassignS: number | null;
  recoverS: number | null;
  success: boolean;
};

export function metricsOf(
  snapshot: SimSnapshot,
  policy: AssignPolicy,
  droneCount: number,
  seed: number,
  startBattery: number[],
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
  return {
    policy,
    droneCount,
    seed,
    searchTimeS: snapshot.t,
    completion,
    overlapRatio: visited ? overlap / visited : 0,
    distanceByDroneM: snapshot.drones.map((drone) => drone.distanceM),
    batteryUsedPct: snapshot.drones.map((drone, index) => Math.max(0, (startBattery[index] ?? 90) - drone.battery)),
    detectS,
    reassignS,
    recoverS,
    success: completion >= 0.85,
  };
}
