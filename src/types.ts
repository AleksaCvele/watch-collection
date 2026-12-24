import type { FunctionId } from './lib/functions';

export type Movement = 'automatic' | 'manual' | 'quartz' | 'solar' | 'kinetic' | 'smart';
/** How the date behaves; worked out from the watch's functions. */
export type CalendarType = 'none' | 'date' | 'day-date' | 'annual' | 'perpetual';
export type CaseShape = 'round' | 'cushion' | 'square';
export type CaseMaterial = 'steel' | 'yellow-gold' | 'rose-gold' | 'titanium' | 'black-dlc' | 'bronze';
export type BezelStyle = 'smooth' | 'fluted' | 'diver' | 'gmt' | 'tachymeter';
export type DialFinish = 'sunburst' | 'matte' | 'fume';
export type IndexStyle = 'baton' | 'dot' | 'roman' | 'arabic';
export type HandStyle = 'baton' | 'dauphine' | 'sword';
export type StrapType = 'bracelet' | 'leather' | 'rubber' | 'nato';

/** Everything the 3D model needs to look like the real watch. */
export interface Appearance {
  caseShape: CaseShape;
  caseSize: number; // mm
  caseMaterial: CaseMaterial;
  bezel: BezelStyle;
  bezelColor: string;
  bezelColor2: string; // second colour of a two-tone GMT bezel
  dialColor: string;
  dialFinish: DialFinish;
  indexStyle: IndexStyle;
  handStyle: HandStyle;
  accentColor: string; // seconds hand, GMT hand
  lumeColor: string;
  strap: StrapType;
  strapColor: string;
}

export interface CustomCheck {
  id: string;
  label: string;
  intervalDays: number;
  lastDone?: string; // YYYY-MM-DD
}

/** One accuracy reading: how far the watch was from true time, leaving out daylight saving. */
export interface RateReading {
  at: string; // ISO timestamp
  offsetMs: number; // + fast, - slow
}

/** Shape of a stored watch. Raise it when a change needs a step in lib/migrate.ts. */
export const SCHEMA_VERSION = 2;

export interface Watch {
  id: string;
  schema: number;
  brand: string;
  model: string;
  reference: string;
  nickname: string;
  year: string;
  caliber: string;

  movement: Movement;
  powerReserveHours: number;
  /** Measured accuracy in seconds per day (+ fast, - slow). 0 = unknown. */
  rateSecPerDay: number;
  /** What the watch does. Use functionsOf() to include what the movement and bezel imply. */
  functions: FunctionId[];
  waterResistanceM?: number;
  /** IANA zone the GMT hand or world-time ring is set to. */
  awayZone?: string;

  appearance: Appearance;

  // Tracking: ISO timestamps of the last time each thing was done.
  timeSetAt?: string;
  dateSetAt?: string;
  moonSetAt?: string;
  woundAt?: string;
  awaySetAt?: string;
  /** Accuracy readings, oldest first. Only those since the time was last set count. */
  readings: RateReading[];
  servicedAt?: string; // YYYY-MM-DD
  serviceIntervalYears: number;
  batteryAt?: string; // YYYY-MM-DD
  batteryLifeYears: number;
  wearLog: string[]; // YYYY-MM-DD
  customChecks: CustomCheck[];

  // Trackers follow from the functions; only what differs from the default is stored.
  trackersOff: string[];
  /** When a repeating tracker was last done (ISO), by tracker id. */
  trackerLog: Record<string, string>;
  /** Repeating trackers whose interval was changed, in days, by tracker id. */
  trackerDays: Record<string, number>;

  photoIds: string[];
  coverPhotoId?: string;

  purchaseDate?: string;
  purchasePrice: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export const MOVEMENTS: { value: Movement; label: string }[] = [
  { value: 'automatic', label: 'Automatic' },
  { value: 'manual', label: 'Manual wind' },
  { value: 'quartz', label: 'Quartz (battery)' },
  { value: 'solar', label: 'Solar quartz' },
  { value: 'kinetic', label: 'Kinetic' },
  { value: 'smart', label: 'Smartwatch' },
];

export const CASE_MATERIALS: { value: CaseMaterial; label: string }[] = [
  { value: 'steel', label: 'Steel' },
  { value: 'titanium', label: 'Titanium' },
  { value: 'yellow-gold', label: 'Yellow gold' },
  { value: 'rose-gold', label: 'Rose gold' },
  { value: 'black-dlc', label: 'Black DLC' },
  { value: 'bronze', label: 'Bronze' },
];

export const CASE_SHAPES: { value: CaseShape; label: string }[] = [
  { value: 'round', label: 'Round' },
  { value: 'cushion', label: 'Cushion' },
  { value: 'square', label: 'Rectangular' },
];

export const BEZELS: { value: BezelStyle; label: string }[] = [
  { value: 'smooth', label: 'Smooth' },
  { value: 'fluted', label: 'Fluted' },
  { value: 'diver', label: 'Dive' },
  { value: 'gmt', label: 'GMT 24h' },
  { value: 'tachymeter', label: 'Tachymeter' },
];

export const DIAL_FINISHES: { value: DialFinish; label: string }[] = [
  { value: 'sunburst', label: 'Sunburst' },
  { value: 'matte', label: 'Matte' },
  { value: 'fume', label: 'Fumé' },
];

export const INDEX_STYLES: { value: IndexStyle; label: string }[] = [
  { value: 'baton', label: 'Batons' },
  { value: 'dot', label: 'Dive dots' },
  { value: 'roman', label: 'Roman' },
  { value: 'arabic', label: 'Arabic' },
];

export const HAND_STYLES: { value: HandStyle; label: string }[] = [
  { value: 'baton', label: 'Baton' },
  { value: 'sword', label: 'Sword' },
  { value: 'dauphine', label: 'Dauphine' },
];

export const STRAPS: { value: StrapType; label: string }[] = [
  { value: 'bracelet', label: 'Bracelet' },
  { value: 'leather', label: 'Leather' },
  { value: 'rubber', label: 'Rubber' },
  { value: 'nato', label: 'NATO' },
];

export const isMechanical = (m: Movement) => m === 'automatic' || m === 'manual';
export const hasRoundBezel = (a: Appearance) => a.caseShape === 'round';

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function defaultAppearance(): Appearance {
  return {
    caseShape: 'round',
    caseSize: 40,
    caseMaterial: 'steel',
    bezel: 'smooth',
    bezelColor: '#15171c',
    bezelColor2: '#8f1d22',
    dialColor: '#1c2b45',
    dialFinish: 'sunburst',
    indexStyle: 'baton',
    handStyle: 'baton',
    accentColor: '#d8462e',
    lumeColor: '#e9f2d8',
    strap: 'bracelet',
    strapColor: '#3a2618',
  };
}

export function createWatch(partial: Partial<Watch> = {}): Watch {
  const now = new Date().toISOString();
  const base: Watch = {
    id: newId(),
    schema: SCHEMA_VERSION,
    brand: '',
    model: '',
    reference: '',
    nickname: '',
    year: '',
    caliber: '',
    movement: 'automatic',
    powerReserveHours: 42,
    rateSecPerDay: 0,
    functions: ['seconds', 'date'],
    appearance: defaultAppearance(),
    timeSetAt: now,
    dateSetAt: now,
    moonSetAt: now,
    woundAt: now,
    serviceIntervalYears: 5,
    batteryLifeYears: 3,
    wearLog: [],
    customChecks: [],
    readings: [],
    trackersOff: [],
    trackerLog: {},
    trackerDays: {},
    photoIds: [],
    purchasePrice: '',
    notes: '',
    createdAt: now,
    updatedAt: now,
  };
  return {
    ...base,
    ...partial,
    appearance: { ...base.appearance, ...(partial.appearance ?? {}) },
    wearLog: partial.wearLog ?? [],
    customChecks: partial.customChecks ?? [],
    readings: partial.readings ?? [],
    trackersOff: partial.trackersOff ?? [],
    trackerLog: partial.trackerLog ?? {},
    trackerDays: partial.trackerDays ?? {},
    photoIds: partial.photoIds ?? [],
  };
}

export function displayName(w: Pick<Watch, 'brand' | 'model'>): string {
  return `${w.brand} ${w.model}`.trim() || 'Untitled watch';
}
