import type { PlanItem } from '../drone/mavlink-frame';
import type { Telemetry } from '../drone/link-session';

/**
 * Extensible vehicle link. Real flight commands require an explicit pilot
 * approval token and must still pass the flight controller's own failsafes.
 * This interface does not itself make a vehicle airworthy.
 */
export type LinkKind = 'simulation' | 'phone' | 'mavlink-usb' | 'mavlink-ws' | 'px4' | 'ardupilot';

export type PilotApproval = {
  granted: boolean;
  actor: string;
  at: string;
  reason: string;
};

export type VehicleCommand =
  | { type: 'upload'; items: PlanItem[] }
  | { type: 'start-auto' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'rtl' }
  | { type: 'land' }
  | { type: 'arm-takeoff'; alt: number };

export type AdapterStatus = {
  kind: LinkKind;
  connected: boolean;
  simulated: boolean;
  label: string;
  note: string;
};

export interface VehicleAdapter {
  readonly kind: LinkKind;
  status(): AdapterStatus;
  telemetry(): Telemetry | null;
  connect(): Promise<void>;
  disconnect(): void;
  /** Hardware commands are rejected unless approval.granted is true. */
  command(cmd: VehicleCommand, approval: PilotApproval): Promise<{ ok: boolean; message: string }>;
}

export function requirePilotApproval(kind: LinkKind, approval: PilotApproval): string | null {
  if (kind === 'simulation' || kind === 'phone') return null;
  if (!approval.granted) return '실제 기체 명령은 조종사 명시 승인이 필요합니다.';
  if (!approval.actor.trim()) return '승인 조종사 이름이 없습니다.';
  return null;
}

export const unimplementedAutopilot = (kind: 'px4' | 'ardupilot'): VehicleAdapter => ({
  kind,
  status: () => ({
    kind,
    connected: false,
    simulated: false,
    label: kind === 'px4' ? 'PX4' : 'ArduPilot',
    note: '전용 어댑터는 설계만 되어 있습니다. 현재는 MAVLink USB/WebSocket으로만 연결합니다.',
  }),
  telemetry: () => null,
  connect: async () => {
    throw new Error(`${kind} 전용 연결은 아직 구현되지 않았습니다. MAVLink 경로를 사용하세요.`);
  },
  disconnect: () => undefined,
  command: async () => ({ ok: false, message: '미구현 어댑터입니다.' }),
});
