import { useRef, useState } from 'react';
import { MIN_SPAN, addReading, currentReadings, measuredRate, readTap } from '../lib/accuracy';
import { toast } from '../lib/hooks';
import { DAY, MIN, fmtDateTime, formatOffset } from '../lib/time';
import { saveWatch } from '../store';
import { RateReading, Watch, displayName } from '../types';
import { Icon } from './common';

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;
const offsetText = (ms: number) => (Math.abs(ms) < 500 ? 'spot on' : `${formatOffset(ms)} ${ms > 0 ? 'fast' : 'slow'}`);

/** Works out the watch's rate from two or more taps as its seconds hand passes 12. */
export function AccuracyCard({ watch: w, running }: { watch: Watch; running: boolean }) {
  const [pending, setPending] = useState<{ shows: Date; reading: RateReading } | null>(null);
  // the press counts, not the release, so the reading isn't late by the length of a click
  const pressedAt = useRef<number | null>(null);

  const readings = currentReadings(w);
  const first = readings[0];
  const rate = measuredRate(readings);

  const tap = () => {
    setPending(readTap(w, new Date(pressedAt.current ?? Date.now())));
    pressedAt.current = null;
  };
  const nudge = (minutes: number) =>
    setPending((p) => p && { shows: new Date(p.shows.getTime() + minutes * MIN), reading: { ...p.reading, offsetMs: p.reading.offsetMs + minutes * MIN } });
  const save = async () => {
    if (!pending) return;
    const next = addReading(w, pending.reading);
    setPending(null);
    await saveWatch(next);
    const measured = measuredRate(next.readings);
    toast(`${displayName(w)}: ${measured ? `${signed(measured.secPerDay)} s/day measured` : 'reading saved'}`, () => void saveWatch(w));
  };

  return (
    <div className="spec accuracy">
      <h3>Accuracy</h3>
      {rate ? (
        <p className="accuracy-rate">
          {signed(rate.secPerDay)} <span>s/day</span>
          <small>measured over {rate.days.toFixed(1)} days</small>
        </p>
      ) : (
        <p className="muted small">
          {first
            ? `First reading ${fmtDateTime(new Date(first.at))}: ${offsetText(first.offsetMs)}. Take the next one after ${fmtDateTime(new Date(new Date(first.at).getTime() + DAY))} and you'll have its rate.`
            : 'Press the button at the moment the seconds hand passes 12. Do it again a day or more later and the app works out how many seconds a day it gains or loses.'}
        </p>
      )}

      {pending ? (
        <div className="accuracy-confirm">
          <span className="muted small">Your watch read</span>
          <div className="accuracy-minute">
            <button type="button" className="icon-btn" onClick={() => nudge(-1)} aria-label="One minute earlier">
              <Icon name="back" size={16} />
            </button>
            <strong>{pending.shows.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</strong>
            <button type="button" className="icon-btn" onClick={() => nudge(1)} aria-label="One minute later">
              <Icon name="next" size={16} />
            </button>
          </div>
          <span className="muted small">{offsetText(pending.reading.offsetMs)}</span>
          <div className="accuracy-buttons">
            <button className="btn btn-small btn-primary" onClick={save}>
              <Icon name="check" size={15} /> Save reading
            </button>
            <button className="btn btn-small btn-ghost" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          className="btn accuracy-tap"
          disabled={!running}
          onPointerDown={() => (pressedAt.current = Date.now())}
          onPointerLeave={() => (pressedAt.current = null)}
          onClick={tap}
        >
          <Icon name="stopwatch" size={18} /> {running ? 'Seconds hand is at 12' : 'Wind it first'}
        </button>
      )}

      {readings.length > 0 && !pending && (
        <>
          <ul className="readings">
            {readings
              .slice(-4)
              .reverse()
              .map((r) => (
                <li key={r.at}>
                  <span>{fmtDateTime(new Date(r.at))}</span>
                  <span>{offsetText(r.offsetMs)}</span>
                </li>
              ))}
          </ul>
          {readings.length > 1 && !rate && <p className="muted small">Readings less than {MIN_SPAN / DAY * 24} hours apart are too close to give a reliable rate.</p>}
          <button className="link small" onClick={() => void saveWatch({ ...w, readings: [] })}>
            Start over
          </button>
        </>
      )}
    </div>
  );
}
