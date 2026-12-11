// Draws the app icons (no dependencies): node scripts/make-icons.mjs
// Shapes are signed-distance functions, so edges come out anti-aliased.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');

// --- PNG encoding -------------------------------------------------------------
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- Shapes (unit square, y down) -------------------------------------------------
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

const sdCircle = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;
const sdRing = (x, y, cx, cy, r, t) => Math.abs(Math.hypot(x - cx, y - cy) - r) - t / 2;
function sdSegment(x, y, ax, ay, bx, by, w) {
  const px = x - ax, py = y - ay, dx = bx - ax, dy = by - ay;
  const h = clamp((px * dx + py * dy) / (dx * dx + dy * dy));
  return Math.hypot(px - dx * h, py - dy * h) - w / 2;
}
function sdRoundRect(x, y, half, r) {
  const qx = Math.abs(x - 0.5) - half + r;
  const qy = Math.abs(y - 0.5) - half + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/**
 * @param size   pixels
 * @param scale  how much of the square the watch face fills (maskable icons need room)
 * @param shape  'rounded' (transparent corners) or 'full' (opaque square)
 */
function draw(size, scale, shape) {
  const buf = Buffer.alloc(size * size * 4);
  const px = 1 / size;
  const gold1 = hex('#e9cf98');
  const gold2 = hex('#b48f55');
  const bgTop = hex('#272b33');
  const bgBottom = hex('#0b0c0f');
  const dial = hex('#16181d');
  const hand = hex('#efebe2');
  const R = 0.34 * scale; // ring radius
  const T = 0.05 * scale; // ring thickness
  const ang = (deg) => (deg * Math.PI) / 180;
  const tip = (deg, len) => [0.5 + Math.sin(ang(deg)) * len, 0.5 - Math.cos(ang(deg)) * len];

  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5) / size;
      const y = (j + 0.5) / size;
      const cover = (d) => clamp(0.5 - d / px);
      let col = mixc(bgTop, bgBottom, clamp(Math.hypot(x - 0.5, y - 0.2) / 0.9));
      let alpha = shape === 'full' ? 1 : cover(sdRoundRect(x, y, 0.5, 0.22));

      const layer = (c, a) => (col = mixc(col, c, a));
      // soft glow behind the case
      layer(hex('#c9a96e'), 0.12 * clamp(1 - Math.max(0, Math.hypot(x - 0.5, y - 0.5) - R) / (0.16 * scale)));
      layer(dial, cover(sdCircle(x, y, 0.5, 0.5, R)));
      // four hour markers
      for (const deg of [0, 90, 180, 270]) {
        const [ax, ay] = tip(deg, R * 0.78);
        const [bx, by] = tip(deg, R * 0.62);
        layer(mixc(gold1, gold2, 0.4), cover(sdSegment(x, y, ax, ay, bx, by, 0.022 * scale)));
      }
      layer(mixc(gold1, gold2, clamp((y - 0.5 + R) / (2 * R))), cover(sdRing(x, y, 0.5, 0.5, R, T)));
      // hands at ten past ten
      const [hx, hy] = tip(-55, R * 0.5);
      const [mx, my] = tip(60, R * 0.74);
      layer(hand, cover(sdSegment(x, y, 0.5, 0.5, hx, hy, 0.042 * scale)));
      layer(hand, cover(sdSegment(x, y, 0.5, 0.5, mx, my, 0.032 * scale)));
      const [sx, sy] = tip(160, R * 0.8);
      const [tx, ty] = tip(-20, R * 0.18);
      layer(hex('#d8462e'), cover(sdSegment(x, y, tx, ty, sx, sy, 0.012 * scale)));
      layer(gold1, cover(sdCircle(x, y, 0.5, 0.5, 0.028 * scale)));

      const o = (j * size + i) * 4;
      buf[o] = Math.round(col[0]);
      buf[o + 1] = Math.round(col[1]);
      buf[o + 2] = Math.round(col[2]);
      buf[o + 3] = Math.round(alpha * 255);
    }
  }
  return png(size, buf);
}

mkdirSync(OUT, { recursive: true });
const files = {
  'icon-192.png': draw(192, 1.1, 'rounded'),
  'icon-512.png': draw(512, 1.1, 'rounded'),
  'maskable-512.png': draw(512, 0.82, 'full'),
  'apple-touch-icon.png': draw(180, 1.0, 'full'),
};
for (const [name, data] of Object.entries(files)) {
  writeFileSync(join(OUT, name), data);
  console.log(`${name}  ${data.length} bytes`);
}
