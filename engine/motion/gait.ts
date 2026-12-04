import * as THREE from 'three';
import { AudioCueEvent, HeroTimelineSpan, WalkHeightFn } from '../core/types.ts';
import { getWalkSlope } from '../procedural/terrain.ts';
import { updateCloakCloth, updateLanternSwing, updateScarfRibbon } from './cloth.ts';
import { HeroRig, solveTwoBoneLegIK } from './rig.ts';

export interface FootPlantEvent {
  foot: 'front' | 'back';
  x: number;
  y: number;
  t: number;
}

export interface HeroGaitInput {
  t: number;
  x: number;
  velocityX: number;
  facing: 1 | -1;
  heightFn: WalkHeightFn;
  lanternLift?: number; // 0..1
  strideLength?: number; // full 2-step cycle distance
  stepLiftHeight?: number;
  windStrength?: number;
  onFootPlant?: (event: FootPlantEvent) => void;
}

export interface HeroTimelineSample {
  x: number;
  velocityX: number;
  facing: 1 | -1;
  lanternLift: number;
  isPaused: boolean;
}

const BOOT_SOLE_OFFSET = 0.085;

function smoothstep01(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates a cubic Hermite interpolation on [0, 1] with explicit endpoint tangents m0, m1
 * so characters enter in-media-res (entrySpeed > 0 at u=0) and maintain exitSpeed at u=1.
 */
function evalHermite(u: number, m0: number, m1: number): { pos: number; vel: number } {
  const u2 = u * u;
  const u3 = u2 * u;
  const h01 = -2 * u3 + 3 * u2;
  const h10 = u3 - 2 * u2 + u;
  const h11 = u3 - u2;
  const pos = h01 + h10 * m0 + h11 * m1;

  const dh01 = -6 * u2 + 6 * u;
  const dh10 = 3 * u2 - 4 * u + 1;
  const dh11 = 3 * u2 - 2 * u;
  const vel = dh01 + dh10 * m0 + dh11 * m1;
  return { pos, vel };
}

/**
 * Evaluates a HeroTimelineSpan deterministically at global time t.
 * Supports non-zero entrySpeed/exitSpeed for in-media-res continuous movement
 * across single-take acts with zero freeze at t=0 or scene boundaries.
 */
export function evaluateHeroTimelineSpan(
  span: HeroTimelineSpan,
  sceneStartTime: number,
  sceneEndTime: number,
  t: number
): HeroTimelineSample {
  const dur = Math.max(1e-4, sceneEndTime - sceneStartTime);
  const clampedT = THREE.MathUtils.clamp(t, sceneStartTime, sceneEndTime);
  const pauses = span.pauseWindows ?? [];

  let totalPause = 0;
  for (const p of pauses) {
    const ps = Math.max(sceneStartTime, p.start);
    const pe = Math.min(sceneEndTime, p.end);
    if (pe > ps) totalPause += pe - ps;
  }
  const activeDur = Math.max(1e-4, dur - totalPause);

  let movingElapsed = 0;
  let isPaused = false;
  let cursor = sceneStartTime;

  const sortedPauses = [...pauses].sort((a, b) => a.start - b.start);
  for (const p of sortedPauses) {
    const ps = Math.max(sceneStartTime, p.start);
    const pe = Math.min(sceneEndTime, p.end);
    if (pe <= ps) continue;

    if (clampedT <= ps) {
      movingElapsed += Math.max(0, clampedT - cursor);
      cursor = clampedT;
      break;
    }
    movingElapsed += Math.max(0, ps - cursor);
    if (clampedT <= pe) {
      isPaused = true;
      cursor = clampedT;
      break;
    }
    cursor = pe;
  }
  if (!isPaused && clampedT > cursor) {
    movingElapsed += clampedT - cursor;
  }

  const u = THREE.MathUtils.clamp(movingElapsed / activeDur, 0, 1);

  // V2: default to active in-media-res cruise when entrySpeed/exitSpeed are supplied,
  // preserving V1 smoothstep ease-in/out when both are omitted (0).
  const m0 = span.entrySpeed ?? 0;
  const m1 = span.exitSpeed ?? 0;

  let easedU: number;
  let duDt: number;
  if (m0 > 0 || m1 > 0) {
    const h = evalHermite(u, m0, m1);
    easedU = h.pos;
    duDt = isPaused ? 0 : h.vel / activeDur;
  } else {
    easedU = u * u * (3 - 2 * u);
    duDt = isPaused ? 0 : (6 * u * (1 - u)) / activeDur;
  }

  const x = THREE.MathUtils.lerp(span.startX, span.endX, easedU);
  const rawVel = (span.endX - span.startX) * duDt * (span.speedScale ?? 1);

  let pauseEnvelope = isPaused ? 0 : 1;
  if (!isPaused) {
    for (const p of sortedPauses) {
      const dStart = p.start - clampedT;
      const dEnd = clampedT - p.end;
      if (dStart > 0 && dStart < 0.25) pauseEnvelope = Math.min(pauseEnvelope, smoothstep01(dStart / 0.25));
      if (dEnd > 0 && dEnd < 0.25) pauseEnvelope = Math.min(pauseEnvelope, smoothstep01(dEnd / 0.25));
    }
  }

  return {
    x,
    velocityX: rawVel * pauseEnvelope,
    facing: span.facing,
    lanternLift: span.lanternLift ?? 0.25,
    isPaused,
  };
}

/**
 * Computes single-leg foot target in hero-local coordinates relative to hip pivot.
 * Duty cycle: stance [0..0.55] moves foot backward at exact ground speed (zero slip);
 * swing [0.55..1.0] lifts foot in an athletic stride arc forward.
 */
function evaluateFootPhase(
  u: number,
  strideRadius: number,
  stepLiftHeight: number,
  heroX: number,
  facing: 1 | -1,
  hipWorldY: number,
  heightFn: WalkHeightFn,
  walkBlend: number,
  idleOffsetX: number
): { localX: number; localY: number; footAngle: number } {
  let walkLocalX = 0;
  let lift = 0;
  let pitchRoll = 0;

  if (u < 0.55) {
    // Stance phase: foot sweeps linearly backward in hero space while planted on terrain
    const k = u / 0.55;
    walkLocalX = THREE.MathUtils.lerp(strideRadius, -strideRadius, k);
    lift = 0;
    pitchRoll = k < 0.15 ? (1 - k / 0.15) * 0.18 : k > 0.85 ? -((k - 0.85) / 0.15) * 0.24 : 0;
  } else {
    // Swing phase: foot lifts in arc and advances forward
    const k = (u - 0.55) / 0.45;
    const ease = smoothstep01(k);
    walkLocalX = THREE.MathUtils.lerp(-strideRadius, strideRadius, ease);
    lift = Math.sin(k * Math.PI) * stepLiftHeight;
    pitchRoll = Math.sin(k * Math.PI * 2) * 0.24;
  }

  const localX = THREE.MathUtils.lerp(idleOffsetX, walkLocalX, walkBlend);
  const footWorldX = heroX + localX * facing;
  const groundY = heightFn(footWorldX) + BOOT_SOLE_OFFSET;
  const slope = getWalkSlope(heightFn, footWorldX);

  const localY = groundY + lift * walkBlend - hipWorldY;
  const footAngle = slope * facing + pitchRoll * walkBlend;
  return { localX, localY, footAngle };
}

/**
 * Updates the articulated hero silhouette rig deterministically at time t.
 * Uses signed forward displacement `(x * facing) / strideLength` so stride phase
 * ALWAYS advances forward regardless of whether x < 0 or x >= 0 (zero moonwalking).
 */
export function updateHeroGait(rig: HeroRig, input: HeroGaitInput): void {
  const {
    t,
    x,
    velocityX,
    facing,
    heightFn,
    lanternLift = 0.25,
    strideLength = 1.42,
    stepLiftHeight = 0.22,
    windStrength = 0.14,
    onFootPlant,
  } = input;

  rig.facing = facing;
  rig.root.scale.x = facing * Math.abs(rig.root.scale.y);

  const scaleY = Math.abs(rig.root.scale.y) || 1;
  const speed = Math.abs(velocityX);
  const walkBlend = smoothstep01(speed / 0.24);

  // CRITICAL FIX (V2): Signed forward travel keeps phase monotonic across x=0!
  // 0.55 duty cycle * strideLength = 2 * strideRadius -> exact zero-slip ground lock.
  const signedTravel = x * facing;
  const rawCycle = signedTravel / Math.max(0.2, strideLength);
  const uFront = ((rawCycle % 1) + 1) % 1;
  const uBack = (((rawCycle + 0.5) % 1) + 1) % 1;

  if (onFootPlant && typeof rig.root.userData.prevCycle === 'number') {
    const prev = rig.root.userData.prevCycle as number;
    const prevFront = Math.floor(prev);
    const currFront = Math.floor(rawCycle);
    const prevBack = Math.floor(prev + 0.5);
    const currBack = Math.floor(rawCycle + 0.5);
    if (currFront !== prevFront && walkBlend > 0.25) {
      onFootPlant({ foot: 'front', x, y: heightFn(x), t });
    } else if (currBack !== prevBack && walkBlend > 0.25) {
      onFootPlant({ foot: 'back', x, y: heightFn(x), t });
    }
  }
  rig.root.userData.prevCycle = rawCycle;

  // Compute terrain height & slope at hero root
  const groundCenterY = heightFn(x);
  const strideRadius = strideLength * 0.275;
  const frontGroundY = heightFn(x + strideRadius * 0.5 * facing);
  const backGroundY = heightFn(x - strideRadius * 0.5 * facing);
  const supportGroundY = Math.min(groundCenterY, (frontGroundY + backGroundY) * 0.5 + 0.04);

  const bobWalk = -Math.abs(Math.sin(rawCycle * Math.PI * 2)) * 0.052 * walkBlend;
  const breatheIdle = Math.sin(t * 1.9) * 0.012 * (1 - walkBlend * 0.7);
  const standTallLift = (1 - walkBlend) * 0.045;
  const crouchForStep = Math.abs(frontGroundY - backGroundY) * 0.35 * walkBlend;

  rig.root.position.x = x;
  rig.root.position.y = supportGroundY + (bobWalk + breatheIdle + standTallLift - crouchForStep) * scaleY;

  const hipWorldY = rig.root.position.y + rig.pelvis.position.y * scaleY;

  const fTarget = evaluateFootPhase(
    uFront,
    strideRadius,
    stepLiftHeight,
    x,
    facing,
    hipWorldY,
    heightFn,
    walkBlend,
    0.11
  );
  solveTwoBoneLegIK(rig.frontLeg, fTarget.localX, fTarget.localY / scaleY, fTarget.footAngle);

  const bTarget = evaluateFootPhase(
    uBack,
    strideRadius,
    stepLiftHeight,
    x,
    facing,
    hipWorldY,
    heightFn,
    walkBlend,
    -0.13
  );
  solveTwoBoneLegIK(rig.backLeg, bTarget.localX, bTarget.localY / scaleY, bTarget.footAngle);

  // Expressive torso posture: athletic forward drive when striding/charging
  const slope = getWalkSlope(heightFn, x) * facing;
  const chargeTilt = Math.min(0.18, speed * 0.06);
  const leanForward = (-0.1 - chargeTilt) * walkBlend - THREE.MathUtils.clamp(slope * 0.22, -0.15, 0.2);
  rig.torso.rotation.z = leanForward + Math.sin(t * 1.9) * 0.015;
  rig.headPivot.rotation.z = -leanForward * 0.55 + Math.sin(t * 1.3 + 0.7) * 0.035;

  // Back arm counter-swings against back leg
  const swingWave = Math.sin(rawCycle * Math.PI * 2) * 0.48 * walkBlend;
  rig.backShoulder.rotation.z = -Math.PI * 0.5 - 0.15 - swingWave;
  rig.backElbow.rotation.z = 0.45 + Math.max(0, swingWave) * 0.45;

  // Front arm holds staff/lance/torch & lifts expressively
  const liftBlend = THREE.MathUtils.clamp(lanternLift, 0, 1);
  const baseShoulder = THREE.MathUtils.lerp(-0.42, 0.28, liftBlend);
  const walkArmBob = Math.cos(rawCycle * Math.PI * 2) * 0.08 * walkBlend;
  rig.frontShoulder.rotation.z = baseShoulder + walkArmBob;
  rig.frontElbow.rotation.z = THREE.MathUtils.lerp(0.88, 0.42, liftBlend);

  const armTotalAngle = rig.torso.rotation.z + rig.frontShoulder.rotation.z + rig.frontElbow.rotation.z;
  rig.staffPivot.rotation.z = -armTotalAngle + 0.1 * walkBlend;
  rig.lanternPivot.rotation.z = -armTotalAngle;

  updateLanternSwing(rig.lanternPivot, t, {
    velocityX,
    facing,
    baseAmplitude: 0.055,
    freq: 2.3,
    phase: 0.4,
  });
  rig.lanternPivot.rotation.z += -armTotalAngle;

  updateCloakCloth(rig.cloakMesh, {
    t,
    velocityX,
    facing,
    windStrength,
    flutterSpeed: 4.3,
    dragFactor: 0.15,
  });
  updateScarfRibbon(rig.scarfMesh, {
    t,
    velocityX,
    facing,
    windStrength: windStrength * 1.25,
    flutterSpeed: 5.5,
    dragFactor: 0.18,
  });
}

/**
 * Precomputes deterministic AudioCueEvent footsteps for a HeroTimelineSpan
 * using signed forward travel.
 */
export function generateFootstepCues(
  span: HeroTimelineSpan,
  sceneStartTime: number,
  sceneEndTime: number,
  strideLength = 1.42,
  sampleStep = 0.04
): AudioCueEvent[] {
  const cues: AudioCueEvent[] = [];
  const startCycle = (span.startX * span.facing) / strideLength;
  let prevFront = Math.floor(startCycle);
  let prevBack = Math.floor(startCycle + 0.5);

  for (let t = sceneStartTime + sampleStep; t <= sceneEndTime; t += sampleStep) {
    const sample = evaluateHeroTimelineSpan(span, sceneStartTime, sceneEndTime, t);
    if (sample.isPaused || Math.abs(sample.velocityX) < 0.08) continue;

    const cycle = (sample.x * span.facing) / strideLength;
    const cf = Math.floor(cycle);
    const cb = Math.floor(cycle + 0.5);

    if (cf !== prevFront || cb !== prevBack) {
      prevFront = cf;
      prevBack = cb;
      cues.push({
        time: Number(t.toFixed(3)),
        kind: 'footstep',
        intensity: THREE.MathUtils.clamp(Math.abs(sample.velocityX) * 0.45, 0.25, 0.8),
        pan: THREE.MathUtils.clamp(sample.x / 8, -0.7, 0.7),
        pitch: 0.94 + (Math.abs(cf) % 3) * 0.05,
      });
    }
  }

  return cues;
}
