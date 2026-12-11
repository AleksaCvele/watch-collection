import * as THREE from 'three';
import { inkFor, rgba, shade } from '../lib/color';
import { BezelStyle, StrapType } from '../types';

export function canvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

export function toTexture(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

const SANS = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';

/**
 * Bezel insert, drawn for a THREE.RingGeometry: the canvas centre is the ring
 * centre and its half-width is the outer radius.
 */
export function drawBezelInsert(style: BezelStyle, c1: string, c2: string, lume: string, innerFrac: number): HTMLCanvasElement {
  const S = 1024;
  const [cv, ctx] = canvas(S);
  const c = S / 2;
  const ro = S / 2;
  const ri = ro * innerFrac;
  const band = ro - ri;
  const mid = (ro + ri) / 2;

  const ring = (from: number, to: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(c, c, ro, from, to);
    ctx.arc(c, c, ri, to, from, true);
    ctx.closePath();
    ctx.fill();
  };
  if (style === 'gmt') {
    ring(Math.PI, Math.PI * 2, c1);
    ring(0, Math.PI, c2);
  } else ring(0, Math.PI * 2, c1);

  const place = (angle: number, radius: number, draw: () => void) => {
    ctx.save();
    ctx.translate(c + Math.sin(angle) * radius, c - Math.cos(angle) * radius);
    ctx.rotate(angle);
    draw();
    ctx.restore();
  };
  const inkAt = (angle: number) => {
    if (style !== 'gmt') return inkFor(c1);
    const upper = Math.cos(angle) > 0;
    return inkFor(upper ? c1 : c2);
  };
  const triangle = () =>
    place(0, mid, () => {
      ctx.fillStyle = inkAt(0);
      ctx.beginPath();
      ctx.moveTo(0, band * 0.32);
      ctx.lineTo(band * 0.34, -band * 0.3);
      ctx.lineTo(-band * 0.34, -band * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = lume;
      ctx.beginPath();
      ctx.arc(0, -band * 0.08, band * 0.11, 0, Math.PI * 2);
      ctx.fill();
    });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (style === 'diver') {
    triangle();
    for (let i = 1; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      if (i % 10 === 0) {
        place(a, mid, () => {
          ctx.fillStyle = inkAt(a);
          ctx.font = `600 ${band * 0.5}px ${SANS}`;
          ctx.fillText(String(i), 0, 0);
        });
      } else if (i % 5 === 0) {
        place(a, mid, () => {
          ctx.fillStyle = inkAt(a);
          ctx.fillRect(-band * 0.06, -band * 0.28, band * 0.12, band * 0.56);
        });
      } else if (i < 15) {
        place(a, mid + band * 0.18, () => {
          ctx.fillStyle = inkAt(a);
          ctx.fillRect(-band * 0.025, -band * 0.14, band * 0.05, band * 0.28);
        });
      }
    }
  } else if (style === 'gmt') {
    triangle();
    for (let h = 1; h < 24; h++) {
      const a = (h / 24) * Math.PI * 2;
      place(a, mid, () => {
        ctx.fillStyle = inkAt(a);
        if (h % 2 === 0) {
          ctx.font = `600 ${band * 0.46}px ${SANS}`;
          ctx.fillText(String(h), 0, 0);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, band * 0.06, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }
  } else if (style === 'tachymeter') {
    const ink = inkFor(c1);
    const values = [500, 400, 300, 250, 200, 180, 150, 130, 120, 110, 100, 90, 80, 75, 70, 65, 60];
    for (const v of values) {
      const a = ((3600 / v / 60) * Math.PI * 2) % (Math.PI * 2);
      place(a, ri + band * 0.14, () => {
        ctx.fillStyle = ink;
        ctx.fillRect(-band * 0.02, -band * 0.12, band * 0.04, band * 0.24);
      });
      place(a, mid + band * 0.12, () => {
        ctx.fillStyle = ink;
        ctx.font = `600 ${band * 0.3}px ${SANS}`;
        ctx.fillText(String(v), 0, 0);
      });
    }
    place(Math.PI * 0.25 + 0.3, mid + band * 0.1, () => {
      ctx.fillStyle = rgba(ink, 0.8);
      ctx.font = `500 ${band * 0.22}px ${SANS}`;
      ctx.fillText('TACHYMETRE', 0, 0);
    });
  }
  return cv;
}

/** Engraved caseback: a ring of text and the brand in the middle. */
export function drawCaseback(brand: string, ring: string, centre: string): HTMLCanvasElement {
  const S = 1024;
  const [cv, ctx] = canvas(S);
  const c = S / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, '#f4f4f4');
  g.addColorStop(1, '#d6d6d6');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  // fine circular graining
  ctx.strokeStyle = 'rgba(0,0,0,0.05)';
  for (let r = 20; r < c; r += 5) {
    ctx.lineWidth = 1 + (r % 3);
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(60,60,60,0.55)';
  ctx.lineWidth = 6;
  for (const r of [c * 0.96, c * 0.66]) {
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(70,70,70,0.75)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${S * 0.04}px ${SANS}`;
  const radius = c * 0.81;
  const text = (ring + '  •  ').toUpperCase();
  let full = text;
  while (ctx.measureText(full + text).width < Math.PI * 2 * radius * 0.97) full += text;
  const total = ctx.measureText(full).width;
  const spread = (Math.PI * 2 * radius) / total;
  let angle = 0;
  for (const ch of full) {
    const w = ctx.measureText(ch).width * spread;
    ctx.save();
    ctx.translate(c + Math.sin(angle + w / radius / 2) * radius, c - Math.cos(angle + w / radius / 2) * radius);
    ctx.rotate(angle + w / radius / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    angle += w / radius;
  }
  ctx.font = `600 ${S * 0.075}px "Palatino Linotype", Georgia, serif`;
  ctx.fillText((brand || 'WATCH').toUpperCase().slice(0, 14), c, c - S * 0.03);
  ctx.font = `500 ${S * 0.034}px ${SANS}`;
  ctx.fillText(centre.toUpperCase().slice(0, 34), c, c + S * 0.06);
  return cv;
}

/** Strap surface: u runs across the strap, v along it (repeating). */
export function drawStrap(type: StrapType, color: string, accent: string): HTMLCanvasElement {
  const W = 256;
  const H = 512;
  const [cv, ctx] = canvas(W, H);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  let s = 3;
  const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;

  if (type === 'leather') {
    for (let i = 0; i < 7000; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.07)';
      ctx.beginPath();
      ctx.arc(rand() * W, rand() * H, 0.8 + rand() * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = shade(color, -0.35);
    ctx.fillRect(0, 0, 6, H);
    ctx.fillRect(W - 6, 0, 6, H);
    ctx.strokeStyle = shade(color, 0.55);
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (const x of [W * 0.1, W * 0.9]) {
      for (let y = 6; y < H; y += 26) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 14);
        ctx.stroke();
      }
    }
  } else if (type === 'rubber') {
    for (let i = 0; i < 3000; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(rand() * W, rand() * H, 2, 2);
    }
    ctx.fillStyle = shade(color, -0.4);
    for (const x of [0.3, 0.5, 0.7]) ctx.fillRect(W * x - 3, 0, 6, H);
    ctx.fillStyle = shade(color, 0.12);
    for (const x of [0.3, 0.5, 0.7]) ctx.fillRect(W * x + 3, 0, 2, H);
  } else if (type === 'nato') {
    const stripe = shade(accent, 0.1);
    ctx.fillStyle = stripe;
    ctx.fillRect(W * 0.28, 0, W * 0.1, H);
    ctx.fillRect(W * 0.62, 0, W * 0.1, H);
    for (let y = 0; y < H; y += 4) {
      ctx.fillStyle = y % 8 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(0, y, W, 2);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, 0, 5, H);
    ctx.fillRect(W - 5, 0, 5, H);
  }
  return cv;
}
