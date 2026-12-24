export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

/** Mean synodic month in days. */
export const SYNODIC = 29.530588853;
/** A known new moon: 6 Jan 2000, 18:14 UTC. */
const NEW_MOON_EPOCH = Date.UTC(2000, 0, 6, 18, 14);

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEKDAYS_SHORT = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** Age of the moon in days since the last new moon (0 … 29.53). */
export function moonAge(d: Date): number {
  const days = (d.getTime() - NEW_MOON_EPOCH) / DAY;
  return ((days % SYNODIC) + SYNODIC) % SYNODIC;
}

export function moonPhaseName(age: number): string {
  const f = age / SYNODIC;
  if (f < 0.033 || f >= 0.967) return 'New moon';
  if (f < 0.216) return 'Waxing crescent';
  if (f < 0.283) return 'First quarter';
  if (f < 0.466) return 'Waxing gibbous';
  if (f < 0.533) return 'Full moon';
  if (f < 0.716) return 'Waning gibbous';
  if (f < 0.783) return 'Last quarter';
  return 'Waning crescent';
}

export function moonIllumination(age: number): number {
  return (1 - Math.cos((2 * Math.PI * age) / SYNODIC)) / 2;
}

/** Local offset from UTC in minutes (positive east of Greenwich). */
export function tzOffset(d: Date): number {
  return -d.getTimezoneOffset();
}

const zoneFormats = new Map<string, Intl.DateTimeFormat | null>();

/** UTC offset of an IANA time zone in minutes, or undefined if the zone is unknown. */
export function zoneOffset(zone: string, d: Date): number | undefined {
  let fmt = zoneFormats.get(zone);
  if (fmt === undefined) {
    try {
      fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      });
    } catch {
      fmt = null;
    }
    zoneFormats.set(zone, fmt);
  }
  if (!fmt) return undefined;
  const p: Record<string, number> = {};
  for (const { type, value } of fmt.formatToParts(d)) p[type] = Number(value);
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((wall - d.getTime()) / MIN);
}

/** "America/New_York" -> "New York" */
export function zoneCity(zone: string): string {
  return zone.split('/').pop()!.replace(/_/g, ' ');
}

/**
 * Find the next (dir = 1) or previous (dir = -1) change of the UTC offset, i.e.
 * a daylight-saving switch: in the local time zone, or in the one `offsetAt` reads.
 */
export function findOffsetChange(
  from: Date,
  dir: 1 | -1,
  maxDays = 400,
  offsetAt: (d: Date) => number = tzOffset,
): { at: Date; deltaMinutes: number } | null {
  const base = offsetAt(from);
  let prev = from.getTime();
  for (let i = 1; i <= maxDays; i++) {
    const t = from.getTime() + dir * i * DAY;
    if (offsetAt(new Date(t)) !== base) {
      let lo = Math.min(prev, t);
      let hi = Math.max(prev, t);
      const hiOffset = offsetAt(new Date(hi));
      while (hi - lo > MIN) {
        const mid = Math.floor((lo + hi) / 2);
        if (offsetAt(new Date(mid)) === hiOffset) hi = mid;
        else lo = mid;
      }
      return { at: new Date(hi), deltaMinutes: hiOffset - offsetAt(new Date(lo)) };
    }
    prev = t;
  }
  return null;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds());
}

export function addYears(d: Date, n: number): Date {
  const whole = Math.trunc(n);
  const r = new Date(d);
  r.setFullYear(r.getFullYear() + whole);
  return new Date(r.getTime() + (n - whole) * 365.25 * DAY);
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** "2 d 4 h", "5 h 12 min", "45 min" */
export function formatDuration(ms: number): string {
  const abs = Math.abs(ms);
  const d = Math.floor(abs / DAY);
  const h = Math.floor((abs % DAY) / HOUR);
  const m = Math.floor((abs % HOUR) / MIN);
  if (d > 0) return h ? `${d} d ${h} h` : `${d} d`;
  if (h > 0) return m ? `${h} h ${m} min` : `${h} h`;
  return `${Math.max(m, 1)} min`;
}

/** Signed clock offset, e.g. "1 h 3 min", "2 min 14 s", "38 s". */
export function formatOffset(ms: number): string {
  const abs = Math.round(Math.abs(ms) / 1000);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  if (h) return m ? `${h} h ${m} min` : `${h} h`;
  if (m) return s ? `${m} min ${s} s` : `${m} min`;
  return `${s} s`;
}

/** "today", "tomorrow", "in 5 days", "3 days ago" based on calendar days. */
export function relDays(date: Date, now: Date): string {
  const diff = Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / DAY);
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff === -1) return 'yesterday';
  if (diff > 0) return `in ${diff} days`;
  return `${-diff} days ago`;
}

/** "in 5 h", "12 min ago", falls back to days for longer spans. */
export function relTime(date: Date, now: Date): string {
  const diff = date.getTime() - now.getTime();
  if (Math.abs(diff) >= 2 * DAY) return relDays(date, now);
  const text = formatDuration(diff);
  return diff >= 0 ? `in ${text}` : `${text} ago`;
}

export function fmtDate(d: Date, withYear = true): string {
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  });
}

export function fmtTime(d: Date, seconds = false): string {
  return d.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' } : {}),
  });
}

export function fmtDateTime(d: Date): string {
  return `${fmtDate(d, false)}, ${fmtTime(d)}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar date as YYYY-MM-DD. */
export function isoDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Parse YYYY-MM-DD as a local date. */
export function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** ISO timestamp -> value for <input type="datetime-local"> */
export function toLocalInput(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${isoDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(v: string): string | undefined {
  if (!v) return undefined;
  const d = new Date(v);
  return isNaN(d.getTime()) ? undefined : d.toISOString();
}
