export type Movement = 'automatic' | 'manual' | 'quartz' | 'solar' | 'smart';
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

export interface Watch {
  id: string;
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
  /** Radio, GPS or Bluetooth controlled: sets itself. */
  autoSync: boolean;
  calendar: CalendarType;
  moonphase: boolean;
  gmt: boolean;
  chronograph: boolean;

  appearance: Appearance;

  // Tracking: ISO timestamps of the last time each thing was done.
  timeSetAt?: string;
  dateSetAt?: string;
  moonSetAt?: string;
  woundAt?: string;
  servicedAt?: string; // YYYY-MM-DD
  serviceIntervalYears: number;
  batteryAt?: string; // YYYY-MM-DD
  batteryLifeYears: number;
  wearLog: string[]; // YYYY-MM-DD
  customChecks: CustomCheck[];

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
  { value: 'smart', label: 'Smartwatch' },
];

export const CALENDARS: { value: CalendarType; label: string; hint: string }[] = [
  { value: 'none', label: 'No date', hint: 'Time only' },
  { value: 'date', label: 'Date', hint: 'Needs a nudge after 30-day months and February' },
  { value: 'day-date', label: 'Day & date', hint: 'Like a date watch, plus a day wheel' },
  { value: 'annual', label: 'Annual calendar', hint: 'Needs one correction a year, on 1 March' },
  { value: 'perpetual', label: 'Perpetual calendar', hint: 'Knows every month and leap year' },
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
export const isAutoSync = (w: Pick<Watch, 'autoSync' | 'movement'>) => w.autoSync || w.movement === 'smart';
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
    brand: '',
    model: '',
    reference: '',
    nickname: '',
    year: '',
    caliber: '',
    movement: 'automatic',
    powerReserveHours: 42,
    rateSecPerDay: 0,
    autoSync: false,
    calendar: 'date',
    moonphase: false,
    gmt: false,
    chronograph: false,
    appearance: defaultAppearance(),
    timeSetAt: now,
    dateSetAt: now,
    moonSetAt: now,
    woundAt: now,
    serviceIntervalYears: 5,
    batteryLifeYears: 3,
    wearLog: [],
    customChecks: [],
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
    photoIds: partial.photoIds ?? [],
  };
}

/** Fill in anything missing from older or imported records. */
export function normalizeWatch(raw: Partial<Watch>): Watch {
  return createWatch({ ...raw, id: raw.id ?? newId() });
}

export function displayName(w: Pick<Watch, 'brand' | 'model'>): string {
  return `${w.brand} ${w.model}`.trim() || 'Untitled watch';
}
