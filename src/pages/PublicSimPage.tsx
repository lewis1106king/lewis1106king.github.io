import { useEffect, useMemo, useRef, useState } from 'react';
import { ASSIGN_WEIGHTS } from '../algo/assign';
import PublicShell from '../public/PublicShell';
import SimMap from '../public/SimMap';
import { defaultArea, defaultConfig, SearchSim, type SimConfig, type SimSnapshot } from '../sim/engine';
import type { LatLng } from '../domain/rules';

type ScenarioId = 'coop' | 'mountain' | 'lost' | 'battery' | 'wide';

const SCENARIOS: Array<{ id: ScenarioId; label: string; text: string }> = [
  { id: 'coop', label: '일반 협력 수색', text: '드론 3대가 구역을 나눠 찾습니다.' },
  { id: 'mountain', label: '산악 지역 수색', text: '산지 지도 위에서 같은 방식으로 찾습니다. 실제 산악 구조가 아닙니다.' },
  { id: 'lost', label: '통신 두절 대응', text: '수색 중 한 대의 통신이 끊기면 다른 드론이 이어받습니다.' },
  { id: 'battery', label: '배터리 부족 대응', text: '한 대의 배터리가 부족해지면 남은 구역을 다시 맡깁니다.' },
  { id: 'wide', label: '다중 드론 대규모 수색', text: '드론 10대가 넓은 구역을 나눕니다.' },
];

function shift(area: LatLng[], dLat: number, dLng: number): LatLng[] {
  return area.map((point) => ({ lat: point.lat + dLat, lng: point.lng + dLng }));
}

function scaleArea(area: LatLng[], factor: number): LatLng[] {
  const lat = area.reduce((sum, point) => sum + point.lat, 0) / area.length;
  const lng = area.reduce((sum, point) => sum + point.lng, 0) / area.length;
  return area.map((point) => ({ lat: lat + (point.lat - lat) * factor, lng: lng + (point.lng - lng) * factor }));
}

function configFor(id: ScenarioId, count: number, advanced: Partial<SimConfig>): SimConfig {
  const base = defaultArea();
  const mountain = id === 'mountain';
  const area = mountain ? shift(scaleArea(base, 0.85), 0.162, -0.012) : id === 'wide' ? scaleArea(base, 1.35) : base;
  const home = { lat: area[0].lat - 0.0006, lng: (area[0].lng + area[1].lng) / 2 };
  const fault = id === 'lost' ? 'lost' : id === 'battery' ? 'battery' : null;
  return defaultConfig({
    droneCount: id === 'wide' ? 10 : count,
    area,
    home,
    altitudeM: mountain ? 55 : 40,
    failAtS: fault ? 36 : null,
    failKind: fault,
    failDroneIndex: 0,
    gpsNoiseM: 0,
    commsDelayMs: 0,
    policy: 'weighted',
    ...advanced,
  });
}

function plainMessage(snap: SimSnapshot | null): string {
  if (!snap) return '시뮬레이터를 준비하고 있습니다.';
  const lost = snap.drones.find((drone) => drone.lost);
  const low = snap.drones.find((drone) => drone.battery <= 15 && !drone.flying);
  const fault = snap.drones.find((drone) => drone.fault);
  const assign = snap.lastAssign.at(-1);
  const winner = snap.drones.find((drone) => drone.id === assign?.droneId);
  if (lost && winner && snap.reassignAt !== null) return `${lost.callsign} 드론의 통신이 끊어졌습니다. ${winner.callsign} 드론이 남은 수색 구역을 이어받습니다.`;
  if (lost) return `${lost.callsign} 드론의 통신이 끊어졌습니다. 남은 구역을 맡을 드론을 찾고 있습니다.`;
  if (fault && winner) return `${fault.callsign} 드론에 고장이 났습니다. ${winner.callsign} 드론이 남은 수색 구역을 이어받습니다.`;
  if (low && winner && snap.reassignAt !== null) return `${low.callsign} 드론의 배터리가 부족합니다. ${winner.callsign} 드론이 남은 수색 구역을 이어받습니다.`;
  if (snap.done) return '이번 모의 수색이 끝났습니다. 촬영한 칸과 확인한 칸은 서로 다릅니다.';
  if (snap.t > 0) return '가상 드론이 맡은 구역을 촬영하고 있습니다.';
  return '시작을 누르면 가상 드론이 구역을 나눠 움직입니다.';
}

export default function PublicSimPage() {
  const [scenario, setScenario] = useState<ScenarioId>('coop');
  const [count, setCount] = useState(3);
  const [speed, setSpeed] = useState(6);
  const [noise, setNoise] = useState(0);
  const [delay, setDelay] = useState(0);
  const [altitude, setAltitude] = useState(40);
  const [policy, setPolicy] = useState<'nearest' | 'weighted'>('weighted');
  const [satellite, setSatellite] = useState(true);
  const [running, setRunning] = useState(false);
  const [demo, setDemo] = useState(false);
  const [wall, setWall] = useState(0);
  const [snap, setSnap] = useState<SimSnapshot | null>(null);
  const [faultAt, setFaultAt] = useState<{ lat: number; lng: number } | null>(null);
  const simRef = useRef<SearchSim | null>(null);
  const demoStarted = useRef(0);
  const demoLock = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const config = useMemo(
    () => configFor(scenario, count, { gpsNoiseM: noise, commsDelayMs: delay, altitudeM: altitude, policy }),
    [scenario, count, noise, delay, altitude, policy],
  );

  const rebuild = (next = config) => {
    const sim = new SearchSim(next);
    simRef.current = sim;
    setSnap(sim.snapshot());
    setFaultAt(null);
    setRunning(false);
    setDemo(false);
    demoLock.current = false;
    setWall(0);
  };

  useEffect(() => {
    if (demoLock.current) return;
    rebuild(config);
  }, [config]);

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      const sim = simRef.current;
      if (!sim) return;
      for (let i = 0; i < speed; i += 1) sim.step();
      const next = sim.snapshot();
      setSnap(next);
      const failed = next.drones.find((drone) => drone.lost || drone.fault || drone.battery <= 15);
      if (failed) setFaultAt({ lat: failed.lat, lng: failed.lng });
      if (demo) setWall((Date.now() - demoStarted.current) / 1000);
      if (next.done || (demo && (Date.now() - demoStarted.current) / 1000 >= 80)) setRunning(false);
    }, 160);
    return () => window.clearInterval(timer);
  }, [running, speed, demo]);

  const startDemo = () => {
    const demoConfig = configFor('lost', 3, { failAtS: 28, failKind: 'lost', policy: 'weighted' });
    demoLock.current = true;
    setScenario('lost');
    setCount(3);
    setSpeed(8);
    const sim = new SearchSim(demoConfig);
    simRef.current = sim;
    setSnap(sim.snapshot());
    setFaultAt(null);
    demoStarted.current = Date.now();
    setWall(0);
    setDemo(true);
    setRunning(true);
  };

  const failNow = () => {
    const sim = simRef.current;
    if (!sim) return;
    const target = sim.drones.find((drone) => drone.flying) ?? sim.drones[0];
    if (!target) return;
    sim.inject(scenario === 'battery' ? 'battery' : 'fault', target.id);
    const next = sim.snapshot();
    setSnap(next);
    setFaultAt({ lat: target.lat, lng: target.lng });
    setRunning(true);
  };

  const last = snap?.lastAssign.at(-1) ?? null;
  const photo = Math.round((snap?.progress.photo ?? 0) * 100);
  const confirmed = Math.round((snap?.progress.search ?? 0) * 100);

  return (
    <PublicShell active="#/lab" dark>
      <div className="sim-page" ref={rootRef}>
        <div className="sim-head">
          <div>
            <p className="sim-label">모의 시뮬레이터 · 실제 기체와 연결되어 있지 않습니다</p>
            <h1>구역을 나눠 찾고, 멈추면 이어받습니다</h1>
          </div>
          <p>시뮬레이션 시간 {snap?.t.toFixed(1) ?? '0.0'}초{demo ? ` · 실제 시연 시간 ${wall.toFixed(0)}초` : ''}</p>
        </div>
        <div className="scenario-row" role="list">
          {SCENARIOS.map((item) => (
            <button key={item.id} type="button" className={scenario === item.id ? 'on' : ''} onClick={() => { setScenario(item.id); if (item.id === 'wide') setCount(10); else if (item.id !== 'mountain') setCount(3); }}>
              <b>{item.label}</b>
              <span>{item.text}</span>
            </button>
          ))}
        </div>
        <div className="sim-stage">
          <SimMap snap={snap} satellite={satellite || scenario === 'mountain'} home={config.home} faultAt={faultAt} />
          <aside>
            <p className="sim-message" role="status">{plainMessage(snap)}</p>
            <p>촬영 {photo}% · 확인 {confirmed}%</p>
            <p className="fine-dark">촬영은 카메라가 지나간 칸이고, 확인은 사람이 수색을 확인한 칸입니다. 이 시뮬레이터의 확인 값은 촬영 이후 검토 단계를 흉내 낸 값입니다.</p>
            <div className="sim-controls">
              <button type="button" onClick={() => setRunning(true)}>시작</button>
              <button type="button" onClick={() => setRunning(false)}>일시정지</button>
              <button type="button" onClick={() => { rebuild(); setRunning(true); }}>다시 시작</button>
              <button type="button" onClick={() => rebuild()}>초기화</button>
              <label>재생 속도 {speed}
                <input type="range" min={1} max={12} value={speed} onChange={(event) => setSpeed(Number(event.target.value))} />
              </label>
              <button type="button" className="danger" onClick={failNow}>드론 고장 발생</button>
              <button type="button" onClick={() => { void rootRef.current?.requestFullscreen?.(); }}>전체화면</button>
              <button type="button" onClick={startDemo}>자동 시연</button>
              <button type="button" onClick={() => setSatellite((value) => !value)}>{satellite ? '일반 지도' : '위성 지도'}</button>
            </div>
            <details>
              <summary>고급 설정</summary>
              <label>드론 수
                <select value={count} onChange={(event) => setCount(Number(event.target.value))}>
                  {[1, 3, 5, 10].map((value) => <option key={value} value={value}>{value}대</option>)}
                </select>
              </label>
              <label>GPS 오차 {noise}m<input type="range" min={0} max={8} step={0.5} value={noise} onChange={(event) => setNoise(Number(event.target.value))} /></label>
              <label>통신 지연 {delay}ms<input type="range" min={0} max={1500} step={50} value={delay} onChange={(event) => setDelay(Number(event.target.value))} /></label>
              <label>고도 {altitude}m<input type="range" min={25} max={70} value={altitude} onChange={(event) => setAltitude(Number(event.target.value))} /></label>
              <label>배정 방식
                <select value={policy} onChange={(event) => setPolicy(event.target.value as 'nearest' | 'weighted')}>
                  <option value="weighted">가중치</option>
                  <option value="nearest">최근접</option>
                </select>
              </label>
            </details>
            {last ? (
              <details>
                <summary>왜 이 드론이 이어받았는지</summary>
                <p>가중치: 거리 {ASSIGN_WEIGHTS.distance}, 도착 {ASSIGN_WEIGHTS.eta}, 배터리 {ASSIGN_WEIGHTS.battery}, 에너지 {ASSIGN_WEIGHTS.energy}, 통신 {ASSIGN_WEIGHTS.link}, 복귀 {ASSIGN_WEIGHTS.rth}. 점수가 낮을수록 먼저 고릅니다.</p>
                <table>
                  <thead><tr><th>기체</th><th>거리</th><th>배터리</th><th>통신</th><th>점수</th></tr></thead>
                  <tbody>
                    {last.ranking.map((row) => (
                      <tr key={row.droneId}>
                        <td>{row.droneId}</td>
                        <td>{Number.isFinite(row.distanceM) ? `${Math.round(row.distanceM)}m` : '—'}</td>
                        <td>{Math.round(row.battery)}%</td>
                        <td>{Math.round(row.link * 100)}%</td>
                        <td>{row.blocked ?? (Number.isFinite(row.score) ? row.score.toFixed(3) : '제외')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            ) : null}
            <p className="fine-dark">가상 장애는 화면 속 계산만 바꿉니다. 실제 기체에 명령을 보내지 않습니다. <a href="#/lab-pro">자세한 시험 화면</a></p>
          </aside>
        </div>
      </div>
    </PublicShell>
  );
}
