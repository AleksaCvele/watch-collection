import { Watch, isMechanical } from '../types';
import { simulate } from './simulate';
import { isoDay } from './time';

// What pressing a "done" button records.

export type Action = (w: Watch, now: Date) => Watch;

const iso = (d: Date) => d.toISOString();

export const actions = {
  setAll: (w: Watch, now: Date): Watch => ({
    ...w,
    timeSetAt: iso(now),
    dateSetAt: iso(now),
    moonSetAt: iso(now),
    awaySetAt: iso(now),
    woundAt: isMechanical(w.movement) ? iso(now) : w.woundAt,
  }),
  wound: (w: Watch, now: Date): Watch => ({ ...w, woundAt: iso(now) }),
  timeSet: (w: Watch, now: Date): Watch => ({ ...w, timeSetAt: iso(now), ...keepOwnDates(w) }),
  dateSet: (w: Watch, now: Date): Watch => ({ ...w, dateSetAt: iso(now) }),
  moonSet: (w: Watch, now: Date): Watch => ({ ...w, moonSetAt: iso(now) }),
  awaySet: (w: Watch, now: Date): Watch => ({ ...w, awaySetAt: iso(now) }),
  battery: (w: Watch, now: Date): Watch => ({
    ...w,
    batteryAt: isoDay(now),
    timeSetAt: iso(now),
    dateSetAt: iso(now),
    awaySetAt: iso(now),
  }),
  serviced: (w: Watch, now: Date): Watch => ({ ...w, servicedAt: isoDay(now) }),
  /** Log a wear. A stopped mechanical watch gets wound and set as you put it on. */
  wearToday: (w: Watch, now: Date): Watch => {
    const day = isoDay(now);
    const wearLog = w.wearLog.includes(day) ? w.wearLog : [...w.wearLog, day].sort();
    const state = simulate(w, now);
    const base = !state.running ? actions.setAll(w, now) : w;
    return { ...base, wearLog, woundAt: isMechanical(w.movement) ? iso(now) : base.woundAt };
  },
  /** Record that a repeating tracker (light, charge, pressure test…) was done. */
  logged:
    (trackerId: string): Action =>
    (w, now) => ({ ...w, trackerLog: { ...w.trackerLog, [trackerId]: iso(now) } }),
  customDone:
    (checkId: string): Action =>
    (w, now) => ({
      ...w,
      customChecks: w.customChecks.map((c) => (c.id === checkId ? { ...c, lastDone: isoDay(now) } : c)),
    }),
};

/**
 * The date, moon and GMT hand fall back to the time-set date while they have none of
 * their own. Correcting only the time must not look like they were corrected too.
 */
function keepOwnDates(w: Watch): Partial<Watch> {
  return {
    dateSetAt: w.dateSetAt ?? w.timeSetAt,
    moonSetAt: w.moonSetAt ?? w.dateSetAt ?? w.timeSetAt,
    awaySetAt: w.awaySetAt ?? w.timeSetAt,
  };
}
