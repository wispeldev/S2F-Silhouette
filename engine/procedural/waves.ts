import * as THREE from 'three';
import { createRng, randRange } from '../core/rng.ts';
import { tagSilhouetteGeometry } from './terrain.ts';

export interface WaveBandOptions {
  width: number;
  baseY: number;
  bottomY?: number;
  amplitude?: number;
  crestCount?: number;
  curlIntensity?: number;
  seed?: number | string;
}

export interface StylizedWavesOptions {
  width: number;
  baseY: number;
  bottomY?: number;
  bandCount?: number;
  amplitude?: number;
  seed?: number | string;
}

export interface WaveBandEntry {
  mesh: THREE.Mesh;
  baseY: number;
  phase: number;
  speed: number;
  bobAmp: number;
  surgeAmp: number;
}

export interface StylizedWavesRig {
  group: THREE.Group;
  bands: WaveBandEntry[];
}

/**
 * Creates a single curling stylized shadow-theater wave crest silhouette.
 */
export function createWaveBandMesh(
  material: THREE.Material,
  options: WaveBandOptions
): THREE.Mesh {
  const {
    width,
    baseY,
    bottomY = baseY - 5.5,
    amplitude = 0.55,
    crestCount = 5,
    curlIntensity = 0.28,
    seed = 'wave',
  } = options;

  const rng = createRng(seed);
  const hw = width * 0.5;
  const shape = new THREE.Shape();

  shape.moveTo(-hw, bottomY - baseY);

  const stepsPerCrest = 14;
  const totalSteps = crestCount * stepsPerCrest;
  const crestJitter = Array.from({ length: crestCount }, () => randRange(rng, 0.82, 1.22));

  for (let i = 0; i <= totalSteps; i++) {
    const u = i / totalSteps;
    const crestIdx = Math.min(crestCount - 1, Math.floor(u * crestCount));
    const localU = (u * crestCount) - crestIdx;
    const amp = amplitude * crestJitter[crestIdx];

    // Trochoidal curling wave profile: gentle back slope -> sharp forward-curling lip -> deep trough
    let xOffset = 0;
    let yOffset = 0;
    if (localU < 0.68) {
      const k = localU / 0.68;
      yOffset = Math.pow(k, 1.35) * amp;
      xOffset = Math.pow(k, 2.2) * curlIntensity * amp;
    } else if (localU < 0.82) {
      const k = (localU - 0.68) / 0.14;
      // Curling undercut beneath the crest tip
      yOffset = amp * (1 - k * 0.62);
      xOffset = curlIntensity * amp * (1 - k * 1.35);
    } else {
      const k = (localU - 0.82) / 0.18;
      yOffset = amp * (0.38 - Math.sin(k * Math.PI * 0.5) * 0.38);
      xOffset = -curlIntensity * amp * 0.35 * (1 - k);
    }

    const px = -hw + u * width + xOffset;
    const py = yOffset;
    if (i === 0) shape.lineTo(px, py);
    else shape.lineTo(px, py);
  }

  shape.lineTo(hw, bottomY - baseY);
  shape.closePath();

  const geo = tagSilhouetteGeometry(new THREE.ShapeGeometry(shape, 1), {
    windWeight: (_x, y) => Math.max(0, Math.min(1, y / Math.max(0.2, amplitude))) * 0.2,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = baseY;
  mesh.name = 'WaveBand';
  return mesh;
}

/**
 * Generates multi-layered curling shadow-theater waves & water shimmer bands.
 */
export function createStylizedWaves(
  bandMaterials: THREE.Material | THREE.Material[],
  options: StylizedWavesOptions
): StylizedWavesRig {
  const {
    width,
    baseY,
    bottomY = baseY - 6,
    bandCount = 4,
    amplitude = 0.52,
    seed = 'waves',
  } = options;

  const group = new THREE.Group();
  group.name = 'StylizedWaves';
  const bands: WaveBandEntry[] = [];

  for (let b = 0; b < bandCount; b++) {
    const t = bandCount === 1 ? 0 : b / (bandCount - 1);
    const mat = Array.isArray(bandMaterials)
      ? bandMaterials[Math.min(b, bandMaterials.length - 1)]
      : bandMaterials;

    // Back bands sit slightly higher & flatter; foreground bands dip lower with bolder crests
    const y = baseY + (1 - t) * 0.55 - t * 0.45;
    const bandAmp = amplitude * (0.65 + t * 0.55);
    const mesh = createWaveBandMesh(mat, {
      width: width * 1.15,
      baseY: y,
      bottomY,
      amplitude: bandAmp,
      crestCount: 6 - Math.min(2, Math.floor(t * 2)),
      curlIntensity: 0.25 + t * 0.14,
      seed: `${seed}-${b}`,
    });
    mesh.position.z = t * 0.45;
    group.add(mesh);

    bands.push({
      mesh,
      baseY: y,
      phase: b * 1.37,
      speed: 0.9 + t * 0.45,
      bobAmp: 0.08 + t * 0.06,
      surgeAmp: 0.32 + t * 0.22,
    });
  }

  return { group, bands };
}

/**
 * Deterministically animates stylized wave bands at any timeline timestamp t.
 */
export function updateStylizedWaves(rig: StylizedWavesRig, t: number): void {
  for (let i = 0; i < rig.bands.length; i++) {
    const band = rig.bands[i];
    const p = t * band.speed + band.phase;
    band.mesh.position.y = band.baseY + Math.sin(p) * band.bobAmp;
    band.mesh.position.x = Math.cos(p * 0.72) * band.surgeAmp;
  }
}
