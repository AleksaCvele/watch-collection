import { useEffect, useState, useSyncExternalStore } from 'react';
import { StoredWatch, migrateWatch } from './lib/migrate';
import { SCHEMA_VERSION, Watch, newId } from './types';

// Everything lives in the browser's IndexedDB: watch records and photo blobs.

type StoreName = 'watches' | 'photos';

interface PhotoRecord {
  id: string;
  watchId: string;
  blob: Blob;
  createdAt: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('watch-collection', 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('watches')) d.createObjectStore('watches', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise<T>((resolve, reject) => {
    const tx = d.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// ---------------------------------------------------------------------------
// Watches: a tiny external store so every screen sees the same list.

interface Snapshot {
  loaded: boolean;
  watches: Watch[];
}

let snapshot: Snapshot = { loaded: false, watches: [] };
const listeners = new Set<() => void>();

function setWatches(watches: Watch[]) {
  snapshot = { loaded: true, watches };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useCollection(): Snapshot {
  return useSyncExternalStore(subscribe, () => snapshot);
}

export async function loadWatches() {
  const all = await run<StoredWatch[]>('watches', 'readonly', (s) => s.getAll() as IDBRequest<StoredWatch[]>);
  setWatches(all.map(migrateWatch).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
}

let persistAsked = false;
function askPersist() {
  if (persistAsked) return;
  persistAsked = true;
  navigator.storage?.persist?.().catch(() => {});
}

export async function saveWatch(w: Watch) {
  const next = { ...w, updatedAt: new Date().toISOString() };
  const exists = snapshot.watches.some((x) => x.id === w.id);
  setWatches(exists ? snapshot.watches.map((x) => (x.id === w.id ? next : x)) : [...snapshot.watches, next]);
  await run('watches', 'readwrite', (s) => s.put(next));
  askPersist();
}

export async function deleteWatch(id: string) {
  const w = snapshot.watches.find((x) => x.id === id);
  setWatches(snapshot.watches.filter((x) => x.id !== id));
  await run('watches', 'readwrite', (s) => s.delete(id));
  for (const pid of w?.photoIds ?? []) await deletePhotoRecord(pid);
}

// ---------------------------------------------------------------------------
// Photos

/** Shrink big phone photos so the collection stays light. */
async function prepareImage(file: File, max = 2200): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1_500_000) {
      bmp.close();
      return file;
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    return await new Promise<Blob>((res) => canvas.toBlob((b) => res(b ?? file), 'image/jpeg', 0.88));
  } catch {
    return file;
  }
}

export async function addPhotos(watchId: string, files: File[]): Promise<string[]> {
  const ids: string[] = [];
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;
    const blob = await prepareImage(file);
    const rec: PhotoRecord = { id: newId(), watchId, blob, createdAt: new Date().toISOString() };
    await run('photos', 'readwrite', (s) => s.put(rec));
    ids.push(rec.id);
  }
  askPersist();
  return ids;
}

export async function deletePhoto(id: string) {
  await deletePhotoRecord(id);
}

async function deletePhotoRecord(id: string) {
  await run('photos', 'readwrite', (s) => s.delete(id));
  const url = urlCache.get(id);
  if (url) {
    URL.revokeObjectURL(url);
    urlCache.delete(id);
  }
}

const urlCache = new Map<string, string>();

export function usePhotoUrl(id?: string): string | undefined {
  const [url, setUrl] = useState<string | undefined>(() => (id ? urlCache.get(id) : undefined));
  useEffect(() => {
    if (!id) {
      setUrl(undefined);
      return;
    }
    const cached = urlCache.get(id);
    if (cached) {
      setUrl(cached);
      return;
    }
    let alive = true;
    run<PhotoRecord | undefined>('photos', 'readonly', (s) => s.get(id) as IDBRequest<PhotoRecord | undefined>).then((rec) => {
      if (!rec || !alive) return;
      const u = URL.createObjectURL(rec.blob);
      urlCache.set(id, u);
      setUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [id]);
  return url;
}

// ---------------------------------------------------------------------------
// Backup: one JSON file with every watch and photo.

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

export async function exportBackup(): Promise<string> {
  const photos = await run<PhotoRecord[]>('photos', 'readonly', (s) => s.getAll() as IDBRequest<PhotoRecord[]>);
  const encoded = [];
  for (const p of photos) encoded.push({ id: p.id, watchId: p.watchId, createdAt: p.createdAt, dataUrl: await blobToDataUrl(p.blob) });
  return JSON.stringify({ app: 'watch-collection', version: SCHEMA_VERSION, exportedAt: new Date().toISOString(), watches: snapshot.watches, photos: encoded });
}

export async function importBackup(file: File): Promise<number> {
  const data = JSON.parse(await file.text());
  if (!Array.isArray(data?.watches)) throw new Error('This file is not a watch collection backup.');
  if (data.version > SCHEMA_VERSION) throw new Error('This backup is from a newer version of the app. Reload the app to update it, then try again.');
  for (const p of data.photos ?? []) {
    const blob = await (await fetch(p.dataUrl)).blob();
    await run('photos', 'readwrite', (s) => s.put({ id: p.id, watchId: p.watchId, createdAt: p.createdAt, blob }));
  }
  for (const raw of data.watches) await run('watches', 'readwrite', (s) => s.put(migrateWatch(raw)));
  await loadWatches();
  return data.watches.length;
}
