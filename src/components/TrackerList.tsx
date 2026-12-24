import { useMemo } from 'react';
import { checksFor, customTrackerId } from '../lib/checks';
import { WatchState } from '../lib/simulate';
import { addDays, fmtDate, isoDay, parseDay, zoneCity } from '../lib/time';
import { TrackerRule, findingsOf, intervalOf, reasonFor, toggleTracker, trackerContext, trackersFor } from '../lib/trackers';
import { Watch } from '../types';
import { Icon, Toggle } from './common';

type Tone = 'ok' | 'off' | 'needs' | 'waiting' | 'action' | 'soon' | 'info';

/** Everything being tracked on one watch, why, and how it stands, with a switch for each. */
export function TrackerList({ watch: w, state, now, onChange }: { watch: Watch; state: WatchState; now: Date; onChange: (w: Watch) => void }) {
  const ctx = trackerContext(w, now, state);
  const checks = useMemo(() => checksFor(w, now, state), [w, now, state]);

  const statusOf = (t: TrackerRule): { tone: Tone; text: string } => {
    if (!ctx.isOn(t.id)) return { tone: 'off', text: 'Off' };
    const needs = t.needs?.(w);
    if (needs) return { tone: 'needs', text: needs };
    if (t.needsRunning && ctx.stopped) return { tone: 'waiting', text: 'Waiting for it to be wound and set' };
    const finding = findingsOf(t, ctx)[0];
    if (finding) return { tone: finding.severity, text: finding.title };
    return { tone: 'ok', text: t.idle(ctx) };
  };

  return (
    <ul className="trackers">
      {trackersFor(w).map((t) => {
        const status = statusOf(t);
        const on = status.tone !== 'off';
        const why = reasonFor(t, w);
        return (
          <li key={t.id} className={`tracker tracker-${status.tone}`}>
            <span className="tracker-icon">
              <Icon name={t.icon} size={18} />
            </span>
            <div className="tracker-body">
              <div className="tracker-name">
                {t.label} {why !== t.label && <span className="tracker-why">{why}</span>}
              </div>
              <div className="tracker-status">{status.text}</div>
              <div className="tracker-about">{t.about}</div>
              {on && t.id === 'second-zone' && (
                <ZoneSelect value={w.awayZone} onChange={(awayZone) => onChange({ ...w, awayZone, awaySetAt: awayZone ? new Date().toISOString() : undefined })} />
              )}
              {on && t.every && (
                <div className="tracker-settings">
                  <label>
                    {t.every.label}
                    <DaysInput value={intervalOf(w, t)} onCommit={(days) => onChange({ ...w, trackerDays: { ...w.trackerDays, [t.id]: days } })} />
                    days
                  </label>
                  {t.every.dated && (
                    <label>
                      Last done
                      <input
                        type="date"
                        max={isoDay(now)}
                        value={w.trackerLog[t.id] ? isoDay(new Date(w.trackerLog[t.id])) : ''}
                        onChange={(e) => {
                          const { [t.id]: _, ...rest } = w.trackerLog;
                          onChange({ ...w, trackerLog: e.target.value ? { ...rest, [t.id]: parseDay(e.target.value).toISOString() } : rest });
                        }}
                      />
                    </label>
                  )}
                </div>
              )}
            </div>
            <Toggle label={`Track ${t.label.toLowerCase()}`} hideLabel checked={on} onChange={() => onChange(toggleTracker(w, t.id))} />
          </li>
        );
      })}
      {w.customChecks
        .filter((c) => c.label.trim())
        .map((c) => {
          const id = customTrackerId(c.id);
          const on = !w.trackersOff.includes(id);
          const found = checks.find((x) => x.id === `${w.id}:${id}`);
          return (
            <li key={id} className={`tracker tracker-${!on ? 'off' : (found?.severity ?? 'ok')}`}>
              <span className="tracker-icon">
                <Icon name="calendar" size={18} />
              </span>
              <div className="tracker-body">
                <div className="tracker-name">
                  {c.label} <span className="tracker-why">your reminder</span>
                </div>
                <div className="tracker-status">
                  {!on ? 'Off' : (found?.title ?? (c.lastDone ? `Due ${fmtDate(addDays(parseDay(c.lastDone), c.intervalDays))}` : ''))}
                </div>
                <div className="tracker-about">Every {c.intervalDays} days.</div>
              </div>
              <Toggle label={`Track ${c.label}`} hideLabel checked={on} onChange={() => onChange(toggleTracker(w, id))} />
            </li>
          );
        })}
    </ul>
  );
}

/** Commits when you leave the field, so half-typed numbers never count. */
function DaysInput({ value, onCommit }: { value: number; onCommit: (days: number) => void }) {
  return (
    <input
      key={value}
      type="number"
      min={1}
      max={3650}
      defaultValue={value}
      onBlur={(e) => {
        const n = Math.round(Number(e.target.value));
        if (n >= 1 && n <= 3650 && n !== value) onCommit(n);
        else e.target.value = String(value);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        e.currentTarget.blur();
      }}
    />
  );
}

const ZONES: [string, string[]][] = (() => {
  const groups = new Map<string, string[]>();
  for (const z of Intl.supportedValuesOf?.('timeZone') ?? []) {
    const region = z.includes('/') ? z.split('/')[0] : 'Other';
    groups.set(region, [...(groups.get(region) ?? []), z]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
})();

function ZoneSelect({ value, onChange }: { value?: string; onChange: (zone?: string) => void }) {
  return (
    <div className="tracker-settings">
      <label>
        It shows
        <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">Choose a city…</option>
          {ZONES.map(([region, zones]) => (
            <optgroup key={region} label={region}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {zoneCity(z)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
    </div>
  );
}
