import type { CalendarType, Watch } from '../types';

/**
 * The shared vocabulary of what a watch can do. The editor, the migration and
 * (later) the catalog all fill the same `watch.functions` list, and the tracker
 * rules in trackers.ts read it.
 */
export type FunctionId =
  | 'hours'
  | 'minutes'
  | 'seconds'
  | 'small-seconds'
  | 'date'
  | 'big-date'
  | 'day-date'
  | 'annual-calendar'
  | 'perpetual-calendar'
  | 'moonphase'
  | 'precision-moonphase'
  | 'gmt'
  | 'world-time'
  | 'chronograph'
  | 'flyback'
  | 'tachymeter'
  | 'power-reserve-indicator'
  | 'solar'
  | 'kinetic'
  | 'radio-controlled'
  | 'smart'
  | 'alarm'
  | 'dive-bezel'
  | 'tourbillon'
  | 'minute-repeater';

export type FunctionGroup = 'display' | 'calendar' | 'sky' | 'timing' | 'power' | 'other';

export interface FunctionDef {
  id: FunctionId;
  label: string;
  hint: string;
  icon: string;
  group: FunctionGroup;
  /** Picking one replaces any other function with the same tag. */
  oneOf?: string;
  /** Never picked by hand: every watch has it, or it follows from the movement type. */
  implied?: 'always' | 'movement';
  /** False when the 3D model doesn't draw it yet. */
  drawn?: false;
}

export const FUNCTION_GROUPS: { id: FunctionGroup; label: string }[] = [
  { id: 'display', label: 'Display' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'sky', label: 'Moon & travel' },
  { id: 'timing', label: 'Timing' },
  { id: 'power', label: 'Power & sync' },
  { id: 'other', label: 'Other' },
];

export const FUNCTIONS: FunctionDef[] = [
  { id: 'hours', label: 'Hours', hint: 'Every watch', icon: 'clock', group: 'display', implied: 'always' },
  { id: 'minutes', label: 'Minutes', hint: 'Every watch', icon: 'clock', group: 'display', implied: 'always' },
  { id: 'seconds', label: 'Seconds hand', hint: 'Central seconds hand', icon: 'clock', group: 'display' },
  { id: 'small-seconds', label: 'Small seconds', hint: 'Running seconds in a subdial', icon: 'clock', group: 'display' },

  { id: 'date', label: 'Date', hint: 'Counts to 31 every month', icon: 'calendar', group: 'calendar', oneOf: 'calendar' },
  { id: 'day-date', label: 'Day & date', hint: 'A date plus the day of the week', icon: 'calendar', group: 'calendar', oneOf: 'calendar' },
  { id: 'annual-calendar', label: 'Annual calendar', hint: 'Knows 30 and 31-day months, not February', icon: 'calendar', group: 'calendar', oneOf: 'calendar' },
  { id: 'perpetual-calendar', label: 'Perpetual calendar', hint: 'Knows every month and leap year', icon: 'calendar', group: 'calendar', oneOf: 'calendar' },
  { id: 'big-date', label: 'Big date', hint: 'Oversized date on two discs', icon: 'calendar', group: 'calendar' },

  { id: 'moonphase', label: 'Moonphase', hint: 'Drifts about a day every 2.7 years', icon: 'moon', group: 'sky', oneOf: 'moon' },
  { id: 'precision-moonphase', label: 'Precision moonphase', hint: 'Drifts about a day in 122 years', icon: 'moon', group: 'sky', oneOf: 'moon' },
  { id: 'gmt', label: 'GMT hand', hint: 'A second time zone on a 24-hour hand', icon: 'globe', group: 'sky' },
  { id: 'world-time', label: 'World time', hint: 'Every time zone on a city ring', icon: 'globe', group: 'sky', drawn: false },

  { id: 'chronograph', label: 'Chronograph', hint: 'A stopwatch', icon: 'stopwatch', group: 'timing', oneOf: 'chrono' },
  { id: 'flyback', label: 'Flyback chronograph', hint: 'Restarts with one push', icon: 'stopwatch', group: 'timing', oneOf: 'chrono' },
  { id: 'tachymeter', label: 'Tachymeter', hint: 'Speed scale; also set by the tachymeter bezel', icon: 'gauge', group: 'timing', drawn: false },

  { id: 'radio-controlled', label: 'Sets itself', hint: 'Radio, GPS or phone controlled', icon: 'signal', group: 'power', drawn: false },
  { id: 'power-reserve-indicator', label: 'Power reserve display', hint: 'Shows how much winding is left', icon: 'gauge', group: 'power', drawn: false },
  { id: 'solar', label: 'Solar charging', hint: 'From the movement type', icon: 'sun', group: 'power', implied: 'movement' },
  { id: 'kinetic', label: 'Kinetic charging', hint: 'From the movement type', icon: 'bolt', group: 'power', implied: 'movement' },
  { id: 'smart', label: 'Smartwatch', hint: 'From the movement type', icon: 'battery', group: 'power', implied: 'movement' },

  { id: 'dive-bezel', label: 'Dive bezel', hint: 'Also set by the dive bezel under “How it looks”', icon: 'drop', group: 'other' },
  { id: 'alarm', label: 'Alarm', hint: 'Rings or vibrates at a set time', icon: 'bell', group: 'other', drawn: false },
  { id: 'tourbillon', label: 'Tourbillon', hint: 'Rotating escapement', icon: 'gear', group: 'other', drawn: false },
  { id: 'minute-repeater', label: 'Minute repeater', hint: 'Chimes the time', icon: 'bell', group: 'other', drawn: false },
];

const BY_ID = new Map(FUNCTIONS.map((f) => [f.id, f]));

export const functionDef = (id: FunctionId): FunctionDef => BY_ID.get(id)!;
export const isFunctionId = (id: unknown): id is FunctionId => BY_ID.has(id as FunctionId);

type Source = Pick<Watch, 'functions' | 'movement' | 'appearance'>;

/** Functions that follow from another setting, and which one. They can't be unticked on their own. */
export function impliedFunctions(w: Source): Map<FunctionId, string> {
  const out = new Map<FunctionId, string>([
    ['hours', 'every watch'],
    ['minutes', 'every watch'],
  ]);
  if (w.movement === 'solar' || w.movement === 'kinetic' || w.movement === 'smart') out.set(w.movement, 'from the movement');
  if (w.appearance.caseShape === 'round') {
    if (w.appearance.bezel === 'diver') out.set('dive-bezel', 'from the bezel');
    if (w.appearance.bezel === 'tachymeter') out.set('tachymeter', 'from the bezel');
  }
  return out;
}

/** Everything this watch does: what was picked, plus what its movement and bezel imply. */
export function functionsOf(w: Source): Set<FunctionId> {
  return new Set([...impliedFunctions(w).keys(), ...w.functions]);
}

export function hasFunction(w: Source, ...ids: FunctionId[]): boolean {
  const all = functionsOf(w);
  return ids.some((id) => all.has(id));
}

/** Tick or untick a function, dropping any it can't be combined with. */
export function toggleFunction(list: FunctionId[], id: FunctionId): FunctionId[] {
  if (list.includes(id)) return list.filter((f) => f !== id);
  const tag = functionDef(id).oneOf;
  return [...list.filter((f) => !tag || functionDef(f).oneOf !== tag), id];
}

// --- What the simulation and the dial need to know ------------------------------

export function calendarOf(w: Pick<Watch, 'functions'>): CalendarType {
  const f = w.functions;
  if (f.includes('perpetual-calendar')) return 'perpetual';
  if (f.includes('annual-calendar')) return 'annual';
  if (f.includes('day-date')) return 'day-date';
  if (f.includes('date') || f.includes('big-date')) return 'date';
  return 'none';
}

export const isAutoSync = (w: Pick<Watch, 'functions' | 'movement'>) =>
  w.movement === 'smart' || w.functions.includes('radio-controlled');

export interface DialFeatures {
  calendar: CalendarType;
  bigDate: boolean;
  moonphase: boolean;
  gmt: boolean;
  chronograph: boolean;
  centralSeconds: boolean;
  smallSeconds: boolean;
}

export function dialFeatures(w: Pick<Watch, 'functions'>): DialFeatures {
  const f = w.functions;
  const chronograph = f.includes('chronograph') || f.includes('flyback');
  return {
    calendar: calendarOf(w),
    bigDate: f.includes('big-date'),
    moonphase: f.includes('moonphase') || f.includes('precision-moonphase'),
    gmt: f.includes('gmt'),
    chronograph,
    // a chronograph always has its central stopwatch hand
    centralSeconds: f.includes('seconds') || chronograph,
    smallSeconds: f.includes('small-seconds'),
  };
}
