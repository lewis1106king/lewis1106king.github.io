import { useEffect, useState } from 'react';
import Press from '../components/Press';

type Metrics = {
  policy: string;
  droneCount: number;
  seed: number;
  searchTimeS: number;
  completion: number;
  overlapRatio: number;
  distanceByDroneM: number[];
  batteryUsedPct: number[];
  detectS: number | null;
  reassignS: number | null;
  recoverS: number | null;
  success: boolean;
};

type Report = {
  seed: number;
  generatedAt: string;
  command: string;
  failAtS: number;
  failKind: string;
  rows: Array<{ droneCount: number; nearest: Metrics; weighted: Metrics }>;
};

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function num(value: number | null, digits = 1): string {
  return value === null ? '—' : value.toFixed(digits);
}

function Bar({ label, nearest, weighted, max }: { label: string; nearest: number; weighted: number; max: number }) {
  const n = max > 0 ? (nearest / max) * 100 : 0;
  const w = max > 0 ? (weighted / max) * 100 : 0;
  return (
    <div className="bench-bar">
      <span>{label}</span>
      <div>
        <i className="near" style={{ width: `${n}%` }} />
        <b>최근접 {nearest.toFixed(1)}</b>
      </div>
      <div>
        <i className="weight" style={{ width: `${w}%` }} />
        <b>가중치 {weighted.toFixed(1)}</b>
      </div>
    </div>
  );
}

export default function BenchPage({ onHome }: { onHome: () => void }) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    void fetch(`${import.meta.env.BASE_URL}benchmark-results.json`)
      .then((response) => {
        if (!response.ok) throw new Error('측정 결과 파일이 없습니다. pnpm bench를 먼저 실행하세요.');
        return response.json() as Promise<Report>;
      })
      .then(setReport)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : '결과를 읽지 못했습니다.'));
  }, []);

  return (
    <main className="bench-page">
      <button className="text-link back" type="button" onClick={onHome}>홈</button>
      <p className="eyebrow">정량 검증 · 시뮬레이션</p>
      <h1>최근접 배정과 가중치 배정</h1>
      <p className="sub">아래 숫자는 브라우저가 지어낸 값이 아니라, 같은 시드로 헤드리스 시뮬레이터를 돌려 저장한 측정값입니다. 실제 비행 기록이 아닙니다.</p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {!report && !error ? <p className="sub">측정 결과를 불러오는 중입니다.</p> : null}
      {report ? (
        <>
          <p className="sub">시드 {report.seed} · 명령 `{report.command}` · 생성 {report.generatedAt} · {report.failAtS}초에 1번 기체 {report.failKind} 주입</p>
          <div className="bench-table-wrap">
            <table className="bench-table">
              <thead>
                <tr>
                  <th>대수</th>
                  <th>방식</th>
                  <th>시간(s)</th>
                  <th>촬영완료</th>
                  <th>중복</th>
                  <th>감지(s)</th>
                  <th>재배정(s)</th>
                  <th>복구(s)</th>
                  <th>성공</th>
                  <th>거리(m)</th>
                  <th>배터리(%p)</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.flatMap((row) => [row.nearest, row.weighted].map((run) => (
                  <tr key={`${row.droneCount}-${run.policy}`}>
                    <td>{row.droneCount}</td>
                    <td>{run.policy === 'weighted' ? '가중치' : '최근접'}</td>
                    <td>{num(run.searchTimeS)}</td>
                    <td>{pct(run.completion)}</td>
                    <td>{pct(run.overlapRatio)}</td>
                    <td>{num(run.detectS)}</td>
                    <td>{num(run.reassignS)}</td>
                    <td>{num(run.recoverS)}</td>
                    <td>{run.success ? '성공' : '실패'}</td>
                    <td>{Math.round(run.distanceByDroneM.reduce((sum, item) => sum + item, 0))}</td>
                    <td>{run.batteryUsedPct.reduce((sum, item) => sum + item, 0).toFixed(1)}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
          <section className="bench-charts">
            {report.rows.map((row) => (
              <article key={row.droneCount}>
                <h2>드론 {row.droneCount}대</h2>
                <Bar label="수색 시간(s)" nearest={row.nearest.searchTimeS} weighted={row.weighted.searchTimeS} max={Math.max(row.nearest.searchTimeS, row.weighted.searchTimeS)} />
                <Bar label="촬영 완료율(%)" nearest={row.nearest.completion * 100} weighted={row.weighted.completion * 100} max={100} />
                <Bar label="중복 비율(%)" nearest={row.nearest.overlapRatio * 100} weighted={row.weighted.overlapRatio * 100} max={100} />
              </article>
            ))}
          </section>
          <p className="sub">재배정 0.0초는 시뮬레이터가 이상을 감지한 같은 틱에서 알고리즘을 다시 돌렸다는 뜻입니다. 실제 무선 재배정 지연이 아닙니다. 1대 시나리오는 유일한 기체가 두절되면 이어받을 기체가 없어 실패합니다.</p>
        </>
      ) : null}
      <Press onClick={onHome}>홈으로</Press>
    </main>
  );
}
