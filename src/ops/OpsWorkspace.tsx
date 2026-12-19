import { useState, type ReactNode } from 'react';

export default function OpsWorkspace({
  status,
  left,
  map,
  right,
  bottom,
  drawer,
}: {
  status: ReactNode;
  left: ReactNode;
  map: ReactNode;
  right: ReactNode;
  bottom: ReactNode;
  drawer?: ReactNode;
}) {
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [bottomOpen, setBottomOpen] = useState(true);
  const [leftW, setLeftW] = useState(240);
  const [rightW, setRightW] = useState(280);
  const [bottomH, setBottomH] = useState(140);
  const [mobileTab, setMobileTab] = useState<'fleet' | 'mission' | 'alerts'>('fleet');

  return (
    <div className="ops">
      <div className="ops-status">{status}</div>
      <div className="ops-main" style={{ gridTemplateColumns: `${leftOpen ? leftW : 36}px minmax(0,1fr) ${rightOpen ? rightW : 36}px` }}>
        <aside className="ops-left">
          <button type="button" className="ops-fold" onClick={() => setLeftOpen((value) => !value)}>{leftOpen ? '접기' : '기체'}</button>
          {leftOpen ? left : null}
          {leftOpen ? <input aria-label="왼쪽 패널 너비" type="range" min={180} max={360} value={leftW} onChange={(event) => setLeftW(Number(event.target.value))} /> : null}
        </aside>
        <div className="ops-map">{map}</div>
        <aside className="ops-right">
          <button type="button" className="ops-fold" onClick={() => setRightOpen((value) => !value)}>{rightOpen ? '접기' : '상세'}</button>
          {rightOpen ? right : null}
          {rightOpen ? <input aria-label="오른쪽 패널 너비" type="range" min={200} max={420} value={rightW} onChange={(event) => setRightW(Number(event.target.value))} /> : null}
        </aside>
      </div>
      <section className="ops-bottom" style={{ height: bottomOpen ? bottomH : 36 }}>
        <button type="button" className="ops-fold" onClick={() => setBottomOpen((value) => !value)}>{bottomOpen ? '이벤트 접기' : '이벤트'}</button>
        {bottomOpen ? bottom : null}
        {bottomOpen ? <input aria-label="이벤트 패널 높이" type="range" min={80} max={280} value={bottomH} onChange={(event) => setBottomH(Number(event.target.value))} /> : null}
      </section>
      <div className="ops-drawer">
        <div className="ops-drawer-tabs">
          <button type="button" className={mobileTab === 'fleet' ? 'on' : ''} onClick={() => setMobileTab('fleet')}>기체</button>
          <button type="button" className={mobileTab === 'mission' ? 'on' : ''} onClick={() => setMobileTab('mission')}>임무</button>
          <button type="button" className={mobileTab === 'alerts' ? 'on' : ''} onClick={() => setMobileTab('alerts')}>경고</button>
        </div>
        <div className="ops-drawer-body">
          {mobileTab === 'fleet' ? left : null}
          {mobileTab === 'mission' ? right : null}
          {mobileTab === 'alerts' ? (drawer ?? bottom) : null}
        </div>
      </div>
    </div>
  );
}

export function dash(value: string | number | null | undefined, unit = ''): string {
  if (value === null || value === undefined || value === '') return '— 수신 없음';
  return `${value}${unit}`;
}
