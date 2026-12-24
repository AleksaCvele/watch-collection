import { CalendarType, Watch, isMechanical } from '../types';
import { calendarOf, functionsOf, isAutoSync } from './functions';
import { DAY, HOUR, MIN, SYNODIC, addDays, daysInMonth, moonAge, startOfDay, tzOffset, zoneOffset } from './time';

/** What the watch is (probably) doing right now, derived from its tracking data. */
export interface WatchState {
  running: boolean;
  autoSync: boolean;
  /** Mechanical only: when the power reserve runs out (or ran out). */
  runsUntil?: Date;
  stoppedAt?: Date;
  powerLeftMs?: number;
  powerFraction?: number;
  /** The instant the simulation was evaluated at: now, or the moment it stopped. */
  evalAt: Date;
  /** Minutes the hands are off because of a daylight-saving change since the last setting. */
  dstOffsetMin: number;
  /** Estimated gain/loss from the watch's rate since the last setting or accuracy reading. */
  driftMs: number;
  /** Total offset of the hands from true time (DST + drift). */
  offsetMs: number;
  calendar: CalendarType;
  displayedDate?: number;
  displayedWeekday?: number;
  actualDate: number;
  /** Quick-set presses needed to bring the date right. */
  dateClicks: number;
  displayedMoonAge?: number;
  /** Actual minus displayed moon age, in days (−14.8 … 14.8). */
  moonDiff: number;
  /** UTC offset in minutes the GMT hand is showing: the away zone's when it was last set. */
  awayOffsetMin?: number;
}

const ts = (iso?: string) => (iso ? new Date(iso).getTime() : undefined);
const wrapHalf = (x: number, p: number) => ((((x + p / 2) % p) + p) % p) - p / 2;

/** Days a moon disc takes for one lunation: the usual 59-tooth gear, or a 135-tooth precision one. */
const MOON_GEAR = 29.5;
const PRECISION_MOON_GEAR = 29.53125;

function wheelLength(cal: CalendarType, month: number): number {
  if (cal === 'annual') return month === 1 ? 30 : daysInMonth(2001, month);
  return 31;
}

/** Run the date wheel day by day from the moment it was set until `to`. */
function simulateDateWheel(cal: CalendarType, from: Date, to: Date) {
  let day = from.getDate();
  let month = from.getMonth();
  let cursor = addDays(startOfDay(from), 1);
  let guard = 0;
  while (cursor.getTime() <= to.getTime() && guard++ < 5000) {
    if (day >= wheelLength(cal, month)) {
      day = 1;
      month = (month + 1) % 12;
    } else day++;
    cursor = addDays(cursor, 1);
  }
  return { day, length: wheelLength(cal, month) };
}

export function simulate(w: Watch, now: Date): WatchState {
  const fns = functionsOf(w);
  const calendar = calendarOf(w);
  const auto = isAutoSync(w);
  const mech = isMechanical(w.movement);
  const timeSet = ts(w.timeSetAt);
  const dateSet = ts(w.dateSetAt) ?? timeSet;
  const moonSet = ts(w.moonSetAt) ?? dateSet;

  let running = true;
  let runsUntil: Date | undefined;
  let powerLeftMs: number | undefined;
  let powerFraction: number | undefined;
  if (mech) {
    const wound = ts(w.woundAt) ?? timeSet;
    if (wound !== undefined) {
      const reserve = Math.max(1, w.powerReserveHours || 40) * HOUR;
      runsUntil = new Date(wound + reserve);
      powerLeftMs = Math.max(0, runsUntil.getTime() - now.getTime());
      powerFraction = Math.min(1, powerLeftMs / reserve);
      running = powerLeftMs > 0;
    }
  }
  const evalAt = running || !runsUntil ? now : runsUntil;

  let dstOffsetMin = 0;
  let driftMs = 0;
  if (!auto && timeSet !== undefined && evalAt.getTime() > timeSet) {
    dstOffsetMin = tzOffset(new Date(timeSet)) - tzOffset(evalAt);
    // An accuracy reading says where the hands really were, so estimate from the latest one.
    const reading = w.readings.filter((r) => ts(r.at)! >= timeSet && ts(r.at)! <= evalAt.getTime()).at(-1);
    const from = reading ? ts(reading.at)! : timeSet;
    driftMs = (reading?.offsetMs ?? 0) + (w.rateSecPerDay || 0) * 1000 * ((evalAt.getTime() - from) / DAY);
  }

  const actualDate = now.getDate();
  let displayedDate: number | undefined;
  let displayedWeekday: number | undefined;
  let dateClicks = 0;
  if (calendar !== 'none') {
    displayedWeekday = evalAt.getDay();
    if (auto || dateSet === undefined || calendar === 'perpetual') {
      displayedDate = evalAt.getDate();
    } else {
      const r = simulateDateWheel(calendar, new Date(dateSet), evalAt);
      displayedDate = r.day;
      if (running) dateClicks = (((actualDate - r.day) % r.length) + r.length) % r.length;
    }
  }

  let displayedMoonAge: number | undefined;
  let moonDiff = 0;
  if (fns.has('moonphase') || fns.has('precision-moonphase')) {
    if (auto || moonSet === undefined) displayedMoonAge = moonAge(evalAt);
    else {
      const gear = fns.has('precision-moonphase') ? PRECISION_MOON_GEAR : MOON_GEAR;
      const elapsed = (evalAt.getTime() - moonSet) / DAY;
      const f0 = moonAge(new Date(moonSet)) / SYNODIC;
      const f = (((f0 + elapsed / gear) % 1) + 1) % 1;
      displayedMoonAge = f * SYNODIC;
    }
    if (running) moonDiff = wrapHalf(moonAge(now) - displayedMoonAge, SYNODIC);
  }

  let awayOffsetMin: number | undefined;
  if (w.awayZone && (fns.has('gmt') || fns.has('world-time'))) {
    const awaySet = ts(w.awaySetAt) ?? timeSet;
    awayOffsetMin = zoneOffset(w.awayZone, auto || awaySet === undefined ? evalAt : new Date(awaySet));
  }

  return {
    running,
    autoSync: auto,
    runsUntil,
    stoppedAt: running ? undefined : runsUntil,
    powerLeftMs,
    powerFraction,
    evalAt,
    dstOffsetMin,
    driftMs,
    offsetMs: dstOffsetMin * MIN + driftMs,
    calendar,
    displayedDate,
    displayedWeekday,
    actualDate,
    dateClicks,
    displayedMoonAge,
    moonDiff,
    awayOffsetMin,
  };
}

/** The instant whose local wall-clock time the hands are showing. */
export function handsInstant(state: WatchState, nowMs: number): Date {
  if (!state.running && state.stoppedAt) return new Date(state.stoppedAt.getTime() + state.offsetMs);
  return new Date(nowMs + state.offsetMs);
}

/** What the GMT hand points at, in minutes after midnight in the away zone. */
export function awayMinutes(state: WatchState, nowMs: number): number | undefined {
  if (state.awayOffsetMin === undefined) return undefined;
  const at = (!state.running && state.stoppedAt ? state.stoppedAt.getTime() : nowMs) + state.driftMs;
  return (((at / MIN + state.awayOffsetMin) % 1440) + 1440) % 1440;
}
