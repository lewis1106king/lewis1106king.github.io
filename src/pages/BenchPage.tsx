import { useEffect, useMemo, useState } from 'react';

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
  photoCompleteCount: number;
};

type Report = {
  seed: number;
  seeds: number[];
  generatedAt: string;
  command: string;
  successRule: string;
  overlapNote: string;
  aggregates: Aggregate[];
  rows: Array<{ droneCount: number; nearest: { completion: number; overlapRatio: number; searchTimeS: number; outcome: string; success: boolean }; weighted: { completion: number; overlapRatio: number; searchTimeS: number; outcome: string; success: boolean } }>;
};

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export default function BenchPage() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [fault, setFault] = useState('lost');
  const [policy, setPolicy] = useState<'nearest' | 'weighted'>('weighted');

  useEffect(() => {
    void fetch(`${import.meta.env.BASE_URL}benchmark-results.json`)
      .then((response) => {
        if (!response.ok) throw new Error('측정 결과 파일이 없습니다.');
        return response.json() as Promise<Report>;
      })
      .then(setReport)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : '결과를 읽지 못했습니다.'));
  }, []);

  const rows = useMemo(
    () => (report?.aggregates ?? []).filter((row) => row.failKind === fault && row.policy === policy),
    [report, fault, policy],
  );

  return (
    <main className="analytics">
      <p className="kicker">08 성능 분석</p>
      <h1>최근접 배정과 가중치 배정</h1>
      <p className="muted">표시 값은 `pnpm bench`가 저장한 측정값입니다. 성공·실패 임무의 시간을 한 줄로 섞어 비교하지 않습니다.</p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {report ? (
        <>
          <p className="muted">시드 {report.seeds.join(', ')} · {report.command} · {report.generatedAt}</p>
          <p>{report.successRule}</p>
          <p>{report.overlapNote}</p>
          <div className="filters">
            <label>장애
              <select value={fault} onChange={(event) => setFault(event.target.value)}>
                <option value="lost">통신 두절</option>
                <option value="battery">배터리 부족</option>
                <option value="fault">기체 고장</option>
              </select>
            </label>
            <label>방식
              <select value={policy} onChange={(event) => setPolicy(event.target.value as 'nearest' | 'weighted')}>
                <option value="weighted">가중치</option>
                <option value="nearest">최근접</option>
              </select>
            </label>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>대수</th><th>n</th><th>촬영 평균±편차</th><th>중복 평균±편차</th><th>성공률</th><th>성공 시간 평균</th><th>실패 시간 평균</th><th>시간초과</th><th>촬영완료</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.droneCount}-${row.policy}-${row.failKind}`}>
                    <td>{row.droneCount}</td>
                    <td>{row.n}</td>
                    <td>{pct(row.completionMean)} ± {pct(row.completionStd)}</td>
                    <td>{pct(row.overlapMean)} ± {pct(row.overlapStd)}</td>
                    <td>{pct(row.successRate)}</td>
                    <td>{row.successTimeMean === null ? '—' : `${row.successTimeMean.toFixed(1)}s`}</td>
                    <td>{row.failTimeMean === null ? '—' : `${row.failTimeMean.toFixed(1)}s`}</td>
                    <td>{row.timeoutCount}</td>
                    <td>{row.photoCompleteCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2>기준 시드 {report.seed} · 통신 두절</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>대수</th><th>방식</th><th>시간</th><th>촬영</th><th>중복</th><th>결과</th><th>성공</th></tr>
              </thead>
              <tbody>
                {report.rows.flatMap((row) => [row.nearest, row.weighted].map((run, index) => (
                  <tr key={`${row.droneCount}-${index}`}>
                    <td>{row.droneCount}</td>
                    <td>{index === 0 ? '최근접' : '가중치'}</td>
                    <td>{run.searchTimeS.toFixed(1)}s</td>
                    <td>{pct(run.completion)}</td>
                    <td>{pct(run.overlapRatio)}</td>
                    <td>{run.outcome}</td>
                    <td>{run.success ? '성공' : '실패'}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        </>
      ) : <p className="muted">측정 결과를 불러오는 중</p>}
    </main>
  );
}
