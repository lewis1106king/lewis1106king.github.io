import { useEffect, useRef, useState } from 'react';
import PublicShell from '../public/PublicShell';
import SimMap from '../public/SimMap';
import { defaultConfig, SearchSim, type SimSnapshot } from '../sim/engine';
import { metricsOf } from '../sim/metrics';

function overlapOf(snap: SimSnapshot): number {
  const visited = snap.cells.filter((cell) => cell.visits > 0).length;
  const overlap = snap.cells.filter((cell) => (cell.seenBy?.length ?? 0) > 1).length;
  return visited ? overlap / visited : 0;
}

function unsearchedOf(snap: SimSnapshot): number {
  if (!snap.cells.length) return 0;
  return snap.cells.filter((cell) => cell.state === 'unsearched').length / snap.cells.length;
}

export default function ComparePage() {
  const [seed, setSeed] = useState(20261219);
  const [running, setRunning] = useState(false);
  const [left, setLeft] = useState<SimSnapshot | null>(null);
  const [right, setRight] = useState<SimSnapshot | null>(null);
  const [compute, setCompute] = useState({ left: 0, right: 0 });
  const leftRef = useRef<SearchSim | null>(null);
  const rightRef = useRef<SearchSim | null>(null);
  const home = defaultConfig().home;

  const prepare = () => {
    const shared = { seed, droneCount: 3, failAtS: 40, failKind: 'lost' as const, windMps: 1, rain: 0.1, batteries: [90, 88, 86] };
    leftRef.current = new SearchSim(defaultConfig({ ...shared, policy: 'weighted', reassignEnabled: false }));
    rightRef.current = new SearchSim(defaultConfig({ ...shared, policy: 'weighted', reassignEnabled: true }));
    setLeft(leftRef.current.snapshot());
    setRight(rightRef.current.snapshot());
    setCompute({ left: 0, right: 0 });
  };

  useEffect(() => { prepare(); }, [seed]);

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      const a = leftRef.current;
      const b = rightRef.current;
      if (!a || !b) return;
      const t0 = performance.now();
      for (let i = 0; i < 6; i += 1) a.step();
      const leftMs = performance.now() - t0;
      const t1 = performance.now();
      for (let i = 0; i < 6; i += 1) b.step();
      const rightMs = performance.now() - t1;
      const leftSnap = a.snapshot();
      const rightSnap = b.snapshot();
      setLeft(leftSnap);
      setRight(rightSnap);
      setCompute({ left: leftMs, right: rightMs });
      if (leftSnap.done && rightSnap.done) setRunning(false);
    }, 160);
    return () => window.clearInterval(timer);
  }, [running]);

  const panel = (title: string, snap: SimSnapshot | null, policy: 'nearest' | 'weighted', ms: number) => {
    if (!snap) return null;
    const metrics = metricsOf(snap, policy, snap.drones.length, seed, snap.drones.map(() => 90), 900, 'lost');
    return (
      <article className="compare-pane">
        <h2>{title}</h2>
        <div className="compare-map">
          <SimMap snap={snap} satellite home={home} faultAt={snap.drones.find((drone) => drone.lost) ?? null} camera={snap.drones.some((drone) => drone.lost) && snap.reassignAt === null ? 'fault' : 'area'} />
          <p className="compare-hud">촬영 완료율 {(snap.progress.photo * 100).toFixed(1)}% · {snap.t.toFixed(1)}초</p>
        </div>
        <p>미수색 {(unsearchedOf(snap) * 100).toFixed(1)}% · 중복 {(overlapOf(snap) * 100).toFixed(1)}%</p>
        <p>시뮬 {snap.t.toFixed(1)}초 · 재배정 {metrics.reassignS === null ? '—' : `${metrics.reassignS.toFixed(1)}초`} · 이번 연산 {ms.toFixed(1)}ms</p>
        <p>배터리 {snap.drones.map((drone) => `${drone.callsign} ${drone.battery.toFixed(0)}%`).join(' · ')}</p>
        <p>성공 여부 {snap.done ? (metrics.success ? '성공' : '실패') : '진행 중'}</p>
      </article>
    );
  };

  return (
    <PublicShell active="#/bench" dark>
      <main className="sim-page">
        <h1>알고리즘 비교</h1>
        <p>같은 조건에서 재배정 없는 단순 비교 모델과 TEAM S 재배정을 나란히 봅니다. 모든 기존 드론이 재배정을 하지 않는다는 뜻은 아닙니다. 성공은 촬영 99.9% 이상입니다.</p>
        <label>시드 <input value={seed} onChange={(event) => setSeed(Number(event.target.value) || 0)} /></label>
        <div className="sim-controls">
          <button type="button" onClick={() => { prepare(); setRunning(true); }}>동시에 시작</button>
          <button type="button" onClick={() => setRunning(false)}>일시정지</button>
          <button type="button" onClick={() => setRunning(true)}>재개</button>
        </div>
        <div className="compare-split">
          {panel('재배정 없음', left, 'weighted', compute.left)}
          {panel('TEAM S 재배정', right, 'weighted', compute.right)}
        </div>
      </main>
    </PublicShell>
  );
}
