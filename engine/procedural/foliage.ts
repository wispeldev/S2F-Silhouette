import * as THREE from 'three';
import { createRng, randInt, randRange } from '../core/rng.ts';
import { tagSilhouetteGeometry } from './terrain.ts';

export interface GnarledTreeOptions {
  height?: number;
  trunkWidth?: number;
  lean?: number; // -1 left .. +1 right
  maxDepth?: number;
  spread?: number;
  canopyDensity?: number;
  style?: 'pine-bonsai' | 'ancient-oak' | 'willow' | 'desert-acacia';
  seed?: number | string;
  windBase?: number;
  /** Optional alphaMap-enabled material for lacy 512x512 botanical needle/leaf cards */
  canopyMaterial?: THREE.Material;
}

const canopyTextureCache = new Map<string, THREE.Texture>();

/**
 * Generates a crisp 1024x1024 procedural Canvas2D alpha-cutout texture of delicate,
 * tiered bonsai/pine needle clouds or filigree oak leaves with abundant backlit air gaps.
 */
export function createLacyPineCanopyTexture(
  seed: number | string = 'pine',
  style: GnarledTreeOptions['style'] = 'pine-bonsai'
): THREE.Texture {
  const key = `${String(seed)}::${style}:v5`;
  const cached = canopyTextureCache.get(key);
  if (cached) return cached;

  if (typeof document === 'undefined') {
    const fallback = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    fallback.needsUpdate = true;
    canopyTextureCache.set(key, fallback);
    return fallback;
  }

  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const empty = new THREE.CanvasTexture(canvas);
    canopyTextureCache.set(key, empty);
    return empty;
  }

  ctx.clearRect(0, 0, size, size);
  const rng = createRng(`lacy-v5-${key}`);

  ctx.strokeStyle = 'rgba(255,255,255,1)';
  ctx.fillStyle = 'rgba(255,255,255,1)';

  // Sinuous forked branches reaching into horizontal tiered cloud-pads (zero straight broomsticks)
  const padCenters: Array<{ x: number; y: number; rx: number; ry: number }> = [];
  const twigCount = style === 'pine-bonsai' ? 7 : 9;

  for (let i = 0; i < twigCount; i++) {
    const u = i / Math.max(1, twigCount - 1);
    const angle = (u - 0.5) * 2.15 + randRange(rng, -0.1, 0.1);
    const tierLift = 0.58 + 0.52 * (1 - Math.abs(u - 0.5) * 1.65);
    const len = randRange(rng, 210, 340) * tierLift;
    const sx = 512 + (u - 0.5) * 48;
    const sy = 760;
    const ex = THREE.MathUtils.clamp(sx + Math.sin(angle) * len * 1.15, 175, 849);
    const ey = THREE.MathUtils.clamp(sy - Math.cos(angle) * len * 0.72, 235, 645);
    const cx = (sx + ex) * 0.5 + randRange(rng, -64, 64);
    const cy = (sy + ey) * 0.5 + randRange(rng, 10, 52);

    // Smoothly tapered sinuous sub-branch
    const steps = 12;
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const mt0 = 1 - t0;
      const mt1 = 1 - t1;
      const x0 = mt0 * mt0 * sx + 2 * mt0 * t0 * cx + t0 * t0 * ex;
      const y0 = mt0 * mt0 * sy + 2 * mt0 * t0 * cy + t0 * t0 * ey;
      const x1 = mt1 * mt1 * sx + 2 * mt1 * t1 * cx + t1 * t1 * ex;
      const y1 = mt1 * mt1 * sy + 2 * mt1 * t1 * cy + t1 * t1 * ey;
      ctx.lineWidth = THREE.MathUtils.lerp(13, 3.2, t0);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }

    padCenters.push({
      x: ex,
      y: ey - randRange(rng, 8, 22),
      rx: randRange(rng, 86, 134),
      ry: randRange(rng, 28, 44),
    });

    if (i % 2 === 0) {
      const midX = 0.25 * sx + 0.5 * cx + 0.25 * ex;
      const midY = 0.25 * sy + 0.5 * cy + 0.25 * ey;
      const subEx = THREE.MathUtils.clamp(midX + Math.sin(angle * 0.8) * 110, 170, 854);
      const subEy = THREE.MathUtils.clamp(midY - 72, 240, 640);
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(midX, midY);
      ctx.quadraticCurveTo((midX + subEx) * 0.5, midY - 12, subEx, subEy);
      ctx.stroke();
      padCenters.push({
        x: subEx,
        y: subEy - 10,
        rx: randRange(rng, 68, 102),
        ry: randRange(rng, 24, 38),
      });
    }
  }

  // Paint delicate individual leaf rosettes & airy pine needle fans along each flat-bottomed tier
  for (const pad of padCenters) {
    const sprigCount = style === 'pine-bonsai' ? 54 : 44;
    for (let k = 0; k < sprigCount; k++) {
      // Flat underside, fluffy arched dome top (classic bonsai/steppe-pine cloud silhouette)
      const a = randRange(rng, -Math.PI, 0.14);
      const rFactor = Math.pow(rng(), 0.58);
      const px = pad.x + Math.cos(a) * pad.rx * rFactor * 1.1;
      const py = pad.y + Math.sin(a) * pad.ry * rFactor;

      const dxNorm = (px - 512) / 412;
      const dyNorm = (py - 500) / 365;
      if (dxNorm * dxNorm + dyNorm * dyNorm > 1.0) continue;

      if (style === 'pine-bonsai' || style === 'desert-acacia') {
        // Fan of 5 crisp pointed pine needles
        const fanBase = -Math.PI * 0.5 + randRange(rng, -1.15, 1.15);
        ctx.lineWidth = randRange(rng, 2.0, 3.2);
        for (let n = -2; n <= 2; n++) {
          const na = fanBase + n * 0.22;
          const nLen = randRange(rng, 16, 28);
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(na) * nLen, py + Math.sin(na) * nLen);
          ctx.stroke();
        }
      } else {
        // Crisp individual pointed botanical ovate leaf
        const la = randRange(rng, -Math.PI, Math.PI);
        const len = randRange(rng, 14, 24);
        const wid = len * 0.44;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(la);
        ctx.beginPath();
        ctx.moveTo(-len * 0.5, 0);
        ctx.quadraticCurveTo(0, -wid, len * 0.5, 0);
        ctx.quadraticCurveTo(0, wid, -len * 0.5, 0);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  canopyTextureCache.set(key, tex);
  return tex;
}

export interface HangingVinesOptions {
  width: number;
  count?: number;
  minLength?: number;
  maxLength?: number;
  leafy?: boolean;
  seed?: number | string;
}

export interface ThornyBrambleOptions {
  width: number;
  height?: number;
  archCount?: number;
  thornDensity?: number;
  includeFerns?: boolean;
  seed?: number | string;
}

export interface MossyRockOptions {
  width?: number;
  height?: number;
  rockCount?: number;
  fernCount?: number;
  seed?: number | string;
}

interface BranchNode {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  r0: number;
  r1: number;
  depth: number;
  angle: number;
}

/**
 * Evaluates a quadratic Bezier curve and its tangent normal at t in [0, 1].
 */
function sampleQuadBezier(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  t: number
): { x: number; y: number; nx: number; ny: number } {
  const mt = 1 - t;
  const x = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
  const y = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
  const tx = 2 * mt * (cx - x0) + 2 * t * (x1 - cx);
  const ty = 2 * mt * (cy - y0) + 2 * t * (y1 - cy);
  const len = Math.max(1e-5, Math.hypot(tx, ty));
  return { x, y, nx: -ty / len, ny: tx / len };
}

/**
 * Creates a smoothly tapered curved branch silhouette along a quadratic Bezier spine.
 */
function createTaperedBranchGeometry(
  branch: BranchNode,
  segments: number,
  treeHeight: number,
  windBase: number
): THREE.BufferGeometry {
  const leftSide: THREE.Vector2[] = [];
  const rightSide: THREE.Vector2[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = sampleQuadBezier(
      branch.x0,
      branch.y0,
      branch.cx,
      branch.cy,
      branch.x1,
      branch.y1,
      t
    );
    const radius = branch.r0 + (branch.r1 - branch.r0) * Math.pow(t, 0.85);
    leftSide.push(new THREE.Vector2(pt.x + pt.nx * radius, pt.y + pt.ny * radius));
    rightSide.push(new THREE.Vector2(pt.x - pt.nx * radius, pt.y - pt.ny * radius));
  }

  const shape = new THREE.Shape();
  shape.moveTo(leftSide[0].x, leftSide[0].y);
  for (let i = 1; i < leftSide.length; i++) {
    shape.lineTo(leftSide[i].x, leftSide[i].y);
  }
  for (let i = rightSide.length - 1; i >= 0; i--) {
    shape.lineTo(rightSide[i].x, rightSide[i].y);
  }
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape, 1);
  tagSilhouetteGeometry(geo, {
    windWeight: (_x, y) => Math.max(0, Math.min(1, y / Math.max(0.5, treeHeight))) * windBase,
    emissive: 0,
    surfaceType: 'gnarled-bark',
    uvScale: 0.35,
  });
  return geo;
}

/**
 * Builds an organic rounded scalloped botanical foliage pad (zero spiky zig-zag triangles)
 * with subtle sky-peek negative-space perforations.
 */
function createLeafClusterGeometry(
  radiusX: number,
  radiusY: number,
  rng: () => number,
  style: GnarledTreeOptions['style'],
  windWeight: number
): THREE.BufferGeometry {
  const lobes = style === 'pine-bonsai' ? 14 : style === 'desert-acacia' ? 12 : 16;
  const shape = new THREE.Shape();

  const pts: Array<{ x: number; y: number; r: number }> = [];
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2;
    const isBottom = Math.sin(a) < -0.12;
    const yScale = isBottom && (style === 'pine-bonsai' || style === 'desert-acacia') ? 0.36 : 1.0;
    const rMod = randRange(rng, 0.86, 1.14);
    pts.push({
      x: Math.cos(a) * radiusX * rMod,
      y: Math.sin(a) * radiusY * rMod * yScale,
      r: rMod,
    });
  }

  // Trace smooth rounded scalloped petals between consecutive perimeter nodes
  shape.moveTo(pts[0].x, pts[0].y);
  for (let i = 0; i < lobes; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % lobes];
    const midX = (curr.x + next.x) * 0.5;
    const midY = (curr.y + next.y) * 0.5;
    const len = Math.max(1e-4, Math.hypot(midX, midY));
    const puff = 1.08 + randRange(rng, 0.04, 0.14);
    shape.quadraticCurveTo((midX / len) * len * puff, (midY / len) * len * puff, next.x, next.y);
  }
  shape.closePath();

  // Organic lace-like sky-peek cutouts inside dense boughs
  const holeCount = style === 'desert-acacia' ? 3 : 2;
  for (let h = 0; h < holeCount; h++) {
    const hx = randRange(rng, -radiusX * 0.38, radiusX * 0.38);
    const hy = randRange(rng, 0.0, radiusY * 0.42);
    const hr = randRange(rng, 0.08, 0.14) * Math.min(radiusX, radiusY);
    if (hr > 0.025) {
      const hole = new THREE.Path();
      hole.absellipse(hx, hy, hr * 1.3, hr * 0.85, 0, Math.PI * 2, true, randRange(rng, -0.4, 0.4));
      shape.holes.push(hole);
    }
  }

  const geo = new THREE.ShapeGeometry(shape, 4);
  tagSilhouetteGeometry(geo, { windWeight, emissive: 0 });
  return geo;
}

/**
 * Generates a delicate multi-leaf sprig tuft with rounded botanical leaves for outer crown edges.
 */
function createLeafTuftGeometry(
  scale: number,
  rng: () => number,
  windWeight: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const leafCount = 5;
  shape.moveTo(0, 0);

  for (let i = 0; i < leafCount; i++) {
    const fan = ((i / (leafCount - 1)) - 0.5) * 1.55 + randRange(rng, -0.08, 0.08);
    const len = scale * randRange(rng, 0.65, 1.02);
    const w = len * 0.34;
    const tipX = Math.sin(fan) * len;
    const tipY = Math.cos(fan) * len;
    const perpX = Math.cos(fan) * w;
    const perpY = -Math.sin(fan) * w;

    shape.quadraticCurveTo(tipX * 0.55 - perpX, tipY * 0.55 - perpY, tipX, tipY);
    shape.quadraticCurveTo(tipX * 0.55 + perpX, tipY * 0.55 + perpY, 0, 0);
  }
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape, 3);
  tagSilhouetteGeometry(geo, { windWeight, emissive: 0 });
  return geo;
}

/**
 * Generates a handcrafted gnarled tree silhouette with recursive twisting boughs,
 * flared roots, and layered rounded botanical leaf canopy pads.
 */
export function createGnarledTree(
  material: THREE.Material,
  options: GnarledTreeOptions = {}
): THREE.Group {
  const {
    height = 5.5,
    trunkWidth = 0.34,
    lean = 0.18,
    maxDepth = 3,
    spread = 1.0,
    canopyDensity = 1.0,
    style = 'pine-bonsai',
    seed = 'tree',
    windBase = 0.35,
  } = options;

  const rng = createRng(seed);
  const group = new THREE.Group();
  group.name = `GnarledTree_${style}`;

  const branches: BranchNode[] = [];
  const canopyAnchors: Array<{ x: number; y: number; size: number; angle: number }> = [];

  // Flared root buttress claws at base
  for (let r = -1; r <= 1; r += 2) {
    const rootLen = trunkWidth * randRange(rng, 1.8, 2.8);
    branches.push({
      x0: r * trunkWidth * 0.25,
      y0: 0.15,
      cx: r * rootLen * 0.55,
      cy: -0.02,
      x1: r * rootLen,
      y1: -0.22,
      r0: trunkWidth * 0.42,
      r1: trunkWidth * 0.08,
      depth: 1,
      angle: r > 0 ? -0.4 : Math.PI + 0.4,
    });
  }

  const growBranch = (
    x0: number,
    y0: number,
    length: number,
    angle: number,
    r0: number,
    depth: number
  ) => {
    const bend = randRange(rng, -0.32, 0.32) + lean * (depth === 0 ? 0.35 : 0.12);
    const endAngle = angle + bend * 0.55;
    const x1 = x0 + Math.sin(endAngle) * length;
    const y1 = y0 + Math.cos(endAngle) * length;

    const midBend = randRange(rng, -0.32, 0.32) * length;
    const cx = (x0 + x1) * 0.5 + Math.cos(angle) * midBend;
    const cy = (y0 + y1) * 0.5 - Math.sin(angle) * midBend * 0.3;

    const r1 = r0 * (depth === 0 ? 0.54 : 0.58);
    branches.push({ x0, y0, x1, y1, cx, cy, r0, r1, depth, angle: endAngle });

    if (depth >= maxDepth) {
      canopyAnchors.push({ x: x1, y: y1, size: length * 0.96, angle: endAngle });
      return;
    }

    if (depth === 0) {
      const midPt = sampleQuadBezier(x0, y0, cx, cy, x1, y1, 0.58);
      const sideDir = lean >= 0 ? -1 : 1;
      growBranch(
        midPt.x,
        midPt.y,
        length * randRange(rng, 0.55, 0.7),
        endAngle + sideDir * randRange(rng, 0.65, 1.05) * spread,
        r0 * 0.52,
        1
      );
      const upperPt = sampleQuadBezier(x0, y0, cx, cy, x1, y1, 0.82);
      growBranch(
        upperPt.x,
        upperPt.y,
        length * randRange(rng, 0.48, 0.65),
        endAngle - sideDir * randRange(rng, 0.55, 0.95) * spread,
        r0 * 0.45,
        1
      );
    }

    const childCount = depth === 0 ? 2 : randInt(rng, 2, 3);
    for (let c = 0; c < childCount; c++) {
      const t = childCount === 2 ? (c === 0 ? -1 : 1) : c - 1;
      const spreadAngle =
        (style === 'desert-acacia' ? 0.68 : 0.52) * spread * t +
        randRange(rng, -0.18, 0.18);
      const childLen = length * randRange(rng, 0.58, 0.76);
      growBranch(x1, y1, childLen, endAngle + spreadAngle, r1 * 0.96, depth + 1);
    }
  };

  const trunkLen = height * (style === 'desert-acacia' ? 0.44 : 0.38);
  growBranch(0, -0.1, trunkLen, lean * 0.45, trunkWidth * 0.5, 0);

  for (const br of branches) {
    const segs = br.depth === 0 ? 10 : 6;
    const geo = createTaperedBranchGeometry(br, segs, height, windBase);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.z = br.depth * 0.004;
    group.add(mesh);
  }

  const padScale = style === 'pine-bonsai' ? 1.15 : style === 'desert-acacia' ? 1.32 : 1.05;
  const canopyMat = options.canopyMaterial;
  for (let i = 0; i < canopyAnchors.length; i++) {
    const anchor = canopyAnchors[i];
    const clusterCount = Math.max(2, Math.round(3 * canopyDensity));

    if (canopyMat) {
      // High-resolution 1024x1024 lacy filigree bonsai/pine cloud cards
      const cardCount = Math.max(1, Math.round(1.6 * canopyDensity));
      for (let k = 0; k < cardCount; k++) {
        const cw = anchor.size * randRange(rng, 1.38, 1.88) * padScale;
        const ch = cw * (style === 'pine-bonsai' ? 0.62 : 0.78);
        const windW = Math.max(0.15, Math.min(1, anchor.y / height)) * windBase * 1.4;
        const cardGeo = new THREE.PlaneGeometry(cw, ch, 2, 2);
        tagSilhouetteGeometry(cardGeo, { windWeight: windW, emissive: 0, surfaceType: 'velvet-paper' });
        const card = new THREE.Mesh(cardGeo, canopyMat);
        card.position.set(
          anchor.x + randRange(rng, -cw * 0.16, cw * 0.16),
          anchor.y + ch * 0.14 + randRange(rng, -ch * 0.04, ch * 0.1),
          0.02 + k * 0.004
        );
        card.rotation.z = randRange(rng, -0.14, 0.14);
        group.add(card);
      }
      continue;
    }

    for (let k = 0; k < clusterCount; k++) {
      const rx = anchor.size * randRange(rng, 0.52, 0.86) * padScale;
      const ry = rx * (style === 'pine-bonsai' ? 0.44 : style === 'desert-acacia' ? 0.34 : 0.6);
      const windW = Math.max(0.15, Math.min(1, anchor.y / height)) * windBase * 1.4;

      const clusterGeo = createLeafClusterGeometry(rx, ry, rng, style, windW);
      const cluster = new THREE.Mesh(clusterGeo, material);
      cluster.position.set(
        anchor.x + randRange(rng, -rx * 0.5, rx * 0.5),
        anchor.y + randRange(rng, -ry * 0.2, ry * 0.42),
        0.02 + k * 0.003
      );
      cluster.rotation.z = randRange(rng, -0.14, 0.14);
      group.add(cluster);

      if (k === 0) {
        const tuftGeo = createLeafTuftGeometry(rx * 0.44, rng, windW * 1.15);
        const tuft = new THREE.Mesh(tuftGeo, material);
        tuft.position.set(
          cluster.position.x + randRange(rng, -rx * 0.35, rx * 0.35),
          cluster.position.y + ry * 0.38,
          0.028
        );
        tuft.rotation.z = randRange(rng, -0.45, 0.45);
        group.add(tuft);
      }
    }

    if (style === 'willow') {
      for (let s = 0; s < 3; s++) {
        const strandLen = randRange(rng, 0.9, 1.8);
        const sx = anchor.x + randRange(rng, -0.45, 0.45);
        const sy = anchor.y;
        const strand = createSingleVine(material, sx, sy, strandLen, rng, windBase * 1.6, true);
        group.add(strand);
      }
    }
  }

  return group;
}

/**
 * Helper to create a graceful leafy vine strand with clearly readable ivy/willow leaves.
 */
function createSingleVine(
  material: THREE.Material,
  x: number,
  y: number,
  length: number,
  rng: () => number,
  windWeight: number,
  leafy = true
): THREE.Group {
  const vineGroup = new THREE.Group();
  const segments = 10;
  const sway = randRange(rng, -0.22, 0.22);
  const leftPts: THREE.Vector2[] = [];
  const rightPts: THREE.Vector2[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const vx = Math.sin(t * Math.PI * 1.35) * sway * (0.35 + t);
    const vy = -t * length;
    const w = 0.034 * (1 - t * 0.65);
    leftPts.push(new THREE.Vector2(vx - w, vy));
    rightPts.push(new THREE.Vector2(vx + w, vy));
  }

  const shape = new THREE.Shape();
  shape.moveTo(leftPts[0].x, leftPts[0].y);
  for (let i = 1; i < leftPts.length; i++) shape.lineTo(leftPts[i].x, leftPts[i].y);
  for (let i = rightPts.length - 1; i >= 0; i--) shape.lineTo(rightPts[i].x, rightPts[i].y);
  shape.closePath();

  const stemGeo = tagSilhouetteGeometry(new THREE.ShapeGeometry(shape, 1), {
    windWeight: (_x, py) => Math.min(1, Math.abs(py) / Math.max(0.5, length)) * windWeight,
  });
  vineGroup.add(new THREE.Mesh(stemGeo, material));

  if (leafy) {
    const leafCount = Math.max(4, Math.floor(length * 4.5));
    for (let l = 1; l <= leafCount; l++) {
      const t = l / (leafCount + 0.5);
      const vx = Math.sin(t * Math.PI * 1.35) * sway * (0.35 + t);
      const vy = -t * length;
      const side = l % 2 === 0 ? 1 : -1;
      const lw = randRange(rng, 0.16, 0.26) * (1 - t * 0.35);

      const leafShape = new THREE.Shape();
      leafShape.moveTo(0, 0);
      leafShape.quadraticCurveTo(side * lw * 0.85, -lw * 0.18, side * lw, -lw * 0.78);
      leafShape.quadraticCurveTo(side * lw * 0.25, -lw * 0.72, 0, -lw * 0.1);
      leafShape.closePath();

      const leafGeo = tagSilhouetteGeometry(new THREE.ShapeGeometry(leafShape, 3), {
        windWeight: t * windWeight * 1.2,
      });
      const leafMesh = new THREE.Mesh(leafGeo, material);
      leafMesh.position.set(vx, vy, 0.005);
      vineGroup.add(leafMesh);
    }
  }

  vineGroup.position.set(x, y, 0);
  return vineGroup;
}

/**
 * Generates corner-weighted leafy trailing vines anchored to an upper woody runner
 * so strands never float in mid-air as thin squiggle hairlines.
 */
export function createHangingVines(
  material: THREE.Material,
  options: HangingVinesOptions
): THREE.Group {
  const {
    width,
    count = 8,
    minLength = 0.85,
    maxLength = 2.2,
    leafy = true,
    seed = 'vines',
  } = options;

  const rng = createRng(seed);
  const group = new THREE.Group();
  group.name = 'HangingVines';

  // Upper foliage valance header anchoring the hanging strands cleanly to the frame top
  const hw = width * 0.52;
  const headerShape = new THREE.Shape();
  headerShape.moveTo(-hw, 0.35);
  headerShape.lineTo(hw, 0.35);
  headerShape.lineTo(hw, -0.05);
  const valanceSteps = 14;
  for (let i = valanceSteps; i >= 0; i--) {
    const u = i / valanceSteps;
    const vx = -hw + u * hw * 2;
    const edgeCluster = Math.pow(Math.abs(u - 0.5) * 2, 1.4);
    const drop = 0.12 + edgeCluster * 0.45 + randRange(rng, 0, 0.18);
    headerShape.lineTo(vx, -drop);
  }
  headerShape.closePath();
  group.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(headerShape, 2), { windWeight: 0.15 }),
      material
    )
  );

  for (let i = 0; i < count; i++) {
    const x = -width * 0.5 + ((i + randRange(rng, 0.15, 0.85)) / count) * width;
    const edgeBias = 0.65 + 0.5 * Math.min(1, Math.abs(x) / Math.max(0.5, width * 0.48));
    const len = randRange(rng, minLength, maxLength) * edgeBias;
    const vine = createSingleVine(material, x, -0.08, len, rng, 0.55, leafy);
    group.add(vine);
  }

  return group;
}

/**
 * Generates arching thorny brambles, wild reed blades, and foreground briar tangles.
 */
export function createThornyBramble(
  material: THREE.Material,
  options: ThornyBrambleOptions
): THREE.Group {
  const {
    width,
    height = 1.4,
    archCount = 5,
    thornDensity = 8,
    includeFerns = true,
    seed = 'bramble',
  } = options;

  const rng = createRng(seed);
  const group = new THREE.Group();
  group.name = 'ThornyBramble';

  for (let a = 0; a < archCount; a++) {
    const startX = randRange(rng, -width * 0.45, width * 0.15);
    const span = randRange(rng, width * 0.24, width * 0.42);
    const dir = a % 2 === 0 ? 1 : -1;
    const endX = startX + span * dir;
    const archH = height * randRange(rng, 0.25, 0.55);
    const cx = (startX + endX) * 0.5;
    const cy = archH * 1.45;

    const segs = 14;
    const leftPts: THREE.Vector2[] = [];
    const rightPts: THREE.Vector2[] = [];

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const pt = sampleQuadBezier(startX, -0.1, cx, cy, endX, randRange(rng, -0.05, 0.35), t);
      const rad = 0.032 * (1 - t * 0.65);
      leftPts.push(new THREE.Vector2(pt.x + pt.nx * rad, pt.y + pt.ny * rad));
      rightPts.push(new THREE.Vector2(pt.x - pt.nx * rad, pt.y - pt.ny * rad));

      if (i > 1 && i < segs && i % Math.max(1, Math.floor(segs / thornDensity)) === 0) {
        const thornSign = i % 2 === 0 ? 1 : -1;
        const thornLen = randRange(rng, 0.08, 0.16);
        const thornShape = new THREE.Shape();
        thornShape.moveTo(0, -0.018);
        thornShape.quadraticCurveTo(thornSign * thornLen * 0.5, 0.02, thornSign * thornLen, 0.06);
        thornShape.quadraticCurveTo(thornSign * thornLen * 0.35, -0.01, 0, 0.022);
        thornShape.closePath();

        const thornGeo = tagSilhouetteGeometry(new THREE.ShapeGeometry(thornShape, 1), {
          windWeight: t * 0.4,
        });
        const thorn = new THREE.Mesh(thornGeo, material);
        thorn.position.set(pt.x, pt.y, 0.005);
        thorn.rotation.z = Math.atan2(pt.ny, pt.nx);
        group.add(thorn);
      }
    }

    const caneShape = new THREE.Shape();
    caneShape.moveTo(leftPts[0].x, leftPts[0].y);
    for (let i = 1; i < leftPts.length; i++) caneShape.lineTo(leftPts[i].x, leftPts[i].y);
    for (let i = rightPts.length - 1; i >= 0; i--) caneShape.lineTo(rightPts[i].x, rightPts[i].y);
    caneShape.closePath();

    const caneGeo = tagSilhouetteGeometry(new THREE.ShapeGeometry(caneShape, 1), {
      windWeight: (_x, y) => Math.max(0, Math.min(1, y / height)) * 0.45,
    });
    group.add(new THREE.Mesh(caneGeo, material));
  }

  if (includeFerns) {
    const bladeCount = Math.max(6, Math.floor(width * 3));
    for (let b = 0; b < bladeCount; b++) {
      const bx = randRange(rng, -width * 0.48, width * 0.48);
      const bh = height * randRange(rng, 0.32, 0.78);
      const leanX = randRange(rng, -0.35, 0.35);

      const blade = new THREE.Shape();
      blade.moveTo(-0.03, -0.08);
      blade.quadraticCurveTo(leanX * 0.4 - 0.015, bh * 0.55, leanX, bh);
      blade.quadraticCurveTo(leanX * 0.4 + 0.025, bh * 0.5, 0.03, -0.08);
      blade.closePath();

      const bladeGeo = tagSilhouetteGeometry(new THREE.ShapeGeometry(blade, 1), {
        windWeight: (_x, y) => Math.max(0, Math.min(1, y / Math.max(0.3, bh))) * 0.65,
      });
      const mesh = new THREE.Mesh(bladeGeo, material);
      mesh.position.set(bx, 0, 0.01);
      group.add(mesh);
    }
  }

  return group;
}

/**
 * Generates a cohesive fractured cliff-rock outcrop with stepped strata shelves,
 * broad irregular boulders (zero uniform cones), and lush fern tufts.
 */
export function createMossyRockCluster(
  material: THREE.Material,
  options: MossyRockOptions = {}
): THREE.Group {
  const {
    width = 2.6,
    height = 1.4,
    rockCount = 3,
    fernCount = 4,
    seed = 'moss-rock',
  } = options;

  const rng = createRng(seed);
  const group = new THREE.Group();
  group.name = 'MossyRockCluster';

  // Continuous fractured rock outcrop profile across the cluster width
  const hw = width * 0.55;
  const outcrop = new THREE.Shape();
  outcrop.moveTo(-hw, -0.45);
  const facets = Math.max(8, rockCount * 4);
  for (let i = 0; i <= facets; i++) {
    const u = i / facets;
    const fx = -hw + u * hw * 2;
    const envelope = Math.sin(Math.pow(u, 0.85) * Math.PI);
    const strataStep = i % 3 === 0 ? 0.18 : 0;
    const fy = Math.max(0.05, (envelope * 0.85 + strataStep) * height * randRange(rng, 0.7, 1.05));
    outcrop.lineTo(fx, fy);
  }
  outcrop.lineTo(hw, -0.45);
  outcrop.closePath();
  group.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(outcrop, 1), {
        surfaceType: 'stone-strata',
        uvScale: 0.3,
      }),
      material
    )
  );

  // Overlapping flat-ledged secondary rock slabs
  for (let i = 0; i < rockCount; i++) {
    const rw = (width / Math.max(2, rockCount)) * randRange(rng, 1.15, 1.55);
    const rh = height * randRange(rng, 0.42, 0.78);
    const rx = (i - (rockCount - 1) * 0.5) * (width * 0.28);

    const slab = new THREE.Shape();
    slab.moveTo(-rw * 0.55, -0.25);
    slab.lineTo(-rw * 0.46, rh * 0.68);
    slab.lineTo(-rw * 0.14, rh * 0.96);
    slab.lineTo(rw * 0.24, rh * 0.88);
    slab.lineTo(rw * 0.5, rh * 0.45);
    slab.lineTo(rw * 0.56, -0.25);
    slab.closePath();

    const mesh = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(slab, 1), {
        surfaceType: 'stone-strata',
        uvScale: 0.3,
      }),
      material
    );
    mesh.position.set(rx, -0.05, 0.01 + i * 0.008);
    group.add(mesh);
  }

  for (let f = 0; f < fernCount; f++) {
    const fx = randRange(rng, -width * 0.38, width * 0.38);
    const fy = height * randRange(rng, 0.42, 0.85);
    const tuft = createLeafTuftGeometry(randRange(rng, 0.24, 0.42), rng, 0.45);
    const mesh = new THREE.Mesh(tuft, material);
    mesh.position.set(fx, fy, 0.03);
    mesh.rotation.z = randRange(rng, -0.65, 0.65);
    group.add(mesh);
  }

  return group;
}

export interface SplinteringTreeOptions extends GnarledTreeOptions {
  fallDir?: 1 | -1;
}

export interface SplinteringTreeRig {
  group: THREE.Group;
  update(fallProgress: number, time: number): void;
}

/**
 * Generates an articulated multi-part tree that organically fractures, splinters,
 * and falls into distinct trunk, lagging/snapping bough, wood shard, and dust elements.
 */
export function createSplinteringTree(
  material: THREE.Material,
  options: SplinteringTreeOptions = {}
): SplinteringTreeRig {
  const {
    height = 5.1,
    trunkWidth = 0.30,
    lean = 0.28,
    style = 'ancient-oak',
    seed = 'splinter-tree',
    windBase = 0.55,
    canopyMaterial,
    fallDir = 1,
  } = options;

  const rng = createRng(`splinter-${String(seed)}`);
  const group = new THREE.Group();
  group.name = `SplinteringTree_${style}`;

  const breakY = height * 0.22;
  const breakX = lean * 0.14;
  const stumpTopR = trunkWidth * 0.39;

  // 1) Rooted jagged stump (stays anchored in earth)
  const stumpGroup = new THREE.Group();
  stumpGroup.name = 'TreeRootedStump';
  const stumpShape = new THREE.Shape();
  const baseW = trunkWidth * 1.15;
  stumpShape.moveTo(-baseW, -0.24);
  stumpShape.quadraticCurveTo(-trunkWidth * 0.55, breakY * 0.35, -stumpTopR, breakY + 0.03);
  // Fractured splinter teeth along top break line
  stumpShape.lineTo(-stumpTopR * 0.35, breakY - 0.05);
  stumpShape.lineTo(stumpTopR * 0.05, breakY + 0.11);
  stumpShape.lineTo(stumpTopR * 0.52, breakY - 0.04);
  stumpShape.lineTo(stumpTopR * 0.96, breakY + 0.05);
  stumpShape.quadraticCurveTo(trunkWidth * 0.55, breakY * 0.35, baseW, -0.24);
  stumpShape.closePath();

  const stumpGeo = new THREE.ShapeGeometry(stumpShape, 1);
  tagSilhouetteGeometry(stumpGeo, {
    windWeight: 0,
    emissive: 0,
    surfaceType: 'gnarled-bark',
    uvScale: 0.35,
  });
  stumpGroup.add(new THREE.Mesh(stumpGeo, material));
  group.add(stumpGroup);

  // 2) Upper trunk pivot anchored at fracture hinge (breakX, breakY)
  const trunkPivot = new THREE.Group();
  trunkPivot.name = 'UpperTrunkPivot';
  trunkPivot.position.set(breakX, breakY, 0.005);
  group.add(trunkPivot);

  const upperHeight = height - breakY;
  const upperTrunkLen = upperHeight * 0.44;
  const upperTipX = lean * 0.34;
  const upperTipY = upperTrunkLen;

  const upperTrunkGeo = createTaperedBranchGeometry(
    {
      x0: 0,
      y0: -0.02,
      cx: upperTipX * 0.42 + randRange(rng, -0.08, 0.08),
      cy: upperTipY * 0.52,
      x1: upperTipX,
      y1: upperTipY,
      r0: stumpTopR * 0.98,
      r1: stumpTopR * 0.50,
      depth: 0,
      angle: lean * 0.4,
    },
    10,
    height,
    windBase
  );
  trunkPivot.add(new THREE.Mesh(upperTrunkGeo, material));

  // Add jagged fracture spike at the base of the falling upper trunk
  const lowerSnap = new THREE.Shape();
  lowerSnap.moveTo(-stumpTopR * 0.88, 0.04);
  lowerSnap.lineTo(-stumpTopR * 0.35, -0.14);
  lowerSnap.lineTo(stumpTopR * 0.12, -0.03);
  lowerSnap.lineTo(stumpTopR * 0.65, -0.12);
  lowerSnap.lineTo(stumpTopR * 0.90, 0.06);
  lowerSnap.closePath();
  trunkPivot.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(lowerSnap, 1), {
        windWeight: 0,
        emissive: 0,
        surfaceType: 'gnarled-bark',
        uvScale: 0.35,
      }),
      material
    )
  );

  // 3) Articulated secondary bough pivots with canopy cards (independent drag & snap)
  interface BoughPart {
    pivot: THREE.Group;
    baseX: number;
    baseY: number;
    baseZRot: number;
    lagScale: number;
    impactWhip: number;
    detaches: boolean;
    detachOffsetX: number;
    detachOffsetY: number;
    detachSpin: number;
  }
  const boughs: BoughPart[] = [];
  const boughConfigs = [
    { frac: 0.46, dir: -1, len: upperHeight * 0.36, spread: 0.74, detaches: false },
    { frac: 0.72, dir: 1, len: upperHeight * 0.38, spread: 0.62, detaches: false },
    { frac: 0.96, dir: fallDir, len: upperHeight * 0.42, spread: 0.36, detaches: true },
  ];

  const padScale = style === 'pine-bonsai' ? 1.15 : 1.05;
  for (let b = 0; b < boughConfigs.length; b++) {
    const bc = boughConfigs[b];
    const ax = upperTipX * bc.frac;
    const ay = upperTipY * bc.frac;
    const bPivot = new THREE.Group();
    bPivot.name = `ArticulatedBough_${b}`;
    bPivot.position.set(ax, ay, 0.01 + b * 0.005);
    trunkPivot.add(bPivot);

    const bAngle = bc.dir * bc.spread + randRange(rng, -0.12, 0.12);
    const ex = Math.sin(bAngle) * bc.len;
    const ey = Math.cos(bAngle) * bc.len;
    const bGeo = createTaperedBranchGeometry(
      {
        x0: 0,
        y0: 0,
        cx: ex * 0.45 + randRange(rng, -0.15, 0.15),
        cy: ey * 0.56,
        x1: ex,
        y1: ey,
        r0: stumpTopR * (0.58 - b * 0.08),
        r1: stumpTopR * 0.18,
        depth: 1,
        angle: bAngle,
      },
      7,
      height,
      windBase * 1.1
    );
    bPivot.add(new THREE.Mesh(bGeo, material));

    // Sub-twigs & foliage canopy cards attached to each bough pivot
    for (let s = 0; s < 2; s++) {
      const subDir = s === 0 ? -1 : 1;
      const subAng = bAngle + subDir * randRange(rng, 0.34, 0.62);
      const subLen = bc.len * randRange(rng, 0.48, 0.66);
      const sx = ex * 0.65;
      const sy = ey * 0.65;
      const tx = sx + Math.sin(subAng) * subLen;
      const ty = sy + Math.cos(subAng) * subLen;

      const sGeo = createTaperedBranchGeometry(
        {
          x0: sx,
          y0: sy,
          cx: (sx + tx) * 0.5,
          cy: (sy + ty) * 0.5 + 0.08,
          x1: tx,
          y1: ty,
          r0: stumpTopR * 0.24,
          r1: stumpTopR * 0.08,
          depth: 2,
          angle: subAng,
        },
        5,
        height,
        windBase * 1.3
      );
      bPivot.add(new THREE.Mesh(sGeo, material));

      if (canopyMaterial) {
        const cw = subLen * randRange(rng, 1.35, 1.82) * padScale;
        const ch = cw * (style === 'pine-bonsai' ? 0.62 : 0.78);
        const cardGeo = new THREE.PlaneGeometry(cw, ch, 2, 2);
        tagSilhouetteGeometry(cardGeo, { windWeight: windBase * 1.25, emissive: 0, surfaceType: 'velvet-paper' });
        const card = new THREE.Mesh(cardGeo, canopyMaterial);
        card.position.set(tx, ty + ch * 0.12, 0.02 + s * 0.005);
        card.rotation.z = randRange(rng, -0.15, 0.15);
        bPivot.add(card);
      } else {
        const rx = subLen * 0.72 * padScale;
        const ry = rx * 0.58;
        const pad = new THREE.Mesh(createLeafClusterGeometry(rx, ry, rng, style, windBase * 1.2), material);
        pad.position.set(tx, ty, 0.02 + s * 0.005);
        bPivot.add(pad);
      }
    }

    boughs.push({
      pivot: bPivot,
      baseX: ax,
      baseY: ay,
      baseZRot: 0,
      lagScale: 0.14 + b * 0.06,
      impactWhip: (b % 2 === 0 ? 1 : -1) * (0.16 + b * 0.05),
      detaches: bc.detaches,
      detachOffsetX: fallDir * randRange(rng, 0.45, 0.85),
      detachOffsetY: -randRange(rng, 0.22, 0.42),
      detachSpin: -fallDir * randRange(rng, 0.35, 0.58),
    });
  }

  // 4) 12 Wood splinters & torn leaf shards bursting from fracture & canopy impact
  interface WoodSplinter {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    ox: number;
    oy: number;
    vx: number;
    vy: number;
    spin: number;
    t0: number;
    dur: number;
  }
  const splinters: WoodSplinter[] = [];
  for (let i = 0; i < 12; i++) {
    const isCrackShard = i < 6;
    const len = isCrackShard ? randRange(rng, 0.14, 0.28) : randRange(rng, 0.12, 0.24);
    const w = isCrackShard ? randRange(rng, 0.022, 0.045) : randRange(rng, 0.04, 0.075);
    const sShape = new THREE.Shape();
    sShape.moveTo(-w * 0.5, -len * 0.45);
    sShape.lineTo(w * 0.4, -len * 0.25);
    sShape.lineTo(w * 0.2, len * 0.55);
    sShape.lineTo(-w * 0.35, len * 0.35);
    sShape.closePath();

    const sMat = new THREE.MeshBasicMaterial({
      color: isCrackShard ? '#1d120b' : '#140c08',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(sShape, 1), sMat);
    mesh.visible = false;
    mesh.userData.castShadow = false;
    group.add(mesh);

    const ox = isCrackShard ? breakX + randRange(rng, -0.14, 0.14) : breakX + fallDir * height * randRange(rng, 0.42, 0.74);
    const oy = isCrackShard ? breakY + randRange(rng, -0.05, 0.12) : randRange(rng, 0.25, 0.72);
    splinters.push({
      mesh,
      mat: sMat,
      ox,
      oy,
      vx: fallDir * randRange(rng, 0.4, 2.1) + randRange(rng, -0.9, 0.9),
      vy: isCrackShard ? randRange(rng, 1.3, 2.9) : randRange(rng, 0.9, 2.2),
      spin: randRange(rng, -8.5, 8.5),
      t0: isCrackShard ? randRange(rng, 0.06, 0.26) : randRange(rng, 0.68, 0.80),
      dur: randRange(rng, 0.55, 0.88),
    });
  }

  // 5) Subtle dark-amber impact dust puff
  const dustGroup = new THREE.Group();
  const dustMat = new THREE.MeshBasicMaterial({
    color: '#462b17',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  for (let d = 0; d < 4; d++) {
    const puff = new THREE.Mesh(new THREE.CircleGeometry(0.45 + d * 0.14, 14), dustMat);
    puff.position.set(breakX + fallDir * (height * (0.42 + d * 0.11)), 0.16 + d * 0.05, 0.04);
    puff.scale.set(1.55, 0.62, 1);
    puff.userData.castShadow = false;
    dustGroup.add(puff);
  }
  dustGroup.visible = false;
  group.add(dustGroup);

  const update = (fallProgressRaw: number, _time: number): void => {
    const p = THREE.MathUtils.clamp(fallProgressRaw, 0, 1);

    // Phase 1 (0..0.18): stress tremor & initial crack tilt; Phase 2 (0.18..0.76): gravity fall; Phase 3 (0.76..1): impact bounce & settle
    let trunkAngle = 0;
    let crackVib = 0;
    if (p <= 0.001) {
      trunkAngle = 0;
    } else if (p < 0.18) {
      const k = p / 0.18;
      crackVib = Math.sin(k * Math.PI * 5.0) * 0.018 * (1 - k * 0.4);
      trunkAngle = 0.055 * k * k + crackVib;
    } else if (p < 0.76) {
      const u = (p - 0.18) / 0.58;
      trunkAngle = THREE.MathUtils.lerp(0.055, 1.46, Math.pow(u, 2.2));
    } else {
      const s = (p - 0.76) / 0.24;
      const bounce = Math.sin(s * Math.PI * 2.2) * Math.exp(-s * 4.2) * 0.075;
      trunkAngle = 1.46 - bounce;
    }

    trunkPivot.rotation.z = -fallDir * trunkAngle;

    // Articulated boughs lag behind due to aerodynamic drag, whip on impact, and top bough snaps forward
    const velFactor = p > 0.18 && p < 0.76 ? Math.sin(((p - 0.18) / 0.58) * Math.PI) : 0;
    const impactS = THREE.MathUtils.clamp((p - 0.74) / 0.26, 0, 1);
    const whipOsc = impactS > 0 ? Math.sin(impactS * Math.PI * 2.5) * Math.exp(-impactS * 3.8) : 0;

    for (const bp of boughs) {
      const dragRot = fallDir * velFactor * bp.lagScale;
      const whipRot = -fallDir * whipOsc * bp.impactWhip;
      if (bp.detaches && p > 0.74) {
        const snapU = THREE.MathUtils.smoothstep(p, 0.74, 0.96);
        bp.pivot.position.set(
          bp.baseX + bp.detachOffsetX * snapU * 0.32,
          bp.baseY + bp.detachOffsetY * snapU * 0.32,
          bp.pivot.position.z
        );
        bp.pivot.rotation.z = bp.baseZRot + dragRot + whipRot + bp.detachSpin * snapU;
      } else {
        bp.pivot.position.set(bp.baseX, bp.baseY, bp.pivot.position.z);
        bp.pivot.rotation.z = bp.baseZRot + dragRot + whipRot;
      }
    }

    // Splinters & torn leaf shards
    for (const sp of splinters) {
      if (p < sp.t0 || p >= 0.995) {
        sp.mesh.visible = false;
        continue;
      }
      const lt = (p - sp.t0) / sp.dur;
      if (lt >= 1) {
        sp.mesh.visible = false;
        continue;
      }
      sp.mesh.visible = true;
      const dt = lt * sp.dur * 1.4;
      const px = sp.ox + sp.vx * dt;
      const py = Math.max(0.02, sp.oy + sp.vy * dt - 4.8 * dt * dt);
      sp.mesh.position.set(px, py, 0.05);
      sp.mesh.rotation.z = sp.spin * dt;
      sp.mat.opacity = lt < 0.15 ? lt / 0.15 : 1 - Math.pow((lt - 0.15) / 0.85, 1.5);
    }

    // Subtle dark-amber impact dust puff
    const dustU = THREE.MathUtils.clamp((p - 0.72) / 0.28, 0, 1);
    if (dustU > 0.005 && dustU < 0.995) {
      dustGroup.visible = true;
      dustGroup.position.y = dustU * 0.38;
      dustGroup.scale.set(0.85 + dustU * 0.55, 0.75 + dustU * 0.45, 1);
      dustMat.opacity = Math.sin(dustU * Math.PI) * 0.24;
    } else {
      dustGroup.visible = false;
    }
  };

  update(0, 0);
  return { group, update };
}
