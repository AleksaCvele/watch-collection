import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { SCHEMA_VERSION, createWatch } from '../src/types';

const base64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));

// Node has no FileReader; this is the one method the app uses.
class NodeFileReader {
  result: string | null = null;
  onload?: () => void;
  onerror?: () => void;
  readAsDataURL(b: Blob) {
    b.arrayBuffer().then((buf) => {
      this.result = `data:${b.type};base64,${base64(new Uint8Array(buf))}`;
      this.onload?.();
    });
  }
}
vi.stubGlobal('FileReader', NodeFileReader);

type Store = typeof import('../src/store');

/** The app as after a page load: a fresh module, on whatever the database holds. */
async function reload(): Promise<Store> {
  vi.resetModules();
  return import('../src/store');
}

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));

const PIXELS = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7) % 256);
const photo = () => new Blob([PIXELS], { type: 'image/jpeg' });
const asFile = (data: unknown) => new File([typeof data === 'string' ? data : JSON.stringify(data)], 'backup.json', { type: 'application/json' });
const bytesOf = async (dataUrl: string) => new Uint8Array(await (await fetch(dataUrl)).arrayBuffer());

/** A watch exactly as the first published version stored it. */
const V1_WATCH = {
  id: 'w-old',
  brand: 'Sample',
  model: 'Annual Moon',
  reference: 'AM-1',
  nickname: '',
  year: '2019',
  caliber: 'A-1',
  movement: 'automatic',
  powerReserveHours: 60,
  rateSecPerDay: 2,
  autoSync: false,
  calendar: 'annual',
  moonphase: true,
  gmt: false,
  chronograph: true,
  appearance: {
    caseShape: 'round', caseSize: 40, caseMaterial: 'steel', bezel: 'smooth', bezelColor: '#15171c', bezelColor2: '#8f1d22', dialColor: '#1c2b45',
    dialFinish: 'sunburst', indexStyle: 'baton', handStyle: 'baton', accentColor: '#d8462e', lumeColor: '#e9f2d8', strap: 'bracelet', strapColor: '#3a2618',
  },
  timeSetAt: '2026-12-01T09:00:00.000Z',
  dateSetAt: '2026-12-01T09:00:00.000Z',
  woundAt: '2026-12-10T09:00:00.000Z',
  servicedAt: '2024-05-01',
  serviceIntervalYears: 5,
  batteryLifeYears: 3,
  wearLog: ['2026-12-09', '2026-12-10'],
  customChecks: [{ id: 'c1', label: 'Clean', intervalDays: 30, lastDone: '2026-12-01' }],
  photoIds: ['p1'],
  coverPhotoId: 'p1',
  purchasePrice: '',
  notes: 'made up',
  createdAt: '2026-11-01T09:00:00.000Z',
  updatedAt: '2026-12-10T09:00:00.000Z',
};
const V1_BACKUP = {
  app: 'watch-collection',
  version: 1,
  exportedAt: '2026-12-11T09:00:00.000Z',
  watches: [V1_WATCH],
  photos: [{ id: 'p1', watchId: 'w-old', createdAt: '2026-11-01T09:00:00.000Z', dataUrl: `data:image/jpeg;base64,${base64(PIXELS)}` }],
};

const exported = async (store: Store) => JSON.parse(await new Response(await store.exportBackup()).text());

function expectUpgraded(w: any) {
  const { autoSync, calendar, moonphase, gmt, chronograph, ...kept } = V1_WATCH;
  expect(w).toMatchObject({ ...kept, schema: SCHEMA_VERSION, functions: ['seconds', 'annual-calendar', 'moonphase', 'chronograph'] });
  expect(w).not.toHaveProperty('calendar');
  // it had no moon date of its own; that must not become "just now"
  expect(w.moonSetAt).toBeUndefined();
}

describe('old data', () => {
  test('a version 1 backup comes in whole: watch, trackers and photo', async () => {
    const store = await reload();
    expect(await store.importBackup(asFile(V1_BACKUP))).toBe(1);
    const out = await exported(await reload().then(async (s) => (await s.loadWatches(), s)));
    expect(out.watches).toHaveLength(1);
    expectUpgraded(out.watches[0]);
    expect(out.photos).toHaveLength(1);
    expect(await bytesOf(out.photos[0].dataUrl)).toEqual(PIXELS);
  });

  test('a database left by the first version opens with everything in it', async () => {
    await new Promise<void>((done, fail) => {
      const req = indexedDB.open('watch-collection', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('watches', { keyPath: 'id' }).put(V1_WATCH);
        req.result.createObjectStore('photos', { keyPath: 'id' }).put({ id: 'p1', watchId: 'w-old', blob: photo(), createdAt: V1_WATCH.createdAt });
      };
      req.onsuccess = () => (req.result.close(), done());
      req.onerror = () => fail(req.error);
    });
    const store = await reload();
    await store.loadWatches();
    const out = await exported(store);
    expectUpgraded(out.watches[0]);
    expect(await bytesOf(out.photos[0].dataUrl)).toEqual(PIXELS);
  });
});

describe('backup and restore', () => {
  const full = () =>
    createWatch({
      id: 'w-new', brand: 'Sample', model: 'Everything', functions: ['seconds', 'date', 'gmt'], awayZone: 'Asia/Tokyo', awaySetAt: '2026-12-01T09:00:00.000Z',
      waterResistanceM: 200, trackersOff: ['unworn'], trackerDays: { 'pressure-test': 700 }, trackerLog: { 'pressure-test': '2026-01-01T09:00:00.000Z' },
      readings: [{ at: '2026-12-02T09:00:00.000Z', offsetMs: 1500 }],
    });

  test('a round trip onto an empty device changes nothing', async () => {
    const a = await reload();
    const [id] = await a.addPhotos('w-new', [new File([photo()], 'a.jpg', { type: 'image/jpeg' })]);
    await a.saveWatch({ ...full(), photoIds: [id], coverPhotoId: id });
    const before = await exported(a);

    vi.stubGlobal('indexedDB', new IDBFactory());
    const b = await reload();
    await b.importBackup(asFile(before));
    const after = await exported(b);
    expect({ ...after, exportedAt: '' }).toEqual({ ...before, exportedAt: '' });
    expect(await bytesOf(after.photos[0].dataUrl)).toEqual(PIXELS);
  });

  test('restoring twice does not duplicate, and leaves other watches alone', async () => {
    const store = await reload();
    await store.saveWatch(createWatch({ id: 'mine', model: 'Mine' }));
    await store.importBackup(asFile(V1_BACKUP));
    await store.importBackup(asFile(V1_BACKUP));
    expect((await exported(store)).watches.map((w: any) => w.id).sort()).toEqual(['mine', 'w-old']);
  });

  test('a date that was cleared stays empty', async () => {
    const store = await reload();
    await store.importBackup(asFile({ ...V1_BACKUP, version: SCHEMA_VERSION, photos: [], watches: [{ ...full(), timeSetAt: undefined }] }));
    expect((await exported(store)).watches[0].timeSetAt).toBeUndefined();
  });

  test.each([
    ['from a newer app', { ...V1_BACKUP, version: SCHEMA_VERSION + 1 }, /newer version/],
    ['some other JSON', { hello: 'world' }, /not a watch collection backup/],
    ['not JSON at all', 'nope', /./],
  ])('refuses a file %s, and keeps what is there', async (_, data, message) => {
    const store = await reload();
    await store.saveWatch(createWatch({ id: 'mine' }));
    await expect(store.importBackup(asFile(data))).rejects.toThrow(message);
    expect((await exported(store)).watches.map((w: any) => w.id)).toEqual(['mine']);
  });

  test('deleting a watch takes its photos with it', async () => {
    const store = await reload();
    await store.importBackup(asFile(V1_BACKUP));
    await store.deleteWatch('w-old');
    const out = await exported(store);
    expect([out.watches, out.photos]).toEqual([[], []]);
  });
});
