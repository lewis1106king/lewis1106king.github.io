import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { loadLook, saveLook } from '../lib/look-store';
import { listMissions } from '../sync/db';

function MiniStatus() {
  const [text, setText] = useState('진행 임무 없음');
  useEffect(() => {
    const tick = () => {
      void listMissions().then((rows) => {
        const mission = rows[0];
        if (!mission) {
          setText('진행 임무 없음');
          return;
        }
        const flying = mission.members.filter((member) => member.droneStatus === 'flying').length;
        const lost = mission.members.filter((member) => member.droneStatus === 'lost').length;
        setText(`${mission.mission.title} · 비행 ${flying} · 두절 ${lost}`);
      });
    };
    tick();
    const timer = window.setInterval(tick, 4000);
    return () => window.clearInterval(timer);
  }, []);
  return <span>{text}</span>;
}

export type NavId = 'workspace' | 'plan' | 'ops' | 'lab' | 'fleet' | 'evidence' | 'logs' | 'bench' | 'settings';

const ITEMS: Array<{ id: NavId; href: string; label: string }> = [
  { id: 'workspace', href: '#/workspace', label: '작업공간' },
  { id: 'plan', href: '#/start', label: '임무 계획' },
  { id: 'ops', href: '#/ops', label: '실시간 관제' },
  { id: 'lab', href: '#/lab-pro', label: '시뮬레이션' },
  { id: 'fleet', href: '#/fleet', label: '기체 관리' },
  { id: 'evidence', href: '#/evidence', label: '영상·증거' },
  { id: 'logs', href: '#/logs', label: '비행 기록' },
  { id: 'bench', href: '#/bench', label: '성능 분석' },
  { id: 'settings', href: '#/settings', label: '설정' },
];

export default function AppShell({
  active,
  status,
  children,
}: {
  active: NavId;
  status?: string;
  children: ReactNode;
}) {
  const night = loadLook().night;
  return (
    <div className="shell">
      <nav className="shell-nav" aria-label="전역 메뉴">
        <a className="shell-brand" href="#/">소개</a>
        {ITEMS.map((item) => (
          <a key={item.id} className={item.id === active ? 'on' : ''} href={item.href}>{item.label}</a>
        ))}
        <button
          type="button"
          className="shell-theme"
          onClick={() => {
            const look = loadLook();
            saveLook({ ...look, night: !look.night });
          }}
        >
          {night ? '밝은 화면' : '어두운 화면'}
        </button>
      </nav>
      <div className="shell-status" role="status">
        <span>개발·시연 환경</span>
        <span>공개 MQTT 중계 · 서버 인증 없음</span>
        <span>브라우저 권한은 이 기기에서만 적용</span>
        {status ? <span>{status}</span> : <MiniStatus />}
      </div>
      <div className="shell-body">{children}</div>
    </div>
  );
}
