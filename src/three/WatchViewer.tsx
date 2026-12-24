import * as THREE from 'three';
import { ReactNode, Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Float, Lightformer, OrbitControls } from '@react-three/drei';
import { Watch } from '../types';
import { WatchState } from '../lib/simulate';
import { Dims, WatchModel, computeDims } from './WatchModel';

export type ViewName = 'front' | 'side' | 'back';
const VIEW_ANGLE: Record<ViewName, number> = { front: 0, side: -Math.PI / 2, back: Math.PI };
const FOV = 30;

function Turntable({ spin, view, centerZ, children }: { spin: boolean; view?: ViewName; centerZ: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    if (spin) g.rotation.y += Math.min(dt, 0.05) * 0.5;
    else if (view) {
      const target = VIEW_ANGLE[view];
      const diff = ((((target - g.rotation.y) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      g.rotation.y += diff * Math.min(1, dt * 5);
    }
  });
  return (
    <group ref={ref}>
      <group position={[0, 0, -centerZ]}>{children}</group>
    </group>
  );
}

/** Frames the watch whenever its size, the strap toggle or the canvas aspect changes. */
function CameraRig({ d, resetKey }: { d: Dims; resetKey: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update(): void } | null;
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const vHalf = THREE.MathUtils.degToRad(FOV / 2);
    const hHalf = Math.atan(Math.tan(vHalf) * aspect);
    const halfH = d.halfHeight + 4;
    const halfW = Math.max(d.halfWidth, d.halfDepth) + 4;
    const dist = Math.max(halfH / Math.tan(vHalf), halfW / Math.tan(hHalf)) * 1.12 + d.halfDepth;
    camera.position.set(0, dist * 0.12, dist);
    camera.near = 1;
    camera.far = dist * 6;
    camera.updateProjectionMatrix();
    if (controls) {
      controls.target.set(0, 0, 0);
      controls.update();
    }
  }, [camera, controls, d, size.width, size.height, resetKey]);
  return null;
}

export interface ViewerProps {
  watch: Watch;
  state: WatchState;
  spin?: boolean;
  view?: ViewName;
  showStrap?: boolean;
  resetKey?: number;
  onInteract?: () => void;
}

export function WatchViewer({ watch, state, spin = true, view, showStrap = true, resetKey = 0, onInteract }: ViewerProps) {
  const a = watch.appearance;
  const d = useMemo(() => computeDims(a, showStrap), [a, showStrap]);
  return (
    <Canvas dpr={[1, 2]} camera={{ fov: FOV, position: [0, 20, 180], near: 1, far: 2000 }} gl={{ antialias: true, alpha: true }}>
      <ambientLight intensity={0.35} />
      <directionalLight position={[60, 90, 140]} intensity={1.3} />
      <directionalLight position={[-90, -30, -80]} intensity={0.45} color="#cfd8ff" />
      <Suspense fallback={null}>
        <Environment resolution={256} frames={1}>
          <Lightformer intensity={2} rotation-x={Math.PI / 2} position={[0, 4, -9]} scale={[10, 1, 1]} />
          <Lightformer intensity={2} rotation-x={Math.PI / 2} position={[0, 4, -6]} scale={[10, 1, 1]} />
          <Lightformer intensity={2} rotation-x={Math.PI / 2} position={[0, 4, -3]} scale={[10, 1, 1]} />
          <Lightformer intensity={2} rotation-x={Math.PI / 2} position={[0, 4, 0]} scale={[10, 1, 1]} />
          <Lightformer intensity={2} rotation-x={Math.PI / 2} position={[0, 4, 3]} scale={[10, 1, 1]} />
          <Lightformer intensity={2} rotation-y={Math.PI / 2} position={[-50, 2, 0]} scale={[100, 2, 1]} />
          <Lightformer intensity={2} rotation-y={-Math.PI / 2} position={[50, 2, 0]} scale={[100, 2, 1]} />
          <Lightformer form="ring" color="#ffe2b8" intensity={5} scale={2.5} position={[10, 5, 10]} onUpdate={(self) => self.lookAt(0, 0, 0)} />
          <Lightformer form="rect" color="#bcd2ff" intensity={1.5} scale={[6, 6, 1]} position={[-8, -4, 8]} onUpdate={(self) => self.lookAt(0, 0, 0)} />
          {/* soft box behind the camera, so flat polished faces pointing at you aren't black */}
          <Lightformer form="rect" color="#ffffff" intensity={0.9} scale={[9, 4, 1]} position={[2, 3, 9]} onUpdate={(self) => self.lookAt(0, 0, 0)} />
        </Environment>
      </Suspense>
      <Float speed={1.3} rotationIntensity={0.15} floatIntensity={12} floatingRange={[-0.6, 0.6]}>
        <Turntable spin={spin} view={view} centerZ={d.centerZ}>
          <WatchModel watch={watch} state={state} d={d} showStrap={showStrap} />
        </Turntable>
      </Float>
      <ContactShadows position={[0, -d.halfHeight - 7, 0]} opacity={0.5} scale={d.halfHeight * 5} blur={2.6} far={d.halfHeight * 2} resolution={512} color="#000000" />
      <OrbitControls makeDefault enablePan={false} minDistance={30} maxDistance={600} onStart={onInteract} />
      <CameraRig d={d} resetKey={resetKey} />
    </Canvas>
  );
}
