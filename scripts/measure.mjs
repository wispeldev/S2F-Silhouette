#!/usr/bin/env node
/**
 * Quantitative visual & motion quality analyzer for S2F-Silhouette renders.
 * Analyzes PNG keyframes, isolated depth layers (P00/L0 vs P13/P12/L7),
 * consecutive motion deltas, and MP4 video frame samples across any aspect ratio.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Analyzes an in-memory PNG buffer for luma distribution, clipping, and coverage.
 */
export function analyzePngBuffer(buffer) {
  const png = PNG.sync.read(buffer);
  return analyzeDecodedPng(png);
}

/**
 * Analyzes an already-decoded pngjs PNG object.
 */
export function analyzeDecodedPng(png) {
  const { width, height, data } = png;
  const totalPixels = width * height;
  const hist = new Uint32Array(256);

  let sumLuma = 0;
  let clipCount = 0;
  let nonBlackCount = 0;
  let shadowCount = 0;
  let darkCoreSum = 0;
  let darkCoreCount = 0;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const yi = Math.max(0, Math.min(255, Math.round(y)));
    hist[yi]++;
    sumLuma += y;

    if (y >= 252 || (r >= 254 && g >= 254 && b >= 254)) clipCount++;
    if (y > 6) nonBlackCount++;
    if (y < 32) shadowCount++;
    if (y < 60) {
      darkCoreSum += y;
      darkCoreCount++;
    }
  }

  const percentile = (p) => {
    const target = totalPixels * p;
    let acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc >= target) return i;
    }
    return 255;
  };

  const p5 = percentile(0.05);
  const p50 = percentile(0.5);
  const p95 = percentile(0.95);
  const mean = totalPixels > 0 ? sumLuma / totalPixels : 0;
  const highlightClipPct = totalPixels > 0 ? (clipCount / totalPixels) * 100 : 0;
  const nonBlackCoveragePct = totalPixels > 0 ? (nonBlackCount / totalPixels) * 100 : 0;
  const shadowCoveragePct = totalPixels > 0 ? (shadowCount / totalPixels) * 100 : 0;
  const darkCoreMean = darkCoreCount > 0 ? darkCoreSum / darkCoreCount : mean;

  return {
    width,
    height,
    p5,
    p50,
    p95,
    mean: round2(mean),
    highlightClipPct: round2(highlightClipPct),
    nonBlackCoveragePct: round2(nonBlackCoveragePct),
    shadowCoveragePct: round2(shadowCoveragePct),
    darkCoreMean: round2(darkCoreMean),
    isBlackFrame: p95 < 18 || nonBlackCoveragePct < 2.0,
  };
}

export function analyzePngFile(filePath) {
  const buf = fs.readFileSync(filePath);
  return {
    file: path.basename(filePath),
    ...analyzePngBuffer(buf),
  };
}

/**
 * Computes pixel-level motion delta between two RGBA buffers of identical dimensions.
 */
export function computeRgbaMotionDelta(dataA, dataB, pixelCount) {
  let absSum = 0;
  let sqSum = 0;
  let changed = 0;
  for (let i = 0; i < dataA.length; i += 4) {
    const yA = 0.2126 * dataA[i] + 0.7152 * dataA[i + 1] + 0.0722 * dataA[i + 2];
    const yB = 0.2126 * dataB[i] + 0.7152 * dataB[i + 1] + 0.0722 * dataB[i + 2];
    const diff = Math.abs(yA - yB);
    absSum += diff;
    sqSum += diff * diff;
    if (diff > 3.0) changed++;
  }
  return {
    meanAbsDelta: round2(absSum / pixelCount),
    rmsDelta: round2(Math.sqrt(sqSum / pixelCount)),
    changedPixelsPct: round2((changed / pixelCount) * 100),
  };
}

/**
 * Computes motion delta between two PNG files.
 */
export function computePngMotionDelta(pathA, pathB) {
  const pngA = PNG.sync.read(fs.readFileSync(pathA));
  const pngB = PNG.sync.read(fs.readFileSync(pathB));
  if (pngA.width !== pngB.width || pngA.height !== pngB.height) {
    return {
      pair: `${path.basename(pathA)} -> ${path.basename(pathB)}`,
      error: 'Dimension mismatch',
      meanAbsDelta: 0,
      rmsDelta: 0,
      changedPixelsPct: 0,
    };
  }
  return {
    pair: `${path.basename(pathA)} -> ${path.basename(pathB)}`,
    ...computeRgbaMotionDelta(pngA.data, pngB.data, pngA.width * pngA.height),
  };
}

/**
 * Extracts raw RGBA frames from an MP4 via FFmpeg and measures consecutive deltas.
 * Automatically scales sample timestamps to the probed MP4 duration when none are supplied.
 */
export function sampleMp4Motion(mp4Path, timestamps = null) {
  const probeRaw = execFileSync(
    'ffprobe',
    [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height,nb_read_frames,r_frame_rate',
      '-show_entries', 'format=duration',
      '-of', 'json',
      mp4Path,
    ],
    { encoding: 'utf8' }
  );
  const probe = JSON.parse(probeRaw);
  const stream = probe.streams?.[0] ?? {};
  const duration = Number.parseFloat(probe.format?.duration ?? '0');
  const width = Number(stream.width || 320);
  const height = Number(stream.height || 180);

  const sampleW = 320;
  const sampleH = Math.max(2, Math.round((height / width) * sampleW) & ~1);
  const frameBytes = sampleW * sampleH * 4;

  const targetTimes = Array.isArray(timestamps) && timestamps.length >= 2
    ? timestamps
    : [0.06, 0.12, 0.30, 0.36, 0.60, 0.66, 0.85, 0.91].map((frac) =>
        round2(Math.max(0.05, Math.min(Math.max(0.1, duration - 0.1), duration * frac)))
      );

  const validTimes = targetTimes.filter((t) => t >= 0 && t < Math.max(0.2, duration - 0.05));
  const frames = [];
  for (const t of validTimes) {
    const raw = execFileSync(
      'ffmpeg',
      [
        '-v', 'error',
        '-ss', t.toFixed(3),
        '-i', mp4Path,
        '-frames:v', '1',
        '-vf', `scale=${sampleW}:${sampleH}`,
        '-f', 'rawvideo',
        '-pix_fmt', 'rgba',
        'pipe:1',
      ],
      { maxBuffer: frameBytes + 4096 }
    );
    if (raw.length >= frameBytes) {
      frames.push({ time: t, data: raw.subarray(0, frameBytes) });
    }
  }

  const deltas = [];
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1];
    const b = frames[i];
    deltas.push({
      pair: `t=${a.time}s -> t=${b.time}s`,
      ...computeRgbaMotionDelta(a.data, b.data, sampleW * sampleH),
    });
  }

  const avgDelta =
    deltas.length > 0
      ? round2(deltas.reduce((acc, d) => acc + d.meanAbsDelta, 0) / deltas.length)
      : 0;

  return {
    duration: round2(duration),
    width,
    height,
    samplePairs: deltas,
    averageMeanAbsDelta: avgDelta,
  };
}

/**
 * Evaluates depth separation between distant sky (P00/L0) and foreground trees/roots (P13/P12/L7).
 */
export function analyzeDepthContrast(dir) {
  const candidates = [
    [path.join(dir, 'layers', 'layer_0.png'), path.join(dir, 'layers', 'layer_13.png'), 'P13'],
    [path.join(dir, 'layers', 'layer_0.png'), path.join(dir, 'layers', 'layer_12.png'), 'P12'],
    [path.join(dir, 'layers', 'layer_0.png'), path.join(dir, 'layers', 'layer_7.png'), 'L7'],
    [path.join(dir, 'layer_0.png'), path.join(dir, 'layer_13.png'), 'P13'],
    [path.join(dir, 'layer_0.png'), path.join(dir, 'layer_7.png'), 'L7'],
  ];
  const found = candidates.find(([a, b]) => fs.existsSync(a) && fs.existsSync(b));
  if (!found) {
    return null;
  }

  const sky = analyzePngFile(found[0]);
  const fore = analyzePngFile(found[1]);
  const lumaSeparation = round2(sky.p50 - fore.darkCoreMean);

  return {
    foreLabel: found[2],
    skyLayer: sky,
    foreLayer: fore,
    skyMedianToForeDarkDelta: lumaSeparation,
    foreHasVelvetSilhouette: fore.shadowCoveragePct > 1.5 && fore.p5 < 45,
    status: lumaSeparation >= 25 && fore.shadowCoveragePct > 1.0 ? 'PASS' : 'WARN',
  };
}

/**
 * Evaluates tight-interval motion strip frames (e.g. t=0.00, 0.22, 0.44, 0.66s)
 * and optional telemetry (heroX, heroVelocityX) to prove active motion at t=0.
 */
export function analyzeMotionStrip(dir) {
  const stripDir = path.join(dir, 'motion_strip');
  if (!fs.existsSync(stripDir)) return null;

  const files = fs
    .readdirSync(stripDir)
    .filter((f) => /^motion_\d+\.png$/i.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (files.length < 2) return null;

  const deltas = [];
  for (let i = 1; i < files.length; i++) {
    deltas.push(
      computePngMotionDelta(path.join(stripDir, files[i - 1]), path.join(stripDir, files[i]))
    );
  }

  let stripTelemetry = null;
  const metaPath = path.join(dir, 'capture-meta.json');
  if (fs.existsSync(metaPath)) {
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (Array.isArray(meta.motionStrip) && meta.motionStrip.length > 0) {
        stripTelemetry = meta.motionStrip;
      }
    } catch {
      // Ignore malformed optional metadata
    }
  }

  const firstDelta = deltas[0]?.meanAbsDelta ?? 0;
  const minDelta = deltas.reduce((m, d) => Math.min(m, d.meanAbsDelta), Infinity);
  const velAtZero = stripTelemetry?.[0]?.heroVelocityX ?? stripTelemetry?.[0]?.heroVelocity ?? null;
  const xStart = stripTelemetry?.[0]?.heroX ?? null;
  const xEnd = stripTelemetry?.[stripTelemetry.length - 1]?.heroX ?? null;

  const activeAtZero =
    firstDelta >= 0.35 && (velAtZero === null || Math.abs(velAtZero) > 0.05);
  const hasTravel =
    xStart === null || xEnd === null ? true : Math.abs(xEnd - xStart) > 0.05 || firstDelta >= 0.35;

  return {
    frameCount: files.length,
    deltas,
    firstDelta,
    minDelta: Number.isFinite(minDelta) ? round2(minDelta) : 0,
    heroVelocityAtZero: velAtZero !== null ? round2(velAtZero) : null,
    heroXSpan:
      xStart !== null && xEnd !== null ? [round2(xStart), round2(xEnd)] : null,
    activeAtZero,
    forwardTravel: hasTravel,
    status: activeAtZero && hasTravel && minDelta >= 0.25 ? 'PASS' : 'FAIL',
  };
}

function getOrderedKeyframes(resolvedDir, allFiles) {
  const metaPath = path.join(resolvedDir, 'capture-meta.json');
  if (fs.existsSync(metaPath)) {
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (Array.isArray(meta.keyframes) && meta.keyframes.length >= 2) {
        const ordered = [...meta.keyframes]
          .sort((a, b) => (a.time ?? 0) - (b.time ?? 0))
          .map((k) => k.file)
          .filter((f) => f && allFiles.includes(f));
        if (ordered.length >= 2) {
          return ordered;
        }
      }
    } catch {
      // Fall back to filename ordering
    }
  }

  return allFiles
    .filter((f) => /^(s\d+_|act\d+|t\d+|opening|finale)/i.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/**
 * Runs complete measurements on a capture output directory and optionally an MP4.
 */
export function measureDirectory(dir, options = {}) {
  const resolvedDir = path.resolve(dir);
  const allFiles = fs
    .readdirSync(resolvedDir)
    .filter((f) => f.toLowerCase().endsWith('.png'))
    .filter(
      (f) =>
        !/^(.*storyboard.*|.*layers_\d+x\d+.*|compare.*|.*_proof_strip.*)/i.test(f)
    )
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const stills = allFiles.map((f) => analyzePngFile(path.join(resolvedDir, f)));
  const orderedKeyframes = getOrderedKeyframes(resolvedDir, allFiles);

  const keyframeDeltas = [];
  for (let i = 1; i < orderedKeyframes.length; i++) {
    keyframeDeltas.push(
      computePngMotionDelta(
        path.join(resolvedDir, orderedKeyframes[i - 1]),
        path.join(resolvedDir, orderedKeyframes[i])
      )
    );
  }

  const depthContrast = analyzeDepthContrast(resolvedDir);
  const motionStrip = analyzeMotionStrip(resolvedDir);

  let videoPath = options.video ? path.resolve(options.video) : null;
  if (!videoPath) {
    const mp4 = fs.readdirSync(resolvedDir).find((f) => f.toLowerCase().endsWith('.mp4'));
    if (mp4) videoPath = path.join(resolvedDir, mp4);
  }

  const mp4Motion = videoPath && fs.existsSync(videoPath) ? sampleMp4Motion(videoPath) : null;

  const blackFrames = stills.filter((s) => s.isBlackFrame).map((s) => s.file);
  const highClipFrames = stills.filter((s) => s.highlightClipPct > 2.0).map((s) => s.file);
  const maxClipPct = stills.reduce((m, s) => Math.max(m, s.highlightClipPct), 0);

  const checks = {
    noBlackFrames: {
      status: blackFrames.length === 0 ? 'PASS' : 'FAIL',
      detail: blackFrames.length === 0 ? '0 black frames' : `Black frames: ${blackFrames.join(', ')}`,
    },
    highlightControl: {
      status: maxClipPct <= 1.0 ? 'PASS' : maxClipPct <= 2.5 ? 'WARN' : 'FAIL',
      detail: `max clip = ${round2(maxClipPct)}%`,
    },
    depthContrast: depthContrast
      ? {
          status: depthContrast.status,
          detail: `P00/L0 sky p50 (${depthContrast.skyLayer.p50}) - ${depthContrast.foreLabel || 'L7'} fore dark (${depthContrast.foreLayer.darkCoreMean}) = ${depthContrast.skyMedianToForeDarkDelta}`,
        }
      : {
          status: 'WARN',
          detail: 'Isolated layer_0.png / fore layer PNG not present',
        },
    livingMotion: mp4Motion
      ? {
          status: mp4Motion.averageMeanAbsDelta >= 0.4 ? 'PASS' : 'WARN',
          detail: `MP4 avg frame delta = ${mp4Motion.averageMeanAbsDelta}`,
        }
      : {
          status:
            keyframeDeltas.length > 0 &&
            keyframeDeltas.some((d) => d.meanAbsDelta >= 1.0)
              ? 'PASS'
              : 'WARN',
          detail:
            keyframeDeltas.length > 0
              ? `Keyframe deltas avg = ${round2(
                  keyframeDeltas.reduce((a, b) => a + b.meanAbsDelta, 0) / keyframeDeltas.length
                )}`
              : 'No consecutive keyframes to compare',
        },
    ...(motionStrip
      ? {
          activeStartMotion: {
            status: motionStrip.status,
            detail: `t=0->0.22 delta=${motionStrip.firstDelta}, vx0=${motionStrip.heroVelocityAtZero ?? 'n/a'}, xSpan=${
              motionStrip.heroXSpan ? motionStrip.heroXSpan.join('->') : 'n/a'
            }`,
          },
        }
      : {}),
  };

  const overall = Object.values(checks).some((c) => c.status === 'FAIL')
    ? 'FAIL'
    : Object.values(checks).some((c) => c.status === 'WARN')
    ? 'WARN'
    : 'PASS';

  return {
    directory: resolvedDir,
    overall,
    checks,
    stills,
    keyframeDeltas,
    motionStrip,
    depthContrast,
    mp4Motion,
    highClipFrames,
  };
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
  const dir = path.resolve(args.dir || 'outputs/round-1');
  const report = measureDirectory(dir, { video: args.video });
  const jsonOut = path.resolve(args.json || args.out || path.join(dir, 'metrics.json'));
  fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
  fs.writeFileSync(jsonOut, JSON.stringify(report, null, 2));

  console.log(`\n=== S2F-SILHOUETTE MEASUREMENTS (${report.overall}) ===`);
  for (const s of report.stills) {
    console.log(
      `  ${s.file.padEnd(28)} p5=${String(s.p5).padStart(3)} p50=${String(s.p50).padStart(3)} p95=${String(s.p95).padStart(3)} mean=${String(s.mean).padStart(6)} clip=${String(s.highlightClipPct).padStart(5)}% nonBlack=${String(s.nonBlackCoveragePct).padStart(5)}%`
    );
  }
  console.log('Checks:');
  for (const [name, c] of Object.entries(report.checks)) {
    console.log(`  [${c.status}] ${name}: ${c.detail}`);
  }
  console.log(`Metrics written to ${jsonOut}\n`);

  if (report.overall === 'FAIL') {
    process.exit(1);
  }
}
