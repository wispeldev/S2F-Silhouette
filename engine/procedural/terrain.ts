import * as THREE from 'three';
import { createRng, fbm1D, hashCoords, randRange } from '../core/rng.ts';
import { MaterialClass, PlaneId15, TerrainContactSolver, WalkHeightFn } from '../core/types.ts';

const MATERIAL_CLASS_ID: Record<MaterialClass, number> = {
  'velvet-paper': 0,
  'stone-strata': 1,
  'rock-strata': 1,
  'gnarled-bark': 2,
  'carved-wood': 3,
  'hammered-metal': 4,
  'burnished-armor': 4,
  'woven-felt': 5,
  'velvet-curtain': 5,
};

export interface CanyonMonolithOptions {
  width?: number;
  height?: number;
  bottomY?: number;
  seed?: number | string;
}

export interface RidgeOptions {
  width: number;
  baseY: number;
  bottomY?: number;
  maxHeight: number;
  minHeight?: number;
  seed?: number | string;
  segments?: number;
  octaves?: number;
  jaggedness?: number;
  /** Optional normalized center dip [0..1] for carving a central valley pass */
  valleyDip?: number;
  valleyCenter?: number;
  valleyWidth?: number;
  /** Optional peak bias [-1..1] to push main mountain mass left or right */
  peakBias?: number;
  extrudeDepth?: number;
}

export interface CanyonCliffOptions {
  side: 'left' | 'right';
  xStart: number;
  xEnd: number;
  topY: number;
  bottomY: number;
  ledgeY?: number;
  seed?: number | string;
  overhang?: number;
  strataCount?: number;
}

export interface SteppedPathwayOptions {
  xStart: number;
  xEnd: number;
  bottomY: number;
  heightFn: WalkHeightFn;
  stepWidth?: number;
  stepThickness?: number;
  fence?: boolean;
  fenceHeight?: number;
  postSpacing?: number;
  seed?: number | string;
}

export interface DesertDunesOptions {
  width: number;
  baseY: number;
  bottomY?: number;
  amplitude: number;
  crestCount?: number;
  skew?: number;
  seed?: number | string;
  segments?: number;
}

export interface WalkSpan {
  xStart: number;
  xEnd: number;
  fn: WalkHeightFn;
}

/**
 * Sets standard silhouette geometry attributes (`aWindWeight`, `aEmissive`, `aSurfaceType`)
 * and optional world-space UV projection so ShadowSilhouetteMaterial applies wind sway,
 * emissive glow, and procedural lit-zone surface relief cleanly.
 */
export function tagSilhouetteGeometry(
  geometry: THREE.BufferGeometry,
  options: {
    windWeight?: number | ((x: number, y: number) => number);
    emissive?: number;
    surfaceType?: MaterialClass | number;
    uvScale?: number;
  } = {}
): THREE.BufferGeometry {
  const pos = geometry.getAttribute('position');
  if (!pos) return geometry;
  const count = pos.count;
  const windAttr = new Float32Array(count);
  const emissiveAttr = new Float32Array(count);
  const surfaceAttr = new Float32Array(count);
  const emissiveVal = options.emissive ?? 0;
  const surfaceVal =
    options.surfaceType === undefined
      ? -1
      : typeof options.surfaceType === 'number'
        ? options.surfaceType
        : MATERIAL_CLASS_ID[options.surfaceType];

  const uvAttr = geometry.getAttribute('uv');
  const uvScale = options.uvScale;

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    windAttr[i] =
      typeof options.windWeight === 'function'
        ? options.windWeight(x, y)
        : (options.windWeight ?? 0);
    emissiveAttr[i] = emissiveVal;
    surfaceAttr[i] = surfaceVal;
    if (uvScale !== undefined && uvAttr) {
      uvAttr.setXY(i, x * uvScale, y * uvScale);
    }
  }
  if (uvScale !== undefined && uvAttr) {
    uvAttr.needsUpdate = true;
  }

  geometry.setAttribute('aWindWeight', new THREE.BufferAttribute(windAttr, 1));
  geometry.setAttribute('aEmissive', new THREE.BufferAttribute(emissiveAttr, 1));
  geometry.setAttribute('aSurfaceType', new THREE.BufferAttribute(surfaceAttr, 1));
  return geometry;
}

/**
 * Builds a closed 2D silhouette BufferGeometry from a top polyline and a bottom baseline.
 */
export function buildProfileGeometry(
  points: Array<{ x: number; y: number }>,
  bottomY: number,
  extrudeDepth = 0
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  if (points.length < 2) {
    return new THREE.BufferGeometry();
  }

  shape.moveTo(points[0].x, bottomY);
  shape.lineTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i].x, points[i].y);
  }
  shape.lineTo(points[points.length - 1].x, bottomY);
  shape.closePath();

  const geo =
    extrudeDepth > 0.001
      ? new THREE.ExtrudeGeometry(shape, {
          depth: extrudeDepth,
          bevelEnabled: false,
          curveSegments: 1,
        })
      : new THREE.ShapeGeometry(shape, 1);

  if (extrudeDepth > 0.001) {
    geo.translate(0, 0, -extrudeDepth * 0.5);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Ridged multi-octave noise in [0, 1] producing sharp alpine crests and rocky spurs.
 */
function ridgedNoise1D(x: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  let norm = 0;
  let weight = 1;

  for (let o = 0; o < octaves; o++) {
    const n = fbm1D(x * freq, 2, seed + o * 131);
    let signal = 1 - Math.abs(n * 2 - 1);
    signal = signal * signal * weight;
    weight = Math.max(0.15, Math.min(1, signal * 1.4));
    sum += signal * amp;
    norm += amp;
    amp *= 0.48;
    freq *= 2.15;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Generates a jagged multi-octave mountain ridge silhouette with optional central valley notch.
 */
export function createRidgeSilhouette(
  material: THREE.Material,
  options: RidgeOptions
): THREE.Mesh {
  const {
    width,
    baseY,
    bottomY = baseY - 18,
    maxHeight,
    minHeight = 0.4,
    seed = 'ridge',
    segments = 160,
    octaves = 5,
    jaggedness = 0.65,
    valleyDip = 0,
    valleyCenter = 0.5,
    valleyWidth = 0.24,
    peakBias = 0,
    extrudeDepth = 0,
  } = options;

  const numSeed = typeof seed === 'string' ? hashCoords(seed.length, seed.charCodeAt(0) || 1, 71) : seed;
  const points: Array<{ x: number; y: number }> = [];
  const halfW = width * 0.5;

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const x = -halfW + u * width;

    const broad = fbm1D(u * 2.4 + 1.3, 3, numSeed);
    const sharp = ridgedNoise1D(u * 4.2 + 0.7, octaves, numSeed + 997);
    const crag = fbm1D(u * 14.0, 2, numSeed + 313) * 0.14;

    let h = broad * (1 - jaggedness) + sharp * jaggedness + crag;

    // Apply optional directional peak bias
    if (peakBias !== 0) {
      const biasFactor = 0.75 + 0.5 * ((u - 0.5) * peakBias + 0.5);
      h *= Math.max(0.35, biasFactor);
    }

    // Carve central backlit gorge / valley pass if requested
    if (valleyDip > 0) {
      const dist = (u - valleyCenter) / Math.max(0.05, valleyWidth);
      const carve = Math.exp(-dist * dist * 1.8) * valleyDip;
      h *= Math.max(0.08, 1 - carve);
    }

    const y = baseY + minHeight + h * maxHeight;
    points.push({ x, y });
  }

  const geo = buildProfileGeometry(points, bottomY, extrudeDepth);
  tagSilhouetteGeometry(geo, { windWeight: 0, emissive: 0 });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'RidgeSilhouette';
  return mesh;
}

/**
 * Generates steep canyon cliffs with layered geological strata, undercuts, and rock spires.
 */
export function createCanyonCliff(
  material: THREE.Material,
  options: CanyonCliffOptions
): THREE.Group {
  const {
    side,
    xStart,
    xEnd,
    topY,
    bottomY,
    ledgeY = topY - (topY - bottomY) * 0.18,
    seed = 'cliff',
    overhang = 1.15,
    strataCount = 5,
  } = options;

  const rng = createRng(`${seed}-${side}`);
  const group = new THREE.Group();
  group.name = `CanyonCliff_${side}`;

  const shape = new THREE.Shape();
  const outerX = side === 'left' ? xStart : xEnd;
  const innerX = side === 'left' ? xEnd : xStart;
  const dir = side === 'left' ? 1 : -1;

  // Start at outer bottom corner
  shape.moveTo(outerX, bottomY);
  shape.lineTo(outerX, topY + randRange(rng, 0.4, 1.4));

  // Jagged upper cliff crest walking toward the canyon edge
  const crestSteps = 12;
  for (let i = 1; i <= crestSteps; i++) {
    const t = i / crestSteps;
    const x = THREE.MathUtils.lerp(outerX, innerX, t);
    const stepDrop = Math.pow(t, 1.45) * (topY - ledgeY);
    const crag = (fbm1D(t * 6.5, 3, Math.floor(rng() * 10000)) - 0.45) * 1.1;
    const spire = i === 3 || i === 7 ? randRange(rng, 0.35, 1.0) : 0;
    shape.lineTo(x, topY - stepDrop + crag + spire);
  }

  // Steep undercut cliff wall descending into the gorge
  const wallSteps = 16;
  for (let i = 1; i <= wallSteps; i++) {
    const t = i / wallSteps;
    const y = THREE.MathUtils.lerp(ledgeY, bottomY, t);
    // Slight overhang near the top, wider talus flare at bottom
    const overhangOffset =
      Math.sin(t * Math.PI * 0.85) * overhang * 0.45 * dir -
      Math.pow(t, 2.2) * overhang * 0.85 * dir;
    const strataJut =
      Math.sin(t * strataCount * Math.PI * 2) * 0.22 * dir +
      randRange(rng, -0.28, 0.28);
    shape.lineTo(innerX + overhangOffset + strataJut, y);
  }

  shape.lineTo(outerX, bottomY);
  shape.closePath();

  const cliffGeo = tagSilhouetteGeometry(new THREE.ShapeGeometry(shape, 1), {
    windWeight: 0,
    emissive: 0,
    surfaceType: 'stone-strata',
    uvScale: 0.25,
  });
  const cliffMesh = new THREE.Mesh(cliffGeo, material);
  cliffMesh.name = 'CliffMass';
  group.add(cliffMesh);

  // Add craggy foreground rock spires and mossy talus boulders near the base/rim
  const spireCount = 4;
  for (let s = 0; s < spireCount; s++) {
    const spireW = randRange(rng, 0.7, 1.8);
    const spireH = randRange(rng, 1.2, 3.2);
    const sx = THREE.MathUtils.lerp(outerX, innerX, randRange(rng, 0.25, 0.92));
    const sy = THREE.MathUtils.lerp(bottomY + 0.5, ledgeY - 0.5, s / spireCount);

    const spireShape = new THREE.Shape();
    spireShape.moveTo(-spireW * 0.6, 0);
    spireShape.lineTo(-spireW * 0.35, spireH * 0.55);
    spireShape.lineTo(-spireW * 0.08, spireH);
    spireShape.lineTo(spireW * 0.16, spireH * 0.82);
    spireShape.lineTo(spireW * 0.55, 0);
    spireShape.closePath();

    const spireGeo = tagSilhouetteGeometry(new THREE.ShapeGeometry(spireShape, 1));
    const spireMesh = new THREE.Mesh(spireGeo, material);
    spireMesh.position.set(sx, sy, (s % 2 === 0 ? 1 : -1) * 0.04);
    spireMesh.rotation.z = randRange(rng, -0.18, 0.18);
    group.add(spireMesh);
  }

  return group;
}

/**
 * Generates a stepped stone pathway with individual stone treads and wooden rail fences
 * aligned precisely to the provided WalkHeightFn.
 */
export function createSteppedPathway(
  material: THREE.Material,
  options: SteppedPathwayOptions
): THREE.Group {
  const {
    xStart,
    xEnd,
    bottomY,
    heightFn,
    stepWidth = 0.62,
    stepThickness = 0.22,
    fence = true,
    fenceHeight = 0.88,
    postSpacing = 1.25,
    seed = 'pathway',
  } = options;

  const rng = createRng(seed);
  const group = new THREE.Group();
  group.name = 'SteppedPathway';

  const left = Math.min(xStart, xEnd);
  const right = Math.max(xStart, xEnd);
  const span = Math.max(0.5, right - left);

  // 1. Continuous rock/earth embankment beneath the pathway
  const profileSamples = Math.max(24, Math.ceil(span * 4));
  const profilePts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= profileSamples; i++) {
    const x = left + (i / profileSamples) * span;
    profilePts.push({ x, y: heightFn(x) - 0.04 });
  }
  const baseGeo = tagSilhouetteGeometry(buildProfileGeometry(profilePts, bottomY, 0), {
    surfaceType: 'stone-strata',
    uvScale: 0.28,
  });
  const baseMesh = new THREE.Mesh(baseGeo, material);
  baseMesh.name = 'PathwayEmbankment';
  // Prevent ground embankment slab from projecting a giant wall shadow behind L5 actors
  baseMesh.userData.castShadow = false;
  group.add(baseMesh);

  // 2. Sculpted stone step treads / flagstones protruding along sloped sections
  const stepCount = Math.max(2, Math.floor(span / stepWidth));
  for (let i = 0; i < stepCount; i++) {
    const cx = left + (i + 0.5) * (span / stepCount);
    const y0 = heightFn(cx - stepWidth * 0.4);
    const y1 = heightFn(cx + stepWidth * 0.4);
    const cy = (y0 + y1) * 0.5;
    const slope = Math.abs(y1 - y0);

    // Build stone slab silhouette (slightly beveled / irregular stone edge)
    const w = stepWidth * randRange(rng, 0.88, 1.06);
    const h = stepThickness + slope * 0.4;
    const stoneShape = new THREE.Shape();
    stoneShape.moveTo(-w * 0.52, -h);
    stoneShape.lineTo(-w * 0.48, 0.02);
    stoneShape.lineTo(0, randRange(rng, -0.015, 0.025));
    stoneShape.lineTo(w * 0.5, 0.01);
    stoneShape.lineTo(w * 0.54, -h * 0.9);
    stoneShape.closePath();

    const stoneGeo = tagSilhouetteGeometry(new THREE.ShapeGeometry(stoneShape, 1));
    const stone = new THREE.Mesh(stoneGeo, material);
    stone.position.set(cx, cy, 0.02);
    group.add(stone);
  }

  // 3. Wooden rail fence (leaning rustic posts + sagging top/mid rails + diagonal braces)
  if (fence) {
    const postCount = Math.max(2, Math.floor(span / postSpacing) + 1);
    const postTops: Array<{ x: number; y: number }> = [];

    for (let p = 0; p < postCount; p++) {
      const px = left + (p / (postCount - 1)) * span;
      const py = heightFn(px);
      const tilt = randRange(rng, -0.09, 0.09);
      const h = fenceHeight * randRange(rng, 0.9, 1.08);
      const w = 0.075;

      const postShape = new THREE.Shape();
      postShape.moveTo(-w * 0.65, -0.15);
      postShape.lineTo(-w * 0.5, h);
      postShape.lineTo(w * 0.48, h * 0.96);
      postShape.lineTo(w * 0.65, -0.15);
      postShape.closePath();

      const postGeo = tagSilhouetteGeometry(new THREE.ShapeGeometry(postShape, 1));
      const post = new THREE.Mesh(postGeo, material);
      post.position.set(px, py, 0.03);
      post.rotation.z = tilt;
      group.add(post);

      postTops.push({
        x: px - Math.sin(tilt) * h,
        y: py + Math.cos(tilt) * h,
      });
    }

    // Twin rails between consecutive posts (upper rail + lower rail)
    for (let p = 0; p < postTops.length - 1; p++) {
      const a = postTops[p];
      const b = postTops[p + 1];
      for (const frac of [0.88, 0.48]) {
        const yA = THREE.MathUtils.lerp(heightFn(a.x), a.y, frac);
        const yB = THREE.MathUtils.lerp(heightFn(b.x), b.y, frac);
        const railMesh = createRibbonSegment(
          material,
          a.x,
          yA,
          b.x,
          yB,
          0.045,
          0.035,
          0.025
        );
        group.add(railMesh);
      }
    }
  }

  return group;
}

/**
 * Helper to create a slightly sagging/curved silhouette ribbon between two 2D points.
 */
export function createRibbonSegment(
  material: THREE.Material,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  sag = 0.03,
  zOffset = 0,
  segments = 6
): THREE.Mesh {
  const ptsTop: THREE.Vector2[] = [];
  const ptsBot: THREE.Vector2[] = [];
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.max(1e-4, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const halfT = thickness * 0.5;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const cx = x0 + dx * t;
    const cy = y0 + dy * t - Math.sin(t * Math.PI) * sag;
    ptsTop.push(new THREE.Vector2(cx + nx * halfT, cy + ny * halfT));
    ptsBot.push(new THREE.Vector2(cx - nx * halfT, cy - ny * halfT));
  }

  const shape = new THREE.Shape();
  shape.moveTo(ptsTop[0].x, ptsTop[0].y);
  for (let i = 1; i < ptsTop.length; i++) {
    shape.lineTo(ptsTop[i].x, ptsTop[i].y);
  }
  for (let i = ptsBot.length - 1; i >= 0; i--) {
    shape.lineTo(ptsBot[i].x, ptsBot[i].y);
  }
  shape.closePath();

  const geo = tagSilhouetteGeometry(new THREE.ShapeGeometry(shape, 1));
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.z = zOffset;
  return mesh;
}

/**
 * Evaluates a curved wind-swept desert dune elevation curve at X.
 */
export function evaluateDuneHeight(
  x: number,
  options: Pick<DesertDunesOptions, 'baseY' | 'amplitude' | 'crestCount' | 'skew' | 'width'>
): number {
  const width = options.width || 40;
  const crestCount = options.crestCount ?? 3;
  const skew = options.skew ?? 0.35;
  const phase = (x / width + 0.5) * Math.PI * 2 * crestCount;
  // Asymmetric windward/slip-face dune wave
  const primary = Math.sin(phase + skew * Math.sin(phase));
  const secondary = Math.sin(phase * 0.47 + 1.1) * 0.45;
  return options.baseY + (primary * 0.62 + secondary * 0.38 + 0.5) * options.amplitude;
}

/**
 * Creates sweeping stylized desert dune silhouettes with crisp windward ridges.
 */
export function createDesertDunes(
  material: THREE.Material,
  options: DesertDunesOptions
): THREE.Mesh {
  const {
    width,
    baseY,
    bottomY = baseY - 14,
    amplitude,
    crestCount = 3,
    skew = 0.35,
    segments = 140,
  } = options;

  const points: Array<{ x: number; y: number }> = [];
  const halfW = width * 0.5;
  for (let i = 0; i <= segments; i++) {
    const x = -halfW + (i / segments) * width;
    const y = evaluateDuneHeight(x, { width, baseY, amplitude, crestCount, skew });
    points.push({ x, y });
  }

  const geo = tagSilhouetteGeometry(buildProfileGeometry(points, bottomY, 0));
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'DesertDunes';
  return mesh;
}

/**
 * Builds a smooth piecewise-linear + cubic-hermite WalkHeightFn from control waypoints.
 */
export function createPathWalkHeight(
  waypoints: Array<{ x: number; y: number }>,
  stairStepSize = 0
): WalkHeightFn {
  const sorted = [...waypoints].sort((a, b) => a.x - b.x);
  return (x: number): number => {
    if (sorted.length === 0) return 0;
    if (x <= sorted[0].x) return sorted[0].y;
    if (x >= sorted[sorted.length - 1].x) return sorted[sorted.length - 1].y;

    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (x >= a.x && x <= b.x) {
        const span = Math.max(1e-5, b.x - a.x);
        const t = (x - a.x) / span;
        // Smoothstep blend for organic slopes
        const s = t * t * (3 - 2 * t);
        let y = a.y + (b.y - a.y) * s;
        if (stairStepSize > 0) {
          const steps = Math.max(1, Math.round(span / stairStepSize));
          const quantized = Math.floor(t * steps) / steps + ((t * steps) % 1) * 0.22 / steps;
          y = a.y + (b.y - a.y) * Math.min(1, quantized);
        }
        return y;
      }
    }
    return sorted[sorted.length - 1].y;
  };
}

/**
 * Exact catenary/parabolic deck height function matching the suspension bridge builder.
 */
export function createBridgeWalkHeight(
  leftX: number,
  leftY: number,
  rightX: number,
  rightY: number,
  sag: number
): WalkHeightFn {
  const span = Math.max(1e-4, rightX - leftX);
  return (x: number): number => {
    const t = Math.max(0, Math.min(1, (x - leftX) / span));
    const linearY = leftY + (rightY - leftY) * t;
    // Parabolic approximation to catenary droop, zero at abutments
    const droop = 4 * t * (1 - t) * sag;
    return linearY - droop;
  };
}

/**
 * Composes multiple horizontal X-spans into a single continuous WalkHeightFn.
 */
export function createCompositeWalkHeight(spans: WalkSpan[]): WalkHeightFn {
  const ordered = [...spans].sort((a, b) => a.xStart - b.xStart);
  return (x: number): number => {
    if (ordered.length === 0) return 0;
    if (x <= ordered[0].xStart) return ordered[0].fn(ordered[0].xStart);
    for (let i = 0; i < ordered.length; i++) {
      const sp = ordered[i];
      if (x >= sp.xStart && x <= sp.xEnd) {
        return sp.fn(x);
      }
      if (i < ordered.length - 1 && x > sp.xEnd && x < ordered[i + 1].xStart) {
        const next = ordered[i + 1];
        const t = (x - sp.xEnd) / Math.max(1e-5, next.xStart - sp.xEnd);
        return sp.fn(sp.xEnd) * (1 - t) + next.fn(next.xStart) * t;
      }
    }
    const last = ordered[ordered.length - 1];
    return last.fn(last.xEnd);
  };
}

/**
 * Computes terrain slope angle (radians) at x for planting feet and tilting gait posture.
 */
export function getWalkSlope(heightFn: WalkHeightFn, x: number, eps = 0.08): number {
  const y0 = heightFn(x - eps);
  const y1 = heightFn(x + eps);
  return Math.atan2(y1 - y0, eps * 2);
}

/**
 * Generates a craggy sculpted basalt rock spire / natural canyon arch monolith
 * with jagged strata shelves, pinnacle outcrops, and optional pierced sky-arch cutout.
 */
export function createCanyonMonolith(
  material: THREE.Material,
  options: CanyonMonolithOptions = {}
): THREE.Mesh {
  const { width = 5.4, height = 13.5, bottomY = -5.5, seed = 'monolith' } = options;
  const rng = createRng(seed);
  const hw = width * 0.5;
  const shape = new THREE.Shape();

  shape.moveTo(-hw * 1.18, bottomY);
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = THREE.MathUtils.lerp(bottomY, bottomY + height, t);
    const crag = (fbm1D(t * 7.2, 3, Math.floor(rng() * 10000)) - 0.5) * 0.52 * hw;
    const shelf = i % 5 === 2 ? -0.26 * hw : i % 5 === 4 ? 0.14 * hw : 0;
    const taper = 1 - Math.pow(t, 1.15) * 0.62;
    shape.lineTo(-hw * taper + crag + shelf, y);
  }
  // Jagged multi-pinnacle summit crown (never a flat rectangle)
  shape.lineTo(-hw * 0.26, bottomY + height + randRange(rng, 0.35, 0.75));
  shape.lineTo(-hw * 0.08, bottomY + height + randRange(rng, 0.05, 0.3));
  shape.lineTo(hw * 0.08, bottomY + height + randRange(rng, 0.55, 1.05));
  shape.lineTo(hw * 0.24, bottomY + height + randRange(rng, 0.1, 0.4));

  for (let i = steps; i >= 0; i--) {
    const t = i / steps;
    const y = THREE.MathUtils.lerp(bottomY, bottomY + height, t);
    const crag = (fbm1D(t * 7.8 + 4.1, 3, Math.floor(rng() * 10000)) - 0.5) * 0.52 * hw;
    const shelf = i % 4 === 1 ? 0.24 * hw : i % 4 === 3 ? -0.14 * hw : 0;
    const taper = 1 - Math.pow(t, 1.15) * 0.58;
    shape.lineTo(hw * taper + crag + shelf, y);
  }
  shape.lineTo(hw * 1.2, bottomY);
  shape.closePath();

  const geo = tagSilhouetteGeometry(new THREE.ShapeGeometry(shape, 1), {
    surfaceType: 'stone-strata',
    uvScale: 0.22,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'CanyonMonolith';
  return mesh;
}

/**
 * Creates a strict per-plane TerrainContactSolver so every actor snaps cleanly
 * to its plane's continuous ground spline with zero floating or sunk feet.
 */
export function createTerrainContactSolver(
  plane: PlaneId15,
  heightFn: WalkHeightFn
): TerrainContactSolver {
  return {
    plane,
    getGroundY: (x: number) => heightFn(x),
    getGroundSlope: (x: number, eps = 0.08) => getWalkSlope(heightFn, x, eps),
    snapObject: (obj: { position: { x: number; y: number } }, x: number, footOffset = 0) => {
      const y = heightFn(x) + footOffset;
      obj.position.x = x;
      obj.position.y = y;
      return y;
    },
  };
}

/**
 * Generates an undulating craggy rocky slope silhouette (never a flat horizontal line)
 * with scattered grass/reed tufts along the crest.
 */
export function createCraggyTerrainStrip(
  material: THREE.Material,
  options: {
    xStart: number;
    xEnd: number;
    bottomY: number;
    heightFn: WalkHeightFn;
    ruggedness?: number;
    tuftCount?: number;
    cliffLeft?: boolean;
    cliffRight?: boolean;
    seed?: number | string;
  }
): THREE.Group {
  const {
    xStart,
    xEnd,
    bottomY,
    heightFn,
    ruggedness = 0.14,
    tuftCount = 14,
    cliffLeft = false,
    cliffRight = false,
    seed = 'craggy-strip',
  } = options;
  const rng = createRng(seed);
  const group = new THREE.Group();
  group.name = 'CraggyTerrainStrip';

  const span = Math.max(1, xEnd - xStart);
  const segs = Math.max(48, Math.ceil(span * 3));
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= segs; i++) {
    const x = xStart + (i / segs) * span;
    const microCrag = (fbm1D(x * 1.35, 3, Math.floor(rng() * 1000)) - 0.5) * ruggedness;
    pts.push({ x, y: heightFn(x) + microCrag });
  }

  const shape = new THREE.Shape();
  if (cliffLeft) {
    const topLeft = pts[0];
    shape.moveTo(xStart - 3.2, bottomY);
    const stepsL = 28;
    for (let k = 1; k <= stepsL; k++) {
      const t = k / stepsL; // 0 = bottomY, 1 = topLeft.y
      const d = 1 - t; // 0 = top lip, 1 = bottom
      const cy = THREE.MathUtils.lerp(bottomY, topLeft.y, t);
      const stepTier = Math.floor(d * 8.0) / 8.0;
      const crag = (fbm1D(d * 14.0, 3, 41) - 0.5) * 0.85 * Math.min(1, d * 3.5);
      const ledge = (Math.sin(stepTier * Math.PI * 6.0) * 0.28 + (fbm1D(stepTier * 9.0, 2, 173) - 0.5) * 0.55) * Math.min(1, d * 3.0);
      const cx = topLeft.x - 3.0 * Math.pow(d, 0.62) + crag + ledge;
      shape.lineTo(Math.min(cx, topLeft.x - d * 0.35), cy);
    }
  } else {
    shape.moveTo(pts[0].x, bottomY);
    shape.lineTo(pts[0].x, pts[0].y);
  }

  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i].x, pts[i].y);
  }

  if (cliffRight) {
    const topRight = pts[pts.length - 1];
    const stepsR = 28;
    for (let k = 1; k <= stepsR; k++) {
      const t = k / stepsR; // 0 = topRight.y, 1 = bottomY
      const d = t;
      const cy = THREE.MathUtils.lerp(topRight.y, bottomY, t);
      const stepTier = Math.floor(d * 8.0) / 8.0;
      const crag = (fbm1D(d * 14.0, 3, 97) - 0.5) * 0.85 * Math.min(1, d * 3.5);
      const ledge = (Math.sin(stepTier * Math.PI * 6.0) * 0.28 + (fbm1D(stepTier * 9.0, 2, 229) - 0.5) * 0.55) * Math.min(1, d * 3.0);
      const cx = topRight.x + 3.0 * Math.pow(d, 0.62) + crag + ledge;
      shape.lineTo(Math.max(cx, topRight.x + d * 0.35), cy);
    }
    shape.lineTo(xEnd + 3.2, bottomY);
  } else {
    shape.lineTo(pts[pts.length - 1].x, bottomY);
  }
  shape.closePath();

  const baseGeo = tagSilhouetteGeometry(new THREE.ShapeGeometry(shape, 1), {
    surfaceType: 'rock-strata',
    uvScale: 0.25,
  });
  const baseMesh = new THREE.Mesh(baseGeo, material);
  baseMesh.userData.castShadow = false;
  group.add(baseMesh);

  // Crisp grass/reed tufts along the rocky crest
  for (let t = 0; t < tuftCount; t++) {
    const tx = THREE.MathUtils.lerp(xStart + 0.5, xEnd - 0.5, rng());
    const ty = heightFn(tx) - 0.04;
    const blades = 4;
    for (let b = 0; b < blades; b++) {
      const bh = randRange(rng, 0.22, 0.52);
      const lean = randRange(rng, -0.25, 0.25);
      const s = new THREE.Shape();
      s.moveTo(-0.025, 0);
      s.quadraticCurveTo(lean * 0.4, bh * 0.6, lean, bh);
      s.quadraticCurveTo(lean * 0.4 + 0.02, bh * 0.5, 0.025, 0);
      s.closePath();
      const mesh = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.ShapeGeometry(s, 1), { windWeight: 0.45 }),
        material
      );
      mesh.position.set(tx + (b - 1.5) * 0.06, ty, 0.02);
      mesh.userData.castShadow = false;
      group.add(mesh);
    }
  }

  return group;
}

/**
 * Generates foreground snaking tree-root webs clutching jagged craggy boulders & agave/grass tufts (P12).
 */
export function createForegroundRootsAndRocks(
  material: THREE.Material,
  options: { width?: number; height?: number; side?: 'left' | 'right'; seed?: number | string } = {}
): THREE.Group {
  const { width = 5.5, height = 3.2, side = 'left', seed = 'fore-roots' } = options;
  const rng = createRng(seed);
  const group = new THREE.Group();
  group.name = `ForegroundRootsAndRocks_${side}`;
  const dir = side === 'left' ? 1 : -1;

  // Organic stepped boulder mound (rounded weathered stone silhouettes, zero jagged triangles)
  const moundW = width * 0.62;
  const moundShape = new THREE.Shape();
  moundShape.moveTo(-moundW * 0.52, -1.6);
  moundShape.quadraticCurveTo(-moundW * 0.48, height * 0.42, -moundW * 0.24, height * 0.56);
  moundShape.quadraticCurveTo(-moundW * 0.05, height * 0.68, moundW * 0.12, height * 0.48);
  moundShape.quadraticCurveTo(moundW * 0.36, height * 0.42, moundW * 0.48, height * 0.12);
  moundShape.lineTo(moundW * 0.54, -1.6);
  moundShape.closePath();
  const rock = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(moundShape, 6), {
      surfaceType: 'stone-strata',
      uvScale: 0.24,
    }),
    material
  );
  rock.position.set(-dir * width * 0.2, 0, 0);
  group.add(rock);

  // Snaking gnarled root tendrils draping across the foreground boulders
  for (let r = 0; r < 6; r++) {
    const startX = -dir * width * 0.42;
    const startY = height * randRange(rng, 0.35, 0.85);
    const endX = dir * width * randRange(rng, 0.1, 0.48);
    const endY = -0.9 + randRange(rng, -0.2, 0.45);
    const midX = (startX + endX) * 0.5 + randRange(rng, -0.5, 0.5);
    const midY = (startY + endY) * 0.5 + randRange(rng, 0.15, 0.55);

    const segs = 10;
    const leftPts: THREE.Vector2[] = [];
    const rightPts: THREE.Vector2[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const mt = 1 - t;
      const x = mt * mt * startX + 2 * mt * t * midX + t * t * endX;
      const y = mt * mt * startY + 2 * mt * t * midY + t * t * endY;
      const rad = THREE.MathUtils.lerp(0.11, 0.025, t);
      leftPts.push(new THREE.Vector2(x, y + rad));
      rightPts.push(new THREE.Vector2(x, y - rad));
    }
    const shape = new THREE.Shape();
    shape.moveTo(leftPts[0].x, leftPts[0].y);
    for (let i = 1; i < leftPts.length; i++) shape.lineTo(leftPts[i].x, leftPts[i].y);
    for (let i = rightPts.length - 1; i >= 0; i--) shape.lineTo(rightPts[i].x, rightPts[i].y);
    shape.closePath();

    const rootMesh = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(shape, 1), {
        surfaceType: 'gnarled-bark',
        uvScale: 0.35,
      }),
      material
    );
    rootMesh.position.z = 0.04 + r * 0.005;
    group.add(rootMesh);
  }

  return group;
}

/**
 * Generates scene-specific foreground silhouette props (gorge hanging vines, battle debris arrows/shields,
 * or wind-swept steppe grass tufts) so each Act has rich, distinct foreground storytelling detail.
 */
export function createSceneForegroundProps(
  material: THREE.Material,
  kind: 'gorge-vines' | 'battle-debris' | 'steppe-grass',
  options: { width?: number; seed?: string } = {}
): THREE.Group {
  const { width = 3.2, seed = `prop-${kind}` } = options;
  const rng = createRng(seed);
  const group = new THREE.Group();
  group.name = `SceneForegroundProps_${kind}`;

  if (kind === 'gorge-vines') {
    // Organic overhanging cliff ledge shelf + drooping canyon vines
    const ledge = new THREE.Shape();
    ledge.moveTo(-width * 0.5, 0.28);
    ledge.quadraticCurveTo(-width * 0.15, 0.42, width * 0.35, 0.16);
    ledge.quadraticCurveTo(width * 0.48, 0.02, width * 0.12, -0.22);
    ledge.lineTo(-width * 0.5, -0.34);
    ledge.closePath();
    group.add(
      new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.ShapeGeometry(ledge, 6), { surfaceType: 'stone-strata' }),
        material
      )
    );

    const vineCount = 6;
    for (let v = 0; v < vineCount; v++) {
      const vx = THREE.MathUtils.lerp(-width * 0.32, width * 0.28, v / (vineCount - 1));
      const len = randRange(rng, 0.95, 2.15);
      const sway = randRange(rng, -0.24, 0.24);
      const vShape = new THREE.Shape();
      vShape.moveTo(-0.028, 0.06);
      vShape.quadraticCurveTo(sway * 0.45 - 0.02, -len * 0.5, sway, -len);
      vShape.quadraticCurveTo(sway * 0.45 + 0.024, -len * 0.5, 0.028, 0.06);
      vShape.closePath();
      const vineMesh = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.ShapeGeometry(vShape, 5), {
          windWeight: 0.38,
          surfaceType: 'gnarled-bark',
        }),
        material
      );
      vineMesh.position.set(vx, 0.02, 0.02 + (v % 2) * 0.01);
      group.add(vineMesh);
    }
  } else if (kind === 'battle-debris') {
    // Half-buried cracked Kalkan shield + splintered spear + implanted war arrows in foreground earth
    const shield = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.CircleGeometry(0.38, 16, 0, Math.PI * 1.15), {
        surfaceType: 'burnished-armor',
      }),
      material
    );
    shield.position.set(-width * 0.18, 0.02, 0.03);
    shield.rotation.z = -0.35;
    group.add(shield);

    const splinteredSpear = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.04, 1.35), { surfaceType: 'carved-wood' }),
      material
    );
    splinteredSpear.position.set(width * 0.16, 0.48, 0.02);
    splinteredSpear.rotation.z = 0.52;
    group.add(splinteredSpear);

    for (let a = 0; a < 5; a++) {
      const ax = THREE.MathUtils.lerp(-width * 0.38, width * 0.38, a / 4) + randRange(rng, -0.08, 0.08);
      const ang = randRange(rng, -0.58, -0.18);
      const len = randRange(rng, 0.58, 0.88);
      const arrow = new THREE.Group();
      arrow.position.set(ax, len * 0.36, 0.04);
      arrow.rotation.z = ang;

      arrow.add(
        new THREE.Mesh(
          tagSilhouetteGeometry(new THREE.PlaneGeometry(0.022, len), { surfaceType: 'carved-wood' }),
          material
        )
      );
      const fletch = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.PlaneGeometry(0.065, 0.14), { surfaceType: 'velvet-paper' }),
        material
      );
      fletch.position.set(0, len * 0.44, 0);
      arrow.add(fletch);
      group.add(arrow);
    }
  } else {
    // Wind-swept steppe grass blades & seed plumes gently undulating across foreground ridge
    const clumpCount = 14;
    for (let c = 0; c < clumpCount; c++) {
      const gx = THREE.MathUtils.lerp(-width * 0.48, width * 0.48, c / (clumpCount - 1)) + randRange(rng, -0.06, 0.06);
      const blades = 4;
      for (let b = 0; b < blades; b++) {
        const bh = randRange(rng, 0.42, 0.92);
        const lean = randRange(rng, -0.34, 0.44);
        const s = new THREE.Shape();
        s.moveTo(-0.022, -0.08);
        s.quadraticCurveTo(lean * 0.38, bh * 0.55, lean, bh);
        s.quadraticCurveTo(lean * 0.42 + 0.018, bh * 0.48, 0.022, -0.08);
        s.closePath();
        const blade = new THREE.Mesh(
          tagSilhouetteGeometry(new THREE.ShapeGeometry(s, 3), { windWeight: 0.72 }),
          material
        );
        blade.position.set(gx + (b - 1.5) * 0.055, 0, 0.02 + (c % 2) * 0.01);
        blade.userData.castShadow = false;
        group.add(blade);
      }
    }
  }

  return group;
}
