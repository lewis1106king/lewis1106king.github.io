import { useEffect, useState } from 'react';
import { listMissions } from '../sync/db';
import type { MissionData } from '../mission/types';
import LookDialog from '../components/LookDialog';

function useLatestMission() {
  const [mission, setMission] = useState<MissionData | null | undefined>(undefined);
  useEffect(() => {
    void listMissions().then((rows) => setMission(rows[0] ?? null));
  }, []);
  return mission;
}

export function FleetPage() {
  const mission = useLatestMission();
  const [selected, setSelected] = useState<string | null>(null);
  if (mission === undefined) return <main className="workspace"><p>불러오는 중</p></main>;
  if (!mission) return <main className="workspace"><h1>기체 관리</h1><p className="empty">열린 임무가 없습니다. 먼저 임무를 만들거나 참여하세요.</p></main>;
  const drone = mission.members.find((member) => member.userId === selected) ?? mission.members[0];
  return (
    <main className="split-page">
      <section>
        <h1>기체 관리</h1>
        <p className="muted">가상 기체와 실제 하드웨어는 연결 방식이 다릅니다. DJI 소비자 기체는 이 브라우저에서 직접 연결되지 않습니다.</p>
        <ul className="mission-list">
          {mission.members.map((member) => (
            <li key={member.userId}>
              <button type="button" onClick={() => setSelected(member.userId)}>
                <b>{member.callsign}</b>
                <span>{member.droneName || '유형 미등록'}</span>
                <span>{member.droneStatus}</span>
                <span>배터리 {member.battery === null ? '데이터 없음' : `${member.battery}%`}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <aside>
        <h2>{drone?.callsign ?? '선택 없음'}</h2>
        <p>ID {drone?.userId ?? '—'}</p>
        <p>역할 {drone?.role ?? '—'}</p>
        <p>위치 {drone?.lat == null || drone.lng == null ? '수신 없음' : `${drone.lat.toFixed(5)}, ${drone.lng.toFixed(5)}`}</p>
        <p>고도 {drone?.alt == null ? '수신 없음' : `${Math.round(drone.alt)}m`}</p>
        <p>구분 {drone?.droneName?.startsWith('hw:') ? '실제 하드웨어' : '가상 또는 미등록'}</p>
        <p>유형 멀티콥터: 시뮬 지원, MAVLink 연결 시 텔레메트리. 무인비행기·VTOL: 시뮬 수치만. 무인헬리콥터·사용자 정의: 제어 미지원.</p>
        <p>배터리 {drone?.battery == null ? '— 수신 없음' : `${drone.battery}%`}</p>
      </aside>
    </main>
  );
}

export function EvidencePage() {
  const mission = useLatestMission();
  if (!mission) return <main className="workspace"><h1>영상 및 수색 증거</h1><p className="empty">저장된 임무가 없습니다.</p></main>;
  return (
    <main className="workspace">
      <h1>영상 및 수색 증거</h1>
      <p className="muted">사진 원본은 이 브라우저에만 저장합니다. 공개 MQTT 중계로는 올리지 않습니다.</p>
      {mission.photos.length === 0 ? <p className="empty">저장된 사진이 없습니다.</p> : null}
      <div className="evidence-grid">
        {mission.photos.map((photo) => (
          <figure key={photo.id}>
            {photo.url ? <img src={photo.url} alt="" /> : <p>이 기기에는 원본이 없습니다.</p>}
            <figcaption>{photo.zoneId}</figcaption>
          </figure>
        ))}
      </div>
    </main>
  );
}

export function LogsPage() {
  const mission = useLatestMission();
  if (!mission) return <main className="workspace"><h1>비행 기록</h1><p className="empty">저장된 임무가 없습니다.</p></main>;
  return (
    <main className="workspace">
      <h1>비행 기록</h1>
      <ol className="event-list">
        {mission.events.map((event) => <li key={event.id}>{event.createdAt} · {event.message}</li>)}
      </ol>
      {mission.events.length === 0 ? <p className="empty">기록된 이벤트가 없습니다.</p> : null}
    </main>
  );
}

export function SettingsPage() {
  const [open, setOpen] = useState(true);
  return (
    <main className="workspace">
      <h1>설정</h1>
      <p className="muted">화면 설정은 이 브라우저에만 저장됩니다.</p>
      {open ? <LookDialog onClose={() => setOpen(false)} /> : <button type="button" className="btn" onClick={() => setOpen(true)}>화면 설정 열기</button>}
    </main>
  );
}
