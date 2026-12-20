import { movedMeters, type LatLng } from '../domain/rules';
import { assignMany, assignTask, type AssignDrone, type AssignPolicy, type AssignResult, type AssignTask } from '../algo/assign';
import { DEFAULT_CAMERA, footprintMeters, type CameraModel } from '../algo/camera';
import {
  buildCoverageGrid,
  markFootprint,
  markUnfinishedForResearch,
  progressOf,
  unfinishedCells,
  type CoverCell,
  type ProgressSplit,
} from '../algo/coverage';
import { airframeOf, batteryAfter, energyWh, type Airframe } from '../algo/energy';
import { headingDeg, lerp, pathLengthM } from '../algo/geo';
import { coveragePath } from '../algo/lawnmower';
import { partitionPolygon, type Partition } from '../algo/partition';
import { mulberry32, randRange } from '../algo/rng';
import { collectAlerts, type SafetyAlert } from '../algo/safety';

export type SimDrone = {
  id: string;
  callsign: string;
  airframe: Airframe;
  lat: number;
  lng: number;
  alt: number;
  heading: number;
  speed: number;
  battery: number;
  cruiseMps: number;
  linkQuality: number;
  fault: boolean;
  lost: boolean;
  gpsNoiseM: number;
  commsDelayMs: number;
  lastHeardMs: number;
  trail: LatLng[];
  path: LatLng[];
  pathIndex: number;
  partitionId: string | null;
  distanceM: number;
  flying: boolean;
};

export type SimEvent = {
  t: number;
  kind: string;
  message: string;
  droneId?: string;
};

export type SimConfig = {
  seed: number;
  droneCount: number;
  area: LatLng[];
  home: LatLng;
  altitudeM: number;
  camera: CameraModel;
  policy: AssignPolicy;
  speedScale: number;
  gpsNoiseM: number;
  commsDelayMs: number;
  failAtS: number | null;
  failDroneIndex: number;
  failKind: 'lost' | 'battery' | 'fault' | null;
  heartbeatTimeoutS: number;
  dt: number;
  maxTimeS: number;
  airframes?: Airframe[];
  batteries?: number[];
  speeds?: number[];
  windMps?: number;
  fog?: number;
  rain?: number;
  batteryRate?: number;
  commsDrop?: number;
  randomize?: boolean;
  reassignEnabled?: boolean;
};

export type SimSnapshot = {
  t: number;
  drones: SimDrone[];
  partitions: Partition[];
  cells: CoverCell[];
  progress: ProgressSplit;
  alerts: SafetyAlert[];
  events: SimEvent[];
  lastAssign: AssignResult[];
  detectAt: number | null;
  reassignAt: number | null;
  recoverAt: number | null;
  done: boolean;
};

function droneCode(index: number): string {
  return `D${String(index + 1).padStart(2, '0')}`;
}

export function defaultArea(): LatLng[] {
  return [
    { lat: 37.5000, lng: 127.0000 },
    { lat: 37.5000, lng: 127.0060 },
    { lat: 37.5042, lng: 127.0060 },
    { lat: 37.5042, lng: 127.0000 },
  ];
}

export function defaultConfig(partial: Partial<SimConfig> = {}): SimConfig {
  return {
    seed: 20261219,
    droneCount: 3,
    area: defaultArea(),
    home: { lat: 37.4994, lng: 127.0030 },
    altitudeM: 40,
    camera: DEFAULT_CAMERA,
    policy: 'weighted',
    speedScale: 1,
    gpsNoiseM: 0,
    commsDelayMs: 0,
    failAtS: 180,
    failDroneIndex: 0,
    failKind: 'lost',
    heartbeatTimeoutS: 4,
    dt: 0.5,
    maxTimeS: 900,
    windMps: 0,
    fog: 0,
    rain: 0,
    batteryRate: 1,
    commsDrop: 0,
    randomize: false,
    reassignEnabled: true,
    ...partial,
  };
}

function noisy(point: LatLng, noiseM: number, rng: () => number): LatLng {
  if (noiseM <= 0) return point;
  const dLat = ((rng() * 2 - 1) * noiseM) / 111_320;
  const dLng = ((rng() * 2 - 1) * noiseM) / (111_320 * Math.cos((point.lat * Math.PI) / 180) || 1);
  return { lat: point.lat + dLat, lng: point.lng + dLng };
}

function remainingPathM(drone: SimDrone): number {
  if (drone.pathIndex >= drone.path.length) return 0;
  return pathLengthM([{ lat: drone.lat, lng: drone.lng }, ...drone.path.slice(drone.pathIndex)]);
}

export class SearchSim {
  readonly config: SimConfig;
  t = 0;
  drones: SimDrone[] = [];
  partitions: Partition[] = [];
  cells: CoverCell[] = [];
  events: SimEvent[] = [];
  lastAssign: AssignResult[] = [];
  detectAt: number | null = null;
  reassignAt: number | null = null;
  recoverAt: number | null = null;
  photoAtReassign = 0;
  sweepCount = 0;
  failInjected = false;
  paused = false;
  private rng: () => number;
  private pendingHeard: Array<{ at: number; droneId: string }> = [];

  constructor(config: SimConfig) {
    this.config = config;
    this.rng = mulberry32(config.seed);
    this.reset();
  }

  reset(): void {
    this.rng = mulberry32(this.config.seed);
    if (this.config.randomize) {
      const span = this.config.droneCount;
      this.config.failAtS = 50 + Math.floor(this.rng() * 50);
      this.config.failDroneIndex = Math.floor(this.rng() * span);
      this.config.windMps = Number((this.rng() * 5).toFixed(2));
      this.config.commsDrop = Number((this.rng() * 0.12).toFixed(3));
      this.config.batteries = Array.from({ length: span }, () => 78 + this.rng() * 18);
    }
    this.t = 0;
    this.events = [];
    this.lastAssign = [];
    this.detectAt = null;
    this.reassignAt = null;
    this.recoverAt = null;
    this.photoAtReassign = 0;
    this.sweepCount = 0;
    this.failInjected = false;
    this.paused = false;
    this.pendingHeard = [];
    this.partitions = partitionPolygon(this.config.area, this.config.droneCount, footprintMeters(this.config.altitudeM, this.config.camera).width);
    const cellM = Math.max(12, coveragePath(this.config.area, this.config.altitudeM, this.config.camera).spacingM);
    this.cells = buildCoverageGrid(this.config.area, cellM);
    this.drones = Array.from({ length: this.config.droneCount }, (_, index) => {
      const airframe = this.config.airframes?.[index] ?? 'multicopter';
      const spec = airframeOf(airframe);
      const cruise = this.config.speeds?.[index] ?? spec.cruiseMps;
      const battery = this.config.batteries?.[index] ?? 92 - index * 2;
      const offset = (index - (this.config.droneCount - 1) / 2) * 0.00012;
      return {
        id: droneCode(index),
        callsign: droneCode(index),
        airframe,
        lat: this.config.home.lat,
        lng: this.config.home.lng + offset,
        alt: 0,
        heading: 0,
        speed: 0,
        battery,
        cruiseMps: cruise,
        linkQuality: 0.92,
        fault: false,
        lost: false,
        gpsNoiseM: this.config.gpsNoiseM,
        commsDelayMs: this.config.commsDelayMs,
        lastHeardMs: 0,
        trail: [{ lat: this.config.home.lat, lng: this.config.home.lng + offset }],
        path: [],
        pathIndex: 0,
        partitionId: null,
        distanceM: 0,
        flying: false,
      };
    });
    this.planAndAssign();
    this.log('plan', `시드 ${this.config.seed} · 드론 ${this.config.droneCount}대 · ${this.config.policy === 'weighted' ? '가중치' : '최근접'} 배정`);
  }

  snapshot(): SimSnapshot {
    return {
      t: this.t,
      drones: this.drones.map((drone) => ({ ...drone, trail: [...drone.trail], path: [...drone.path] })),
      partitions: this.partitions,
      cells: this.cells,
      progress: this.progress(),
      alerts: this.alerts(),
      events: this.events,
      lastAssign: this.lastAssign,
      detectAt: this.detectAt,
      reassignAt: this.reassignAt,
      recoverAt: this.recoverAt,
      done: this.isDone(),
    };
  }

  progress(): ProgressSplit {
    const totalWp = this.drones.reduce((sum, drone) => sum + drone.path.length, 0);
    const doneWp = this.drones.reduce((sum, drone) => sum + Math.min(drone.pathIndex, drone.path.length), 0);
    return progressOf(this.cells, doneWp, totalWp);
  }

  alerts(): SafetyAlert[] {
    if (this.t <= 0) return [];
    return collectAlerts(
      this.drones.map((drone) => ({
        id: drone.id,
        lat: drone.lat,
        lng: drone.lng,
        alt: drone.alt,
        battery: drone.battery,
        accuracy: drone.gpsNoiseM || 4,
        lastHeardMs: drone.lastHeardMs * 1000,
        lost: drone.lost,
        speed: drone.speed,
        flying: drone.flying,
      })),
      { keepIn: null, searchArea: this.config.area, noFly: [] },
      this.t * 1000,
      this.config.heartbeatTimeoutS * 1000,
      25,
    );
  }

  isDone(): boolean {
    const unfinished = unfinishedCells(this.cells);
    const flying = this.drones.some((drone) => drone.flying && !drone.lost && !drone.fault);
    const canSweep = this.config.reassignEnabled !== false && this.sweepCount < 3 && this.drones.some((drone) => !drone.lost && !drone.fault && drone.battery > 15);
    return unfinished.length === 0 || (!flying && !canSweep && this.t > 2) || this.t >= this.config.maxTimeS;
  }

  inject(kind: 'lost' | 'battery' | 'fault', droneId: string): void {
    const drone = this.drones.find((item) => item.id === droneId);
    if (!drone) return;
    if (kind === 'lost') {
      drone.lost = true;
      drone.linkQuality = 0;
      drone.flying = false;
      drone.speed = 0;
    } else if (kind === 'battery') {
      drone.battery = 12;
      drone.flying = false;
      drone.speed = 0;
    } else {
      drone.fault = true;
      drone.flying = false;
      drone.speed = 0;
      drone.linkQuality = 0.4;
    }
    this.cells = markUnfinishedForResearch(this.cells, drone.id);
    this.failInjected = true;
    this.log('fail', `${drone.callsign} ${kind === 'lost' ? '통신 두절' : kind === 'battery' ? '배터리 부족' : '기체 고장'}`, drone.id);
  }

  step(): SimSnapshot {
    if (this.paused || this.isDone()) return this.snapshot();
    if (this.t === 0) {
      for (const drone of this.drones) {
        if (!drone.path.length || drone.lost || drone.fault) continue;
        drone.flying = true;
        drone.alt = this.config.altitudeM;
      }
    }
    const dt = this.config.dt * this.config.speedScale;
    this.t += this.config.dt;
    this.flushHeard();
    if (!this.failInjected && this.config.failAtS !== null && this.config.failKind && this.t >= this.config.failAtS) {
      const target = this.drones[this.config.failDroneIndex] ?? this.drones[0];
      if (target) this.inject(this.config.failKind, target.id);
      this.failInjected = true;
    }
    this.detectFailures();
    for (const drone of this.drones) this.advance(drone, dt);
    this.markCoverage();
    if (this.reassignAt !== null && this.recoverAt === null && this.progress().photo > this.photoAtReassign + 0.005) {
      this.recoverAt = this.t;
    }
    this.sweepIfStalled();
    return this.snapshot();
  }

  private sweepIfStalled(): void {
    if (this.config.reassignEnabled === false) return;
    const open = unfinishedCells(this.cells);
    if (!open.length || this.t >= this.config.maxTimeS) return;
    const flying = this.drones.some((drone) => drone.flying && !drone.lost && !drone.fault);
    if (flying) return;
    const candidate = this.drones
      .filter((drone) => !drone.lost && !drone.fault && drone.battery > 15)
      .sort((a, b) => b.battery - a.battery)[0];
    if (!candidate || this.sweepCount >= 3) return;
    this.sweepCount += 1;
    const remaining = [...open];
    const path: LatLng[] = [];
    let here = { lat: candidate.lat, lng: candidate.lng };
    while (remaining.length) {
      remaining.sort((a, b) => {
        const ca = { lat: (a.south + a.north) / 2, lng: (a.west + a.east) / 2 };
        const cb = { lat: (b.south + b.north) / 2, lng: (b.west + b.east) / 2 };
        return movedMeters(here, ca) - movedMeters(here, cb);
      });
      const next = remaining.shift();
      if (!next) break;
      const point = { lat: (next.south + next.north) / 2, lng: (next.west + next.east) / 2 };
      path.push(point);
      here = point;
    }
    if (!path.length) return;
    candidate.path = path;
    candidate.pathIndex = 0;
    candidate.flying = true;
    candidate.alt = this.config.altitudeM;
    candidate.lastHeardMs = this.t;
    this.log('sweep', `${candidate.callsign} 미촬영 칸 ${path.length}곳을 다시 비행`, candidate.id);
  }

  run(): SimSnapshot {
    while (!this.isDone()) this.step();
    return this.snapshot();
  }

  private planAndAssign(): void {
    const tasks: AssignTask[] = this.partitions.map((part) => ({
      id: part.id,
      path: part.path,
      priority: 0.7,
      remainingM: coveragePath(part.path, this.config.altitudeM, this.config.camera).lengthM,
    }));
    const fleet = this.drones.map((drone) => this.asAssign(drone));
    this.lastAssign = assignMany(tasks, fleet, this.config.policy);
    for (const result of this.lastAssign) {
      const drone = this.drones.find((item) => item.id === result.droneId);
      const part = this.partitions.find((item) => item.id === result.taskId);
      if (!drone || !part) continue;
      const plan = coveragePath(part.path, this.config.altitudeM, this.config.camera);
      drone.partitionId = part.id;
      drone.path = plan.waypoints;
      drone.pathIndex = 0;
      drone.flying = false;
      drone.alt = 0;
    }
  }

  private asAssign(drone: SimDrone): AssignDrone {
    return {
      id: drone.id,
      lat: drone.lat,
      lng: drone.lng,
      battery: drone.battery,
      speedMps: drone.cruiseMps,
      linkQuality: drone.lost ? 0 : drone.linkQuality,
      fault: drone.fault,
      lost: drone.lost,
      missionProgress: drone.path.length ? drone.pathIndex / drone.path.length : 0,
      spec: airframeOf(drone.airframe),
      home: this.config.home,
    };
  }

  private detectFailures(): void {
    for (const drone of this.drones) {
      const stale = this.t - drone.lastHeardMs > this.config.heartbeatTimeoutS;
      const low = drone.battery <= 15;
      if (!drone.lost && stale && drone.flying) {
        drone.lost = true;
        drone.flying = false;
      }
      const failed = drone.lost || drone.fault || low;
      if (failed && this.failInjected && this.detectAt === null) {
        const delay = drone.lost ? this.config.heartbeatTimeoutS : drone.fault ? 1 : 0.5;
        if (this.t + 1e-6 >= (this.config.failAtS ?? this.t) + delay || this.config.failAtS === null) {
          this.detectAt = this.t;
          this.log('detect', `${drone.callsign} ${drone.lost ? '통신 두절' : drone.fault ? '기체 고장' : '배터리 부족'} 감지`, drone.id);
          if (this.config.reassignEnabled !== false) this.reassignFrom(drone);
        }
      } else if (failed && drone.partitionId && this.detectAt !== null && this.config.reassignEnabled !== false) {
        this.reassignFrom(drone);
      }
    }
  }

  private reassignFrom(drone: SimDrone): void {
    if (!drone.partitionId) return;
    const part = this.partitions.find((item) => item.id === drone.partitionId);
    drone.partitionId = null;
    drone.path = [];
    drone.flying = false;
    if (!part) return;
    const leftover = unfinishedCells(this.cells);
    if (!leftover.length) return;
    const task: AssignTask = {
      id: part.id,
      path: part.path,
      priority: 1,
      remainingM: coveragePath(part.path, this.config.altitudeM, this.config.camera).lengthM * (leftover.length / Math.max(1, this.cells.length)),
    };
    const fleet = this.drones.filter((item) => item.id !== drone.id).map((item) => this.asAssign(item));
    const result = assignTask(task, fleet, this.config.policy);
    this.lastAssign = [...this.lastAssign.filter((item) => item.taskId !== part.id), result];
    const winner = this.drones.find((item) => item.id === result.droneId);
    if (!winner) {
      this.log('reassign-fail', `${part.id} 재배정 가능한 기체 없음`);
      return;
    }
    const plan = coveragePath(part.path, this.config.altitudeM, this.config.camera);
    const open = unfinishedCells(this.cells);
    const trimmed = plan.waypoints.filter((waypoint) => open.some((cell) => {
      const center = { lat: (cell.south + cell.north) / 2, lng: (cell.west + cell.east) / 2 };
      return movedMeters(waypoint, center) <= Math.max(36, this.config.altitudeM);
    }));
    const nextPath = trimmed.length >= 2 ? trimmed : plan.waypoints;
    const start = winner.pathIndex;
    winner.path = [...winner.path.slice(start), ...nextPath];
    winner.pathIndex = 0;
    winner.flying = true;
    winner.partitionId = winner.partitionId ?? part.id;
    if (this.reassignAt === null) {
      this.reassignAt = this.t;
      this.photoAtReassign = this.progress().photo;
    }
    const why = result.ranking.find((item) => item.droneId === winner.id)?.reasons.join(', ') ?? '';
    this.log('reassign', `${part.id} → ${winner.callsign}. ${why}`, winner.id);
  }

  private advance(drone: SimDrone, dt: number): void {
    if (drone.lost || drone.fault || !drone.flying) {
      drone.speed = 0;
      return;
    }
    if (drone.battery <= 8) {
      drone.flying = false;
      drone.speed = 0;
      this.log('battery', `${drone.callsign} 배터리 고갈`, drone.id);
      return;
    }
    const target = drone.path[drone.pathIndex];
    if (!target) {
      drone.flying = false;
      drone.speed = 0;
      drone.alt = 0;
      return;
    }
    const here = { lat: drone.lat, lng: drone.lng };
    const gap = movedMeters(here, target);
    const wind = this.config.windMps ?? 0;
    const cruise = Math.max(2, drone.cruiseMps - wind);
    const step = cruise * dt;
    drone.heading = headingDeg(here, target);
    if (gap <= Math.max(step, 3)) {
      drone.lat = target.lat;
      drone.lng = target.lng;
      drone.pathIndex += 1;
      drone.speed = cruise;
    } else {
      const next = lerp(here, target, step / gap);
      const fogNoise = (this.config.fog ?? 0) * 4;
      const seen = noisy(next, drone.gpsNoiseM + fogNoise, this.rng);
      drone.lat = seen.lat;
      drone.lng = seen.lng;
      drone.speed = cruise;
    }
    const moved = movedMeters(here, { lat: drone.lat, lng: drone.lng });
    drone.distanceM += moved;
    const rain = this.config.rain ?? 0;
    const rate = this.config.batteryRate ?? 1;
    const used = energyWh(moved, cruise, airframeOf(drone.airframe), dt * 0.15) * rate * (1 + rain);
    drone.battery = batteryAfter(drone.battery, used, airframeOf(drone.airframe));
    drone.trail = [...drone.trail, { lat: drone.lat, lng: drone.lng }].slice(-400);
    const hearAt = this.t + drone.commsDelayMs / 1000;
    this.pendingHeard.push({ at: hearAt, droneId: drone.id });
    const drop = this.config.commsDrop ?? 0;
    if (drone.commsDelayMs <= 0 && this.rng() >= drop) drone.lastHeardMs = this.t;
    drone.linkQuality = drone.lost ? 0 : Math.max(0.25, 0.95 - drone.commsDelayMs / 4000 - randRange(this.rng, 0, 0.04));
  }

  private flushHeard(): void {
    const ready = this.pendingHeard.filter((item) => item.at <= this.t);
    this.pendingHeard = this.pendingHeard.filter((item) => item.at > this.t);
    for (const item of ready) {
      const drone = this.drones.find((entry) => entry.id === item.droneId);
      if (drone && !drone.lost) drone.lastHeardMs = this.t;
    }
  }

  private markCoverage(): void {
    for (const drone of this.drones) {
      if (drone.lost || drone.fault || drone.alt < 8) continue;
      const fog = this.config.fog ?? 0;
      this.cells = markFootprint(
        this.cells,
        { lat: drone.lat, lng: drone.lng },
        Math.max(8, drone.alt * (1 - 0.35 * fog)),
        this.config.camera,
        drone.id,
        drone.flying,
      );
    }
  }

  private log(kind: string, message: string, droneId?: string): void {
    this.events.push({ t: this.t, kind, message, droneId });
  }
}

export function runSearch(config: SimConfig): SimSnapshot {
  return new SearchSim(config).run();
}
