import { SCHEMA_VERSION, Watch, createWatch, newId } from '../types';
import { FunctionId, isFunctionId } from './functions';

/** Fields a version 1 record had where `functions` is now. */
interface LegacyFields {
  calendar?: 'none' | 'date' | 'day-date' | 'annual' | 'perpetual';
  moonphase?: boolean;
  gmt?: boolean;
  chronograph?: boolean;
  autoSync?: boolean;
}

export type StoredWatch = Partial<Watch> & LegacyFields;

const LEGACY_CALENDAR: Record<string, FunctionId | undefined> = {
  date: 'date',
  'day-date': 'day-date',
  annual: 'annual-calendar',
  perpetual: 'perpetual-calendar',
};

/** Version 1 → 2: calendar type and complication switches become `functions`. */
function functionsFromLegacy(raw: StoredWatch): FunctionId[] {
  const out: FunctionId[] = ['seconds'];
  const calendar = LEGACY_CALENDAR[raw.calendar ?? 'date'];
  if (calendar) out.push(calendar);
  if (raw.moonphase) out.push('moonphase');
  if (raw.gmt) out.push('gmt');
  if (raw.chronograph) out.push('chronograph');
  if (raw.autoSync && raw.movement !== 'smart') out.push('radio-controlled');
  return out;
}

/**
 * Bring a stored or imported record up to the current shape. This happens as
 * records are read; what's in storage only changes once a watch is saved.
 */
export function migrateWatch(raw: StoredWatch): Watch {
  const { calendar, moonphase, gmt, chronograph, autoSync, ...rest } = raw;
  const functions = (raw.schema ?? 1) < 2 ? functionsFromLegacy(raw) : (raw.functions ?? []).filter(isFunctionId);
  return createWatch({
    // Leave dates that were never recorded empty; createWatch would fill in "now".
    timeSetAt: undefined,
    dateSetAt: undefined,
    moonSetAt: undefined,
    woundAt: undefined,
    ...rest,
    id: raw.id ?? newId(),
    schema: SCHEMA_VERSION,
    functions,
  });
}
