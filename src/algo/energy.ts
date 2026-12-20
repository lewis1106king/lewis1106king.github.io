import { clamp } from './geo';

export type Airframe = 'multicopter' | 'vtol' | 'fixedwing';

export type AirframeSpec = {
  kind: Airframe;
  cruiseMps: number;
  maxMps: number;
  hoverW: number;
  cruiseW: number;
  batteryWh: number;
  reserve: number;
};

export const AIRFRAMES: Record<Airframe, AirframeSpec> = {
  multicopter: { kind: 'multicopter', cruiseMps: 8, maxMps: 14, hoverW: 280, cruiseW: 240, batteryWh: 180, reserve: 0.2 },
  vtol: { kind: 'vtol', cruiseMps: 16, maxMps: 22, hoverW: 320, cruiseW: 180, batteryWh: 260, reserve: 0.22 },
  fixedwing: { kind: 'fixedwing', cruiseMps: 18, maxMps: 25, hoverW: 90, cruiseW: 140, batteryWh: 220, reserve: 0.25 },
};

export function airframeOf(kind: string | null | undefined): AirframeSpec {
  if (kind === 'vtol' || kind === 'fixedwing' || kind === 'multicopter') return AIRFRAMES[kind];
  return AIRFRAMES.multicopter;
}

/** Simple energy model: cruise power while moving, hover power otherwise. */
export function energyWh(distanceM: number, speedMps: number, spec: AirframeSpec, hoverSeconds = 0): number {
  const speed = Math.max(0.4, speedMps);
  const cruiseSeconds = distanceM / speed;
  return (spec.cruiseW * cruiseSeconds + spec.hoverW * hoverSeconds) / 3600;
}

export function batteryAfter(batteryPct: number, usedWh: number, spec: AirframeSpec): number {
  return clamp(batteryPct - (usedWh / spec.batteryWh) * 100, 0, 100);
}

export function remainingRangeM(batteryPct: number, spec: AirframeSpec, speedMps: number): number {
  const usable = Math.max(0, batteryPct / 100 - spec.reserve) * spec.batteryWh;
  const hours = usable / Math.max(1, spec.cruiseW);
  return hours * 3600 * Math.max(0.4, speedMps);
}

export function canReturnHome(input: {
  batteryPct: number;
  distanceHomeM: number;
  remainingMissionM: number;
  spec: AirframeSpec;
  speedMps: number;
}): boolean {
  const need = energyWh(input.distanceHomeM + input.remainingMissionM, input.speedMps, input.spec);
  const have = (input.batteryPct / 100) * input.spec.batteryWh;
  return have - need >= input.spec.batteryWh * input.spec.reserve;
}
