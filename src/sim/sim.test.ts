import { defaultConfig, SearchSim } from './engine';
import { runOne } from './benchmark';

function fail(message: string): never {
  throw new Error(message);
}

const sim = new SearchSim(defaultConfig({ droneCount: 3, failAtS: null, failKind: null, gpsNoiseM: 0, commsDelayMs: 0, maxTimeS: 30 }));
if (sim.drones.length !== 3) fail('드론 3대');
if (sim.partitions.length < 1) fail('분할');
if (sim.cells.length < 4) fail('격자');
const before = sim.snapshot();
sim.step();
if (sim.t <= before.t) fail('시간이 흘러야 합니다.');
if (!sim.drones.some((drone) => drone.distanceM > 0)) fail('드론이 이동해야 합니다.');

sim.inject('lost', 'D01');
for (let i = 0; i < 20; i += 1) sim.step();
if (sim.detectAt === null) fail('통신 두절을 감지해야 합니다.');
if (sim.reassignAt === null) fail('미완료 구역을 재배정해야 합니다.');

const baseline = new SearchSim(defaultConfig({
  seed: 20261219,
  droneCount: 3,
  failAtS: 40,
  failKind: 'lost',
  windMps: 1,
  rain: 0.1,
  batteries: [90, 88, 86],
  policy: 'weighted',
  reassignEnabled: false,
}));
const baselineSnap = baseline.run();
if (!baselineSnap.drones.some((drone) => drone.lost)) fail('재배정 없는 비교에도 통신 두절이 있어야 합니다.');
if (baselineSnap.reassignAt !== null) fail('재배정 없는 비교는 재배정 시각을 남기면 안 됩니다.');
if (baselineSnap.events.some((event) => event.kind === 'sweep')) fail('재배정 없는 비교는 남은 칸을 다시 비행하면 안 됩니다.');
if (baselineSnap.progress.photo >= 0.999) fail('재배정 없이 멈춘 구역까지 촬영되면 비교가 성립하지 않습니다.');

const a = runOne(3, 'nearest', 20261219);
const b = runOne(3, 'nearest', 20261219);
if (a.searchTimeS !== b.searchTimeS || a.completion !== b.completion) fail('같은 시드는 같은 결과여야 합니다.');
if (a.droneCount !== 3) fail('측정 대수');

console.log('sim tests passed');
