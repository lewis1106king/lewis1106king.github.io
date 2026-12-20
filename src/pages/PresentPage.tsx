import { useEffect, useMemo, useRef, useState } from 'react';
import PublicShell from '../public/PublicShell';
import SimMap from '../public/SimMap';
import Sim3D from '../public/Sim3D';
import { defaultConfig, SearchSim, type SimSnapshot } from '../sim/engine';

const STEPS = ['문제 제기', '드론 이륙', '구역 분할', '협력 수색', '모의 장애', '상태 분석', '자동 재배정', '수색 재개', '최종 결과'];

type PaceMode = 'brief' | 'normal' | 'detail';
const PACE: Record<PaceMode, { steps: number; ms: number }> = {
  brief: { steps: 9, ms: 180 },
  normal: { steps: 4, ms: 160 },
  detail: { steps: 1, ms: 120 },
};

function stepOf(snap: SimSnapshot | null, started: boolean, faultHold: boolean): number {
  if (!snap || !started) return 0;
  const lost = snap.drones.some((drone) => drone.lost || drone.fault);
  if (snap.done) return 8;
  if (snap.reassignAt !== null && snap.recoverAt !== null) return 7;
  if (snap.reassignAt !== null) return 6;
  if (snap.detectAt !== null && !faultHold) return 5;
  if (faultHold || lost || snap.detectAt !== null) return 4;
  if (snap.progress.photo > 0.01) return 3;
  if (snap.drones.some((drone) => drone.partitionId && drone.distanceM > 40)) return 2;
  if (snap.drones.some((drone) => drone.flying || drone.alt > 2)) return 1;
  return 0;
}

function captionOf(step: number, snap: SimSnapshot | null): string {
  const lost = snap?.drones.find((drone) => drone.lost || drone.fault);
  const handoff = snap?.lastAssign.at(-1);
  const receiver = handoff?.droneId ? snap?.drones.find((drone) => drone.id === handoff.droneId) : null;
  if (step === 0) return '넓은 지역의 수색에는 여러 드론의 협력이 필요합니다.';
  if (step === 1) return 'TEAM S가 다중 드론 협력 수색을 시작합니다.';
  if (step === 2) return '드론마다 수색 구역을 배정하여 동시에 임무를 수행합니다.';
  if (step === 3) return '각 드론이 담당 구역을 촬영합니다.';
  if (step === 4) return '수색 도중 드론 한 대에 장애가 발생했습니다.';
  if (step === 5) return '시스템이 정상 드론의 상태를 분석합니다.';
  if (step === 6) return '남은 수색 구역을 정상 드론에 다시 배정합니다.';
  if (step === 7) return '협력 수색을 다시 이어갑니다.';
  const photo = Math.round((snap?.progress.photo ?? 0) * 1000) / 10;
  const success = (snap?.progress.photo ?? 0) >= 0.999;
  return success ? `촬영 완료율 ${photo}%. 성공 기준을 충족했습니다.` : `촬영 완료율 ${photo}%. 성공 기준 99.9%에 못 미칩니다.`;
}

export default function PresentPage() {
  const [snap, setSnap] = useState<SimSnapshot | null>(null);
  const [started, setStarted] = useState(false);
  const [running, setRunning] = useState(false);
  const [basemap, setBasemap] = useState<'satellite' | 'streets' | 'local'>('satellite');
  const [view3d, setView3d] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 900);
  const [quality, setQuality] = useState<'auto' | 'low' | 'normal' | 'high'>('auto');
  const [paceMode, setPaceMode] = useState<PaceMode>('normal');
  const [repeat, setRepeat] = useState(false);
  const [autoCamera, setAutoCamera] = useState(true);
  const [controls, setControls] = useState(true);
  const [wall, setWall] = useState(0);
  const [faultHold, setFaultHold] = useState(false);
  const [touchUi, setTouchUi] = useState(false);
  const [whyOpen, setWhyOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [pad, setPad] = useState({ top: 72, bottom: 280 });
  const stageRef = useRef<HTMLElement | null>(null);
  const simRef = useRef<SearchSim | null>(null);
  const wallStart = useRef<number | null>(null);
  const playedMs = useRef(0);
  const repeatTimer = useRef<number | null>(null);
  const faultSeenAt = useRef<number | null>(null);
  const home = defaultConfig().home;
  const rawStep = stepOf(snap, started, faultHold);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (rawStep < step) {
      setStep(rawStep);
      return undefined;
    }
    if (rawStep === step) return undefined;
    if (rawStep === 8) {
      setStep(8);
      return undefined;
    }
    const dwell = step >= 3 && rawStep >= 4 ? 900 : 0;
    const timer = window.setTimeout(() => setStep((current) => Math.min(rawStep, current + 1)), dwell);
    return () => window.clearTimeout(timer);
  }, [rawStep, step]);
  const pace = PACE[paceMode];

  const boot = () => {
    const sim = new SearchSim(defaultConfig({ droneCount: 3, failAtS: 24, failKind: 'lost', policy: 'weighted' }));
    simRef.current = sim;
    setSnap(sim.snapshot());
    setStarted(false);
    setRunning(false);
    setWall(0);
    wallStart.current = null;
    playedMs.current = 0;
    if (repeatTimer.current !== null) window.clearTimeout(repeatTimer.current);
    repeatTimer.current = null;
    setAutoCamera(true);
    setFaultHold(false);
    faultSeenAt.current = null;
  };

  useEffect(() => { boot(); }, []);

  useEffect(() => {
    const media = window.matchMedia('(hover: none), (pointer: coarse)');
    const sync = () => setTouchUi(media.matches || window.innerWidth <= 1366 || window.innerHeight <= 900);
    sync();
    media.addEventListener('change', sync);
    window.addEventListener('resize', sync);
    const viewport = window.visualViewport;
    const onViewport = () => window.dispatchEvent(new Event('resize'));
    viewport?.addEventListener('resize', onViewport);
    return () => {
      media.removeEventListener('change', sync);
      window.removeEventListener('resize', sync);
      viewport?.removeEventListener('resize', onViewport);
    };
  }, []);

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      const sim = simRef.current;
      if (!sim) return;
      for (let i = 0; i < pace.steps; i += 1) sim.step();
      const next = sim.snapshot();
      setSnap(next);
      if ((next.detectAt !== null || next.drones.some((drone) => drone.lost)) && faultSeenAt.current === null) {
        faultSeenAt.current = Date.now();
        setFaultHold(true);
      }
      if (faultSeenAt.current !== null && Date.now() - faultSeenAt.current > 2600) setFaultHold(false);
      if (wallStart.current !== null) setWall((playedMs.current + Date.now() - wallStart.current) / 1000);
      if (next.done) {
        setFaultHold(false);
        if (wallStart.current !== null) playedMs.current += Date.now() - wallStart.current;
        wallStart.current = null;
        setRunning(false);
        if (repeat) repeatTimer.current = window.setTimeout(() => start(true), 1200);
      }
    }, pace.ms);
    return () => window.clearInterval(timer);
  }, [running, pace, repeat]);

  const start = (fromReset = false) => {
    if (fromReset || snap?.done) boot();
    setStarted(true);
    setRunning(true);
    setControls(touchUi);
    if (wallStart.current === null) wallStart.current = Date.now();
  };

  const pause = () => {
    if (wallStart.current !== null) {
      playedMs.current += Date.now() - wallStart.current;
      wallStart.current = null;
      setWall(playedMs.current / 1000);
    }
    setRunning(false);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if (event.code === 'Space') {
        event.preventDefault();
        if (running) pause();
        else start();
      } else if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen?.();
      } else if (event.key === 'Escape' && document.fullscreenElement) {
        void document.exitFullscreen();
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        boot();
        window.setTimeout(() => start(true), 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [running, snap, wall]);

  const lostDrone = snap?.drones.find((drone) => drone.lost || drone.fault) ?? null;
  const handoff = snap?.lastAssign.at(-1) ?? null;
  const receiver = handoff?.droneId ?? null;
  const lostCount = snap?.drones.filter((drone) => drone.lost || drone.fault).length ?? 0;
  const ok = (snap?.drones.length ?? 0) - lostCount;
  const photo = ((snap?.progress.photo ?? 0) * 100).toFixed(1);
  const ranking = handoff?.ranking ?? [];

  const result = useMemo(() => {
    if (!snap?.done) return null;
    const success = snap.progress.photo >= 0.999;
    return { success, photo: snap.progress.photo, time: snap.t };
  }, [snap]);

  useEffect(() => {
    const measure = () => {
      const stage = stageRef.current;
      if (!stage) return;
      const top = stage.querySelector('.present-top')?.getBoundingClientRect();
      const dock = stage.querySelector('.present-dock')?.getBoundingClientRect();
      setPad({
        top: Math.round((top?.height ?? 56) + 16),
        bottom: Math.round((dock?.height ?? 180) + 120),
      });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [controls, touchUi, step, whyOpen, legendOpen, result]);

  return (
    <PublicShell active="#/lab" dark bare>
      <main
        ref={stageRef}
        className="present-stage"
        onMouseMove={(event) => {
          if (touchUi) return;
          const box = event.currentTarget.getBoundingClientRect();
          setControls(!running || event.clientY > box.bottom - 168);
        }}
        onMouseLeave={() => { if (running && !touchUi) setControls(false); }}
      >
        {view3d ? (
          <Sim3D
            snap={snap}
            followId={step === 4 || step === 5 ? lostDrone?.id ?? null : step >= 6 ? receiver : null}
            fpv={false}
            fitArea={step < 3 || step === 8}
            quality={quality === 'auto' ? (window.innerWidth < 900 ? 'low' : 'normal') : quality}
            cameraMode={step === 4 || step === 5 ? 'fault' : step === 6 ? 'follow' : step === 3 || step === 7 ? 'chase' : step === 8 ? 'result' : 'overview'}
            autoCamera={autoCamera}
            onUserMove={() => setAutoCamera(false)}
          />
        ) : (
          <SimMap
            snap={snap}
            satellite={basemap === 'satellite'}
            basemap={basemap}
            home={home}
            faultAt={lostDrone}
            camera={step === 4 ? 'fault' : 'area'}
            stage
            padTop={pad.top}
            padBottom={Math.max(120, pad.bottom - (window.innerHeight <= 500 ? 40 : 0))}
            autoCamera={autoCamera}
            handoffId={step >= 5 ? receiver : null}
            showHandoff={step >= 5}
            selectedId={step === 4 ? lostDrone?.id ?? null : receiver}
            onUserMove={() => setAutoCamera(false)}
          />
        )}
        <header className="present-top">
          <strong className="present-brand">TEAM S</strong>
          <span className="present-mode">모의 비행</span>
          <span>촬영 완료율 {photo}%</span>
          <span>시뮬 {snap?.t.toFixed(1) ?? '0.0'}초</span>
          <span className="present-wall">재생 {wall.toFixed(1)}초</span>
          <span>정상 {ok}</span>
          <span>장애 {lostCount}</span>
        </header>
        <div className="present-dock">
        <p className="present-caption">{captionOf(step, snap)}</p>
        <ol className="present-steps" aria-label="발표 단계">
          {STEPS.map((label, index) => (
            <li key={label} className={index === step ? 'on' : ''}>{label}</li>
          ))}
        </ol>
        {!autoCamera ? <button type="button" className="present-return" onClick={() => setAutoCamera(true)}>자동 시점으로 복귀</button> : null}
        {(step === 5 || step === 6) && ranking.length ? (
          <details className="present-why" open={whyOpen} onToggle={(event) => setWhyOpen(event.currentTarget.open)}>
            <summary>재배정에 쓴 값</summary>
            <ul>
              {ranking.map((row) => (
                <li key={row.droneId}>{row.droneId} · 배터리 {Math.round(row.battery)}% · 거리 {Number.isFinite(row.distanceM) ? `${Math.round(row.distanceM)}m` : '—'} · 도착 {Number.isFinite(row.etaS) ? `${row.etaS.toFixed(1)}초` : '—'} · 통신 {Math.round(row.link * 100)}%{row.blocked ? ` · ${row.blocked}` : ''}</li>
              ))}
            </ul>
          </details>
        ) : null}
        <details className="present-legend" open={legendOpen} onToggle={(event) => setLegendOpen(event.currentTarget.open)}>
          <summary>범례</summary>
          <ul>
            <li>색 구역: 드론별 담당</li>
            <li>점선: 예정 경로</li>
            <li>실선: 지나간 경로</li>
            <li>채움: 촬영 완료</li>
          </ul>
        </details>
        {result ? (
          <section className="present-result">
            <h1>결과 분석</h1>
            <p>촬영 완료율 {(result.photo * 100).toFixed(1)}%</p>
            <p>시뮬 경과 {result.time.toFixed(1)}초 · 재생 {wall.toFixed(1)}초</p>
            <p>{result.success ? '성공 기준 충족' : '성공 기준 미달'} · 기준은 촬영 99.9% 이상</p>
            <p>모의 실험 결과이며 실제 비행 기록이 아닙니다.</p>
          </section>
        ) : null}
        <div className={controls || touchUi ? 'present-controls on' : 'present-controls'}>
          <button type="button" onClick={() => { if (running) pause(); else start(); }}>{running ? '일시정지' : started ? '재개' : '시작'}</button>
          <button type="button" onClick={() => { boot(); }}>처음부터</button>
          <a href="#/">발표 종료</a>
          <details className="present-more">
            <summary>더보기</summary>
            <label>재생
              <select value={paceMode} onChange={(event) => setPaceMode(event.target.value as PaceMode)}>
                <option value="brief">핵심 · 약 30초</option>
                <option value="normal">일반 · 약 1분</option>
                <option value="detail">상세 · 약 3분</option>
              </select>
            </label>
            <button type="button" onClick={() => setRepeat((value) => !value)}>{repeat ? '자동 반복 켜짐' : '자동 반복 꺼짐'}</button>
            <button type="button" onClick={() => { void document.documentElement.requestFullscreen?.(); }}>전체화면</button>
            <button type="button" onClick={() => setBasemap((value) => value === 'satellite' ? 'streets' : value === 'streets' ? 'local' : 'satellite')}>
              {basemap === 'satellite' ? '위성 지도' : basemap === 'streets' ? '기본 지도' : '로컬 도식'}
            </button>
            <button type="button" onClick={() => setAutoCamera((value) => !value)}>{autoCamera ? '자동 카메라 켜짐' : '자동 카메라 꺼짐'}</button>
            <button type="button" onClick={() => setView3d((value) => !value)}>{view3d ? '2D 지도' : '3D 보기'}</button>
            <label>화질
              <select value={quality} onChange={(event) => setQuality(event.target.value as 'auto' | 'low' | 'normal' | 'high')}>
                <option value="auto">자동</option>
                <option value="low">저사양</option>
                <option value="normal">일반</option>
                <option value="high">고품질</option>
              </select>
            </label>
          </details>
        </div>
        </div>
      </main>
    </PublicShell>
  );
}
