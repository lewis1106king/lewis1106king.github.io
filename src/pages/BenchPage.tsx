import { useEffect, useMemo, useState } from 'react';
import { defaultConfig, SearchSim } from '../sim/engine';
import { mean, metricsOf, stdev } from '../sim/metrics';
import PublicShell from '../public/PublicShell';

type Aggregate = {
  droneCount: number;
  policy: string;
  failKind: string;
  n: number;
  completionMean: number;
  completionStd: number;
  overlapMean: number;
  overlapStd: number;
  timeMean: number;
  timeStd: number;
  successRate: number;
  successTimeMean: number | null;
  failTimeMean: number | null;
  timeoutCount: number;
};

type Run = {
  searchTimeS: number;
  completion: number;
  overlapRatio: number;
  distanceByDroneM: number[];
  batteryUsedPct: number[];
  reassignS: number | null;
  outcome: string;
  success: boolean;
};

type Report = {
  seed: number;
  seeds: number[];
  generatedAt: string;
  command: string;
  failAtS: number;
  successRule: string;
  overlapNote: string;
  aggregates: Aggregate[];
  rows: Array<{ droneCount: number; nearest: Run; weighted: Run }>;
};

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export default function BenchPage() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [fault, setFault] = useState('lost');
  const [live, setLive] = useState('');

  useEffect(() => {
    void fetch(`${import.meta.env.BASE_URL}benchmark-results.json`)
      .then((response) => {
        if (!response.ok) throw new Error('측정 결과 파일이 없습니다.');
        return response.json() as Promise<Report>;
      })
      .then(setReport)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : '결과를 읽지 못했습니다.'));
  }, []);

  const headline = useMemo(() => {
    const rows = report?.aggregates ?? [];
    return [3, 5, 10].map((count) => ({
      count,
      nearest: rows.find((row) => row.droneCount === count && row.policy === 'nearest' && row.failKind === fault),
      weighted: rows.find((row) => row.droneCount === count && row.policy === 'weighted' && row.failKind === fault),
    }));
  }, [report, fault]);

  return (
    <PublicShell active="#/bench">
      <main className="plain page-top">
        <h1>성능 검증</h1>
        <p><a href="#/compare">같은 조건의 알고리즘 비교 실행</a></p>
        <button type="button" className="btn-line" onClick={() => {
          const seeds = [20261219, 20261220, 20261221];
          const photos: number[] = [];
          for (const seed of seeds) {
            const sim = new SearchSim(defaultConfig({ seed, droneCount: 10, failAtS: 80, failKind: 'lost', policy: 'weighted', maxTimeS: 400 }));
            const snap = sim.run();
            photos.push(metricsOf(snap, 'weighted', 10, seed, snap.drones.map(() => 90), 400, 'lost').completion);
          }
          setLive(`방금 다시 계산한 10대 가중치 촬영 평균 ${(mean(photos) * 100).toFixed(1)}% · 표준편차 ${(stdev(photos) * 100).toFixed(1)}% · n=${photos.length}. 성공 기준은 바꾸지 않았습니다.`);
        }}>10대 조건을 지금 다시 계산</button>
        {live ? <p>{live}</p> : null}
        <button type="button" className="btn-line" onClick={() => {
          const seeds = [11, 22, 33, 44, 55];
          const fixed: number[] = [];
          const random: number[] = [];
          for (const seed of seeds) {
            const a = new SearchSim(defaultConfig({ seed, droneCount: 3, failAtS: 80, failKind: 'lost', policy: 'weighted', maxTimeS: 900 }));
            const b = new SearchSim(defaultConfig({ seed, droneCount: 3, failAtS: 80, failKind: 'lost', policy: 'weighted', maxTimeS: 900, randomize: true }));
            fixed.push(metricsOf(a.run(), 'weighted', 3, seed, [90, 90, 90], 900, 'lost').completion);
            random.push(metricsOf(b.run(), 'weighted', 3, seed, b.drones.map((drone) => drone.battery), 900, 'lost').completion);
          }
          setLive(`결정론 실험 촬영 평균 ${(mean(fixed) * 100).toFixed(1)}% · 표준편차 ${(stdev(fixed) * 100).toFixed(1)}% · n=${fixed.length}. 무작위 실험 촬영 평균 ${(mean(random) * 100).toFixed(1)}% · 표준편차 ${(stdev(random) * 100).toFixed(1)}% · n=${random.length}. 무작위 실험은 시드가 장애 시각, 대상 기체, 바람, 통신 손실, 초기 배터리를 바꿉니다.`);
        }}>결정론과 무작위 실험 비교</button>
        <p>개선 전 10대 통신두절은 촬영이 99.9%에 못 미쳐 실패했습니다. 남은 칸은 장애 기체 구역이 아니라 다른 구역에 있었고, 배터리 소진과 시간초과는 원인이 아니었습니다. 비행이 멈춘 뒤 미촬영 칸 중심을 다시 지나게 했습니다. 성공 기준은 그대로입니다.</p>
        <button type="button" className="btn-line" onClick={() => {
          const run = (battery: number, scale: number) => {
            const area = defaultConfig().area.map((point) => ({ lat: 37.5021 + (point.lat - 37.5021) * scale, lng: 127.003 + (point.lng - 127.003) * scale }));
            const sim = new SearchSim(defaultConfig({ seed: 20261219, droneCount: 3, policy: 'weighted', failAtS: 80, failKind: 'lost', batteries: [battery, battery, battery], area, maxTimeS: 900 }));
            const snap = sim.run();
            return `${(snap.progress.photo * 100).toFixed(1)}% / ${snap.t.toFixed(1)}초`;
          };
          setLive(`배터리 비교, 3대 가중치, 시드 20261219. 배터리 40%: ${run(40, 1)}. 배터리 90%: ${run(90, 1)}. 면적 비교: 0.7배 ${run(90, 0.7)}. 1.3배 ${run(90, 1.3)}.`);
        }}>배터리별·면적별 비교</button>
        <table>
          <thead><tr><th>개선 전 10대 통신두절, 시드 20261219</th><th>최근접</th><th>가중치</th></tr></thead>
          <tbody>
            <tr><td>촬영</td><td>50.6%</td><td>92.9%</td></tr>
            <tr><td>미촬영 칸</td><td>83 / 168</td><td>12 / 168</td></tr>
            <tr><td>장애 기체 구역 안 미촬영</td><td>0</td><td>0</td></tr>
            <tr><td>다른 구역 안 미촬영</td><td>83</td><td>12</td></tr>
            <tr><td>분할 밖 미촬영</td><td>0</td><td>0</td></tr>
            <tr><td>경계 30m 안 미촬영</td><td>19</td><td>4</td></tr>
            <tr><td>최저 배터리</td><td>66.4%</td><td>66.7%</td></tr>
            <tr><td>시간초과</td><td>아님, 304.0초 정지</td><td>아님, 304.5초 정지</td></tr>
            <tr><td>중복</td><td>15.3%</td><td>80.1%</td></tr>
          </tbody>
        </table>
        <table>
          <thead><tr><th>개선 후 10대 통신두절, 시드 20261219</th><th>최근접</th><th>가중치</th></tr></thead>
          <tbody>
            <tr><td>촬영</td><td>100.0%</td><td>100.0%</td></tr>
            <tr><td>미촬영 칸</td><td>0 / 168</td><td>0 / 168</td></tr>
            <tr><td>시간</td><td>761.5초</td><td>363.0초</td></tr>
            <tr><td>중복</td><td>11.9%</td><td>74.4%</td></tr>
            <tr><td>결과</td><td>촬영 완료</td><td>촬영 완료</td></tr>
          </tbody>
        </table>
        <p>개선 후 같은 시드에서 10대 통신두절은 촬영 100%로 성공했습니다. 1대는 유일한 기체가 멈추면 다시 비행할 기체가 없어 촬영 약 5.8%로 실패합니다. 표준편차가 0에 가까운 것은 시드가 달라도 같은 구역과 같은 경로 계산이 반복되기 때문입니다.</p>
        <p className="notice">아래 숫자는 실제 비행 결과가 아닙니다. 같은 조건의 시뮬레이션을 여러 번 돌린 측정값입니다.</p>
        {error ? <p role="alert">{error}</p> : null}
        {!report && !error ? <p>측정 결과를 불러오는 중입니다.</p> : null}
        {report ? (
          <>
            <p>성공은 촬영이 99.9% 이상이고, 제한 시간 안에 끝난 경우만입니다. 촬영이 조금 모자라면 실패입니다.</p>
            <label>가정한 문제
              <select value={fault} onChange={(event) => setFault(event.target.value)}>
                <option value="lost">통신 두절</option>
                <option value="battery">배터리 부족</option>
                <option value="fault">기체 고장</option>
              </select>
            </label>
            <div className="compare">
              {headline.map((item) => (
                <article key={item.count}>
                  <h2>드론 {item.count}대</h2>
                  <p>가까운 드론만 고르기: 촬영 {item.nearest ? `${pct(item.nearest.completionMean)} ± ${pct(item.nearest.completionStd)}` : '—'} · 성공 {item.nearest ? pct(item.nearest.successRate) : '—'} · n={item.nearest?.n ?? '—'}</p>
                  <p>여러 조건을 함께 보기: 촬영 {item.weighted ? `${pct(item.weighted.completionMean)} ± ${pct(item.weighted.completionStd)}` : '—'} · 성공 {item.weighted ? pct(item.weighted.successRate) : '—'} · n={item.weighted?.n ?? '—'}</p>
                  <p>걸린 시간 평균: 가까운 쪽 {item.nearest ? `${item.nearest.timeMean.toFixed(1)}초` : '—'}, 함께 보기 {item.weighted ? `${item.weighted.timeMean.toFixed(1)}초` : '—'}</p>
                </article>
              ))}
            </div>
            <p>촬영이 99.9%에 못 미치거나 시간이 넘치면 성공으로 세지 않습니다. 구역을 잘게 나누면 이웃 드론의 카메라 범위가 겹칠 수 있습니다.</p>
            <p>
              <button type="button" className="btn-line" onClick={() => {
                const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = 'benchmark-results.json';
                link.click();
                URL.revokeObjectURL(url);
              }}>JSON 내려받기</button>
              <button type="button" className="btn-line" onClick={() => {
                const lines = ['droneCount,policy,failKind,n,completionMean,completionStd,overlapMean,successRate', ...report.aggregates.map((row) => `${row.droneCount},${row.policy},${row.failKind},${row.n},${row.completionMean},${row.completionStd},${row.overlapMean},${row.successRate}`)];
                const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = 'benchmark-results.csv';
                link.click();
                URL.revokeObjectURL(url);
              }}>CSV 내려받기</button>
            </p>
            <svg viewBox="0 0 320 120" width="100%" height="120" role="img" aria-label="대수별 가중치 촬영 완료율 선그래프">
              <polyline fill="none" stroke="#1d4ed8" strokeWidth="2" points={headline.map((item, index) => `${20 + index * 90},${110 - (item.weighted?.completionMean ?? 0) * 90}`).join(' ')} />
              {headline.map((item, index) => <text key={item.count} x={20 + index * 90} y="118" fontSize="10">{item.count}대</text>)}
            </svg>
            <div className="bars" aria-label="촬영 완료율 막대">
              {headline.map((item) => (
                <p key={`bar-${item.count}`}>드론 {item.count}대 가중치 촬영 {item.weighted ? pct(item.weighted.completionMean) : '—'}
                  <span style={{ display: 'block', height: 10, width: `${Math.round((item.weighted?.completionMean ?? 0) * 100)}%`, background: '#1d4ed8' }} />
                </p>
              ))}
            </div>
            <details>
              <summary>자세한 측정값 보기</summary>
              <p>시드 {report.seeds.join(', ')} · 문제 발생 {report.failAtS}초 · {report.command} · {report.generatedAt}</p>
              <p>{report.successRule}</p>
              <p>{report.overlapNote}</p>
              <table>
                <thead>
                  <tr><th>대수</th><th>방식</th><th>n</th><th>촬영</th><th>겹침</th><th>시간</th><th>성공률</th><th>시간 초과</th></tr>
                </thead>
                <tbody>
                  {report.aggregates.filter((row) => row.failKind === fault).map((row) => (
                    <tr key={`${row.droneCount}-${row.policy}`}>
                      <td>{row.droneCount}</td>
                      <td>{row.policy === 'nearest' ? '최근접' : '가중치'}</td>
                      <td>{row.n}</td>
                      <td>{pct(row.completionMean)} ± {pct(row.completionStd)}</td>
                      <td>{pct(row.overlapMean)} ± {pct(row.overlapStd)}</td>
                      <td>{row.timeMean.toFixed(1)} ± {row.timeStd.toFixed(1)}초</td>
                      <td>{pct(row.successRate)}</td>
                      <td>{row.timeoutCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h2>기준 시드 {report.seed}의 거리, 배터리, 재배정 시간</h2>
              <p>이 표는 여러 시드 평균이 아니라 기준 시드 한 번의 통신 두절 기록입니다. 저장된 결과 파일의 개별 행이 그 조건만 담고 있기 때문입니다.</p>
              <table>
                <thead>
                  <tr><th>대수</th><th>방식</th><th>비행거리</th><th>배터리 사용</th><th>재배정</th><th>결과</th></tr>
                </thead>
                <tbody>
                  {report.rows.flatMap((row) => ([['최근접', row.nearest], ['가중치', row.weighted]] as const).map(([label, run]) => (
                    <tr key={`${row.droneCount}-${label}`}>
                      <td>{row.droneCount}</td>
                      <td>{label}</td>
                      <td>{Math.round(run.distanceByDroneM.reduce((sum, value) => sum + value, 0)).toLocaleString('ko-KR')}m</td>
                      <td>{run.batteryUsedPct.map((value) => `${value.toFixed(1)}%`).join(', ')}</td>
                      <td>{run.reassignS === null ? '—' : `${run.reassignS.toFixed(1)}초`}</td>
                      <td>{run.success ? '성공' : '실패'} · {run.outcome}</td>
                    </tr>
                  )))}
                </tbody>
              </table>
            </details>
          </>
        ) : null}
      </main>
    </PublicShell>
  );
}
