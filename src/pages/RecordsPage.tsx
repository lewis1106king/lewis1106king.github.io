import { useState } from 'react';
import PublicShell from '../public/PublicShell';

type RecordRow = { at: string; scenario: string; drones: number; photo: number; time: number; success: boolean };

function load(): RecordRow[] {
  try {
    return JSON.parse(localStorage.getItem('teams-records') ?? '[]') as RecordRow[];
  } catch {
    return [];
  }
}

export default function RecordsPage() {
  const [rows] = useState(load);
  const download = (name: string, text: string, type: string) => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  };
  const report = () => {
    const body = rows.map((row) => `<tr><td>${row.at}</td><td>${row.scenario}</td><td>${row.drones}</td><td>${(row.photo * 100).toFixed(1)}%</td><td>${row.time.toFixed(1)}</td><td>${row.success ? '성공' : '실패'}</td></tr>`).join('');
    download('teams-report.html', `<!doctype html><meta charset="utf-8"><title>모의 시연 기록</title><h1>모의 시연 기록</h1><p>시뮬레이션 결과입니다. 실제 비행 기록이 아닙니다. 성공은 촬영 99.9% 이상입니다.</p><table border="1"><tr><th>시각</th><th>시나리오</th><th>대수</th><th>촬영</th><th>시간</th><th>결과</th></tr>${body}</table><p>한계: 공개 지도, 단순 환경 모델, 실제 기체 없음.</p>`, 'text/html');
  };
  return (
    <PublicShell active="#/guide">
      <main className="plain page-top">
        <h1>모의 기록</h1>
        <p>이 브라우저에 저장된 시뮬레이션 기록입니다.</p>
        <button type="button" className="btn-line" onClick={() => download('teams-records.json', JSON.stringify(rows, null, 2), 'application/json')}>JSON</button>
        <button type="button" className="btn-line" onClick={() => download('teams-records.csv', ['at,scenario,drones,photo,time,success', ...rows.map((row) => `${row.at},${row.scenario},${row.drones},${row.photo},${row.time},${row.success}`)].join('\n'), 'text/csv')}>CSV</button>
        <button type="button" className="btn-line" onClick={report}>보고서 HTML</button>
        <p>브라우저 인쇄로 PDF 저장을 할 수 있습니다. 전용 PDF 생성기는 없습니다. 지도 위 시간 재생은 아직 요약 기록만 저장합니다.</p>
        <table>
          <thead><tr><th>시각</th><th>시나리오</th><th>대수</th><th>촬영</th><th>시간</th><th>결과</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.at}><td>{row.at}</td><td>{row.scenario}</td><td>{row.drones}</td><td>{(row.photo * 100).toFixed(1)}%</td><td>{row.time.toFixed(1)}초</td><td>{row.success ? '성공' : '실패'}</td></tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <p>아직 기록이 없습니다. 시뮬레이터를 끝까지 실행하면 저장됩니다.</p> : null}
      </main>
    </PublicShell>
  );
}
