#!/usr/bin/env node
/**
 * Pure Node.js (pngjs) contact-sheet and comparison-grid compositor for S2F-Silhouette.
 * Zero Python / ImageMagick dependencies.
 *
 * Preserves native tile aspect ratios cleanly across 16:9 widescreen, 9:16 portrait,
 * and 1:1 square frames without stretching or cropping.
 *
 * Supports:
 * - Storyboard grid (storyboard.png)
 * - 15-plane (5x3) or 9-plane (3x3) layer anatomy grid (layers_5x3.png / layers_3x3.png)
 * - Sequential 4x1 motion proof strip (motion_proof_strip.png)
 * - A/B comparison sheets across two output directories
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '_': ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function drawRect(png, x, y, w, h, rgba) {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(png.width, Math.floor(x + w));
  const y1 = Math.min(png.height, Math.floor(y + h));
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      const idx = (py * png.width + px) * 4;
      png.data[idx] = rgba[0];
      png.data[idx + 1] = rgba[1];
      png.data[idx + 2] = rgba[2];
      png.data[idx + 3] = rgba[3] ?? 255;
    }
  }
}

function drawText(png, text, x, y, scale = 2, rgba = [245, 224, 185, 255], maxWidth = Infinity) {
  const upper = String(text).toUpperCase();
  const maxChars = Number.isFinite(maxWidth) ? Math.max(1, Math.floor(maxWidth / (6 * scale))) : upper.length;
  const clipped = upper.length > maxChars ? upper.slice(0, maxChars) : upper;
  let cursorX = Math.floor(x);
  for (let i = 0; i < clipped.length; i++) {
    const glyph = FONT_5X7[clipped[i]] ?? FONT_5X7[' '];
    for (let row = 0; row < 7; row++) {
      const bits = glyph[row];
      for (let col = 0; col < 5; col++) {
        if (bits[col] === '1') {
          drawRect(png, cursorX + col * scale, y + row * scale, scale, scale, rgba);
        }
      }
    }
    cursorX += 6 * scale;
  }
}

function blitResizedBilinear(src, dst, dstX, dstY, dstW, dstH) {
  const scaleX = src.width / dstW;
  const scaleY = src.height / dstH;
  for (let y = 0; y < dstH; y++) {
    const sy = (y + 0.5) * scaleY - 0.5;
    const y0 = Math.max(0, Math.min(src.height - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(src.height - 1, y0 + 1));
    const fy = Math.max(0, sy - y0);

    for (let x = 0; x < dstW; x++) {
      const sx = (x + 0.5) * scaleX - 0.5;
      const x0 = Math.max(0, Math.min(src.width - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(src.width - 1, x0 + 1));
      const fx = Math.max(0, sx - x0);

      const i00 = (y0 * src.width + x0) * 4;
      const i10 = (y0 * src.width + x1) * 4;
      const i01 = (y1 * src.width + x0) * 4;
      const i11 = (y1 * src.width + x1) * 4;

      const outIdx = ((dstY + y) * dst.width + (dstX + x)) * 4;
      for (let c = 0; c < 3; c++) {
        const top = src.data[i00 + c] * (1 - fx) + src.data[i10 + c] * fx;
        const bot = src.data[i01 + c] * (1 - fx) + src.data[i11 + c] * fx;
        dst.data[outIdx + c] = Math.round(top * (1 - fy) + bot * fy);
      }
      dst.data[outIdx + 3] = 255;
    }
  }
}

/**
 * Contain-fits src into (dstW, dstH) while strictly preserving src's native aspect ratio.
 */
function blitContainBilinear(src, dst, dstX, dstY, dstW, dstH, bgColor = [10, 10, 14, 255]) {
  const scale = Math.min(dstW / Math.max(1, src.width), dstH / Math.max(1, src.height));
  const fitW = Math.max(1, Math.round(src.width * scale));
  const fitH = Math.max(1, Math.round(src.height * scale));
  if (fitW === dstW && fitH === dstH) {
    blitResizedBilinear(src, dst, dstX, dstY, dstW, dstH);
    return;
  }
  drawRect(dst, dstX, dstY, dstW, dstH, bgColor);
  const offX = dstX + Math.floor((dstW - fitW) / 2);
  const offY = dstY + Math.floor((dstH - fitH) / 2);
  blitResizedBilinear(src, dst, offX, offY, fitW, fitH);
}

/**
 * Computes exact aspect-preserving tile dimensions fitted within (maxW, maxH).
 */
export function fitTileDimensions(srcWidth, srcHeight, maxW, maxH) {
  const sw = Math.max(1, srcWidth);
  const sh = Math.max(1, srcHeight);
  const scale = Math.min(maxW / sw, maxH / sh);
  return {
    cellWidth: Math.max(64, Math.round(sw * scale)),
    cellHeight: Math.max(64, Math.round(sh * scale)),
  };
}

/**
 * Composites an array of PNG file paths into a labeled grid PNG.
 */
export function composeGrid({
  inputs,
  cols,
  rows,
  cellWidth = 640,
  cellHeight = 360,
  gap = 12,
  labelBarHeight = 28,
  bgColor = [14, 14, 18, 255],
  labelBgColor = [26, 22, 24, 255],
  labelTextColor = [245, 220, 175, 255],
  labels = [],
  outPath,
}) {
  const totalWidth = gap + cols * (cellWidth + gap);
  const totalHeight = gap + rows * (cellHeight + labelBarHeight + gap);
  const canvas = new PNG({ width: totalWidth, height: totalHeight });

  drawRect(canvas, 0, 0, totalWidth, totalHeight, bgColor);

  const labelScale = cellWidth >= 340 ? 2 : 1;
  const textYOffset = Math.max(4, Math.floor((labelBarHeight - 7 * labelScale) / 2));

  const count = Math.min(inputs.length, cols * rows);
  for (let i = 0; i < count; i++) {
    const filePath = inputs[i];
    if (!filePath || !fs.existsSync(filePath)) continue;

    const src = PNG.sync.read(fs.readFileSync(filePath));
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = gap + col * (cellWidth + gap);
    const y = gap + row * (cellHeight + labelBarHeight + gap);

    drawRect(canvas, x, y, cellWidth, labelBarHeight, labelBgColor);
    const label = labels[i] ?? path.basename(filePath, '.png');
    drawText(canvas, label, x + 8, y + textYOffset, labelScale, labelTextColor, cellWidth - 16);

    blitContainBilinear(src, canvas, x, y + labelBarHeight, cellWidth, cellHeight, bgColor);
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, PNG.sync.write(canvas));
  return { outPath, width: totalWidth, height: totalHeight, count, cellWidth, cellHeight };
}

function findStoryboardStills(dir) {
  const metaPath = path.join(dir, 'capture-meta.json');
  if (fs.existsSync(metaPath)) {
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (Array.isArray(meta.keyframes) && meta.keyframes.length > 0) {
        const mids = meta.keyframes.filter((k) => k.role === 'mid' && k.file && fs.existsSync(path.join(dir, k.file)));
        const chosen = mids.length >= 2 ? mids : meta.keyframes.filter((k) => k.file && fs.existsSync(path.join(dir, k.file)));
        if (chosen.length > 0) {
          return chosen.map((k) => k.file);
        }
      }
    } catch {
      // Fall back to directory scan
    }
  }

  const entries = fs.readdirSync(dir);
  let files = entries.filter((f) => /^s\d+_(?!start_|end_).*\.png$/i.test(f));
  if (files.length === 0) {
    files = entries.filter((f) => /^act\d+(_.*)?\.png$/i.test(f));
  }
  if (files.length === 0) {
    files = entries.filter((f) => /^s\d+_.*\.png$/i.test(f));
  }
  files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return files;
}

/**
 * Finds scene keyframes and builds an aspect-preserving storyboard grid.
 */
export function buildStoryboard(dir, outPath = path.join(dir, 'storyboard.png')) {
  const files = findStoryboardStills(dir);
  if (files.length === 0) {
    throw new Error(`No scene keyframe PNGs found in ${dir}`);
  }
  const firstPng = PNG.sync.read(fs.readFileSync(path.join(dir, files[0])));
  const { cellWidth, cellHeight } = fitTileDimensions(firstPng.width, firstPng.height, 640, 640);

  const count = Math.min(files.length, 9);
  const cols = count <= 1 ? 1 : count <= 4 ? 2 : 3;
  const rows = Math.ceil(count / cols);

  return composeGrid({
    inputs: files.slice(0, count).map((f) => path.join(dir, f)),
    cols,
    rows,
    cellWidth,
    cellHeight,
    labels: files.slice(0, count).map((f) => f.replace(/\.png$/i, '').replace(/_/g, ' ')),
    outPath,
  });
}

/**
 * Composites sequential tight-interval frames into a horizontal
 * stride / motion-proof strip while preserving native tile aspect ratio.
 */
export function buildMotionProofStrip(framePaths, labels, outPath) {
  const valid = framePaths.filter((p) => p && fs.existsSync(p));
  if (valid.length === 0) {
    throw new Error(`No motion strip frame PNGs found for ${outPath}`);
  }
  const firstPng = PNG.sync.read(fs.readFileSync(valid[0]));
  const { cellWidth, cellHeight } = fitTileDimensions(firstPng.width, firstPng.height, 480, 640);

  return composeGrid({
    inputs: valid,
    cols: valid.length,
    rows: 1,
    cellWidth,
    cellHeight,
    gap: 10,
    labelBarHeight: 28,
    labels,
    outPath,
  });
}

const LAYER9_LABELS = [
  'L0 SKY',
  'L1 HORIZON',
  'L2 FAR VALLEY',
  'L3 MID MIST',
  'L4 MID ARCH',
  'L5 HERO',
  'L6 NEAR ARCH',
  'L7 FORE FRAME',
  'L8 PROSCENIUM',
];

const LAYER15_LABELS = [
  'P00 SKY DOME',
  'P01 FAR PEAKS A',
  'P02 FAR PEAKS B',
  'P03 FAR MIST',
  'P04 DIST ARCH',
  'P05 MID PEAKS',
  'P06 MID MIST',
  'P07 REAR ACTION',
  'P08 MID TERRAIN',
  'P09 HERO ACTION',
  'P10 PROJECTILES',
  'P11 NEAR SMOKE',
  'P12 FORE ROOTS',
  'P13 FORE TREES',
  'P14 CURTAINS',
];

/**
 * Composites layer_0.png .. layer_8.png (3x3) or layer_0.png .. layer_14.png (5x3)
 * into a labeled anatomy contact sheet preserving native aspect ratio.
 */
export function buildLayersSheet(layersDir, outPath) {
  const inputs = [];
  for (let i = 0; i < 15; i++) {
    const p = path.join(layersDir, `layer_${i}.png`);
    if (fs.existsSync(p)) inputs.push(p);
  }
  if (inputs.length === 0) {
    throw new Error(`No layer_0.png..layer_14.png files found in ${layersDir}`);
  }
  const is15 = inputs.length > 9;
  const cols = is15 ? 5 : 3;
  const rows = 3;
  const firstPng = PNG.sync.read(fs.readFileSync(inputs[0]));
  const { cellWidth, cellHeight } = fitTileDimensions(
    firstPng.width,
    firstPng.height,
    is15 ? 384 : 480,
    is15 ? 512 : 560
  );

  return composeGrid({
    inputs,
    cols,
    rows,
    cellWidth,
    cellHeight,
    labelBarHeight: cellWidth >= 340 ? 28 : 22,
    labels: is15 ? LAYER15_LABELS : LAYER9_LABELS,
    outPath,
  });
}

/**
 * Composites matching PNGs from directory A (left) and directory B (right)
 * into an A/B side-by-side comparison sheet preserving native aspect ratio.
 */
export function buildComparisonSheet(dirA, dirB, outPath, tagA = 'ROUND A', tagB = 'ROUND B') {
  const filesA = fs
    .readdirSync(dirA)
    .filter((f) => /^(act\d+|s\d+_|t\d+|opening|finale|exploded).*\.png$/i.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const pairs = filesA.filter((f) => fs.existsSync(path.join(dirB, f)));
  if (pairs.length === 0) {
    throw new Error(`No matching keyframe PNGs found between ${dirA} and ${dirB}`);
  }

  const firstPng = PNG.sync.read(fs.readFileSync(path.join(dirA, pairs[0])));
  const { cellWidth, cellHeight } = fitTileDimensions(firstPng.width, firstPng.height, 560, 640);

  const inputs = [];
  const labels = [];
  for (const file of pairs) {
    const stem = file.replace(/\.png$/i, '').replace(/_/g, ' ');
    inputs.push(path.join(dirA, file), path.join(dirB, file));
    labels.push(`${tagA}: ${stem}`, `${tagB}: ${stem}`);
  }

  return composeGrid({
    inputs,
    cols: 2,
    rows: pairs.length,
    cellWidth,
    cellHeight,
    labels,
    outPath,
  });
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx > 2) {
        args[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
        continue;
      }
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    }
  }
  return args;
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const mode = args.mode || 'storyboard';
  const dir = path.resolve(args.dir || 'outputs/round-1');

  if (mode === 'storyboard') {
    const out = path.resolve(args.out || path.join(dir, 'storyboard.png'));
    const res = buildStoryboard(dir, out);
    console.log(`[contact-sheet] Wrote storyboard: ${res.outPath} (${res.width}x${res.height})`);
  } else if (mode === 'layers') {
    const layersDir = fs.existsSync(path.join(dir, 'layers')) ? path.join(dir, 'layers') : dir;
    const defaultName = fs.existsSync(path.join(layersDir, 'layer_9.png')) ? 'layers_5x3.png' : 'layers_3x3.png';
    const out = path.resolve(args.out || path.join(dir, defaultName));
    const res = buildLayersSheet(layersDir, out);
    console.log(`[contact-sheet] Wrote layers sheet: ${res.outPath} (${res.width}x${res.height})`);
  } else if (mode === 'compare') {
    const dirA = path.resolve(args.a || 'outputs/round-1');
    const dirB = path.resolve(args.b || 'outputs/round-2');
    const out = path.resolve(args.out || path.join(dirB, 'compare_ab.png'));
    const res = buildComparisonSheet(dirA, dirB, out, args.tagA || 'BEFORE', args.tagB || 'AFTER');
    console.log(`[contact-sheet] Wrote comparison sheet: ${res.outPath} (${res.width}x${res.height})`);
  } else if (mode === 'motion-strip') {
    const stripDir = fs.existsSync(path.join(dir, 'motion_strip')) ? path.join(dir, 'motion_strip') : dir;
    const files = fs
      .readdirSync(stripDir)
      .filter((f) => /^motion_\d+\.png$/i.test(f))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((f) => path.join(stripDir, f));
    const out = path.resolve(args.out || path.join(dir, 'motion_proof_strip.png'));
    const labels = files.map((f) => path.basename(f, '.png').replace(/_/g, ' '));
    const res = buildMotionProofStrip(files, labels, out);
    console.log(`[contact-sheet] Wrote motion proof strip: ${res.outPath} (${res.width}x${res.height})`);
  } else {
    console.error(`Unknown mode: ${mode}. Use --mode storyboard|layers|compare|motion-strip`);
    process.exit(1);
  }
}
