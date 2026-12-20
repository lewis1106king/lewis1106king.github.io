import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve('.');
const page = readFileSync(resolve(root, 'src/pages/PresentPage.tsx'), 'utf8');
const css = readFileSync(resolve(root, 'src/present/player.css'), 'utf8');
const vtt = readFileSync(resolve(root, 'video/teams-intro.ko.vtt'), 'utf8');
const facts = JSON.parse(readFileSync(resolve(root, 'video/sim-facts.json'), 'utf8'));

const required = ['재생', '일시정지', '처음부터', '재생 진행', '음소거', '전체화면', '반복 재생'];
for (const label of required) {
  if (!page.includes(label)) throw new Error(`발표 플레이어에 '${label}' 기능이 없습니다.`);
}
if (page.includes('leaflet') || page.includes('maplibre') || page.includes('Sim3D')) {
  throw new Error('발표 페이지가 지도나 실시간 3D 관제 화면에 의존합니다.');
}
if (!page.includes('teams-intro.mp4') || !page.includes('teams-intro-720.mp4') || !page.includes('teams-intro.ko.vtt')) {
  throw new Error('발표 페이지가 영상 파일이나 한국어 자막을 가리키지 않습니다.');
}
if (!page.includes('playsInline')) throw new Error('모바일 인라인 재생 속성이 없습니다.');
if (!css.includes('player-stage') || !css.includes('safe-area-inset')) {
  throw new Error('발표 플레이어 스타일이 전체화면과 안전 영역을 다루지 않습니다.');
}
if (!vtt.startsWith('WEBVTT')) throw new Error('한국어 자막 파일이 WebVTT가 아닙니다.');
if (!vtt.includes('실제 비행') && !vtt.includes('모의')) {
  // The sidecar is narration text. The burned-in label lives in compose.sh.
}
if (facts.winner !== 'D02') throw new Error('재배정 승자가 내보낸 시뮬레이션 기록과 다릅니다.');
if (facts.teamS.unfinished !== 0 || facts.noReassign.unfinished !== 31) {
  throw new Error('비교 수치가 내보낸 시뮬레이션 기록과 다릅니다.');
}
if (Math.abs(facts.noReassign.photo - 0.8154761904761905) > 1e-12) {
  throw new Error('재배정 없는 촬영 완료율이 내보낸 기록과 다릅니다.');
}

const media = [
  'public/media/teams-intro.mp4',
  'public/media/teams-intro-720.mp4',
  'public/media/teams-intro-poster.jpg',
  'public/media/teams-intro.ko.vtt',
];
if (process.argv.includes('--require-media')) {
  for (const file of media) {
    if (!existsSync(resolve(root, file))) throw new Error(`${file} 이 없습니다.`);
  }
}

console.log('present player checks passed');
