import { CaseMaterial } from '../types';

export interface MetalSpec {
  color: string;
  roughness: number;
}

export const METALS: Record<CaseMaterial, MetalSpec> = {
  steel: { color: '#d9dce1', roughness: 0.2 },
  titanium: { color: '#a9adb2', roughness: 0.4 },
  'yellow-gold': { color: '#e9c46f', roughness: 0.18 },
  'rose-gold': { color: '#ecb39a', roughness: 0.18 },
  'black-dlc': { color: '#2b2c30', roughness: 0.36 },
  bronze: { color: '#b98256', roughness: 0.38 },
};

/** Hands and applied indices: polished metal that matches the case. */
export function handMetal(m: CaseMaterial): MetalSpec {
  // A little roughness keeps small flat parts from mirroring the dark studio and going black.
  if (m === 'black-dlc' || m === 'titanium') return { color: '#e3e5e8', roughness: 0.24 };
  if (m === 'bronze') return { color: '#d8a46f', roughness: 0.26 };
  return { color: METALS[m].color, roughness: 0.22 };
}
