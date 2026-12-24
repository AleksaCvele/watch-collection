import { describe, expect, test } from 'vitest';
import { actions } from '../src/lib/actions';
import { checksFor, upcomingEvents } from '../src/lib/checks';
import { FunctionId } from '../src/lib/functions';
import { awayMinutes, simulate } from '../src/lib/simulate';
import { toggleTracker, trackerOn, trackersFor } from '../src/lib/trackers';
import { Movement, createWatch } from '../src/types';
import { at, automatic, diveLook, find, quartz } from './helpers';

const ids = (functions: FunctionId[], movement: Movement = 'quartz') => trackersFor(createWatch({ movement, functions })).map((t) => t.id);

describe('functions bring in their trackers', () => {
  const base = ids([]);
  test.each<[FunctionId, string]>([
    ['date', 'date'],
    ['big-date', 'date'],
    ['day-date', 'date'],
    ['annual-calendar', 'date'],
    ['moonphase', 'moon'],
    ['precision-moonphase', 'moon'],
    ['gmt', 'second-zone'],
    ['world-time', 'second-zone'],
    ['radio-controlled', 'sync'],
    ['dive-bezel', 'pressure-test'],
  ])('%s → %s', (fn, tracker) => {
    expect(base).not.toContain(tracker);
    expect(ids([fn])).toContain(tracker);
  });
  test.each<[Movement, string]>([
    ['automatic', 'power'],
    ['quartz', 'battery'],
    ['solar', 'light'],
    ['kinetic', 'kinetic'],
    ['smart', 'charge'],
  ])('%s movement → %s', (movement, tracker) => expect(ids([], movement)).toContain(tracker));

  test('a watch that sets itself is left out of time, date and moon checks', () => {
    const on = ids(['date', 'moonphase', 'gmt', 'radio-controlled']);
    expect(on).toContain('sync');
    for (const t of ['time', 'date', 'moon', 'second-zone']) expect(on).not.toContain(t);
  });
  test('perpetual calendars have no month-end check', () => {
    expect(ids(['perpetual-calendar', 'big-date'], 'automatic')).toContain('perpetual');
    expect(ids(['perpetual-calendar', 'big-date'], 'automatic')).not.toContain('date');
  });
});

describe('switching a tracker off', () => {
  const now = at(2026, 12, 2);
  const w = quartz(at(2026, 11, 20), { functions: ['seconds', 'date'] });
  test('removes its checks and its calendar events, and back on restores them', () => {
    expect(find(w, now, 'date')?.title).toBe('Date shows 1, today is the 2nd');
    const off = toggleTracker(w, 'date');
    expect(trackerOn(off, 'date')).toBe(false);
    expect(find(off, now, 'date')).toBeUndefined();
    expect(upcomingEvents([off], now, 100).some((e) => e.kind === 'month-end')).toBe(false);
    expect(upcomingEvents([w], now, 100).some((e) => e.kind === 'month-end')).toBe(true);
    expect(find(toggleTracker(off, 'date'), now, 'date')).toBeDefined();
  });
  test("works for the owner's own reminders too", () => {
    const mine = { ...w, customChecks: [{ id: 'c1', label: 'Clean', intervalDays: 7, lastDone: '2026-11-01' }] };
    expect(find(mine, now, 'custom')).toBeDefined();
    expect(find(toggleTracker(mine, 'custom-c1'), now, 'custom')).toBeUndefined();
  });
});

describe('second time zone', () => {
  // New York changes on 14 March 2027, Paris on 28 March
  const set = at(2027, 3, 1);
  const w = quartz(set, { functions: ['seconds', 'gmt'], awayZone: 'America/New_York', awaySetAt: set.toISOString() });
  test('catches a clock change abroad while the local clocks stay put', () => {
    expect(checksFor(w, at(2027, 3, 13))).toEqual([]);
    const c = find(w, at(2027, 3, 16), 'zone');
    expect(c?.title).toBe('GMT hand is 1 h slow for New York');
    expect(c?.severity).toBe('action');
    expect(find(w, at(2027, 3, 16), 'time')).toBeUndefined();
    expect(find(c!.apply!(w, at(2027, 3, 16)), at(2027, 3, 17), 'zone')).toBeUndefined();
  });
  test('correcting only the local time does not hide it', () => {
    const later = at(2027, 3, 30);
    const { awaySetAt, ...rest } = w;
    const noOwnDate = { ...rest, dateSetAt: undefined, functions: ['seconds', 'gmt', 'date'] as FunctionId[] };
    const fixed = actions.timeSet(noOwnDate, later);
    expect(find(fixed, later, 'time')).toBeUndefined();
    expect(find(fixed, later, 'zone')).toBeDefined();
  });
  test('the hand keeps showing the old offset until it is set', () => {
    // 12:00 in Paris is 07:00 in New York that week, but the hand still says 06:00
    expect(awayMinutes(simulate(w, at(2027, 3, 16)), at(2027, 3, 16).getTime())).toBe(6 * 60);
  });
  test('stays quiet until a place is picked, and for places without clock changes', () => {
    expect(find({ ...w, awayZone: undefined }, at(2027, 3, 16), 'zone')).toBeUndefined();
    expect(find({ ...w, awayZone: 'Not/AZone' }, at(2027, 3, 16), 'zone')).toBeUndefined();
    expect(find({ ...w, awayZone: 'Asia/Tokyo' }, at(2027, 8, 1), 'zone')).toBeUndefined();
  });
  test('both changes of the year are in the calendar export', () => {
    const zone = upcomingEvents([w], at(2027, 3, 2), 366).filter((e) => e.kind === 'zone');
    expect(zone.map((e) => [e.date.getMonth() + 1, e.date.getDate()])).toEqual([[3, 14], [11, 7]]);
    expect(new Set(zone.map((e) => e.id)).size).toBe(2);
  });
});

test('a precision moonphase stays right where a normal one has drifted', () => {
  const set = at(2020, 1, 10);
  const now = at(2026, 12, 23);
  expect(find(quartz(set, { functions: ['moonphase'] }), now, 'moon')).toBeDefined();
  expect(find(quartz(set, { functions: ['precision-moonphase'] }), now, 'moon')).toBeUndefined();
});

test('a stopped watch reports only that it stopped, until it is wound', () => {
  // the date, the hour (daylight saving) and the GMT hand are all wrong too, but none of that matters yet
  const w = automatic(at(2026, 10, 20), { functions: ['seconds', 'date', 'moonphase', 'gmt'], awayZone: 'America/New_York' });
  expect(checksFor(w, at(2026, 12, 23)).map((c) => c.kind)).toEqual(['stopped']);
});

describe('stopped perpetual calendar', () => {
  const w = automatic(at(2026, 12, 20), { functions: ['seconds', 'perpetual-calendar'] });
  test("gives the reset steps with today's values", () => {
    const c = find(w, at(2026, 12, 23), 'stopped');
    expect(c?.title).toBe('Stopped: the calendar needs a full reset');
    expect(c?.guide?.join(' ')).toContain('Wednesday, 23 December, year 2 after a leap year');
  });
  test('no steps for an ordinary date, or when switched off', () => {
    expect(find({ ...w, functions: ['date'] }, at(2026, 12, 23), 'stopped')?.guide).toBeUndefined();
    expect(find(toggleTracker(w, 'perpetual'), at(2026, 12, 23), 'stopped')?.guide).toBeUndefined();
  });
});

describe('solar, kinetic and smartwatches', () => {
  const set = at(2026, 6, 1);
  test('reminds after its interval, counting from the last wear', () => {
    const w = quartz(set, { movement: 'solar', wearLog: ['2026-07-01'] });
    expect(find(w, at(2026, 8, 29), 'light')).toBeUndefined();
    expect(find(w, at(2026, 8, 31), 'light')?.title).toBe('No light for 61 days');
  });
  test('the button and the interval both work', () => {
    const now = at(2026, 9, 15);
    const w = quartz(set, { movement: 'solar' });
    expect(find(find(w, now, 'light')!.apply!(w, now), now, 'light')).toBeUndefined();
    expect(find({ ...w, trackerDays: { light: 180 } }, now, 'light')).toBeUndefined();
  });
  test('kinetic and smart have their own', () => {
    expect(find(quartz(set, { movement: 'kinetic' }), at(2026, 7, 5), 'charge')?.actionLabel).toBe('Charged');
    expect(find(quartz(set, { movement: 'smart' }), at(2026, 7, 5), 'charge')?.title).toBe('Not charged for 34 days');
  });
});

describe('watches that set themselves', () => {
  const w = quartz(at(2026, 10, 1), { functions: ['seconds', 'date', 'radio-controlled'] });
  test('asks once after a clock change, then again every so often', () => {
    expect(checksFor(w, at(2026, 10, 24))).toEqual([]);
    const c = find(w, at(2026, 10, 26), 'sync');
    expect(c?.title).toBe('Check that it followed the clock change');
    const ok = c!.apply!(w, at(2026, 10, 26));
    expect(find(ok, at(2026, 12, 1), 'sync')).toBeUndefined();
    expect(find(ok, at(2027, 2, 1), 'sync')?.severity).toBe('info');
  });
});

describe('pressure test', () => {
  const now = at(2026, 12, 23);
  const w = quartz(now, { appearance: diveLook });
  test('comes with a dive bezel or 100 m of water resistance', () => {
    expect(find(w, now, 'pressure')?.title).toBe('Pressure test: not recorded yet');
    expect(find(quartz(now, { waterResistanceM: 100 }), now, 'pressure')).toBeDefined();
    expect(find(quartz(now, { waterResistanceM: 50 }), now, 'pressure')).toBeUndefined();
  });
  test('repeats yearly, and shows up in the calendar', () => {
    const tested = { ...w, trackerLog: { 'pressure-test': at(2026, 2, 1).toISOString() } };
    expect(find(tested, now, 'pressure')).toBeUndefined();
    expect(upcomingEvents([tested], now, 60).map((e) => e.title)).toContain('Pressure test: Untitled watch');
    expect(find(tested, at(2027, 2, 10), 'pressure')?.title).toBe('Pressure test is overdue');
  });
  test("doesn't double up on a reminder you already made", () => {
    const own = { ...w, customChecks: [{ id: 'c', label: 'Pressure test', intervalDays: 365, lastDone: '2026-10-01' }] };
    expect(trackersFor(own).map((t) => t.id)).not.toContain('pressure-test');
  });
});
