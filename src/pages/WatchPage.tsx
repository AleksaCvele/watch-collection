import { ReactNode, useMemo, useState } from 'react';
import { AccuracyCard } from '../components/AccuracyCard';
import { CheckRow, Icon, MoonIcon, PowerBar, applyCheck } from '../components/common';
import { PhotoGallery } from '../components/PhotoGallery';
import { TrackerList } from '../components/TrackerList';
import { canMeasure } from '../lib/accuracy';
import { actions } from '../lib/actions';
import { checksFor } from '../lib/checks';
import { functionDef, functionsOf } from '../lib/functions';
import { navigate, toast, useNow } from '../lib/hooks';
import { WatchState, awayMinutes, handsInstant, simulate } from '../lib/simulate';
import {
  DAY,
  WEEKDAYS_SHORT,
  addDays,
  addYears,
  fmtDate,
  formatDuration,
  isoDay,
  moonAge,
  parseDay,
  relDays,
  relTime,
  startOfDay,
  zoneCity,
  zoneOffset,
} from '../lib/time';
import { deleteWatch, saveWatch } from '../store';
import { ViewName, WatchViewer } from '../three/WatchViewer';
import {
  BEZELS,
  CASE_MATERIALS,
  CASE_SHAPES,
  MOVEMENTS,
  STRAPS,
  Watch,
  displayName,
  isMechanical,
} from '../types';

const labelOf = <T extends string>(list: { value: T; label: string }[], v: T) => list.find((x) => x.value === v)?.label ?? v;
const hms = (d: Date) => d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function WatchPage({ id, watches, now }: { id: string; watches: Watch[]; now: Date }) {
  const w = watches.find((x) => x.id === id);
  const state = useMemo(() => (w ? simulate(w, now) : null), [w, now]);
  const items = useMemo(() => (w && state ? checksFor(w, now, state) : []), [w, now, state]);
  const [tab, setTab] = useState<'model' | 'photos'>('model');
  const [spin, setSpin] = useState(true);
  const [view, setView] = useState<ViewName | undefined>();
  const [strap, setStrap] = useState(true);
  const [resetKey, setResetKey] = useState(0);

  if (!w || !state) {
    return (
      <div className="page">
        <p className="muted">This watch isn’t in the collection.</p>
        <a className="btn" href="#/">
          Back to the collection
        </a>
      </div>
    );
  }

  const remove = async () => {
    if (!confirm(`Delete ${displayName(w)} and its photos? This can’t be undone.`)) return;
    await deleteWatch(w.id);
    navigate('/');
    toast(`${displayName(w)} deleted`);
  };
  const pickView = (v: ViewName) => {
    setSpin(false);
    setView(v);
  };

  return (
    <div className="page detail">
      <div className="crumbs">
        <a href="#/">
          <Icon name="back" size={16} /> Collection
        </a>
        <div className="crumb-actions">
          <a className="btn btn-ghost" href={`#/watch/${w.id}/edit`}>
            <Icon name="edit" size={16} /> Edit
          </a>
          <button className="btn btn-ghost btn-danger" onClick={remove}>
            <Icon name="trash" size={16} /> Delete
          </button>
        </div>
      </div>

      <div className="detail-grid">
        <section className="stage">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'model'} className={tab === 'model' ? 'on' : ''} onClick={() => setTab('model')}>
              <Icon name="cube" size={16} /> 3D model
            </button>
            <button role="tab" aria-selected={tab === 'photos'} className={tab === 'photos' ? 'on' : ''} onClick={() => setTab('photos')}>
              <Icon name="camera" size={16} /> Photos{w.photoIds.length ? ` (${w.photoIds.length})` : ''}
            </button>
          </div>
          {tab === 'model' ? (
            <div className="viewer">
              <WatchViewer
                watch={w}
                state={state}
                spin={spin}
                view={view}
                showStrap={strap}
                resetKey={resetKey}
                onInteract={() => {
                  setSpin(false);
                  setView(undefined);
                }}
              />
              <div className="viewer-controls">
                <button className={`chip ${spin ? 'on' : ''}`} onClick={() => (setSpin(!spin), setView(undefined))} title="Spin">
                  <Icon name={spin ? 'pause' : 'rotate'} size={15} /> {spin ? 'Pause' : 'Spin'}
                </button>
                <button className={`chip ${view === 'front' ? 'on' : ''}`} onClick={() => pickView('front')}>
                  Front
                </button>
                <button className={`chip ${view === 'side' ? 'on' : ''}`} onClick={() => pickView('side')}>
                  Side
                </button>
                <button className={`chip ${view === 'back' ? 'on' : ''}`} onClick={() => pickView('back')}>
                  Back
                </button>
                <button className={`chip ${strap ? 'on' : ''}`} onClick={() => setStrap(!strap)}>
                  <Icon name="strap" size={15} /> Strap
                </button>
                <button className="chip" onClick={() => setResetKey((k) => k + 1)} title="Reset the camera">
                  Reset
                </button>
              </div>
              <div className="viewer-hint">Drag to turn · scroll or pinch to zoom · the hands show what your watch shows</div>
            </div>
          ) : (
            <div className="photos-pane">
              <PhotoGallery watch={w} onChange={saveWatch} />
            </div>
          )}
        </section>

        <aside className="info">
          <div className="eyebrow">{w.brand || 'Unbranded'}</div>
          <h1 className="title">{w.model || 'Untitled'}</h1>
          <div className="sub">
            {[w.nickname && `“${w.nickname}”`, w.reference && `Ref. ${w.reference}`, w.year].filter(Boolean).join(' · ') || ' '}
          </div>
          <StatusCard w={w} state={state} now={now} />
          {items.length > 0 ? (
            <div className="check-list">
              {items.map((it) => (
                <CheckRow key={it.id} item={it} watch={w} />
              ))}
            </div>
          ) : (
            <div className="all-good">
              <Icon name="check" /> Running, set and on schedule.
            </div>
          )}
        </aside>
      </div>

      <section className="tracking">
        <div className="spec">
          <h3>Trackers for this watch</h3>
          <TrackerList watch={w} state={state} now={now} onChange={saveWatch} />
        </div>
        {canMeasure(w) && <AccuracyCard watch={w} running={state.running} />}
      </section>

      <Specs w={w} now={now} />
    </div>
  );
}

function StatusCard({ w, state, now }: { w: Watch; state: WatchState; now: Date }) {
  const live = useNow(1000);
  const mech = isMechanical(w.movement);
  const shown = handsInstant(state, live.getTime());
  const actualMoon = moonAge(live);

  const dateText = (date?: number, weekday?: number) => {
    if (state.calendar === 'none' || date === undefined) return null;
    return state.calendar === 'day-date' && weekday !== undefined ? `${WEEKDAYS_SHORT[weekday]} ${date}` : `Date ${date}`;
  };
  const shownDate = dateText(state.displayedDate, state.displayedWeekday);
  const realDate = dateText(live.getDate(), live.getDay());
  const timeOff = Math.abs(shown.getTime() - live.getTime()) >= 30_000;
  const dateOff = shownDate !== realDate;
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  const clock = (min: number) => `${two(min / 60)}:${two(min % 60)}`;
  const shownAway = awayMinutes(state, live.getTime());
  const realAway = w.awayZone && shownAway !== undefined ? awayMinutes({ ...state, running: true, driftMs: 0, awayOffsetMin: zoneOffset(w.awayZone, live) }, live.getTime()) : undefined;
  const awayOff = shownAway !== undefined && realAway !== undefined && Math.abs(shownAway - realAway) >= 1;

  let headline = 'Running';
  let tone = 'ok';
  if (state.autoSync) headline = 'Sets itself automatically';
  else if (!state.running) {
    headline = 'Stopped';
    tone = 'bad';
  }

  return (
    <div className="status-card">
      <div className="status-head">
        <span className={`dot dot-${tone}`} />
        <strong>{headline}</strong>
        {mech && state.powerLeftMs !== undefined && (
          <span className="muted">
            {state.running
              ? `${formatDuration(state.powerLeftMs)} of ${w.powerReserveHours} h reserve left`
              : `ran down ${relTime(state.stoppedAt!, now)}`}
          </span>
        )}
        {w.movement === 'quartz' && w.batteryAt && <span className="muted">battery fitted {fmtDate(parseDay(w.batteryAt))}</span>}
      </div>
      {mech && <PowerBar fraction={state.powerFraction ?? 0} running={state.running} big />}

      <div className="compare">
        <div className={timeOff || dateOff ? 'compare-off' : ''}>
          <span className="compare-label">Your watch shows</span>
          <span className={`compare-time ${timeOff ? 'off' : ''}`}>{hms(shown)}</span>
          <span className="compare-date">
            {shownDate && <span className={dateOff ? 'off' : ''}>{shownDate}</span>}
            {state.displayedMoonAge !== undefined && (
              <span className="compare-moon">
                <MoonIcon age={state.displayedMoonAge} size={16} /> {state.displayedMoonAge.toFixed(1)} d
              </span>
            )}
            {shownAway !== undefined && (
              <span className={awayOff ? 'off' : ''}>
                {zoneCity(w.awayZone!)} {clock(shownAway)}
              </span>
            )}
          </span>
        </div>
        <div>
          <span className="compare-label">Actual</span>
          <span className="compare-time">{hms(live)}</span>
          <span className="compare-date">
            {realDate && <span>{realDate}</span>}
            {state.displayedMoonAge !== undefined && (
              <span className="compare-moon">
                <MoonIcon age={actualMoon} size={16} /> {actualMoon.toFixed(1)} d
              </span>
            )}
            {realAway !== undefined && (
              <span>
                {zoneCity(w.awayZone!)} {clock(realAway)}
              </span>
            )}
          </span>
        </div>
      </div>

      <div className="quick-actions">
        <button className="btn btn-small" onClick={() => applyCheck(w, 'Wearing it today', actions.wearToday)}>
          <Icon name="wrist" size={15} /> Wearing it today
        </button>
        {mech && state.running && (
          <button className="btn btn-small" onClick={() => applyCheck(w, 'Wound', actions.wound)}>
            <Icon name="bolt" size={15} /> Wound
          </button>
        )}
        {!state.autoSync && (
          <button className="btn btn-small" onClick={() => applyCheck(w, mech && !state.running ? 'Wound & set' : 'Set to the right time', actions.setAll)}>
            <Icon name="clock" size={15} /> {mech && !state.running ? 'Wound & set' : 'I set it'}
          </button>
        )}
      </div>
    </div>
  );
}

function Spec({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="spec">
      <h3>{title}</h3>
      <dl>{children}</dl>
    </div>
  );
}

function Row({ k, v }: { k: string; v: ReactNode }) {
  if (v === undefined || v === null || v === '' || v === false) return null;
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  );
}

function Specs({ w, now }: { w: Watch; now: Date }) {
  const a = w.appearance;
  const mech = isMechanical(w.movement);
  const functions = [...functionsOf(w)].map(functionDef).filter((f) => !f.implied && f.id !== 'seconds' && f.id !== 'radio-controlled');
  const serviceDue = w.servicedAt ? addYears(parseDay(w.servicedAt), w.serviceIntervalYears) : undefined;
  const batteryDue = w.batteryAt ? addYears(parseDay(w.batteryAt), w.batteryLifeYears) : undefined;
  const last = w.wearLog[w.wearLog.length - 1];
  const since30 = w.wearLog.filter((d) => parseDay(d).getTime() > now.getTime() - 30 * DAY).length;

  return (
    <section className="specs">
      <Spec title="Movement">
        <Row k="Type" v={labelOf(MOVEMENTS, w.movement)} />
        <Row k="Calibre" v={w.caliber} />
        <Row k="Power reserve" v={mech && `${w.powerReserveHours} h`} />
        <Row k="Accuracy" v={w.rateSecPerDay ? `${w.rateSecPerDay > 0 ? '+' : ''}${w.rateSecPerDay} s/day` : 'Not measured'} />
        <Row k="Time sync" v={functionsOf(w).has('radio-controlled') || w.movement === 'smart' ? 'Automatic (radio / GPS / phone)' : 'Set by hand'} />
        <Row k="Functions" v={functions.length ? functions.map((f) => f.label).join(', ') : 'Time only'} />
      </Spec>
      <Spec title="Case & strap">
        <Row k="Size" v={`${a.caseSize} mm, ${labelOf(CASE_SHAPES, a.caseShape).toLowerCase()}`} />
        <Row k="Material" v={labelOf(CASE_MATERIALS, a.caseMaterial)} />
        <Row k="Bezel" v={a.caseShape === 'round' ? labelOf(BEZELS, a.bezel) : 'Fixed'} />
        <Row k="Water resistance" v={w.waterResistanceM && `${w.waterResistanceM} m`} />
        <Row k="Strap" v={labelOf(STRAPS, a.strap)} />
        <Row k="Bought" v={w.purchaseDate && fmtDate(parseDay(w.purchaseDate))} />
        <Row k="Price" v={w.purchasePrice} />
      </Spec>
      <Spec title="Care">
        <Row k="Last set" v={w.timeSetAt && fmtDate(new Date(w.timeSetAt))} />
        <Row k="Serviced" v={w.servicedAt ? fmtDate(parseDay(w.servicedAt)) : 'Not recorded'} />
        <Row k="Next service" v={serviceDue && `${fmtDate(serviceDue)} (${relDays(serviceDue, now)})`} />
        <Row k="Battery" v={w.movement === 'quartz' && (w.batteryAt ? fmtDate(parseDay(w.batteryAt)) : 'Not recorded')} />
        <Row k="Battery due" v={w.movement === 'quartz' && batteryDue && `${fmtDate(batteryDue)} (${relDays(batteryDue, now)})`} />
        {w.customChecks.map((c) => (
          <Row key={c.id} k={c.label} v={c.lastDone ? `${fmtDate(parseDay(c.lastDone))}, every ${c.intervalDays} d` : `every ${c.intervalDays} d`} />
        ))}
      </Spec>
      <div className="spec">
        <h3>Wrist time</h3>
        <WearGrid log={w.wearLog} now={now} />
        <p className="muted small">
          {w.wearLog.length ? `Worn ${w.wearLog.length} time${w.wearLog.length === 1 ? '' : 's'} · ${since30} in the last 30 days · last ${relDays(parseDay(last), now)}` : 'No wears logged yet.'}
        </p>
      </div>
      {w.notes && (
        <div className="spec spec-notes">
          <h3>Notes</h3>
          <p>{w.notes}</p>
        </div>
      )}
    </section>
  );
}

/** 12 weeks of wear, GitHub style. */
function WearGrid({ log, now }: { log: string[]; now: Date }) {
  const worn = new Set(log);
  const end = startOfDay(now);
  // Monday of the current week, eleven weeks back; columns are weeks, rows Monday → Sunday.
  const start = addDays(end, -((end.getDay() + 6) % 7) - 77);
  const days: { key: string; on: boolean; future: boolean }[] = [];
  for (let d = start; days.length < 7 * 12; d = addDays(d, 1)) {
    days.push({ key: isoDay(d), on: worn.has(isoDay(d)), future: d > end });
  }
  return (
    <div className="wear-grid" aria-label="Wear calendar, last 12 weeks">
      {days.map((d) => (
        <span key={d.key} className={`wear ${d.on ? 'on' : ''} ${d.future ? 'future' : ''}`} title={d.key} />
      ))}
    </div>
  );
}
