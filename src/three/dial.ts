import { inkFor, luminance, rgba, shade } from '../lib/color';
import type { DialFeatures } from '../lib/functions';
import { SYNODIC, WEEKDAYS_SHORT } from '../lib/time';
import { DialFinish, HandStyle, IndexStyle, Movement } from '../types';

// Shared between the 3D model (mm) and the canvas textures (px):
// positions are fractions of the dial's reference radius, x right, y up.

export type Slot = '12' | '3' | '6' | '9' | '4:30';

export const SLOT_POS: Record<Slot, [number, number]> = {
  '12': [0, 0.5],
  '3': [0.58, 0],
  '6': [0, -0.5],
  '9': [-0.58, 0],
  '4:30': [0.4, -0.4],
};

export const SUBDIAL_POS: Record<Slot, [number, number]> = {
  '12': [0, 0.46],
  '3': [0.46, 0],
  '6': [0, -0.46],
  '9': [-0.46, 0],
  '4:30': [0.33, -0.33],
};
export const SUBDIAL_R = 0.21;

export interface Subdial {
  slot: Slot;
  /** Running seconds, 30-minute counter or 12-hour counter. */
  kind: 'seconds' | 'minutes' | 'hours';
}

export interface DialLayout {
  day?: Slot;
  date?: Slot;
  moon?: Slot;
  subdials: Subdial[];
  hidden: Set<number>;
  brandY: number;
  footerY?: number;
}

export function dialLayout(w: DialFeatures): DialLayout {
  const taken = new Set<Slot>();
  const take = (prefs: Slot[]) => {
    for (const p of prefs) {
      if (!taken.has(p)) {
        taken.add(p);
        return p;
      }
    }
    return undefined;
  };
  const subdials: Subdial[] = [];
  const addSubdial = (kind: Subdial['kind'], prefs: Slot[]) => {
    const slot = take(prefs);
    if (slot) subdials.push({ slot, kind });
  };
  if (w.chronograph) {
    addSubdial('seconds', ['9']);
    addSubdial('minutes', ['3']);
  }
  const day = w.calendar === 'day-date' ? take(['12']) : undefined;
  const moon = w.moonphase ? take(['6', '12']) : undefined;
  const date = w.calendar !== 'none' ? take(['3', '6', '4:30']) : undefined;
  if (w.chronograph) addSubdial('hours', ['6']);
  else if (w.smallSeconds) addSubdial('seconds', ['6', '9']);

  const hidden = new Set<number>();
  for (const s of taken) if (s === '3' || s === '6' || s === '9') hidden.add(Number(s));
  const top = taken.has('12');
  return {
    day,
    date,
    moon,
    subdials,
    hidden,
    brandY: top ? 0.26 : 0.42,
    footerY: taken.has('6') ? undefined : -0.36,
  };
}

export interface DialFrame {
  round: boolean;
  hx: number;
  hy: number;
}

/** Point on the chapter ring at `angle` (radians from 12, clockwise), `inset` of the way to the edge. */
export function trackPoint(f: DialFrame, angle: number, inset: number): [number, number] {
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  if (f.round) return [s * f.hx * inset, c * f.hx * inset];
  const d = Math.min(Math.abs(s) > 1e-6 ? f.hx / Math.abs(s) : Infinity, Math.abs(c) > 1e-6 ? f.hy / Math.abs(c) : Infinity);
  return [s * d * inset, c * d * inset];
}

// ---------------------------------------------------------------------------
// Hands, as polygons pointing up (+y) from the pinion at the origin.

export type Poly = [number, number][];

export interface HandShape {
  body: Poly[];
  lume?: Poly;
}

export function handShape(style: HandStyle, L: number, w: number, tail: number): HandShape {
  switch (style) {
    case 'dauphine':
      return {
        body: [
          [[0, -tail * 0.5], [0, L], [-w * 0.62, L * 0.1]],
          [[0, -tail * 0.5], [w * 0.62, L * 0.1], [0, L]],
        ],
      };
    case 'sword':
      return {
        body: [[[-w * 0.22, -tail], [w * 0.22, -tail], [w * 0.55, L * 0.7], [0, L], [-w * 0.55, L * 0.7]]],
        lume: [[-w * 0.2, L * 0.2], [w * 0.2, L * 0.2], [w * 0.36, L * 0.68], [0, L * 0.86], [-w * 0.36, L * 0.68]],
      };
    default:
      return {
        body: [[[-w / 2, -tail], [w / 2, -tail], [w / 2, L - w * 0.35], [0, L], [-w / 2, L - w * 0.35]]],
        lume: [[-w * 0.26, L * 0.24], [w * 0.26, L * 0.24], [w * 0.26, L * 0.9], [-w * 0.26, L * 0.9]],
      };
  }
}

/** Hand proportions, as fractions of the dial reference radius. */
export const HANDS = {
  hour: { L: 0.55, w: 0.09, tail: 0.12 },
  minute: { L: 0.84, w: 0.07, tail: 0.14 },
  second: { L: 0.9, w: 0.016, tail: 0.24 },
  gmt: { L: 0.86, w: 0.014 },
};

// ---------------------------------------------------------------------------
// Moon

/** Draws the moon as it looks in the sky (northern hemisphere) for a given age. */
export function drawMoon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, age: number, lit = '#f0d58c', dark = '#1a2850') {
  const f = (((age / SYNODIC) % 1) + 1) % 1;
  const k = Math.cos(2 * Math.PI * f);
  const waxing = f < 0.5;
  ctx.save();
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = lit;
  ctx.beginPath();
  if (waxing) ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2, false);
  else ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2, true);
  ctx.ellipse(x, y, Math.max(0.001, r * Math.abs(k)), r, 0, Math.PI / 2, -Math.PI / 2, waxing ? k > 0 : k < 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// The dial texture

export interface DialSpec extends DialFeatures {
  round: boolean;
  color: string;
  finish: DialFinish;
  indexStyle: IndexStyle;
  handStyle: HandStyle;
  accent: string;
  lume: string;
  metal: string;
  brand: string;
  model: string;
  movement: Movement;
  date?: number;
  weekday?: number;
  moonAge?: number;
  /** 2D rendering (thumbnails): also paint the applied indices and the hands at this time. */
  flatTime?: Date;
}

const ROMAN = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
const SERIF = '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif';
const SANS = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fillPoly(ctx: CanvasRenderingContext2D, poly: Poly, scale: number) {
  ctx.beginPath();
  poly.forEach(([x, y], i) => (i ? ctx.lineTo(x * scale, -y * scale) : ctx.moveTo(x * scale, -y * scale)));
  ctx.closePath();
  ctx.fill();
}

export function drawDial(ctx: CanvasRenderingContext2D, W: number, H: number, spec: DialSpec) {
  const cx = W / 2;
  const cy = H / 2;
  const r = Math.min(W, H) / 2;
  const frame: DialFrame = { round: spec.round, hx: W / 2, hy: H / 2 };
  const layout = dialLayout(spec);
  const ink = inkFor(spec.color);
  const dark = luminance(spec.color) < 0.33;
  const rand = seeded(7);
  const at = (fx: number, fy: number): [number, number] => [cx + fx * r, cy - fy * r];
  const onTrack = (a: number, inset: number): [number, number] => {
    const [x, y] = trackPoint(frame, a, inset);
    return [cx + x, cy - y];
  };

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (spec.round) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  } else roundRectPath(ctx, 0, 0, W, H, r * 0.14);
  ctx.clip();

  // Background finish
  if (spec.finish === 'sunburst') {
    const anyCtx = ctx as CanvasRenderingContext2D & { createConicGradient?: (a: number, x: number, y: number) => CanvasGradient };
    const light = shade(spec.color, dark ? 0.2 : 0.35);
    const deep = shade(spec.color, -0.22);
    if (anyCtx.createConicGradient) {
      const g = anyCtx.createConicGradient(-Math.PI / 3, cx, cy);
      [light, deep, light, deep, light].forEach((c, i) => g.addColorStop(i / 4, c));
      ctx.fillStyle = g;
    } else ctx.fillStyle = spec.color;
    ctx.fillRect(0, 0, W, H);
    const reach = Math.hypot(W, H) / 2;
    ctx.lineWidth = Math.max(1, r / 500);
    for (let i = 0; i < 900; i++) {
      const a = (i / 900) * Math.PI * 2;
      ctx.strokeStyle = rand() > 0.5 ? `rgba(255,255,255,${rand() * 0.05})` : `rgba(0,0,0,${rand() * 0.06})`;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * reach, cy + Math.sin(a) * reach);
      ctx.stroke();
    }
  } else if (spec.finish === 'fume') {
    const g = ctx.createRadialGradient(cx, cy * 0.85, r * 0.05, cx, cy, Math.hypot(W, H) / 2);
    g.addColorStop(0, shade(spec.color, 0.18));
    g.addColorStop(0.55, spec.color);
    g.addColorStop(1, shade(spec.color, -0.75));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.fillStyle = spec.color;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.04)';
      ctx.fillRect(rand() * W, rand() * H, 2, 2);
    }
  }
  // gentle vignette
  const vg = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, Math.hypot(W, H) / 2);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  // Minute track
  ctx.strokeStyle = rgba(ink, 0.85);
  ctx.lineCap = 'butt';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const major = i % 5 === 0;
    const [x1, y1] = onTrack(a, 0.975);
    const [x2, y2] = onTrack(a, major ? 0.9 : 0.935);
    ctx.lineWidth = major ? r * 0.014 : r * 0.006;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // Printed numerals
  if (spec.indexStyle === 'roman' || spec.indexStyle === 'arabic') {
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const roman = spec.indexStyle === 'roman';
    ctx.font = roman ? `500 ${r * 0.13}px ${SERIF}` : `600 ${r * 0.15}px ${SANS}`;
    for (let h = 0; h < 12; h++) {
      if (layout.hidden.has(h === 0 ? 12 : h)) continue;
      if (layout.hidden.has(h)) continue;
      const a = (h / 12) * Math.PI * 2;
      const [x, y] = onTrack(a, roman ? 0.76 : 0.75);
      ctx.save();
      ctx.translate(x, y);
      if (roman) ctx.rotate(a);
      ctx.fillText(roman ? ROMAN[h] : String(h === 0 ? 12 : h), 0, 0);
      ctx.restore();
    }
  }

  // Applied indices, only painted in flat (thumbnail) mode; the 3D model builds them as meshes.
  if (spec.flatTime && (spec.indexStyle === 'baton' || spec.indexStyle === 'dot')) {
    for (let h = 0; h < 12; h++) {
      if (layout.hidden.has(h)) continue;
      const a = (h / 12) * Math.PI * 2;
      const [x, y] = onTrack(a, 0.79);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      const asBaton = spec.indexStyle === 'baton' || h % 3 === 0;
      if (spec.indexStyle === 'dot' && h === 0) {
        ctx.fillStyle = spec.metal;
        ctx.beginPath();
        ctx.moveTo(-r * 0.07, -r * 0.08);
        ctx.lineTo(r * 0.07, -r * 0.08);
        ctx.lineTo(0, r * 0.07);
        ctx.closePath();
        ctx.fill();
      } else if (asBaton) {
        const len = r * (h === 0 ? 0.19 : 0.16);
        const wid = r * (spec.indexStyle === 'dot' ? 0.06 : 0.045);
        const xs = spec.indexStyle === 'baton' && h === 0 ? [-wid * 0.75, wid * 0.75] : [0];
        for (const dx of xs) {
          ctx.fillStyle = spec.metal;
          ctx.fillRect(dx - wid / 2, -len / 2, wid, len);
          ctx.fillStyle = spec.lume;
          ctx.fillRect(dx - wid * 0.28, -len * 0.4, wid * 0.56, len * 0.8);
        }
      } else {
        ctx.fillStyle = spec.metal;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.05, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = spec.lume;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.038, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Brand and model
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  const ls = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if (spec.brand) {
    ctx.font = `600 ${r * 0.085}px ${SERIF}`;
    if ('letterSpacing' in ls) ls.letterSpacing = `${r * 0.014}px`;
    ctx.fillText(spec.brand.toUpperCase().slice(0, 18), ...at(0, layout.brandY));
  }
  if (spec.model) {
    ctx.font = `italic ${r * 0.055}px ${SERIF}`;
    if ('letterSpacing' in ls) ls.letterSpacing = `${r * 0.004}px`;
    ctx.fillStyle = rgba(ink, 0.8);
    ctx.fillText(spec.model.slice(0, 26), ...at(0, layout.brandY - 0.1));
  }
  if (layout.footerY !== undefined) {
    const footer =
      spec.movement === 'automatic' ? 'AUTOMATIC' : spec.movement === 'manual' ? 'HAND WOUND' : spec.movement === 'solar' ? 'SOLAR' : spec.movement === 'kinetic' ? 'KINETIC' : spec.gmt ? 'GMT' : '';
    if (footer) {
      ctx.font = `500 ${r * 0.038}px ${SANS}`;
      if ('letterSpacing' in ls) ls.letterSpacing = `${r * 0.012}px`;
      ctx.fillStyle = rgba(ink, 0.7);
      ctx.fillText(footer, ...at(0, layout.footerY));
    }
  }
  if ('letterSpacing' in ls) ls.letterSpacing = '0px';

  // Subdials
  for (const { slot, kind } of layout.subdials) {
    const [sx, sy] = at(...SUBDIAL_POS[slot]);
    const sr = r * SUBDIAL_R;
    ctx.fillStyle = shade(spec.color, dark ? 0.1 : -0.08);
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgba(ink, 0.06);
    ctx.lineWidth = Math.max(1, r * 0.004);
    for (let rr = sr * 0.15; rr < sr; rr += r * 0.012) {
      ctx.beginPath();
      ctx.arc(sx, sy, rr, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = rgba(ink, 0.9);
    const n = kind === 'hours' ? 12 : kind === 'minutes' ? 30 : 60;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const major = kind === 'hours' || i % 5 === 0;
      ctx.lineWidth = major ? r * 0.008 : r * 0.004;
      ctx.beginPath();
      ctx.moveTo(sx + Math.sin(a) * sr * 0.97, sy - Math.cos(a) * sr * 0.97);
      ctx.lineTo(sx + Math.sin(a) * sr * (major ? 0.8 : 0.88), sy - Math.cos(a) * sr * (major ? 0.8 : 0.88));
      ctx.stroke();
    }
    const labels = kind === 'seconds' ? ['60', '20', '40'] : kind === 'minutes' ? ['30', '10', '20'] : ['12', '4', '8'];
    ctx.fillStyle = ink;
    ctx.font = `600 ${r * 0.045}px ${SANS}`;
    labels.forEach((t, i) => {
      const a = (i / 3) * Math.PI * 2;
      ctx.fillText(t, sx + Math.sin(a) * sr * 0.6, sy - Math.cos(a) * sr * 0.6);
    });
    if (spec.flatTime) {
      ctx.fillStyle = spec.metal;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillRect(-r * 0.006, -sr * 0.85, r * 0.012, sr * 0.85);
      ctx.restore();
    }
  }

  // Moonphase aperture
  if (layout.moon && spec.moonphase) {
    const [mx, my] = at(...SLOT_POS[layout.moon]);
    const mr = r * 0.2;
    const base = my + mr * 0.45;
    ctx.save();
    ctx.beginPath();
    ctx.arc(mx, base, mr, Math.PI, 0);
    ctx.closePath();
    const sky = ctx.createLinearGradient(mx, base - mr, mx, base);
    sky.addColorStop(0, '#0c1736');
    sky.addColorStop(1, '#1d3270');
    ctx.fillStyle = sky;
    ctx.fill();
    ctx.clip();
    const srand = seeded(11);
    ctx.fillStyle = '#e9cf8a';
    for (let i = 0; i < 26; i++) {
      ctx.beginPath();
      ctx.arc(mx + (srand() - 0.5) * mr * 2, base - srand() * mr, r * (0.003 + srand() * 0.004), 0, Math.PI * 2);
      ctx.fill();
    }
    drawMoon(ctx, mx, base - mr * 0.48, mr * 0.34, spec.moonAge ?? 0, '#f0d58c', '#16224a');
    ctx.restore();
    ctx.strokeStyle = spec.metal;
    ctx.lineWidth = r * 0.012;
    ctx.beginPath();
    ctx.arc(mx, base, mr, Math.PI, 0);
    ctx.closePath();
    ctx.stroke();
  }

  // Day and date windows
  const windowBox = (x: number, y: number, w: number, h: number, text: string, size: number) => {
    ctx.fillStyle = '#f5f2ea';
    roundRectPath(ctx, x - w / 2, y - h / 2, w, h, r * 0.012);
    ctx.fill();
    ctx.strokeStyle = spec.metal;
    ctx.lineWidth = r * 0.014;
    ctx.stroke();
    ctx.fillStyle = '#121212';
    ctx.font = `700 ${size}px ${SANS}`;
    ctx.fillText(text, x, y + size * 0.04);
  };
  if (layout.day && spec.weekday !== undefined) {
    const [x, y] = at(...SLOT_POS[layout.day]);
    windowBox(x, y, r * 0.38, r * 0.13, WEEKDAYS_SHORT[spec.weekday], r * 0.085);
  }
  if (layout.date && spec.date !== undefined) {
    const [x, y] = at(...SLOT_POS[layout.date]);
    if (spec.bigDate) {
      // two discs side by side, always two digits
      const digits = String(spec.date).padStart(2, '0');
      const w = r * 0.13;
      windowBox(x - w / 2, y, w, r * 0.19, digits[0], r * 0.15);
      windowBox(x + w / 2, y, w, r * 0.19, digits[1], r * 0.15);
    } else windowBox(x, y, r * 0.17, r * 0.14, String(spec.date), r * 0.1);
  }

  // Hands (flat mode only)
  if (spec.flatTime) {
    const t = spec.flatTime;
    const sec = t.getSeconds();
    const min = t.getMinutes() + sec / 60;
    const hr = (t.getHours() % 12) + min / 60;
    const drawHand = (angle: number, dims: { L: number; w: number; tail: number }) => {
      const shape = handShape(spec.handStyle, dims.L, dims.w, dims.tail);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = r * 0.02;
      ctx.shadowOffsetY = r * 0.01;
      shape.body.forEach((p, i) => {
        ctx.fillStyle = i === 1 ? shade(spec.metal, -0.25) : spec.metal;
        fillPoly(ctx, p, r);
      });
      ctx.shadowColor = 'transparent';
      if (shape.lume) {
        ctx.fillStyle = spec.lume;
        fillPoly(ctx, shape.lume, r);
      }
      ctx.restore();
    };
    if (spec.gmt) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(((t.getHours() + min / 60) / 24) * Math.PI * 2);
      ctx.fillStyle = spec.accent;
      ctx.fillRect(-r * 0.008, -r * HANDS.gmt.L, r * 0.016, r * HANDS.gmt.L);
      ctx.beginPath();
      ctx.moveTo(0, -r * (HANDS.gmt.L + 0.06));
      ctx.lineTo(r * 0.045, -r * (HANDS.gmt.L - 0.03));
      ctx.lineTo(-r * 0.045, -r * (HANDS.gmt.L - 0.03));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    drawHand((hr / 12) * Math.PI * 2, HANDS.hour);
    drawHand((min / 60) * Math.PI * 2, HANDS.minute);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((sec / 60) * Math.PI * 2);
    ctx.fillStyle = spec.accent;
    if (spec.centralSeconds) ctx.fillRect(-r * 0.008, -r * HANDS.second.L, r * 0.016, r * (HANDS.second.L + HANDS.second.tail));
    else ctx.fillStyle = spec.metal;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.035, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}
