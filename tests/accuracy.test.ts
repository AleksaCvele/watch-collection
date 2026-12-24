import { expect, test } from 'vitest';
import { addReading, canMeasure, measuredRate, readTap } from '../src/lib/accuracy';
import { actions } from '../src/lib/actions';
import { simulate } from '../src/lib/simulate';
import { DAY } from '../src/lib/time';
import { createWatch } from '../src/types';
import { at, find, quartz } from './helpers';

const plus = (d: Date, ms: number) => new Date(d.getTime() + ms);

test('two taps a day apart give the rate', () => {
  let w = quartz(at(2026, 12, 1));
  // the watch's seconds hand reaches 12 four seconds early: it is 4 s fast
  const first = readTap(w, at(2026, 12, 1, 13, 59, 56));
  expect(first.shows).toEqual(at(2026, 12, 1, 14, 0));
  expect(first.reading.offsetMs).toBe(4000);
  w = addReading(w, first.reading);
  expect(w.rateSecPerDay).toBe(0);
  // two days later it is 11 s fast
  w = addReading(w, readTap(w, at(2026, 12, 3, 13, 59, 49)).reading);
  expect(w.rateSecPerDay).toBe(3.5);
});

test('a slow watch reads as slow', () => {
  expect(readTap(quartz(at(2026, 12, 1)), at(2026, 12, 1, 14, 0, 7)).reading.offsetMs).toBe(-7000);
});

test('readings too close together give no rate', () => {
  const t = at(2026, 12, 1);
  const r = (d: Date, offsetMs: number) => ({ at: d.toISOString(), offsetMs });
  expect(measuredRate([r(t, 0), r(plus(t, DAY / 4), 2000)])).toBeUndefined();
  expect(measuredRate([r(t, 0)])).toBeUndefined();
  expect(measuredRate([r(t, 0), r(plus(t, DAY / 2), 2000)])?.secPerDay).toBe(4);
});

test('the expected minute follows a watch that is minutes off', () => {
  const w = quartz(at(2026, 6, 1), { rateSecPerDay: 5 });
  // 60 days at +5 s/day is 5 min fast
  expect(readTap(w, at(2026, 7, 31, 12, 0)).reading.offsetMs).toBe(5 * 60_000);
});

test('daylight saving is not mistaken for drift', () => {
  // set in summer time, read in winter time: the hands are an hour ahead
  const w = quartz(at(2026, 10, 20));
  const tap = readTap(w, at(2026, 11, 1, 13, 59, 55));
  expect(tap.shows).toEqual(at(2026, 11, 1, 15, 0));
  expect(tap.reading.offsetMs).toBe(5000);
});

test('the latest reading replaces the estimate, and setting the watch starts over', () => {
  const read = at(2026, 12, 10);
  let w = quartz(at(2026, 12, 1), { rateSecPerDay: 2, readings: [{ at: read.toISOString(), offsetMs: 70_000 }] });
  expect(simulate(w, plus(read, 5 * DAY)).driftMs).toBe(80_000);
  expect(find(w, plus(read, 5 * DAY), 'time')?.title).toBe('Time is 1 min 20 s fast');
  w = actions.setAll(w, at(2026, 12, 20));
  expect(simulate(w, at(2026, 12, 21)).driftMs).toBe(2000);
  expect(addReading(w, { at: at(2026, 12, 21).toISOString(), offsetMs: 0 }).readings).toHaveLength(1);
});

test('only watches with a seconds hand that you set yourself can be measured', () => {
  expect(canMeasure(createWatch({ functions: ['small-seconds'] }))).toBe(true);
  expect(canMeasure(createWatch({ functions: ['date'] }))).toBe(false);
  expect(canMeasure(createWatch({ functions: ['seconds', 'radio-controlled'] }))).toBe(false);
});
