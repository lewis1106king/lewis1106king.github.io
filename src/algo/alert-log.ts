import type { SafetyAlert } from './safety';

export type AlertRecord = SafetyAlert & {
  status: 'active' | 'resolved';
  firstSeenMs: number;
  lastSeenMs: number;
  resolvedAtMs: number | null;
};

export function reconcileAlerts(previous: AlertRecord[], current: SafetyAlert[], nowMs: number): AlertRecord[] {
  const byId = new Map<string, AlertRecord>();
  for (const item of previous) byId.set(item.id, item);
  const activeIds = new Set<string>();
  for (const alert of current) {
    if (activeIds.has(alert.id)) continue;
    activeIds.add(alert.id);
    const existing = byId.get(alert.id);
    if (existing && existing.status === 'active') {
      byId.set(alert.id, { ...existing, ...alert, lastSeenMs: nowMs });
    } else {
      byId.set(alert.id, {
        ...alert,
        status: 'active',
        firstSeenMs: nowMs,
        lastSeenMs: nowMs,
        resolvedAtMs: null,
      });
    }
  }
  for (const [id, item] of byId) {
    if (item.status === 'active' && !activeIds.has(id)) {
      byId.set(id, { ...item, status: 'resolved', resolvedAtMs: nowMs, lastSeenMs: nowMs });
    }
  }
  return [...byId.values()].sort((a, b) => b.lastSeenMs - a.lastSeenMs).slice(0, 80);
}
