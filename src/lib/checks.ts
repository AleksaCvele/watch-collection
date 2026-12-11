import { CalendarType, Watch, displayName, isAutoSync, isMechanical } from '../types';
import {
  DAY,
  HOUR,
  MIN,
  MONTHS,
  SYNODIC,
  addDays,
  addYears,
  daysInMonth,
  findOffsetChange,
  fmtDate,
  fmtDateTime,
  formatDuration,
  formatOffset,
  isoDay,
  moonAge,
  moonPhaseName,
  ordinal,
  parseDay,
  relDays,
  relTime,
  startOfDay,
  tzOffset,
} from './time';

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
  /** Estimated gain/loss from the watch's rate since the last setting. */
  driftMs: number;
  /** Total offset of the hands from true time (DST + drift). */
  offsetMs: number;
  displayedDate?: number;
  displayedWeekday?: number;
  actualDate: number;
  /** Quick-set presses needed to bring the date right. */
  dateClicks: number;
  displayedMoonAge?: number;
  /** Actual minus displayed moon age, in days (−14.8 … 14.8). */
  moonDiff: number;
}

const ts = (iso?: string) => (iso ? new Date(iso).getTime() : undefined);
const wrapHalf = (x: number, p: number) => ((((x + p / 2) % p) + p) % p) - p / 2;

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
    driftMs = (w.rateSecPerDay || 0) * 1000 * ((evalAt.getTime() - timeSet) / DAY);
  }

  const actualDate = now.getDate();
  let displayedDate: number | undefined;
  let displayedWeekday: number | undefined;
  let dateClicks = 0;
  if (w.calendar !== 'none') {
    displayedWeekday = evalAt.getDay();
    if (auto || dateSet === undefined || w.calendar === 'perpetual') {
      displayedDate = evalAt.getDate();
    } else {
      const r = simulateDateWheel(w.calendar, new Date(dateSet), evalAt);
      displayedDate = r.day;
      if (running) dateClicks = (((actualDate - r.day) % r.length) + r.length) % r.length;
    }
  }

  let displayedMoonAge: number | undefined;
  let moonDiff = 0;
  if (w.moonphase) {
    if (auto || moonSet === undefined) displayedMoonAge = moonAge(evalAt);
    else {
      // A standard moonphase disc does a full lunation in 29.5 days.
      const elapsed = (evalAt.getTime() - moonSet) / DAY;
      const f0 = moonAge(new Date(moonSet)) / SYNODIC;
      const f = (((f0 + elapsed / 29.5) % 1) + 1) % 1;
      displayedMoonAge = f * SYNODIC;
    }
    if (running) moonDiff = wrapHalf(moonAge(now) - displayedMoonAge, SYNODIC);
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
    displayedDate,
    displayedWeekday,
    actualDate,
    dateClicks,
    displayedMoonAge,
    moonDiff,
  };
}

/** The instant whose local wall-clock time the hands are showing. */
export function handsInstant(state: WatchState, nowMs: number): Date {
  if (!state.running && state.stoppedAt) return new Date(state.stoppedAt.getTime() + state.offsetMs);
  return new Date(nowMs + state.offsetMs);
}

// ---------------------------------------------------------------------------
// Actions: what pressing a "done" button records.

const iso = (d: Date) => d.toISOString();

export const actions = {
  setAll: (w: Watch, now: Date): Watch => ({
    ...w,
    timeSetAt: iso(now),
    dateSetAt: iso(now),
    moonSetAt: iso(now),
    woundAt: isMechanical(w.movement) ? iso(now) : w.woundAt,
  }),
  wound: (w: Watch, now: Date): Watch => ({ ...w, woundAt: iso(now) }),
  timeSet: (w: Watch, now: Date): Watch => ({ ...w, timeSetAt: iso(now) }),
  dateSet: (w: Watch, now: Date): Watch => ({ ...w, dateSetAt: iso(now) }),
  moonSet: (w: Watch, now: Date): Watch => ({ ...w, moonSetAt: iso(now) }),
  battery: (w: Watch, now: Date): Watch => ({ ...w, batteryAt: isoDay(now), timeSetAt: iso(now), dateSetAt: iso(now) }),
  serviced: (w: Watch, now: Date): Watch => ({ ...w, servicedAt: isoDay(now) }),
  /** Log a wear. A stopped mechanical watch gets wound and set as you put it on. */
  wearToday: (w: Watch, now: Date): Watch => {
    const day = isoDay(now);
    const wearLog = w.wearLog.includes(day) ? w.wearLog : [...w.wearLog, day].sort();
    const state = simulate(w, now);
    const base = !state.running ? actions.setAll(w, now) : w;
    return { ...base, wearLog, woundAt: isMechanical(w.movement) ? iso(now) : base.woundAt };
  },
  customDone: (checkId: string) => (w: Watch, now: Date): Watch => ({
    ...w,
    customChecks: w.customChecks.map((c) => (c.id === checkId ? { ...c, lastDone: isoDay(now) } : c)),
  }),
};

// ---------------------------------------------------------------------------
// Checks: what needs attention right now.

export type Severity = 'action' | 'soon' | 'info';
export type CheckKind =
  | 'stopped'
  | 'power'
  | 'time'
  | 'date'
  | 'moon'
  | 'battery'
  | 'service'
  | 'custom'
  | 'unworn'
  | 'never-set';

export interface CheckItem {
  id: string;
  watchId: string;
  kind: CheckKind;
  severity: Severity;
  short: string;
  title: string;
  detail: string;
  actionLabel?: string;
  apply?: (w: Watch, now: Date) => Watch;
}

const SEVERITY_ORDER: Record<Severity, number> = { action: 0, soon: 1, info: 2 };

function settingList(w: Watch): string {
  const parts = ['time'];
  if (w.calendar === 'day-date') parts.push('day', 'date');
  else if (w.calendar !== 'none') parts.push('date');
  if (w.moonphase) parts.push('moonphase');
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

export function checksFor(w: Watch, now: Date, s: WatchState = simulate(w, now)): CheckItem[] {
  const out: CheckItem[] = [];
  const add = (item: Omit<CheckItem, 'id' | 'watchId'>, key = item.kind as string) =>
    out.push({ ...item, id: `${w.id}:${key}`, watchId: w.id });
  const mech = isMechanical(w.movement);

  if (mech && !s.running && s.stoppedAt) {
    add({
      kind: 'stopped',
      severity: 'action',
      short: 'Stopped',
      title: 'Stopped: the power reserve ran out',
      detail: `It ran down ${relTime(s.stoppedAt, now)} (${w.powerReserveHours} h reserve). Wind it, then set the ${settingList(w)}.`,
      actionLabel: 'Wound & set',
      apply: actions.setAll,
    });
  } else if (!s.autoSync) {
    if (!w.timeSetAt) {
      add({
        kind: 'never-set',
        severity: 'info',
        short: 'Not tracked',
        title: 'No setting recorded yet',
        detail: `Set the ${settingList(w)} and press the button, so the app can tell you when it drifts.`,
        actionLabel: 'Set it now',
        apply: actions.setAll,
      });
    }

    if (mech && s.powerLeftMs !== undefined && s.powerLeftMs < 12 * HOUR && s.runsUntil) {
      add({
        kind: 'power',
        severity: 'soon',
        short: 'Low power',
        title: `${formatDuration(s.powerLeftMs)} of power left`,
        detail: `It will stop around ${fmtDateTime(s.runsUntil)} unless you wear it or wind it.`,
        actionLabel: 'Wound',
        apply: actions.wound,
      });
    }

    const driftBig = Math.abs(s.driftMs) >= 60_000;
    if (s.dstOffsetMin !== 0 || driftBig) {
      const reasons: string[] = [];
      if (s.dstOffsetMin !== 0) {
        const change = findOffsetChange(now, -1, 400);
        const when = change ? ` on ${fmtDate(change.at, false)}` : '';
        reasons.push(
          `The clocks went ${s.dstOffsetMin > 0 ? 'back' : 'forward'}${when}, so set the hands ${s.dstOffsetMin > 0 ? 'back' : 'forward'} ${formatOffset(Math.abs(s.dstOffsetMin) * MIN)}.`,
        );
      }
      if (Math.abs(s.driftMs) >= 30_000) {
        reasons.push(
          `At ${w.rateSecPerDay > 0 ? '+' : ''}${w.rateSecPerDay} s/day it has ${s.driftMs > 0 ? 'gained' : 'lost'} about ${formatOffset(s.driftMs)} since it was set.`,
        );
      }
      add({
        kind: 'time',
        severity: s.dstOffsetMin !== 0 ? 'action' : 'soon',
        short: 'Time off',
        title: `Time is ${formatOffset(s.offsetMs)} ${s.offsetMs > 0 ? 'fast' : 'slow'}`,
        detail: reasons.join(' '),
        actionLabel: 'Time set',
        apply: actions.timeSet,
      });
    }

    if (s.running && s.dateClicks > 0 && s.displayedDate !== undefined) {
      const why =
        w.calendar === 'annual'
          ? 'An annual calendar treats February as 30 days, so it needs one correction a year.'
          : 'A simple date wheel counts to 31 every month, so it needs a nudge after shorter months.';
      const tip = mech ? ' Avoid the quick-set between about 9 pm and 3 am, while the date is changing.' : '';
      add({
        kind: 'date',
        severity: 'action',
        short: 'Date off',
        title: `Date shows ${s.displayedDate}, today is the ${ordinal(s.actualDate)}`,
        detail: `Advance it ${s.dateClicks} click${s.dateClicks === 1 ? '' : 's'} with the quick-set. ${why}${tip}`,
        actionLabel: 'Date fixed',
        apply: actions.dateSet,
      });
    }

    if (s.running && w.moonphase && Math.abs(s.moonDiff) >= 1) {
      const clicks = Math.round(s.moonDiff > 0 ? s.moonDiff : 29.5 + s.moonDiff);
      const age = moonAge(now);
      add({
        kind: 'moon',
        severity: 'soon',
        short: 'Moon off',
        title: `Moonphase is ${Math.round(Math.abs(s.moonDiff))} day${Math.round(Math.abs(s.moonDiff)) === 1 ? '' : 's'} ${s.moonDiff > 0 ? 'behind' : 'ahead'}`,
        detail: `Advance the moon disc ${clicks} click${clicks === 1 ? '' : 's'}. Tonight's moon is ${age.toFixed(1)} days old (${moonPhaseName(age).toLowerCase()}).`,
        actionLabel: 'Moon set',
        apply: actions.moonSet,
      });
    }
  }

  if (w.movement === 'quartz' && w.batteryAt) {
    const due = addYears(parseDay(w.batteryAt), w.batteryLifeYears || 3);
    const days = (due.getTime() - now.getTime()) / DAY;
    if (days < 60) {
      add({
        kind: 'battery',
        severity: days < 0 ? 'action' : 'soon',
        short: 'Battery',
        title: days < 0 ? 'Battery is past its expected life' : `Battery due ${relDays(due, now)}`,
        detail: `Fitted ${fmtDate(parseDay(w.batteryAt))}; expected to last about ${w.batteryLifeYears} years. A flat cell can leak, so don't leave it in.`,
        actionLabel: 'Battery replaced',
        apply: actions.battery,
      });
    }
  }

  if (w.servicedAt && w.serviceIntervalYears > 0) {
    const due = addYears(parseDay(w.servicedAt), w.serviceIntervalYears);
    const days = (due.getTime() - now.getTime()) / DAY;
    if (days < 120) {
      add({
        kind: 'service',
        severity: days < 0 ? 'soon' : 'info',
        short: 'Service',
        title: days < 0 ? 'Service is overdue' : `Service due ${relDays(due, now)}`,
        detail: `Last serviced ${fmtDate(parseDay(w.servicedAt))}; recommended every ${w.serviceIntervalYears} years.`,
        actionLabel: 'Serviced',
        apply: actions.serviced,
      });
    }
  }

  for (const c of w.customChecks) {
    if (!c.label.trim()) continue;
    if (!c.lastDone) {
      add(
        {
          kind: 'custom',
          severity: 'info',
          short: c.label,
          title: `${c.label}: not recorded yet`,
          detail: `Repeats every ${c.intervalDays} days once you record the first one.`,
          actionLabel: 'Done today',
          apply: actions.customDone(c.id),
        },
        `custom-${c.id}`,
      );
      continue;
    }
    const due = addDays(parseDay(c.lastDone), c.intervalDays);
    const days = (due.getTime() - startOfDay(now).getTime()) / DAY;
    if (days <= 7) {
      add(
        {
          kind: 'custom',
          severity: days < 0 ? 'soon' : 'info',
          short: c.label,
          title: days < 0 ? `${c.label} is overdue` : `${c.label} due ${relDays(due, now)}`,
          detail: `Last done ${fmtDate(parseDay(c.lastDone))}; every ${c.intervalDays} days.`,
          actionLabel: 'Done',
          apply: actions.customDone(c.id),
        },
        `custom-${c.id}`,
      );
    }
  }

  if (w.wearLog.length) {
    const last = parseDay(w.wearLog[w.wearLog.length - 1]);
    const days = Math.round((startOfDay(now).getTime() - last.getTime()) / DAY);
    if (days >= 30) {
      add({
        kind: 'unworn',
        severity: 'info',
        short: 'Unworn',
        title: `Not worn for ${days} days`,
        detail: 'Some wrist time keeps the oils moving and the watch in the rotation.',
        actionLabel: 'Wearing it today',
        apply: actions.wearToday,
      });
    }
  }

  return out.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

export function allChecks(watches: Watch[], now: Date): CheckItem[] {
  return watches
    .flatMap((w) => checksFor(w, now))
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

// ---------------------------------------------------------------------------
// Upcoming: things that will need doing, for the timeline and calendar export.

export type EventKind = 'month-end' | 'dst' | 'stop' | 'battery' | 'service' | 'custom';

export interface UpcomingEvent {
  id: string;
  date: Date;
  kind: EventKind;
  title: string;
  detail: string;
  watchIds: string[];
}

export function upcomingEvents(watches: Watch[], now: Date, days = 60): UpcomingEvent[] {
  const horizon = new Date(now.getTime() + days * DAY);
  const events: UpcomingEvent[] = [];
  const manual = watches.filter((w) => !isAutoSync(w));

  // First of the month after a short month: simple date wheels show 29, 30 or 31.
  for (let k = 0; k < days / 28 + 2; k++) {
    const first = new Date(now.getFullYear(), now.getMonth() + k + 1, 1);
    if (first <= now || first > horizon) continue;
    const prev = new Date(first.getFullYear(), first.getMonth() - 1, 1);
    const len = daysInMonth(prev.getFullYear(), prev.getMonth());
    const affected = manual.filter(
      (w) =>
        ((w.calendar === 'date' || w.calendar === 'day-date') && len < 31) ||
        (w.calendar === 'annual' && prev.getMonth() === 1),
    );
    if (!affected.length) continue;
    events.push({
      id: `month-end-${isoDay(first)}`,
      date: first,
      kind: 'month-end',
      title: 'Date correction day',
      detail: `${MONTHS[prev.getMonth()]} has ${len} days. Date watches will show ${len + 1} this morning; advance them to the 1st.`,
      watchIds: affected.map((w) => w.id),
    });
  }

  let from = now;
  for (let guard = 0; guard < 4 && manual.length; guard++) {
    const dst = findOffsetChange(from, 1, days + 1);
    if (!dst || dst.at > horizon) break;
    const fwd = dst.deltaMinutes > 0;
    events.push({
      id: `dst-${isoDay(dst.at)}`,
      date: dst.at,
      kind: 'dst',
      title: `Clocks go ${fwd ? 'forward' : 'back'} ${formatOffset(Math.abs(dst.deltaMinutes) * MIN)}`,
      detail: `Set ${manual.length} watch${manual.length === 1 ? '' : 'es'} ${fwd ? 'forward' : 'back'}.`,
      watchIds: manual.map((w) => w.id),
    });
    from = new Date(dst.at.getTime() + HOUR);
  }

  for (const w of watches) {
    const s = simulate(w, now);
    if (s.running && s.runsUntil && s.runsUntil.getTime() - now.getTime() < 7 * DAY) {
      events.push({
        id: `stop-${w.id}`,
        date: s.runsUntil,
        kind: 'stop',
        title: `${displayName(w)} runs out of power`,
        detail: `Around ${fmtDateTime(s.runsUntil)}, unless worn or wound.`,
        watchIds: [w.id],
      });
    }
    if (w.movement === 'quartz' && w.batteryAt) {
      const due = addYears(parseDay(w.batteryAt), w.batteryLifeYears || 3);
      if (due > now && due <= horizon)
        events.push({ id: `battery-${w.id}`, date: due, kind: 'battery', title: `Battery: ${displayName(w)}`, detail: 'Expected end of battery life.', watchIds: [w.id] });
    }
    if (w.servicedAt && w.serviceIntervalYears > 0) {
      const due = addYears(parseDay(w.servicedAt), w.serviceIntervalYears);
      if (due > now && due <= horizon)
        events.push({ id: `service-${w.id}`, date: due, kind: 'service', title: `Service: ${displayName(w)}`, detail: `Recommended every ${w.serviceIntervalYears} years.`, watchIds: [w.id] });
    }
    for (const c of w.customChecks) {
      if (!c.lastDone || !c.label.trim()) continue;
      let due = addDays(parseDay(c.lastDone), c.intervalDays);
      let guard = 0;
      while (due <= horizon && guard++ < 50) {
        if (due > now)
          events.push({ id: `custom-${c.id}-${isoDay(due)}`, date: due, kind: 'custom', title: `${c.label}: ${displayName(w)}`, detail: `Every ${c.intervalDays} days.`, watchIds: [w.id] });
        if (c.intervalDays <= 0) break;
        due = addDays(due, c.intervalDays);
      }
    }
  }

  return events.sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** One-line status for cards and lists. */
export function statusOf(items: CheckItem[]): { tone: 'ok' | Severity; label: string } {
  const top = items[0];
  if (!top || top.severity === 'info') return { tone: 'ok', label: 'All set' };
  return { tone: top.severity, label: items.filter((i) => i.severity !== 'info').length > 1 ? `${top.short} +${items.filter((i) => i.severity !== 'info').length - 1}` : top.short };
}
