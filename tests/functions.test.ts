import { expect, test } from 'vitest';
import { FUNCTIONS, calendarOf, dialFeatures, functionsOf, isAutoSync, toggleFunction } from '../src/lib/functions';
import { migrateWatch } from '../src/lib/migrate';
import { SCHEMA_VERSION, createWatch } from '../src/types';
import { dialLayout } from '../src/three/dial';
import { diveLook } from './helpers';

test('picking a calendar replaces the previous one, and leaves the rest alone', () => {
  const list = toggleFunction(['seconds', 'date', 'big-date', 'gmt'], 'annual-calendar');
  expect(list).toEqual(['seconds', 'big-date', 'gmt', 'annual-calendar']);
  expect(toggleFunction(list, 'annual-calendar')).toEqual(['seconds', 'big-date', 'gmt']);
});

test('movement and bezel imply functions', () => {
  const w = createWatch({ movement: 'solar', functions: [], appearance: diveLook });
  expect(functionsOf(w)).toEqual(new Set(['hours', 'minutes', 'solar', 'dive-bezel']));
  // the dive bezel is only drawn on round cases, so a cushion case doesn't imply it
  expect(functionsOf({ ...w, appearance: { ...diveLook, caseShape: 'cushion' } }).has('dive-bezel')).toBe(false);
});

test('calendar type follows from the functions', () => {
  expect(calendarOf({ functions: [] })).toBe('none');
  expect(calendarOf({ functions: ['big-date'] })).toBe('date');
  expect(calendarOf({ functions: ['big-date', 'perpetual-calendar'] })).toBe('perpetual');
});

test('every function has its own id, label and group', () => {
  expect(new Set(FUNCTIONS.map((f) => f.id)).size).toBe(FUNCTIONS.length);
  expect(FUNCTIONS.every((f) => f.label && f.icon && f.group)).toBe(true);
});

test('small seconds get their own subdial, clear of the moon', () => {
  expect(dialLayout(dialFeatures({ functions: ['small-seconds'] })).subdials).toEqual([{ slot: '6', kind: 'seconds' }]);
  const withMoon = dialLayout(dialFeatures({ functions: ['small-seconds', 'moonphase', 'date'] }));
  expect(withMoon.moon).toBe('6');
  expect(withMoon.subdials).toEqual([{ slot: '9', kind: 'seconds' }]);
});

test('version 1 records keep what they could do', () => {
  const v1 = {
    id: 'abc',
    brand: 'Old',
    model: 'One',
    movement: 'manual' as const,
    calendar: 'annual' as const,
    moonphase: true,
    gmt: true,
    chronograph: true,
    autoSync: false,
    woundAt: '2026-12-01T10:00:00.000Z',
    photoIds: ['p1'],
    customChecks: [{ id: 'c', label: 'Clean', intervalDays: 30 }],
  };
  const w = migrateWatch(v1);
  expect(w).toMatchObject({ id: 'abc', brand: 'Old', schema: SCHEMA_VERSION, woundAt: v1.woundAt, photoIds: ['p1'], customChecks: v1.customChecks });
  expect(w.functions).toEqual(['seconds', 'annual-calendar', 'moonphase', 'gmt', 'chronograph']);
  for (const old of ['calendar', 'moonphase', 'gmt', 'chronograph', 'autoSync']) expect(w).not.toHaveProperty(old);
  // a date that was never recorded must not turn into "just now"
  expect(w.timeSetAt).toBeUndefined();
});

test('version 1: no date stays no date, and self-setting carries over', () => {
  expect(migrateWatch({ calendar: 'none' }).functions).toEqual(['seconds']);
  const radio = migrateWatch({ calendar: 'perpetual', autoSync: true, movement: 'quartz' });
  expect(radio.functions).toEqual(['seconds', 'perpetual-calendar', 'radio-controlled']);
  expect(isAutoSync(radio)).toBe(true);
});

test('current records pass through unchanged, minus functions this version does not know', () => {
  const w = createWatch({ functions: ['date'], trackersOff: ['unworn'], trackerDays: { light: 90 }, awayZone: 'Asia/Tokyo' });
  expect(migrateWatch(structuredClone(w))).toEqual(w);
  expect(migrateWatch({ ...w, functions: ['date', 'time-machine' as never] }).functions).toEqual(['date']);
});
