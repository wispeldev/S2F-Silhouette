import { createRng, hashString } from '../core/rng';
import type {
  AudioCueEvent,
  RenderedAudioPayload,
  WorldSceneSpec,
  WorldSpec,
} from '../core/types';

type BaseAudioCtx = AudioContext | OfflineAudioContext;

interface AudioBus {
  ctx: BaseAudioCtx;
  master: GainNode;
  dryBus: GainNode;
  wetBus: GainNode;
  rng: () => number;
  sampleRate: number;
  pluckCache: Map<string, AudioBuffer>;
  noiseBuffer: AudioBuffer;
  irBuffer: AudioBuffer;
}

const DEFAULT_SAMPLE_RATE = 48000;

/**
 * Clamp helper for audio parameters and PCM encoding.
 */
function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Converts a MIDI note number to frequency in Hz (A4 = 440 Hz).
 */
function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Creates a deterministic stereo convolution impulse response simulating
 * a grand stone valley / wooden amphitheater hall.
 */
function createHallImpulseBuffer(
  ctx: BaseAudioCtx,
  durationSec: number,
  rng: () => number
): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sr * durationSec));
  const buffer = ctx.createBuffer(2, length, sr);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  // Subtle early reflections + exponential warm tail
  const earlyTaps = [0.014, 0.029, 0.047, 0.071, 0.098];
  let lpL = 0;
  let lpR = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sr;
    const env = Math.exp(-t * 2.6) * Math.min(1, t / 0.012);
    const nL = rng() * 2 - 1;
    const nR = rng() * 2 - 1;
    // Gentle single-pole lowpass darkening over time
    const alpha = 0.22 * Math.exp(-t * 0.7) + 0.06;
    lpL += alpha * (nL - lpL);
    lpR += alpha * (nR - lpR);
    left[i] = lpL * env * 0.55;
    right[i] = lpR * env * 0.55;
  }

  for (let k = 0; k < earlyTaps.length; k++) {
    const idx = Math.floor(earlyTaps[k] * sr);
    if (idx < length) {
      const amp = 0.28 * Math.pow(0.75, k);
      left[idx] += amp * (k % 2 === 0 ? 1 : 0.7);
      right[idx] += amp * (k % 2 === 1 ? 1 : 0.7);
    }
  }

  return buffer;
}

/**
 * Creates a seamless, deterministic 6-second pink-weighted noise buffer.
 */
function createSeamlessNoiseBuffer(
  ctx: BaseAudioCtx,
  durationSec: number,
  rng: () => number
): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sr * durationSec));
  const buffer = ctx.createBuffer(2, length, sr);
  const fadeSamples = Math.min(Math.floor(sr * 0.35), Math.floor(length / 4));

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    for (let i = 0; i < length; i++) {
      const white = rng() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      data[i] = clamp(pink, -1, 1);
    }

    // Equal-power crossfade at loop boundaries
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const head = data[i];
      const tail = data[length - fadeSamples + i];
      const angle = t * Math.PI * 0.5;
      data[i] = head * Math.sin(angle) + tail * Math.cos(angle);
    }
  }

  return buffer;
}

/**
 * Generates a Karplus-Strong plucked string AudioBuffer (harp / koto hybrid)
 * using deterministic excitation and fractional delay tuning.
 */
function synthesizePluckBuffer(
  ctx: BaseAudioCtx,
  freq: number,
  durationSec: number,
  brightness: number,
  rng: () => number
): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sr * durationSec));
  const buffer = ctx.createBuffer(1, length, sr);
  const out = buffer.getChannelData(0);

  const periodFloat = clamp(sr / Math.max(40, freq), 4, sr / 20);
  const delayInt = Math.floor(periodFloat);
  const frac = periodFloat - delayInt;
  const ring = new Float32Array(delayInt + 2);

  // Filtered burst excitation (warm wood pluck, not harsh white click)
  let excLp = 0;
  const excAlpha = clamp(0.18 + brightness * 0.45, 0.15, 0.72);
  for (let i = 0; i < ring.length; i++) {
    const raw = rng() * 2 - 1;
    excLp += excAlpha * (raw - excLp);
    const window = Math.sin((i / ring.length) * Math.PI);
    ring[i] = excLp * (0.35 + 0.65 * window);
  }

  const damping = clamp(0.9935 + brightness * 0.0035, 0.99, 0.9975);
  let writeIdx = 0;
  let prevSample = 0;
  let bodyFilter = 0;

  for (let n = 0; n < length; n++) {
    const readA = (writeIdx + 1) % ring.length;
    const readB = (writeIdx + 2) % ring.length;
    const delayed = ring[readA] * (1 - frac) + ring[readB] * frac;
    const averaged = 0.5 * (delayed + prevSample) * damping;
    prevSample = delayed;

    ring[writeIdx] = averaged;
    writeIdx = (writeIdx + 1) % ring.length;

    // Gentle body resonance lowpass + smooth tail fade
    bodyFilter += 0.36 * (averaged - bodyFilter);
    const tailEnv = n > length - sr * 0.15 ? (length - n) / (sr * 0.15) : 1;
    out[n] = clamp(bodyFilter * tailEnv * 1.4, -1, 1);
  }

  return buffer;
}

/**
 * Creates a StereoPannerNode if supported, or falls back to a neutral GainNode.
 */
function createPanNode(ctx: BaseAudioCtx, pan: number): AudioNode {
  if (typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    return p;
  }
  return ctx.createGain();
}

/**
 * Builds the shared audio bus (master compressor, reverb send, noise & IR buffers).
 */
function createAudioBus(ctx: BaseAudioCtx, seedKey: string): AudioBus {
  const rng = createRng(hashString(`shadow-audio:${seedKey}`));
  const master = ctx.createGain();
  master.gain.value = 0.88;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.knee.value = 14;
  compressor.ratio.value = 3.2;
  compressor.attack.value = 0.008;
  compressor.release.value = 0.22;

  const dryBus = ctx.createGain();
  dryBus.gain.value = 0.92;

  const wetBus = ctx.createGain();
  wetBus.gain.value = 0.34;

  const irBuffer = createHallImpulseBuffer(ctx, 2.35, rng);
  const convolver = ctx.createConvolver();
  convolver.buffer = irBuffer;

  const wetFilter = ctx.createBiquadFilter();
  wetFilter.type = 'lowpass';
  wetFilter.frequency.value = 3600;

  dryBus.connect(master);
  wetBus.connect(convolver);
  convolver.connect(wetFilter);
  wetFilter.connect(master);

  master.connect(compressor);
  compressor.connect(ctx.destination);

  const noiseBuffer = createSeamlessNoiseBuffer(ctx, 6.0, rng);

  return {
    ctx,
    master,
    dryBus,
    wetBus,
    rng,
    sampleRate: ctx.sampleRate,
    pluckCache: new Map<string, AudioBuffer>(),
    noiseBuffer,
    irBuffer,
  };
}

/**
 * Returns mood-specific acoustic parameters for wind, drone harmony, and modal scale.
 */
function getMoodProfile(mood: WorldSceneSpec['ambientMood'] | undefined, isDesert: boolean) {
  switch (mood) {
    case 'steppe-dusk':
      return {
        windFreq: 340,
        windQ: 1.45,
        windGain: 0.14,
        droneRootMidi: 38, // D2
        scale: [62, 63, 67, 69, 70, 74, 75, 79], // D Kurdi steppe dusk
        brightness: 0.54,
        steppe: true,
        davulDensity: 0.35,
      };
    case 'canyon-ambush':
      return {
        windFreq: 265,
        windQ: 1.85,
        windGain: 0.16,
        droneRootMidi: 38, // D2
        scale: [62, 63, 66, 67, 69, 71, 74, 75], // D Hicaz / Nikriz tension
        brightness: 0.62,
        steppe: true,
        davulDensity: 0.75,
      };
    case 'night-siege':
      return {
        windFreq: 420,
        windQ: 1.55,
        windGain: 0.17,
        droneRootMidi: 36, // C2 dark shift
        scale: [60, 62, 63, 66, 67, 68, 72, 74], // Dark siege tension
        brightness: 0.68,
        steppe: true,
        davulDensity: 1.0,
      };
    case 'otuken-dawn':
      return {
        windFreq: 490,
        windQ: 1.15,
        windGain: 0.13,
        droneRootMidi: 38, // D2 heroic resolution
        scale: [62, 64, 65, 69, 71, 74, 76, 81], // D Huseyni / Dorian dawn
        brightness: 0.78,
        steppe: true,
        davulDensity: 0.55,
      };
    case 'deep-space':
      return {
        windFreq: 185,
        windQ: 0.95,
        windGain: 0.09,
        droneRootMidi: 33, // A1 cosmic sub drone
        scale: [57, 59, 64, 67, 69, 71, 76], // Space suspended Dorian
        brightness: 0.48,
        steppe: false,
        davulDensity: 0,
      };
    case 'noir-rain':
      return {
        windFreq: 1250,
        windQ: 0.72,
        windGain: 0.15,
        droneRootMidi: 34, // Bb1 moody noir bass
        scale: [58, 61, 63, 65, 68, 70, 72], // Bb minor
        brightness: 0.44,
        steppe: false,
        davulDensity: 0,
      };
    case 'ocean-abyss':
      return {
        windFreq: 195,
        windQ: 2.2,
        windGain: 0.14,
        droneRootMidi: 31, // G1 deep current
        scale: [55, 57, 58, 62, 65, 67, 70], // Deep G Phrygian/Dorian
        brightness: 0.36,
        steppe: false,
        davulDensity: 0,
      };
    case 'deep-gorge':
      return {
        windFreq: 240,
        windQ: 1.8,
        windGain: 0.16,
        droneRootMidi: 36, // C2
        scale: [60, 62, 63, 67, 68, 72, 74], // C minor / Dorian moody
        brightness: 0.42,
        steppe: false,
        davulDensity: 0,
      };
    case 'clockwork-hall':
      return {
        windFreq: 310,
        windQ: 2.4,
        windGain: 0.11,
        droneRootMidi: 33, // A1
        scale: [57, 60, 62, 64, 67, 69, 71], // A minor pentatonic/Dorian
        brightness: 0.56,
        steppe: false,
        davulDensity: 0,
      };
    case 'celestial-dawn':
      return {
        windFreq: 480,
        windQ: 1.1,
        windGain: 0.13,
        droneRootMidi: 38, // D2
        scale: [62, 64, 66, 69, 71, 74, 76, 78], // D Lydian / major warmth
        brightness: 0.78,
        steppe: false,
        davulDensity: 0,
      };
    case 'desert-dusk':
      return {
        windFreq: 390,
        windQ: 1.5,
        windGain: 0.15,
        droneRootMidi: 38, // D2
        scale: [62, 63, 66, 67, 69, 70, 74, 75], // D Hijaz / double harmonic
        brightness: 0.62,
        steppe: false,
        davulDensity: 0,
      };
    case 'twilight-wind':
    default:
      return isDesert
        ? {
            windFreq: 370,
            windQ: 1.4,
            windGain: 0.14,
            droneRootMidi: 38,
            scale: [62, 63, 66, 67, 69, 70, 74],
            brightness: 0.58,
            steppe: false,
            davulDensity: 0,
          }
        : {
            windFreq: 330,
            windQ: 1.3,
            windGain: 0.13,
            droneRootMidi: 38, // D2
            scale: [62, 64, 65, 69, 71, 74, 76], // D Dorian
            brightness: 0.52,
            steppe: false,
            davulDensity: 0,
          };
  }
}

/**
 * Schedules the continuous atmospheric wind & valley ambience bed over [0, duration].
 */
function scheduleAmbienceBed(bus: AudioBus, world: WorldSpec, startOffset = 0): AudioNode[] {
  const { ctx, noiseBuffer, dryBus, wetBus } = bus;
  const isDesert = world.scenes.some((s) => s.ambientMood === 'desert-dusk');
  const duration = world.duration;
  const nodes: AudioNode[] = [];

  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 320;
  bp.Q.value = 1.4;

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1400;

  const lfo = ctx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = 0.11;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 120;
  lfo.connect(lfoGain);
  lfoGain.connect(bp.frequency);

  const amp = ctx.createGain();
  const safeStart = Math.max(0, startOffset);
  amp.gain.setValueAtTime(0.001, safeStart);
  bp.frequency.setValueAtTime(320, safeStart);
  bp.Q.setValueAtTime(1.4, safeStart);

  const wetSend = ctx.createGain();
  wetSend.gain.value = 0.28;

  src.connect(bp);
  bp.connect(lp);
  lp.connect(amp);
  amp.connect(dryBus);
  amp.connect(wetSend);
  wetSend.connect(wetBus);

  const scenes = world.scenes;
  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    const prof = getMoodProfile(sc.ambientMood, isDesert);
    const t0 = startOffset + sc.startTime;
    const t1 = startOffset + sc.endTime;
    if (t1 <= safeStart) continue;
    const clampedT0 = Math.max(safeStart, t0);
    const fadeIn = Math.min(1.2, Math.max(0.05, (t1 - clampedT0) * 0.25));

    bp.frequency.linearRampToValueAtTime(prof.windFreq, clampedT0 + fadeIn);
    bp.Q.linearRampToValueAtTime(prof.windQ, clampedT0 + fadeIn);
    amp.gain.linearRampToValueAtTime(prof.windGain, clampedT0 + fadeIn);
  }

  const endTime = Math.max(safeStart + 0.1, startOffset + duration);
  const fadeOutStart = Math.max(safeStart, endTime - 0.8);
  amp.gain.setValueAtTime(0.11, fadeOutStart);
  amp.gain.linearRampToValueAtTime(0.0001, endTime);

  src.start(safeStart);
  src.stop(endTime + 0.05);
  lfo.start(safeStart);
  lfo.stop(endTime + 0.05);

  nodes.push(src, lfo, bp, lp, amp, wetSend);
  return nodes;
}

/**
 * Schedules the deep bowed cello / warm drone pad beneath each scene.
 */
function scheduleDronePad(bus: AudioBus, world: WorldSpec, startOffset = 0): AudioNode[] {
  const { ctx, dryBus, wetBus } = bus;
  const isDesert = world.scenes.some((s) => s.ambientMood === 'desert-dusk');
  const duration = world.duration;
  const safeStart = Math.max(0, startOffset);
  const endTime = Math.max(safeStart + 0.1, startOffset + duration);
  const nodes: AudioNode[] = [];

  const rootOsc = ctx.createOscillator();
  rootOsc.type = 'sawtooth';
  const fifthOsc = ctx.createOscillator();
  fifthOsc.type = 'triangle';
  const subOsc = ctx.createOscillator();
  subOsc.type = 'sine';

  const droneFilter = ctx.createBiquadFilter();
  droneFilter.type = 'lowpass';
  droneFilter.frequency.setValueAtTime(340, safeStart);
  droneFilter.Q.value = 1.1;

  const filterLfo = ctx.createOscillator();
  filterLfo.type = 'sine';
  filterLfo.frequency.value = 0.16;
  const filterLfoGain = ctx.createGain();
  filterLfoGain.gain.value = 85;
  filterLfo.connect(filterLfoGain);
  filterLfoGain.connect(droneFilter.frequency);

  const rootGain = ctx.createGain();
  rootGain.gain.value = 0.085;
  const fifthGain = ctx.createGain();
  fifthGain.gain.value = 0.055;
  const subGain = ctx.createGain();
  subGain.gain.value = 0.07;

  const envGain = ctx.createGain();
  envGain.gain.setValueAtTime(0.0001, safeStart);

  const wetSend = ctx.createGain();
  wetSend.gain.value = 0.48;

  rootOsc.connect(rootGain);
  fifthOsc.connect(fifthGain);
  subOsc.connect(subGain);

  rootGain.connect(droneFilter);
  fifthGain.connect(droneFilter);
  subGain.connect(droneFilter);

  droneFilter.connect(envGain);
  envGain.connect(dryBus);
  envGain.connect(wetSend);
  wetSend.connect(wetBus);

  let initialized = false;
  for (let i = 0; i < world.scenes.length; i++) {
    const sc = world.scenes[i];
    if (startOffset + sc.endTime <= safeStart) continue;
    const prof = getMoodProfile(sc.ambientMood, isDesert);
    const fRoot = midiToFreq(prof.droneRootMidi);
    const fFifth = midiToFreq(prof.droneRootMidi + 7);
    const fSub = fRoot * 0.5;
    const t0 = Math.max(safeStart, startOffset + sc.startTime);
    const glide = !initialized ? 0.02 : 0.85;

    if (!initialized) {
      rootOsc.frequency.setValueAtTime(fRoot, t0);
      fifthOsc.frequency.setValueAtTime(fFifth, t0);
      subOsc.frequency.setValueAtTime(fSub, t0);
      envGain.gain.linearRampToValueAtTime(0.75, t0 + 1.2);
      initialized = true;
    } else {
      rootOsc.frequency.exponentialRampToValueAtTime(fRoot, t0 + glide);
      fifthOsc.frequency.exponentialRampToValueAtTime(fFifth, t0 + glide);
      subOsc.frequency.exponentialRampToValueAtTime(fSub, t0 + glide);
    }

    const filterTarget =
      sc.ambientMood === 'celestial-dawn' || sc.ambientMood === 'otuken-dawn'
        ? 540
        : sc.ambientMood === 'deep-gorge' || sc.ambientMood === 'night-siege'
        ? 260
        : 360;
    droneFilter.frequency.linearRampToValueAtTime(filterTarget, t0 + 1.2);
  }

  envGain.gain.setValueAtTime(0.75, Math.max(safeStart, endTime - 1.5));
  envGain.gain.exponentialRampToValueAtTime(0.0001, endTime);

  rootOsc.start(safeStart);
  fifthOsc.start(safeStart);
  subOsc.start(safeStart);
  filterLfo.start(safeStart);

  rootOsc.stop(endTime + 0.05);
  fifthOsc.stop(endTime + 0.05);
  subOsc.stop(endTime + 0.05);
  filterLfo.stop(endTime + 0.05);

  nodes.push(rootOsc, fifthOsc, subOsc, filterLfo, droneFilter, envGain, wetSend);
  return nodes;
}

/**
 * Schedules a single Karplus-Strong plucked note.
 */
function schedulePluckNote(
  bus: AudioBus,
  when: number,
  midi: number,
  gainAmount: number,
  pan: number,
  brightness: number
): void {
  const { ctx, dryBus, wetBus, pluckCache, rng } = bus;
  const freq = midiToFreq(midi);
  const key = `${Math.round(freq * 10)}:${Math.round(brightness * 10)}`;
  let buffer = pluckCache.get(key);
  if (!buffer) {
    buffer = synthesizePluckBuffer(ctx, freq, 2.4, brightness, rng);
    pluckCache.set(key, buffer);
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(clamp(gainAmount, 0.01, 0.5), when);

  const panNode = createPanNode(ctx, pan);
  const wetSend = ctx.createGain();
  wetSend.gain.value = 0.52;

  src.connect(gain);
  gain.connect(panNode);
  panNode.connect(dryBus);
  panNode.connect(wetSend);
  wetSend.connect(wetBus);

  src.start(when);
  src.stop(when + buffer.duration);
}

/**
 * Synthesizes a dual-string Kopuz / Dombra pluck with wooden soundboard resonance.
 */
function scheduleKopuzPluck(
  bus: AudioBus,
  when: number,
  melodyMidi: number,
  droneMidi: number,
  gainAmount: number,
  pan: number,
  brightness: number
): void {
  const { ctx, dryBus, wetBus, pluckCache, rng } = bus;
  const playString = (midi: number, gAmt: number, delaySec: number, panShift: number) => {
    const freq = midiToFreq(midi);
    const key = `k:${Math.round(freq * 10)}:${Math.round(brightness * 10)}`;
    let buffer = pluckCache.get(key);
    if (!buffer) {
      buffer = synthesizePluckBuffer(ctx, freq, 2.0, brightness, rng);
      pluckCache.set(key, buffer);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    // Dual-peak wooden soundboard resonance (kopuz body)
    const bodyLow = ctx.createBiquadFilter();
    bodyLow.type = 'peaking';
    bodyLow.frequency.value = 220;
    bodyLow.Q.value = 2.0;
    bodyLow.gain.value = 4.5;

    const bodyMid = ctx.createBiquadFilter();
    bodyMid.type = 'peaking';
    bodyMid.frequency.value = 480;
    bodyMid.Q.value = 1.6;
    bodyMid.gain.value = 3.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(clamp(gAmt, 0.01, 0.5), when + delaySec);

    const panNode = createPanNode(ctx, clamp(pan + panShift, -1, 1));
    const wetSend = ctx.createGain();
    wetSend.gain.value = 0.42;

    src.connect(bodyLow);
    bodyLow.connect(bodyMid);
    bodyMid.connect(gain);
    gain.connect(panNode);
    panNode.connect(dryBus);
    panNode.connect(wetSend);
    wetSend.connect(wetBus);

    src.start(when + delaySec);
    src.stop(when + delaySec + buffer.duration);
  };

  playString(melodyMidi, gainAmount, 0, 0);
  playString(droneMidi, gainAmount * 0.62, 0.014, 0.08);
}

/**
 * Synthesizes a two-headed Turkish war Davul hit (heavy tokmak mallet boom or citpit rim slap).
 */
function scheduleDavulHit(
  bus: AudioBus,
  when: number,
  style: 'tokmak' | 'citpit',
  intensity: number,
  pan = 0
): void {
  const { ctx, dryBus, wetBus, noiseBuffer } = bus;
  const amp = clamp(intensity, 0.05, 1.0);
  const panNode = createPanNode(ctx, pan);
  const wetSend = ctx.createGain();
  wetSend.gain.value = style === 'tokmak' ? 0.38 : 0.28;
  panNode.connect(dryBus);
  panNode.connect(wetSend);
  wetSend.connect(wetBus);

  if (style === 'tokmak') {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(76, when);
    osc.frequency.exponentialRampToValueAtTime(38, when + 0.24);

    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(128, when);
    bodyOsc.frequency.exponentialRampToValueAtTime(64, when + 0.14);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.36 * amp, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.48);

    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0001, when);
    bg.gain.linearRampToValueAtTime(0.16 * amp, when + 0.005);
    bg.gain.exponentialRampToValueAtTime(0.0001, when + 0.18);

    osc.connect(g);
    bodyOsc.connect(bg);
    g.connect(panNode);
    bg.connect(panNode);
    osc.start(when);
    bodyOsc.start(when);
    osc.stop(when + 0.52);
    bodyOsc.stop(when + 0.22);
  } else {
    const slap = ctx.createBufferSource();
    slap.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2150, when);
    bp.Q.value = 1.9;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.22 * amp, when + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);

    slap.connect(bp);
    bp.connect(g);
    g.connect(panNode);
    slap.start(when, (when * 0.59) % 3.8, 0.11);
  }
}

/**
 * Schedules sparse modal harp/koto motifs or Turkish steppe kopuz & war davul ostinato.
 */
function scheduleModalScore(bus: AudioBus, world: WorldSpec, startOffset = 0): void {
  const isDesert = world.scenes.some((s) => s.ambientMood === 'desert-dusk');
  const isSteppe = world.scenes.some(
    (s) =>
      s.ambientMood === 'steppe-dusk' ||
      s.ambientMood === 'canyon-ambush' ||
      s.ambientMood === 'night-siege' ||
      s.ambientMood === 'otuken-dawn'
  );
  const patternIndices = isSteppe ? [0, 3, 2, 4, 5, 3, 1, 0] : [0, 2, 4, 3, 5, 4, 2, 1];

  for (let sIdx = 0; sIdx < world.scenes.length; sIdx++) {
    const sc = world.scenes[sIdx];
    const prof = getMoodProfile(sc.ambientMood, isDesert);
    const scale = prof.scale;
    const stepDur = isSteppe
      ? sc.ambientMood === 'night-siege'
        ? 0.42
        : 0.54
      : sc.ambientMood === 'clockwork-hall'
      ? 0.65
      : 0.82;

    let noteIndex = sIdx * 2;
    for (let t = sc.startTime + 0.25; t < sc.endTime - 0.35; t += stepDur) {
      const gate = bus.rng();
      if (gate < (isSteppe ? 0.14 : 0.22)) {
        noteIndex++;
        continue;
      }

      const scaleDeg = patternIndices[noteIndex % patternIndices.length] % scale.length;
      const octaveShift = gate > 0.84 ? 12 : 0;
      const midi = scale[scaleDeg] + octaveShift;
      const pan = Math.sin(noteIndex * 0.9) * 0.32;
      const vel = (isSteppe ? 0.16 : 0.14) + bus.rng() * 0.07;

      if (isSteppe || prof.steppe) {
        const droneMidi = prof.droneRootMidi + 12 + (noteIndex % 4 === 0 ? 0 : 7);
        scheduleKopuzPluck(bus, startOffset + t, midi, droneMidi, vel, pan, prof.brightness);
        // Quick steppe grace strum on accented beats
        if (noteIndex % 3 === 0 && t + 0.16 < sc.endTime - 0.2) {
          scheduleKopuzPluck(
            bus,
            startOffset + t + 0.16,
            scale[(scaleDeg + 1) % scale.length],
            droneMidi,
            vel * 0.72,
            -pan * 0.6,
            prof.brightness
          );
        }
      } else {
        schedulePluckNote(bus, startOffset + t, midi, vel, pan, prof.brightness);
      }

      if (!isSteppe && sIdx === world.scenes.length - 1 && noteIndex % 2 === 0) {
        scheduleCrystallineChime(
          bus,
          startOffset + t + 0.04,
          midiToFreq(midi + 12),
          0.07,
          -pan * 0.8
        );
      }

      noteIndex++;
    }

    // Driving Aksak (9/8 feel) war davul pulse for steppe battle scenes
    if (isSteppe && prof.davulDensity > 0) {
      const barDur = 1.62; // 9/8 at ~333 BPM eighth-note pulse
      const hits = [
        { off: 0.0, kind: 'tokmak' as const, amp: 0.88, pan: -0.06 },
        { off: 0.36, kind: 'citpit' as const, amp: 0.56, pan: 0.14 },
        { off: 0.72, kind: 'tokmak' as const, amp: 0.68, pan: -0.08 },
        { off: 1.08, kind: 'citpit' as const, amp: 0.62, pan: 0.16 },
        { off: 1.32, kind: 'tokmak' as const, amp: 0.74, pan: 0.02 },
      ];
      for (let bar = sc.startTime + 0.08; bar < sc.endTime - 0.25; bar += barDur) {
        for (const h of hits) {
          if (h.kind === 'citpit' && prof.davulDensity < 0.5) continue;
          const when = startOffset + bar + h.off;
          if (when < startOffset + sc.endTime - 0.1) {
            scheduleDavulHit(bus, when, h.kind, h.amp * (0.45 + prof.davulDensity * 0.55), h.pan);
          }
        }
      }
    }
  }
}

/**
 * Synthesizes an additive crystalline bell/observatory chime at `when`.
 */
function scheduleCrystallineChime(
  bus: AudioBus,
  when: number,
  baseFreq: number,
  intensity: number,
  pan = 0
): void {
  const { ctx, dryBus, wetBus } = bus;
  const partials = [
    { ratio: 1.0, amp: 0.45, decay: 2.6 },
    { ratio: 2.0, amp: 0.26, decay: 1.9 },
    { ratio: 2.756, amp: 0.18, decay: 1.45 },
    { ratio: 4.07, amp: 0.11, decay: 0.95 },
  ];

  const panNode = createPanNode(ctx, pan);
  const wetSend = ctx.createGain();
  wetSend.gain.value = 0.72;
  panNode.connect(dryBus);
  panNode.connect(wetSend);
  wetSend.connect(wetBus);

  for (const p of partials) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(clamp(baseFreq * p.ratio, 80, 9500), when);

    const g = ctx.createGain();
    const peak = clamp(intensity * p.amp, 0.001, 0.35);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, when + p.decay);

    osc.connect(g);
    g.connect(panNode);
    osc.start(when);
    osc.stop(when + p.decay + 0.05);
  }
}

/**
 * Triggers a single procedural foley AudioCueEvent at absolute audio context time `when`.
 */
export function triggerAudioCue(
  bus: AudioBus,
  cue: AudioCueEvent,
  when: number
): void {
  const { ctx, dryBus, wetBus, noiseBuffer } = bus;
  const intensity = clamp(cue.intensity ?? 0.6, 0.05, 1.0);
  const pan = clamp(cue.pan ?? 0, -1, 1);
  const pitch = clamp(cue.pitch ?? 1.0, 0.5, 2.0);
  const panNode = createPanNode(ctx, pan);
  const wetSend = ctx.createGain();
  wetSend.gain.value = 0.24;

  panNode.connect(dryBus);
  panNode.connect(wetSend);
  wetSend.connect(wetBus);

  switch (cue.kind) {
    case 'footstep': {
      // Soft gravel/timber thud + short high grit burst
      const thud = ctx.createOscillator();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(115 * pitch, when);
      thud.frequency.exponentialRampToValueAtTime(48 * pitch, when + 0.075);

      const thudGain = ctx.createGain();
      thudGain.gain.setValueAtTime(0.0001, when);
      thudGain.gain.linearRampToValueAtTime(0.11 * intensity, when + 0.006);
      thudGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);

      thud.connect(thudGain);
      thudGain.connect(panNode);
      thud.start(when);
      thud.stop(when + 0.11);

      const grit = ctx.createBufferSource();
      grit.buffer = noiseBuffer;
      const gritBp = ctx.createBiquadFilter();
      gritBp.type = 'bandpass';
      gritBp.frequency.setValueAtTime(1950 * pitch, when);
      gritBp.Q.value = 1.6;

      const gritGain = ctx.createGain();
      gritGain.gain.setValueAtTime(0.0001, when);
      gritGain.gain.linearRampToValueAtTime(0.07 * intensity, when + 0.008);
      gritGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.085);

      grit.connect(gritBp);
      gritBp.connect(gritGain);
      gritGain.connect(panNode);
      grit.start(when, (cue.time * 0.73) % 4.0, 0.1);
      break;
    }

    case 'bridge-creak': {
      const creak = ctx.createOscillator();
      creak.type = 'sawtooth';
      creak.frequency.setValueAtTime(145 * pitch, when);
      creak.frequency.linearRampToValueAtTime(192 * pitch, when + 0.18);
      creak.frequency.linearRampToValueAtTime(128 * pitch, when + 0.42);

      const woodBp = ctx.createBiquadFilter();
      woodBp.type = 'bandpass';
      woodBp.frequency.value = 420 * pitch;
      woodBp.Q.value = 5.5;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.linearRampToValueAtTime(0.09 * intensity, when + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.48);

      creak.connect(woodBp);
      woodBp.connect(gain);
      gain.connect(panNode);
      creak.start(when);
      creak.stop(when + 0.52);
      break;
    }

    case 'transition-whoosh': {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.25;
      bp.frequency.setValueAtTime(170, when);
      bp.frequency.exponentialRampToValueAtTime(1180 * pitch, when + 0.48);
      bp.frequency.exponentialRampToValueAtTime(210, when + 1.15);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(0.22 * intensity, when + 0.45);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 1.2);

      wetSend.gain.value = 0.5;
      src.connect(bp);
      bp.connect(g);
      g.connect(panNode);
      src.start(when, (cue.time * 0.41) % 3.5, 1.25);
      break;
    }

    case 'bell-toll': {
      const fundamental = 146.83 * pitch; // D3 deep bronze clockwork bell
      const partials = [
        { r: 0.5, a: 0.35, d: 3.4 },
        { r: 1.0, a: 0.48, d: 3.0 },
        { r: 1.183, a: 0.25, d: 2.3 },
        { r: 1.5, a: 0.2, d: 1.9 },
        { r: 2.0, a: 0.22, d: 1.6 },
        { r: 2.756, a: 0.12, d: 1.1 },
      ];
      wetSend.gain.value = 0.65;
      for (const p of partials) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(fundamental * p.r, when);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(0.18 * intensity * p.a, when + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, when + p.d);
        osc.connect(g);
        g.connect(panNode);
        osc.start(when);
        osc.stop(when + p.d + 0.05);
      }
      break;
    }

    case 'observatory-chime': {
      const chord = [587.33, 880.0, 1174.66, 1479.98]; // D5, A5, D6, F#6
      chord.forEach((f, idx) => {
        scheduleCrystallineChime(
          bus,
          when + idx * 0.09,
          f * pitch,
          0.16 * intensity,
          clamp(pan + (idx - 1.5) * 0.18, -1, 1)
        );
      });
      break;
    }

    case 'wind-gust': {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 2.6;
      bp.frequency.setValueAtTime(280, when);
      bp.frequency.exponentialRampToValueAtTime(760 * pitch, when + 0.7);
      bp.frequency.exponentialRampToValueAtTime(300, when + 1.6);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(0.18 * intensity, when + 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 1.65);

      src.connect(bp);
      bp.connect(g);
      g.connect(panNode);
      src.start(when, (cue.time * 0.37) % 3.2, 1.7);
      break;
    }

    case 'ambient-shift': {
      scheduleCrystallineChime(bus, when, 293.66 * pitch, 0.11 * intensity, pan);
      break;
    }

    case 'davul-hit': {
      scheduleDavulHit(bus, when, pitch > 1.15 ? 'citpit' : 'tokmak', intensity, pan);
      break;
    }

    case 'kopuz-accent': {
      const midi = Math.round(62 + 12 * Math.log2(pitch));
      scheduleKopuzPluck(bus, when, midi, 50, 0.22 * intensity, pan, 0.68);
      break;
    }

    case 'hoofbeat': {
      // Rhythmic 4-beat gallop cluster synced to horse stride
      const offsets = [0, 0.075, 0.155, 0.29];
      for (let i = 0; i < offsets.length; i++) {
        const tHit = when + offsets[i];
        const thud = ctx.createOscillator();
        thud.type = 'triangle';
        thud.frequency.setValueAtTime((135 - i * 10) * pitch, tHit);
        thud.frequency.exponentialRampToValueAtTime(46 * pitch, tHit + 0.055);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, tHit);
        g.gain.linearRampToValueAtTime(0.14 * intensity * (1 - i * 0.12), tHit + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, tHit + 0.07);

        const turf = ctx.createBufferSource();
        turf.buffer = noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1450 * pitch;
        bp.Q.value = 1.4;
        const tg = ctx.createGain();
        tg.gain.setValueAtTime(0.0001, tHit);
        tg.gain.linearRampToValueAtTime(0.065 * intensity, tHit + 0.004);
        tg.gain.exponentialRampToValueAtTime(0.0001, tHit + 0.065);

        thud.connect(g);
        g.connect(panNode);
        turf.connect(bp);
        bp.connect(tg);
        tg.connect(panNode);
        thud.start(tHit);
        thud.stop(tHit + 0.08);
        turf.start(tHit, ((cue.time + offsets[i]) * 0.83) % 3.9, 0.08);
      }
      break;
    }

    case 'arrow-whoosh': {
      // Whistling flaming arrow Doppler sweep + sizzling ember tail
      const whistle = ctx.createOscillator();
      whistle.type = 'sine';
      whistle.frequency.setValueAtTime(1820 * pitch, when);
      whistle.frequency.exponentialRampToValueAtTime(620 * pitch, when + 0.34);

      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.0001, when);
      wg.gain.linearRampToValueAtTime(0.055 * intensity, when + 0.07);
      wg.gain.exponentialRampToValueAtTime(0.0001, when + 0.36);

      const rush = ctx.createBufferSource();
      rush.buffer = noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 2.1;
      bp.frequency.setValueAtTime(3200 * pitch, when);
      bp.frequency.exponentialRampToValueAtTime(980 * pitch, when + 0.38);

      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.0001, when);
      rg.gain.linearRampToValueAtTime(0.14 * intensity, when + 0.06);
      rg.gain.exponentialRampToValueAtTime(0.0001, when + 0.42);

      whistle.connect(wg);
      wg.connect(panNode);
      rush.connect(bp);
      bp.connect(rg);
      rg.connect(panNode);
      whistle.start(when);
      whistle.stop(when + 0.4);
      rush.start(when, (cue.time * 0.61) % 3.5, 0.45);
      break;
    }

    case 'steel-clash': {
      const base = 880 * pitch;
      const ratios = [1.0, 1.47, 2.13, 3.38, 4.82];
      wetSend.gain.value = 0.48;
      for (let i = 0; i < ratios.length; i++) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(clamp(base * ratios[i], 120, 9600), when);
        const g = ctx.createGain();
        const peak = 0.09 * intensity * Math.pow(0.75, i);
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(peak, when + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, when + 0.45 / (1 + i * 0.35));
        osc.connect(g);
        g.connect(panNode);
        osc.start(when);
        osc.stop(when + 0.5);
      }

      const spark = ctx.createBufferSource();
      spark.buffer = noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3200;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, when);
      sg.gain.linearRampToValueAtTime(0.18 * intensity, when + 0.002);
      sg.gain.exponentialRampToValueAtTime(0.0001, when + 0.075);
      spark.connect(hp);
      hp.connect(sg);
      sg.connect(panNode);
      spark.start(when, (cue.time * 0.91) % 3.8, 0.09);
      break;
    }

    case 'wolf-howl': {
      // Wolf harmonic howl with vocal-tract formants & canyon echo
      wetSend.gain.value = 0.78;
      const howlOsc = ctx.createOscillator();
      howlOsc.type = 'sawtooth';
      const f0 = 255 * pitch;
      howlOsc.frequency.setValueAtTime(f0, when);
      howlOsc.frequency.exponentialRampToValueAtTime(f0 * 1.72, when + 0.45);
      howlOsc.frequency.setValueAtTime(f0 * 1.72, when + 1.15);
      howlOsc.frequency.exponentialRampToValueAtTime(f0 * 1.18, when + 2.25);

      const vib = ctx.createOscillator();
      vib.frequency.value = 5.4;
      const vibG = ctx.createGain();
      vibG.gain.value = 7.5;
      vib.connect(vibG);
      vibG.connect(howlOsc.frequency);

      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(560 * pitch, when);
      f1.frequency.linearRampToValueAtTime(760 * pitch, when + 0.6);
      f1.Q.value = 3.2;

      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.value = 1180 * pitch;
      f2.Q.value = 4.0;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(0.22 * intensity, when + 0.35);
      env.gain.setValueAtTime(0.2 * intensity, when + 1.25);
      env.gain.exponentialRampToValueAtTime(0.0001, when + 2.45);

      howlOsc.connect(f1);
      howlOsc.connect(f2);
      f1.connect(env);
      f2.connect(env);
      env.connect(panNode);

      howlOsc.start(when);
      vib.start(when);
      howlOsc.stop(when + 2.55);
      vib.stop(when + 2.55);
      break;
    }

    case 'banner-snap': {
      const snap = ctx.createBufferSource();
      snap.buffer = noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420 * pitch, when);
      bp.frequency.exponentialRampToValueAtTime(980 * pitch, when + 0.08);
      bp.Q.value = 1.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(0.16 * intensity, when + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.16);
      snap.connect(bp);
      bp.connect(g);
      g.connect(panNode);
      snap.start(when, (cue.time * 0.47) % 3.6, 0.2);
      break;
    }

    case 'fire-crackle': {
      // Restrained natural wood-fire hearth warmth + 3 subtle crisp micro-pops
      const hearth = ctx.createBufferSource();
      hearth.buffer = noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.value = 620 * pitch;
      lp.Q.value = 0.9;
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.0001, when);
      hg.gain.linearRampToValueAtTime(0.042 * intensity, when + 0.14);
      hg.gain.exponentialRampToValueAtTime(0.0001, when + 0.85);
      hearth.connect(lp);
      lp.connect(hg);
      hg.connect(panNode);
      hearth.start(when, (cue.time * 0.53) % 3.4, 0.9);

      for (let p = 0; p < 3; p++) {
        const pt = when + p * 0.24 + ((cue.time * 0.17 + p * 0.09) % 0.14);
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.value = (2800 + p * 650) * pitch;
        hp.Q.value = 3.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, pt);
        g.gain.linearRampToValueAtTime(0.055 * intensity * (1 - p * 0.18), pt + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, pt + 0.065);
        src.connect(hp);
        hp.connect(g);
        g.connect(panNode);
        src.start(pt, ((cue.time + p) * 0.79) % 3.7, 0.08);
      }
      break;
    }

    case 'curtain-swish': {
      // Plush heavy velvet theater curtain sweep + soft wooden track glide
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(280 * pitch, when);
      bp.frequency.exponentialRampToValueAtTime(860 * pitch, when + 0.65);
      bp.frequency.exponentialRampToValueAtTime(320 * pitch, when + 1.55);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(0.16 * intensity, when + 0.42);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 1.65);

      wetSend.gain.value = 0.42;
      src.connect(bp);
      bp.connect(g);
      g.connect(panNode);
      src.start(when, (cue.time * 0.31) % 3.1, 1.7);
      break;
    }

    case 'stone-collapse': {
      // Deep sub-bass masonry tremor + staggered crashing limestone block impacts
      wetSend.gain.value = 0.68;
      const rumble = ctx.createOscillator();
      rumble.type = 'triangle';
      rumble.frequency.setValueAtTime(58 * pitch, when);
      rumble.frequency.exponentialRampToValueAtTime(24 * pitch, when + 1.45);

      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.0001, when);
      rg.gain.linearRampToValueAtTime(0.28 * intensity, when + 0.14);
      rg.gain.exponentialRampToValueAtTime(0.0001, when + 1.55);
      rumble.connect(rg);
      rg.connect(panNode);
      rumble.start(when);
      rumble.stop(when + 1.62);

      const offsets = [0.06, 0.28, 0.48, 0.66, 0.88, 1.18];
      for (let i = 0; i < offsets.length; i++) {
        const hitT = when + offsets[i];
        const amp = (i === 2 || i === 3 ? 0.24 : 0.14) * intensity;
        const burst = ctx.createBufferSource();
        burst.buffer = noiseBuffer;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(980 - i * 85, hitT);
        lp.frequency.exponentialRampToValueAtTime(190, hitT + 0.28);

        const bg = ctx.createGain();
        bg.gain.setValueAtTime(0.0001, hitT);
        bg.gain.linearRampToValueAtTime(amp, hitT + 0.012);
        bg.gain.exponentialRampToValueAtTime(0.0001, hitT + 0.34);

        burst.connect(lp);
        lp.connect(bg);
        bg.connect(panNode);
        burst.start(hitT, ((cue.time + offsets[i]) * 0.71) % 3.5, 0.38);
      }
      break;
    }

    case 'synth-pad': {
      wetSend.gain.value = 0.65;
      const baseF = 110 * pitch;
      for (const ratio of [1.0, 1.5, 2.01]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(baseF * ratio, when);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(620, when);
        lp.frequency.linearRampToValueAtTime(1450, when + 1.1);
        lp.frequency.exponentialRampToValueAtTime(480, when + 3.2);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(0.075 * intensity, when + 0.65);
        g.gain.exponentialRampToValueAtTime(0.0001, when + 3.4);
        osc.connect(lp);
        lp.connect(g);
        g.connect(panNode);
        osc.start(when);
        osc.stop(when + 3.5);
      }
      break;
    }

    case 'thruster-hum': {
      wetSend.gain.value = 0.25;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(160 * pitch, when);
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(52 * pitch, when);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(0.18 * intensity, when + 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 2.4);
      src.connect(lp);
      lp.connect(g);
      sub.connect(g);
      g.connect(panNode);
      src.start(when, (cue.time * 0.29) % 3.1, 2.5);
      sub.start(when);
      sub.stop(when + 2.5);
      break;
    }

    case 'laser-pulse': {
      wetSend.gain.value = 0.32;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1450 * pitch, when);
      osc.frequency.exponentialRampToValueAtTime(140 * pitch, when + 0.22);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 2.6;
      bp.frequency.setValueAtTime(920 * pitch, when);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16 * intensity, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.24);
      osc.connect(bp);
      bp.connect(g);
      g.connect(panNode);
      osc.start(when);
      osc.stop(when + 0.26);
      break;
    }

    case 'rain-bed': {
      wetSend.gain.value = 0.22;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1400 * pitch, when);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(5200, when);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(0.11 * intensity, when + 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 2.8);
      src.connect(hp);
      hp.connect(lp);
      lp.connect(g);
      g.connect(panNode);
      src.start(when, (cue.time * 0.43) % 2.8, 2.9);
      break;
    }

    case 'thunder-crack': {
      wetSend.gain.value = 0.72;
      const crack = ctx.createBufferSource();
      crack.buffer = noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'lowpass';
      bp.frequency.setValueAtTime(1600 * pitch, when);
      bp.frequency.exponentialRampToValueAtTime(85, when + 1.8);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.28 * intensity, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 2.1);
      crack.connect(bp);
      bp.connect(g);
      g.connect(panNode);
      crack.start(when, (cue.time * 0.19) % 3.2, 2.2);
      break;
    }

    case 'train-rhythm': {
      wetSend.gain.value = 0.28;
      for (const offset of [0.0, 0.14]) {
        const hitT = when + offset;
        const clack = ctx.createBufferSource();
        clack.buffer = noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(offset === 0 ? 520 * pitch : 680 * pitch, hitT);
        bp.Q.value = 2.8;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.16 * intensity, hitT);
        g.gain.exponentialRampToValueAtTime(0.0001, hitT + 0.085);
        clack.connect(bp);
        bp.connect(g);
        g.connect(panNode);
        clack.start(hitT, (cue.time * 0.37) % 3.0, 0.12);
      }
      break;
    }

    case 'sonar-ping': {
      wetSend.gain.value = 0.75;
      const ping = ctx.createOscillator();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(1180 * pitch, when);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(0.18 * intensity, when + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 1.45);
      ping.connect(g);
      g.connect(panNode);
      ping.start(when);
      ping.stop(when + 1.5);
      break;
    }

    case 'whale-call': {
      wetSend.gain.value = 0.78;
      const voice = ctx.createOscillator();
      voice.type = 'sine';
      voice.frequency.setValueAtTime(165 * pitch, when);
      voice.frequency.exponentialRampToValueAtTime(245 * pitch, when + 0.55);
      voice.frequency.exponentialRampToValueAtTime(132 * pitch, when + 1.95);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(0.16 * intensity, when + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 2.15);
      voice.connect(g);
      g.connect(panNode);
      voice.start(when);
      voice.stop(when + 2.2);
      break;
    }
  }
}

/**
 * Encodes a rendered AudioBuffer into a 16-bit PCM stereo WAV byte array.
 */
export function encodeWav16Stereo(buffer: AudioBuffer): Uint8Array {
  const numChannels = 2;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const dataSize = numFrames * numChannels * 2;
  const wavBytes = new Uint8Array(44 + dataSize);
  const view = new DataView(wavBytes.buffer);

  const writeStr = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      wavBytes[offset + i] = text.charCodeAt(i);
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = clamp(left[i], -1, 1);
    const r = clamp(right[i], -1, 1);
    view.setInt16(offset, l < 0 ? Math.round(l * 32768) : Math.round(l * 32767), true);
    view.setInt16(offset + 2, r < 0 ? Math.round(r * 32768) : Math.round(r * 32767), true);
    offset += 4;
  }

  return wavBytes;
}

/**
 * Converts a Uint8Array to a base64 string without overflowing call stacks.
 */
export function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    chunks.push(String.fromCharCode.apply(null, Array.from(slice)));
  }
  return btoa(chunks.join(''));
}

/**
 * Deterministically renders the complete stereo soundtrack (ambience, modal score,
 * and synchronized foley cues) via OfflineAudioContext to a 16-bit 48kHz WAV payload.
 */
export async function renderWorldAudio(
  world: WorldSpec,
  sampleRate = DEFAULT_SAMPLE_RATE
): Promise<RenderedAudioPayload> {
  const sr = Math.max(22050, Math.min(96000, Math.round(sampleRate)));
  const totalSamples = Math.max(1, Math.ceil(world.duration * sr));
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;

  const offline = new OfflineCtx(2, totalSamples, sr);
  const bus = createAudioBus(offline, world.id);

  scheduleAmbienceBed(bus, world, 0);
  scheduleDronePad(bus, world, 0);
  scheduleModalScore(bus, world, 0);

  const sortedCues = [...world.audioCues].sort((a, b) => a.time - b.time);
  for (const cue of sortedCues) {
    if (cue.time >= 0 && cue.time < world.duration) {
      triggerAudioCue(bus, cue, cue.time);
    }
  }

  const rendered = await offline.startRendering();
  const wav = encodeWav16Stereo(rendered);
  return {
    wavBase64: uint8ToBase64(wav),
    sampleRate: sr,
    duration: world.duration,
    channels: 2,
  };
}

/**
 * Dual-mode audio controller supporting both interactive browser preview
 * (`AudioContext`) and deterministic offline film rendering (`OfflineAudioContext`).
 */
export class ShadowAudioSynth {
  private readonly world: WorldSpec;
  private ctx: AudioContext | null = null;
  private bus: AudioBus | null = null;
  private muted = false;
  private activeNodes: AudioNode[] = [];
  private lastTime = 0;
  private triggeredCueKeys = new Set<string>();

  constructor(world: WorldSpec) {
    this.world = world;
  }

  async renderOffline(sampleRate = DEFAULT_SAMPLE_RATE): Promise<RenderedAudioPayload> {
    return renderWorldAudio(this.world, sampleRate);
  }

  async startLive(currentTime = 0): Promise<void> {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
      this.bus = createAudioBus(this.ctx, this.world.id);
      this.bus.master.gain.value = this.muted ? 0 : 0.88;
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    this.stopLiveSources();
    this.lastTime = currentTime;
    this.triggeredCueKeys.clear();

    if (this.bus) {
      const now = this.ctx.currentTime + 0.03;
      const bedNodes = scheduleAmbienceBed(this.bus, this.world, now - currentTime);
      const droneNodes = scheduleDronePad(this.bus, this.world, now - currentTime);
      this.activeNodes.push(...bedNodes, ...droneNodes);
    }
  }

  private stopLiveSources(): void {
    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
          (node as AudioScheduledSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeNodes = [];
  }

  seek(t: number): void {
    this.lastTime = t;
    this.triggeredCueKeys.clear();
  }

  update(t: number, dt: number): void {
    if (!this.ctx || !this.bus || this.ctx.state !== 'running' || this.muted) {
      this.lastTime = t;
      return;
    }
    const windowStart = Math.max(0, Math.min(this.lastTime, t - Math.max(0.05, dt * 1.5)));
    for (let i = 0; i < this.world.audioCues.length; i++) {
      const cue = this.world.audioCues[i];
      const key = `${i}:${cue.kind}:${cue.time.toFixed(3)}`;
      if (cue.time >= windowStart && cue.time <= t && !this.triggeredCueKeys.has(key)) {
        this.triggeredCueKeys.add(key);
        triggerAudioCue(this.bus, cue, this.ctx.currentTime + 0.005);
      }
    }
    this.lastTime = t;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.bus && this.ctx) {
      this.bus.master.gain.setValueAtTime(muted ? 0 : 0.88, this.ctx.currentTime);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  dispose(): void {
    this.stopLiveSources();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.bus = null;
    }
  }
}

export function createShadowAudioSynth(world: WorldSpec): ShadowAudioSynth {
  return new ShadowAudioSynth(world);
}
