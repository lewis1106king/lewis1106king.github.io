import type { AssignPolicy } from '../algo/assign';
import { defaultConfig, SearchSim, type SimConfig } from './engine';
import { metricsOf, type RunMetrics } from './metrics';

export const BENCH_SEED = 20261219;
export const BENCH_COUNTS = [1, 3, 5, 10] as const;

export type BenchRow = {
  droneCount: number;
  nearest: RunMetrics;
  weighted: RunMetrics;
};

export type BenchReport = {
  seed: number;
  generatedAt: string;
  command: string;
  failAtS: number;
  failKind: 'lost';
  rows: BenchRow[];
};

function startBatteries(count: number): number[] {
  return Array.from({ length: count }, (_, index) => 92 - index * 2);
}

export function scenario(droneCount: number, policy: AssignPolicy, seed = BENCH_SEED): SimConfig {
  return defaultConfig({
    seed,
    droneCount,
    policy,
    failAtS: 180,
    failDroneIndex: 0,
    failKind: 'lost',
    gpsNoiseM: 1.5,
    commsDelayMs: 200,
    maxTimeS: 1200,
    dt: 0.5,
    batteries: startBatteries(droneCount),
  });
}

export function runOne(droneCount: number, policy: AssignPolicy, seed = BENCH_SEED): RunMetrics {
  const config = scenario(droneCount, policy, seed);
  const sim = new SearchSim(config);
  const start = sim.drones.map((drone) => drone.battery);
  const snapshot = sim.run();
  return metricsOf(snapshot, policy, droneCount, seed, start);
}

export function runBenchmark(seed = BENCH_SEED): BenchReport {
  const rows = BENCH_COUNTS.map((droneCount) => ({
    droneCount,
    nearest: runOne(droneCount, 'nearest', seed),
    weighted: runOne(droneCount, 'weighted', seed),
  }));
  return {
    seed,
    generatedAt: new Date().toISOString(),
    command: 'pnpm bench',
    failAtS: 180,
    failKind: 'lost',
    rows,
  };
}
