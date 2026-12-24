import { RateReading, Watch } from '../types';
import { functionsOf, isAutoSync } from './functions';
import { simulate } from './simulate';
import { DAY, HOUR, MIN } from './time';

/*
 * Measuring a watch: you tap when its seconds hand passes 12, which pins down
 * where the watch was at one exact moment. Two taps a day or more apart give
 * its rate in seconds per day.
 */

/** Under half a day apart, the error of the taps themselves swamps the result. */
export const MIN_SPAN = 12 * HOUR;
const KEEP = 20;

export function canMeasure(w: Watch): boolean {
  const f = functionsOf(w);
  return !isAutoSync(w) && (f.has('seconds') || f.has('small-seconds') || f.has('chronograph') || f.has('flyback'));
}

/** Readings that belong together: taken since the watch was last set. */
export function currentReadings(w: Watch): RateReading[] {
  const since = w.timeSetAt ? new Date(w.timeSetAt).getTime() : 0;
  return w.readings.filter((r) => new Date(r.at).getTime() >= since);
}

/**
 * What the watch most likely read at the moment of the tap: the whole minute
 * nearest to where its hands should be. The owner can correct the minute.
 */
export function readTap(w: Watch, tappedAt: Date): { shows: Date; reading: RateReading } {
  const s = simulate(w, tappedAt);
  const shows = Math.round((tappedAt.getTime() + s.offsetMs) / MIN) * MIN;
  return {
    shows: new Date(shows),
    reading: { at: tappedAt.toISOString(), offsetMs: shows - tappedAt.getTime() - s.dstOffsetMin * MIN },
  };
}

export interface Rate {
  secPerDay: number;
  days: number;
}

/** Rate from the first to the latest reading, once they're far enough apart. */
export function measuredRate(readings: RateReading[]): Rate | undefined {
  if (readings.length < 2) return undefined;
  const a = readings[0];
  const b = readings[readings.length - 1];
  const span = new Date(b.at).getTime() - new Date(a.at).getTime();
  if (span < MIN_SPAN) return undefined;
  const days = span / DAY;
  return { secPerDay: Math.round(((b.offsetMs - a.offsetMs) / 1000 / days) * 10) / 10, days };
}

/** Save a reading, and the rate too as soon as there is one. */
export function addReading(w: Watch, reading: RateReading): Watch {
  const readings = [...currentReadings(w), reading].slice(-KEEP);
  const rate = measuredRate(readings);
  return { ...w, readings, rateSecPerDay: rate ? rate.secPerDay : w.rateSecPerDay };
}
