import { useState } from 'react';
import PublicShell from '../public/PublicShell';
import { defaultConfig, SearchSim } from '../sim/engine';
import { metricsOf } from '../sim/metrics';

type Side = {
  photo: number;
  time: number;
  overlap: number;
  success: boolean;
  reassign: number | null;
  computeMs: number;
  batteries: number[];
};

function run(policy: 'nearest' | 'weighted', seed: number): Side {
  const started = performance.now();
  const sim = new SearchSim(defaultConfig({ policy, seed, droneCount: 3, failAtS: 80, failKind: 'lost', maxTimeS: 900 }));
  const snap = sim.run();
  const metrics = metricsOf(snap, policy, 3, seed, snap.drones.map(() => 90), 900, 'lost');
  return {
    photo: metrics.completion,
    time: metrics.searchTimeS,
    overlap: metrics.overlapRatio,
    success: metrics.success,
    reassign: metrics.reassignS,
    computeMs: performance.now() - started,
    batteries: snap.drones.map((drone) => drone.battery),
  };
}

export default function ComparePage() {
  const [seed, setSeed] = useState(20261219);
  const [left, setLeft] = useState<Side | null>(null);
  const [right, setRight] = useState<Side | null>(null);

  const start = () => {
    setLeft(run('nearest', seed));
    setRight(run('weighted', seed));
  };

  return (
    <PublicShell active="#/bench">
      <main className="plain page-top">
        <h1>알고리즘 비교</h1>
        <p>같은 시드, 같은 구역, 같은 장애로 최근접과 가중치를 각각 끝까지 계산합니다. 결과는 측정값입니다. 성공은 촬영 99.9% 이상이고 제한 시간을 넘기지 않은 경우만입니다.</p>
        <label>시드 <input value={seed} onChange={(event) => setSeed(Number(event.target.value) || 0)} /></label>
        <button type="button" className="btn-solid" onClick={start}>같은 조건으로 비교</button>
        {left && right ? (
          <div className="compare">
            <article>
              <h2>최근접</h2>
              <p>촬영 {(left.photo * 100).toFixed(1)}% · 시간 {left.time.toFixed(1)}초 · 중복 {(left.overlap * 100).toFixed(1)}%</p>
              <p>성공 {left.success ? '예' : '아니오'} · 재배정 {left.reassign === null ? '—' : `${left.reassign.toFixed(1)}초`} · 연산 {left.computeMs.toFixed(0)}ms</p>
              <p>배터리 {left.batteries.map((value) => `${value.toFixed(1)}%`).join(', ')}</p>
            </article>
            <article>
              <h2>가중치</h2>
              <p>촬영 {(right.photo * 100).toFixed(1)}% · 시간 {right.time.toFixed(1)}초 · 중복 {(right.overlap * 100).toFixed(1)}%</p>
              <p>성공 {right.success ? '예' : '아니오'} · 재배정 {right.reassign === null ? '—' : `${right.reassign.toFixed(1)}초`} · 연산 {right.computeMs.toFixed(0)}ms</p>
              <p>배터리 {right.batteries.map((value) => `${value.toFixed(1)}%`).join(', ')}</p>
            </article>
          </div>
        ) : null}
      </main>
    </PublicShell>
  );
}
