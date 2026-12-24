import { checksFor } from '../src/lib/checks';
import { CheckItem } from '../src/lib/trackers';
import { Watch, createWatch, defaultAppearance } from '../src/types';

/** Tests run in Europe/Paris (see vite.config.ts): local time, months from 1. */
export const at = (y: number, m: number, d: number, h = 12, min = 0, s = 0) => new Date(y, m - 1, d, h, min, s);

/** A quartz watch set at `set`, so nothing about winding gets in the way. */
export function quartz(set: Date, patch: Partial<Watch> = {}): Watch {
  const iso = set.toISOString();
  return createWatch({ movement: 'quartz', timeSetAt: iso, dateSetAt: iso, moonSetAt: iso, createdAt: iso, functions: ['seconds'], ...patch });
}

export const automatic = (wound: Date, patch: Partial<Watch> = {}) =>
  quartz(wound, { movement: 'automatic', powerReserveHours: 42, woundAt: wound.toISOString(), ...patch });

export const diveLook = { ...defaultAppearance(), bezel: 'diver' as const };

export const find = (w: Watch, now: Date, kind: CheckItem['kind']) => checksFor(w, now).find((c) => c.kind === kind);
