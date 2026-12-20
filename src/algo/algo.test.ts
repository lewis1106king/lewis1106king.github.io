import { assignTask, type AssignDrone, type AssignTask } from './assign';
import { DEFAULT_CAMERA, footprintMeters, lineSpacingM } from './camera';
import { buildCoverageGrid, markFootprint, progressOf, setCellState } from './coverage';
import { airframeOf } from './energy';
import { ringAreaM2 } from './geo';
import { coveragePath } from './lawnmower';
import { partitionPolygon } from './partition';
import { collectAlerts } from './safety';
import { reconcileAlerts } from './alert-log';

function fail(message: string): never {
  throw new Error(message);
}

const square = [
  { lat: 37.5, lng: 127 },
  { lat: 37.5, lng: 127.004 },
  { lat: 37.503, lng: 127.004 },
  { lat: 37.503, lng: 127 },
];

const area = ringAreaM2(square);
if (area < 80_000 || area > 160_000) fail(`면적 계산이 비정상입니다: ${area}`);

const parts = partitionPolygon(square, 3);
if (parts.length !== 3) fail(`3분할이어야 합니다: ${parts.length}`);
const capped = partitionPolygon(square, 10, 56);
if (capped.length >= 10) fail(`카메라 폭보다 좁은 분할을 막아야 합니다: ${capped.length}`);
if (capped.length < 1) fail('분할이 비었습니다.');
const partArea = parts.reduce((sum, part) => sum + part.areaM2, 0);
if (Math.abs(partArea - area) / area > 0.08) fail('분할 면적 합이 원 면적과 크게 다릅니다.');

const foot = footprintMeters(40, DEFAULT_CAMERA);
if (foot.width < 40 || foot.width > 80) fail(`40m 고도 화각 폭이 이상합니다: ${foot.width}`);
const spacing = lineSpacingM(40, DEFAULT_CAMERA);
if (spacing >= foot.width) fail('중첩을 반영한 간격은 화각보다 작아야 합니다.');

const low = coveragePath(square, 30, DEFAULT_CAMERA);
const high = coveragePath(square, 60, DEFAULT_CAMERA);
if (low.waypoints.length < 8) fail('저고도 경로 점이 부족합니다.');
if (high.spacingM <= low.spacingM) fail('고도가 높으면 줄 간격이 넓어야 합니다.');
if (high.waypoints.length >= low.waypoints.length) fail('고도가 높으면 경로 점이 줄어야 합니다.');

const cells = buildCoverageGrid(square, 40);
if (cells.length < 8) fail('수색 격자가 있어야 합니다.');
if (cells.some((cell) => cell.state !== 'unsearched')) fail('초기 격자는 미수색이어야 합니다.');
const marked = markFootprint(cells, { lat: 37.5015, lng: 127.002 }, 40, DEFAULT_CAMERA, 'D1', true);
if (!marked.some((cell) => cell.state === 'photographed')) fail('촬영 후 격자 상태가 바뀌어야 합니다.');
const reviewed = setCellState(marked, marked.find((cell) => cell.state === 'photographed')!.id, 'confirmed');
const progress = progressOf(reviewed, 4, 10);
if (progress.flight !== 0.4) fail('비행 진행률');
if (progress.photo <= 0) fail('촬영 진행률');
if (progress.search <= 0) fail('확인 진행률');
if (progress.search > progress.photo) fail('확인 진행률이 촬영보다 클 수 없습니다.');

const spec = airframeOf('multicopter');
const drones: AssignDrone[] = [
  { id: 'near-low', lat: 37.5002, lng: 127.0002, battery: 22, speedMps: 8, linkQuality: 0.9, fault: false, lost: false, missionProgress: 0.1, spec, home: { lat: 37.499, lng: 127 } },
  { id: 'far-ok', lat: 37.503, lng: 127.004, battery: 88, speedMps: 8, linkQuality: 0.95, fault: false, lost: false, missionProgress: 0.1, spec, home: { lat: 37.499, lng: 127 } },
];
const task: AssignTask = { id: 't1', path: square, priority: 1, remainingM: 800 };
const nearest = assignTask(task, drones, 'nearest');
const weighted = assignTask(task, drones, 'weighted');
if (nearest.droneId !== 'near-low') fail('최근접은 가까운 기체를 고릅니다.');
if (weighted.droneId !== 'far-ok') fail('가중치는 배터리·복귀가 되는 기체를 고를 수 있어야 합니다.');
if (!weighted.ranking[0].reasons.length) fail('선정 근거가 있어야 합니다.');

const blocked = assignTask(task, [
  { ...drones[0], id: 'lost', lost: true, battery: 90 },
  { ...drones[1], id: 'ok' },
], 'weighted');
if (blocked.droneId !== 'ok') fail('두절 기체는 배정되면 안 됩니다.');

const alerts = collectAlerts(
  [{ id: 'D01', lat: 37.5, lng: 127, alt: 30, battery: 12, accuracy: 40, lastHeardMs: 0, lost: false, flying: true }],
  { keepIn: square, noFly: [] },
  20_000,
  12_000,
  25,
);
if (!alerts.some((item) => item.kind === 'battery')) fail('배터리 경고');
if (!alerts.some((item) => item.kind === 'gps')) fail('GPS 경고');
if (!alerts.some((item) => item.kind === 'comms')) fail('통신 경고');
const idle = collectAlerts(
  [{ id: 'D02', lat: 37.5, lng: 127, alt: 0, battery: 90, accuracy: 4, lastHeardMs: 0, lost: false, flying: false }],
  { keepIn: square, noFly: [] },
  20_000,
  12_000,
  25,
);
if (idle.some((item) => item.kind === 'comms')) fail('대기 기체를 통신 두절로 보면 안 됩니다.');
const first = reconcileAlerts([], alerts, 1000);
const again = reconcileAlerts(first, alerts, 2000);
if (again.filter((item) => item.status === 'active').length !== first.length) fail('같은 경고가 중복되면 안 됩니다.');
const cleared = reconcileAlerts(again, [], 3000);
if (!cleared.every((item) => item.status === 'resolved')) fail('사라진 경고는 해결로 남아야 합니다.');

console.log('algo tests passed');
