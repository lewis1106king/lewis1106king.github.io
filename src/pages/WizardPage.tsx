import { useState } from 'react';
import { saveMission } from '../sync/db';
import { addZone, freshMission } from '../sync/edit';
import { selfId } from '../sync/identity';
import { openRoom } from '../sync/room';
import { searchPlaces } from '../lib/geocode';

const STEPS = ['임무 이름', '운용 모드', '수색 위치', '기체 선택', '수색 구역', '경로 생성', '임무 검토'];

export default function WizardPage({ onCreated }: { onCreated: (code: string) => void; onHome: () => void }) {
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState('새 수색');
  const [mode, setMode] = useState<'sim' | 'phone' | 'mavlink'>('sim');
  const [place, setPlace] = useState('');
  const [placeNote, setPlaceNote] = useState('');
  const [craft, setCraft] = useState('multicopter');
  const [zoneNote, setZoneNote] = useState('');
  const [placeHit, setPlaceHit] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      if (!placeHit) {
        setError('수색 위치를 찾은 뒤에 임무를 만들 수 있습니다.');
        setBusy(false);
        return;
      }
      if (!zoneNote) {
        setError('수색 구역을 정한 뒤에 임무를 만들 수 있습니다.');
        setBusy(false);
        return;
      }
      let data = freshMission(selfId(), localStorage.getItem('suseak-name') ?? '');
      data.mission.title = title.trim() || '새 수색';
      const d = 0.0018;
      data = addZone(data, selfId(), '시작 구역', [
        { lat: placeHit.lat - d, lng: placeHit.lng - d },
        { lat: placeHit.lat - d, lng: placeHit.lng + d },
        { lat: placeHit.lat + d, lng: placeHit.lng + d },
        { lat: placeHit.lat + d, lng: placeHit.lng - d },
      ]);
      localStorage.setItem('suseak-plan', JSON.stringify({ mode, place, craft, zoneNote, lat: placeHit.lat, lng: placeHit.lng }));
      await saveMission(data.mission.joinCode, data);
      await openRoom(data.mission.joinCode).whenReady();
      onCreated(data.mission.joinCode);
    } catch {
      setError('임무를 만들지 못했습니다.');
      setBusy(false);
    }
  };

  return (
    <main className="wizard">
      <p className="kicker">02 임무 계획</p>
      <h1>새 수색 임무</h1>
      <ol className="wizard-steps">
        {STEPS.map((label, index) => (
          <li key={label}>
            <button type="button" className={index === step ? 'on' : ''} onClick={() => setStep(index)}>{index + 1}. {label}</button>
          </li>
        ))}
      </ol>
      {step === 0 ? <label>임무 이름<input value={title} onChange={(event) => setTitle(event.target.value)} /></label> : null}
      {step === 1 ? (
        <fieldset>
          <legend>운용 모드</legend>
          <label><input type="radio" checked={mode === 'sim'} onChange={() => setMode('sim')} /> 시뮬레이션</label>
          <label><input type="radio" checked={mode === 'phone'} onChange={() => setMode('phone')} /> 폰 위치</label>
          <label><input type="radio" checked={mode === 'mavlink'} onChange={() => setMode('mavlink')} /> MAVLink 실제 기체 링크</label>
          <p className="muted">실제 기체 모드는 연결과 조종사 승인 전에는 비행 명령을 보내지 않습니다.</p>
        </fieldset>
      ) : null}
      {step === 2 ? (
        <label>수색 위치
          <input value={place} onChange={(event) => setPlace(event.target.value)} placeholder="주소, 장소, 위도,경도" />
          <button type="button" className="btn" onClick={() => {
            void searchPlaces(place).then((hits) => {
              if (!hits[0]) {
                setPlaceHit(null);
                setPlaceNote('찾지 못했습니다.');
                return;
              }
              setPlaceHit({ lat: hits[0].lat, lng: hits[0].lng, label: hits[0].label });
              setPlaceNote(`${hits[0].label} · ${hits[0].lat.toFixed(5)}, ${hits[0].lng.toFixed(5)}`);
            }).catch(() => { setPlaceHit(null); setPlaceNote('장소 검색이 실패했습니다.'); });
          }}>찾기</button>
          {placeNote ? <span>{placeNote}</span> : null}
        </label>
      ) : null}
      {step === 3 ? (
        <label>기체 유형
          <select value={craft} onChange={(event) => setCraft(event.target.value)}>
            <option value="multicopter">멀티콥터 · 시뮬 지원, MAVLink는 연결 시</option>
            <option value="fixedwing">무인비행기 · 시뮬 모델만, 전용 제어 미지원</option>
            <option value="vtol">VTOL · 시뮬 모델만, 전용 제어 미지원</option>
            <option value="heli">무인헬리콥터 · 미지원</option>
            <option value="custom">사용자 정의 · 미지원</option>
          </select>
        </label>
      ) : null}
      {step === 4 ? (
        <div>
          <p>찾은 위치 주변에 시작 구역을 둡니다. 만든 뒤 관제 지도에서 꼭짓점을 고칠 수 있습니다.</p>
          <button type="button" className="btn" disabled={!placeHit} onClick={() => setZoneNote(placeHit ? `${placeHit.label} 주변 시작 구역` : '')}>이 위치에 시작 구역 두기</button>
          {zoneNote ? <p>{zoneNote}</p> : <p>아직 구역이 없습니다.</p>}
        </div>
      ) : null}
      {step === 5 ? <p>경로와 촬영 중첩은 구역을 그린 뒤 고도·화각·중첩률로 계산합니다. 아직 구역이 없으면 경로도 없습니다.</p> : null}
      {step === 6 ? (
        <ul>
          <li>이름 {title || '새 수색'}</li>
          <li>모드 {mode === 'sim' ? '시뮬레이션' : mode === 'phone' ? '폰 위치' : 'MAVLink'}</li>
          <li>위치 {placeNote || place || '미지정'}</li>
          <li>기체 {craft}</li>
        </ul>
      ) : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="workspace-actions">
        <button type="button" className="btn" disabled={step === 0} onClick={() => setStep((value) => Math.max(0, value - 1))}>이전</button>
        {step < 6 ? <button type="button" className="btn primary" onClick={() => setStep((value) => value + 1)}>다음</button> : (
          <button type="button" className="btn primary" disabled={busy || !placeHit || !zoneNote} onClick={() => void create()}>{busy ? '만드는 중' : '임무 만들기'}</button>
        )}
      </div>
    </main>
  );
}
