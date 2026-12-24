import { Movement, Watch, isMechanical } from '../types';
import { Action, actions } from './actions';
import { FunctionId, calendarOf, functionDef, functionsOf, isAutoSync } from './functions';
import type { WatchState } from './simulate';
import {
  DAY,
  HOUR,
  MIN,
  MONTHS,
  WEEKDAYS,
  addDays,
  addYears,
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
  zoneCity,
  zoneOffset,
} from './time';

/*
 * One rule per thing worth tracking. A rule says which functions (or movements)
 * bring it in, works out what needs doing, and names the button that resolves it.
 * Adding a function to a watch is all it takes to switch its trackers on.
 */

export type Severity = 'action' | 'soon' | 'info';
export type CheckKind =
  | 'stopped'
  | 'power'
  | 'time'
  | 'date'
  | 'moon'
  | 'zone'
  | 'sync'
  | 'light'
  | 'charge'
  | 'battery'
  | 'service'
  | 'pressure'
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
  /** Step-by-step instructions, for jobs that take more than one button. */
  guide?: string[];
  actionLabel?: string;
  apply?: Action;
}

/** What a rule reports: a check without the ids, which are filled in from the rule. */
export type Finding = Omit<CheckItem, 'id' | 'watchId'> & { key?: string };

export interface TrackerContext {
  w: Watch;
  now: Date;
  s: WatchState;
  /** A mechanical watch that has run down: nothing on it can be checked until it's wound. */
  stopped: boolean;
  isOn: (id: TrackerId) => boolean;
}

export type TrackerId =
  | 'power'
  | 'perpetual'
  | 'time'
  | 'date'
  | 'moon'
  | 'second-zone'
  | 'sync'
  | 'light'
  | 'kinetic'
  | 'charge'
  | 'battery'
  | 'service'
  | 'pressure-test'
  | 'unworn';

export interface DueDate {
  date: Date;
  title: string;
  detail: string;
  /** Tells apart several dates from one tracker. */
  key?: string;
}

export interface TrackerRule {
  id: TrackerId;
  label: string;
  icon: string;
  /** What it does for you, in one line. */
  about: string;
  /** Functions that bring this tracker in. With `movements`, either is enough; with neither, every watch has it. */
  functions?: FunctionId[];
  movements?: Movement[];
  /** Another way to bring it in, and how to explain that. */
  or?: { when: (w: Watch) => boolean; why: (w: Watch) => string };
  /** Last word: false keeps the tracker away even when a function asks for it. */
  unless?: (w: Watch) => boolean;
  /** For repeating trackers: the default interval, and whether the last date can be typed in. */
  every?: { days: number; label: string; dated?: boolean };
  /** Can't say anything about a watch that has run down until it's wound and set. */
  needsRunning?: true;
  check?: (c: TrackerContext) => Finding[];
  /** Dates it's due on before `horizon`, for the timeline and the calendar export. */
  due?: (c: TrackerContext, horizon: Date) => DueDate[];
  /** What the tracker panel says while there's nothing to do. */
  idle: (c: TrackerContext) => string;
  /** Something the tracker needs before it can work. */
  needs?: (w: Watch) => string | undefined;
}

const ts = (iso?: string) => (iso ? new Date(iso).getTime() : 0);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const daysBetween = (from: Date, to: Date) => Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY);

export function intervalOf(w: Watch, rule: TrackerRule): number {
  return w.trackerDays[rule.id] || rule.every?.days || 0;
}

/** The last time a watch saw daylight, movement or a charger: logged, worn, or when tracking began. */
function lastTopUp(w: Watch, id: TrackerId): Date {
  const lastWear = w.wearLog.length ? parseDay(w.wearLog[w.wearLog.length - 1]).getTime() : 0;
  return new Date(Math.max(ts(w.trackerLog[id]), lastWear) || ts(w.timeSetAt ?? w.createdAt));
}

function settingList(w: Watch): string {
  const calendar = calendarOf(w);
  const fns = functionsOf(w);
  const parts = ['time'];
  if (calendar === 'day-date') parts.push('day', 'date');
  else if (calendar !== 'none') parts.push('date');
  if (fns.has('moonphase') || fns.has('precision-moonphase')) parts.push('moonphase');
  if (fns.has('gmt')) parts.push('GMT hand');
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** Getting a stopped perpetual calendar going again, with today's values filled in. */
function perpetualGuide(w: Watch, now: Date): string[] {
  const cycle = now.getFullYear() % 4;
  const fns = functionsOf(w);
  const moon = fns.has('moonphase') || fns.has('precision-moonphase');
  return [
    'Get out the manual: the order of the correctors differs per watch, and most can only go forward.',
    'Wind it fully.',
    'Turn the hands forward until the date flips: that was midnight, so the watch is now in am. Carry on to about 6:30, well away from the hours when the calendar changes.',
    `Set the calendar to ${WEEKDAYS[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()]}, ${cycle === 0 ? 'a leap year' : `year ${cycle} after a leap year`}.`,
    ...(moon ? [`Set the moon to ${moonAge(now).toFixed(1)} days old (${moonPhaseName(moonAge(now)).toLowerCase()}).`] : []),
    'Set the time last, still turning forward. If you overshoot a date, stop and ask a watchmaker rather than forcing it back.',
  ];
}

export const TRACKERS: TrackerRule[] = [
  {
    id: 'power',
    label: 'Power reserve',
    icon: 'bolt',
    about: 'Tells you when it has stopped, or is about to.',
    movements: ['automatic', 'manual'],
    check: ({ w, now, s, stopped, isOn }) => {
      if (stopped && s.stoppedAt) {
        const guide = isOn('perpetual') ? perpetualGuide(w, now) : undefined;
        return [
          {
            kind: 'stopped',
            severity: 'action',
            short: 'Stopped',
            title: guide ? 'Stopped: the calendar needs a full reset' : 'Stopped: the power reserve ran out',
            detail: `It ran down ${relTime(s.stoppedAt, now)} (${w.powerReserveHours} h reserve). Wind it, then set the ${settingList(w)}.`,
            guide,
            actionLabel: 'Wound & set',
            apply: actions.setAll,
          },
        ];
      }
      if (s.autoSync || s.powerLeftMs === undefined || s.powerLeftMs >= 12 * HOUR || !s.runsUntil) return [];
      return [
        {
          kind: 'power',
          severity: 'soon',
          short: 'Low power',
          title: `${formatDuration(s.powerLeftMs)} of power left`,
          detail: `It will stop around ${fmtDateTime(s.runsUntil)} unless you wear it or wind it.`,
          actionLabel: 'Wound',
          apply: actions.wound,
        },
      ];
    },
    idle: ({ s }) => (s.powerLeftMs === undefined ? 'Record when you last wound or wore it.' : `${formatDuration(s.powerLeftMs)} left`),
  },
  {
    id: 'perpetual',
    label: 'Perpetual calendar',
    icon: 'calendar',
    about: 'No month-end corrections. If it stops, you get a step-by-step reset.',
    functions: ['perpetual-calendar'],
    unless: (w) => !isMechanical(w.movement),
    needsRunning: true,
    idle: () => 'Right until the year 2100, as long as it keeps running',
  },
  {
    id: 'time',
    label: 'Time',
    icon: 'clock',
    about: 'Catches clock changes and slow drift.',
    unless: isAutoSync,
    needsRunning: true,
    check: ({ w, now, s }) => {
      const out: Finding[] = [];
      if (!w.timeSetAt) {
        out.push({
          kind: 'never-set',
          severity: 'info',
          short: 'Not tracked',
          title: 'No setting recorded yet',
          detail: `Set the ${settingList(w)} and press the button, so the app can tell you when it drifts.`,
          actionLabel: 'Set it now',
          apply: actions.setAll,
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
            w.rateSecPerDay
              ? `At ${w.rateSecPerDay > 0 ? '+' : ''}${w.rateSecPerDay} s/day it has ${s.driftMs > 0 ? 'gained' : 'lost'} about ${formatOffset(s.driftMs)} since it was set.`
              : `Your last accuracy reading had it ${formatOffset(s.driftMs)} ${s.driftMs > 0 ? 'fast' : 'slow'}.`,
          );
        }
        out.push({
          kind: 'time',
          severity: s.dstOffsetMin !== 0 ? 'action' : 'soon',
          short: 'Time off',
          title: `Time is ${formatOffset(s.offsetMs)} ${s.offsetMs > 0 ? 'fast' : 'slow'}`,
          detail: reasons.join(' '),
          actionLabel: 'Time set',
          apply: actions.timeSet,
        });
      }
      return out;
    },
    idle: ({ w, s }) =>
      Math.abs(s.driftMs) >= 1000
        ? `About ${formatOffset(s.driftMs)} ${s.driftMs > 0 ? 'fast' : 'slow'}`
        : `Set ${fmtDate(new Date(w.timeSetAt ?? w.createdAt), false)}`,
  },
  {
    id: 'date',
    label: 'Month-end date',
    icon: 'calendar',
    about: 'Tells you when the date needs a nudge after a short month.',
    functions: ['date', 'big-date', 'day-date', 'annual-calendar'],
    unless: (w) => isAutoSync(w) || calendarOf(w) === 'perpetual',
    needsRunning: true,
    check: ({ w, s }) => {
      if (s.dateClicks <= 0 || s.displayedDate === undefined) return [];
      const why =
        s.calendar === 'annual'
          ? 'An annual calendar treats February as 30 days, so it needs one correction a year.'
          : 'A simple date wheel counts to 31 every month, so it needs a nudge after shorter months.';
      const tip = isMechanical(w.movement) ? ' Avoid the quick-set between about 9 pm and 3 am, while the date is changing.' : '';
      return [
        {
          kind: 'date',
          severity: 'action',
          short: 'Date off',
          title: `Date shows ${s.displayedDate}, today is the ${ordinal(s.actualDate)}`,
          detail: `Advance it ${plural(s.dateClicks, 'click')} with the quick-set. ${why}${tip}`,
          actionLabel: 'Date fixed',
          apply: actions.dateSet,
        },
      ];
    },
    idle: ({ now, s }) => `Next correction ${fmtDate(nextDateCorrection(s.calendar === 'annual', now), false)}`,
  },
  {
    id: 'moon',
    label: 'Moonphase',
    icon: 'moon',
    about: 'Compares the moon disc with the real moon.',
    functions: ['moonphase', 'precision-moonphase'],
    unless: isAutoSync,
    needsRunning: true,
    check: ({ now, s }) => {
      if (Math.abs(s.moonDiff) < 1) return [];
      const clicks = Math.round(s.moonDiff > 0 ? s.moonDiff : 29.5 + s.moonDiff);
      const age = moonAge(now);
      return [
        {
          kind: 'moon',
          severity: 'soon',
          short: 'Moon off',
          title: `Moonphase is ${plural(Math.round(Math.abs(s.moonDiff)), 'day')} ${s.moonDiff > 0 ? 'behind' : 'ahead'}`,
          detail: `Advance the moon disc ${plural(clicks, 'click')}. Tonight's moon is ${age.toFixed(1)} days old (${moonPhaseName(age).toLowerCase()}).`,
          actionLabel: 'Moon set',
          apply: actions.moonSet,
        },
      ];
    },
    idle: ({ now }) => `Tonight: ${moonPhaseName(moonAge(now)).toLowerCase()}`,
  },
  {
    id: 'second-zone',
    label: 'Second time zone',
    icon: 'globe',
    about: 'Catches clock changes in the place your GMT hand follows.',
    functions: ['gmt', 'world-time'],
    unless: isAutoSync,
    needs: (w) => (w.awayZone && zoneOffset(w.awayZone, new Date()) !== undefined ? undefined : 'Pick the place it shows'),
    needsRunning: true,
    check: ({ w, now, s }) => {
      if (!w.awayZone || s.awayOffsetMin === undefined) return [];
      const actual = zoneOffset(w.awayZone, now)!;
      const off = s.awayOffsetMin - actual;
      if (off === 0) return [];
      const change = findOffsetChange(now, -1, 400, (d) => zoneOffset(w.awayZone!, d)!);
      const what = functionsOf(w).has('gmt') ? 'GMT hand' : 'World time';
      const back = off > 0 ? 'back' : 'forward';
      const by = formatOffset(Math.abs(off) * MIN);
      return [
        {
          kind: 'zone',
          severity: 'action',
          short: 'GMT off',
          title: `${what} is ${by} ${off > 0 ? 'fast' : 'slow'} for ${zoneCity(w.awayZone)}`,
          detail: `The clocks there went ${back}${change ? ` on ${fmtDate(change.at, false)}` : ''}, so move it ${back} ${by}.`,
          actionLabel: 'GMT set',
          apply: actions.awaySet,
        },
      ];
    },
    due: ({ w, now }, horizon) => {
      const zone = w.awayZone;
      if (!zone || zoneOffset(zone, now) === undefined) return [];
      const out: DueDate[] = [];
      let from = now;
      while (out.length < 4) {
        const next = findOffsetChange(from, 1, Math.ceil((horizon.getTime() - from.getTime()) / DAY) + 1, (d) => zoneOffset(zone, d)!);
        if (!next || next.at > horizon) break;
        const way = next.deltaMinutes > 0 ? 'forward' : 'back';
        out.push({
          date: next.at,
          title: `Clocks in ${zoneCity(zone)} go ${way} ${formatOffset(Math.abs(next.deltaMinutes) * MIN)}`,
          detail: `Move the second time zone ${way}.`,
          key: isoDay(next.at),
        });
        from = new Date(next.at.getTime() + HOUR);
      }
      return out;
    },
    idle: ({ w, now }) => {
      const next = findOffsetChange(now, 1, 400, (d) => zoneOffset(w.awayZone!, d)!);
      return next ? `${zoneCity(w.awayZone!)} changes its clocks ${fmtDate(next.at, false)}` : `${zoneCity(w.awayZone!)} doesn't change its clocks`;
    },
  },
  {
    id: 'sync',
    label: 'Automatic setting',
    icon: 'signal',
    about: 'Reminds you to check that it still receives its signal.',
    functions: ['radio-controlled'],
    every: { days: 90, label: 'Check every' },
    check: (c) => {
      const { w, now } = c;
      const confirmed = new Date(ts(w.trackerLog.sync) || ts(w.timeSetAt ?? w.createdAt));
      const change = findOffsetChange(now, -1, 400);
      const tip = 'If it missed it, leave it by a window overnight, or start a manual sync.';
      if (change && confirmed < change.at) {
        return [
          {
            kind: 'sync',
            severity: 'soon',
            short: 'Check sync',
            title: 'Check that it followed the clock change',
            detail: `The clocks went ${change.deltaMinutes > 0 ? 'forward' : 'back'} on ${fmtDate(change.at, false)}. ${tip}`,
            actionLabel: "It's right",
            apply: actions.logged('sync'),
          },
        ];
      }
      const days = daysBetween(confirmed, now);
      if (days < intervalOf(w, rule('sync'))) return [];
      return [
        {
          kind: 'sync',
          severity: 'info',
          short: 'Check sync',
          title: "Check that it's still syncing",
          detail: `Last confirmed ${plural(days, 'day')} ago. Compare it with the reference clock. ${tip}`,
          actionLabel: "It's right",
          apply: actions.logged('sync'),
        },
      ];
    },
    idle: ({ w }) => `Confirmed ${fmtDate(new Date(ts(w.trackerLog.sync) || ts(w.timeSetAt ?? w.createdAt)), false)}`,
  },
  topUpRule({
    id: 'light',
    label: 'Light',
    icon: 'sun',
    about: 'Reminds you when a solar watch has been in the dark for a while.',
    functions: ['solar'],
    every: { days: 60, label: 'Remind after' },
    kind: 'light',
    short: 'Needs light',
    title: (days) => `No light for ${plural(days, 'day')}`,
    detail: "Solar watches slowly run flat in a drawer. Leave it dial-up in daylight for a few hours, away from strong heat. Wearing it counts too.",
    actionLabel: 'Had light',
    dueTitle: 'Give it some light',
  }),
  topUpRule({
    id: 'kinetic',
    label: 'Kinetic charge',
    icon: 'bolt',
    about: 'Reminds you when it hasn’t been moved for a while.',
    functions: ['kinetic'],
    every: { days: 30, label: 'Remind after' },
    kind: 'charge',
    short: 'Needs motion',
    title: (days) => `Not moved for ${plural(days, 'day')}`,
    detail: 'A kinetic watch charges from your movements. Wear it for a day, or swing it gently for a few minutes to keep it going.',
    actionLabel: 'Charged',
    dueTitle: 'Wear it or give it a swing',
  }),
  topUpRule({
    id: 'charge',
    label: 'Battery charge',
    icon: 'battery',
    about: 'Reminds you to top it up while it isn’t being worn.',
    functions: ['smart'],
    every: { days: 30, label: 'Remind after' },
    kind: 'charge',
    short: 'Charge it',
    title: (days) => `Not charged for ${plural(days, 'day')}`,
    detail: 'Rechargeable batteries age faster when they sit empty. Top it up to about half before it goes back in the box.',
    actionLabel: 'Charged',
    dueTitle: 'Charge it',
  }),
  {
    id: 'battery',
    label: 'Battery',
    icon: 'battery',
    about: 'Warns you before the battery runs out.',
    movements: ['quartz'],
    needs: (w) => (w.batteryAt ? undefined : 'Add when the battery was fitted, under Care'),
    check: ({ w, now }) => {
      if (!w.batteryAt) return [];
      const due = batteryDue(w);
      const days = (due.getTime() - now.getTime()) / DAY;
      if (days >= 60) return [];
      return [
        {
          kind: 'battery',
          severity: days < 0 ? 'action' : 'soon',
          short: 'Battery',
          title: days < 0 ? 'Battery is past its expected life' : `Battery due ${relDays(due, now)}`,
          detail: `Fitted ${fmtDate(parseDay(w.batteryAt))}; expected to last about ${w.batteryLifeYears} years. A flat cell can leak, so don't leave it in.`,
          actionLabel: 'Battery replaced',
          apply: actions.battery,
        },
      ];
    },
    due: ({ w }) => (w.batteryAt ? [{ date: batteryDue(w), title: 'Battery', detail: 'Expected end of battery life.' }] : []),
    idle: ({ w }) => `Due ${fmtDate(batteryDue(w))}`,
  },
  {
    id: 'service',
    label: 'Service',
    icon: 'gear',
    about: 'Tells you when the next service comes round.',
    needs: (w) =>
      w.serviceIntervalYears <= 0 ? 'Set a service interval, under Care' : w.servicedAt ? undefined : 'Add the last service date, under Care',
    check: ({ w, now }) => {
      if (!w.servicedAt || w.serviceIntervalYears <= 0) return [];
      const due = serviceDue(w);
      const days = (due.getTime() - now.getTime()) / DAY;
      if (days >= 120) return [];
      return [
        {
          kind: 'service',
          severity: days < 0 ? 'soon' : 'info',
          short: 'Service',
          title: days < 0 ? 'Service is overdue' : `Service due ${relDays(due, now)}`,
          detail: `Last serviced ${fmtDate(parseDay(w.servicedAt))}; recommended every ${w.serviceIntervalYears} years.`,
          actionLabel: 'Serviced',
          apply: actions.serviced,
        },
      ];
    },
    due: ({ w }) =>
      w.servicedAt && w.serviceIntervalYears > 0
        ? [{ date: serviceDue(w), title: 'Service', detail: `Recommended every ${w.serviceIntervalYears} years.` }]
        : [],
    idle: ({ w }) => `Due ${fmtDate(serviceDue(w))}`,
  },
  {
    id: 'pressure-test',
    label: 'Pressure test',
    icon: 'drop',
    about: 'A yearly check that the seals still keep water out.',
    functions: ['dive-bezel'],
    or: { when: (w) => (w.waterResistanceM ?? 0) >= 100, why: (w) => `${w.waterResistanceM} m water resistance` },
    // someone already tracking it as their own reminder doesn't need it twice
    unless: (w) => w.customChecks.some((c) => /pressure/i.test(c.label)),
    every: { days: 365, label: 'Every', dated: true },
    check: ({ w, now }) => {
      const every = intervalOf(w, rule('pressure-test'));
      const last = w.trackerLog['pressure-test'];
      const common = { kind: 'pressure', short: 'Pressure test', apply: actions.logged('pressure-test') } as const;
      if (!last) {
        return [
          {
            ...common,
            severity: 'info',
            title: 'Pressure test: not recorded yet',
            detail: 'Seals dry out with age. If you take it swimming, have a watchmaker test it about once a year.',
            actionLabel: 'Tested today',
          },
        ];
      }
      const due = addDays(startOfDay(new Date(last)), every);
      const days = daysBetween(now, due);
      if (days > 14) return [];
      return [
        {
          ...common,
          severity: days < 0 ? 'soon' : 'info',
          title: days < 0 ? 'Pressure test is overdue' : `Pressure test due ${relDays(due, now)}`,
          detail: `Last tested ${fmtDate(new Date(last))}. Worth doing before you take it swimming.`,
          actionLabel: 'Tested',
        },
      ];
    },
    due: ({ w }) => {
      const last = w.trackerLog['pressure-test'];
      if (!last) return [];
      const every = intervalOf(w, rule('pressure-test'));
      return [{ date: addDays(startOfDay(new Date(last)), every), title: 'Pressure test', detail: `Every ${every} days.` }];
    },
    idle: ({ w }) => `Due ${fmtDate(addDays(new Date(w.trackerLog['pressure-test']), intervalOf(w, rule('pressure-test'))))}`,
  },
  {
    id: 'unworn',
    label: 'Wrist time',
    icon: 'wrist',
    about: 'Mentions it when a watch has been left out for a month.',
    check: ({ w, now }) => {
      if (!w.wearLog.length) return [];
      const last = parseDay(w.wearLog[w.wearLog.length - 1]);
      const days = Math.round((startOfDay(now).getTime() - last.getTime()) / DAY);
      if (days < 30) return [];
      return [
        {
          kind: 'unworn',
          severity: 'info',
          short: 'Unworn',
          title: `Not worn for ${days} days`,
          detail: 'Some wrist time keeps the oils moving and the watch in the rotation.',
          actionLabel: 'Wearing it today',
          apply: actions.wearToday,
        },
      ];
    },
    idle: ({ w, now }) => (w.wearLog.length ? `Last worn ${relDays(parseDay(w.wearLog[w.wearLog.length - 1]), now)}` : 'Starts with your first logged wear'),
  },
];

const BY_ID = new Map(TRACKERS.map((t) => [t.id, t]));

function rule(id: TrackerId): TrackerRule {
  return BY_ID.get(id)!;
}

/** Solar, kinetic and smartwatches all need topping up when they've been lying around. */
function topUpRule(
  t: Pick<TrackerRule, 'label' | 'icon' | 'about' | 'functions'> & {
    id: 'light' | 'kinetic' | 'charge';
    every: { days: number; label: string };
    kind: CheckKind;
    short: string;
    title: (days: number) => string;
    detail: string;
    actionLabel: string;
    dueTitle: string;
  },
): TrackerRule {
  const dueDate = (w: Watch) => addDays(startOfDay(lastTopUp(w, t.id)), intervalOf(w, rule(t.id)));
  return {
    id: t.id,
    label: t.label,
    icon: t.icon,
    about: t.about,
    functions: t.functions,
    every: t.every,
    check: ({ w, now }) => {
      if (dueDate(w) > now) return [];
      return [
        {
          kind: t.kind,
          severity: 'soon',
          short: t.short,
          title: t.title(daysBetween(lastTopUp(w, t.id), now)),
          detail: t.detail,
          actionLabel: t.actionLabel,
          apply: actions.logged(t.id),
        },
      ];
    },
    due: ({ w }) => [{ date: dueDate(w), title: t.dueTitle, detail: `After ${intervalOf(w, rule(t.id))} days without.` }],
    idle: ({ w }) => `Reminder ${fmtDate(dueDate(w), false)}`,
  };
}

function batteryDue(w: Watch): Date {
  return addYears(parseDay(w.batteryAt!), w.batteryLifeYears || 3);
}

function serviceDue(w: Watch): Date {
  return addYears(parseDay(w.servicedAt!), w.serviceIntervalYears);
}

/** The next first-of-the-month that follows a month the date wheel gets wrong. */
function nextDateCorrection(annual: boolean, now: Date): Date {
  for (let k = 1; k <= 13; k++) {
    const first = new Date(now.getFullYear(), now.getMonth() + k, 1);
    const prev = addDays(first, -1);
    if (annual ? prev.getMonth() === 1 : prev.getDate() < 31) return first;
  }
  return now;
}

// ---------------------------------------------------------------------------

/** Does this rule belong on this watch, whether or not it's switched on? */
export function applies(t: TrackerRule, w: Watch): boolean {
  const fns = functionsOf(w);
  const wanted =
    (!t.functions && !t.movements) ||
    !!t.functions?.some((f) => fns.has(f)) ||
    !!t.movements?.includes(w.movement) ||
    !!t.or?.when(w);
  return wanted && !t.unless?.(w);
}

export function trackersFor(w: Watch): TrackerRule[] {
  return TRACKERS.filter((t) => applies(t, w));
}

/** Applies to this watch, and hasn't been switched off. */
export function trackerOn(w: Watch, id: TrackerId): boolean {
  return applies(rule(id), w) && !w.trackersOff.includes(id);
}

export function trackerContext(w: Watch, now: Date, s: WatchState): TrackerContext {
  return { w, now, s, stopped: isMechanical(w.movement) && !s.running, isOn: (id) => trackerOn(w, id) };
}

/** What a rule has to say right now: nothing while it's off or waiting for the watch to be wound. */
export function findingsOf(t: TrackerRule, c: TrackerContext): Finding[] {
  if (!c.isOn(t.id) || (t.needsRunning && c.stopped)) return [];
  return t.check?.(c) ?? [];
}

export function toggleTracker(w: Watch, id: string): Watch {
  const off = w.trackersOff.includes(id);
  return { ...w, trackersOff: off ? w.trackersOff.filter((x) => x !== id) : [...w.trackersOff, id] };
}

const MOVEMENT_WHY: Partial<Record<Movement, string>> = { automatic: 'automatic movement', manual: 'manual-wind movement', quartz: 'quartz movement' };

/** Why this watch has this tracker: "Date", "automatic movement", "every watch". */
export function reasonFor(t: TrackerRule, w: Watch): string {
  const fns = functionsOf(w);
  const names = (t.functions ?? []).filter((f) => fns.has(f)).map((f) => functionDef(f).label);
  if (names.length) return names.join(', ');
  if (t.movements?.includes(w.movement)) return MOVEMENT_WHY[w.movement] ?? w.movement;
  if (t.or?.when(w)) return t.or.why(w);
  return 'every watch';
}

/** Which trackers a function would bring in, for hints in the editor. */
export function trackersFrom(id: FunctionId): TrackerRule[] {
  return TRACKERS.filter((t) => t.functions?.includes(id));
}

/** Complicated movements are usually serviced a little more often than the default. */
export function suggestedService(w: Watch): { years: number; because: string } | undefined {
  const fns = functionsOf(w);
  const id = (['minute-repeater', 'tourbillon', 'flyback', 'chronograph'] as const).find((f) => fns.has(f));
  if (!id || !isMechanical(w.movement)) return undefined;
  return { years: 4, because: functionDef(id).label.toLowerCase() };
}

export const logDay = (iso?: string) => (iso ? isoDay(new Date(iso)) : '');
