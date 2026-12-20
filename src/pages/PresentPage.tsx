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
  const [pace, setPace] = useState(3);
  const [controls, setControls] = useState(true);
  const simRef = useRef<SearchSim | null>(null);
  const faultSeenAt = useRef<number | null>(null);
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
      else {
        if (faultSeenAt.current === null) faultSeenAt.current = Date.now();
        const holdFault = Date.now() - faultSeenAt.current < 2800;
        if (next.reassignAt === null || holdFault) setStep(4);
        else if (!next.done) setStep(5);
        else {
          setStep(6);
          setRunning(false);
        }
      }
    }, 180);
    return () => window.clearInterval(timer);
  }, [running, pace]);

  useEffect(() => {
    if (!running) {
      setControls(true);
      return undefined;
    }
    setControls(false);
    return undefined;
  }, [running]);

  const lost = snap?.drones.filter((drone) => drone.lost || drone.fault).length ?? 0;
  const ok = (snap?.drones.length ?? 0) - lost;
  const photo = Math.round((snap?.progress.photo ?? 0) * 100);

  return (
    <PublicShell active="#/lab" dark bare>
      <main
        className="present-stage"
        onMouseMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setControls(!running || event.clientY > box.bottom - 180);
        }}
        onMouseLeave={() => { if (running) setControls(false); }}
      >
        <SimMap
          snap={snap}
          satellite={!offline}
          home={home}
          faultAt={snap?.drones.find((drone) => drone.lost) ?? null}
          camera={step === 4 ? 'fault' : 'area'}
          stage
        />
        <div className="present-hud">
          <p><b>{photo}%</b><span>촬영</span></p>
          <p><b>{snap?.t.toFixed(1) ?? '0.0'}</b><span>초</span></p>
          <p><b>{ok}</b><span>정상</span></p>
          <p><b>{lost}</b><span>장애</span></p>
        </div>
        <p className="present-kicker">모의 시연 · 실제 비행 아님 · {STEPS[step]}</p>
        <p className="present-caption">{CAPTIONS[step]}</p>
        <ol className="present-steps" aria-label="발표 단계">
          {STEPS.map((label, index) => (
            <li key={label} className={index === step ? 'on' : index < step ? 'done-step' : ''}>{index + 1}</li>
          ))}
        </ol>
        <div className={controls ? 'present-controls on' : 'present-controls'}>
          <button type="button" onClick={() => setRunning(true)}>발표 시작</button>
          <button type="button" onClick={() => setRunning(false)}>일시정지</button>
          <button type="button" onClick={() => { faultSeenAt.current = null; simRef.current?.reset(); setSnap(simRef.current?.snapshot() ?? null); setStep(0); setRunning(true); }}>반복</button>
          <button type="button" onClick={() => setOffline((value) => !value)}>{offline ? '지도 그림 사용' : '오프라인 대체'}</button>
          <button type="button" onClick={() => { void document.documentElement.requestFullscreen?.(); }}>전체화면</button>
          <label>시연 속도 {pace}
            <input type="range" min={2} max={16} value={pace} onChange={(event) => setPace(Number(event.target.value))} />
          </label>
          <a href="#/">홈</a>
          <a href="#/compare">비교</a>
        </div>
        {offline ? <p className="present-offline">외부 지도 그림을 쓰지 않는 대체 화면입니다. 구역과 드론 위치는 같은 엔진 값입니다.</p> : null}
      </main>
    </PublicShell>
  );
}
