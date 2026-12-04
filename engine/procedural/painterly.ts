import * as THREE from 'three';
import { createRng, fbm1D, hashString, randRange } from '../core/rng.ts';
import { MaterialClass } from '../core/types.ts';
import { cloneSilhouetteMaterialWithColorMap } from '../shaders/silhouette.glsl.ts';
import { tagSilhouetteGeometry } from './terrain.ts';

const TEXTURE_CACHE = new Map<string, THREE.CanvasTexture>();

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create Canvas2D context for painterly texture generation.');
  }
  ctx.clearRect(0, 0, width, height);
  return { canvas, ctx };
}

function finalizeCanvasTexture(key: string, canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  TEXTURE_CACHE.set(key, tex);
  return tex;
}

function fillPathPoints(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  closed = true
): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  if (closed) ctx.closePath();
}

/**
 * Creates a textured quad whose local origin (0,0) sits at normalized Canvas anchor
 * `(anchorX, anchorY)` where `(0,0)` is bottom-left and `(1,1)` is top-right.
 */
export function createPainterlyQuadMesh(
  texture: THREE.Texture,
  width: number,
  height: number,
  baseMaterial: THREE.Material,
  options: {
    anchorX?: number;
    anchorY?: number;
    alphaTest?: number;
    transparent?: boolean;
    depthWrite?: boolean;
    hazeOverride?: number;
    materialClass?: MaterialClass;
    name?: string;
    castShadow?: boolean;
  } = {}
): THREE.Mesh {
  const {
    anchorX = 0.5,
    anchorY = 0.5,
    alphaTest = 0.12,
    transparent = true,
    depthWrite = false,
    hazeOverride,
    materialClass = 'velvet-paper',
    name,
    castShadow = false,
  } = options;

  const geo = new THREE.PlaneGeometry(width, height, 1, 1);
  geo.translate((0.5 - anchorX) * width, (0.5 - anchorY) * height, 0);
  tagSilhouetteGeometry(geo, { surfaceType: materialClass });

  const mat = cloneSilhouetteMaterialWithColorMap(baseMaterial, texture, {
    alphaTest,
    transparent,
    depthWrite,
    hazeOverride,
    materialClass,
  });

  const mesh = new THREE.Mesh(geo, mat);
  if (name) mesh.name = name;
  mesh.userData.castShadow = castShadow;
  return mesh;
}

/**
 * Synchronously rasterizes a CC0 SVG silhouette (including potrace <g transform="translate(...) scale(...)">)
 * into a crisp, high-resolution velvet-black RGBA CanvasTexture with normalized bounding fit.
 */
export function createSvgSilhouetteTexture(
  svgRaw: string,
  key: string,
  options: {
    width?: number;
    height?: number;
    flipX?: boolean;
    topTone?: string;
    bottomTone?: string;
    paddingFrac?: number;
  } = {}
): { texture: THREE.CanvasTexture; aspect: number } {
  const {
    width = 1024,
    height = 768,
    flipX = false,
    topTone = '#141724',
    bottomTone = '#040407',
    paddingFrac = 0.04,
  } = options;
  const cacheKey = `svg:${key}:${width}x${height}:fx=${flipX ? 1 : 0}:v5`;
  const cached = TEXTURE_CACHE.get(cacheKey);
  if (cached) {
    const storedAspect = (cached.userData?.contentAspect as number | undefined) ?? width / height;
    return { texture: cached, aspect: storedAspect };
  }

  const { canvas, ctx } = makeCanvas(width, height);
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgRaw, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');

  let vbW = 1000;
  let vbH = 1000;
  const vbAttr = svgEl?.getAttribute('viewBox');
  if (vbAttr) {
    const parts = vbAttr.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      vbW = parts[2];
      vbH = parts[3];
    }
  }

  // Parse group transform if present (e.g. potrace translate(0, H) scale(0.1, -0.1))
  let tx = 0;
  let ty = 0;
  let sx = 1;
  let sy = 1;
  const gEl = svgEl?.querySelector('g[transform]');
  const tf = gEl?.getAttribute('transform') ?? '';
  const trMatch = tf.match(/translate\(\s*([^,\s)]+)[\s,]+([^)]+)\)/);
  if (trMatch) {
    tx = Number.parseFloat(trMatch[1]) || 0;
    ty = Number.parseFloat(trMatch[2]) || 0;
  }
  const scMatch = tf.match(/scale\(\s*([^,\s)]+)(?:[\s,]+([^)]+))?\)/);
  if (scMatch) {
    sx = Number.parseFloat(scMatch[1]) || 1;
    sy = scMatch[2] !== undefined ? Number.parseFloat(scMatch[2]) || sx : sx;
  }

  // Paint onto an offscreen canvas first so we can auto-crop whitespace and align feet cleanly at bottom
  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = width;
  rawCanvas.height = height;
  const rCtx = rawCanvas.getContext('2d');
  if (rCtx && svgEl) {
    const padX = width * paddingFrac;
    const padY = height * paddingFrac;
    const fitScale = Math.min((width - padX * 2) / vbW, (height - padY * 2) / vbH);
    const ox = (width - vbW * fitScale) * 0.5;
    const oy = (height - vbH * fitScale) * 0.5;

    rCtx.save();
    if (flipX) {
      rCtx.translate(width, 0);
      rCtx.scale(-1, 1);
    }
    rCtx.translate(ox, oy);
    rCtx.scale(fitScale, fitScale);
    rCtx.translate(tx, ty);
    rCtx.scale(sx, sy);

    rCtx.fillStyle = '#ffffff';
    const pathEls = Array.from(svgEl.querySelectorAll('path'));
    for (const p of pathEls) {
      const d = p.getAttribute('d');
      if (d) {
        rCtx.fill(new Path2D(d));
      }
    }
    rCtx.restore();
  }

  // Scan alpha bounds to compute exact content aspect ratio and pack cleanly bottom-aligned
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  if (rCtx) {
    const img = rCtx.getImageData(0, 0, width, height).data;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (img[(y * width + x) * 4 + 3] > 20) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }

  const cw = Math.max(1, maxX - minX + 1);
  const ch = Math.max(1, maxY - minY + 1);
  const contentAspect = maxX >= minX && maxY >= minY ? cw / ch : vbW / vbH;

  if (maxX >= minX && maxY >= minY) {
    // Stretch tight silhouette cleanly into full canvas padding [0.02..0.98] for crisp sampling
    const margin = 12;
    ctx.save();
    ctx.drawImage(
      rawCanvas,
      minX,
      minY,
      cw,
      ch,
      margin,
      margin,
      width - margin * 2,
      height - margin * 2
    );
    ctx.globalCompositeOperation = 'source-in';
    const grad = ctx.createLinearGradient(0, margin, 0, height - margin);
    grad.addColorStop(0, topTone);
    grad.addColorStop(0.45, '#07080d');
    grad.addColorStop(1, bottomTone);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  const tex = finalizeCanvasTexture(cacheKey, canvas);
  tex.userData = { contentAspect };
  return { texture: tex, aspect: contentAspect };
}

export type MountainVariant = 'far-twilight' | 'mid-amber' | 'dawn-sapphire';

export interface PaintedMountainOptions {
  seed?: string;
  variant?: MountainVariant;
  width?: number;
  height?: number;
  /** Optional central V-canyon dip [0..1] opening a luminous vista corridor */
  canyonDip?: number;
  /** Tiny cliff-ledge conifer silhouettes for monumental scale */
  addRidgePines?: boolean;
}

/**
 * Generates broad, sweeping, layered alpine rock massifs (zero EKG sawtooth spikes,
 * zero pyramid triangles) with stepped escarpment plateaus, internal ridge volume,
 * soft valley mist separation, and subtle crag-perched pine silhouettes.
 */
export function createPaintedMountainTexture(
  options: PaintedMountainOptions = {}
): THREE.CanvasTexture {
  const {
    seed = 'mountain-range-v6',
    variant = 'mid-amber',
    width = 2048,
    height = 1024,
    canyonDip = 0.0,
    addRidgePines = true,
  } = options;
  const key = `mountain:${seed}:${variant}:${width}x${height}:dip=${canyonDip.toFixed(2)}:v6b`;
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const { canvas, ctx } = makeCanvas(width, height);
  const rng = createRng(seed);

  const palettes: Record<
    MountainVariant,
    {
      shadow: string;
      mid: string;
      top: string;
      farMassif: string;
      mist: string;
      pine: string;
    }
  > = {
    'far-twilight': {
      shadow: '#19203a',
      mid: '#262f50',
      top: '#3a4166',
      farMassif: 'rgba(54, 62, 98, 0.62)',
      mist: 'rgba(144, 130, 148, 0.30)',
      pine: '#1b223a',
    },
    'mid-amber': {
      shadow: '#0c0d16',
      mid: '#171928',
      top: '#26283d',
      farMassif: 'rgba(34, 38, 62, 0.72)',
      mist: 'rgba(176, 124, 82, 0.24)',
      pine: '#0b0c14',
    },
    'dawn-sapphire': {
      shadow: '#131b32',
      mid: '#202b4b',
      top: '#364066',
      farMassif: 'rgba(56, 68, 108, 0.66)',
      mist: 'rgba(180, 174, 196, 0.30)',
      pine: '#131b30',
    },
  };
  const pal = palettes[variant];

  const broadMassif = (u: number, s: number, ampMod = 1.0): number => {
    const th = u * Math.PI * 2;
    const oct1 = fbm1D(Math.cos(th * 1.0) * 1.2 + Math.sin(th * 1.0) * 0.9, 2, s);
    const oct2 = fbm1D(Math.cos(th * 2.0) * 1.3 - Math.sin(th * 2.0) * 1.1, 2, s + 137);
    const oct3 = fbm1D(Math.cos(th * 3.8) * 1.1 + Math.sin(th * 3.8) * 1.0, 2, s + 277);
    return THREE.MathUtils.clamp((oct1 * 0.56 + oct2 * 0.30 + oct3 * 0.14) * ampMod, 0.0, 1.0);
  };

  const sampleCount = 320;
  const baseSeed = (hashString(seed) % 4096) + 73;

  // Distant secondary mountain ridge behind the primary massif
  const backRidgeY: number[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    const u = i / sampleCount;
    let hBack = 0.28 + broadMassif((u + 0.18) % 1.0, baseSeed + 613, 0.64);
    if (canyonDip > 0.01) {
      const distC = Math.abs(u - 0.5) / 0.26;
      const valleyMask = Math.exp(-distC * distC * 1.35);
      hBack = hBack * (1.0 - canyonDip * 0.72 * valleyMask);
    }
    hBack = THREE.MathUtils.clamp(hBack, 0.16, 0.92);
    backRidgeY.push(height * (1.0 - hBack));
  }
  backRidgeY[sampleCount] = backRidgeY[0];

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, height);
  for (let i = 0; i <= sampleCount; i++) {
    ctx.lineTo((i / sampleCount) * width, backRidgeY[i]);
  }
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fillStyle = pal.farMassif;
  ctx.fill();

  const sepMist = ctx.createLinearGradient(0, height * 0.35, 0, height);
  sepMist.addColorStop(0, 'rgba(0,0,0,0)');
  sepMist.addColorStop(0.55, pal.mist);
  sepMist.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sepMist;
  ctx.fill();
  ctx.restore();

  // Primary sweeping foreground massif (broad alpine shoulders, zero spiky EKG teeth)
  const ridgeY: number[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    const u = i / sampleCount;
    const th = u * Math.PI * 2;
    const macro = broadMassif(u, baseSeed, 0.68);
    const terraceWave = Math.sin(th * 5.0 + 0.7) * 0.045 + Math.cos(th * 3.0) * 0.055;
    const subtleCrag = (fbm1D(Math.cos(th * 5.0) * 1.6, 2, baseSeed + 411) - 0.5) * 0.07;

    let hNorm = 0.20 + macro + terraceWave + subtleCrag;

    if (canyonDip > 0.01) {
      const distC = Math.abs(u - 0.5) / 0.25;
      const valleyMask = Math.exp(-distC * distC * 1.45);
      const flankBoost = Math.min(0.24, Math.abs(u - 0.5) * 0.42);
      hNorm = hNorm * (1.0 - canyonDip * 0.74 * valleyMask) + flankBoost * canyonDip;
    }

    hNorm = THREE.MathUtils.clamp(hNorm, 0.14, 0.88);
    ridgeY.push(height * (1.0 - hNorm));
  }
  ridgeY[sampleCount] = ridgeY[0];

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, height);
  for (let i = 0; i <= sampleCount; i++) {
    ctx.lineTo((i / sampleCount) * width, ridgeY[i]);
  }
  ctx.lineTo(width, height);
  ctx.closePath();

  const bodyGrad = ctx.createLinearGradient(0, height * 0.10, 0, height);
  bodyGrad.addColorStop(0, pal.top);
  bodyGrad.addColorStop(0.52, pal.mid);
  bodyGrad.addColorStop(1, pal.shadow);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.clip();

  for (let s = 0; s < 12; s++) {
    const startIdx = Math.floor(randRange(rng, 20, sampleCount - 20));
    const sx = (startIdx / sampleCount) * width;
    const sy = ridgeY[startIdx];
    const dir = s % 2 === 0 ? -1 : 1;
    const ribW = randRange(rng, 180, 380);

    const g = ctx.createLinearGradient(sx, sy, sx + dir * ribW, height);
    if (dir < 0) {
      g.addColorStop(0, 'rgba(222, 184, 146, 0.11)');
      g.addColorStop(0.42, 'rgba(72, 80, 118, 0.10)');
      g.addColorStop(1, 'rgba(10, 12, 22, 0.0)');
    } else {
      g.addColorStop(0, 'rgba(8, 10, 18, 0.30)');
      g.addColorStop(1, 'rgba(8, 10, 18, 0.0)');
    }

    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    const midX = sx + dir * ribW * 0.5 + randRange(rng, -30, 30);
    const midY = THREE.MathUtils.lerp(sy, height, 0.42);
    ctx.quadraticCurveTo(midX, midY, sx + dir * ribW * 0.95, height);
    ctx.lineTo(sx + dir * ribW * 1.45, height);
    ctx.closePath();
    ctx.fill();
  }

  // Soft canyon-floor mist cushion inside mountain base
  const valleyMist = ctx.createLinearGradient(0, height * 0.56, 0, height);
  valleyMist.addColorStop(0, 'rgba(0,0,0,0)');
  valleyMist.addColorStop(1, pal.mist);
  ctx.fillStyle = valleyMist;
  ctx.fillRect(0, height * 0.56, width, height * 0.44);
  ctx.restore();

  // Tiny crag-perched pine tree silhouettes along outer mountain shelves for monumental scale
  if (addRidgePines) {
    ctx.save();
    ctx.fillStyle = pal.pine;
    for (let i = 16; i < sampleCount - 16; i += 6) {
      const slope = Math.abs(ridgeY[Math.min(sampleCount, i + 2)] - ridgeY[Math.max(0, i - 2)]);
      if (slope > 18 || rng() > 0.34) continue;
      const px = (i / sampleCount) * width;
      const py = ridgeY[i] + 2;
      const treeH = randRange(rng, 14, 28);
      for (let tier = 0; tier < 3; tier++) {
        const ty = py - treeH * (0.28 + tier * 0.26);
        const tw = treeH * (0.34 - tier * 0.075);
        ctx.beginPath();
        ctx.moveTo(px, ty - treeH * 0.36);
        ctx.lineTo(px + tw, ty);
        ctx.lineTo(px - tw, ty);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillRect(px - 1, py - treeH * 0.3, 2, treeH * 0.35);
    }
    ctx.restore();
  }

  // Smooth bottom mist feathering AND gentle horizontal side alpha fade so adjacent cards never cut vertically
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const fade = ctx.createLinearGradient(0, height * 0.80, 0, height);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, height * 0.80, width, height * 0.20);

  const sideFadeL = ctx.createLinearGradient(0, 0, width * 0.14, 0);
  sideFadeL.addColorStop(0, 'rgba(0,0,0,1)');
  sideFadeL.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sideFadeL;
  ctx.fillRect(0, 0, width * 0.14, height);

  const sideFadeR = ctx.createLinearGradient(width * 0.86, 0, width, 0);
  sideFadeR.addColorStop(0, 'rgba(0,0,0,0)');
  sideFadeR.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = sideFadeR;
  ctx.fillRect(width * 0.86, 0, width * 0.14, height);
  ctx.restore();

  return finalizeCanvasTexture(key, canvas);
}

/**
 * Rich velvet-black & warm bronze-shaded Warhorse barrel with saddle & trappings (+X right).
 * Zero cartoon outer borders; warm amber rim light strictly along upper silhouette edge.
 */
export function createWarhorseBodyTexture(): THREE.CanvasTexture {
  const key = 'warhorse-body-v4b';
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const { canvas, ctx } = makeCanvas(512, 384);
  ctx.save();

  const drawBodyPath = () => {
    ctx.beginPath();
    ctx.moveTo(74, 184);
    ctx.bezierCurveTo(90, 108, 166, 102, 220, 124);
    ctx.bezierCurveTo(268, 134, 314, 110, 372, 102);
    ctx.bezierCurveTo(426, 110, 452, 162, 438, 224);
    ctx.bezierCurveTo(418, 276, 366, 294, 302, 286);
    ctx.bezierCurveTo(234, 276, 182, 286, 118, 278);
    ctx.bezierCurveTo(64, 262, 58, 222, 74, 184);
    ctx.closePath();
  };

  drawBodyPath();
  const bodyGrad = ctx.createLinearGradient(256, 102, 256, 292);
  bodyGrad.addColorStop(0, '#2c1c16');
  bodyGrad.addColorStop(0.26, '#0d090c');
  bodyGrad.addColorStop(1, '#040407');
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  ctx.save();
  drawBodyPath();
  ctx.clip();

  // Subtle internal muscle modeling on shoulder and hindquarters
  const shoulderSheen = ctx.createRadialGradient(382, 168, 10, 372, 180, 90);
  shoulderSheen.addColorStop(0, 'rgba(175, 108, 54, 0.22)');
  shoulderSheen.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shoulderSheen;
  ctx.fillRect(260, 90, 200, 200);

  const hipSheen = ctx.createRadialGradient(132, 174, 10, 138, 188, 84);
  hipSheen.addColorStop(0, 'rgba(155, 96, 48, 0.18)');
  hipSheen.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hipSheen;
  ctx.fillRect(50, 90, 180, 200);

  // Subtle dark crimson-brown saddle blanket & chest strap (blends into shadow silhouette)
  ctx.fillStyle = '#1f0d10';
  ctx.beginPath();
  ctx.moveTo(192, 120);
  ctx.lineTo(312, 120);
  ctx.lineTo(300, 198);
  ctx.lineTo(202, 192);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(218, 146, 72, 0.45)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(286, 132);
  ctx.quadraticCurveTo(372, 166, 436, 182);
  ctx.moveTo(205, 132);
  ctx.quadraticCurveTo(138, 152, 82, 190);
  ctx.stroke();
  ctx.restore();

  // Soft golden-amber backlight rim strictly along top back & chest curve
  ctx.strokeStyle = 'rgba(242, 178, 92, 0.58)';
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(98, 136);
  ctx.bezierCurveTo(148, 106, 188, 114, 218, 126);
  ctx.moveTo(314, 116);
  ctx.bezierCurveTo(354, 100, 416, 112, 438, 164);
  ctx.stroke();

  ctx.restore();
  return finalizeCanvasTexture(key, canvas);
}

/**
 * Rich velvet-black stallion neck, organic flowing dark mane, and chiseled head.
 */
export function createWarhorseHeadNeckTexture(): THREE.CanvasTexture {
  const key = 'warhorse-headneck-v4b';
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const { canvas, ctx } = makeCanvas(384, 384);
  ctx.save();

  // Soft organic windswept mane mass (natural curved locks, zero spiky comb teeth)
  ctx.fillStyle = '#09070b';
  ctx.beginPath();
  ctx.moveTo(212, 86);
  ctx.bezierCurveTo(164, 68, 120, 82, 84, 114);
  ctx.quadraticCurveTo(132, 118, 166, 134);
  ctx.bezierCurveTo(126, 134, 96, 154, 72, 182);
  ctx.quadraticCurveTo(120, 178, 152, 198);
  ctx.bezierCurveTo(118, 206, 94, 224, 78, 248);
  ctx.quadraticCurveTo(118, 250, 144, 272);
  ctx.lineTo(136, 336);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(232, 164, 84, 0.36)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(208, 86);
  ctx.bezierCurveTo(164, 70, 122, 84, 88, 112);
  ctx.stroke();

  // Muscular arched neck & sculpted equine head
  ctx.beginPath();
  ctx.moveTo(116, 342);
  ctx.bezierCurveTo(146, 240, 178, 148, 226, 86);
  ctx.lineTo(244, 52);
  ctx.lineTo(260, 78);
  ctx.lineTo(276, 48);
  ctx.lineTo(286, 84);
  ctx.bezierCurveTo(318, 108, 344, 148, 356, 178);
  ctx.bezierCurveTo(360, 198, 340, 212, 322, 206);
  ctx.lineTo(304, 194);
  ctx.bezierCurveTo(284, 198, 264, 188, 246, 174);
  ctx.bezierCurveTo(234, 232, 218, 294, 198, 348);
  ctx.closePath();

  const neckGrad = ctx.createLinearGradient(140, 60, 350, 320);
  neckGrad.addColorStop(0, '#2e1d16');
  neckGrad.addColorStop(0.32, '#0c090d');
  neckGrad.addColorStop(1, '#040407');
  ctx.fillStyle = neckGrad;
  ctx.fill();

  // Subtle bronze bridle & faint gleaming eye
  ctx.strokeStyle = 'rgba(224, 158, 82, 0.42)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(268, 92);
  ctx.lineTo(272, 166);
  ctx.moveTo(324, 148);
  ctx.lineTo(298, 192);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 206, 120, 0.8)';
  ctx.beginPath();
  ctx.ellipse(294, 114, 4.0, 2.5, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // Thin warm crest & muzzle edge rim
  ctx.strokeStyle = 'rgba(248, 186, 98, 0.62)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(150, 256);
  ctx.bezierCurveTo(176, 182, 196, 126, 228, 86);
  ctx.moveTo(276, 52);
  ctx.lineTo(286, 84);
  ctx.bezierCurveTo(318, 108, 344, 148, 354, 176);
  ctx.stroke();

  ctx.restore();
  return finalizeCanvasTexture(key, canvas);
}

/**
 * Deep velvet muscular Warhorse limb with subtle warm bronze front-edge rim.
 */
export function createWarhorseLegTexture(isUpper: boolean, isFore: boolean): THREE.CanvasTexture {
  const key = `warhorse-leg:${isUpper ? 'u' : 'l'}:${isFore ? 'f' : 'h'}:v4b`;
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const w = 320;
  const h = 160;
  const { canvas, ctx } = makeCanvas(w, h);
  const cy = h * 0.5;

  ctx.beginPath();
  if (isUpper) {
    const r0 = isFore ? 48 : 58;
    const r1 = isFore ? 24 : 28;
    ctx.moveTo(42, cy - r0);
    ctx.bezierCurveTo(140, cy - r0 * 0.92, 225, cy - r1 * 1.15, 286, cy - r1);
    ctx.arc(286, cy, r1, -Math.PI * 0.5, Math.PI * 0.5, false);
    ctx.bezierCurveTo(220, cy + r1 * 1.25, 136, cy + r0 * 1.05, 42, cy + r0);
    ctx.arc(42, cy, r0, Math.PI * 0.5, Math.PI * 1.5, false);
  } else {
    const r0 = 23;
    const r1 = 15;
    ctx.moveTo(32, cy - r0);
    ctx.lineTo(228, cy - r1);
    ctx.quadraticCurveTo(256, cy - r1 * 1.3, 276, cy - 23);
    ctx.lineTo(298, cy + 17);
    ctx.lineTo(260, cy + 19);
    ctx.quadraticCurveTo(240, cy + r1, 224, cy + r1);
    ctx.lineTo(32, cy + r0);
    ctx.arc(32, cy, r0, Math.PI * 0.5, Math.PI * 1.5, false);
  }
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, cy - 52, 0, cy + 52);
  grad.addColorStop(0, '#2b1b15');
  grad.addColorStop(0.28, '#0b080b');
  grad.addColorStop(1, '#040407');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = 'rgba(235, 168, 86, 0.45)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (isUpper) {
    const r0 = isFore ? 48 : 58;
    const r1 = isFore ? 24 : 28;
    ctx.moveTo(58, cy - r0 * 0.94);
    ctx.bezierCurveTo(140, cy - r0 * 0.9, 225, cy - r1 * 1.12, 286, cy - r1);
  } else {
    ctx.moveTo(42, cy - 22);
    ctx.lineTo(228, cy - 15);
    ctx.lineTo(276, cy - 22);
  }
  ctx.stroke();

  return finalizeCanvasTexture(key, canvas);
}

/**
 * Rich velvet-black armored Turkish Horse-Archer with subtle dark-bronze lamellar glint.
 */
export function createHorseArcherTexture(
  weapon: 'bow' | 'lance' | 'torch' | 'banner'
): THREE.CanvasTexture {
  const key = `horse-archer:${weapon}:v5`;
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const { canvas, ctx } = makeCanvas(512, 512);
  ctx.save();

  // Flowing dark silhouette cloak
  ctx.fillStyle = '#06060b';
  ctx.beginPath();
  ctx.moveTo(212, 188);
  ctx.bezierCurveTo(148, 206, 108, 266, 86, 338);
  ctx.quadraticCurveTo(152, 344, 218, 304);
  ctx.closePath();
  ctx.fill();

  // Back quiver + slender arrows
  ctx.save();
  ctx.translate(184, 238);
  ctx.rotate(-0.52);
  ctx.fillStyle = '#08080e';
  ctx.fillRect(-13, -52, 26, 98);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#0a0a11';
  for (let a = -7; a <= 7; a += 7) {
    ctx.beginPath();
    ctx.moveTo(a, -52);
    ctx.lineTo(a - 2, -82);
    ctx.stroke();
  }
  ctx.restore();

  // Stirrup rider leg
  ctx.fillStyle = '#040407';
  ctx.beginPath();
  ctx.moveTo(222, 314);
  ctx.quadraticCurveTo(266, 334, 254, 404);
  ctx.lineTo(274, 412);
  ctx.lineTo(264, 422);
  ctx.lineTo(224, 414);
  ctx.quadraticCurveTo(232, 356, 200, 330);
  ctx.closePath();
  ctx.fill();

  // Clean dark velvet armored torso (zero cartoon scale scribbles!)
  const torsoGrad = ctx.createLinearGradient(195, 168, 286, 324);
  torsoGrad.addColorStop(0, '#141522');
  torsoGrad.addColorStop(0.5, '#07070c');
  torsoGrad.addColorStop(1, '#040407');
  ctx.fillStyle = torsoGrad;
  ctx.beginPath();
  ctx.moveTo(198, 324);
  ctx.quadraticCurveTo(194, 240, 208, 178);
  ctx.lineTo(270, 176);
  ctx.quadraticCurveTo(284, 242, 268, 324);
  ctx.closePath();
  ctx.fill();

  // Flowing helmet horsehair plume
  ctx.fillStyle = '#07070c';
  ctx.beginPath();
  ctx.moveTo(234, 92);
  ctx.bezierCurveTo(188, 66, 146, 98, 124, 152);
  ctx.quadraticCurveTo(164, 134, 214, 118);
  ctx.closePath();
  ctx.fill();

  // Sharp conical nomadic miğfer helmet profile
  ctx.fillStyle = '#090910';
  ctx.beginPath();
  ctx.moveTo(212, 174);
  ctx.quadraticCurveTo(204, 128, 218, 102);
  ctx.quadraticCurveTo(234, 86, 242, 66);
  ctx.lineTo(250, 88);
  ctx.quadraticCurveTo(274, 104, 272, 134);
  ctx.lineTo(280, 146);
  ctx.lineTo(272, 160);
  ctx.quadraticCurveTo(266, 178, 244, 180);
  ctx.closePath();
  ctx.fill();

  // Bow-arm / weapon arm
  ctx.fillStyle = '#06060b';
  ctx.beginPath();
  ctx.moveTo(254, 188);
  ctx.lineTo(354, 206);
  ctx.lineTo(350, 226);
  ctx.lineTo(246, 214);
  ctx.closePath();
  ctx.fill();

  if (weapon === 'bow') {
    ctx.strokeStyle = '#0a090e';
    ctx.lineWidth = 5.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(334, 124);
    ctx.bezierCurveTo(372, 144, 382, 186, 358, 216);
    ctx.bezierCurveTo(382, 246, 372, 288, 334, 308);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(240, 200, 140, 0.45)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(334, 124);
    ctx.lineTo(276, 204);
    ctx.lineTo(334, 308);
    ctx.stroke();

    ctx.strokeStyle = '#0d0b10';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(276, 204);
    ctx.lineTo(426, 200);
    ctx.stroke();
  } else if (weapon === 'lance') {
    ctx.strokeStyle = '#09090e';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(160, 268);
    ctx.lineTo(474, 146);
    ctx.stroke();
  } else if (weapon === 'torch') {
    ctx.strokeStyle = '#09090e';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(350, 232);
    ctx.lineTo(372, 142);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#09090e';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(348, 330);
    ctx.lineTo(356, 32);
    ctx.stroke();
  }

  ctx.restore();
  return finalizeCanvasTexture(key, canvas);
}

/**
 * Grounded heroic dark-velvet Hero Alp warrior silhouette with muscular chest/shoulders,
 * quiver, curved kilij scabbard, and delicate warm armor rim lines.
 */
export function createHeroWarriorBodyTexture(): THREE.CanvasTexture {
  const key = 'hero-alp-body-v6';
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const { canvas, ctx } = makeCanvas(512, 512);
  ctx.save();

  // Broad flowing steppe cloak behind shoulder & hips
  ctx.fillStyle = '#06060b';
  ctx.beginPath();
  ctx.moveTo(222, 162);
  ctx.bezierCurveTo(156, 198, 122, 296, 112, 412);
  ctx.quadraticCurveTo(186, 418, 238, 376);
  ctx.closePath();
  ctx.fill();

  // Back quiver + arrows
  ctx.save();
  ctx.translate(198, 224);
  ctx.rotate(-0.46);
  ctx.fillStyle = '#090910';
  ctx.fillRect(-15, -52, 30, 98);
  ctx.strokeStyle = '#0d0d16';
  ctx.lineWidth = 2.6;
  for (let a = -8; a <= 8; a += 8) {
    ctx.beginPath();
    ctx.moveTo(a, -52);
    ctx.lineTo(a, -84);
    ctx.stroke();
  }
  ctx.restore();

  // Grounded broad-shouldered lamellar armor torso & belted coat skirt
  const torsoGrad = ctx.createLinearGradient(196, 160, 322, 385);
  torsoGrad.addColorStop(0, '#191a2a');
  torsoGrad.addColorStop(0.42, '#08080e');
  torsoGrad.addColorStop(1, '#040407');
  ctx.fillStyle = torsoGrad;
  ctx.beginPath();
  ctx.moveTo(202, 360);
  ctx.quadraticCurveTo(198, 246, 212, 166);
  ctx.lineTo(302, 166);
  ctx.quadraticCurveTo(314, 248, 296, 360);
  ctx.quadraticCurveTo(250, 372, 202, 360);
  ctx.closePath();
  ctx.fill();

  // Subtle shoulder pauldron & belt bronze glint
  ctx.strokeStyle = 'rgba(218, 152, 78, 0.36)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(216, 174);
  ctx.quadraticCurveTo(256, 166, 300, 174);
  ctx.moveTo(212, 286);
  ctx.quadraticCurveTo(254, 294, 294, 284);
  ctx.stroke();

  // Curved kilij scabbard angled behind hip
  ctx.strokeStyle = '#06060b';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(254, 308);
  ctx.quadraticCurveTo(194, 358, 142, 422);
  ctx.stroke();

  // Pointed nomadic steppe helmet + chiseled profile
  ctx.fillStyle = '#090910';
  ctx.beginPath();
  ctx.moveTo(230, 164);
  ctx.quadraticCurveTo(218, 118, 234, 84);
  ctx.lineTo(258, 46);
  ctx.lineTo(276, 84);
  ctx.quadraticCurveTo(300, 102, 298, 128);
  ctx.lineTo(308, 140);
  ctx.lineTo(296, 152);
  ctx.quadraticCurveTo(286, 168, 258, 170);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(226, 164, 86, 0.38)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(258, 48);
  ctx.lineTo(275, 84);
  ctx.quadraticCurveTo(298, 102, 296, 128);
  ctx.stroke();

  ctx.restore();
  return finalizeCanvasTexture(key, canvas);
}

/**
 * Grounded dark-velvet Hero limb silhouette with muscular proportions (no stick-figure limbs).
 */
export function createHeroLimbTexture(
  kind: 'thigh' | 'shin' | 'upper-arm' | 'lower-arm'
): THREE.CanvasTexture {
  const key = `hero-limb:${kind}:v6`;
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const w = 256;
  const h = 128;
  const { canvas, ctx } = makeCanvas(w, h);
  const cy = h * 0.5;

  const r0 = kind === 'thigh' ? 44 : kind === 'shin' ? 30 : kind === 'upper-arm' ? 30 : 22;
  const r1 = kind === 'thigh' ? 29 : kind === 'shin' ? 20 : kind === 'upper-arm' ? 22 : 16;

  ctx.beginPath();
  ctx.moveTo(32, cy - r0);
  ctx.lineTo(212, cy - r1);
  if (kind === 'shin') {
    ctx.lineTo(228, cy - 32);
    ctx.lineTo(242, cy + 14);
    ctx.lineTo(208, cy + r1 + 6);
  } else {
    ctx.arc(212, cy, r1, -Math.PI * 0.5, Math.PI * 0.5, false);
  }
  ctx.lineTo(32, cy + r0);
  ctx.arc(32, cy, r0, Math.PI * 0.5, Math.PI * 1.5, false);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, cy - 42, 0, cy + 42);
  grad.addColorStop(0, '#181826');
  grad.addColorStop(0.36, '#07070c');
  grad.addColorStop(1, '#040407');
  ctx.fillStyle = grad;
  ctx.fill();

  return finalizeCanvasTexture(key, canvas);
}

/**
 * Sleek, muscular dark-velvet Bozkurt (Steppe Grey Wolf) silhouette parts:
 * seamless chest-to-loin profile (zero grey balloon!) + fierce lupine profile + soft amber rim.
 */
export function createBozkurtPartTexture(
  part: 'torso' | 'loin' | 'chest' | 'headneck' | 'tail' | 'leg-upper' | 'leg-lower'
): THREE.CanvasTexture {
  const key = `bozkurt:${part}:v4c`;
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  if (part === 'leg-upper' || part === 'leg-lower') {
    const w = 256;
    const h = 128;
    const { canvas, ctx } = makeCanvas(w, h);
    const cy = h * 0.5;
    const r0 = part === 'leg-upper' ? 32 : 17;
    const r1 = part === 'leg-upper' ? 17 : 12;

    ctx.beginPath();
    ctx.moveTo(32, cy - r0);
    ctx.bezierCurveTo(100, cy - r0 * 0.9, 170, cy - r1 * 1.15, 220, cy - r1);
    if (part === 'leg-lower') {
      ctx.lineTo(234, cy - 23);
      ctx.lineTo(244, cy + 8);
      ctx.lineTo(216, cy + r1);
    } else {
      ctx.arc(220, cy, r1, -Math.PI * 0.5, Math.PI * 0.5, false);
    }
    ctx.bezierCurveTo(165, cy + r1 * 1.2, 95, cy + r0, 32, cy + r0);
    ctx.arc(32, cy, r0, Math.PI * 0.5, Math.PI * 1.5, false);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, cy - 34, 0, cy + 34);
    grad.addColorStop(0, '#1e212e');
    grad.addColorStop(0.25, '#090a10');
    grad.addColorStop(1, '#040508');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(232, 184, 114, 0.36)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(46, cy - r0 + 2);
    ctx.bezierCurveTo(100, cy - r0 * 0.88, 170, cy - r1 * 1.1, 220, cy - r1);
    ctx.stroke();

    return finalizeCanvasTexture(key, canvas);
  }

  const { canvas, ctx } = makeCanvas(512, 320);

  if (part === 'torso' || part === 'loin' || part === 'chest') {
    // Unified sleek anatomical wolf torso (zero mid-rib rectangular cut, zero hanging throat balloon!)
    ctx.beginPath();
    ctx.moveTo(64, 166); // muscular rump (-X)
    ctx.bezierCurveTo(86, 102, 172, 104, 246, 114); // slender waist & strong back
    ctx.bezierCurveTo(318, 106, 392, 98, 434, 128); // proud muscular shoulder crest
    ctx.bezierCurveTo(446, 168, 424, 206, 372, 212); // tucked deep chest (athletic canine curve!)
    ctx.bezierCurveTo(304, 204, 246, 184, 184, 198); // athletic tucked wolf belly
    ctx.bezierCurveTo(132, 212, 82, 212, 64, 166); // muscular thigh curve
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 96, 0, 220);
    g.addColorStop(0, '#1e212d');
    g.addColorStop(0.28, '#090a10');
    g.addColorStop(1, '#040508');
    ctx.fillStyle = g;
    ctx.fill();

    ctx.strokeStyle = 'rgba(238, 190, 118, 0.45)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(86, 124);
    ctx.bezierCurveTo(156, 98, 286, 106, 428, 126);
    ctx.stroke();
  } else if (part === 'headneck') {
    ctx.beginPath();
    ctx.moveTo(92, 244);
    ctx.bezierCurveTo(118, 174, 146, 122, 184, 86);
    ctx.lineTo(198, 36);
    ctx.lineTo(222, 74);
    ctx.lineTo(234, 32);
    ctx.lineTo(248, 76);
    ctx.lineTo(348, 98);
    ctx.lineTo(352, 118);
    ctx.lineTo(320, 128);
    ctx.lineTo(340, 140);
    ctx.lineTo(254, 164);
    ctx.bezierCurveTo(232, 204, 204, 236, 172, 256);
    ctx.closePath();
    const g = ctx.createLinearGradient(100, 36, 330, 248);
    g.addColorStop(0, '#222634');
    g.addColorStop(0.32, '#0a0b11');
    g.addColorStop(1, '#040508');
    ctx.fillStyle = g;
    ctx.fill();

    ctx.fillStyle = '#ffd86b';
    ctx.beginPath();
    ctx.ellipse(258, 98, 5.8, 3.4, -0.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(246, 202, 128, 0.56)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(112, 196);
    ctx.bezierCurveTo(140, 144, 160, 110, 186, 86);
    ctx.lineTo(198, 36);
    ctx.moveTo(234, 34);
    ctx.lineTo(248, 76);
    ctx.lineTo(348, 98);
    ctx.stroke();
  } else {
    // Graceful slender tapered wolf brush tail sweeping diagonally downward (-X, -Y)
    ctx.beginPath();
    ctx.moveTo(418, 122);
    ctx.bezierCurveTo(336, 128, 236, 178, 134, 236);
    ctx.bezierCurveTo(188, 236, 294, 202, 416, 152);
    ctx.closePath();
    const g = ctx.createLinearGradient(134, 122, 418, 240);
    g.addColorStop(0, '#1c1f2b');
    g.addColorStop(0.45, '#090a10');
    g.addColorStop(1, '#040508');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(235, 186, 116, 0.4)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(414, 124);
    ctx.bezierCurveTo(334, 132, 236, 180, 142, 234);
    ctx.stroke();
  }

  return finalizeCanvasTexture(key, canvas);
}

/**
 * Rich velvet-black eagle body & sweeping splayed-feather wing (zero white border).
 */
export function createEaglePartTexture(part: 'body' | 'wing'): THREE.CanvasTexture {
  const key = `eagle:${part}:v4b`;
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const { canvas, ctx } = makeCanvas(384, 256);

  if (part === 'body') {
    const grad = ctx.createLinearGradient(60, 80, 320, 180);
    grad.addColorStop(0, '#2b1b14');
    grad.addColorStop(0.35, '#0b080b');
    grad.addColorStop(1, '#040407');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(46, 154);
    ctx.lineTo(132, 134);
    ctx.bezierCurveTo(188, 102, 246, 100, 286, 114);
    ctx.lineTo(324, 116);
    ctx.quadraticCurveTo(348, 122, 344, 142);
    ctx.lineTo(328, 134);
    ctx.lineTo(298, 144);
    ctx.bezierCurveTo(246, 168, 180, 164, 132, 148);
    ctx.lineTo(54, 174);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(238, 176, 92, 0.45)';
    ctx.lineWidth = 2.0;
    ctx.stroke();
  } else {
    // Graceful broad eagle wing with smooth feathered trailing edge (never a jagged sawtooth comb!)
    const grad = ctx.createLinearGradient(36, 40, 356, 210);
    grad.addColorStop(0, '#2c1c14');
    grad.addColorStop(0.32, '#0c090b');
    grad.addColorStop(1, '#050407');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(36, 130);
    ctx.bezierCurveTo(106, 62, 198, 44, 276, 58);
    // 5 graceful curved primary feather fingers at tip
    for (let f = 0; f < 5; f++) {
      const fx = 282 + f * 7;
      const fy = 64 + f * 18;
      ctx.quadraticCurveTo(fx + 32, fy - 3, fx + 54, fy + 6);
      ctx.lineTo(fx + 14, fy + 13);
    }
    ctx.bezierCurveTo(202, 184, 112, 174, 36, 144);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(244, 184, 96, 0.48)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(42, 128);
    ctx.bezierCurveTo(108, 64, 198, 48, 276, 60);
    ctx.stroke();
  }

  return finalizeCanvasTexture(key, canvas);
}

/**
 * Distant craggy slate rock spire topped with an ornate flared-eave watch-pavilion & beacon (P04).
 */
export function createMountainWatchtowerTexture(seed = 'wt-v8'): THREE.CanvasTexture {
  const key = `watchtower:${seed}:v8`;
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 768;
  const { canvas, ctx } = makeCanvas(w, h);

  // Organic craggy granite massif base (cool twilight slate -> deep charcoal-indigo)
  ctx.beginPath();
  ctx.moveTo(16, h);
  ctx.lineTo(58, 634);
  ctx.lineTo(94, 588);
  ctx.lineTo(122, 510);
  ctx.lineTo(154, 464);
  ctx.lineTo(180, 392);
  ctx.lineTo(204, 344);
  ctx.lineTo(308, 344);
  ctx.lineTo(338, 404);
  ctx.lineTo(372, 462);
  ctx.lineTo(410, 540);
  ctx.lineTo(446, 616);
  ctx.lineTo(494, h);
  ctx.closePath();

  const peakGrad = ctx.createLinearGradient(120, 320, 390, h);
  peakGrad.addColorStop(0, '#1e2238');
  peakGrad.addColorStop(0.45, '#121526');
  peakGrad.addColorStop(1, '#0a0c16');
  ctx.fillStyle = peakGrad;
  ctx.fill();

  // Subtle rock shelf highlight facing canyon light
  ctx.fillStyle = 'rgba(182, 146, 128, 0.14)';
  fillPathPoints(ctx, [
    [204, 344],
    [154, 464],
    [94, 588],
    [16, h],
    [238, h],
    [250, 344],
  ]);
  ctx.fill();

  // Tiny cliff-ledge pines clinging to crag flanks
  ctx.fillStyle = '#141726';
  for (const [tx, ty, ts] of [
    [126, 514, 1.0],
    [378, 466, 0.88],
  ]) {
    for (let t = 0; t < 3; t++) {
      ctx.beginPath();
      ctx.moveTo(tx, ty - (16 + t * 10) * ts);
      ctx.lineTo(tx + (14 - t * 3) * ts, ty - t * 7 * ts);
      ctx.lineTo(tx - (14 - t * 3) * ts, ty - t * 7 * ts);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Battered stone steppe beacon tower + cantilevered timber parapet (organic, asymmetric, zero symmetric window pills)
  const towerGrad = ctx.createLinearGradient(204, 180, 308, 355);
  towerGrad.addColorStop(0, '#272336');
  towerGrad.addColorStop(0.5, '#151320');
  towerGrad.addColorStop(1, '#0b0b14');
  ctx.fillStyle = towerGrad;
  fillPathPoints(ctx, [
    [206, 352],
    [224, 214],
    [288, 214],
    [306, 352],
  ]);
  ctx.fill();

  // Cantilevered diagonal timber struts supporting flared watch gallery
  ctx.strokeStyle = '#0e0d17';
  ctx.lineWidth = 4.5;
  for (const [x0, x1] of [
    [222, 200],
    [244, 232],
    [268, 280],
    [290, 312],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x0, 234);
    ctx.lineTo(x1, 204);
    ctx.stroke();
  }

  // Timber hoarding & stone crenellations
  ctx.fillStyle = '#100f1a';
  ctx.fillRect(198, 194, 116, 18);
  ctx.fillRect(214, 166, 84, 30);
  for (const bx of [200, 224, 250, 276, 300]) {
    ctx.fillRect(bx - 5, 182, 10, 14);
  }

  // Asymmetric curved Turkic beacon roof + iron fire-brazier cradle
  ctx.fillStyle = '#0b0a13';
  ctx.beginPath();
  ctx.moveTo(186, 170);
  ctx.quadraticCurveTo(222, 148, 256, 114);
  ctx.quadraticCurveTo(290, 148, 326, 170);
  ctx.quadraticCurveTo(290, 160, 256, 160);
  ctx.quadraticCurveTo(222, 160, 186, 170);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(253, 94, 6, 22);
  ctx.beginPath();
  ctx.moveTo(240, 90);
  ctx.lineTo(272, 90);
  ctx.lineTo(266, 98);
  ctx.lineTo(246, 98);
  ctx.closePath();
  ctx.fill();

  // 2 small asymmetric narrow arrow-slits (subtle warm ember interior)
  ctx.fillStyle = '#f2b866';
  ctx.fillRect(241, 236, 4, 15);
  ctx.fillRect(267, 274, 4, 14);

  return finalizeCanvasTexture(key, canvas);
}

/**
 * Enemy Shield-Wall soldier with bossed bronze-rimmed Kalkan shield (warm gleam, zero cartoon border).
 */
export function createShieldSoldierTexture(variant = 0): THREE.CanvasTexture {
  const key = `shield-soldier:${variant % 3}:v4b`;
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const { canvas, ctx } = makeCanvas(256, 512);
  ctx.save();

  ctx.fillStyle = '#09070c';
  for (const [lx0, lx1] of [
    [98, 80],
    [146, 166],
  ]) {
    ctx.beginPath();
    ctx.moveTo(lx0 - 12, 324);
    ctx.lineTo(lx1 - 10, 488);
    ctx.lineTo(lx1 + 14, 488);
    ctx.lineTo(lx0 + 14, 324);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#120e16';
  ctx.beginPath();
  ctx.moveTo(82, 354);
  ctx.lineTo(94, 198);
  ctx.lineTo(166, 198);
  ctx.lineTo(176, 354);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#161015';
  ctx.beginPath();
  ctx.moveTo(132, 130);
  ctx.quadraticCurveTo(168, 124, 192, 164);
  ctx.quadraticCurveTo(160, 146, 130, 146);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0c0b14';
  ctx.beginPath();
  ctx.moveTo(98, 202);
  ctx.quadraticCurveTo(96, 152, 128, 128);
  ctx.lineTo(134, 112);
  ctx.lineTo(140, 128);
  ctx.quadraticCurveTo(166, 150, 164, 202);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(232, 174, 92, 0.24)';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  if (variant % 3 !== 2) {
    const sx = 96;
    const sy = 272;
    const sr = 66;
    const sGrad = ctx.createRadialGradient(sx - 18, sy - 14, 6, sx, sy, sr);
    sGrad.addColorStop(0, '#ffd484');
    sGrad.addColorStop(0.24, '#8f5528');
    sGrad.addColorStop(0.68, '#281716');
    sGrad.addColorStop(1, '#0b080c');
    ctx.fillStyle = sGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(244, 188, 102, 0.65)';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    const bossGrad = ctx.createRadialGradient(sx - 3, sy - 3, 2, sx, sy, 14);
    bossGrad.addColorStop(0, '#fff2c8');
    bossGrad.addColorStop(0.55, '#c98238');
    bossGrad.addColorStop(1, '#2b1812');
    ctx.fillStyle = bossGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  return finalizeCanvasTexture(key, canvas);
}

/**
 * 1024x768 muscular charging Steppe Warhorse + forward-leaning armored Turkic Horse-Archer (+X right).
 * Features dynamic gallop posture, extended forelegs, billowing mane/tail, quiver, bow/banner/lance,
 * and delicate warm firelight internal contours.
 */
export function createChargingCavalryTexture(
  weapon: 'bow' | 'banner' | 'lance' = 'bow'
): THREE.CanvasTexture {
  const key = `charging-cavalry:${weapon}:v6`;
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const { canvas, ctx } = makeCanvas(1024, 768);
  ctx.save();

  // Flowing wind-swept horsehair tail (behind croup)
  ctx.fillStyle = '#06060b';
  ctx.beginPath();
  ctx.moveTo(268, 430);
  ctx.bezierCurveTo(175, 412, 92, 466, 52, 548);
  ctx.quadraticCurveTo(118, 536, 178, 502);
  ctx.bezierCurveTo(136, 534, 96, 578, 72, 624);
  ctx.quadraticCurveTo(164, 576, 266, 468);
  ctx.closePath();
  ctx.fill();

  // Far hind leg (driving backward)
  ctx.fillStyle = '#040407';
  ctx.beginPath();
  ctx.moveTo(290, 488);
  ctx.quadraticCurveTo(234, 578, 178, 654);
  ctx.lineTo(138, 722);
  ctx.lineTo(168, 734);
  ctx.lineTo(228, 652);
  ctx.quadraticCurveTo(286, 588, 336, 504);
  ctx.closePath();
  ctx.fill();

  // Far foreleg (tucked slightly forward beneath chest)
  ctx.beginPath();
  ctx.moveTo(646, 488);
  ctx.quadraticCurveTo(726, 540, 774, 594);
  ctx.lineTo(748, 668);
  ctx.lineTo(772, 676);
  ctx.lineTo(808, 590);
  ctx.quadraticCurveTo(762, 520, 684, 464);
  ctx.closePath();
  ctx.fill();

  // Flowing wild stallion mane in wind
  ctx.fillStyle = '#08080f';
  ctx.beginPath();
  ctx.moveTo(698, 256);
  ctx.bezierCurveTo(632, 234, 578, 262, 532, 314);
  ctx.quadraticCurveTo(584, 308, 628, 326);
  ctx.bezierCurveTo(582, 332, 546, 362, 524, 396);
  ctx.quadraticCurveTo(582, 384, 646, 396);
  ctx.closePath();
  ctx.fill();

  // Muscular galloping stallion torso, chest, croup, arched neck & sculpted head (+X right)
  ctx.beginPath();
  ctx.moveTo(260, 444);
  ctx.bezierCurveTo(276, 376, 344, 364, 426, 388); // Hindquarters -> back hollow
  ctx.bezierCurveTo(494, 402, 558, 386, 616, 358); // Saddle -> withers
  ctx.bezierCurveTo(642, 308, 668, 256, 708, 224); // Arched neck
  ctx.lineTo(724, 192);
  ctx.lineTo(738, 218);
  ctx.lineTo(754, 190);
  ctx.lineTo(764, 224); // Pointed alert ears
  ctx.bezierCurveTo(806, 246, 838, 294, 852, 332); // Nose bridge -> muzzle
  ctx.bezierCurveTo(856, 352, 834, 368, 810, 360); // Nostril -> jaw
  ctx.lineTo(766, 334);
  ctx.bezierCurveTo(748, 384, 728, 434, 704, 474); // Throat -> deep chest
  ctx.bezierCurveTo(698, 528, 648, 556, 576, 548); // Deep muscular breast
  ctx.bezierCurveTo(486, 534, 392, 548, 316, 534); // Flank belly
  ctx.bezierCurveTo(264, 522, 248, 486, 260, 444);
  ctx.closePath();

  const horseGrad = ctx.createLinearGradient(280, 200, 820, 560);
  horseGrad.addColorStop(0, '#181524');
  horseGrad.addColorStop(0.38, '#090910');
  horseGrad.addColorStop(1, '#040407');
  ctx.fillStyle = horseGrad;
  ctx.fill();

  // Near hind leg (powering down to ground plane y=740)
  ctx.fillStyle = '#050509';
  ctx.beginPath();
  ctx.moveTo(318, 474);
  ctx.bezierCurveTo(286, 544, 294, 608, 332, 654);
  ctx.lineTo(288, 738);
  ctx.lineTo(324, 742);
  ctx.lineTo(368, 646);
  ctx.bezierCurveTo(354, 594, 368, 542, 398, 492);
  ctx.closePath();
  ctx.fill();

  // Near foreleg (extended boldly forward in heroic stride)
  ctx.beginPath();
  ctx.moveTo(648, 466);
  ctx.bezierCurveTo(724, 496, 796, 528, 856, 562);
  ctx.lineTo(906, 624);
  ctx.lineTo(882, 642);
  ctx.lineTo(824, 586);
  ctx.bezierCurveTo(758, 554, 686, 536, 616, 514);
  ctx.closePath();
  ctx.fill();

  // Flowing saddle blanket & decorative steppe horse-trappings
  ctx.fillStyle = '#180d14';
  ctx.beginPath();
  ctx.moveTo(416, 386);
  ctx.lineTo(568, 382);
  ctx.lineTo(552, 468);
  ctx.lineTo(426, 462);
  ctx.closePath();
  ctx.fill();

  // ── Forward-leaning Armored Turkic Rider seated in saddle ──
  // Streaming warrior cloak
  ctx.fillStyle = '#06060b';
  ctx.beginPath();
  ctx.moveTo(466, 224);
  ctx.bezierCurveTo(382, 238, 314, 294, 272, 376);
  ctx.quadraticCurveTo(356, 384, 444, 344);
  ctx.closePath();
  ctx.fill();

  // Quiver of arrows slung diagonally across back
  ctx.save();
  ctx.translate(440, 272);
  ctx.rotate(-0.56);
  ctx.fillStyle = '#090910';
  ctx.fillRect(-16, -58, 32, 112);
  ctx.strokeStyle = '#0e0e18';
  ctx.lineWidth = 3.0;
  for (let a = -9; a <= 9; a += 9) {
    ctx.beginPath();
    ctx.moveTo(a, -58);
    ctx.lineTo(a - 2, -96);
    ctx.stroke();
  }
  ctx.restore();

  // Rider armored torso leaning aggressively forward into gallop
  ctx.beginPath();
  ctx.moveTo(448, 390);
  ctx.bezierCurveTo(446, 304, 466, 236, 496, 200);
  ctx.lineTo(576, 208);
  ctx.bezierCurveTo(582, 276, 556, 342, 524, 392);
  ctx.closePath();
  const riderGrad = ctx.createLinearGradient(448, 200, 580, 392);
  riderGrad.addColorStop(0, '#1a1a2a');
  riderGrad.addColorStop(0.45, '#08080e');
  riderGrad.addColorStop(1, '#040407');
  ctx.fillStyle = riderGrad;
  ctx.fill();

  // Rider boot braced firmly in stirrup
  ctx.fillStyle = '#040407';
  ctx.beginPath();
  ctx.moveTo(476, 380);
  ctx.quadraticCurveTo(532, 404, 520, 492);
  ctx.lineTo(548, 502);
  ctx.lineTo(532, 514);
  ctx.lineTo(486, 502);
  ctx.quadraticCurveTo(494, 434, 452, 402);
  ctx.closePath();
  ctx.fill();

  // Rider pointed nomadic miğfer helmet + flowing horsehair plume
  ctx.fillStyle = '#08080e';
  ctx.beginPath();
  ctx.moveTo(526, 108);
  ctx.bezierCurveTo(466, 80, 412, 114, 386, 174);
  ctx.quadraticCurveTo(438, 152, 502, 138);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(504, 204);
  ctx.quadraticCurveTo(496, 152, 512, 122);
  ctx.lineTo(542, 78);
  ctx.lineTo(558, 118);
  ctx.quadraticCurveTo(584, 136, 582, 166);
  ctx.lineTo(592, 178);
  ctx.lineTo(580, 192);
  ctx.quadraticCurveTo(570, 210, 542, 212);
  ctx.closePath();
  ctx.fill();

  // Extended bow / weapon arm
  ctx.fillStyle = '#07070c';
  ctx.beginPath();
  ctx.moveTo(556, 222);
  ctx.lineTo(682, 218);
  ctx.lineTo(678, 242);
  ctx.lineTo(544, 248);
  ctx.closePath();
  ctx.fill();

  if (weapon === 'bow') {
    // Classic Turkish recurve bow drawn taut
    ctx.strokeStyle = '#0c0b12';
    ctx.lineWidth = 7.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(656, 118);
    ctx.bezierCurveTo(708, 146, 718, 198, 688, 232);
    ctx.bezierCurveTo(718, 266, 706, 318, 654, 344);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(230, 172, 98, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(656, 118);
    ctx.lineTo(592, 226);
    ctx.lineTo(654, 344);
    ctx.stroke();

    ctx.strokeStyle = '#12101a';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(592, 226);
    ctx.lineTo(784, 212);
    ctx.stroke();
  } else if (weapon === 'lance') {
    ctx.strokeStyle = '#0b0a10';
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(410, 312);
    ctx.lineTo(894, 166);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#0b0a10';
    ctx.lineWidth = 8.0;
    ctx.beginPath();
    ctx.moveTo(674, 368);
    ctx.lineTo(690, 28);
    ctx.stroke();
  }

  // Delicate warm firelight internal rim contours (separates armor, bow, neck & muscles cleanly)
  ctx.strokeStyle = 'rgba(204, 138, 72, 0.38)';
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(628, 350);
  ctx.bezierCurveTo(658, 286, 682, 242, 712, 222);
  ctx.moveTo(754, 194);
  ctx.lineTo(764, 224);
  ctx.bezierCurveTo(806, 246, 836, 294, 848, 330);
  ctx.moveTo(542, 82);
  ctx.lineTo(558, 118);
  ctx.quadraticCurveTo(582, 136, 580, 166);
  ctx.moveTo(658, 122);
  ctx.bezierCurveTo(706, 148, 716, 198, 688, 232);
  ctx.stroke();

  ctx.restore();
  return finalizeCanvasTexture(key, canvas);
}

/**
 * 1024x768 noble standing/reined-in Steppe Warhorse + proud upright Turkic warrior salute (+X right).
 * All four hooves planted firmly on y=742 for Act IV summit victory tableau.
 */
export function createStandingCavalryTexture(
  weapon: 'bow' | 'banner' | 'lance' = 'bow'
): THREE.CanvasTexture {
  const key = `standing-cavalry:${weapon}:v8b`;
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const { canvas, ctx } = makeCanvas(1024, 768);
  ctx.save();

  // Flowing dark horsehair tail resting calmly down behind hindquarters
  ctx.fillStyle = '#06060b';
  ctx.beginPath();
  ctx.moveTo(298, 404);
  ctx.bezierCurveTo(228, 434, 198, 536, 182, 668);
  ctx.quadraticCurveTo(222, 654, 256, 566);
  ctx.quadraticCurveTo(246, 628, 236, 688);
  ctx.quadraticCurveTo(286, 622, 316, 464);
  ctx.closePath();
  ctx.fill();

  // Far hind leg (anatomical thigh -> backward hock -> slender cannon -> fetlock -> hoof at y=740)
  ctx.fillStyle = '#040407';
  ctx.beginPath();
  ctx.moveTo(318, 488);
  ctx.bezierCurveTo(304, 548, 286, 586, 272, 616);
  ctx.lineTo(286, 678);
  ctx.lineTo(278, 728);
  ctx.lineTo(268, 740);
  ctx.lineTo(304, 740);
  ctx.lineTo(304, 680);
  ctx.lineTo(306, 616);
  ctx.bezierCurveTo(334, 574, 356, 534, 370, 496);
  ctx.closePath();
  ctx.fill();

  // Far foreleg (muscular forearm -> knee -> slender cannon -> pastern -> hoof at y=740)
  ctx.beginPath();
  ctx.moveTo(612, 486);
  ctx.bezierCurveTo(618, 548, 624, 588, 626, 614);
  ctx.lineTo(628, 696);
  ctx.lineTo(638, 730);
  ctx.lineTo(630, 740);
  ctx.lineTo(664, 740);
  ctx.lineTo(660, 718);
  ctx.lineTo(650, 614);
  ctx.bezierCurveTo(656, 566, 658, 520, 654, 484);
  ctx.closePath();
  ctx.fill();

  // Full proud arched neck, alert head, broad chest & barrel of standing warhorse (+X right)
  ctx.beginPath();
  ctx.moveTo(292, 424);
  ctx.bezierCurveTo(304, 370, 366, 358, 444, 378);
  ctx.bezierCurveTo(510, 392, 570, 382, 614, 344);
  ctx.bezierCurveTo(636, 286, 658, 224, 692, 184);
  ctx.lineTo(708, 148);
  ctx.lineTo(722, 176);
  ctx.lineTo(738, 146);
  ctx.lineTo(750, 182);
  ctx.bezierCurveTo(792, 206, 822, 256, 834, 294);
  ctx.bezierCurveTo(836, 314, 814, 326, 790, 318);
  ctx.lineTo(748, 292);
  ctx.bezierCurveTo(732, 344, 718, 404, 706, 456);
  ctx.bezierCurveTo(708, 514, 668, 550, 594, 540);
  ctx.bezierCurveTo(498, 526, 408, 536, 336, 524);
  ctx.bezierCurveTo(294, 514, 282, 470, 292, 424);
  ctx.closePath();

  const horseGrad = ctx.createLinearGradient(290, 160, 820, 550);
  horseGrad.addColorStop(0, '#181524');
  horseGrad.addColorStop(0.4, '#090910');
  horseGrad.addColorStop(1, '#040407');
  ctx.fillStyle = horseGrad;
  ctx.fill();

  // Flowing neck mane locks
  ctx.fillStyle = '#07070c';
  ctx.beginPath();
  ctx.moveTo(690, 186);
  ctx.bezierCurveTo(646, 188, 610, 232, 588, 292);
  ctx.quadraticCurveTo(626, 276, 648, 304);
  ctx.quadraticCurveTo(664, 242, 690, 186);
  ctx.closePath();
  ctx.fill();

  // Near hind leg (muscular gaskin -> pronounced canine-equine hock -> slender cannon -> hoof at y=742)
  ctx.fillStyle = '#050509';
  ctx.beginPath();
  ctx.moveTo(334, 468);
  ctx.bezierCurveTo(326, 532, 336, 576, 330, 614);
  ctx.lineTo(354, 686);
  ctx.lineTo(348, 730);
  ctx.lineTo(340, 742);
  ctx.lineTo(380, 742);
  ctx.lineTo(378, 720);
  ctx.lineTo(376, 672);
  ctx.lineTo(370, 610);
  ctx.bezierCurveTo(392, 566, 408, 524, 418, 480);
  ctx.closePath();
  ctx.fill();

  // Near foreleg (muscular forearm -> articulated knee -> tapered cannon -> fetlock -> hoof at y=742)
  ctx.beginPath();
  ctx.moveTo(648, 464);
  ctx.bezierCurveTo(662, 534, 674, 580, 676, 614);
  ctx.lineTo(688, 698);
  ctx.lineTo(702, 730);
  ctx.lineTo(692, 742);
  ctx.lineTo(728, 742);
  ctx.lineTo(720, 718);
  ctx.lineTo(702, 612);
  ctx.bezierCurveTo(706, 558, 706, 506, 702, 462);
  ctx.closePath();
  ctx.fill();

  // Decorative steppe saddle cloth
  ctx.fillStyle = '#180d14';
  ctx.beginPath();
  ctx.moveTo(426, 378);
  ctx.lineTo(568, 378);
  ctx.lineTo(554, 466);
  ctx.lineTo(436, 460);
  ctx.closePath();
  ctx.fill();

  // Upright Noble Turkic Warrior Seated Tall in Victory
  ctx.fillStyle = '#06060b';
  ctx.beginPath();
  ctx.moveTo(468, 198);
  ctx.bezierCurveTo(408, 248, 378, 334, 366, 424);
  ctx.quadraticCurveTo(426, 412, 464, 358);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(464, 382);
  ctx.bezierCurveTo(458, 294, 466, 224, 482, 184);
  ctx.lineTo(552, 184);
  ctx.bezierCurveTo(564, 248, 554, 326, 536, 382);
  ctx.closePath();
  const riderGrad = ctx.createLinearGradient(460, 184, 560, 382);
  riderGrad.addColorStop(0, '#1c1c2c');
  riderGrad.addColorStop(0.45, '#08080e');
  riderGrad.addColorStop(1, '#040407');
  ctx.fillStyle = riderGrad;
  ctx.fill();

  // Stirrup leg
  ctx.fillStyle = '#040407';
  ctx.beginPath();
  ctx.moveTo(486, 372);
  ctx.quadraticCurveTo(532, 398, 528, 492);
  ctx.lineTo(556, 500);
  ctx.lineTo(542, 514);
  ctx.lineTo(494, 504);
  ctx.quadraticCurveTo(498, 434, 462, 396);
  ctx.closePath();
  ctx.fill();

  // Upright pointed nomadic helmet + calm plume
  ctx.fillStyle = '#08080e';
  ctx.beginPath();
  ctx.moveTo(498, 102);
  ctx.bezierCurveTo(450, 96, 422, 146, 408, 206);
  ctx.quadraticCurveTo(446, 174, 486, 148);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(484, 186);
  ctx.quadraticCurveTo(476, 134, 492, 104);
  ctx.lineTo(518, 60);
  ctx.lineTo(536, 100);
  ctx.quadraticCurveTo(560, 120, 558, 150);
  ctx.lineTo(568, 162);
  ctx.lineTo(556, 174);
  ctx.quadraticCurveTo(546, 192, 520, 192);
  ctx.closePath();
  ctx.fill();

  // Raised salute weapon / victory standard
  ctx.fillStyle = '#07070c';
  ctx.beginPath();
  ctx.moveTo(540, 206);
  ctx.lineTo(626, 166);
  ctx.lineTo(636, 186);
  ctx.lineTo(546, 232);
  ctx.closePath();
  ctx.fill();

  if (weapon === 'bow') {
    ctx.strokeStyle = '#0c0b12';
    ctx.lineWidth = 7.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(616, 78);
    ctx.bezierCurveTo(662, 106, 668, 152, 636, 182);
    ctx.bezierCurveTo(662, 212, 650, 258, 606, 282);
    ctx.stroke();
  } else if (weapon === 'lance') {
    ctx.strokeStyle = '#0b0a10';
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(596, 410);
    ctx.lineTo(646, 36);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#0b0a10';
    ctx.lineWidth = 8.0;
    ctx.beginPath();
    ctx.moveTo(626, 390);
    ctx.lineTo(638, 24);
    ctx.stroke();
  }

  // Crisp golden sunrise rim highlights
  ctx.strokeStyle = 'rgba(226, 164, 86, 0.44)';
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(738, 148);
  ctx.lineTo(750, 182);
  ctx.bezierCurveTo(792, 206, 822, 256, 834, 294);
  ctx.moveTo(518, 62);
  ctx.lineTo(536, 100);
  ctx.quadraticCurveTo(560, 120, 558, 150);
  ctx.moveTo(654, 464);
  ctx.lineTo(682, 616);
  ctx.stroke();

  ctx.restore();
  return finalizeCanvasTexture(key, canvas);
}

/**
 * 1024x768 3/4-profile banking Steppe Eagle with splayed primary wingtip feathers,
 * hooked beak/head silhouette, fanned tail, and delicate feather-edge rim lighting (+X right).
 */
export function createSoaringEagleTexture(): THREE.CanvasTexture {
  const key = 'soaring-eagle-34:v6';
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const { canvas, ctx } = makeCanvas(1024, 640);
  ctx.save();

  // Far raised wing (foreshortened banking angle forward-up)
  ctx.fillStyle = '#08080f';
  ctx.beginPath();
  ctx.moveTo(468, 324);
  ctx.bezierCurveTo(526, 224, 622, 136, 742, 84);
  for (let f = 0; f < 5; f++) {
    const fx = 746 - f * 8;
    const fy = 86 + f * 24;
    ctx.quadraticCurveTo(fx + 52, fy - 10, fx + 84, fy + 6);
    ctx.lineTo(fx + 22, fy + 16);
  }
  ctx.bezierCurveTo(644, 242, 566, 298, 512, 342);
  ctx.closePath();
  ctx.fill();

  // Fanned wedge tail feathers extending backward (-X)
  ctx.beginPath();
  ctx.moveTo(398, 344);
  ctx.lineTo(208, 326);
  ctx.lineTo(222, 354);
  ctx.lineTo(192, 376);
  ctx.lineTo(224, 394);
  ctx.lineTo(204, 422);
  ctx.lineTo(404, 384);
  ctx.closePath();
  ctx.fill();

  // Sleek raptor torso, tucked talons & hooked beak facing right (+X)
  const bodyGrad = ctx.createLinearGradient(360, 280, 680, 420);
  bodyGrad.addColorStop(0, '#181826');
  bodyGrad.addColorStop(0.4, '#08080e');
  bodyGrad.addColorStop(1, '#040407');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(372, 354);
  ctx.bezierCurveTo(444, 306, 542, 302, 608, 330);
  ctx.lineTo(662, 326);
  ctx.quadraticCurveTo(698, 332, 694, 362);
  ctx.lineTo(670, 348);
  ctx.lineTo(626, 368);
  ctx.bezierCurveTo(558, 412, 462, 404, 372, 376);
  ctx.closePath();
  ctx.fill();

  // Dramatic near sweeping wing arching high & back (-X, +Y) with splayed primary tips
  ctx.beginPath();
  ctx.moveTo(456, 336);
  ctx.bezierCurveTo(366, 212, 266, 138, 128, 108);
  for (let f = 0; f < 6; f++) {
    const fx = 128 + f * 10;
    const fy = 112 + f * 26;
    ctx.quadraticCurveTo(fx - 64, fy - 12, fx - 82, fy + 10);
    ctx.lineTo(fx - 18, fy + 18);
  }
  ctx.bezierCurveTo(266, 262, 354, 318, 434, 368);
  ctx.closePath();
  const wingGrad = ctx.createLinearGradient(120, 108, 456, 368);
  wingGrad.addColorStop(0, '#1a1a28');
  wingGrad.addColorStop(0.35, '#090910');
  wingGrad.addColorStop(1, '#040407');
  ctx.fillStyle = wingGrad;
  ctx.fill();

  // Subtle warm feather leading-edge & beak rim accents
  ctx.strokeStyle = 'rgba(210, 150, 82, 0.42)';
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(454, 332);
  ctx.bezierCurveTo(364, 212, 266, 140, 132, 110);
  ctx.moveTo(516, 256);
  ctx.bezierCurveTo(576, 186, 652, 126, 742, 86);
  ctx.moveTo(608, 330);
  ctx.lineTo(662, 326);
  ctx.quadraticCurveTo(696, 332, 692, 358);
  ctx.stroke();

  ctx.restore();
  return finalizeCanvasTexture(key, canvas);
}

/**
 * 1024x768 authentic anatomical seated/braced cliff-top Howling Bozkurt (Steppe Grey Wolf)
 * silhouette (+X right), matching the anatomical realism of bozkurt-wolf-prowl.svg.
 */
export function createHowlingBozkurtTexture(): THREE.CanvasTexture {
  const key = 'howling-bozkurt-v8';
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const { canvas, ctx } = makeCanvas(1024, 768);
  ctx.save();

  // Bushy lupine brush tail resting downward behind seated hindquarters (-X)
  ctx.fillStyle = '#06060b';
  ctx.beginPath();
  ctx.moveTo(278, 568);
  ctx.bezierCurveTo(212, 576, 158, 634, 114, 722);
  ctx.quadraticCurveTo(158, 730, 198, 706);
  ctx.lineTo(186, 728);
  ctx.quadraticCurveTo(246, 686, 294, 628);
  ctx.closePath();
  ctx.fill();

  // Far braced straight foreleg (planted firmly forward on y=742)
  ctx.fillStyle = '#040407';
  ctx.beginPath();
  ctx.moveTo(576, 444);
  ctx.bezierCurveTo(604, 536, 624, 632, 646, 738);
  ctx.lineTo(688, 740);
  ctx.bezierCurveTo(660, 622, 642, 526, 626, 434);
  ctx.closePath();
  ctx.fill();

  // Seated folded hindquarters + proud diagonal wolf torso + thick shaggy chest ruff + skyward howling head
  ctx.beginPath();
  ctx.moveTo(270, 574);
  ctx.bezierCurveTo(272, 496, 336, 452, 418, 404);
  ctx.bezierCurveTo(476, 368, 504, 304, 520, 214);
  ctx.lineTo(506, 146);
  ctx.lineTo(542, 180);
  ctx.lineTo(558, 128);
  ctx.lineTo(582, 174);
  ctx.lineTo(724, 64);
  ctx.quadraticCurveTo(738, 72, 728, 96);
  ctx.lineTo(646, 172);
  ctx.lineTo(706, 142);
  ctx.quadraticCurveTo(714, 166, 678, 196);
  ctx.bezierCurveTo(642, 232, 634, 274, 668, 316);
  ctx.lineTo(638, 330);
  ctx.bezierCurveTo(668, 376, 666, 446, 616, 494);
  ctx.lineTo(582, 488);
  ctx.bezierCurveTo(516, 536, 454, 566, 398, 588);
  ctx.lineTo(392, 694);
  ctx.lineTo(446, 738);
  ctx.lineTo(286, 742);
  ctx.bezierCurveTo(260, 712, 256, 642, 270, 574);
  ctx.closePath();

  const bodyGrad = ctx.createLinearGradient(256, 90, 740, 720);
  bodyGrad.addColorStop(0, '#1c1d2c');
  bodyGrad.addColorStop(0.38, '#090910');
  bodyGrad.addColorStop(1, '#040407');
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Near planted foreleg (straight athletic stance supporting raised howling chest)
  ctx.fillStyle = '#050509';
  ctx.beginPath();
  ctx.moveTo(526, 436);
  ctx.bezierCurveTo(524, 476, 514, 496, 500, 508);
  ctx.lineTo(532, 514);
  ctx.bezierCurveTo(546, 588, 560, 664, 574, 742);
  ctx.lineTo(626, 744);
  ctx.bezierCurveTo(604, 644, 594, 538, 602, 442);
  ctx.closePath();
  ctx.fill();

  // Subtle dawn sunlight rim highlighting snout, ears, shaggy chest & spine
  ctx.strokeStyle = 'rgba(232, 184, 112, 0.56)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(582, 174);
  ctx.lineTo(724, 64);
  ctx.moveTo(506, 146);
  ctx.lineTo(540, 178);
  ctx.moveTo(558, 128);
  ctx.lineTo(580, 172);
  ctx.moveTo(640, 266);
  ctx.bezierCurveTo(668, 344, 662, 438, 616, 494);
  ctx.moveTo(276, 560);
  ctx.bezierCurveTo(324, 476, 398, 424, 472, 368);
  ctx.stroke();

  ctx.restore();
  return finalizeCanvasTexture(key, canvas);
}

/**
 * Calligraphic brush-stroke mask (R) and progressive draw timing (G) for Göktürkçe "𐱅𐰇𐰼𐰰" (TÜRK),
 * written right-to-left (visual order left-to-right: 𐰰 𐰼 𐰇 𐱅) and drawn stroke-by-stroke from 𐱅 to 𐰰.
 */
export function createGokturkCalligraphyTexture(): THREE.CanvasTexture {
  const key = 'gokturk-turk-calligraphy:v9';
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const w = 1024;
  const h = 320;
  const covBuf = new Float32Array(w * h);
  const progBuf = new Float32Array(w * h);

  type StrokeSpec = {
    pts: Array<[number, number]>;
    p0: number;
    p1: number;
    baseWidth: number;
  };

  // Authentic Orkhon calligraphy strokes ordered right-to-left: 𐱅 -> 𐰇 -> 𐰼 -> 𐰰
  const strokes: StrokeSpec[] = [
    // 1) 𐱅 (T², rightmost x≈800)
    { pts: [[800, 56], [800, 158], [800, 266]], p0: 0.02, p1: 0.09, baseWidth: 11.5 },
    { pts: [[800, 118], [748, 70], [728, 128], [744, 188], [800, 224]], p0: 0.09, p1: 0.17, baseWidth: 9.8 },
    { pts: [[800, 118], [852, 70], [872, 128], [856, 188], [800, 224]], p0: 0.17, p1: 0.25, baseWidth: 9.8 },
    { pts: [[762, 262], [800, 260], [838, 254]], p0: 0.25, p1: 0.28, baseWidth: 8.5 },

    // 2) 𐰇 (Ö/Ü, 2nd from right x≈600)
    { pts: [[544, 258], [546, 134], [574, 74], [600, 62]], p0: 0.30, p1: 0.39, baseWidth: 11.0 },
    { pts: [[600, 62], [634, 78], [656, 136], [654, 258]], p0: 0.39, p1: 0.48, baseWidth: 10.6 },
    { pts: [[600, 112], [600, 178], [626, 206]], p0: 0.48, p1: 0.54, baseWidth: 8.8 },

    // 3) 𐰼 (R², 3rd from right x≈410)
    { pts: [[386, 58], [386, 160], [386, 264]], p0: 0.56, p1: 0.64, baseWidth: 11.5 },
    { pts: [[386, 62], [456, 112], [386, 166]], p0: 0.64, p1: 0.72, baseWidth: 9.6 },
    { pts: [[386, 180], [420, 218], [452, 256]], p0: 0.72, p1: 0.77, baseWidth: 9.2 },

    // 4) 𐰰 (ÜK/K, leftmost x≈215)
    { pts: [[160, 74], [215, 72], [272, 74]], p0: 0.79, p1: 0.84, baseWidth: 10.8 },
    { pts: [[162, 74], [188, 114], [215, 152]], p0: 0.84, p1: 0.89, baseWidth: 9.8 },
    { pts: [[270, 74], [242, 114], [215, 152]], p0: 0.89, p1: 0.93, baseWidth: 9.8 },
    { pts: [[215, 150], [215, 208], [215, 266]], p0: 0.93, p1: 0.98, baseWidth: 11.4 },
  ];

  // Rasterize smooth spline samples with tapered calligraphic brush width & bristle texture
  for (const st of strokes) {
    const dense: Array<{ x: number; y: number; s: number; r: number }> = [];
    const totalSegs = Math.max(1, st.pts.length - 1);
    const subSteps = 22;
    for (let i = 0; i < totalSegs; i++) {
      const a = st.pts[i];
      const b = st.pts[i + 1];
      for (let j = 0; j < subSteps; j++) {
        const localU = j / subSteps;
        const s = (i + localU) / totalSegs;
        const x = a[0] + (b[0] - a[0]) * localU;
        const y = a[1] + (b[1] - a[1]) * localU;
        const press = 1.18 - 0.18 * smoothstepNum(0.0, 0.16, s);
        const flick = 1.0 - 0.62 * smoothstepNum(0.76, 1.0, s);
        const r = st.baseWidth * press * flick;
        dense.push({ x, y, s, r });
      }
    }
    const last = st.pts[st.pts.length - 1];
    dense.push({ x: last[0], y: last[1], s: 1.0, r: st.baseWidth * 0.36 });

    for (let k = 0; k < dense.length - 1; k++) {
      const pA = dense[k];
      const pB = dense[k + 1];
      const pad = Math.ceil(Math.max(pA.r, pB.r)) + 4;
      const x0 = Math.max(0, Math.floor(Math.min(pA.x, pB.x) - pad));
      const x1 = Math.min(w - 1, Math.ceil(Math.max(pA.x, pB.x) + pad));
      const y0 = Math.max(0, Math.floor(Math.min(pA.y, pB.y) - pad));
      const y1 = Math.min(h - 1, Math.ceil(Math.max(pA.y, pB.y) + pad));

      const vx = pB.x - pA.x;
      const vy = pB.y - pA.y;
      const lenSq = Math.max(1e-4, vx * vx + vy * vy);

      for (let py = y0; py <= y1; py++) {
        for (let px = x0; px <= x1; px++) {
          const proj = THREE.MathUtils.clamp(((px - pA.x) * vx + (py - pA.y) * vy) / lenSq, 0, 1);
          const cx = pA.x + vx * proj;
          const cy = pA.y + vy * proj;
          const dist = Math.hypot(px - cx, py - cy);
          const rad = THREE.MathUtils.lerp(pA.r, pB.r, proj);
          // Subtle dry-brush ink bristle grain near stroke outer edge
          const bristle = (fbm1D(px * 0.18 + py * 0.12, 2, 313) - 0.5) * 2.2;
          const cov = 1.0 - smoothstepNum(rad - 2.1 + bristle, rad + 1.1 + bristle, dist);
          if (cov > 0.004) {
            const idx = py * w + px;
            const pVal = THREE.MathUtils.lerp(st.p0, st.p1, THREE.MathUtils.lerp(pA.s, pB.s, proj));
            if (cov > covBuf[idx]) {
              covBuf[idx] = cov;
              progBuf[idx] = pVal;
            }
          }
        }
      }
    }
  }

  const { canvas, ctx } = makeCanvas(w, h);
  const imgData = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const cov = Math.round(THREE.MathUtils.clamp(covBuf[i], 0, 1) * 255);
    const prog = Math.round(THREE.MathUtils.clamp(progBuf[i], 0, 1) * 255);
    imgData.data[i * 4 + 0] = cov;
    imgData.data[i * 4 + 1] = prog;
    imgData.data[i * 4 + 2] = 0;
    imgData.data[i * 4 + 3] = cov;
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  TEXTURE_CACHE.set(key, tex);
  return tex;
}

/**
 * Calligraphic brush-stroke mask (R) and progressive draw timing (G) for Göktürkçe "𐰇𐱅𐰜𐰤" (ÖTÜKEN),
 * written right-to-left (visual order left-to-right: 𐰤 𐰜 𐱅 𐰇) and drawn stroke-by-stroke from 𐰇 to 𐰤.
 */
export function createGokturkOtukenCalligraphyTexture(): THREE.CanvasTexture {
  const key = 'gokturk-otuken-calligraphy:v10';
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const w = 1024;
  const h = 320;
  const covBuf = new Float32Array(w * h);
  const progBuf = new Float32Array(w * h);

  type StrokeSpec = {
    pts: Array<[number, number]>;
    p0: number;
    p1: number;
    baseWidth: number;
  };

  // Authentic Orkhon calligraphy strokes ordered right-to-left: 𐰇 -> 𐱅 -> 𐰜 -> 𐰤
  const strokes: StrokeSpec[] = [
    // 1) 𐰇 (Ö/Ü, rightmost x≈805)
    { pts: [[748, 258], [750, 134], [778, 74], [805, 62]], p0: 0.02, p1: 0.10, baseWidth: 11.2 },
    { pts: [[805, 62], [840, 78], [860, 136], [858, 258]], p0: 0.10, p1: 0.18, baseWidth: 10.8 },
    { pts: [[805, 112], [805, 178], [831, 206]], p0: 0.18, p1: 0.24, baseWidth: 8.8 },

    // 2) 𐱅 (T², 2nd from right x≈610)
    { pts: [[610, 56], [610, 158], [610, 266]], p0: 0.26, p1: 0.34, baseWidth: 11.5 },
    { pts: [[610, 118], [558, 70], [538, 128], [554, 188], [610, 224]], p0: 0.34, p1: 0.42, baseWidth: 9.8 },
    { pts: [[610, 118], [662, 70], [682, 128], [666, 188], [610, 224]], p0: 0.42, p1: 0.49, baseWidth: 9.8 },
    { pts: [[572, 262], [610, 260], [648, 254]], p0: 0.49, p1: 0.52, baseWidth: 8.5 },

    // 3) 𐰜 (ÜK/ÖK, 3rd from right x≈415)
    { pts: [[415, 58], [415, 162], [415, 266]], p0: 0.54, p1: 0.62, baseWidth: 11.4 },
    { pts: [[415, 68], [362, 132], [415, 188]], p0: 0.62, p1: 0.69, baseWidth: 9.6 },
    { pts: [[415, 68], [468, 132], [415, 188]], p0: 0.69, p1: 0.76, baseWidth: 9.6 },

    // 4) 𐰤 (N², leftmost x≈215)
    { pts: [[180, 258], [166, 156], [188, 80], [226, 66]], p0: 0.78, p1: 0.85, baseWidth: 11.0 },
    { pts: [[226, 66], [260, 88], [254, 134], [214, 166]], p0: 0.85, p1: 0.91, baseWidth: 10.0 },
    { pts: [[214, 162], [238, 212], [262, 258]], p0: 0.91, p1: 0.98, baseWidth: 10.6 },
  ];

  for (const st of strokes) {
    const dense: Array<{ x: number; y: number; s: number; r: number }> = [];
    const totalSegs = Math.max(1, st.pts.length - 1);
    const subSteps = 22;
    for (let i = 0; i < totalSegs; i++) {
      const a = st.pts[i];
      const b = st.pts[i + 1];
      for (let j = 0; j < subSteps; j++) {
        const localU = j / subSteps;
        const s = (i + localU) / totalSegs;
        const x = a[0] + (b[0] - a[0]) * localU;
        const y = a[1] + (b[1] - a[1]) * localU;
        const press = 1.18 - 0.18 * smoothstepNum(0.0, 0.16, s);
        const flick = 1.0 - 0.62 * smoothstepNum(0.76, 1.0, s);
        const r = st.baseWidth * press * flick;
        dense.push({ x, y, s, r });
      }
    }
    const last = st.pts[st.pts.length - 1];
    dense.push({ x: last[0], y: last[1], s: 1.0, r: st.baseWidth * 0.36 });

    for (let k = 0; k < dense.length - 1; k++) {
      const pA = dense[k];
      const pB = dense[k + 1];
      const pad = Math.ceil(Math.max(pA.r, pB.r)) + 4;
      const x0 = Math.max(0, Math.floor(Math.min(pA.x, pB.x) - pad));
      const x1 = Math.min(w - 1, Math.ceil(Math.max(pA.x, pB.x) + pad));
      const y0 = Math.max(0, Math.floor(Math.min(pA.y, pB.y) - pad));
      const y1 = Math.min(h - 1, Math.ceil(Math.max(pA.y, pB.y) + pad));

      const vx = pB.x - pA.x;
      const vy = pB.y - pA.y;
      const lenSq = Math.max(1e-4, vx * vx + vy * vy);

      for (let py = y0; py <= y1; py++) {
        for (let px = x0; px <= x1; px++) {
          const proj = THREE.MathUtils.clamp(((px - pA.x) * vx + (py - pA.y) * vy) / lenSq, 0, 1);
          const cx = pA.x + vx * proj;
          const cy = pA.y + vy * proj;
          const dist = Math.hypot(px - cx, py - cy);
          const rad = THREE.MathUtils.lerp(pA.r, pB.r, proj);
          const bristle = (fbm1D(px * 0.18 + py * 0.12, 2, 419) - 0.5) * 2.2;
          const cov = 1.0 - smoothstepNum(rad - 2.1 + bristle, rad + 1.1 + bristle, dist);
          if (cov > 0.004) {
            const idx = py * w + px;
            const pVal = THREE.MathUtils.lerp(st.p0, st.p1, THREE.MathUtils.lerp(pA.s, pB.s, proj));
            if (cov > covBuf[idx]) {
              covBuf[idx] = cov;
              progBuf[idx] = pVal;
            }
          }
        }
      }
    }
  }

  const { canvas, ctx } = makeCanvas(w, h);
  const imgData = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const cov = Math.round(THREE.MathUtils.clamp(covBuf[i], 0, 1) * 255);
    const prog = Math.round(THREE.MathUtils.clamp(progBuf[i], 0, 1) * 255);
    imgData.data[i * 4 + 0] = cov;
    imgData.data[i * 4 + 1] = prog;
    imgData.data[i * 4 + 2] = 0;
    imgData.data[i * 4 + 3] = cov;
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  TEXTURE_CACHE.set(key, tex);
  return tex;
}

/**
 * 1024x768 legless muscular Steppe Warhorse torso + armored Turkic rider (+X right),
 * paired with real 4-legged articulated equine leg meshes and wind-driven tail in creature.ts.
 */
export function createWarhorseTorsoTexture(
  weapon: 'bow' | 'banner' | 'lance' = 'bow'
): THREE.CanvasTexture {
  const key = `warhorse-torso:${weapon}:v10`;
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const { canvas, ctx } = makeCanvas(1024, 768);
  ctx.save();
  ctx.translate(0, -24);

  // Flowing wild stallion mane in wind
  ctx.fillStyle = '#08080f';
  ctx.beginPath();
  ctx.moveTo(698, 256);
  ctx.bezierCurveTo(632, 234, 578, 262, 532, 314);
  ctx.quadraticCurveTo(584, 308, 628, 326);
  ctx.bezierCurveTo(582, 332, 546, 362, 524, 396);
  ctx.quadraticCurveTo(582, 384, 646, 396);
  ctx.closePath();
  ctx.fill();

  // Muscular stallion torso, chest, rounded croup & shoulder caps (legs attached procedurally in creature.ts)
  ctx.beginPath();
  ctx.moveTo(262, 444);
  ctx.bezierCurveTo(276, 376, 344, 364, 426, 388);
  ctx.bezierCurveTo(494, 402, 558, 386, 616, 358);
  ctx.bezierCurveTo(642, 308, 668, 256, 708, 224);
  ctx.lineTo(724, 192);
  ctx.lineTo(738, 218);
  ctx.lineTo(754, 190);
  ctx.lineTo(764, 224);
  ctx.bezierCurveTo(806, 246, 838, 294, 852, 332);
  ctx.bezierCurveTo(856, 352, 834, 368, 810, 360);
  ctx.lineTo(766, 334);
  ctx.bezierCurveTo(748, 384, 728, 434, 706, 474);
  ctx.bezierCurveTo(702, 530, 648, 556, 580, 546);
  ctx.bezierCurveTo(486, 532, 394, 546, 320, 534);
  ctx.bezierCurveTo(266, 524, 248, 488, 262, 444);
  ctx.closePath();

  const horseGrad = ctx.createLinearGradient(280, 200, 820, 560);
  horseGrad.addColorStop(0, '#181524');
  horseGrad.addColorStop(0.38, '#090910');
  horseGrad.addColorStop(1, '#040407');
  ctx.fillStyle = horseGrad;
  ctx.fill();

  // Flowing saddle blanket & steppe horse-trappings
  ctx.fillStyle = '#180d14';
  ctx.beginPath();
  ctx.moveTo(416, 386);
  ctx.lineTo(568, 382);
  ctx.lineTo(552, 468);
  ctx.lineTo(426, 462);
  ctx.closePath();
  ctx.fill();

  // Streaming warrior cloak
  ctx.fillStyle = '#06060b';
  ctx.beginPath();
  ctx.moveTo(466, 224);
  ctx.bezierCurveTo(382, 238, 314, 294, 272, 376);
  ctx.quadraticCurveTo(356, 384, 444, 344);
  ctx.closePath();
  ctx.fill();

  // Quiver of arrows slung diagonally across back
  ctx.save();
  ctx.translate(440, 272);
  ctx.rotate(-0.56);
  ctx.fillStyle = '#090910';
  ctx.fillRect(-16, -58, 32, 112);
  ctx.strokeStyle = '#0e0e18';
  ctx.lineWidth = 3.0;
  for (let a = -9; a <= 9; a += 9) {
    ctx.beginPath();
    ctx.moveTo(a, -58);
    ctx.lineTo(a - 2, -96);
    ctx.stroke();
  }
  ctx.restore();

  // Rider armored torso leaning forward
  ctx.beginPath();
  ctx.moveTo(448, 390);
  ctx.bezierCurveTo(446, 304, 466, 236, 496, 200);
  ctx.lineTo(576, 208);
  ctx.bezierCurveTo(582, 276, 556, 342, 524, 392);
  ctx.closePath();
  const riderGrad = ctx.createLinearGradient(448, 200, 580, 392);
  riderGrad.addColorStop(0, '#1a1a2a');
  riderGrad.addColorStop(0.45, '#08080e');
  riderGrad.addColorStop(1, '#040407');
  ctx.fillStyle = riderGrad;
  ctx.fill();

  // Rider boot braced firmly in stirrup
  ctx.fillStyle = '#040407';
  ctx.beginPath();
  ctx.moveTo(476, 380);
  ctx.quadraticCurveTo(532, 404, 520, 492);
  ctx.lineTo(548, 502);
  ctx.lineTo(532, 514);
  ctx.lineTo(486, 502);
  ctx.quadraticCurveTo(494, 434, 452, 402);
  ctx.closePath();
  ctx.fill();

  // Rider pointed nomadic miğfer helmet + flowing horsehair plume
  ctx.fillStyle = '#08080e';
  ctx.beginPath();
  ctx.moveTo(526, 108);
  ctx.bezierCurveTo(466, 80, 412, 114, 386, 174);
  ctx.quadraticCurveTo(438, 152, 502, 138);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(504, 204);
  ctx.quadraticCurveTo(496, 152, 512, 122);
  ctx.lineTo(542, 78);
  ctx.lineTo(558, 118);
  ctx.quadraticCurveTo(584, 136, 582, 166);
  ctx.lineTo(592, 178);
  ctx.lineTo(580, 192);
  ctx.quadraticCurveTo(570, 210, 542, 212);
  ctx.closePath();
  ctx.fill();

  // Extended bow / weapon arm
  ctx.fillStyle = '#07070c';
  ctx.beginPath();
  ctx.moveTo(556, 222);
  ctx.lineTo(682, 218);
  ctx.lineTo(678, 242);
  ctx.lineTo(544, 248);
  ctx.closePath();
  ctx.fill();

  if (weapon === 'bow') {
    ctx.strokeStyle = '#0c0b12';
    ctx.lineWidth = 7.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(656, 118);
    ctx.bezierCurveTo(708, 146, 718, 198, 688, 232);
    ctx.bezierCurveTo(718, 266, 706, 318, 654, 344);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(230, 172, 98, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(656, 118);
    ctx.lineTo(592, 226);
    ctx.lineTo(654, 344);
    ctx.stroke();

    ctx.strokeStyle = '#12101a';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(592, 226);
    ctx.lineTo(784, 212);
    ctx.stroke();
  } else if (weapon === 'lance') {
    ctx.strokeStyle = '#0b0a10';
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(410, 312);
    ctx.lineTo(894, 166);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#0b0a10';
    ctx.lineWidth = 8.0;
    ctx.beginPath();
    ctx.moveTo(674, 368);
    ctx.lineTo(690, 36);
    ctx.stroke();
  }

  // Subtle warm firelight rim highlights along neck, head, helmet & bow
  ctx.strokeStyle = 'rgba(204, 138, 72, 0.38)';
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(628, 350);
  ctx.bezierCurveTo(658, 286, 682, 242, 712, 222);
  ctx.moveTo(754, 194);
  ctx.lineTo(764, 224);
  ctx.bezierCurveTo(806, 246, 836, 294, 848, 330);
  ctx.moveTo(542, 82);
  ctx.lineTo(558, 118);
  ctx.quadraticCurveTo(582, 136, 580, 166);
  ctx.stroke();

  ctx.restore();
  return finalizeCanvasTexture(key, canvas);
}

/**
 * 1024x640 legless muscular Steppe Grey Wolf (Bozkurt) torso, head, ears & chest ruff (+X right),
 * paired with real 4-legged articulated lupine leg meshes & tail pivot in creature.ts.
 */
export function createWolfTorsoTexture(): THREE.CanvasTexture {
  const key = 'wolf-torso:v10';
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const { canvas, ctx } = makeCanvas(1024, 640);
  ctx.save();

  // Sleek muscular lupine body, raised chest ruff, pointed ears & sharp wolf muzzle (+X right)
  ctx.beginPath();
  ctx.moveTo(222, 268);
  ctx.bezierCurveTo(268, 222, 368, 226, 468, 238); // Lean croup -> spine -> withers
  ctx.bezierCurveTo(558, 246, 636, 206, 696, 164); // Broad neck
  ctx.lineTo(712, 118);
  ctx.lineTo(732, 152);
  ctx.lineTo(754, 110);
  ctx.lineTo(772, 156); // Two sharp lupine ears
  ctx.bezierCurveTo(816, 168, 862, 184, 886, 198); // Straight lupine snout
  ctx.quadraticCurveTo(886, 218, 858, 224); // Nose tip
  ctx.lineTo(796, 232); // Jawline
  ctx.bezierCurveTo(784, 276, 756, 326, 718, 366); // Shaggy deep throat ruff
  ctx.bezierCurveTo(682, 398, 620, 404, 562, 386); // Ribcage
  ctx.bezierCurveTo(476, 362, 392, 376, 324, 372); // Tuck-up flank belly
  ctx.bezierCurveTo(256, 366, 212, 324, 222, 268); // Rounded muscular hip cap
  ctx.closePath();

  const wolfGrad = ctx.createLinearGradient(230, 120, 860, 400);
  wolfGrad.addColorStop(0, '#1e2030');
  wolfGrad.addColorStop(0.45, '#090910');
  wolfGrad.addColorStop(1, '#040407');
  ctx.fillStyle = wolfGrad;
  ctx.fill();

  // Subtle top silver-amber fur rim lines
  ctx.strokeStyle = 'rgba(218, 174, 108, 0.44)';
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(244, 256);
  ctx.bezierCurveTo(324, 224, 464, 236, 616, 216);
  ctx.moveTo(754, 114);
  ctx.lineTo(772, 156);
  ctx.lineTo(880, 198);
  ctx.stroke();

  ctx.restore();
  return finalizeCanvasTexture(key, canvas);
}

function smoothstepNum(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
