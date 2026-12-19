import type { AssignPolicy } from '../algo/assign';
import { defaultConfig, SearchSim, type SimConfig } from './engine';
import { mean, metricsOf, stdev, type RunMetrics } from './metrics';

export const BENCH_SEED = 20261219;
export const BENCH_SEEDS = [20261219, 20261220, 20261221, 7, 99] as const;
export const BENCH_COUNTS = [1, 3, 5, 10] as const;
export const BENCH_FAULTS = ['lost', 'battery', 'fault'] as const;

export type BenchRow = {
  droneCount: number;
  nearest: RunMetrics;
  weighted: RunMetrics;
};

export type AggregateRow = {
  droneCount: number;
  policy: AssignPolicy;
  failKind: string;
  n: number;
  completionMean: number;
  completionStd: number;
  overlapMean: number;
  overlapStd: number;
  timeMean: number;
  timeStd: number;
  successRate: number;
  successTimeMean: number | null;
  successTimeStd: number | null;
  failTimeMean: number | null;
  timeoutCount: number;
  photoCompleteCount: number;
};

export type BenchReport = {
  seed: number;
  seeds: number[];
  generatedAt: string;
  command: string;
  failAtS: number;
  failKind: 'lost';
  rows: BenchRow[];
  aggregates: AggregateRow[];
  successRule: string;
  overlapNote: string;
};

function startBatteries(count: number): number[] {
  return Array.from({ length: count }, (_, index) => 92 - index * 2);
}

export function scenario(
  droneCount: number,
  policy: AssignPolicy,
  seed = BENCH_SEED,
  failKind: 'lost' | 'battery' | 'fault' = 'lost',
): SimConfig {
  return defaultConfig({
    seed,
    droneCount,
    policy,
    failAtS: 80,
    failDroneIndex: 0,
    failKind,
    gpsNoiseM: 1.5,
    commsDelayMs: 200,
    maxTimeS: 1200,
    dt: 0.5,
    batteries: startBatteries(droneCount),
  });
}

export function runOne(
  droneCount: number,
  policy: AssignPolicy,
  seed = BENCH_SEED,
  failKind: 'lost' | 'battery' | 'fault' = 'lost',
): RunMetrics {
  const config = scenario(droneCount, policy, seed, failKind);
  const sim = new SearchSim(config);
  const start = sim.drones.map((drone) => drone.battery);
  const snapshot = sim.run();
  return metricsOf(snapshot, policy, droneCount, seed, start, config.maxTimeS, failKind);
}

function aggregate(runs: RunMetrics[], droneCount: number, policy: AssignPolicy, failKind: string): AggregateRow {
  const completion = runs.map((run) => run.completion);
  const overlap = runs.map((run) => run.overlapRatio);
  const time = runs.map((run) => run.searchTimeS);
  const successTimes = runs.filter((run) => run.success).map((run) => run.searchTimeS);
  const failTimes = runs.filter((run) => !run.success).map((run) => run.searchTimeS);
  return {
    droneCount,
    policy,
    failKind,
    n: runs.length,
    completionMean: mean(completion),
    completionStd: stdev(completion),
    overlapMean: mean(overlap),
    overlapStd: stdev(overlap),
    timeMean: mean(time),
    timeStd: stdev(time),
    successRate: runs.filter((run) => run.success).length / Math.max(1, runs.length),
    successTimeMean: successTimes.length ? mean(successTimes) : null,
    successTimeStd: successTimes.length ? stdev(successTimes) : null,
    failTimeMean: failTimes.length ? mean(failTimes) : null,
    timeoutCount: runs.filter((run) => run.outcome === 'timeout').length,
    photoCompleteCount: runs.filter((run) => run.outcome === 'photo_complete').length,
  };
}

export function runBenchmark(seed = BENCH_SEED): BenchReport {
  const rows = BENCH_COUNTS.map((droneCount) => ({
    droneCount,
    nearest: runOne(droneCount, 'nearest', seed, 'lost'),
    weighted: runOne(droneCount, 'weighted', seed, 'lost'),
  }));
  const aggregates: AggregateRow[] = [];
  for (const failKind of BENCH_FAULTS) {
    for (const droneCount of BENCH_COUNTS) {
      for (const policy of ['nearest', 'weighted'] as const) {
        const runs = BENCH_SEEDS.map((item) => runOne(droneCount, policy, item, failKind));
        aggregates.push(aggregate(runs, droneCount, policy, failKind));
      }
    }
  }
  return {
    seed,
    seeds: [...BENCH_SEEDS],
    generatedAt: new Date().toISOString(),
    command: 'pnpm bench',
    failAtS: 80,
    failKind: 'lost',
    rows,
    aggregates,
    successRule: '촬영 완료율 99.9% 이상이고 1200초 제한에 걸리지 않은 경우만 성공. 92.9%나 시간 초과는 성공이 아니다.',
    overlapNote: '중복은 서로 다른 기체가 같은 격자를 본 비율이다. 분할 폭이 카메라 화각보다 좁아지지 않게 막았고, 남는 기체는 처음 구역을 받지 않는다. 이웃 경로의 화각이 경계에서 겹치고, 재배정 기체가 다른 구역을 지나면 중복이 다시 늘어난다.',
  };
}
