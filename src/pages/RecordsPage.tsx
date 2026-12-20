import { useEffect, useState } from 'react';
import PublicShell from '../public/PublicShell';
import SimMap from '../public/SimMap';
import { listSimRecords, type SimRecord } from '../sync/sim-records';
import type { SimSnapshot } from '../sim/engine';
import { defaultConfig } from '../sim/engine';

function snapshotOf(record: SimRecord, frameIndex: number): SimSnapshot {
  const frame = record.frames[frameIndex] ?? record.frames[0];
  const base = defaultConfig();
  return {
    t: frame?.t ?? 0,
    drones: (frame?.drones ?? []).map((drone) => ({
      id: drone.id,
      callsign: drone.id,
      airframe: 'multicopter',
      lat: drone.lat,
      lng: drone.lng,
      alt: drone.alt ?? 0,
      heading: drone.heading,
      speed: 0,
      battery: drone.battery,
      cruiseMps: 8,
      linkQuality: drone.lost ? 0 : 0.9,
      fault: drone.fault ?? false,
      lost: drone.lost,
      gpsNoiseM: 0,
      commsDelayMs: 0,
      lastHeardMs: frame?.t ?? 0,
      trail: record.frames.slice(0, frameIndex + 1).flatMap((item) => {
        const found = item.drones.find((entry) => entry.id === drone.id);
        return found ? [{ lat: found.lat, lng: found.lng }] : [];
      }),
      path: [],
      pathIndex: 0,
      partitionId: null,
      distanceM: 0,
      flying: !drone.lost,
    })),
    partitions: record.area.length >= 3 ? [{ id: 'area', index: 0, path: record.area, areaM2: 0, center: record.area[0] }] : [],
    cells: [],
    progress: { flight: 0, photo: frame?.photo ?? 0, search: 0, review: 0, cells: 0, photographed: 0, confirmed: 0, overlapCells: 0 },
    alerts: [],
    events: [],
    lastAssign: [],
    detectAt: null,
    reassignAt: null,
    recoverAt: null,
    done: false,
  };
}

export default function RecordsPage() {
  const [rows, setRows] = useState<SimRecord[]>([]);
  const [active, setActive] = useState<SimRecord | null>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    void listSimRecords().then(setRows).catch(() => setRows([]));
  }, []);

  useEffect(() => {
    if (!playing || !active) return undefined;
    const timer = window.setInterval(() => {
      setFrame((value) => {
        if (value + 1 >= active.frames.length) {
          setPlaying(false);
          return value;
        }
        return value + 1;
      });
    }, 200);
    return () => window.clearInterval(timer);
  }, [playing, active]);

  const download = (name: string, text: string, type: string) => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PublicShell active="#/guide">
      <main className="plain page-top">
        <h1>모의 기록</h1>
        <p>경로와 이벤트는 이 브라우저 IndexedDB에 저장됩니다. 성공 기준은 촬영 99.9% 이상입니다.</p>
        <button type="button" className="btn-line" onClick={() => download('teams-records.json', JSON.stringify(rows, null, 2), 'application/json')}>JSON</button>
        <button type="button" className="btn-line" onClick={() => download('teams-records.csv', ['at,scenario,drones,photo,time,success', ...rows.map((row) => `${row.at},${row.scenario},${row.drones},${row.photo},${row.time},${row.success}`)].join('\n'), 'text/csv')}>CSV</button>
        <button type="button" className="btn-line" disabled={rows.length === 0} onClick={() => {
          const row = active ?? rows[0];
          if (!row) return;
          const host = document.querySelector('.sim-map') as HTMLElement | null;
          void (async () => {
            const [{ downloadPdfReport }, { default: html2canvas }] = await Promise.all([
              import('../export/pdf-report'),
              import('html2canvas'),
            ]);
            const map = host ? await html2canvas(host, { useCORS: true, logging: false }) : null;
            await downloadPdfReport({
            title: 'TEAM S 모의 시연 보고서',
            lines: [
              `기록 시각 ${row.at}`,
              `시나리오 ${row.scenario} · 드론 ${row.drones}대`,
              `촬영 ${(row.photo * 100).toFixed(1)}% · 시뮬 시간 ${row.time.toFixed(1)}초`,
              `결과 ${row.success ? '성공' : '실패'} · 성공 기준 촬영 99.9% 이상`,
              '한계: 시뮬레이션이며 실제 비행 기록이 아닙니다.',
              '설정: 브라우저 모의 엔진, 공개 지도 타일',
              '시뮬 버전: v2-20261220',
              ...row.events.slice(0, 8).map((event) => `${event.t.toFixed(1)}초 ${event.message}`),
            ],
            mapCanvas: map,
          });
          })();
        }}>PDF 보고서</button>
        <table>
          <thead><tr><th>시각</th><th>시나리오</th><th>대수</th><th>촬영</th><th>시간</th><th>결과</th><th>재생</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.at}</td><td>{row.scenario}</td><td>{row.drones}</td><td>{(row.photo * 100).toFixed(1)}%</td><td>{row.time.toFixed(1)}초</td><td>{row.success ? '성공' : '실패'}</td>
                <td><button type="button" onClick={() => { setActive(row); setFrame(0); setPlaying(true); }}>재생</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <p>아직 기록이 없습니다. 시뮬레이터를 끝까지 실행하면 저장됩니다.</p> : null}
        {active ? (
          <div>
            <p>재생 {frame + 1}/{active.frames.length} · 시뮬 {(active.frames[frame]?.t ?? 0).toFixed(1)}초</p>
            <SimMap snap={snapshotOf(active, frame)} satellite={false} home={active.area[0] ?? defaultConfig().home} />
          </div>
        ) : null}
      </main>
    </PublicShell>
  );
}
