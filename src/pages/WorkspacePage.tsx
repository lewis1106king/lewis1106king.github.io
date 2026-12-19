import { useEffect, useState } from 'react';
import { listMissions } from '../sync/db';
import type { MissionData } from '../mission/types';

export default function WorkspacePage({
  onStart,
  onJoin,
  onLab,
  onBench,
  onOpen,
}: {
  onStart: () => void;
  onJoin: () => void;
  onLab: () => void;
  onBench: () => void;
  onOpen: (code: string) => void;
}) {
  const [missions, setMissions] = useState<MissionData[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    void listMissions().then(setMissions).catch(() => setError('저장된 임무를 읽지 못했습니다.'));
  }, []);

  return (
    <main className="workspace">
      <header>
        <p className="kicker">01 작업공간</p>
        <h1>수색 임무 작업공간</h1>
        <p className="muted">새 임무, 참여, 시뮬레이션, 저장된 임무를 여기서 엽니다. 소개용 지도는 없습니다.</p>
      </header>
      <div className="workspace-actions">
        <button type="button" className="btn primary" onClick={onStart}>새 수색 임무 생성</button>
        <button type="button" className="btn" onClick={onJoin}>기존 임무 참여</button>
        <button type="button" className="btn" onClick={onLab}>시뮬레이션 실행</button>
        <button type="button" className="btn" onClick={onBench}>성능 분석 확인</button>
        <a className="btn" href="#/fleet">기체 연결 및 등록</a>
      </div>
      <section>
        <h2>이 브라우저에 저장된 임무</h2>
        {error ? <p className="error" role="alert">{error}</p> : null}
        {missions === null ? <p className="muted">불러오는 중</p> : null}
        {missions && missions.length === 0 ? <p className="empty">저장된 임무가 없습니다. 새 임무를 만들거나 코드로 참여하세요.</p> : null}
        <ul className="mission-list">
          {(missions ?? []).map((item) => (
            <li key={item.mission.joinCode}>
              <button type="button" onClick={() => onOpen(item.mission.joinCode)}>
                <b>{item.mission.title}</b>
                <span>{item.mission.joinCode}</span>
                <span>기체 {item.members.length} · 구역 {item.zones.length}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
