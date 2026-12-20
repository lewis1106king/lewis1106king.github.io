export type SimFrame = {
  t: number;
  photo: number;
  drones: Array<{ id: string; lat: number; lng: number; heading: number; battery: number; lost: boolean; alt?: number; fault?: boolean }>;
};

export type SimRecord = {
  id: string;
  at: string;
  scenario: string;
  drones: number;
  photo: number;
  time: number;
  success: boolean;
  events: Array<{ t: number; message: string }>;
  frames: SimFrame[];
  area: Array<{ lat: number; lng: number }>;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('teams-sim-records', 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('records')) request.result.createObjectStore('records', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveSimRecord(record: SimRecord): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('records', 'readwrite');
    tx.objectStore('records').put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listSimRecords(): Promise<SimRecord[]> {
  const db = await openDb();
  const rows = await new Promise<SimRecord[]>((resolve, reject) => {
    const request = db.transaction('records', 'readonly').objectStore('records').getAll();
    request.onsuccess = () => resolve((request.result as SimRecord[]) ?? []);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
