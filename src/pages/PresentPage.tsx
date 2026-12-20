import { useEffect, useMemo, useRef, useState } from 'react';
import PublicShell from '../public/PublicShell';
import { defaultConfig, SearchSim, type SimSnapshot } from '../sim/engine';
import { CinematicAudio } from '../present/cinematicAudio';
import { createCinematicWorld } from '../present/cinematicWorld';
import FallbackStage from '../present/FallbackStage';
import '../present/cinematic.css';

const SCENES = [
  '시스템 기동',
  '수색 과제',
  '다중 드론 전개',
  '구역 자동 배정',
  '협력 수색',
  '통신 두절',
  '상태 분석',
  '자동 재배정',
  '수색 지속',
  '임무 결과',
  '엔딩',
];

const DEMO = defaultConfig({ droneCount: 3, failAtS: 150, failKind: 'lost', failDroneIndex: 0, policy: 'weighted' });

function subtitleOf(scene: number, snap: SimSnapshot | null, baseline: SimSnapshot | null): string {
  const lost = snap?.drones.find((drone) => drone.lost || drone.fault);
  const winner = snap?.lastAssign.at(-1);
  const winnerDrone = winner?.droneId ? snap?.drones.find((drone) => drone.id === winner.droneId) : null;
  if (scene <= 0) return 'TEAM S 다중 드론 협력 수색 시스템을 시작합니다.';
  if (scene === 1) return '넓은 수색 지역을 더욱 효율적으로 탐색하려면 여러 드론의 협력이 필요합니다.';
  if (scene === 2) return 'TEAM S가 다중 드론 협력 수색을 시작합니다.';
  if (scene === 3) return '하나의 수색 임무를 여러 드론에 나누어 배정합니다.';
  if (scene === 4) return '각 드론이 담당 구역을 나누어 수색합니다.';
  if (scene === 5) return `${lost?.callsign ?? '드론'} 통신이 두절되었습니다. 해당 기체의 수색이 멈춥니다.`;
  if (scene === 6) return '배터리 잔량과 이동 거리 등을 분석하여 미완료 구역을 담당할 드론을 선택합니다.';
  if (scene === 7) return winnerDrone ? `미완료 수색 구역을 ${winnerDrone.callsign}에 자동으로 재배정합니다.` : '미완료 수색 구역을 정상 드론에 자동으로 재배정합니다.';
  if (scene === 8) return '일부 드론에 장애가 발생해도 수색 임무를 지속하도록 설계했습니다.';
  if (scene === 9 && snap) {
    const photo = (snap.progress.photo * 100).toFixed(1);
    const ok = snap.progress.photo >= 0.999 && snap.t < DEMO.maxTimeS;
    const base = baseline ? ` 재배정 없는 비교는 촬영 ${(baseline.progress.photo * 100).toFixed(1)}%, 시뮬 ${baseline.t.toFixed(1)}초입니다.` : '';
    return ok ? `촬영 완료율 ${photo}%. 모의 실험이 성공 기준을 충족했습니다.${base}` : `촬영 완료율 ${photo}%. 모의 실험이 성공 기준에 못 미칩니다.${base}`;
  }
  return '한 대가 멈춰도, 수색은 계속됩니다.';
}

function sceneOf(snap: SimSnapshot | null, started: boolean, opening: number, hold: number | null, ending: boolean): number {
  if (ending) return 10;
  if (!started) return opening < 6 ? 0 : 1;
  if (!snap) return 2;
  if (snap.done) return 9;
  if (hold !== null) return hold;
  if (snap.reassignAt !== null && snap.recoverAt !== null) return 8;
  if (snap.reassignAt !== null) return 7;
  if (snap.detectAt !== null) return 6;
  if (snap.drones.some((drone) => drone.lost || drone.fault)) return 5;
  if (snap.progress.photo > 0.02) return 4;
  if (snap.partitions.length && snap.drones.some((drone) => drone.distanceM > 30)) return 3;
  return 2;
}

export default function PresentPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<SearchSim | null>(null);
  const worldRef = useRef<ReturnType<typeof createCinematicWorld> | null>(null);
  const audioRef = useRef(new CinematicAudio());
  const holdUntil = useRef<number | null>(null);
  const holdScene = useRef<number | null>(null);
  const seen = useRef({ deploy: false, alloc: false, detect: false, reassign: false, recover: false });
  const [snap, setSnap] = useState<SimSnapshot | null>(null);
  const [baseline, setBaseline] = useState<SimSnapshot | null>(null);
  const [started, setStarted] = useState(false);
  const [running, setRunning] = useState(false);
  const [opening, setOpening] = useState(0);
  const [hold, setHold] = useState<number | null>(null);
  const [ending, setEnding] = useState(false);
  const [muted, setMuted] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [showUi, setShowUi] = useState(true);
  const [fallback, setFallback] = useState(false);
  const [ready, setReady] = useState(false);
  const [wall, setWall] = useState(0);
  const [seekScene, setSeekScene] = useState<number | null>(null);
  const wallStart = useRef<number | null>(null);
  const played = useRef(0);
  const tape = useRef<Array<{ wall: number; snap: SimSnapshot | null; scene: number; opening: number }>>([]);
  const seeking = useRef(false);
  const resultAt = useRef<number | null>(null);
  const liveScene = sceneOf(snap, started, opening, hold, ending);
  const scene = seekScene ?? liveScene;
  const lost = snap?.drones.find((drone) => drone.lost || drone.fault) ?? null;
  const winnerId = snap?.lastAssign.at(-1)?.droneId ?? null;
  const ranking = snap?.lastAssign.at(-1)?.ranking ?? [];

  const boot = () => {
    const sim = new SearchSim(DEMO);
    simRef.current = sim;
    setSnap(sim.snapshot());
    setStarted(false);
    setRunning(false);
    setOpening(0);
    setHold(null);
    setEnding(false);
    setWall(0);
    played.current = 0;
    wallStart.current = null;
    tape.current = [];
    seeking.current = false;
    resultAt.current = null;
    setSeekScene(null);
    holdUntil.current = null;
    holdScene.current = null;
    seen.current = { deploy: false, alloc: false, detect: false, reassign: false, recover: false };
    audioRef.current.setRotorLevel(0);
  };

  useEffect(() => { boot(); }, []);

  useEffect(() => {
    const base = new SearchSim(defaultConfig({ ...DEMO, reassignEnabled: false }));
    setBaseline(base.run());
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || fallback) return undefined;
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl') || probe.getContext('experimental-webgl');
    if (!gl) {
      setFallback(true);
      setReady(true);
      return undefined;
    }
    try {
      const world = createCinematicWorld(canvas, window.innerWidth < 800 ? 'low' : 'normal');
      worldRef.current = world;
      world.resize();
      setReady(true);
    } catch {
      setFallback(true);
      setReady(true);
      return undefined;
    }
    const onResize = () => worldRef.current?.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      worldRef.current?.dispose();
      worldRef.current = null;
    };
  }, [fallback]);

  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      worldRef.current?.frame({
        snap,
        scene,
        reveal: Math.min(1, opening / 4),
        winnerId,
        lostId: lost?.id ?? null,
      }, dt);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [snap, scene, opening, winnerId, lost]);

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      if (!started) {
        setOpening((value) => {
          const next = value + 0.2;
          if (next >= 10) {
            setStarted(true);
            audioRef.current.play('rotor');
          }
          return next;
        });
        if (wallStart.current !== null) setWall((played.current + Date.now() - wallStart.current) / 1000);
        return;
      }
      if (holdUntil.current !== null) {
        if (Date.now() < holdUntil.current) {
          if (wallStart.current !== null) setWall((played.current + Date.now() - wallStart.current) / 1000);
          return;
        }
        holdUntil.current = null;
        holdScene.current = null;
        setHold(null);
      }
      const sim = simRef.current;
      if (!sim) return;
      for (let i = 0; i < 7; i += 1) sim.step();
      const next = sim.snapshot();
      setSnap(next);
      audioRef.current.setRotorLevel(next.drones.some((drone) => drone.flying && !drone.lost) ? 0.04 : 0.01);
      if (!seen.current.deploy) {
        seen.current.deploy = true;
        holdScene.current = 2;
        holdUntil.current = Date.now() + 3200;
        setHold(2);
      } else if (next.partitions.length > 0 && next.progress.photo < 0.02 && !seen.current.alloc) {
        seen.current.alloc = true;
        holdScene.current = 3;
        holdUntil.current = Date.now() + 3200;
        setHold(3);
      } else if (next.detectAt !== null && !seen.current.detect) {
        seen.current.detect = true;
        holdScene.current = 5;
        holdUntil.current = Date.now() + 4000;
        setHold(5);
        audioRef.current.play('alert');
      } else if (next.reassignAt !== null && !seen.current.reassign && holdUntil.current === null) {
        seen.current.reassign = true;
        holdScene.current = 6;
        holdUntil.current = Date.now() + 7000;
        setHold(6);
        audioRef.current.play('analyze');
      } else if (next.recoverAt !== null && !seen.current.recover && holdUntil.current === null) {
        seen.current.recover = true;
        holdScene.current = 7;
        holdUntil.current = Date.now() + 6000;
        setHold(7);
        audioRef.current.play('assign');
      }
      const nowWall = wallStart.current !== null ? (played.current + Date.now() - wallStart.current) / 1000 : played.current / 1000;
      if (wallStart.current !== null) setWall(nowWall);
      tape.current.push({ wall: nowWall, snap: next, scene: sceneOf(next, true, 10, holdScene.current, false), opening: 10 });
      if (next.done) {
        if (wallStart.current !== null) played.current += Date.now() - wallStart.current;
        wallStart.current = null;
        setRunning(false);
        audioRef.current.play('end');
        resultAt.current = Date.now();
        window.setTimeout(() => setEnding(true), 4500);
        if (repeat) window.setTimeout(() => { boot(); void start(); }, 10000);
      }
    }, 120);
    return () => window.clearInterval(timer);
  }, [running, started, repeat]);

  const start = async () => {
    await audioRef.current.unlock();
    audioRef.current.setMuted(muted);
    if (!started && opening === 0) audioRef.current.play('boot');
    if (seeking.current && tape.current.length) {
      seeking.current = false;
      setSeekScene(null);
    }
    if (snap?.done || ending) boot();
    setRunning(true);
    setShowUi(false);
    if (wallStart.current === null) wallStart.current = Date.now();
  };

  const pause = () => {
    if (wallStart.current !== null) {
      played.current += Date.now() - wallStart.current;
      wallStart.current = null;
      setWall(played.current / 1000);
    }
    setRunning(false);
    setShowUi(true);
    audioRef.current.setRotorLevel(0);
  };

  useEffect(() => () => audioRef.current.stop(), []);

  const duration = Math.max(90, wall, tape.current.at(-1)?.wall ?? 0);
  const progress = useMemo(() => Math.min(1, wall / duration), [wall, duration]);

  const seekTo = (ratio: number) => {
    if (!tape.current.length) return;
    pause();
    seeking.current = true;
    const target = ratio * (tape.current.at(-1)?.wall ?? 0);
    const frame = tape.current.reduce((best, item) => Math.abs(item.wall - target) < Math.abs(best.wall - target) ? item : best, tape.current[0]);
    setSnap(frame.snap);
    setSeekScene(frame.scene);
    setWall(frame.wall);
    setShowUi(true);
  };
  const photo = ((snap?.progress.photo ?? 0) * 100).toFixed(1);
  const lostCount = snap?.drones.filter((drone) => drone.lost || drone.fault).length ?? 0;

  return (
    <PublicShell active="#/present" dark bare>
      <main
        className={`cine-stage${running ? ' is-playing' : ''}${showUi ? ' show-ui' : ''}`}
        onPointerDown={() => setShowUi(true)}
      >
        {!ready ? <div className="cine-load">시연 화면을 준비하는 중입니다.</div> : null}
        {fallback ? <FallbackStage snap={snap} scene={scene} /> : <canvas ref={canvasRef} className="cine-canvas" />}
        {fallback ? <p className="cine-fallback-note">3D를 시작하지 못해 같은 시뮬레이션을 2D로 표시합니다. 가상 지형이며 실제 측량 자료가 아닙니다.</p> : null}
        {scene <= 1 ? (
          <div className="cine-title">
            <strong>TEAM S</strong>
            <span>MULTI-DRONE SEARCH &amp; RESCUE</span>
            <span>다중 드론 협력 수색·관제 시스템</span>
          </div>
        ) : null}
        <p className="cine-scene">{SCENES[scene]} · 가상 지형 · 실제 비행 아님</p>
        {(scene === 6 || scene === 7) && ranking.length ? (
          <ol className="cine-rank">
            <li>후보는 거리, 도착 시간, 배터리, 통신, 현재 임무 진행으로 비교합니다. 비용 점수는 낮을수록 우선입니다.</li>
            {ranking.map((row) => (
              <li key={row.droneId}>
                {row.droneId} · 배터리 {Math.round(row.battery)}% · 거리 {Number.isFinite(row.distanceM) ? `${Math.round(row.distanceM)}m` : '—'} · 도착 {Number.isFinite(row.etaS) ? `${row.etaS.toFixed(0)}초` : '—'} · 통신 {Math.round(row.link * 100)}% · 임무 {Math.round(row.progress * 100)}% · 비용 {Number.isFinite(row.score) ? row.score.toFixed(2) : '—'}{row.droneId === winnerId ? ' · 선택' : ''}{row.blocked ? ` · ${row.blocked}` : ''}{row.reasons[0] ? ` · ${row.reasons[0]}` : ''}
              </li>
            ))}
          </ol>
        ) : null}
        {scene >= 9 && snap ? (
          <section className="cine-result">
            <h1>{scene === 10 ? '한 대가 멈춰도, 수색은 계속됩니다.' : '임무 결과'}</h1>
            <p>촬영 완료율 {photo}%</p>
            <p>정상 {(snap.drones.length - lostCount)} · 장애 {lostCount}</p>
            <p>재배정 {snap.reassignAt === null ? '없음' : `시뮬 ${snap.reassignAt.toFixed(1)}초`}</p>
            <p>미완료 칸 {snap.cells.filter((cell) => cell.state === 'unsearched' || cell.state === 'in_progress').length}</p>
            <p>시뮬 {snap.t.toFixed(1)}초 · 재생 {wall.toFixed(1)}초</p>
            <p>{snap.progress.photo >= 0.999 && snap.t < DEMO.maxTimeS ? '성공 기준 충족' : '성공 기준 미달'}</p>
            {baseline ? <p>같은 조건의 재배정 없는 비교: 촬영 {(baseline.progress.photo * 100).toFixed(1)}% · 시뮬 {baseline.t.toFixed(1)}초 · {baseline.progress.photo >= 0.999 ? '성공' : '실패'}</p> : null}
            <p>촬영 완료와 사람의 영상 확인, 실종자 발견은 서로 다른 상태입니다. 이 시연은 촬영 진행만 보여 줍니다.</p>
          </section>
        ) : null}
        <p className="cine-sub">{subtitleOf(scene, snap, baseline)}</p>
        <div className="cine-bar">
          <button type="button" onClick={() => { if (running) pause(); else void start(); }}>{running ? '일시정지' : started || opening > 0 ? '재개' : '재생'}</button>
          <button type="button" onClick={() => { boot(); }}>처음부터</button>
          <input aria-label="재생 진행" type="range" min={0} max={100} value={Math.round(progress * 100)} onChange={(event) => seekTo(Number(event.target.value) / 100)} />
          <button type="button" onClick={() => { const next = !muted; setMuted(next); audioRef.current.setMuted(next); }}>{muted ? '음소거 해제' : '음소거'}</button>
          <button type="button" onClick={() => {
            const root = document.documentElement;
            if (document.fullscreenElement) void document.exitFullscreen?.();
            else if (root.requestFullscreen) void root.requestFullscreen().catch(() => document.querySelector('.cine-stage')?.classList.add('cine-fallback-full'));
            else document.querySelector('.cine-stage')?.classList.add('cine-fallback-full');
          }}>전체화면</button>
          <button type="button" onClick={() => setRepeat((value) => !value)}>{repeat ? '반복 켜짐' : '반복 꺼짐'}</button>
          <a href="#/">시연 종료</a>
        </div>
      </main>
    </PublicShell>
  );
}
