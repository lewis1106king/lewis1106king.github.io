import type { LatLng } from '../domain/rules';
import { footprintMeters, type CameraModel } from './camera';
import { boundsOf, pointInPolygon } from './geo';

export type CellState =
  | 'unsearched'
  | 'in_progress'
  | 'photographed'
  | 'reviewing'
  | 'confirmed'
  | 'recheck';

export const cellStateLabel: Record<CellState, string> = {
  unsearched: '미수색',
  in_progress: '수색 진행 중',
  photographed: '촬영 완료',
  reviewing: '영상 검토 중',
  confirmed: '수색 확인 완료',
  recheck: '재수색 필요',
};

export type CoverCell = {
  id: string;
  south: number;
  north: number;
  west: number;
  east: number;
  state: CellState;
  visits: number;
  lastBy: string | null;
  seenBy: string[];
};

export type ProgressSplit = {
  flight: number;
  photo: number;
  search: number;
  review: number;
  cells: number;
  photographed: number;
  confirmed: number;
  overlapCells: number;
};

const RANK: Record<CellState, number> = {
  unsearched: 0,
  in_progress: 1,
  photographed: 2,
  reviewing: 3,
  confirmed: 4,
  recheck: 1,
};

export function buildCoverageGrid(path: LatLng[], cellM: number): CoverCell[] {
  if (path.length < 3) return [];
  const box = boundsOf(path);
  if (!box) return [];
  const step = Math.max(8, cellM);
  const mid = (box.south + box.north) / 2;
  const dLat = step / 111_320;
  const dLng = step / (111_320 * Math.cos((mid * Math.PI) / 180) || 1);
  const rows = Math.min(40, Math.max(1, Math.ceil((box.north - box.south) / dLat)));
  const cols = Math.min(40, Math.max(1, Math.ceil((box.east - box.west) / dLng)));
  const cells: CoverCell[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const cell: CoverCell = {
        id: `${row}-${col}`,
        south: box.south + ((box.north - box.south) * row) / rows,
        north: box.south + ((box.north - box.south) * (row + 1)) / rows,
        west: box.west + ((box.east - box.west) * col) / cols,
        east: box.west + ((box.east - box.west) * (col + 1)) / cols,
        state: 'unsearched',
        visits: 0,
        lastBy: null,
        seenBy: [],
      };
      const center = { lat: (cell.south + cell.north) / 2, lng: (cell.west + cell.east) / 2 };
      if (pointInPolygon(path, center)) cells.push(cell);
    }
  }
  return cells;
}

function cellCenter(cell: CoverCell): LatLng {
  return { lat: (cell.south + cell.north) / 2, lng: (cell.west + cell.east) / 2 };
}

function covers(cell: CoverCell, point: LatLng, radiusM: number): boolean {
  const center = cellCenter(cell);
  const dLat = (center.lat - point.lat) * 111_320;
  const dLng = (center.lng - point.lng) * 111_320 * Math.cos((point.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng) <= radiusM;
}

export function markFootprint(
  cells: CoverCell[],
  point: LatLng,
  altitudeM: number,
  camera: CameraModel,
  droneId: string,
  photographed: boolean,
): CoverCell[] {
  const { width, height } = footprintMeters(altitudeM, camera);
  const radius = Math.max(width, height) / 2;
  return cells.map((cell) => {
    if (!covers(cell, point, radius)) return cell;
    const nextState: CellState = photographed
      ? (RANK[cell.state] >= RANK.photographed && cell.state !== 'recheck' ? cell.state : 'photographed')
      : (cell.state === 'unsearched' || cell.state === 'recheck' ? 'in_progress' : cell.state);
    const seenBy = cell.seenBy.includes(droneId) ? cell.seenBy : [...cell.seenBy, droneId];
    return {
      ...cell,
      state: nextState,
      visits: cell.visits + 1,
      lastBy: droneId,
      seenBy,
    };
  });
}

export function setCellState(cells: CoverCell[], cellId: string, state: CellState): CoverCell[] {
  return cells.map((cell) => cell.id === cellId ? { ...cell, state } : cell);
}

export function markUnfinishedForResearch(cells: CoverCell[], droneId: string): CoverCell[] {
  return cells.map((cell) => {
    if (cell.lastBy !== droneId) return cell;
    if (cell.state === 'confirmed' || cell.state === 'photographed' || cell.state === 'reviewing') return cell;
    if (cell.state === 'unsearched') return cell;
    return { ...cell, state: 'recheck' };
  });
}

export function progressOf(cells: CoverCell[], waypointsDone: number, waypointsTotal: number): ProgressSplit {
  const total = cells.length;
  const photographed = cells.filter((cell) => RANK[cell.state] >= RANK.photographed && cell.state !== 'recheck').length;
  const confirmed = cells.filter((cell) => cell.state === 'confirmed').length;
  const reviewing = cells.filter((cell) => cell.state === 'reviewing' || cell.state === 'confirmed').length;
  const overlapCells = cells.filter((cell) => cell.seenBy.length > 1).length;
  return {
    flight: waypointsTotal ? waypointsDone / waypointsTotal : 0,
    photo: total ? photographed / total : 0,
    search: total ? confirmed / total : 0,
    review: total ? reviewing / total : 0,
    cells: total,
    photographed,
    confirmed,
    overlapCells,
  };
}

export function unfinishedCells(cells: CoverCell[]): CoverCell[] {
  return cells.filter((cell) => cell.state === 'unsearched' || cell.state === 'in_progress' || cell.state === 'recheck');
}
