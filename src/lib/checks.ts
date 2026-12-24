import { Watch, displayName } from '../types';
import { actions } from './actions';
import { calendarOf } from './functions';
import { WatchState, simulate } from './simulate';
import { CheckItem, Finding, Severity, TrackerId, findingsOf, trackerContext, trackerOn, trackersFor } from './trackers';
import {
  DAY,
  HOUR,
  MIN,
  MONTHS,
  addDays,
  daysInMonth,
  findOffsetChange,
  fmtDate,
  fmtDateTime,
  formatOffset,
  isoDay,
  parseDay,
  relDays,
  startOfDay,
} from './time';

const SEVERITY_ORDER: Record<Severity, number> = { action: 0, soon: 1, info: 2 };
const bySeverity = (a: CheckItem, b: CheckItem) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];

export const customTrackerId = (checkId: string) => `custom-${checkId}`;

/** The owner's own repeating reminders. */
function customFindings(w: Watch, now: Date): Finding[] {
  const out: Finding[] = [];
  for (const c of w.customChecks) {
    if (!c.label.trim() || w.trackersOff.includes(customTrackerId(c.id))) continue;
    const common = { kind: 'custom', key: customTrackerId(c.id), short: c.label, apply: actions.customDone(c.id) } as const;
    if (!c.lastDone) {
      out.push({
        ...common,
        severity: 'info',
        title: `${c.label}: not recorded yet`,
        detail: `Repeats every ${c.intervalDays} days once you record the first one.`,
        actionLabel: 'Done today',
      });
      continue;
    }
    const due = addDays(parseDay(c.lastDone), c.intervalDays);
    const days = (due.getTime() - startOfDay(now).getTime()) / DAY;
    if (days > 7) continue;
    out.push({
      ...common,
      severity: days < 0 ? 'soon' : 'info',
      title: days < 0 ? `${c.label} is overdue` : `${c.label} due ${relDays(due, now)}`,
      detail: `Last done ${fmtDate(parseDay(c.lastDone))}; every ${c.intervalDays} days.`,
      actionLabel: 'Done',
    });
  }
  return out;
}

/** What needs attention on one watch right now, most urgent first. */
export function checksFor(w: Watch, now: Date, s: WatchState = simulate(w, now)): CheckItem[] {
  const ctx = trackerContext(w, now, s);
  const findings: Finding[] = [];
  for (const t of trackersFor(w)) {
    // the owner's reminders sit between care and wrist time
    if (t.id === 'unworn') findings.push(...customFindings(w, now));
    findings.push(...findingsOf(t, ctx));
  }
  return findings.map(({ key, ...f }) => ({ ...f, id: `${w.id}:${key ?? f.kind}`, watchId: w.id })).sort(bySeverity);
}

export function allChecks(watches: Watch[], now: Date): CheckItem[] {
  return watches.flatMap((w) => checksFor(w, now)).sort(bySeverity);
}

// ---------------------------------------------------------------------------
// Upcoming: things that will need doing, for the timeline and calendar export.

export type EventKind = 'month-end' | 'dst' | 'stop' | 'zone' | 'battery' | 'service' | 'care' | 'custom';

export interface UpcomingEvent {
  id: string;
  date: Date;
  kind: EventKind;
  title: string;
  detail: string;
  watchIds: string[];
}

const EVENT_KIND: Partial<Record<TrackerId, EventKind>> = { 'second-zone': 'zone', battery: 'battery', service: 'service' };

export function upcomingEvents(watches: Watch[], now: Date, days = 60): UpcomingEvent[] {
  const horizon = new Date(now.getTime() + days * DAY);
  const events: UpcomingEvent[] = [];

  // First of the month after a short month: simple date wheels show 29, 30 or 31.
  const dated = watches.filter((w) => trackerOn(w, 'date'));
  for (let k = 0; k < days / 28 + 2; k++) {
    const first = new Date(now.getFullYear(), now.getMonth() + k + 1, 1);
    if (first <= now || first > horizon) continue;
    const prev = new Date(first.getFullYear(), first.getMonth() - 1, 1);
    const len = daysInMonth(prev.getFullYear(), prev.getMonth());
    const affected = dated.filter((w) => (calendarOf(w) === 'annual' ? prev.getMonth() === 1 : len < 31));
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

  const timed = watches.filter((w) => trackerOn(w, 'time'));
  let from = now;
  for (let guard = 0; guard < 4 && timed.length; guard++) {
    const dst = findOffsetChange(from, 1, days + 1);
    if (!dst || dst.at > horizon) break;
    const fwd = dst.deltaMinutes > 0;
    events.push({
      id: `dst-${isoDay(dst.at)}`,
      date: dst.at,
      kind: 'dst',
      title: `Clocks go ${fwd ? 'forward' : 'back'} ${formatOffset(Math.abs(dst.deltaMinutes) * MIN)}`,
      detail: `Set ${timed.length} watch${timed.length === 1 ? '' : 'es'} ${fwd ? 'forward' : 'back'}.`,
      watchIds: timed.map((w) => w.id),
    });
    from = new Date(dst.at.getTime() + HOUR);
  }

  for (const w of watches) {
    const s = simulate(w, now);
    const ctx = trackerContext(w, now, s);
    if (ctx.isOn('power') && s.running && s.runsUntil && s.runsUntil.getTime() - now.getTime() < 7 * DAY) {
      events.push({
        id: `stop-${w.id}`,
        date: s.runsUntil,
        kind: 'stop',
        title: `${displayName(w)} runs out of power`,
        detail: `Around ${fmtDateTime(s.runsUntil)}, unless worn or wound.`,
        watchIds: [w.id],
      });
    }
    for (const t of trackersFor(w)) {
      for (const due of (ctx.isOn(t.id) && t.due?.(ctx, horizon)) || []) {
        if (due.date <= now || due.date > horizon) continue;
        events.push({
          id: `${t.id}-${w.id}${due.key ? `-${due.key}` : ''}`,
          date: due.date,
          kind: EVENT_KIND[t.id] ?? 'care',
          title: `${due.title}: ${displayName(w)}`,
          detail: due.detail,
          watchIds: [w.id],
        });
      }
    }
    for (const c of w.customChecks) {
      if (!c.lastDone || !c.label.trim() || w.trackersOff.includes(customTrackerId(c.id))) continue;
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
  const urgent = items.filter((i) => i.severity !== 'info').length;
  return { tone: top.severity, label: urgent > 1 ? `${top.short} +${urgent - 1}` : top.short };
}
