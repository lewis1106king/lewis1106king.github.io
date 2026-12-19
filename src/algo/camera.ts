import { clamp } from './geo';

export type CameraModel = {
  hfovDeg: number;
  vfovDeg: number;
  overlap: number;
};

export const DEFAULT_CAMERA: CameraModel = {
  hfovDeg: 70,
  vfovDeg: 53,
  overlap: 0.3,
};

export function sanitizeCamera(input: Partial<CameraModel> | null | undefined): CameraModel {
  return {
    hfovDeg: clamp(Number(input?.hfovDeg) || DEFAULT_CAMERA.hfovDeg, 20, 120),
    vfovDeg: clamp(Number(input?.vfovDeg) || DEFAULT_CAMERA.vfovDeg, 15, 100),
    overlap: clamp(Number(input?.overlap ?? DEFAULT_CAMERA.overlap), 0, 0.85),
  };
}

/** Ground footprint of a nadir camera. Width is across-track. */
export function footprintMeters(altitudeM: number, camera: CameraModel): { width: number; height: number } {
  const alt = clamp(altitudeM, 5, 150);
  const width = 2 * alt * Math.tan((camera.hfovDeg * Math.PI) / 360);
  const height = 2 * alt * Math.tan((camera.vfovDeg * Math.PI) / 360);
  return { width, height };
}

export function lineSpacingM(altitudeM: number, camera: CameraModel): number {
  const { width } = footprintMeters(altitudeM, camera);
  return Math.max(4, width * (1 - camera.overlap));
}

export function photoIntervalM(altitudeM: number, camera: CameraModel): number {
  const { height } = footprintMeters(altitudeM, camera);
  return Math.max(3, height * (1 - camera.overlap));
}
