import { shade } from '../lib/color';
import { WatchState } from '../lib/checks';
import { Watch } from '../types';
import { drawDial } from './dial';
import { METALS, handMetal } from './materials';
import { canvas, drawBezelInsert } from './textures';

const cache = new Map<string, string>();

/** A flat, front-on picture of the watch head, for cards and lists. */
export function dialThumbnail(w: Watch, state: WatchState, size = 360): string {
  const a = w.appearance;
  const key = JSON.stringify([
    a,
    w.brand,
    w.model,
    w.movement,
    w.calendar,
    w.moonphase,
    w.chronograph,
    w.gmt,
    state.displayedDate,
    state.displayedWeekday,
    Math.round(state.displayedMoonAge ?? 0),
    size,
  ]);
  const hit = cache.get(key);
  if (hit) return hit;

  const [cv, ctx] = canvas(size);
  const c = size / 2;
  const metal = METALS[a.caseMaterial].color;
  const g = ctx.createLinearGradient(0, 0, size, size);
  g.addColorStop(0, shade(metal, 0.45));
  g.addColorStop(0.5, metal);
  g.addColorStop(1, shade(metal, -0.4));

  const insert = a.caseShape === 'round' && (a.bezel === 'diver' || a.bezel === 'gmt' || a.bezel === 'tachymeter');
  let dialW: number;
  let dialH: number;
  let round = true;

  ctx.fillStyle = g;
  if (a.caseShape === 'square') {
    round = false;
    const hx = c * 0.76;
    const hy = c * 0.97;
    ctx.beginPath();
    ctx.roundRect(c - hx, c - hy, hx * 2, hy * 2, c * 0.16);
    ctx.fill();
    dialW = c * 1.18;
    dialH = c * 1.56;
  } else if (a.caseShape === 'cushion') {
    ctx.beginPath();
    for (let i = 0; i <= 96; i++) {
      const t = (i / 96) * Math.PI * 2;
      const x = c + c * 0.97 * Math.sign(Math.cos(t)) * Math.pow(Math.abs(Math.cos(t)), 2 / 3.6);
      const y = c + c * 0.97 * Math.sign(Math.sin(t)) * Math.pow(Math.abs(Math.sin(t)), 2 / 3.6);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.fill();
    dialW = dialH = c * 1.52;
  } else {
    ctx.beginPath();
    ctx.arc(c, c, c * 0.98, 0, Math.PI * 2);
    ctx.fill();
    if (insert) {
      const ring = drawBezelInsert(a.bezel, a.bezelColor, a.bezelColor2, a.lumeColor, 0.78 / 0.93);
      ctx.drawImage(ring, c - c * 0.93, c - c * 0.93, c * 1.86, c * 1.86);
      dialW = dialH = c * 1.5;
    } else dialW = dialH = c * 1.66;
  }

  // inner shadow ring
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  if (round) ctx.arc(c, c, dialW / 2 + c * 0.02, 0, Math.PI * 2);
  else ctx.roundRect(c - dialW / 2 - c * 0.02, c - dialH / 2 - c * 0.02, dialW + c * 0.04, dialH + c * 0.04, c * 0.1);
  ctx.fill();

  const [dc, dctx] = canvas(Math.round(dialW), Math.round(dialH));
  drawDial(dctx, dc.width, dc.height, {
    round,
    color: a.dialColor,
    finish: a.dialFinish,
    indexStyle: a.indexStyle,
    handStyle: a.handStyle,
    accent: a.accentColor,
    lume: a.lumeColor,
    metal: handMetal(a.caseMaterial).color,
    brand: w.brand,
    model: w.model,
    movement: w.movement,
    calendar: w.calendar,
    moonphase: w.moonphase,
    chronograph: w.chronograph,
    gmt: w.gmt,
    date: state.displayedDate,
    weekday: state.displayedWeekday,
    moonAge: state.displayedMoonAge,
    flatTime: new Date(2020, 0, 1, 10, 9, 36),
  });
  ctx.drawImage(dc, c - dialW / 2, c - dialH / 2);

  const url = cv.toDataURL('image/png');
  cache.set(key, url);
  return url;
}
