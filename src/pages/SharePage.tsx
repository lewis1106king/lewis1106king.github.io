import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import Press from '../components/Press';
import { ensureMember } from '../sync/edit';
import { selfId, shareUrl } from '../sync/identity';
import { openRoom } from '../sync/room';
import { useEffect as useRoomEffect, useState as useRoomState } from 'react';

function SessionBits({ code }: { code: string }) {
  const [members, setMembers] = useRoomState<Array<{ callsign: string; role: string; camera: boolean }>>([]);
  const [phase, setPhase] = useRoomState('연결 시도');
  useRoomEffect(() => {
    const room = openRoom(code);
    return room.subscribe((data) => {
      setMembers((data?.members ?? []).map((member) => ({ callsign: member.callsign, role: member.role, camera: member.camera })));
      setPhase(room.phase === 'live' ? '연결 정상' : room.phase === 'delayed' ? '통신 지연' : room.phase === 'reconnecting' ? '재접속' : room.phase === 'offline' ? '연결 끊김' : '연결 시도');
    });
  }, [code]);
  return (
    <section>
      <p>연결 상태 {phase}</p>
      <p>참여자</p>
      <ul>
        {members.map((member) => <li key={member.callsign}>{member.callsign} · {member.role === 'operator' ? '운영자' : '조종'} · 카메라 {member.camera ? '공유 중' : '공유 안 함'}</li>)}
      </ul>
      {members.length === 0 ? <p className="muted">아직 참여자 목록이 없습니다.</p> : null}
    </section>
  );
}

export default function SharePage({ code, onMap, onHome }: { code: string; onMap: () => void; onHome: () => void }) {
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState(localStorage.getItem('suseak-name') ?? '');
  const link = shareUrl(code);

  useEffect(() => {
    void QRCode.toDataURL(link, { margin: 1, width: 420, color: { dark: '#191F28', light: '#FFFFFF' } }).then(setQr);
  }, [link]);

  const copy = async () => {
    await navigator.clipboard.writeText(link);
    navigator.vibrate?.(10);
    setCopied(true);
  };

  const saveName = () => {
    const next = name.trim();
    if (!next) return;
    localStorage.setItem('suseak-name', next);
    openRoom(code).update((data) => ensureMember(data, selfId(), next, 'operator'));
  };

  return (
    <main className="flow share">
      <button className="text-link back" type="button" onClick={onHome}>홈</button>
      <h1>임무 참여</h1>
      <p className="muted">개발·시연 환경입니다. 공개 MQTT 중계를 쓰며 서버 인증이 없습니다. 참여 코드를 아는 기기는 상태를 볼 수 있습니다. 사진과 최종 목격 좌표는 이 중계로 보내지 않습니다.</p>
      <p className="code-huge" data-code={code}>{code}</p>
      {qr ? <img className="qr" src={qr} alt="참여 링크" /> : <div className="qr skeleton" />}
      <button className="text-link" type="button" onClick={() => void copy()}>{copied ? '복사했어요' : '링크 복사'}</button>
      <label className="name-line">
        이름
        <input value={name} placeholder="나" maxLength={24} aria-label="이름" onChange={(event) => setName(event.target.value)} onBlur={saveName} />
      </label>
      <SessionBits code={code} />
      <div className="dock single">
        <Press onClick={onMap}>지도로</Press>
      </div>
    </main>
  );
}
