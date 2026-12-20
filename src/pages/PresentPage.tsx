import { useEffect, useRef, useState } from 'react';
import PublicShell from '../public/PublicShell';
import SimMap from '../public/SimMap';
import { defaultConfig, SearchSim, type SimSnapshot } from '../sim/engine';

const STEPS = ['소개', '출발', '구역 분담', '수색', '가상 장애', '재배정', '결과'];
const CAPTIONS = [
  '세 대가 같은 구역에서 수색을 준비합니다.',
  '가상 드론이 이륙 지점에서 출발합니다.',
  '각 드론이 서로 다른 구역을 맡습니다.',
  '맡은 구역을 오가며 촬영합니다.',
  '한 대의 통신이 끊긴 상태를 표시합니다.',
  '남은 구역을 다른 드론이 이어받습니다.',
  '촬영한 곳과 남은 곳을 구분합니다.',
];

export default function PresentPage() {
  const [snap, setSnap] = useState<SimSnapshot | null>(null);
  const [step, setStep] = useState(0);
  const [running, setRunning] = useState(false);
  const [offline, setOffline] = useState(false);
  const [pace, setPace] = useState(8);
  const simRef = useRef<SearchSim | null>(null);
  const home = defaultConfig().home;

  useEffect(() => {
    const sim = new SearchSim(defaultConfig({ droneCount: 3, failAtS: 24, failKind: 'lost' }));
    simRef.current = sim;
    setSnap(sim.snapshot());
  }, []);

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      const sim = simRef.current;
      if (!sim) return;
      for (let i = 0; i < pace; i += 1) sim.step();
      const next = sim.snapshot();
      setSnap(next);
      if (next.t < 2) setStep(1);
      else if (next.t < 8) setStep(2);
      else if (!next.drones.some((drone) => drone.lost)) setStep(3);
      else if (next.reassignAt === null) setStep(4);
      else if (!next.done) setStep(5);
      else {
        setStep(6);
        setRunning(false);
      }
    }, 180);
    return () => window.clearInterval(timer);
  }, [running, pace]);

  return (
    <PublicShell active="#/lab" dark>
      <main className="sim-page">
        <p className="sim-label">모의 시연 · 실제 비행 아님</p>
        <h1>{STEPS[step]}</h1>
        <p className="present-caption">{CAPTIONS[step]}</p>
        <p>시뮬레이션 시간 {snap?.t.toFixed(1) ?? '0'}초 · 촬영 {Math.round((snap?.progress.photo ?? 0) * 100)}%</p>
        <div className="sim-controls">
          <button type="button" onClick={() => setRunning(true)}>발표 시작</button>
          <button type="button" onClick={() => setRunning(false)}>일시정지</button>
          <button type="button" onClick={() => { simRef.current?.reset(); setSnap(simRef.current?.snapshot() ?? null); setStep(0); setRunning(true); }}>반복</button>
          <button type="button" onClick={() => setOffline((value) => !value)}>{offline ? '지도 그림 사용' : '오프라인 대체'}</button>
          <button type="button" onClick={() => { void document.documentElement.requestFullscreen?.(); }}>전체화면</button>
          <label>시연 속도 {pace}
            <input type="range" min={2} max={16} value={pace} onChange={(event) => setPace(Number(event.target.value))} />
          </label>
        </div>
        {offline ? <p>외부 지도 그림을 쓰지 않는 대체 화면입니다. 구역과 드론 위치는 같은 엔진 값입니다.</p> : null}
        <SimMap snap={snap} satellite={!offline} home={home} faultAt={snap?.drones.find((drone) => drone.lost) ?? null} />
        <p><a href="#/compare">알고리즘 비교로 이동</a></p>
      </main>
    </PublicShell>
  );
}
