import * as THREE from 'three';
import { DependencyList, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Appearance, CASE_MATERIALS, CaseShape, Watch, isMechanical } from '../types';
import { dialFeatures } from '../lib/functions';
import { WatchState, awayMinutes, handsInstant } from '../lib/simulate';
import { shade } from '../lib/color';
import { METALS, MetalSpec, handMetal } from './materials';
import { DialFrame, HANDS, Poly, SUBDIAL_POS, SUBDIAL_R, dialLayout, drawDial, handShape, trackPoint } from './dial';
import { canvas, drawBezelInsert, drawCaseback, drawStrap, toTexture } from './textures';
import {
  Frame,
  bandGeometry,
  circlePath,
  frameQuaternion,
  latheZ,
  normalizeUVs,
  roundedRectPath,
  roundedRectShape,
  strapFrames,
  superellipseShape,
} from './geometry';

// All dimensions in millimetres. The watch faces +Z with 12 o'clock at +Y.

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

function useDisposable<T extends { dispose(): void } | null>(factory: () => T, deps: DependencyList): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(factory, deps);
  useEffect(() => () => value?.dispose(), [value]);
  return value;
}

export interface Dims {
  shape: CaseShape;
  R: number;
  T: number;
  zBack: number;
  zTop: number;
  bezelH: number;
  zBezelTop: number;
  halfW: number;
  halfH: number;
  Rb: number;
  Ro: number;
  insert: boolean;
  zDial: number;
  dial: DialFrame;
  dialRef: number;
  lugW: number;
  lug: { x: number; yc: number; zc: number; len: number; h: number; tilt: number };
  attach: { y: number; z: number };
  crown: { x: number; z: number; r: number };
  strap: { ay: number; az: number; zc: number; th: number };
  /** Centre of the whole object along Z, so it spins around its middle. */
  centerZ: number;
  halfHeight: number;
  halfDepth: number;
  halfWidth: number;
}

export function computeDims(a: Appearance, strapOn: boolean): Dims {
  const R = a.caseSize / 2;
  const T = clamp(a.caseSize * 0.29, 9, 15);
  const zBack = -T / 2;
  const zTop = T / 2 - 2;
  const round = a.caseShape === 'round';
  const insert = round && (a.bezel === 'diver' || a.bezel === 'gmt' || a.bezel === 'tachymeter');
  const bezelH = round ? (insert ? 1.9 : 1.6) : 1.9;
  const zBezelTop = zTop + bezelH;
  const halfW = a.caseShape === 'square' ? R * 0.8 : R;
  const halfH = a.caseShape === 'square' ? R * 1.04 : R;
  const Rb = R * 0.985;
  const Ro = round ? (insert ? R * 0.75 : a.bezel === 'fluted' ? R * 0.8 : R * 0.86) : R * 0.8;
  const zDial = round ? zTop - 1.0 : zTop + 0.02;
  const dial: DialFrame =
    a.caseShape === 'square' ? { round: false, hx: halfW - 2.6, hy: halfH - 2.6 } : { round: true, hx: Ro - 0.05, hy: Ro - 0.05 };
  const lugW = Math.round(a.caseSize * 0.5);
  const lugInner = halfH * 0.7;
  const lugOuter = halfH + 6.5;
  const len = lugOuter - lugInner;
  const yc = (lugInner + lugOuter) / 2;
  const zc = (zBack + zTop) / 2 + T * 0.1;
  const tilt = 0.2;
  const l = len / 2 - 2.2;
  const attach = { y: yc + l * Math.cos(tilt), z: zc - l * Math.sin(tilt) };
  const th = a.strap === 'bracelet' ? 3 : a.strap === 'nato' ? 1.3 : a.strap === 'rubber' ? 3.6 : 3.2;
  const az = 21;
  const strap = { ay: attach.y + 5, az, zc: zBack - 1.2 - az, th };
  const front = zBezelTop + 0.6;
  const backMost = strapOn ? strap.zc - az - th : zBack - 0.5;
  return {
    shape: a.caseShape,
    R,
    T,
    zBack,
    zTop,
    bezelH,
    zBezelTop,
    halfW,
    halfH,
    Rb,
    Ro,
    insert,
    zDial,
    dial,
    dialRef: Math.min(dial.hx, dial.hy),
    lugW,
    lug: { x: lugW / 2 + 1.6, yc, zc, len, h: T * 0.52, tilt },
    attach,
    crown: { x: halfW, z: (zBack + zTop) / 2 + 0.5, r: a.bezel === 'diver' ? 3.3 : 2.7 },
    strap,
    centerZ: (front + backMost) / 2,
    halfHeight: strapOn ? strap.ay + th : lugOuter + 1,
    halfDepth: (front - backMost) / 2,
    halfWidth: halfW + 7,
  };
}

function MetalMat({ m, rough }: { m: MetalSpec; rough?: number }) {
  return (
    <meshStandardMaterial
      color={m.color}
      metalness={1}
      roughness={clamp(rough ?? m.roughness, 0.04, 0.9)}
      side={THREE.DoubleSide}
      envMapIntensity={1.15}
    />
  );
}

// ---------------------------------------------------------------------------

function CaseBody({ a, d, metal }: { a: Appearance; d: Dims; metal: MetalSpec }) {
  const geo = useDisposable(() => {
    if (a.caseShape === 'round') {
      const { R, zBack, zTop, Ro, zDial } = d;
      return latheZ(
        [
          [0, zBack],
          [R * 0.74, zBack],
          [R * 0.84, zBack + 0.45],
          [R * 0.93, zBack + 1.4],
          [R, zBack + 2.8],
          [R, zTop - 0.7],
          [R * 0.993, zTop - 0.15],
          [R * 0.975, zTop],
          [Ro, zTop],
          [Ro, zDial - 0.1],
          [0, zDial - 0.1],
        ],
        160,
      );
    }
    const bevel = 1.0;
    const shape =
      a.caseShape === 'square'
        ? roundedRectShape(d.halfW - bevel, d.halfH - bevel, 3.2)
        : superellipseShape(d.halfW - bevel, d.halfH - bevel, 3.6);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: d.zTop - d.zBack - 2 * bevel,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 4,
      curveSegments: 64,
    });
    g.translate(0, 0, d.zBack + bevel);
    return g;
  }, [a.caseShape, d]);
  return (
    <mesh geometry={geo}>
      <MetalMat m={metal} rough={metal.roughness + 0.1} />
    </mesh>
  );
}

function Bezel({ a, d, metal }: { a: Appearance; d: Dims; metal: MetalSpec }) {
  const geo = useDisposable(() => {
    const { Ro, Rb, zTop, zBezelTop, bezelH } = d;
    if (a.caseShape !== 'round') {
      const bevel = 0.6;
      const shape =
        a.caseShape === 'square'
          ? roundedRectShape(d.halfW - bevel - 0.3, d.halfH - bevel - 0.3, 2.8)
          : superellipseShape(d.halfW - bevel - 0.3, d.halfH - bevel - 0.3, 3.6);
      shape.holes.push(a.caseShape === 'square' ? roundedRectPath(d.dial.hx + 0.2, d.dial.hy + 0.2, 2) : circlePath(d.Ro));
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: bezelH - 2 * bevel,
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 3,
        curveSegments: 64,
      });
      g.translate(0, 0, zTop + bevel);
      return g;
    }
    if (d.insert) {
      // rotating bezel with a coin edge
      return latheZ(
        [
          [Ro, zTop],
          [Rb, zTop],
          [Rb, zBezelTop - 0.25],
          [Rb - 0.3, zBezelTop],
          [Ro, zBezelTop],
          [Ro, zTop],
        ],
        480,
        (r, z, phi) => (r > Rb - 0.05 && z > zTop + 0.15 && z < zBezelTop - 0.2 ? [r - 0.28 * (0.5 + 0.5 * Math.cos(120 * phi)), z] : [r, z]),
      );
    }
    if (a.bezel === 'fluted') {
      const prof: [number, number][] = [
        [Ro, zTop],
        [Rb, zTop],
        [Rb, zTop + 0.45],
      ];
      for (let i = 1; i <= 10; i++) {
        const t = i / 10;
        prof.push([Rb - (Rb - Ro - 0.35) * t, zTop + 0.45 + (bezelH - 0.45) * t]);
      }
      prof.push([Ro, zBezelTop - 0.2], [Ro, zTop]);
      const N = 42;
      return latheZ(prof, 504, (r, z, phi) => {
        const k = Math.cos(N * phi);
        if (r > Ro + 0.3 && z > zTop + 0.2) return [r + 0.24 * k, z + 0.2 * k];
        if (r >= Rb - 0.01) return [r + 0.2 * k, z];
        return [r, z];
      });
    }
    const prof: [number, number][] = [
      [Ro, zTop],
      [Rb, zTop],
    ];
    for (let i = 0; i <= 12; i++) {
      const t = (i / 12) * (Math.PI / 2);
      prof.push([Ro + 0.35 + (Rb - Ro - 0.35) * Math.cos(t), zTop + 0.35 + (bezelH - 0.35) * Math.sin(t)]);
    }
    prof.push([Ro, zBezelTop - 0.25], [Ro, zTop]);
    return latheZ(prof, 160);
  }, [a.caseShape, a.bezel, d]);

  const insertTex = useDisposable(
    () =>
      d.insert ? toTexture(drawBezelInsert(a.bezel, a.bezelColor, a.bezelColor2, a.lumeColor, (d.Ro + 0.15) / (d.Rb - 0.55))) : null,
    [d, a.bezel, a.bezelColor, a.bezelColor2, a.lumeColor],
  );
  const insertGeo = useDisposable(() => (d.insert ? new THREE.RingGeometry(d.Ro + 0.15, d.Rb - 0.55, 256, 1) : null), [d]);

  return (
    <>
      <mesh geometry={geo}>
        <MetalMat m={metal} rough={a.caseShape === 'round' ? metal.roughness - 0.1 : metal.roughness + 0.08} />
      </mesh>
      {insertGeo && insertTex && (
        <mesh geometry={insertGeo} position={[0, 0, d.zBezelTop + 0.02]}>
          <meshStandardMaterial map={insertTex} metalness={0.3} roughness={0.25} />
        </mesh>
      )}
    </>
  );
}

function Lugs({ d, metal }: { d: Dims; metal: MetalSpec }) {
  const geo = useDisposable(() => new RoundedBoxGeometry(3, d.lug.len, d.lug.h, 3, 1.0), [d]);
  const bar = useDisposable(() => {
    const g = new THREE.CylinderGeometry(0.55, 0.55, d.lugW + 2.4, 12);
    g.rotateZ(Math.PI / 2);
    return g;
  }, [d]);
  return (
    <>
      {[-d.lug.x, d.lug.x].flatMap((x) =>
        [1, -1].map((s) => (
          <mesh key={`${x}:${s}`} geometry={geo} position={[x, s * d.lug.yc, d.lug.zc]} rotation={[-s * d.lug.tilt, 0, 0]}>
            <MetalMat m={metal} rough={metal.roughness + 0.06} />
          </mesh>
        )),
      )}
      {[1, -1].map((s) => (
        <mesh key={s} geometry={bar} position={[0, s * d.attach.y, d.attach.z]}>
          <MetalMat m={METALS.steel} />
        </mesh>
      ))}
    </>
  );
}

function Crown({ a, d, metal, chrono }: { a: Appearance; d: Dims; metal: MetalSpec; chrono: boolean }) {
  const crownGeo = useDisposable(() => {
    const r = d.crown.r;
    const g = new THREE.CylinderGeometry(r, r, 2.8, 96, 1);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const rr = Math.hypot(x, z);
      if (rr > r * 0.8) {
        const k = 1 - 0.07 * (0.5 + 0.5 * Math.cos(24 * Math.atan2(x, z)));
        pos.setXYZ(i, x * k, pos.getY(i), z * k);
      }
    }
    g.computeVertexNormals();
    return g;
  }, [d]);
  const guards = a.bezel === 'diver' && a.caseShape === 'round';
  const pushers = chrono
    ? [0.62, -0.62].map((ang) => {
        const base = a.caseShape === 'round' ? V3(Math.cos(ang) * d.halfW, Math.sin(ang) * d.halfW, 0) : V3(d.halfW, Math.sign(ang) * d.halfH * 0.45, 0);
        const dir = a.caseShape === 'round' ? V3(Math.cos(ang), Math.sin(ang), 0) : V3(1, 0, 0);
        const rot = Math.atan2(dir.y, dir.x) - Math.PI / 2;
        return { base, dir, rot };
      })
    : [];
  return (
    <group>
      <mesh position={[d.crown.x + 1.0, 0, d.crown.z]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[1.3, 1.3, 2.4, 24]} />
        <MetalMat m={metal} />
      </mesh>
      <mesh geometry={crownGeo} position={[d.crown.x + 3.4, 0, d.crown.z]} rotation={[0, 0, Math.PI / 2]}>
        <MetalMat m={metal} rough={metal.roughness - 0.05} />
      </mesh>
      {guards &&
        [1, -1].map((s) => (
          <mesh key={s} position={[d.crown.x + 0.6, s * (d.crown.r + 1.2), d.crown.z]}>
            <boxGeometry args={[3.6, 2, d.T * 0.42]} />
            <MetalMat m={metal} rough={metal.roughness + 0.06} />
          </mesh>
        ))}
      {pushers.map((p, i) => (
        <group key={i}>
          <mesh position={p.base.clone().addScaledVector(p.dir, 1.2).setZ(d.crown.z)} rotation={[0, 0, p.rot]}>
            <cylinderGeometry args={[1.1, 1.1, 2.6, 20]} />
            <MetalMat m={metal} />
          </mesh>
          <mesh position={p.base.clone().addScaledVector(p.dir, 2.9).setZ(d.crown.z)} rotation={[0, 0, p.rot]}>
            <cylinderGeometry args={[1.9, 1.9, 1.5, 32]} />
            <MetalMat m={metal} rough={0.1} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Dial({ watch, state, d }: { watch: Watch; state: WatchState; d: Dims }) {
  const a = watch.appearance;
  const features = useMemo(() => dialFeatures(watch), [watch.functions]);
  const moonKey = state.displayedMoonAge !== undefined ? Math.round(state.displayedMoonAge * 4) / 4 : 0;
  const tex = useDisposable(() => {
    const H = 1024;
    const W = d.dial.round ? 1024 : Math.round(1024 * (d.dial.hx / d.dial.hy));
    const [cv, ctx] = canvas(W, H);
    drawDial(ctx, W, H, {
      round: d.dial.round,
      color: a.dialColor,
      finish: a.dialFinish,
      indexStyle: a.indexStyle,
      handStyle: a.handStyle,
      accent: a.accentColor,
      lume: a.lumeColor,
      metal: handMetal(a.caseMaterial).color,
      brand: watch.brand,
      model: watch.model,
      movement: watch.movement,
      ...features,
      date: state.displayedDate,
      weekday: state.displayedWeekday,
      moonAge: moonKey,
    });
    return toTexture(cv);
  }, [
    d,
    a.dialColor,
    a.dialFinish,
    a.indexStyle,
    a.handStyle,
    a.accentColor,
    a.lumeColor,
    a.caseMaterial,
    watch.brand,
    watch.model,
    watch.movement,
    features,
    state.displayedDate,
    state.displayedWeekday,
    moonKey,
  ]);
  const geo = useDisposable(
    () =>
      d.dial.round
        ? new THREE.CircleGeometry(d.dial.hx, 128)
        : normalizeUVs(new THREE.ShapeGeometry(roundedRectShape(d.dial.hx, d.dial.hy, 2), 16)),
    [d],
  );
  const rehaut = useDisposable(
    () =>
      d.shape === 'round'
        ? latheZ(
            [
              [d.dial.hx - 0.01, d.zDial],
              [d.Ro, d.zTop + 0.05],
            ],
            128,
          )
        : null,
    [d],
  );
  return (
    <>
      <mesh geometry={geo} position={[0, 0, d.zDial]}>
        <meshStandardMaterial
          map={tex}
          roughness={a.dialFinish === 'matte' ? 0.78 : 0.4}
          metalness={a.dialFinish === 'sunburst' ? 0.3 : 0.05}
        />
      </mesh>
      {rehaut && (
        <mesh geometry={rehaut}>
          <meshStandardMaterial color={shade(a.dialColor, -0.25)} roughness={0.6} metalness={0.2} side={THREE.DoubleSide} />
        </mesh>
      )}
    </>
  );
}

type IndexKind = 'baton' | 'double' | 'dot' | 'tri' | 'big';

function Indices({ watch, d, hm }: { watch: Watch; d: Dims; hm: MetalSpec }) {
  const a = watch.appearance;
  const R = d.dialRef;
  const applied = a.indexStyle === 'baton' || a.indexStyle === 'dot';
  const layout = useMemo(() => dialLayout(dialFeatures(watch)), [watch.functions]);
  const H = 0.45;
  const geos = useDisposable(() => {
    const tri = (s: number, depth: number) => {
      const shape = new THREE.Shape([
        new THREE.Vector2(-0.075 * R * s, 0.075 * R * s),
        new THREE.Vector2(0.075 * R * s, 0.075 * R * s),
        new THREE.Vector2(0, -0.075 * R * s),
      ]);
      return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    };
    const dot = (r: number, h: number) => {
      const g = new THREE.CylinderGeometry(r, r, h, 32);
      g.rotateX(Math.PI / 2);
      return g;
    };
    const set = {
      baton: new THREE.BoxGeometry(0.045 * R, 0.16 * R, H),
      batonLume: new THREE.BoxGeometry(0.022 * R, 0.12 * R, 0.08),
      big: new THREE.BoxGeometry(0.065 * R, 0.18 * R, H),
      bigLume: new THREE.BoxGeometry(0.038 * R, 0.14 * R, 0.08),
      dot: dot(0.052 * R, H),
      dotLume: dot(0.039 * R, 0.08),
      tri: tri(1, H),
      triLume: tri(0.62, 0.08),
    };
    return { ...set, dispose: () => Object.values(set).forEach((g) => g.dispose()) };
  }, [R]);

  if (!applied) return null;
  const items: { h: number; x: number; y: number; ang: number; kind: IndexKind }[] = [];
  for (let h = 0; h < 12; h++) {
    if (layout.hidden.has(h)) continue;
    const ang = (h / 12) * TAU;
    const [x, y] = trackPoint(d.dial, ang, 0.79);
    const kind: IndexKind =
      a.indexStyle === 'baton' ? (h === 0 ? 'double' : 'baton') : h === 0 ? 'tri' : h % 3 === 0 ? 'big' : 'dot';
    items.push({ h, x, y, ang, kind });
  }
  const lumeMat = <meshStandardMaterial color={a.lumeColor} roughness={0.55} emissive={a.lumeColor} emissiveIntensity={0.08} />;
  const metalMat = <MetalMat m={hm} />;
  return (
    <group position={[0, 0, d.zDial]}>
      {items.map(({ h, x, y, ang, kind }) => (
        <group key={h} position={[x, y, 0]} rotation={[0, 0, -ang]}>
          {kind === 'double' &&
            [-0.034 * R, 0.034 * R].map((dx) => (
              <group key={dx} position={[dx, 0, 0]}>
                <mesh geometry={geos.baton} position={[0, 0, H / 2]}>
                  {metalMat}
                </mesh>
                <mesh geometry={geos.batonLume} position={[0, 0, H + 0.04]}>
                  {lumeMat}
                </mesh>
              </group>
            ))}
          {(kind === 'baton' || kind === 'big') && (
            <>
              <mesh geometry={kind === 'big' ? geos.big : geos.baton} position={[0, 0, H / 2]}>
                {metalMat}
              </mesh>
              <mesh geometry={kind === 'big' ? geos.bigLume : geos.batonLume} position={[0, 0, H + 0.04]}>
                {lumeMat}
              </mesh>
            </>
          )}
          {kind === 'dot' && (
            <>
              <mesh geometry={geos.dot} position={[0, 0, H / 2]}>
                {metalMat}
              </mesh>
              <mesh geometry={geos.dotLume} position={[0, 0, H + 0.04]}>
                {lumeMat}
              </mesh>
            </>
          )}
          {kind === 'tri' && (
            <>
              <mesh geometry={geos.tri}>{metalMat}</mesh>
              <mesh geometry={geos.triLume} position={[0, 0.01 * R, H]}>
                {lumeMat}
              </mesh>
            </>
          )}
        </group>
      ))}
    </group>
  );
}

function handGeometries(polys: Poly[], R: number, depth: number) {
  return polys.map((poly) => {
    const shape = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x * R, y * R)));
    return new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 1,
      curveSegments: 4,
    });
  });
}

function Hands({ watch, state, d, hm }: { watch: Watch; state: WatchState; d: Dims; hm: MetalSpec }) {
  const a = watch.appearance;
  const R = d.dialRef;
  const stateRef = useRef(state);
  stateRef.current = state;
  const hourRef = useRef<THREE.Group>(null);
  const minRef = useRef<THREE.Group>(null);
  const secRef = useRef<THREE.Group>(null);
  const gmtRef = useRef<THREE.Group>(null);
  const subSecRef = useRef<THREE.Group>(null);
  const sweep = isMechanical(watch.movement);
  const features = useMemo(() => dialFeatures(watch), [watch.functions]);
  const layout = useMemo(() => dialLayout(features), [features]);

  const geos = useDisposable(() => {
    const hour = handShape(a.handStyle, HANDS.hour.L, HANDS.hour.w, HANDS.hour.tail);
    const minute = handShape(a.handStyle, HANDS.minute.L, HANDS.minute.w, HANDS.minute.tail);
    const set = {
      hour: handGeometries(hour.body, R, 0.16),
      hourLume: hour.lume ? handGeometries([hour.lume], R, 0.06)[0] : null,
      minute: handGeometries(minute.body, R, 0.16),
      minuteLume: minute.lume ? handGeometries([minute.lume], R, 0.06)[0] : null,
      second: new THREE.BoxGeometry(Math.max(0.26, HANDS.second.w * R), (HANDS.second.L + HANDS.second.tail) * R, 0.1),
      gmt: new THREE.BoxGeometry(Math.max(0.24, HANDS.gmt.w * R), HANDS.gmt.L * R, 0.1),
      gmtTip: handGeometries(
        [
          [
            [0, (HANDS.gmt.L + 0.07) * 1],
            [0.05, HANDS.gmt.L - 0.03],
            [-0.05, HANDS.gmt.L - 0.03],
          ],
        ],
        R,
        0.08,
      )[0],
      sub: new THREE.BoxGeometry(0.22, SUBDIAL_R * R * 0.85, 0.08),
    };
    const all = [...set.hour, ...set.minute, set.hourLume, set.minuteLume, set.second, set.gmt, set.gmtTip, set.sub];
    return { ...set, dispose: () => all.forEach((g) => g?.dispose()) };
  }, [a.handStyle, R]);

  useFrame(() => {
    const s = stateRef.current;
    const nowMs = Date.now();
    const t = handsInstant(s, nowMs);
    let ms = t.getMilliseconds();
    if (s.running) ms = sweep ? Math.floor(ms / 125) * 125 : 0;
    const sec = t.getSeconds() + ms / 1000;
    const min = t.getMinutes() + sec / 60;
    const hr = (t.getHours() % 12) + min / 60;
    if (hourRef.current) hourRef.current.rotation.z = -(hr / 12) * TAU;
    if (minRef.current) minRef.current.rotation.z = -(min / 60) * TAU;
    if (secRef.current) secRef.current.rotation.z = -(sec / 60) * TAU;
    if (subSecRef.current) subSecRef.current.rotation.z = -(sec / 60) * TAU;
    // the GMT hand follows the second zone once one is picked, local time until then
    if (gmtRef.current) gmtRef.current.rotation.z = -((awayMinutes(s, nowMs) ?? t.getHours() * 60 + min) / 1440) * TAU;
  });

  const k = d.shape === 'round' ? 1 : 0.92;
  const z = (v: number) => d.zDial + v * k;
  const lume = <meshStandardMaterial color={a.lumeColor} roughness={0.5} emissive={a.lumeColor} emissiveIntensity={0.1} />;
  const accent = <meshStandardMaterial color={a.accentColor} roughness={0.35} metalness={0.2} />;

  return (
    <group>
      {features.gmt && (
        <group ref={gmtRef} position={[0, 0, z(0.5)]}>
          <mesh geometry={geos.gmt} position={[0, (HANDS.gmt.L * R) / 2, 0]}>
            {accent}
          </mesh>
          <mesh geometry={geos.gmtTip}>{accent}</mesh>
        </group>
      )}
      {layout.subdials.map(({ slot, kind }) => {
        const [sx, sy] = SUBDIAL_POS[slot];
        return (
          <group key={slot} position={[sx * R, sy * R, z(0.3)]}>
            <group ref={kind === 'seconds' ? subSecRef : undefined}>
              <mesh geometry={geos.sub} position={[0, (SUBDIAL_R * R * 0.85) / 2, 0]}>
                <MetalMat m={hm} />
              </mesh>
            </group>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.45, 0.45, 0.3, 16]} />
              <MetalMat m={hm} />
            </mesh>
          </group>
        );
      })}
      <group ref={hourRef} position={[0, 0, z(0.75)]}>
        {geos.hour.map((g, i) => (
          <mesh key={i} geometry={g}>
            <MetalMat m={hm} rough={i === 1 ? 0.3 : hm.roughness} />
          </mesh>
        ))}
        {geos.hourLume && (
          <mesh geometry={geos.hourLume} position={[0, 0, 0.18]}>
            {lume}
          </mesh>
        )}
      </group>
      <group ref={minRef} position={[0, 0, z(1.0)]}>
        {geos.minute.map((g, i) => (
          <mesh key={i} geometry={g}>
            <MetalMat m={hm} rough={i === 1 ? 0.3 : hm.roughness} />
          </mesh>
        ))}
        {geos.minuteLume && (
          <mesh geometry={geos.minuteLume} position={[0, 0, 0.18]}>
            {lume}
          </mesh>
        )}
      </group>
      {features.centralSeconds && (
        <group ref={secRef} position={[0, 0, z(1.3)]}>
          <mesh geometry={geos.second} position={[0, ((HANDS.second.L - HANDS.second.tail) * R) / 2, 0]}>
            {accent}
          </mesh>
          <mesh position={[0, -HANDS.second.tail * R * 0.75, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.04 * R, 0.04 * R, 0.12, 24]} />
            {accent}
          </mesh>
        </group>
      )}
      <mesh position={[0, 0, z(features.centralSeconds ? 1.42 : 1.28)]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.045 * R, 0.045 * R, 0.22, 24]} />
        {features.centralSeconds ? accent : <MetalMat m={hm} />}
      </mesh>
    </group>
  );
}

function Crystal({ a, d }: { a: Appearance; d: Dims }) {
  const geo = useDisposable(() => {
    if (a.caseShape === 'square') {
      const g = new THREE.ExtrudeGeometry(roundedRectShape(d.dial.hx + 0.2, d.dial.hy + 0.2, 2), { depth: 0.3, bevelEnabled: false });
      g.translate(0, 0, d.zBezelTop - 0.12);
      return g;
    }
    const g = new THREE.CylinderGeometry(d.Ro + 0.05, d.Ro + 0.05, 0.5, 128);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, d.zBezelTop - 0.2);
    return g;
  }, [a.caseShape, d]);
  return (
    <mesh geometry={geo} renderOrder={10}>
      <meshPhysicalMaterial
        color="#ffffff"
        transparent
        opacity={0.1}
        roughness={0.02}
        metalness={0}
        clearcoat={1}
        clearcoatRoughness={0}
        depthWrite={false}
        envMapIntensity={2.5}
      />
    </mesh>
  );
}

function Caseback({ watch, d, metal }: { watch: Watch; d: Dims; metal: MetalSpec }) {
  const material = CASE_MATERIALS.find((m) => m.value === watch.appearance.caseMaterial)?.label ?? '';
  const tex = useDisposable(() => {
    const ring = [watch.model, watch.reference && `Ref. ${watch.reference}`, watch.caliber && `Cal. ${watch.caliber}`, material, watch.waterResistanceM ? `Water resistant ${watch.waterResistanceM} m` : 'Water resistant']
      .filter(Boolean)
      .join('  •  ');
    return toTexture(drawCaseback(watch.brand, ring, watch.nickname || watch.year || ''));
  }, [watch.brand, watch.model, watch.reference, watch.caliber, watch.nickname, watch.year, watch.waterResistanceM, material]);
  const r = d.shape === 'round' ? d.R * 0.72 : Math.min(d.halfW, d.halfH) * 0.72;
  return (
    <mesh position={[0, 0, d.zBack - 0.03]} rotation={[0, Math.PI, 0]}>
      <circleGeometry args={[r, 96]} />
      <meshStandardMaterial map={tex} color={metal.color} metalness={1} roughness={0.3} />
    </mesh>
  );
}

// ---------------------------------------------------------------------------
// Strap or bracelet, looped as if around a wrist.

function frameAt(frames: Frame[], u: number): Frame {
  return frames[Math.round(clamp(u, 0, 1) * (frames.length - 1))];
}

function Bracelet({ frames, d, metal }: { frames: Frame[]; d: Dims; metal: MetalSpec }) {
  const total = frames[frames.length - 1].len;
  const pitch = 5.6;
  const rows = Math.max(4, Math.floor(total / pitch));
  const wc = d.lugW * 0.42;
  const gap = 0.35;
  const wo = (d.lugW - wc) / 2 - gap;
  const centreGeo = useDisposable(() => new RoundedBoxGeometry(wc, pitch - 0.5, d.strap.th + 0.4, 2, 0.7), [wc, d.strap.th]);
  const outerGeo = useDisposable(() => new RoundedBoxGeometry(wo, pitch - 0.5, d.strap.th, 2, 0.7), [wo, d.strap.th]);
  const centreRef = useRef<THREE.InstancedMesh>(null);
  const outerRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const c = centreRef.current;
    const o = outerRef.current;
    if (!c || !o) return;
    const m = new THREE.Matrix4();
    const X = V3(1, 0, 0);
    for (let i = 0; i < rows; i++) {
      const f = frameAt(frames, (i + 0.5) / rows);
      const taper = 1 - 0.16 * Math.sin(Math.PI * f.u);
      const q = frameQuaternion(f);
      const scale = V3(taper, 1, 1);
      c.setMatrixAt(i, m.compose(f.p, q, scale));
      [-1, 1].forEach((side, j) => {
        const p = f.p.clone().addScaledVector(X, side * (wc / 2 + gap + wo / 2) * taper);
        o.setMatrixAt(i * 2 + j, m.compose(p, q, scale));
      });
    }
    c.instanceMatrix.needsUpdate = true;
    o.instanceMatrix.needsUpdate = true;
  }, [frames, rows, wc, wo]);

  const clasp = frameAt(frames, 0.5);
  return (
    <>
      <instancedMesh key={`c${rows}`} ref={centreRef} args={[centreGeo, undefined, rows]} frustumCulled={false}>
        <MetalMat m={metal} rough={0.17} />
      </instancedMesh>
      <instancedMesh key={`o${rows}`} ref={outerRef} args={[outerGeo, undefined, rows * 2]} frustumCulled={false}>
        <MetalMat m={metal} rough={metal.roughness + 0.14} />
      </instancedMesh>
      <mesh position={clasp.p.clone().addScaledVector(clasp.n, 0.9)} quaternion={frameQuaternion(clasp)}>
        <boxGeometry args={[d.lugW * 0.78, 24, 1.2]} />
        <MetalMat m={metal} rough={0.12} />
      </mesh>
    </>
  );
}

function SoftStrap({ a, frames, d, metal }: { a: Appearance; frames: Frame[]; d: Dims; metal: MetalSpec }) {
  const tex = useDisposable(() => {
    const t = toTexture(drawStrap(a.strap, a.strapColor, a.accentColor));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }, [a.strap, a.strapColor, a.accentColor]);
  const nato = a.strap === 'nato';
  const width = (u: number) => (nato ? d.lugW - 0.4 : (d.lugW - 0.3) * (1 - 0.2 * Math.sin(Math.PI * u)));
  const geo = useDisposable(() => bandGeometry(frames, width, () => d.strap.th), [frames, a.strap, d]);
  const under = useDisposable(() => {
    if (!nato) return null;
    const { attach, zBack } = d;
    const pts = [
      V3(0, attach.y, attach.z),
      V3(0, attach.y * 0.55, zBack - 0.8),
      V3(0, 0, zBack - 0.9),
      V3(0, -attach.y * 0.55, zBack - 0.8),
      V3(0, -attach.y, attach.z),
    ];
    return bandGeometry(strapFrames(pts, V3(0, 0, d.strap.zc), 60), () => d.lugW - 0.6, () => 1.1);
  }, [nato, d]);

  const buckleAt = frameAt(frames, 0.45);
  const bw = width(0.45);
  const buckle = useDisposable(() => {
    const shape = roundedRectShape(bw / 2 + 1.4, 3.8, 1.2);
    shape.holes.push(roundedRectPath(bw / 2 + 0.35, 2.5, 0.8));
    return new THREE.ExtrudeGeometry(shape, { depth: 1.1, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.25, bevelSegments: 2 });
  }, [bw]);
  const keeperAt = frameAt(frames, 0.53);
  const kw = width(0.53);
  const keeper = useDisposable(() => {
    const th = d.strap.th;
    const shape = roundedRectShape(kw / 2 + 0.7, th / 2 + 0.7, 0.6);
    shape.holes.push(roundedRectPath(kw / 2 + 0.1, th / 2 + 0.1, 0.3));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 3.6, bevelEnabled: false });
    g.translate(0, 0, -1.8);
    return g;
  }, [kw, d.strap.th]);
  const keeperQ = useMemo(() => {
    const m = new THREE.Matrix4().makeBasis(V3(1, 0, 0), keeperAt.n, keeperAt.t.clone().negate());
    return new THREE.Quaternion().setFromRotationMatrix(m);
  }, [keeperAt]);

  const roughness = a.strap === 'leather' ? 0.62 : a.strap === 'rubber' ? 0.82 : 0.92;
  const strapMat = <meshStandardMaterial map={tex} roughness={roughness} metalness={0} side={THREE.DoubleSide} />;
  return (
    <>
      <mesh geometry={geo}>{strapMat}</mesh>
      {under && <mesh geometry={under}>{strapMat}</mesh>}
      <mesh geometry={buckle} position={buckleAt.p.clone().addScaledVector(buckleAt.n, d.strap.th / 2 - 0.2)} quaternion={frameQuaternion(buckleAt)}>
        <MetalMat m={metal} rough={0.12} />
      </mesh>
      <mesh geometry={keeper} position={keeperAt.p} quaternion={keeperQ}>
        {nato ? <MetalMat m={metal} rough={0.15} /> : <meshStandardMaterial color={shade(a.strapColor, -0.1)} roughness={roughness} />}
      </mesh>
    </>
  );
}

function Strap({ a, d, metal }: { a: Appearance; d: Dims; metal: MetalSpec }) {
  const frames = useMemo(() => {
    const { attach, strap } = d;
    const pts: THREE.Vector3[] = [V3(0, attach.y, attach.z), V3(0, attach.y + 1.4, attach.z - 3)];
    const phi0 = Math.asin(Math.min(0.97, (attach.y + 1.5) / strap.ay));
    const K = 48;
    for (let k = 0; k <= K; k++) {
      const phi = phi0 + ((TAU - 2 * phi0) * k) / K;
      pts.push(V3(0, strap.ay * Math.sin(phi), strap.zc + strap.az * Math.cos(phi)));
    }
    pts.push(V3(0, -attach.y - 1.4, attach.z - 3), V3(0, -attach.y, attach.z));
    return strapFrames(pts, V3(0, 0, strap.zc));
  }, [d]);
  if (a.strap === 'bracelet') return <Bracelet frames={frames} d={d} metal={metal} />;
  return <SoftStrap a={a} frames={frames} d={d} metal={metal} />;
}

// ---------------------------------------------------------------------------

export function WatchModel({ watch, state, d, showStrap }: { watch: Watch; state: WatchState; d: Dims; showStrap: boolean }) {
  const a = watch.appearance;
  const metal = METALS[a.caseMaterial];
  const hm = handMetal(a.caseMaterial);
  return (
    <group>
      <CaseBody a={a} d={d} metal={metal} />
      <Bezel a={a} d={d} metal={metal} />
      <Lugs d={d} metal={metal} />
      <Crown a={a} d={d} metal={metal} chrono={dialFeatures(watch).chronograph} />
      <Dial watch={watch} state={state} d={d} />
      <Indices watch={watch} d={d} hm={hm} />
      <Hands watch={watch} state={state} d={d} hm={hm} />
      <Crystal a={a} d={d} />
      <Caseback watch={watch} d={d} metal={metal} />
      {showStrap && <Strap a={a} d={d} metal={metal} />}
    </group>
  );
}
