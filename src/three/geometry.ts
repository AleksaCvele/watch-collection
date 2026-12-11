import * as THREE from 'three';

/**
 * Lathe around the Z axis (the watch faces +Z). Profile points are [radius, z].
 * `modulate` can bend vertices by angle, for flutes and knurling.
 */
export function latheZ(
  profile: [number, number][],
  segments = 128,
  modulate?: (r: number, z: number, phi: number) => [number, number],
): THREE.BufferGeometry {
  const geo = new THREE.LatheGeometry(
    profile.map(([r, z]) => new THREE.Vector2(Math.max(0, r), z)),
    segments,
  );
  if (modulate) {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const phi = Math.atan2(x, z);
      const [r2, y2] = modulate(r, y, phi);
      const k = r > 1e-6 ? r2 / r : 1;
      pos.setXYZ(i, x * k, y2, z * k);
    }
    geo.computeVertexNormals();
  }
  geo.rotateX(Math.PI / 2);
  return geo;
}

export function superellipseShape(a: number, b: number, n = 4, steps = 128): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const c = Math.cos(t);
    const si = Math.sin(t);
    const x = a * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
    const y = b * Math.sign(si) * Math.pow(Math.abs(si), 2 / n);
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  return s;
}

function roundedRectPoints(hx: number, hy: number, rad: number, steps = 10): THREE.Vector2[] {
  const r = Math.min(rad, hx, hy);
  const pts: THREE.Vector2[] = [];
  const corner = (cx: number, cy: number, start: number) => {
    for (let i = 0; i <= steps; i++) {
      const a = start + (i / steps) * (Math.PI / 2);
      pts.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
  };
  corner(hx - r, hy - r, 0);
  corner(-hx + r, hy - r, Math.PI / 2);
  corner(-hx + r, -hy + r, Math.PI);
  corner(hx - r, -hy + r, Math.PI * 1.5);
  return pts;
}

export function roundedRectShape(hx: number, hy: number, rad: number): THREE.Shape {
  return new THREE.Shape(roundedRectPoints(hx, hy, rad));
}

export function roundedRectPath(hx: number, hy: number, rad: number): THREE.Path {
  return new THREE.Path(roundedRectPoints(hx, hy, rad).reverse());
}

export function circlePath(r: number, steps = 96, reverse = true): THREE.Path {
  const p = new THREE.Path();
  for (let i = 0; i <= steps; i++) {
    const a = ((reverse ? -1 : 1) * i * Math.PI * 2) / steps;
    if (i === 0) p.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else p.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return p;
}

/** Map a flat shape's UVs to 0…1 across its bounding box (for canvas textures). */
export function normalizeUVs(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x);
    uv[i * 2 + 1] = (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

export interface Frame {
  p: THREE.Vector3;
  t: THREE.Vector3; // along the strap
  n: THREE.Vector3; // out of the strap surface
  u: number; // 0…1 along
  len: number; // arc length so far
}

const X = new THREE.Vector3(1, 0, 0);

/** Sample a strap path (lying in the YZ plane) into frames, with normals pointing away from `centre`. */
export function strapFrames(points: THREE.Vector3[], centre: THREE.Vector3, samples = 220): Frame[] {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const pts = curve.getSpacedPoints(samples);
  let len = 0;
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const t = b.clone().sub(a).normalize();
    const n = new THREE.Vector3().crossVectors(X, t).normalize();
    if (n.dot(p.clone().sub(centre)) < 0) {
      // keep the basis right-handed (x × t = n) so it can become a rotation
      n.negate();
      t.negate();
    }
    if (i > 0) len += p.distanceTo(pts[i - 1]);
    return { p, t, n, u: i / (pts.length - 1), len };
  });
}

/** A flat band (rectangular cross-section) swept along the frames. */
export function bandGeometry(
  frames: Frame[],
  width: (u: number) => number,
  thickness: (u: number) => number,
  tile = 22,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // four faces: outer, inner, left, right
  const faces: { a: (f: Frame, w: number, h: number) => THREE.Vector3; b: (f: Frame, w: number, h: number) => THREE.Vector3; n: (f: Frame) => THREE.Vector3 }[] = [
    { a: (f, w, h) => f.p.clone().addScaledVector(f.n, h / 2).addScaledVector(X, -w / 2), b: (f, w, h) => f.p.clone().addScaledVector(f.n, h / 2).addScaledVector(X, w / 2), n: (f) => f.n },
    { a: (f, w, h) => f.p.clone().addScaledVector(f.n, -h / 2).addScaledVector(X, w / 2), b: (f, w, h) => f.p.clone().addScaledVector(f.n, -h / 2).addScaledVector(X, -w / 2), n: (f) => f.n.clone().negate() },
    { a: (f, w, h) => f.p.clone().addScaledVector(f.n, -h / 2).addScaledVector(X, -w / 2), b: (f, w, h) => f.p.clone().addScaledVector(f.n, h / 2).addScaledVector(X, -w / 2), n: () => X.clone().negate() },
    { a: (f, w, h) => f.p.clone().addScaledVector(f.n, h / 2).addScaledVector(X, w / 2), b: (f, w, h) => f.p.clone().addScaledVector(f.n, -h / 2).addScaledVector(X, w / 2), n: () => X.clone() },
  ];

  for (const face of faces) {
    const start = positions.length / 3;
    frames.forEach((f) => {
      const w = width(f.u);
      const h = thickness(f.u);
      const A = face.a(f, w, h);
      const B = face.b(f, w, h);
      const n = face.n(f);
      positions.push(A.x, A.y, A.z, B.x, B.y, B.z);
      normals.push(n.x, n.y, n.z, n.x, n.y, n.z);
      uvs.push(0, f.len / tile, 1, f.len / tile);
    });
    for (let i = 0; i < frames.length - 1; i++) {
      const a = start + i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** Orientation (x across, y along, z out) for something sitting on the strap. */
export function frameQuaternion(f: Frame): THREE.Quaternion {
  const m = new THREE.Matrix4().makeBasis(X, f.t, f.n);
  return new THREE.Quaternion().setFromRotationMatrix(m);
}
