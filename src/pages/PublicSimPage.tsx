import { useEffect, useMemo, useRef, useState } from 'react';
import { ASSIGN_WEIGHTS } from '../algo/assign';
import PublicShell from '../public/PublicShell';
import SimMap from '../public/SimMap';
import { defaultArea, defaultConfig, SearchSim, type SimConfig, type SimSnapshot } from '../sim/engine';
import type { LatLng } from '../domain/rules';
import { searchPlaces } from '../lib/geocode';
import { ringAreaM2 } from '../algo/geo';
import Sim3D from '../public/Sim3D';
import ThermalView from '../public/ThermalView';
import { saveSimRecord, type SimFrame } from '../sync/sim-records';

type ScenarioId = 'coop' | 'mountain' | 'urban' | 'forest' | 'disaster' | 'lost' | 'battery' | 'fault' | 'multi' | 'wide' | 'missing' | 'custom';

const SCENARIOS: Array<{ id: ScenarioId; label: string; text: string }> = [
  { id: 'coop', label: '일반 협력 수색', text: '드론 3대가 구역을 나눠 찾습니다.' },
  { id: 'mountain', label: '산악', text: '산지 지도입니다. 실제 산악 구조가 아닙니다.' },
  { id: 'urban', label: '도심', text: '도심 지도 위의 모의 수색입니다.' },
  { id: 'forest', label: '산림', text: '숲 지도 위의 모의 수색입니다.' },
  { id: 'disaster', label: '재난', text: '넓은 구역을 빠르게 나눠 찾습니다.' },
  { id: 'lost', label: '통신 두절', text: '한 대의 통신이 끊기면 다른 드론이 이어받습니다.' },
  { id: 'battery', label: '배터리 부족', text: '배터리가 부족해지면 남은 구역을 다시 맡깁니다.' },
  { id: 'fault', label: '기체 고장', text: '한 대가 고장 나면 남은 구역을 다시 맡깁니다.' },
  { id: 'multi', label: '복수 장애', text: '두 대에 서로 다른 장애를 넣습니다.' },
  { id: 'wide', label: '10대 이상', text: '드론 12대가 넓은 구역을 나눕니다.' },
  { id: 'missing', label: '가상 실종자', text: '가상 신호만 표시합니다. 실제 탐지가 아닙니다.' },
  { id: 'custom', label: '사용자 지정', text: '장소를 찾아 구역을 정합니다.' },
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
  const mountain = id === 'mountain' || id === 'forest';
  const area = mountain ? shift(scaleArea(base, 0.85), 0.162, -0.012) : id === 'wide' || id === 'disaster' ? scaleArea(base, 1.35) : id === 'urban' ? shift(base, -0.012, 0.018) : base;
  const home = { lat: area[0].lat - 0.0006, lng: (area[0].lng + area[1].lng) / 2 };
  const fault = id === 'lost' ? 'lost' : id === 'battery' ? 'battery' : id === 'fault' || id === 'multi' ? 'fault' : null;
  return defaultConfig({
    droneCount: id === 'wide' ? 12 : count,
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
  const [wind, setWind] = useState(0);
  const [fog, setFog] = useState(0);
  const [rain, setRain] = useState(0);
  const [batteryRate, setBatteryRate] = useState(1);
  const [commsDrop, setCommsDrop] = useState(0);
  const [view3d, setView3d] = useState(false);
  const [fpv, setFpv] = useState(false);
  const [selected, setSelected] = useState('D01');
  const [place, setPlace] = useState('');
  const [customArea, setCustomArea] = useState<LatLng[] | null>(null);
  const [draft, setDraft] = useState<LatLng[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [signal, setSignal] = useState(false);
  const [found, setFound] = useState<'unknown' | 'found' | 'missed'>('unknown');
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
  const framesRef = useRef<SimFrame[]>([]);

  const config = useMemo(
    () => {
      const next = configFor(scenario, count, { gpsNoiseM: noise, commsDelayMs: delay, policy, windMps: wind, fog, rain, batteryRate, commsDrop });
      if (altitude !== 40) next.altitudeM = altitude;
      if (scenario === 'custom' && customArea) {
        next.area = customArea;
        next.home = { lat: customArea[0].lat - 0.0004, lng: customArea[0].lng };
      }
      return next;
    },
    [scenario, count, noise, delay, altitude, policy, wind, fog, rain, batteryRate, commsDrop, customArea],
  );

  const rebuild = (next = config) => {
    const sim = new SearchSim(next);
    simRef.current = sim;
    setSnap(sim.snapshot());
    framesRef.current = [];
    setFaultAt(null);
    setRunning(false);
    setDemo(false);
    demoLock.current = false;
    setWall(0);
    setFound('unknown');
    setSignal(false);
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
      framesRef.current.push({
        t: next.t,
        photo: next.progress.photo,
        drones: next.drones.map((drone) => ({ id: drone.id, lat: drone.lat, lng: drone.lng, heading: drone.heading, battery: drone.battery, lost: drone.lost, alt: drone.alt, fault: drone.fault })),
      });
      if (framesRef.current.length > 2400) framesRef.current.shift();
      if (scenario === 'multi' && next.t >= 36 && next.drones[1] && !next.drones[1].lost) sim.inject('lost', next.drones[1].id);
      const failed = next.drones.find((drone) => drone.lost || drone.fault || drone.battery <= 15);
      if (failed) setFaultAt({ lat: failed.lat, lng: failed.lng });
      if (scenario === 'missing') {
        const target = { lat: (config.area[0].lat + config.area[2].lat) / 2, lng: (config.area[0].lng + config.area[2].lng) / 2 };
        const near = next.drones.some((drone) => drone.flying && Math.hypot(drone.lat - target.lat, drone.lng - target.lng) < 0.00035);
        if (near) setSignal(true);
      }
      if (next.done) {
        void saveSimRecord({
          id: `${Date.now()}`,
          at: new Date().toISOString(),
          scenario,
          drones: next.drones.length,
          photo: next.progress.photo,
          time: next.t,
          success: next.progress.photo >= 0.999,
          events: next.events.map((event) => ({ t: event.t, message: event.message })),
          frames: framesRef.current.slice(),
          area: config.area,
        });
      }
      if (demo) setWall((Date.now() - demoStarted.current) / 1000);
      if (next.done || (demo && (Date.now() - demoStarted.current) / 1000 >= 80)) setRunning(false);
    }, 160);
    return () => window.clearInterval(timer);
  }, [running, speed, demo, scenario, config.area]);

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
            <button key={item.id} type="button" className={scenario === item.id ? 'on' : ''} onClick={() => { demoLock.current = false; setDemo(false); setRunning(false); setScenario(item.id); setSignal(false); setFound('unknown'); if (item.id === 'wide') setCount(12); else setCount(3); }}>
              <b>{item.label}</b>
              <span>{item.text}</span>
            </button>
          ))}
        </div>
        <div className="sim-stage">
          {view3d ? <Sim3D snap={snap} followId={selected} fpv={fpv} /> : <SimMap snap={snap} satellite={satellite || scenario === 'mountain' || scenario === 'forest'} home={config.home} faultAt={faultAt} onPick={drawing ? (point) => setDraft((current) => [...current, point]) : undefined} />}
          <aside>
            <p className="sim-message" role="status">{plainMessage(snap)}</p>
            <p>촬영 완료율 {photo}% · 영상 검토 {confirmed}%</p>
            <p className="fine-dark">촬영 완료는 카메라가 지나간 칸입니다. 영상 검토는 사람이 화면을 확인하는 단계입니다. 실종자 발견과는 다른 값입니다.</p>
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
              <button type="button" onClick={() => setView3d((value) => !value)}>{view3d ? '2D 지도' : '3D 지도'}</button>
              <button type="button" onClick={() => setFpv((value) => !value)}>{fpv ? '추적 시점' : '1인칭 시점'}</button>
            </div>
            <p>환경 모델: 속도 = max(2, 순항속도 − 바람). 강수와 배터리 배율은 에너지 사용량에 곱합니다. 안개는 촬영 고도를 최대 35% 줄이고 위치 오차를 더합니다. 통신 불안은 매 이동마다 그 확률로 수신 기록을 건너뜁니다. 비행 물리 시뮬레이터가 아닙니다.</p>
            <label>바람 {wind}m/s<input type="range" min={0} max={8} step={0.5} value={wind} onChange={(event) => setWind(Number(event.target.value))} /></label>
            <label>안개 {fog}<input type="range" min={0} max={1} step={0.1} value={fog} onChange={(event) => setFog(Number(event.target.value))} /></label>
            <label>강수 {rain}<input type="range" min={0} max={1} step={0.1} value={rain} onChange={(event) => setRain(Number(event.target.value))} /></label>
            <label>배터리 소모 배율 {batteryRate}<input type="range" min={0.5} max={2} step={0.1} value={batteryRate} onChange={(event) => setBatteryRate(Number(event.target.value))} /></label>
            <label>통신 불안 {commsDrop}<input type="range" min={0} max={0.4} step={0.05} value={commsDrop} onChange={(event) => setCommsDrop(Number(event.target.value))} /></label>
            <label>선택 드론
              <select value={selected} onChange={(event) => setSelected(event.target.value)}>
                {(snap?.drones ?? []).map((drone) => <option key={drone.id} value={drone.id}>{drone.callsign}</option>)}
              </select>
            </label>
            {snap?.drones.filter((drone) => drone.id === selected).map((drone) => (
              <p key={drone.id}>{drone.callsign} · 배터리 {drone.battery.toFixed(0)}% · 속도 {drone.speed.toFixed(1)}m/s · 고도 {drone.alt.toFixed(0)}m · 통신 {Math.round(drone.linkQuality * 100)}% · 구역 {drone.partitionId ?? '없음'}</p>
            ))}
            {scenario === 'custom' ? (
              <div>
                <label>장소<input value={place} onChange={(event) => setPlace(event.target.value)} /></label>
                <button type="button" onClick={() => {
                  void searchPlaces(place).then((hits) => {
                    const hit = hits[0];
                    if (!hit) return;
                    const d = 0.0016;
                    setCustomArea([
                      { lat: hit.lat - d, lng: hit.lng - d },
                      { lat: hit.lat - d, lng: hit.lng + d },
                      { lat: hit.lat + d, lng: hit.lng + d },
                      { lat: hit.lat + d, lng: hit.lng - d },
                    ]);
                  });
                }}>이 위치에 사각형 구역</button>
                <button type="button" onClick={() => { setDrawing(true); setDraft([]); }}>지도에서 다각형 찍기</button>
                <button type="button" disabled={draft.length < 3} onClick={() => { setCustomArea(draft); setDrawing(false); }}>다각형 확정</button>
                <button type="button" onClick={() => { setCustomArea(null); setDraft([]); setDrawing(false); }}>구역 삭제</button>
                <p>{customArea ? `면적 ${Math.round(ringAreaM2(customArea)).toLocaleString('ko-KR')}㎡ · 꼭짓점 ${customArea.length} · 시뮬레이션` : drawing ? `찍은 점 ${draft.length}` : '구역이 아직 없습니다.'}</p>
              </div>
            ) : null}
            {scenario === 'missing' ? (
              <div>
                <p>가상 탐지입니다. 실제 인공지능 판별이 아닙니다.</p>
                <div className="fake-views">
                  <p>가상 카메라 · 실제 영상 없음<br />{signal ? '구역 중앙 근처에 가상 표시' : '신호 없음'}</p>
                  <ThermalView active={signal} />
                </div>
                <button type="button" disabled={!signal} onClick={() => setFound('found')}>발견으로 판단</button>
                <button type="button" onClick={() => setFound('missed')}>미발견으로 판단</button>
                <p>판단 {found === 'unknown' ? '없음' : found === 'found' ? '발견' : '미발견'} · 시뮬 시간 {snap?.t.toFixed(1) ?? '0'}초 · 면적 {Math.round(ringAreaM2(config.area)).toLocaleString('ko-KR')}㎡ · 촬영 완료율 {photo}%</p>
              </div>
            ) : null}
            <details>
              <summary>고급 설정</summary>
              <label>드론 수
                <select value={count} onChange={(event) => setCount(Number(event.target.value))}>
                  {[1, 3, 5, 10, 12].map((value) => <option key={value} value={value}>{value}대</option>)}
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
