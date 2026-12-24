import { describe, expect, test } from 'vitest';
import { actions } from '../src/lib/actions';
import { checksFor, statusOf, upcomingEvents } from '../src/lib/checks';
import { handsInstant, simulate } from '../src/lib/simulate';
import { DAY, HOUR, MIN, addDays, daysInMonth, findOffsetChange, isoDay, zoneOffset } from '../src/lib/time';
import { Watch } from '../src/types';
import { at, automatic, find, quartz } from './helpers';

const plus = (d: Date, ms: number) => new Date(d.getTime() + ms);
const minus = (d: Date, ms: number) => plus(d, -ms);
const shows = (w: Watch, now: Date) => simulate(w, now).displayedDate;
const clicks = (w: Watch, now: Date) => simulate(w, now).dateClicks;

describe('date wheel', () => {
  const dated = (set: Date, fn: Watch['functions'][number] = 'date') => quartz(set, { functions: ['seconds', fn] });

  test.each([
    ['a 31-day month needs nothing', at(2026, 12, 20), at(2027, 1, 2), 2, 0],
    ['a 30-day month needs one click', at(2026, 11, 20), at(2026, 12, 1), 31, 1],
    ['February needs three', at(2027, 2, 20), at(2027, 3, 1), 29, 3],
    ['February in a leap year needs two', at(2028, 2, 20), at(2028, 3, 1), 30, 2],
    ['short months add up: February and April need four', at(2027, 1, 10), at(2027, 5, 1), 28, 4],
  ])('%s', (_, set, now, shown, needed) => {
    expect([shows(dated(set), now), clicks(dated(set), now)]).toEqual([shown, needed]);
    expect(!!find(dated(set), now, 'date')).toBe(needed > 0);
  });

  test('agrees with a plain count of missing days, every day for five years', () => {
    const set = at(2024, 1, 15);
    const w = dated(set);
    let missing = 0;
    for (let d = addDays(set, 1); d < at(2029, 1, 1); d = addDays(d, 1)) {
      if (d.getDate() === 1) {
        const last = addDays(d, -1);
        missing += 31 - daysInMonth(last.getFullYear(), last.getMonth());
      }
      expect(clicks(w, d), isoDay(d)).toBe(missing % 31);
    }
  });

  test('changes at midnight, not a second earlier', () => {
    const w = dated(at(2026, 11, 30, 23, 50));
    expect(shows(w, at(2026, 11, 30, 23, 59, 59))).toBe(30);
    expect(shows(w, at(2026, 12, 1, 0, 0, 0))).toBe(31);
  });

  test('the long and short days of a clock change count as one day each', () => {
    expect(shows(dated(at(2026, 10, 24)), at(2026, 10, 27, 0, 30))).toBe(27);
    expect(shows(dated(at(2027, 3, 27)), at(2027, 3, 30, 0, 30))).toBe(30);
  });

  test('says what the watch shows and how to fix it, and fixing it clears the check', () => {
    const now = at(2026, 12, 1);
    const w = dated(at(2026, 11, 20), 'day-date');
    const c = find(w, now, 'date');
    expect(c).toMatchObject({ title: 'Date shows 31, today is the 1st', severity: 'action', actionLabel: 'Date fixed' });
    expect(c!.detail).toContain('Advance it 1 click');
    expect(simulate(w, now).displayedWeekday).toBe(now.getDay());
    expect(find(c!.apply!(w, now), now, 'date')).toBeUndefined();
  });

  test('an annual calendar needs help only after February', () => {
    const w = dated(at(2026, 3, 5), 'annual-calendar');
    for (let d = at(2026, 3, 6); d <= at(2027, 2, 28); d = addDays(d, 1)) expect(clicks(w, d), isoDay(d)).toBe(0);
    expect([shows(w, at(2027, 3, 1)), clicks(w, at(2027, 3, 1))]).toEqual([29, 2]);
    const leap = dated(at(2028, 1, 5), 'annual-calendar');
    expect([shows(leap, at(2028, 2, 29)), shows(leap, at(2028, 3, 1)), clicks(leap, at(2028, 3, 1))]).toEqual([29, 30, 1]);
  });

  test('a perpetual calendar never does, leap days included', () => {
    const w = dated(at(2024, 1, 5), 'perpetual-calendar');
    for (const now of [at(2024, 2, 29), at(2024, 3, 1), at(2027, 3, 1), at(2028, 2, 29), at(2028, 3, 1)]) {
      expect(shows(w, now)).toBe(now.getDate());
      expect(find(w, now, 'date')).toBeUndefined();
    }
  });

  test('lists the coming correction days', () => {
    const days = (w: Watch) => upcomingEvents([w], at(2026, 12, 23), 366).filter((e) => e.kind === 'month-end').map((e) => isoDay(e.date));
    expect(days(dated(at(2026, 12, 20)))).toEqual(['2027-03-01', '2027-05-01', '2027-07-01', '2027-10-01', '2027-12-01']);
    expect(days(dated(at(2026, 12, 20), 'annual-calendar'))).toEqual(['2027-03-01']);
    expect(days(dated(at(2026, 12, 20), 'perpetual-calendar'))).toEqual([]);
  });
});

describe('daylight saving', () => {
  // Paris: 29 March 2026, 25 October 2026 and 28 March 2027, always at 01:00 UTC
  const autumn = new Date('2026-10-25T01:00:00Z');

  test('finds the exact moment of a change, looking forward and back', () => {
    for (const c of [findOffsetChange(at(2026, 10, 1), 1), findOffsetChange(at(2026, 12, 1), -1)]) {
      expect(c!.deltaMinutes).toBe(-60);
      expect(c!.at.getTime() - autumn.getTime()).toBeGreaterThanOrEqual(0);
      expect(c!.at.getTime() - autumn.getTime()).toBeLessThanOrEqual(MIN);
    }
  });

  test('copes with half-hour changes and with places that have none', () => {
    const inZone = (zone: string) => (d: Date) => zoneOffset(zone, d)!;
    expect(findOffsetChange(at(2026, 12, 1), 1, 400, inZone('Australia/Lord_Howe'))!.deltaMinutes).toBe(-30);
    expect(findOffsetChange(at(2026, 12, 1), 1, 400, inZone('Asia/Tokyo'))).toBeNull();
  });

  test('in autumn an unset watch is an hour fast', () => {
    const now = at(2026, 10, 26);
    const w = quartz(at(2026, 10, 1));
    const c = find(w, now, 'time');
    expect(c).toMatchObject({ title: 'Time is 1 h fast', severity: 'action' });
    expect(c!.detail).toMatch(/went back .* set the hands back 1 h/);
    expect(handsInstant(simulate(w, now), now.getTime())).toEqual(at(2026, 10, 26, 13));
    expect(find(c!.apply!(w, now), now, 'time')).toBeUndefined();
  });

  test('in spring it is an hour slow', () => {
    const c = find(quartz(at(2027, 3, 1)), at(2027, 3, 29), 'time');
    expect(c!.title).toBe('Time is 1 h slow');
    expect(c!.detail).toMatch(/went forward .* set the hands forward 1 h/);
  });

  test('a winter later the two changes cancel out', () => {
    expect(find(quartz(at(2026, 10, 1)), at(2027, 4, 1), 'time')).toBeUndefined();
  });

  test('what matters is whether it was set before or after the switch', () => {
    const now = at(2026, 10, 26);
    expect(find(quartz(minus(autumn, MIN)), now, 'time')).toBeDefined();
    expect(find(quartz(plus(autumn, MIN)), now, 'time')).toBeUndefined();
  });

  test('a watch that stopped before the change did not take part in it', () => {
    const w = automatic(at(2026, 10, 20));
    expect(simulate(w, at(2026, 11, 1)).dstOffsetMin).toBe(0);
  });

  test('both changes of the year are listed, for the watches they affect', () => {
    const w = quartz(at(2026, 12, 20));
    const radio = quartz(at(2026, 12, 20), { functions: ['seconds', 'radio-controlled'] });
    const dst = upcomingEvents([w, radio], at(2026, 12, 23), 366).filter((e) => e.kind === 'dst');
    expect(dst.map((e) => [isoDay(e.date), e.title])).toEqual([
      ['2027-03-28', 'Clocks go forward 1 h'],
      ['2027-10-31', 'Clocks go back 1 h'],
    ]);
    expect(dst[0].watchIds).toEqual([w.id]);
  });
});

describe('drift', () => {
  test('speaks up from a minute, in either direction', () => {
    const set = at(2026, 11, 1);
    const w = (rateSecPerDay: number) => quartz(set, { rateSecPerDay });
    expect(find(w(3), plus(set, 19 * DAY), 'time')).toBeUndefined();
    expect(find(w(3), plus(set, 21 * DAY), 'time')).toMatchObject({ title: 'Time is 1 min 3 s fast', severity: 'soon' });
    expect(find(w(-3), plus(set, 21 * DAY), 'time')!.title).toBe('Time is 1 min 3 s slow');
  });

  test('adds to a clock change', () => {
    // 25 days and an hour at +6 s/day is about 2½ minutes, on top of the hour
    expect(find(quartz(at(2026, 10, 1), { rateSecPerDay: 6 }), at(2026, 10, 26), 'time')!.title).toBe('Time is 1 h 2 min fast');
  });
});

describe('power reserve', () => {
  const wound = at(2026, 12, 1);
  const w = automatic(wound, { functions: ['seconds', 'date'] }); // 42 h

  test('counts down from the last wind', () => {
    const s = simulate(w, plus(wound, 21 * HOUR));
    expect(s).toMatchObject({ running: true, powerLeftMs: 21 * HOUR, powerFraction: 0.5 });
    expect(s.runsUntil).toEqual(at(2026, 12, 3, 6));
  });

  test('warns below 12 hours', () => {
    expect(find(w, plus(wound, 30 * HOUR), 'power')).toBeUndefined();
    const now = plus(wound, 30 * HOUR + MIN);
    const c = find(w, now, 'power');
    expect(c).toMatchObject({ title: '11 h 59 min of power left', severity: 'soon' });
    expect(find(c!.apply!(w, now), now, 'power')).toBeUndefined();
  });

  test('stops exactly when the reserve is used up', () => {
    const stop = plus(wound, 42 * HOUR);
    expect(simulate(w, minus(stop, 1)).running).toBe(true);
    expect(simulate(w, stop)).toMatchObject({ running: false, stoppedAt: stop, powerLeftMs: 0 });
    expect(find(w, stop, 'stopped')?.severity).toBe('action');
  });

  test('hands and date stay where they stopped', () => {
    const now = at(2026, 12, 20);
    const s = simulate(w, now);
    expect(handsInstant(s, now.getTime())).toEqual(at(2026, 12, 3, 6));
    expect([s.displayedDate, s.displayedWeekday]).toEqual([3, 4]);
  });

  test('hand-wound works the same, battery and solar never run down here', () => {
    const later = plus(wound, 60 * HOUR);
    expect(simulate({ ...w, movement: 'manual' }, later).running).toBe(false);
    for (const movement of ['quartz', 'solar', 'kinetic', 'smart'] as const) {
      const s = simulate({ ...w, movement }, later);
      expect([s.running, s.runsUntil]).toEqual([true, undefined]);
    }
  });

  test('wearing a running watch winds it without claiming it was set', () => {
    const now = at(2026, 12, 2);
    const worn = actions.wearToday(actions.wearToday(w, now), now);
    expect(worn).toMatchObject({ woundAt: now.toISOString(), timeSetAt: w.timeSetAt, dateSetAt: w.dateSetAt, wearLog: ['2026-12-02'] });
  });

  test('wearing a stopped watch means it was wound and set', () => {
    const now = at(2026, 12, 20);
    const worn = actions.wearToday(w, now);
    expect(worn).toMatchObject({ woundAt: now.toISOString(), timeSetAt: now.toISOString(), dateSetAt: now.toISOString() });
    expect(checksFor(worn, now)).toEqual([]);
  });

  test('the timeline shows when it will stop, if that is within the week', () => {
    const stops = (x: Watch) => upcomingEvents([x], at(2026, 12, 2)).filter((e) => e.kind === 'stop').map((e) => e.date);
    expect(stops(w)).toEqual([at(2026, 12, 3, 6)]);
    expect(stops({ ...w, powerReserveHours: 240 })).toEqual([]);
  });
});

describe('care', () => {
  const now = at(2026, 12, 23);

  test('battery: quiet, then due within 60 days, then past its life', () => {
    const w = quartz(now, { batteryAt: '2024-01-10', batteryLifeYears: 3 }); // due 10 January 2027
    const set = (d: Date) => ({ ...w, timeSetAt: d.toISOString(), dateSetAt: d.toISOString() });
    expect(find(set(at(2026, 11, 10)), at(2026, 11, 10), 'battery')).toBeUndefined();
    expect(find(w, now, 'battery')).toMatchObject({ title: 'Battery due in 18 days', severity: 'soon' });
    expect(find(set(at(2027, 1, 11)), at(2027, 1, 11), 'battery')).toMatchObject({ title: 'Battery is past its expected life', severity: 'action' });
    expect(actions.battery(w, now)).toMatchObject({ batteryAt: '2026-12-23', timeSetAt: now.toISOString() });
    expect(find({ ...w, movement: 'solar' }, now, 'battery')).toBeUndefined();
  });

  test('service: mentioned 120 days ahead, overdue afterwards, never without an interval', () => {
    const w = (servicedAt: string, years = 5) => quartz(now, { servicedAt, serviceIntervalYears: years });
    expect(find(w('2022-05-01'), now, 'service')).toBeUndefined();
    expect(find(w('2022-04-01'), now, 'service')).toMatchObject({ title: 'Service due in 99 days', severity: 'info' });
    expect(find(w('2021-12-01'), now, 'service')).toMatchObject({ title: 'Service is overdue', severity: 'soon' });
    expect(find(w('2010-01-01', 0), now, 'service')).toBeUndefined();
  });

  test('own reminders: from a week ahead, overdue afterwards, and before the first time', () => {
    const w = (lastDone?: string, label = 'Clean') => quartz(now, { customChecks: [{ id: 'c', label, intervalDays: 30, lastDone }] });
    expect(find(w('2026-12-01'), now, 'custom')).toBeUndefined(); // due in 8 days
    expect(find(w('2026-11-30'), now, 'custom')).toMatchObject({ title: 'Clean due in 7 days', severity: 'info' });
    expect(find(w('2026-11-22'), now, 'custom')).toMatchObject({ title: 'Clean is overdue', severity: 'soon' });
    expect(find(w(), now, 'custom')!.title).toBe('Clean: not recorded yet');
    expect(find(w(undefined, '  '), now, 'custom')).toBeUndefined();
  });

  test('unworn: after 30 days, and only once a wear was ever logged', () => {
    expect(find(quartz(now, { wearLog: ['2026-11-24'] }), now, 'unworn')).toBeUndefined();
    expect(find(quartz(now, { wearLog: ['2026-11-23'] }), now, 'unworn')!.title).toBe('Not worn for 30 days');
    expect(find(quartz(now), now, 'unworn')).toBeUndefined();
  });

  test('most urgent first, and notes alone still count as all set', () => {
    const w = quartz(at(2026, 11, 20), { functions: ['seconds', 'date'], servicedAt: '2021-01-01', wearLog: ['2026-10-01'] });
    const items = checksFor(w, now);
    expect(items.map((c) => c.severity)).toEqual(['action', 'soon', 'info']);
    expect(statusOf(items)).toEqual({ tone: 'action', label: 'Date off +1' });
    expect(statusOf(items.filter((c) => c.severity === 'info'))).toEqual({ tone: 'ok', label: 'All set' });
  });
});
