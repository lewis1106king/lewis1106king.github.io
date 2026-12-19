import type { MissionData } from '../mission/types';
import type { CoverCell } from '../algo/coverage';
import type { SimSnapshot } from '../sim/engine';

function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function csvEscape(value: string): string {
  const safe = value.replaceAll('"', '""');
  return /[",\n]/.test(safe) ? `"${safe}"` : safe;
}

export function exportMissionJson(data: MissionData): void {
  download(`수색-${data.mission.joinCode}.json`, JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
}

export function exportMissionCsv(data: MissionData): void {
  const lines = [
    ['kind', 'id', 'label', 'status', 'assignee', 'lat', 'lng', 'time', 'note'].join(','),
    ...data.zones.map((zone) => ['zone', zone.id, zone.label, zone.taskStatus, zone.assigneeId ?? '', '', '', zone.updatedAt, zone.memo].map((item) => csvEscape(String(item))).join(',')),
    ...data.members.map((member) => ['drone', member.userId, member.callsign, member.droneStatus, member.userId, member.lat ?? '', member.lng ?? '', member.updatedAt, member.battery ?? ''].map((item) => csvEscape(String(item))).join(',')),
    ...data.handovers.map((item) => ['handover', item.id, item.zoneId, item.status, item.toUser ?? '', '', '', item.decidedAt ?? item.requestedAt, item.interruptionReason].map((value) => csvEscape(String(value))).join(',')),
    ...data.events.map((item) => ['event', item.id, item.kind, '', item.actorId ?? '', '', '', item.createdAt, item.message].map((value) => csvEscape(String(value))).join(',')),
  ];
  download(`수색-${data.mission.joinCode}.csv`, `\uFEFF${lines.join('\n')}`, 'text/csv;charset=utf-8');
}

export function exportMissionGeoJson(data: MissionData): void {
  const features = [
    ...data.zones.map((zone) => ({
      type: 'Feature',
      properties: { kind: 'zone', id: zone.id, label: zone.label, status: zone.taskStatus, assigneeId: zone.assigneeId },
      geometry: { type: 'Polygon', coordinates: [[...zone.path.map((point) => [point.lng, point.lat]), [zone.path[0]?.lng, zone.path[0]?.lat]]] },
    })),
    ...data.members.flatMap((member) => member.lat === null || member.lng === null ? [] : [{
      type: 'Feature',
      properties: { kind: 'drone', id: member.userId, callsign: member.callsign, battery: member.battery, status: member.droneStatus },
      geometry: { type: 'Point', coordinates: [member.lng, member.lat] },
    }]),
    ...data.points.map((point) => ({
      type: 'Feature',
      properties: { kind: point.kind, id: point.id, label: point.label, memo: point.memo },
      geometry: { type: 'Point', coordinates: [point.lng, point.lat] },
    })),
  ];
  download(`수색-${data.mission.joinCode}.geojson`, JSON.stringify({ type: 'FeatureCollection', features }, null, 2), 'application/geo+json;charset=utf-8');
}

export function exportSimGeoJson(snapshot: SimSnapshot, cells: CoverCell[]): void {
  const features = [
    ...snapshot.partitions.map((part) => ({
      type: 'Feature',
      properties: { kind: 'partition', id: part.id, areaM2: part.areaM2 },
      geometry: { type: 'Polygon', coordinates: [[...part.path.map((point) => [point.lng, point.lat]), [part.path[0].lng, part.path[0].lat]]] },
    })),
    ...snapshot.drones.map((drone) => ({
      type: 'Feature',
      properties: { kind: 'drone', id: drone.id, battery: drone.battery, simulated: true },
      geometry: { type: 'LineString', coordinates: drone.trail.map((point) => [point.lng, point.lat]) },
    })),
    ...cells.map((cell) => ({
      type: 'Feature',
      properties: { kind: 'cell', id: cell.id, state: cell.state, seenBy: cell.seenBy },
      geometry: { type: 'Polygon', coordinates: [[[cell.west, cell.south], [cell.east, cell.south], [cell.east, cell.north], [cell.west, cell.north], [cell.west, cell.south]]] },
    })),
  ];
  download('시뮬-수색.geojson', JSON.stringify({ type: 'FeatureCollection', features }, null, 2), 'application/geo+json;charset=utf-8');
}
