import { ReactNode, useMemo, useState } from 'react';
import { FunctionPicker } from '../components/FunctionPicker';
import { Icon, Segmented, Swatches } from '../components/common';
import { PhotoGallery } from '../components/PhotoGallery';
import { TrackerList } from '../components/TrackerList';
import { calendarOf, hasFunction, toggleFunction } from '../lib/functions';
import { navigate, toast, useNow } from '../lib/hooks';
import { fromLocalInput, isoDay, toLocalInput } from '../lib/time';
import { simulate } from '../lib/simulate';
import { suggestedService } from '../lib/trackers';
import { saveWatch } from '../store';
import { WatchViewer } from '../three/WatchViewer';
import {
  Appearance,
  BEZELS,
  CASE_MATERIALS,
  CASE_SHAPES,
  CustomCheck,
  DIAL_FINISHES,
  HAND_STYLES,
  INDEX_STYLES,
  MOVEMENTS,
  STRAPS,
  Watch,
  createWatch,
  displayName,
  isMechanical,
  newId,
} from '../types';

const DIAL_COLORS = ['#111317', '#1c2b45', '#1f4f8a', '#2f5d4a', '#4b5a3a', '#5b1f2a', '#6d6f73', '#c9cdd2', '#dcd8cf', '#efe6d2', '#f4f2ee', '#e7b7a0'];
const BEZEL_COLORS = ['#121418', '#1d3b7a', '#1f5a3c', '#9b1b1f', '#5a5d63', '#d9d6cf'];
const ACCENTS = ['#d8462e', '#c8102e', '#e0a526', '#d4a017', '#1e3a7a', '#3f8f5f', '#e3e5e8'];
const LUMES = ['#e6f0cf', '#f1efe6', '#bfe6ff', '#f3d9a4'];
const STRAP_COLORS = ['#15130f', '#3a2618', '#4a2a17', '#7a4a26', '#17181b', '#1f2f4f', '#5b5f45', '#6b1d24', '#c9c3b6'];

const SUGGESTED_CHECKS: Omit<CustomCheck, 'id'>[] = [
  { label: 'Clean the bracelet', intervalDays: 30 },
  { label: 'Check for magnetism', intervalDays: 180 },
  { label: 'Swap the strap', intervalDays: 90 },
];

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="form-section">
      <header>
        <h2>{title}</h2>
        {hint && <p>{hint}</p>}
      </header>
      <div className="form-grid">{children}</div>
    </section>
  );
}

function Field({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`field ${wide ? 'wide' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

function Group({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={`field ${wide ? 'wide' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

function Moment({ label, hint, value, onChange }: { label: string; hint?: string; value?: string; onChange: (v?: string) => void }) {
  return (
    <Group label={label} hint={hint}>
      <div className="inline">
        <input type="datetime-local" value={toLocalInput(value)} onChange={(e) => onChange(fromLocalInput(e.target.value))} aria-label={label} />
        <button type="button" className="btn btn-small" onClick={() => onChange(new Date().toISOString())}>
          Now
        </button>
      </div>
    </Group>
  );
}

function Day({ label, hint, value, onChange }: { label: string; hint?: string; value?: string; onChange: (v?: string) => void }) {
  return (
    <Group label={label} hint={hint}>
      <div className="inline">
        <input type="date" value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} aria-label={label} />
        <button type="button" className="btn btn-small" onClick={() => onChange(isoDay(new Date()))}>
          Today
        </button>
      </div>
    </Group>
  );
}


export function EditorPage({ id, watches }: { id?: string; watches: Watch[] }) {
  const existing = id ? watches.find((w) => w.id === id) : undefined;
  const [draft, setDraft] = useState<Watch>(() => (existing ? structuredClone(existing) : createWatch()));
  const [saving, setSaving] = useState(false);
  const now = useNow(30_000);
  const state = useMemo(() => simulate(draft, now), [draft, now]);

  if (id && !existing) {
    return (
      <div className="page">
        <p className="muted">This watch isn’t in the collection.</p>
        <a className="btn" href="#/">
          Back to the collection
        </a>
      </div>
    );
  }

  const set = (patch: Partial<Watch>) => setDraft((d) => ({ ...d, ...patch }));
  const setA = (patch: Partial<Appearance>) => setDraft((d) => ({ ...d, appearance: { ...d.appearance, ...patch } }));
  const a = draft.appearance;
  const mech = isMechanical(draft.movement);
  const roundCase = a.caseShape === 'round';
  const service = suggestedService(draft);

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSaving(true);
    await saveWatch(draft);
    toast(`${displayName(draft)} saved`);
    navigate(`/watch/${draft.id}`);
  };

  const updateCheck = (cid: string, patch: Partial<CustomCheck>) =>
    set({ customChecks: draft.customChecks.map((c) => (c.id === cid ? { ...c, ...patch } : c)) });

  return (
    <div className="page editor">
      <div className="crumbs">
        <a href={existing ? `#/watch/${existing.id}` : '#/'}>
          <Icon name="back" size={16} /> {existing ? displayName(existing) : 'Collection'}
        </a>
      </div>
      <h1 className="editor-title">{existing ? 'Edit watch' : 'Add a watch'}</h1>

      <div className="editor-grid">
        <form className="editor-form" onSubmit={save}>
          <Section title="The watch">
            <Field label="Brand">
              <input value={draft.brand} onChange={(e) => set({ brand: e.target.value })} placeholder="e.g. the name on the dial" autoFocus={!existing} />
            </Field>
            <Field label="Model">
              <input value={draft.model} onChange={(e) => set({ model: e.target.value })} placeholder="Model name" />
            </Field>
            <Field label="Reference">
              <input value={draft.reference} onChange={(e) => set({ reference: e.target.value })} />
            </Field>
            <Field label="Nickname">
              <input value={draft.nickname} onChange={(e) => set({ nickname: e.target.value })} />
            </Field>
            <Field label="Year">
              <input value={draft.year} onChange={(e) => set({ year: e.target.value })} inputMode="numeric" />
            </Field>
            <Field label="Calibre">
              <input value={draft.caliber} onChange={(e) => set({ caliber: e.target.value })} />
            </Field>
          </Section>

          <Section title="Movement & functions" hint="Tick what the watch can do. This decides what the app keeps an eye on.">
            <Group label="Movement" wide>
              <Segmented label="Movement" value={draft.movement} options={MOVEMENTS} onChange={(movement) => set({ movement })} />
            </Group>
            {mech && (
              <Field label="Power reserve (hours)" hint="How long it runs off the wrist once fully wound.">
                <input type="number" min={1} max={2000} value={draft.powerReserveHours} onChange={(e) => set({ powerReserveHours: Number(e.target.value) || 0 })} />
              </Field>
            )}
            <Field label="Accuracy (s/day)" hint="+ if it runs fast, − if slow. 0 if you don’t know.">
              <input type="number" step={0.5} value={draft.rateSecPerDay} onChange={(e) => set({ rateSecPerDay: Number(e.target.value) || 0 })} />
            </Field>
            <Field label="Water resistance (m)" hint="From 100 m up you get a yearly pressure-test reminder.">
              <input
                type="number"
                min={0}
                max={12000}
                step={10}
                value={draft.waterResistanceM ?? ''}
                onChange={(e) => set({ waterResistanceM: Number(e.target.value) || undefined })}
              />
            </Field>
            <Group label="Functions" wide>
              <FunctionPicker watch={draft} onToggle={(id) => setDraft((d) => ({ ...d, functions: toggleFunction(d.functions, id) }))} />
            </Group>
          </Section>

          <Section title="Trackers" hint="Set up from the movement and functions above. Switch off any you don’t want.">
            <div className="wide">
              <TrackerList watch={draft} state={state} now={now} onChange={setDraft} />
            </div>
          </Section>

          <Section title="How it looks" hint="Shapes the 3D model. Watch the preview change as you go.">
            <Group label="Case shape">
              <Segmented label="Case shape" value={a.caseShape} options={CASE_SHAPES} onChange={(caseShape) => setA({ caseShape })} />
            </Group>
            <Field label={`Case size: ${a.caseSize} mm`}>
              <input type="range" min={30} max={48} step={0.5} value={a.caseSize} onChange={(e) => setA({ caseSize: Number(e.target.value) })} />
            </Field>
            <Group label="Case material" wide>
              <Segmented label="Case material" value={a.caseMaterial} options={CASE_MATERIALS} onChange={(caseMaterial) => setA({ caseMaterial })} />
            </Group>
            {roundCase && (
              <Group label="Bezel" wide>
                <Segmented label="Bezel" value={a.bezel} options={BEZELS} onChange={(bezel) => setA({ bezel })} />
              </Group>
            )}
            {roundCase && (a.bezel === 'diver' || a.bezel === 'gmt' || a.bezel === 'tachymeter') && (
              <Group label={a.bezel === 'gmt' ? 'Bezel colours (day / night)' : 'Bezel colour'} wide>
                <Swatches label="Bezel colour" value={a.bezelColor} presets={BEZEL_COLORS} onChange={(bezelColor) => setA({ bezelColor })} />
                {a.bezel === 'gmt' && <Swatches label="Second bezel colour" value={a.bezelColor2} presets={BEZEL_COLORS} onChange={(bezelColor2) => setA({ bezelColor2 })} />}
              </Group>
            )}
            <Group label="Dial colour" wide>
              <Swatches label="Dial colour" value={a.dialColor} presets={DIAL_COLORS} onChange={(dialColor) => setA({ dialColor })} />
            </Group>
            <Group label="Dial finish">
              <Segmented label="Dial finish" value={a.dialFinish} options={DIAL_FINISHES} onChange={(dialFinish) => setA({ dialFinish })} />
            </Group>
            <Group label="Hour markers">
              <Segmented label="Hour markers" value={a.indexStyle} options={INDEX_STYLES} onChange={(indexStyle) => setA({ indexStyle })} />
            </Group>
            <Group label="Hands">
              <Segmented label="Hands" value={a.handStyle} options={HAND_STYLES} onChange={(handStyle) => setA({ handStyle })} />
            </Group>
            <Group label="Seconds / GMT hand">
              <Swatches label="Accent colour" value={a.accentColor} presets={ACCENTS} onChange={(accentColor) => setA({ accentColor })} />
            </Group>
            <Group label="Lume">
              <Swatches label="Lume colour" value={a.lumeColor} presets={LUMES} onChange={(lumeColor) => setA({ lumeColor })} />
            </Group>
            <Group label="Strap">
              <Segmented label="Strap" value={a.strap} options={STRAPS} onChange={(strap) => setA({ strap })} />
            </Group>
            {a.strap !== 'bracelet' && (
              <Group label="Strap colour" wide>
                <Swatches label="Strap colour" value={a.strapColor} presets={STRAP_COLORS} onChange={(strapColor) => setA({ strapColor })} />
              </Group>
            )}
          </Section>

          <Section title="Photos">
            <div className="wide">
              <PhotoGallery watch={draft} onChange={(w) => setDraft(w)} />
            </div>
          </Section>

          <Section
            title="Tracking"
            hint="When you last did each of these. The quick buttons on the watch page fill them in for you, so you rarely need to touch this."
          >
            <Moment label="Time last set" value={draft.timeSetAt} onChange={(timeSetAt) => set({ timeSetAt })} />
            {calendarOf(draft) !== 'none' && <Moment label="Date last set" value={draft.dateSetAt} onChange={(dateSetAt) => set({ dateSetAt })} />}
            {mech && <Moment label="Last worn or wound" hint="A full wind is assumed." value={draft.woundAt} onChange={(woundAt) => set({ woundAt })} />}
            {hasFunction(draft, 'moonphase', 'precision-moonphase') && (
              <Moment label="Moonphase last set" value={draft.moonSetAt} onChange={(moonSetAt) => set({ moonSetAt })} />
            )}
            {draft.awayZone && hasFunction(draft, 'gmt', 'world-time') && (
              <Moment label="Second time zone last set" value={draft.awaySetAt} onChange={(awaySetAt) => set({ awaySetAt })} />
            )}
          </Section>

          <Section title="Care">
            <Day label="Last service" value={draft.servicedAt} onChange={(servicedAt) => set({ servicedAt })} />
            <Field label="Service every (years)">
              <input type="number" min={0} max={20} step={0.5} value={draft.serviceIntervalYears} onChange={(e) => set({ serviceIntervalYears: Number(e.target.value) || 0 })} />
            </Field>
            {service && draft.serviceIntervalYears > service.years && (
              <p className="field-hint wide service-tip">
                A {service.because} has more to look after, so about every {service.years} years is common. Your maker’s advice comes first.{' '}
                <button type="button" className="link" onClick={() => set({ serviceIntervalYears: service.years })}>
                  Use {service.years} years
                </button>
              </p>
            )}
            {draft.movement === 'quartz' && (
              <>
                <Day label="Battery fitted" value={draft.batteryAt} onChange={(batteryAt) => set({ batteryAt })} />
                <Field label="Battery life (years)">
                  <input type="number" min={0.5} max={15} step={0.5} value={draft.batteryLifeYears} onChange={(e) => set({ batteryLifeYears: Number(e.target.value) || 0 })} />
                </Field>
              </>
            )}
            <Group label="Your own reminders" hint="Anything else that repeats: cleaning, strap swaps…" wide>
              <div className="custom-checks">
                {draft.customChecks.map((c) => (
                  <div key={c.id} className="custom-check">
                    <input value={c.label} onChange={(e) => updateCheck(c.id, { label: e.target.value })} placeholder="What" aria-label="Reminder" />
                    <span className="muted">every</span>
                    <input type="number" min={1} value={c.intervalDays} onChange={(e) => updateCheck(c.id, { intervalDays: Number(e.target.value) || 1 })} aria-label="Interval in days" className="num" />
                    <span className="muted">days · last</span>
                    <input type="date" value={c.lastDone ?? ''} onChange={(e) => updateCheck(c.id, { lastDone: e.target.value || undefined })} aria-label="Last done" />
                    <button type="button" className="icon-btn" aria-label="Remove reminder" onClick={() => set({ customChecks: draft.customChecks.filter((x) => x.id !== c.id) })}>
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                ))}
                <div className="suggestions">
                  {SUGGESTED_CHECKS.filter((s) => !draft.customChecks.some((c) => c.label === s.label)).map((s) => (
                    <button type="button" key={s.label} className="chip" onClick={() => set({ customChecks: [...draft.customChecks, { ...s, id: newId() }] })}>
                      <Icon name="plus" size={14} /> {s.label}
                    </button>
                  ))}
                  <button type="button" className="chip" onClick={() => set({ customChecks: [...draft.customChecks, { id: newId(), label: '', intervalDays: 30 }] })}>
                    <Icon name="plus" size={14} /> Custom
                  </button>
                </div>
              </div>
            </Group>
          </Section>

          <Section title="Ownership & notes">
            <Day label="Bought" value={draft.purchaseDate} onChange={(purchaseDate) => set({ purchaseDate })} />
            <Field label="Price">
              <input value={draft.purchasePrice} onChange={(e) => set({ purchasePrice: e.target.value })} placeholder="e.g. €1,250" />
            </Field>
            <Field label="Notes" wide>
              <textarea rows={4} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Story, papers, box, strap sizes…" />
            </Field>
          </Section>

          <div className="form-actions">
            <a className="btn btn-ghost" href={existing ? `#/watch/${existing.id}` : '#/'}>
              Cancel
            </a>
            <button className="btn btn-primary" type="submit" disabled={saving}>
              <Icon name="check" /> {existing ? 'Save changes' : 'Add to collection'}
            </button>
          </div>
        </form>

        <aside className="editor-preview">
          <div className="preview-sticky">
            <div className="viewer viewer-preview">
              <WatchViewer watch={draft} state={state} />
            </div>
            <p className="muted small center">Live preview · drag to turn</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
