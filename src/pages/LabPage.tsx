import { useEffect, useMemo, useRef, useState } from 'react';
import { ringAreaM2 } from '../algo/geo';
import Press from '../components/Press';
import { exportSimGeoJson } from '../export/mission-export';
import MapCanvas from '../mission/MapCanvas';
import { defaultArea, defaultConfig, SearchSim, type SimSnapshot } from '../sim/engine';
import type { Member, Zone } from '../mission/types';
import OpsWorkspace, { dash } from '../ops/OpsWorkspace';
import { ASSIGN_WEIGHTS } from '../algo/assign';
import { reconcileAlerts, type AlertRecord } from '../algo/alert-log';

export default function LabPage({ onHome: _onHome }: { onHome?: () => void }) {
  const [count, setCount] = useState(3);
  const [policy, setPolicy] = useState<'nearest' | 'weighted'>('weighted');
  const [speed, setSpeed] = useState(4);
  const [noise, setNoise] = useState(1.5);
  const [delay, setDelay] = useState(200);
  const [seed, setSeed] = useState(20261219);
  const [altitude, setAltitude] = useState(40);
  const [faultDrone, setFaultDrone] = useState('D01');
  const [faultKind, setFaultKind] = useState<'lost' | 'battery' | 'fault'>('lost');
  const [confirmReset, setConfirmReset] = useState(false);
  const [running, setRunning] = useState(false);
  const simRef = useRef<SearchSim | null>(null);
  const [snap, setSnap] = useState<SimSnapshot | null>(null);
  const area = useMemo(() => defaultArea(), []);
  const [selected, setSelected] = useState('D01');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [alertLog, setAlertLog] = useState<AlertRecord[]>([]);
  const beforeRoute = useRef<Array<{ lat: number; lng: number }>>([]);

  const rebuild = () => {
    const sim = new SearchSim(defaultConfig({
      droneCount: count,
      policy,
      gpsNoiseM: noise,
      commsDelayMs: delay,
      altitudeM: altitude,
      seed,
      failAtS: null,
      failKind: null,
      failDroneIndex: 0,
      speedScale: 1,
    }));
    simRef.current = sim;
    setSnap(sim.snapshot());
    setAlertLog([]);
    beforeRoute.current = [];
    setRunning(false);
  };

  useEffect(() => { rebuild(); }, [count, policy, noise, delay, seed, altitude]);

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      const sim = simRef.current;
      if (!sim) return;
      for (let i = 0; i < speed; i += 1) sim.step();
      const next = sim.snapshot();
      setSnap(next);
      setAlertLog((previous) => reconcileAlerts(previous, next.alerts, Date.now()));
      if (next.done) setRunning(false);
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

  const chosen = snap?.drones.find((drone) => drone.id === selected) ?? snap?.drones[0] ?? null;
  const visible = (snap?.drones ?? []).filter((drone) => {
    const text = `${drone.id} ${drone.callsign}`.toLowerCase();
    if (query && !text.includes(query.toLowerCase())) return false;
    if (filter === 'lost') return drone.lost;
    if (filter === 'flying') return drone.flying;
    if (filter === 'warn') return drone.fault || drone.battery <= 25;
    return true;
  });
  const last = snap?.lastAssign.at(-1) ?? null;

  return (
    <OpsWorkspace
      status={(
        <>
          <b>시뮬레이션 임무</b>
          <span>시뮬 {snap?.t.toFixed(1) ?? '0.0'}s</span>
          <span>시뮬레이션 · 실제 기체 아님</span>
          <span>기체 {snap?.drones.length ?? 0}</span>
          <span>촬영 완료율 {Math.round((snap?.progress.photo ?? 0) * 100)}%</span>
          <span>영상 검토 {Math.round((snap?.progress.review ?? 0) * 100)}%</span>
          <span>확인 {Math.round((snap?.progress.search ?? 0) * 100)}%</span>
          <span>비행 {Math.round((snap?.progress.flight ?? 0) * 100)}%</span>
          <span>경고 {snap?.alerts.length ?? 0}</span>
        </>
      )}
      left={(
        <div className="ops-pane">
          <label>검색<input value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          <label>상태
            <select value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="all">전체</option>
              <option value="flying">비행</option>
              <option value="warn">경고</option>
              <option value="lost">통신 두절</option>
            </select>
          </label>
          <label>대수
            <select value={count} onChange={(event) => setCount(Number(event.target.value))}>
              {[1, 3, 5, 10].map((value) => <option key={value} value={value}>{value}대</option>)}
            </select>
          </label>
          <label>배정
            <select value={policy} onChange={(event) => setPolicy(event.target.value as 'nearest' | 'weighted')}>
              <option value="weighted">가중치</option>
              <option value="nearest">최근접</option>
            </select>
          </label>
          <label>배속 {speed}x<input type="range" min={1} max={12} value={speed} onChange={(event) => setSpeed(Number(event.target.value))} /></label>
          <label>GPS 오차 {noise}m<input type="range" min={0} max={12} step={0.5} value={noise} onChange={(event) => setNoise(Number(event.target.value))} /></label>
          <label>통신 지연 {delay}ms<input type="range" min={0} max={2000} step={50} value={delay} onChange={(event) => setDelay(Number(event.target.value))} /></label>
          <label>시드<input value={seed} onChange={(event) => setSeed(Number(event.target.value) || 0)} /></label>
          <label>고도 {altitude}m<input type="range" min={20} max={80} value={altitude} onChange={(event) => setAltitude(Number(event.target.value))} /></label>
          <p className="sub">면적 {Math.round(ringAreaM2(area)).toLocaleString('ko-KR')}㎡</p>
          <div className="pair">
            <Press onClick={() => setRunning(true)}>시작</Press>
            <button className="press press-quiet" type="button" onClick={() => setRunning(false)}>일시정지</button>
          </div>
          <button className="press press-quiet" type="button" onClick={() => setConfirmReset(true)}>초기화</button>
          {confirmReset ? (
            <div className="confirm-inline">
              <p>초기화하면 현재 시뮬 결과와 이벤트가 삭제됩니다.</p>
              <button type="button" className="press press-danger" onClick={() => { rebuild(); setConfirmReset(false); }}>삭제하고 초기화</button>
              <button type="button" className="press press-quiet" onClick={() => setConfirmReset(false)}>취소</button>
            </div>
          ) : null}
          <label>장애 기체
            <select value={faultDrone} onChange={(event) => setFaultDrone(event.target.value)}>
              {(snap?.drones ?? []).map((drone) => <option key={drone.id} value={drone.id}>{drone.id}</option>)}
            </select>
          </label>
          <label>장애 유형
            <select value={faultKind} onChange={(event) => setFaultKind(event.target.value as 'lost' | 'battery' | 'fault')}>
              <option value="lost">통신 두절</option>
              <option value="battery">배터리 부족</option>
              <option value="fault">기체 고장</option>
            </select>
          </label>
          <button className="press press-danger" type="button" onClick={() => {
            const sim = simRef.current;
            if (!sim) return;
            const failed = sim.drones.find((drone) => drone.id === faultDrone);
            beforeRoute.current = failed?.path ?? [];
            sim.inject(faultKind, faultDrone);
            const next = sim.snapshot();
            setSnap(next);
            setAlertLog((previous) => reconcileAlerts(previous, next.alerts, Date.now()));
          }}>선택 기체에 장애 주입</button>
          {visible.map((drone) => (
            <button key={drone.id} type="button" className="fleet-card" onClick={() => setSelected(drone.id)}>
              <b>{drone.callsign} · {drone.id}</b>
              <span>{drone.lost ? '통신 두절' : drone.fault ? '기체 이상' : drone.flying ? '비행' : '대기'}</span>
              <span>구역 {drone.partitionId ?? '없음'}</span>
            </button>
          ))}
        </div>
      )}
      map={(
        <MapCanvas
          zones={zones}
          points={[]}
          members={members}
          selectedMemberId={selected}
          alertMemberIds={(snap?.alerts ?? []).flatMap((alert) => alert.droneId ? [alert.droneId] : [])}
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
          compare={snap?.reassignAt ? {
            before: beforeRoute.current,
            after: (snap.drones.find((drone) => drone.id === snap.lastAssign.at(-1)?.droneId)?.path ?? []),
            label: '재배정',
          } : null}
          closeUp
          showTools
          showLegend
          onSelectMember={setSelected}
        />
      )}
      right={(
        <div className="ops-pane">
          <h2>{chosen ? `${chosen.callsign} · ${chosen.id}` : '기체 없음'}</h2>
          <p>배터리 {chosen ? `${chosen.battery.toFixed(0)}%` : '— 수신 없음'}</p>
          <p>GPS {chosen ? `${chosen.lat.toFixed(5)}, ${chosen.lng.toFixed(5)}` : '— 수신 없음'}</p>
          <p>고도 {dash(chosen ? Math.round(chosen.alt) : null, 'm')}</p>
          <p>속도 {dash(chosen ? chosen.speed.toFixed(1) : null, 'm/s')}</p>
          <p>방향 {dash(chosen ? Math.round(chosen.heading) : null, '°')}</p>
          <p>통신 지연 {delay}ms · 설정값</p>
          <p>마지막 수신 {chosen ? `${chosen.lastHeardMs.toFixed(1)}s` : '— 수신 없음'}</p>
          <p>배정 {chosen?.partitionId ?? '없음'}</p>
          <p>카메라 시뮬 · 실제 영상 없음</p>
          <p>진행 촬영 완료율 {Math.round((snap?.progress.photo ?? 0) * 100)}%</p>
          <h2>재배정</h2>
          {last ? (
            <div>
              <p>{last.taskId} → {last.droneId ?? '없음'}</p>
              <p>가중치 거리 {ASSIGN_WEIGHTS.distance} · 도착 {ASSIGN_WEIGHTS.eta} · 배터리 {ASSIGN_WEIGHTS.battery} · 에너지 {ASSIGN_WEIGHTS.energy} · 통신 {ASSIGN_WEIGHTS.link} · 복귀 {ASSIGN_WEIGHTS.rth}</p>
              <table>
                <thead><tr><th>기체</th><th>거리</th><th>도착</th><th>배터리</th><th>에너지</th><th>통신</th><th>복귀</th><th>점수</th></tr></thead>
                <tbody>
                  {last.ranking.map((row) => (
                    <tr key={row.droneId}>
                      <td>{row.droneId}</td>
                      <td>{Number.isFinite(row.distanceM) ? `${Math.round(row.distanceM)}m` : '—'}</td>
                      <td>{Number.isFinite(row.etaS) ? `${Math.round(row.etaS)}s` : '—'}</td>
                      <td>{Math.round(row.battery)}%</td>
                      <td>{row.energyWh.toFixed(1)}</td>
                      <td>{Math.round(row.link * 100)}%</td>
                      <td>{row.rthSafe ? '가능' : '불가'}</td>
                      <td>{row.blocked ?? (Number.isFinite(row.score) ? row.score.toFixed(3) : '차단')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p>재배정 기록 없음</p>}
        </div>
      )}
      bottom={(
        <div className="ops-pane">
          <b>진행 중 경고</b>
          {alertLog.filter((alert) => alert.status === 'active').map((alert) => <p key={alert.id}>{alert.level} · {alert.message}</p>)}
          <b>해결된 경고</b>
          {alertLog.filter((alert) => alert.status === 'resolved').slice(0, 6).map((alert) => <p key={`${alert.id}-done`}>{alert.message}</p>)}
          <ol className="event-list">
            {(snap?.events ?? []).slice(-20).reverse().map((event, index) => (
              <li key={`${event.t}-${index}`}>{event.t.toFixed(1)}s · {event.message}</li>
            ))}
          </ol>
          <button className="press press-quiet" type="button" onClick={() => snap && exportSimGeoJson(snap, snap.cells)}>GeoJSON 내보내기</button>
        </div>
      )}
    />
  );
}
