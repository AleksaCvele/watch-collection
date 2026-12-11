import { Watch, displayName } from '../types';
import { UpcomingEvent, upcomingEvents } from './checks';
import { addDays, startOfDay } from './time';

const pad = (n: number) => String(n).padStart(2, '0');
const icsDay = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const icsStamp = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Fold lines longer than 75 octets, as the iCalendar format requires. */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ' ' + rest.slice(74);
  }
  out.push(rest);
  return out.join('\r\n');
}

/** Calendar file with a year of reminders: date corrections, DST changes, batteries, services. */
export function buildIcs(watches: Watch[], now = new Date()): string {
  const byId = new Map(watches.map((w) => [w.id, w]));
  const events: UpcomingEvent[] = upcomingEvents(watches, now, 366).filter((e) => e.kind !== 'stop');
  const stamp = icsStamp(now);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Watch Collection//Reminders//EN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Watch care',
  ];
  for (const e of events) {
    const day = startOfDay(e.date);
    const names = e.watchIds.map((id) => byId.get(id)).filter(Boolean).map((w) => displayName(w!));
    const description = `${e.detail}${names.length ? `\n\nWatches: ${names.join(', ')}` : ''}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@watch-collection`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDay(day)}`,
      `DTEND;VALUE=DATE:${icsDay(addDays(day, 1))}`,
      fold(`SUMMARY:${esc(e.title)}`),
      fold(`DESCRIPTION:${esc(description)}`),
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(e.title)}`,
      'TRIGGER:PT9H',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadFile(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
