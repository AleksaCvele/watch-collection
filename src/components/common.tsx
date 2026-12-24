import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { WatchState, simulate } from '../lib/simulate';
import { CheckItem, Severity } from '../lib/trackers';
import { dismissToast, toast, useInstall, useToasts } from '../lib/hooks';
import { saveWatch, usePhotoUrl } from '../store';
import { drawMoon } from '../three/dial';
import { dialThumbnail } from '../three/thumbnail';
import { Watch, displayName } from '../types';

// --- Icons --------------------------------------------------------------------

const ICONS: Record<string, ReactNode> = {
  plus: <path d="M12 5v14M5 12h14" />,
  back: <path d="M15 18l-6-6 6-6" />,
  next: <path d="M9 18l6-6-6-6" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  star: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
  upload: <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />,
  download: <path d="M12 4v12M7 11l5 5 5-5M5 20h14" />,
  rotate: <path d="M20 12a8 8 0 11-2.3-5.6M20 4v5h-5" />,
  pause: <path d="M8 5v14M16 5v14" />,
  strap: <path d="M8 3h8v5H8zM8 16h8v5H8zM7 8h10v8H7z" />,
  check: <path d="M5 12l5 5L20 7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  calendar: <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />,
  clock: <path d="M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2" />,
  camera: <path d="M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 100-7 3.5 3.5 0 000 7z" />,
  cube: <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5" />,
  wrist: <path d="M9 3h6l1 4H8zM8 17h8l-1 4H9zM12 16a4 4 0 100-8 4 4 0 000 8z" />,
  bolt: <path d="M13 3L5 14h6l-1 7 8-11h-6z" />,
  moon: <path d="M20 14.5A8 8 0 119.5 4a6.5 6.5 0 0010.5 10.5z" />,
  globe: <path d="M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c3.5 3.5 3.5 14.5 0 18M12 3c-3.5 3.5-3.5 14.5 0 18" />,
  sun: <path d="M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2.5M12 19.5V22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2 12h2.5M19.5 12H22M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />,
  signal: <path d="M4.5 10.5a11 11 0 0115 0M7.5 14a6.5 6.5 0 019 0M12 18h.01" />,
  stopwatch: <path d="M12 21a7.5 7.5 0 100-15 7.5 7.5 0 000 15zM12 10v3.5M9.5 2.5h5M12 2.5V6M18 7l1.3-1.3" />,
  bell: <path d="M6 16v-5a6 6 0 0112 0v5l1.5 2h-15zM10 21h4" />,
  drop: <path d="M12 3s6.5 7 6.5 11.5a6.5 6.5 0 01-13 0C5.5 10 12 3 12 3z" />,
  gear: <path d="M12 15a3 3 0 100-6 3 3 0 000 6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />,
  battery: <path d="M3 8h15v8H3zM21 11v2M6.5 11v2M10 11v2" />,
  gauge: <path d="M4.2 17a9 9 0 1115.6 0M12 15l3.5-4.5" />,
  share: <path d="M12 3v12M8 7l4-4 4 4M7 11H5v10h14V11h-2" />,
};

export function Icon({ name, size = 18 }: { name: keyof typeof ICONS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

// --- Small display pieces --------------------------------------------------------

export function StatusPill({ tone, label }: { tone: 'ok' | Severity; label: string }) {
  return (
    <span className={`pill pill-${tone}`}>
      <span className="pill-dot" />
      {label}
    </span>
  );
}

export function PowerBar({ fraction, running, big }: { fraction: number; running: boolean; big?: boolean }) {
  const pct = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  const tone = !running ? 'bad' : pct < 25 ? 'warn' : 'ok';
  return (
    <div className={`power ${big ? 'power-big' : ''}`} title={running ? `${pct}% power reserve` : 'Stopped'} aria-label={`Power reserve ${pct}%`}>
      <div className={`power-fill power-${tone}`} style={{ width: `${Math.max(pct, running ? 3 : 0)}%` }} />
    </div>
  );
}

export function DialThumb({ watch, state, size = 360 }: { watch: Watch; state?: WatchState; size?: number }) {
  const s = useMemo(() => state ?? simulate(watch, new Date()), [state, watch]);
  const src = useMemo(() => dialThumbnail(watch, s, size), [watch, s, size]);
  return <img className="dial-thumb" src={src} alt={`${displayName(watch)} dial`} draggable={false} />;
}

export function Cover({ watch, state }: { watch: Watch; state?: WatchState }) {
  const url = usePhotoUrl(watch.coverPhotoId);
  if (watch.coverPhotoId && url) return <img className="cover-photo" src={url} alt={displayName(watch)} draggable={false} />;
  return <DialThumb watch={watch} state={state} />;
}

export function MoonIcon({ age, size = 44 }: { age: number; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = size * dpr;
    c.height = size * dpr;
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);
    drawMoon(ctx, size / 2, size / 2, size / 2 - 1, age, '#f1dc9e', '#232a3d');
  }, [age, size]);
  return <canvas ref={ref} style={{ width: size, height: size }} className="moon-icon" aria-hidden="true" />;
}

// --- Checks ---------------------------------------------------------------------------

export async function applyCheck(w: Watch, label: string, fn: (w: Watch, now: Date) => Watch) {
  const before = w;
  await saveWatch(fn(w, new Date()));
  toast(`${displayName(w)}: ${label.toLowerCase()}`, () => void saveWatch(before));
}

export function CheckRow({ item, watch, showWatch }: { item: CheckItem; watch: Watch; showWatch?: boolean }) {
  return (
    <div className={`check check-${item.severity}`}>
      <span className="check-bar" />
      {showWatch && (
        <a className="check-thumb" href={`#/watch/${watch.id}`} aria-label={displayName(watch)}>
          <DialThumb watch={watch} size={160} />
        </a>
      )}
      <div className="check-body">
        {showWatch && (
          <a className="check-watch" href={`#/watch/${watch.id}`}>
            {displayName(watch)}
          </a>
        )}
        <div className="check-title">{item.title}</div>
        <div className="check-detail">{item.detail}</div>
        {item.guide && (
          <details className="check-guide">
            <summary>Show the steps</summary>
            <ol>
              {item.guide.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </details>
        )}
      </div>
      {item.apply && item.actionLabel && (
        <button className="btn btn-small" onClick={() => applyCheck(watch, item.actionLabel!, item.apply!)}>
          <Icon name="check" size={15} />
          {item.actionLabel}
        </button>
      )}
    </div>
  );
}

// --- Install hint --------------------------------------------------------------------

/** Offers to put the app on the home screen: a button where the browser allows it, instructions on iPhone. */
export function InstallBanner() {
  const { canPrompt, standalone, ios, install } = useInstall();
  const [hidden, setHidden] = useState(() => localStorage.getItem('install-hint') === 'hidden');
  const iosHint = ios && !canPrompt;
  if (standalone || hidden || (!canPrompt && !iosHint)) return null;
  return (
    <div className="install-banner">
      <img src="./icons/icon-192.png" alt="" width={44} height={44} />
      <div className="install-text">
        <strong>Put it on your home screen</strong>
        <span>
          {iosHint ? (
            <>
              Tap <Icon name="share" size={15} /> Share, then “Add to Home Screen”. It opens full screen and works offline.
            </>
          ) : (
            'Opens full screen like an app and works offline.'
          )}
        </span>
      </div>
      {canPrompt && (
        <button className="btn btn-small btn-primary" onClick={install}>
          Install
        </button>
      )}
      <button
        className="icon-btn"
        aria-label="Hide this tip"
        onClick={() => {
          localStorage.setItem('install-hint', 'hidden');
          setHidden(true);
        }}
      >
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}

// --- Toasts --------------------------------------------------------------------------

export function Toasts() {
  const toasts = useToasts();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast">
          <span>{t.message}</span>
          {t.undo && (
            <button
              className="link"
              onClick={() => {
                t.undo!();
                dismissToast(t.id);
              }}
            >
              Undo
            </button>
          )}
          <button className="icon-btn" aria-label="Dismiss" onClick={() => dismissToast(t.id)}>
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

// --- Form pieces -------------------------------------------------------------------------

export function Toggle({ label, hideLabel, checked, onChange }: { label: string; hideLabel?: boolean; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={`toggle ${checked ? 'on' : ''}`}>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span className="toggle-track">
        <span className="toggle-knob" />
      </span>
      {!hideLabel && label}
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Swatches({ value, presets, onChange, label }: { value: string; presets: string[]; onChange: (v: string) => void; label: string }) {
  return (
    <div className="swatches" role="group" aria-label={label}>
      {presets.map((c) => (
        <button
          type="button"
          key={c}
          className={`swatch ${c.toLowerCase() === value.toLowerCase() ? 'on' : ''}`}
          style={{ background: c }}
          onClick={() => onChange(c)}
          aria-label={c}
        />
      ))}
      <label className="swatch swatch-custom" title="Custom colour">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={`${label}: custom`} />
        <span style={{ background: value }} />
      </label>
    </div>
  );
}
