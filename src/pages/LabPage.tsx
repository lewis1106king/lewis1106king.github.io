import { useEffect, useMemo, useRef, useState } from 'react';
import { cellStateLabel } from '../algo/coverage';
import { ringAreaM2 } from '../algo/geo';
import Press from '../components/Press';
import { loadLook, saveLook } from '../lib/look-store';
import { exportSimGeoJson } from '../export/mission-export';
import MapCanvas from '../mission/MapCanvas';
import { defaultArea, defaultConfig, SearchSim, type SimSnapshot } from '../sim/engine';
import type { Member, Zone } from '../mission/types';

export default function LabPage({ onHome }: { onHome: () => void }) {
  const [count, setCount] = useState(3);
  const [policy, setPolicy] = useState<'nearest' | 'weighted'>('weighted');
  const [speed, setSpeed] = useState(4);
  const [noise, setNoise] = useState(1.5);
  const [delay, setDelay] = useState(200);
  const [running, setRunning] = useState(false);
  const simRef = useRef<SearchSim | null>(null);
  const [snap, setSnap] = useState<SimSnapshot | null>(null);
  const area = useMemo(() => defaultArea(), []);

  const rebuild = () => {
    const sim = new SearchSim(defaultConfig({
      droneCount: count,
      policy,
      gpsNoiseM: noise,
      commsDelayMs: delay,
      failAtS: 180,
      failKind: 'lost',
      failDroneIndex: 0,
      speedScale: 1,
    }));
    simRef.current = sim;
    setSnap(sim.snapshot());
    setRunning(false);
  };

  useEffect(() => { rebuild(); }, [count, policy, noise, delay]);

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      const sim = simRef.current;
      if (!sim) return;
      for (let i = 0; i < speed; i += 1) sim.step();
      setSnap(sim.snapshot());
      if (sim.snapshot().done) setRunning(false);
    }, 200);
    return () => window.clearInterval(timer);
  }, [running, speed]);

  const members: Member[] = (snap?.drones ?? []).map((drone) => ({
    userId: drone.id,
    role: 'pilot',
    callsign: `${drone.callsign} · 시뮬`,
    droneName: drone.airframe,
    droneStatus: drone.lost ? 'lost' : drone.flying ? 'flying' : 'ready',
    battery: Math.round(drone.battery),
    lat: drone.lat,
    lng: drone.lng,
    accuracy: drone.gpsNoiseM,
    alt: drone.alt,
    heading: drone.heading,
    speed: drone.speed,
    camera: false,
    trail: drone.trail,
    updatedAt: new Date().toISOString(),
  }));
  const zones: Zone[] = (snap?.partitions ?? []).map((part) => ({
    id: part.id,
    missionId: 'SIM',
    label: `분할 ${part.index + 1}`,
    path: part.path,
    taskStatus: 'in_progress',
    observationStatus: 'unverified',
    reviewReason: '',
    memo: '시뮬레이션 분할',
    assigneeId: snap?.drones.find((drone) => drone.partitionId === part.id)?.id ?? null,
    updatedAt: new Date().toISOString(),
  }));

  return (
    <div className="gcs lab">
      <header className="gcs-top">
        <button className="text-link" type="button" onClick={onHome}>홈</button>
        <strong>다중 드론 시뮬레이터</strong>
        <span className="mode-pill sim">시뮬레이션 · 실제 기체 아님</span>
        <button className="text-link" type="button" onClick={() => {
          const look = loadLook();
          saveLook({ ...look, night: !look.night });
        }}>밝기</button>
      </header>
      <aside className="gcs-left">
        <h2>편대</h2>
        <label>대수
          <select value={count} onChange={(event) => setCount(Number(event.target.value))}>
            {[1, 3, 5, 10].map((value) => <option key={value} value={value}>{value}대</option>)}
          </select>
        </label>
        <label>배정
          <select value={policy} onChange={(event) => setPolicy(event.target.value as 'nearest' | 'weighted')}>
            <option value="weighted">가중치</option>
            <option value="nearest">최근접(기존)</option>
          </select>
        </label>
        <label>배속 {speed}x<input type="range" min={1} max={12} value={speed} onChange={(event) => setSpeed(Number(event.target.value))} /></label>
        <label>GPS 오차 {noise}m<input type="range" min={0} max={12} step={0.5} value={noise} onChange={(event) => setNoise(Number(event.target.value))} /></label>
        <label>통신 지연 {delay}ms<input type="range" min={0} max={2000} step={50} value={delay} onChange={(event) => setDelay(Number(event.target.value))} /></label>
        <p className="sub">구역 면적 {Math.round(ringAreaM2(area)).toLocaleString('ko-KR')}㎡ · 시드 20261219</p>
        <div className="pair">
          <Press onClick={() => setRunning(true)}>시작</Press>
          <button className="press press-quiet" type="button" onClick={() => setRunning(false)}>일시정지</button>
        </div>
        <button className="press press-quiet" type="button" onClick={rebuild}>초기화</button>
        <button className="press press-danger" type="button" onClick={() => { simRef.current?.inject('lost', 'D1'); setSnap(simRef.current?.snapshot() ?? null); }}>D1 통신 두절</button>
        <button className="press press-quiet" type="button" onClick={() => { simRef.current?.inject('battery', 'D1'); setSnap(simRef.current?.snapshot() ?? null); }}>D1 배터리 부족</button>
        <button className="press press-quiet" type="button" onClick={() => { simRef.current?.inject('fault', 'D2'); setSnap(simRef.current?.snapshot() ?? null); }}>D2 기체 고장</button>
        {(snap?.drones ?? []).map((drone) => (
          <article key={drone.id} className="fleet-card">
            <b>{drone.callsign} · {drone.id}</b>
            <span>{drone.lost ? '통신 두절' : drone.fault ? '기체 이상' : drone.flying ? '비행' : '대기'}</span>
            <span>고도 {Math.round(drone.alt)}m · 속도 {drone.speed.toFixed(1)}m/s</span>
            <span>배터리 {drone.battery.toFixed(0)}% · 방향 {Math.round(drone.heading)}°</span>
            <span>{drone.lat.toFixed(5)}, {drone.lng.toFixed(5)}</span>
          </article>
        ))}
      </aside>
      <div className="gcs-map">
        <MapCanvas
          zones={zones}
          points={[]}
          members={members}
          waypoints={(snap?.drones ?? []).flatMap((drone) => drone.path.filter((_, order) => order % 8 === 0 || order === drone.pathIndex).map((point, index) => ({
            id: `${drone.id}-${index}`,
            zoneId: drone.partitionId,
            lat: point.lat,
            lng: point.lng,
            label: drone.callsign,
            assigneeId: drone.id,
            order: index,
            step: 'wait' as const,
            updatedAt: '',
          })))}
          cells={snap?.cells}
          closeUp
          showLegend
        />
      </div>
      <aside className="gcs-right">
        <h2>진행률</h2>
        <p>비행 {Math.round((snap?.progress.flight ?? 0) * 100)}%</p>
        <p>촬영 {Math.round((snap?.progress.photo ?? 0) * 100)}%</p>
        <p>확인 {Math.round((snap?.progress.search ?? 0) * 100)}% · 시뮬에서는 촬영 후 자동 확인하지 않음</p>
        <h2>격자 상태</h2>
        <ul className="state-list">
          {Object.entries(cellStateLabel).map(([key, label]) => (
            <li key={key}>{label} {(snap?.cells ?? []).filter((cell) => cell.state === key).length}</li>
          ))}
        </ul>
        <h2>재배정 근거</h2>
        {(snap?.lastAssign ?? []).slice(-4).map((item) => (
          <article key={`${item.taskId}-${item.droneId}`} className="fleet-card">
            <b>{item.taskId} → {item.droneId ?? '없음'}</b>
            {item.ranking.slice(0, 3).map((row) => (
              <span key={row.droneId}>{row.droneId}: {row.blocked ?? row.reasons.join(', ')}</span>
            ))}
          </article>
        ))}
        <h2>경고</h2>
        {(snap?.alerts ?? []).slice(0, 6).map((alert) => <p key={alert.id} className="telem-warn">{alert.message}</p>)}
        <h2>기록</h2>
        <ol className="event-list">
          {(snap?.events ?? []).slice(-12).reverse().map((event, index) => (
            <li key={`${event.t}-${index}`}>{event.t.toFixed(1)}s · {event.message}</li>
          ))}
        </ol>
        <button className="press press-quiet" type="button" onClick={() => snap && exportSimGeoJson(snap, snap.cells)}>GeoJSON 내보내기</button>
      </aside>
    </div>
  );
}
