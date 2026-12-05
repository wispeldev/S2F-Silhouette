#!/usr/bin/env node
/**
 * Deterministic Playwright + Vite + FFmpeg capture pipeline for S2F-Silhouette.
 *
 * Supports native 16:9 widescreen, 9:16 portrait, and 1:1 square aspect presets,
 * dynamic keyframe extraction from window.__shadowStage.worldSpec, 15-plane
 * diagnostic layer anatomy, motion proof strips, and H.264 + -16 LUFS 2-pass
 * loudnorm MP4 export.
 *
 * Usage:
 *   node scripts/capture.mjs --aspect 16:9 --stills-only --out outputs/gate2
 *   node scripts/capture.mjs --aspect 9:16 --stills-only --out outputs/gate2-portrait
 *   node scripts/capture.mjs --aspect 1:1 --video --audio --fps 30 --out outputs/final
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { analyzePngBuffer, measureDirectory } from './measure.mjs';
import { buildLayersSheet, buildMotionProofStrip, buildStoryboard } from './contact-sheet.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, '..');

const ASPECT_DEFAULTS = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
  '1:1': { width: 1080, height: 1080 },
};

const ASPECT_4K_DEFAULTS = {
  '16:9': { width: 3840, height: 2160 },
  '9:16': { width: 2160, height: 3840 },
  '1:1': { width: 2160, height: 2160 },
};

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

function parseSize(sizeStr) {
  const match = String(sizeStr).match(/^(\d+)x(\d+)$/i);
  if (!match) {
    throw new Error(`Invalid --size "${sizeStr}". Expected WxH like 1920x1080, 1080x1920, or 1080x1080.`);
  }
  const width = Number.parseInt(match[1], 10);
  const height = Number.parseInt(match[2], 10);
  if (width % 2 !== 0 || height % 2 !== 0) {
    throw new Error(`Video dimensions must be even for yuv420p: got ${width}x${height}`);
  }
  return { width, height };
}

function resolveAspectAndSize(aspectArg, sizeArg, qualityArg) {
  let aspect = aspectArg ? String(aspectArg).trim() : '';
  if (aspect && !(aspect in ASPECT_DEFAULTS)) {
    throw new Error(`Invalid --aspect "${aspect}". Expected 16:9, 9:16, or 1:1.`);
  }

  const quality = String(qualityArg || '1080p').toLowerCase();
  if (quality !== '1080p' && quality !== '4k') {
    throw new Error(`Invalid --quality "${qualityArg}". Expected 1080p or 4k.`);
  }

  if (sizeArg) {
    const { width, height } = parseSize(sizeArg);
    if (!aspect) {
      const ratio = width / Math.max(1, height);
      aspect = ratio < 0.82 ? '9:16' : ratio <= 1.22 ? '1:1' : '16:9';
    }
    return { aspect, width, height, quality };
  }

  aspect = aspect || '16:9';
  const def = quality === '4k' ? ASPECT_4K_DEFAULTS[aspect] : ASPECT_DEFAULTS[aspect];
  return { aspect, width: def.width, height: def.height, quality };
}

function slugify(value) {
  return (
    String(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'scene'
  );
}

function clampTime(t, minT, maxT) {
  return Math.max(minT, Math.min(maxT, t));
}

/**
 * Auto-detects an already-installed Chromium, Chrome, or Edge binary on the host
 * so Playwright never attempts a browser download.
 */
function findBrowserExecutable() {
  const candidates = [];
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    candidates.push(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH);
  }

  const msPlaywrightDirs = [
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'ms-playwright') : '',
    process.env.HOME ? path.join(process.env.HOME, '.cache', 'ms-playwright') : '',
    process.env.USERPROFILE ? path.join(process.env.USERPROFILE, 'AppData', 'Local', 'ms-playwright') : '',
  ].filter(Boolean);

  for (const pwDir of msPlaywrightDirs) {
    if (fs.existsSync(pwDir)) {
      for (const entry of fs.readdirSync(pwDir).sort().reverse()) {
        if (entry.startsWith('chromium-')) {
          candidates.push(path.join(pwDir, entry, 'chrome-win64', 'chrome.exe'));
          candidates.push(path.join(pwDir, entry, 'chrome-linux', 'chrome'));
        }
      }
    }
  }

  candidates.push(
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome'
  );

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `No Chromium/Chrome/Edge executable found. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH or install Chrome/Chromium.`
  );
}

/**
 * Waits for WebGL presentation after deterministic seek/step.
 */
async function seekAndCapturePng(page, t, outPath, checkBlack = true) {
  const telemetry = await page.evaluate(async (time) => {
    const api = window.__shadowStage;
    if (!api) throw new Error('window.__shadowStage is not defined');
    api.seek(time);
    await new Promise((r) => requestAnimationFrame(() => r()));
    return api.getTelemetry();
  }, t);

  const pngBuffer = await page.screenshot({ type: 'png' });
  const stats = analyzePngBuffer(pngBuffer);
  if (checkBlack && stats.isBlackFrame) {
    throw new Error(
      `Black frame detected at t=${t}s (${path.basename(outPath)}): p95=${stats.p95}, nonBlack=${stats.nonBlackCoveragePct}%`
    );
  }
  if (outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, pngBuffer);
  }
  return { telemetry, stats, pngBuffer };
}

/**
 * Normalizes a stereo WAV file to -16 LUFS using FFmpeg 2-pass loudnorm
 * (falling back cleanly to single-pass if measurement JSON is unavailable).
 */
function normalizeWavLoudnorm(rawWavPath, outWavPath) {
  const nullSink = process.platform === 'win32' ? 'NUL' : '/dev/null';
  const pass1 = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-y',
      '-i', rawWavPath,
      '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json',
      '-f', 'null',
      nullSink,
    ],
    { encoding: 'utf8' }
  );

  let filter = 'loudnorm=I=-16:TP=-1.5:LRA=11';
  const stderr = pass1.stderr || '';
  const jsonMatch = stderr.match(/\{[\s\S]*"input_i"[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const m = JSON.parse(jsonMatch[0]);
      if (Number.isFinite(Number(m.input_i)) && Number(m.input_i) > -65) {
        filter =
          `loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_LRA=${m.input_lra}:` +
          `measured_TP=${m.input_tp}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
      }
    } catch {
      // Keep single-pass fallback
    }
  }

  const pass2 = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-y',
      '-i', rawWavPath,
      '-af', filter,
      '-c:a', 'pcm_s16le',
      '-ar', '48000',
      '-ac', '2',
      outWavPath,
    ],
    { encoding: 'utf8' }
  );
  if (pass2.status !== 0) {
    throw new Error(`FFmpeg loudnorm failed:\n${pass2.stderr}`);
  }
}

function mixVoiceoverWithDucking(bedWavPath, voiceoverPath, outWavPath) {
  const res = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-i', bedWavPath,
      '-i', voiceoverPath,
      '-filter_complex',
      '[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[bed];' +
        '[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asplit=2[vo_sc][vo_mix];' +
        '[bed][vo_sc]sidechaincompress=threshold=0.025:ratio=4.5:attack=15:release=260:makeup=1[ducked];' +
        '[ducked][vo_mix]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[out]',
      '-map', '[out]',
      '-ar', '48000',
      '-ac', '2',
      outWavPath,
    ],
    { encoding: 'utf8' }
  );
  if (res.status !== 0) {
    throw new Error(`FFmpeg voiceover sidechain mix failed:\n${res.stderr}`);
  }
}

function verifyMp4WithFfprobe(mp4Path, expectedFrames, expectedDuration, width, height, expectAudio, expectedCodec = 'h264') {
  const res = spawnSync(
    'ffprobe',
    [
      '-v', 'error',
      '-count_frames',
      '-show_entries', 'stream=index,codec_type,codec_name,width,height,pix_fmt,nb_read_frames,r_frame_rate,sample_rate,channels',
      '-show_entries', 'format=duration',
      '-of', 'json',
      mp4Path,
    ],
    { encoding: 'utf8' }
  );
  if (res.status !== 0) {
    throw new Error(`ffprobe failed on ${mp4Path}:\n${res.stderr}`);
  }

  const info = JSON.parse(res.stdout);
  const videoStream = (info.streams || []).find((s) => s.codec_type === 'video');
  const audioStream = (info.streams || []).find((s) => s.codec_type === 'audio');
  const duration = Number.parseFloat(info.format?.duration ?? '0');

  if (!videoStream) throw new Error('No video stream found in rendered MP4.');
  const allowedCodecs = expectedCodec === 'h265' ? ['hevc', 'h265'] : ['h264'];
  if (!allowedCodecs.includes(videoStream.codec_name)) {
    throw new Error(`Expected ${allowedCodecs.join('/')} codec, got ${videoStream.codec_name}`);
  }
  if (videoStream.pix_fmt !== 'yuv420p') {
    throw new Error(`Expected yuv420p pixel format, got ${videoStream.pix_fmt}`);
  }
  if (Number(videoStream.width) !== width || Number(videoStream.height) !== height) {
    throw new Error(
      `Expected ${width}x${height}, got ${videoStream.width}x${videoStream.height}`
    );
  }
  const actualFrames = Number.parseInt(videoStream.nb_read_frames, 10);
  if (actualFrames !== expectedFrames) {
    throw new Error(`Exact frame count mismatch: expected ${expectedFrames}, got ${actualFrames}`);
  }
  if (Math.abs(duration - expectedDuration) > 0.15) {
    throw new Error(
      `Duration mismatch: expected ~${expectedDuration.toFixed(2)}s, got ${duration.toFixed(2)}s`
    );
  }
  if (expectAudio && !audioStream) {
    throw new Error('Expected muxed audio stream in MP4, but none found.');
  }

  return {
    codec: videoStream.codec_name,
    pixFmt: videoStream.pix_fmt,
    width: Number(videoStream.width),
    height: Number(videoStream.height),
    frames: actualFrames,
    duration,
    hasAudio: Boolean(audioStream),
    audioSampleRate: audioStream ? Number(audioStream.sample_rate) : null,
  };
}

async function renderDeterministicVideo(page, { outDir, worldId, width, height, fps, withAudio, videoName, codec = 'h264', voiceoverPath = null }) {
  const duration = await page.evaluate(() => window.__shadowStage.duration);
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const dt = 1 / fps;

  const baseName = videoName ? videoName.replace(/\.mp4$/i, '') : worldId || 'render';
  const silentMp4 = path.join(outDir, `${baseName}_silent.mp4`);
  const finalMp4 = path.join(outDir, `${baseName}.mp4`);

  const useH265 = String(codec).toLowerCase() === 'h265';
  const ffmpegArgs = [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'png',
    '-framerate', String(fps),
    '-i', '-',
    ...(useH265
      ? ['-c:v', 'libx265', '-tag:v', 'hvc1', '-crf', '20', '-preset', 'medium']
      : ['-c:v', 'libx264', '-profile:v', 'high', '-level', '4.1', '-crf', '18', '-preset', 'medium']),
    '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-movflags', '+faststart',
    silentMp4,
  ];

  const ffmpeg = spawn('ffmpeg', ffmpegArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
  let ffmpegStderr = '';
  ffmpeg.stderr.on('data', (chunk) => {
    ffmpegStderr += chunk.toString();
  });

  const ffmpegClosed = once(ffmpeg, 'close');

  console.log(`[capture] Stepping ${totalFrames} deterministic frames (${duration}s @ ${fps}fps, ${width}x${height})...`);

  for (let frame = 0; frame < totalFrames; frame++) {
    await page.evaluate(
      ({ isFirst, stepDt }) => {
        const api = window.__shadowStage;
        if (isFirst) {
          api.setDebugMode('normal');
          api.seek(0);
        } else {
          api.step(stepDt);
        }
        return new Promise((r) => requestAnimationFrame(() => r()));
      },
      { isFirst: frame === 0, stepDt: dt }
    );

    const pngBuffer = await page.screenshot({ type: 'png' });
    if (frame === 0 || frame === totalFrames - 1 || frame % 60 === 0) {
      const stats = analyzePngBuffer(pngBuffer);
      if (stats.isBlackFrame) {
        ffmpeg.kill('SIGTERM');
        throw new Error(`Black frame detected during video render at frame ${frame} (t=${(frame * dt).toFixed(2)}s)`);
      }
    }

    if (!ffmpeg.stdin.write(pngBuffer)) {
      await once(ffmpeg.stdin, 'drain');
    }

    if ((frame + 1) % Math.max(30, fps * 3) === 0 || frame === totalFrames - 1) {
      console.log(`[capture]   rendered frame ${frame + 1}/${totalFrames}`);
    }
  }

  ffmpeg.stdin.end();
  const [code] = await ffmpegClosed;
  if (code !== 0) {
    throw new Error(`FFmpeg video encode failed (exit ${code}):\n${ffmpegStderr}`);
  }

  const hasVoiceover = Boolean(voiceoverPath);
  const muxAudio = withAudio || hasVoiceover;
  if (muxAudio) {
    console.log('[capture] Rendering procedural WAV audio via OfflineAudioContext...');
    const audioPayload = await page.evaluate(async () => {
      return await window.__shadowStage.renderAudio(48000);
    });
    const rawWavPath = path.join(outDir, 'audio_raw.wav');
    const mixedWavPath = path.join(outDir, 'audio_mixed.wav');
    const normWavPath = path.join(outDir, 'audio.wav');
    fs.writeFileSync(rawWavPath, Buffer.from(audioPayload.wavBase64, 'base64'));
    if (hasVoiceover) {
      const absVo = path.resolve(PROJECT_ROOT, String(voiceoverPath));
      if (!fs.existsSync(absVo)) {
        throw new Error(`Voiceover file not found: ${absVo}`);
      }
      console.log(`[capture] Sidechain-ducking music/foley under voiceover: ${absVo}`);
      mixVoiceoverWithDucking(rawWavPath, absVo, mixedWavPath);
      normalizeWavLoudnorm(mixedWavPath, normWavPath);
    } else {
      normalizeWavLoudnorm(rawWavPath, normWavPath);
    }

    const mux = spawnSync(
      'ffmpeg',
      [
        '-y',
        '-i', silentMp4,
        '-i', normWavPath,
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-ar', '48000',
        '-ac', '2',
        '-movflags', '+faststart',
        '-shortest',
        finalMp4,
      ],
      { encoding: 'utf8' }
    );
    if (mux.status !== 0) {
      throw new Error(`FFmpeg audio mux failed:\n${mux.stderr}`);
    }
    fs.unlinkSync(silentMp4);
  } else {
    fs.renameSync(silentMp4, finalMp4);
  }

  const verified = verifyMp4WithFfprobe(
    finalMp4,
    totalFrames,
    duration,
    width,
    height,
    muxAudio,
    useH265 ? 'h265' : 'h264'
  );
  console.log(
    `[capture] Verified MP4: ${finalMp4} (${verified.width}x${verified.height}, ${verified.frames} frames, ${verified.duration.toFixed(2)}s, audio=${verified.hasAudio})`
  );
  return { finalMp4, verified };
}

/**
 * Computes keyframes dynamically from worldSpec.scenes (start/mid/end + scene
 * boundary transitions) and worldSpec.duration for ANY user world.
 */
function computeDynamicKeyframes(worldSpec, duration) {
  const safeDur = Math.max(0.5, Number(duration) || 10);
  const scenes = Array.isArray(worldSpec?.scenes)
    ? [...worldSpec.scenes].sort((a, b) => (a.startTime ?? 0) - (b.startTime ?? 0))
    : [];
  const transitions = Array.isArray(worldSpec?.transitions) ? worldSpec.transitions : [];

  if (scenes.length === 0) {
    return [
      { file: 's1_opening.png', t: clampTime(safeDur * 0.08, 0.02, safeDur - 0.05), role: 'mid' },
      { file: 's2_rising.png', t: clampTime(safeDur * 0.35, 0.02, safeDur - 0.05), role: 'mid' },
      { file: 's3_climax.png', t: clampTime(safeDur * 0.65, 0.02, safeDur - 0.05), role: 'mid' },
      { file: 's4_finale.png', t: clampTime(safeDur * 0.9, 0.02, safeDur - 0.05), role: 'mid' },
    ];
  }

  const keyframes = [];
  const maxT = Math.max(0.05, safeDur - 0.05);

  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    const sNum = i + 1;
    const slug = slugify(sc.id || sc.title || `scene-${sNum}`);
    const sStart = clampTime(Number(sc.startTime ?? 0), 0, safeDur);
    const sEnd = clampTime(Number(sc.endTime ?? safeDur), sStart + 0.1, safeDur);
    const sDur = Math.max(0.1, sEnd - sStart);

    const startOffset = Math.min(0.45, sDur * 0.14);
    const startT = clampTime(sStart + startOffset, 0.02, maxT);
    const midT = clampTime(sStart + sDur * 0.5, 0.02, maxT);
    const endT = clampTime(sEnd - startOffset, 0.02, maxT);

    if (Math.abs(midT - startT) >= 0.12) {
      keyframes.push({ file: `s${sNum}_start_${slug}.png`, t: startT, role: 'start', sceneId: sc.id });
    }
    keyframes.push({ file: `s${sNum}_${slug}.png`, t: midT, role: 'mid', sceneId: sc.id });
    if (Math.abs(endT - midT) >= 0.12) {
      keyframes.push({ file: `s${sNum}_end_${slug}.png`, t: endT, role: 'end', sceneId: sc.id });
    }

    if (i < scenes.length - 1) {
      const nextScene = scenes[i + 1];
      const tr =
        transitions.find((tItem) => tItem.fromSceneId === sc.id && tItem.toSceneId === nextScene.id) ||
        transitions[i] ||
        null;
      const trT = tr
        ? clampTime(Number(tr.startTime ?? sEnd) + Number(tr.duration ?? 0) * 0.5, 0.04, maxT)
        : clampTime((sEnd + Number(nextScene.startTime ?? sEnd)) * 0.5, 0.04, maxT);
      keyframes.push({
        file: `t${sNum}${sNum + 1}.png`,
        t: trT,
        role: 'transition',
        transitionId: tr?.id ?? `${sc.id}->${nextScene.id}`,
      });
    }
  }

  keyframes.sort((a, b) => a.t - b.t);
  return keyframes;
}

async function captureStripSeries(page, times, stripDir, outStripPath) {
  fs.mkdirSync(stripDir, { recursive: true });
  const framePaths = [];
  const labels = [];
  const records = [];

  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    const framePath = path.join(stripDir, `motion_${i}.png`);
    const { telemetry, stats } = await seekAndCapturePng(page, t, framePath, true);
    const hx = telemetry.heroX ?? telemetry.heroPosition?.[0] ?? 0;
    const hvx = telemetry.heroVelocityX ?? telemetry.heroVelocity ?? 0;
    framePaths.push(framePath);
    labels.push(`T=${t.toFixed(2)}S X=${hx.toFixed(2)} VX=${hvx.toFixed(2)}`);
    records.push({
      file: path.basename(framePath),
      time: t,
      heroX: hx,
      heroVelocityX: hvx,
      heroVelocity: telemetry.heroVelocity,
      stats,
    });
  }

  const res = buildMotionProofStrip(framePaths, labels, outStripPath);
  console.log(`[capture] Motion proof strip written: ${res.outPath} (${res.width}x${res.height})`);
  return records;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const outDir = path.resolve(PROJECT_ROOT, String(args.out || 'outputs/round-1'));
  const { aspect, width, height, quality } = resolveAspectAndSize(args.aspect, args.size, args.quality);
  const fps = Number.parseInt(String(args.fps || '30'), 10);
  const codec = String(args.codec || 'h264').toLowerCase();
  if (codec !== 'h264' && codec !== 'h265') {
    throw new Error(`Invalid --codec "${codec}". Expected h264 or h265.`);
  }
  const voiceoverPath = args.voiceover ? String(args.voiceover) : null;
  const tagSuffix = args.tag ? `_${String(args.tag)}` : '';

  const pngOnlyMode = Boolean(args['stills-only']);
  const hasExplicitMode = Boolean(
    args['stills-only'] || args.video || args.exploded || args.layers || args.audio || args['motion-strip']
  );
  const captureStills = !args['no-stills'] && (!hasExplicitMode || pngOnlyMode || Boolean(args.video));
  const captureExploded =
    !args['no-exploded'] && (!hasExplicitMode || pngOnlyMode || Boolean(args.exploded));
  const captureLayers =
    !args['no-layers'] && (!hasExplicitMode || pngOnlyMode || Boolean(args.layers));
  const captureMotionStrip =
    !args['no-motion-strip'] && (pngOnlyMode || Boolean(args['motion-strip']));
  const captureVideo = !pngOnlyMode && Boolean(args.video);
  const captureAudio = !pngOnlyMode && Boolean(args.audio || (args.video && !args['no-audio']));

  fs.mkdirSync(outDir, { recursive: true });
  const executablePath = findBrowserExecutable();
  console.log(`[capture] Using browser: ${executablePath}`);
  console.log(`[capture] Aspect: ${aspect} (${width}x${height})`);

  const viteServer = await createServer({
    root: PROJECT_ROOT,
    server: { host: '127.0.0.1', port: 0, strictPort: false },
    logLevel: 'silent',
  });
  await viteServer.listen();
  const baseUrl = viteServer.resolvedUrls?.local?.[0];
  if (!baseUrl) {
    await viteServer.close();
    throw new Error('Vite server failed to report a local URL.');
  }

  const queryParams = new URLSearchParams({
    aspect,
    capture: '1',
  });
  if (args.world) {
    queryParams.set('world', String(args.world));
  }
  const targetUrl = `${baseUrl}?${queryParams.toString()}`;
  console.log(`[capture] Serving ${targetUrl}`);

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'],
  });

  const errors = [];
  let page;

  try {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
    });
    page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`[console.error] ${msg.text()}`);
      }
    });
    page.on('pageerror', (err) => {
      errors.push(`[pageerror] ${err.message}`);
    });
    page.on('requestfailed', (req) => {
      errors.push(`[requestfailed] ${req.url()} (${req.failure()?.errorText || 'unknown'})`);
    });

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

    const readyStartMs = Date.now();
    let stageReady = false;
    while (Date.now() - readyStartMs < 30000) {
      stageReady = await page
        .evaluate(() => Boolean(window.__shadowStage && window.__shadowStage.ready === true))
        .catch(() => false);
      if (stageReady) break;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    if (!stageReady) {
      throw new Error('Timed out waiting for window.__shadowStage.ready === true');
    }

    const webglOk = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      if (!c) return false;
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      return Boolean(gl && !gl.isContextLost());
    });
    if (!webglOk) {
      throw new Error('WebGL context missing or lost on canvas.');
    }

    await page.evaluate(
      ({ w, h, preset }) => {
        const api = window.__shadowStage;
        if (typeof api.setAspectPreset === 'function') {
          api.setAspectPreset(preset);
        }
        api.setSize(w, h);
        api.setDebugMode('normal');
      },
      { w: width, h: height, preset: aspect }
    );

    const stageData = await page.evaluate(() => {
      const api = window.__shadowStage;
      const spec = api.worldSpec ?? (typeof api.getWorldSpec === 'function' ? api.getWorldSpec() : null);
      const telemetry = api.getTelemetry();
      return {
        worldId: api.worldId || spec?.id || telemetry.worldId || 'world',
        duration: api.duration || spec?.duration || telemetry.duration || 10,
        aspectPreset: api.aspectPreset || telemetry.aspectPreset || null,
        worldSpec: spec,
      };
    });

    const { worldId, duration, worldSpec } = stageData;
    const firstScene = worldSpec?.scenes?.[0];
    const defaultDiagTime = firstScene
      ? (Number(firstScene.startTime ?? 0) + Number(firstScene.endTime ?? duration)) * 0.5
      : duration * 0.25;
    const diagTime =
      args['diag-time'] !== undefined
        ? Number(args['diag-time'])
        : clampTime(defaultDiagTime, 0.1, Math.max(0.2, duration - 0.1));

    const videoName = args['video-name']
      ? String(args['video-name'])
      : args.tag
      ? `preview${tagSuffix}.mp4`
      : `${worldId}.mp4`;

    const meta = {
      worldId,
      aspect,
      engineAspectPreset: stageData.aspectPreset,
      quality,
      codec,
      size: `${width}x${height}`,
      fps,
      duration,
      sceneCount: worldSpec?.scenes?.length ?? 0,
      keyframes: [],
      motionStrip: [],
      gallopStrip: [],
      video: null,
    };

    if (captureStills) {
      const keyframes = computeDynamicKeyframes(worldSpec, duration);
      console.log(`[capture] Capturing ${keyframes.length} dynamic keyframe stills...`);
      for (const kf of keyframes) {
        const outPath = path.join(outDir, kf.file);
        const { telemetry, stats } = await seekAndCapturePng(page, kf.t, outPath, true);
        meta.keyframes.push({
          file: kf.file,
          time: Number(kf.t.toFixed(3)),
          role: kf.role,
          sceneId: telemetry.activeSceneId || kf.sceneId || null,
          transitionId: telemetry.activeTransitionId || kf.transitionId || null,
          heroX: telemetry.heroX ?? telemetry.heroPosition?.[0] ?? 0,
          heroVelocityX: telemetry.heroVelocityX ?? telemetry.heroVelocity ?? 0,
          stats,
        });
      }
      // Write preliminary capture-meta so contact-sheet & measure can inspect keyframe roles
      fs.writeFileSync(path.join(outDir, 'capture-meta.json'), JSON.stringify(meta, null, 2));

      const sbName = args['storyboard-name']
        ? String(args['storyboard-name'])
        : `storyboard${tagSuffix}.png`;
      const sb = buildStoryboard(outDir, path.join(outDir, sbName));
      console.log(`[capture] Storyboard written: ${sb.outPath} (${sb.width}x${sb.height})`);
    }

    if (captureMotionStrip) {
      const stripTimes = args['strip-times']
        ? String(args['strip-times'])
            .split(',')
            .map((v) => Number.parseFloat(v.trim()))
            .filter(Number.isFinite)
        : [0.0, 0.22, 0.44, 0.66].map((t) => clampTime(t, 0, Math.max(0.05, duration - 0.05)));
      console.log(`[capture] Capturing ${stripTimes.length}-frame motion proof strip (${stripTimes.map((t) => t.toFixed(2)).join(', ')}s)...`);
      meta.motionStrip = await captureStripSeries(
        page,
        stripTimes,
        path.join(outDir, 'motion_strip'),
        path.join(outDir, `motion_proof_strip${tagSuffix}.png`)
      );

      if (args['gallop-strip']) {
        const gallopTimes = String(args['gallop-strip'])
          .split(',')
          .map((v) => Number.parseFloat(v.trim()))
          .filter(Number.isFinite);
        if (gallopTimes.length >= 2) {
          console.log(`[capture] Capturing secondary motion proof strip (${gallopTimes.join(', ')}s)...`);
          meta.gallopStrip = await captureStripSeries(
            page,
            gallopTimes,
            path.join(outDir, 'gallop_strip'),
            path.join(outDir, `gallop_proof_strip${tagSuffix}.png`)
          );
        }
      }
    }

    if (captureExploded) {
      console.log('[capture] Capturing exploded side-angle 3D stage view...');
      await page.evaluate(() => window.__shadowStage.setDebugMode('exploded'));
      await seekAndCapturePng(
        page,
        Math.min(duration - 0.1, diagTime),
        path.join(outDir, `exploded${tagSuffix}.png`),
        true
      );
      await page.evaluate(() => window.__shadowStage.setDebugMode('normal'));
    }

    if (captureLayers) {
      const planeCount = await page.evaluate(() => {
        const pops = window.__shadowStage?.getTelemetry()?.planePopulations;
        return pops && 'P00_SKY_DOME' in pops ? 15 : 9;
      });
      console.log(`[capture] Capturing ${planeCount} isolated depth layers...`);
      const layersDir = path.join(outDir, 'layers');
      fs.mkdirSync(layersDir, { recursive: true });
      const sampleTime = Math.min(duration - 0.1, diagTime);
      for (let i = 0; i < planeCount; i++) {
        await page.evaluate((idx) => window.__shadowStage.setDebugMode(`layer:${idx}`), i);
        await seekAndCapturePng(
          page,
          sampleTime,
          path.join(layersDir, `layer_${i}.png`),
          false
        );
      }
      await page.evaluate(() => window.__shadowStage.setDebugMode('normal'));
      const sheetName = planeCount > 9 ? `layers_5x3${tagSuffix}.png` : `layers_3x3${tagSuffix}.png`;
      const sheet = buildLayersSheet(layersDir, path.join(outDir, sheetName));
      console.log(`[capture] Layer anatomy sheet written: ${sheet.outPath} (${sheet.width}x${sheet.height})`);
    }

    let mp4Path = null;
    if (captureVideo) {
      const videoRes = await renderDeterministicVideo(page, {
        outDir,
        worldId,
        width,
        height,
        fps,
        withAudio: captureAudio,
        videoName,
        codec,
        voiceoverPath,
      });
      mp4Path = videoRes.finalMp4;
      meta.video = videoRes.verified;
    } else if (captureAudio) {
      console.log('[capture] Rendering standalone normalized WAV audio...');
      const audioPayload = await page.evaluate(async () => {
        return await window.__shadowStage.renderAudio(48000);
      });
      const rawWavPath = path.join(outDir, 'audio_raw.wav');
      const normWavPath = path.join(outDir, 'audio.wav');
      fs.writeFileSync(rawWavPath, Buffer.from(audioPayload.wavBase64, 'base64'));
      normalizeWavLoudnorm(rawWavPath, normWavPath);
    }

    if (errors.length > 0) {
      throw new Error(`Runtime browser errors encountered:\n${errors.join('\n')}`);
    }

    fs.writeFileSync(path.join(outDir, 'capture-meta.json'), JSON.stringify(meta, null, 2));

    const metrics = measureDirectory(outDir, { video: mp4Path });
    const metricsPath = path.join(outDir, `metrics${tagSuffix}.json`);
    fs.writeFileSync(metricsPath, JSON.stringify(metrics, null, 2));
    console.log(`[capture] Metrics summary: ${metrics.overall}`);
    for (const [k, v] of Object.entries(metrics.checks)) {
      console.log(`[capture]   [${v.status}] ${k}: ${v.detail}`);
    }
    if (metrics.overall === 'FAIL') {
      throw new Error('Measurement checks failed.');
    }
  } catch (err) {
    if (errors.length > 0) {
      console.error(`[capture] Browser console/page errors:\n${errors.join('\n')}`);
    }
    throw err;
  } finally {
    await browser.close().catch(() => {});
    await viteServer.close().catch(() => {});
  }
}

main().catch((err) => {
  console.error(`[capture] ERROR: ${err.stack || err.message}`);
  process.exit(1);
});
