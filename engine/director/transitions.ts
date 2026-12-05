import {
  ALL_PLANE_IDS,
  LEGACY_TO_PLANE15,
  PLANE15_ORDER,
} from '../core/types.ts';
import type {
  PlaneId,
  TransitionKind,
  TransitionSpec,
} from '../core/types.ts';

export interface PlaneTransitionTransform {
  outX: number;
  outY: number;
  outZ: number;
  outOpacity: number;
  outScale: number;
  inX: number;
  inY: number;
  inZ: number;
  inOpacity: number;
  inScale: number;
}

export interface TransitionFrame {
  active: boolean;
  kind: TransitionKind;
  rawProgress: number;
  easedProgress: number;
  outgoingWeight: number;
  incomingWeight: number;
  cameraZPush: number;
  cameraXShift: number;
  cameraFovDelta: number;
  veilDensity: number;
  veilColor: string;
  moodMix: number;
  rackBlur: number;
  planeTransforms: Record<PlaneId, PlaneTransitionTransform>;
}

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function createIdentityPlaneTransform(): PlaneTransitionTransform {
  return {
    outX: 0,
    outY: 0,
    outZ: 0,
    outOpacity: 1,
    outScale: 1,
    inX: 0,
    inY: 0,
    inZ: 0,
    inOpacity: 0,
    inScale: 1,
  };
}

function buildEmptyTransforms(): Record<PlaneId, PlaneTransitionTransform> {
  const map = {} as Record<PlaneId, PlaneTransitionTransform>;
  for (const plane of ALL_PLANE_IDS) {
    map[plane] = createIdentityPlaneTransform();
  }
  return map;
}

function syncLegacyPlaneAliases(map: Record<PlaneId, PlaneTransitionTransform>): void {
  for (const [legacy, p15] of Object.entries(LEGACY_TO_PLANE15)) {
    map[legacy as PlaneId] = map[p15];
  }
}

/**
 * Evaluates one of the 5 multiplane transition operators deterministically at time t.
 * Guarantees crisp velvet silhouettes without ghostly 50%-alpha double-exposures:
 * physical wing slides stay 100% opaque while gliding off-frustum, and Z/mist/rack
 * swaps cross cleanly inside a luminous mist veil peak.
 */
export function evaluateTransition(spec: TransitionSpec, t: number): TransitionFrame {
  const rawProgress = clamp01((t - spec.startTime) / Math.max(1e-4, spec.duration));
  const easedProgress = smootherstep(0, 1, rawProgress);
  const planeTransforms = buildEmptyTransforms();

  const frame: TransitionFrame = {
    active: t >= spec.startTime && t <= spec.startTime + spec.duration,
    kind: spec.kind,
    rawProgress,
    easedProgress,
    outgoingWeight: 1 - easedProgress,
    incomingWeight: easedProgress,
    cameraZPush: 0,
    cameraXShift: 0,
    cameraFovDelta: 0,
    veilDensity: 0,
    veilColor: spec.veilColor ?? '#c99b68',
    moodMix: easedProgress,
    rackBlur: 0,
    planeTransforms,
  };

  const bell = Math.sin(Math.PI * rawProgress);
  const dirSign = spec.direction === 'left' ? -1 : 1;

  switch (spec.kind) {
    case 'z-flythrough': {
      // Camera pushes through parting foreground arches; silhouettes stay opaque (no X-ray overlap)
      frame.cameraZPush = -3.6 * Math.sin(Math.PI * easedProgress);
      frame.cameraFovDelta = 3.8 * bell;
      frame.moodMix = smoothstep(0.22, 0.72, rawProgress);
      frame.veilDensity = Math.pow(bell, 1.15) * 0.56;

      for (let i = 0; i < PLANE15_ORDER.length; i++) {
        const plane = PLANE15_ORDER[i];
        const pt = planeTransforms[plane];
        if (plane === 'P00_SKY_DOME' || plane === 'P14_THEATER_CURTAINS') {
          pt.outOpacity = 1;
          pt.inOpacity = 1;
          continue;
        }
        if (i <= 2) {
          pt.outOpacity = 1 - smoothstep(0.35, 0.52, rawProgress);
          pt.inOpacity = smoothstep(0.45, 0.65, rawProgress);
          continue;
        }
        if (i <= 4) {
          pt.outOpacity = rawProgress < 0.48 ? 1.0 : 0.0;
          pt.inOpacity = rawProgress >= 0.48 ? 1.0 : 0.0;
          continue;
        }

        const depthFactor = 0.35 + (i / 13) * 1.15;
        const outPhase = smoothstep(0, 0.48, rawProgress);
        const inPhase = smoothstep(0.42, 1.0, rawProgress);

        const wingPart = i >= 10 ? (i % 2 === 0 ? -1 : 1) * outPhase * 4.5 : 0;
        pt.outX = wingPart;
        pt.outZ = outPhase * 14.5 * depthFactor;
        pt.outScale = 1 + outPhase * 0.24 * depthFactor;
        pt.outOpacity = rawProgress < 0.48 ? 1.0 : 0.0;

        pt.inZ = -(1 - inPhase) * 7.5 * (0.5 + (1 - i / 14) * 0.5);
        pt.inScale = 0.92 + 0.08 * inPhase;
        pt.inOpacity = rawProgress >= 0.48 ? 1.0 : 0.0;
      }
      break;
    }

    case 'mist-veil-wipe': {
      // Swirling luminous mist sweeps across; mid/fore silhouettes swap crisply at 1.0 opacity (no X-ray trees)
      frame.veilDensity = Math.pow(bell, 0.95) * 0.62;
      frame.cameraXShift = dirSign * 0.42 * bell;
      frame.moodMix = smoothstep(0.24, 0.72, rawProgress);

      for (let i = 0; i < PLANE15_ORDER.length; i++) {
        const plane = PLANE15_ORDER[i];
        const pt = planeTransforms[plane];
        if (plane === 'P00_SKY_DOME' || plane === 'P14_THEATER_CURTAINS') {
          pt.outOpacity = 1;
          pt.inOpacity = 1;
          continue;
        }
        if (i <= 4) {
          pt.outOpacity = 1 - smoothstep(0.36, 0.52, rawProgress);
          pt.inOpacity = smoothstep(0.45, 0.64, rawProgress);
          continue;
        }
        const outSlide = smoothstep(0, 0.49, rawProgress);
        const inSlide = smoothstep(0.45, 1.0, rawProgress);
        pt.outX = -dirSign * outSlide * (1.1 + i * 0.22);
        pt.outOpacity = rawProgress < 0.49 ? 1.0 : 0.0;
        pt.inX = dirSign * (1 - inSlide) * (1.1 + i * 0.22);
        pt.inOpacity = rawProgress >= 0.49 ? 1.0 : 0.0;
      }
      break;
    }

    case 'stage-wings-slide': {
      // Theatrical framing wings (P11-P13) glide smoothly off/on stage while wide walls/floors hold bounds
      frame.cameraZPush = 0.65 * bell;
      frame.moodMix = smoothstep(0.25, 0.75, rawProgress);
      frame.veilDensity = Math.pow(bell, 1.15) * 0.56;

      for (let i = 0; i < PLANE15_ORDER.length; i++) {
        const plane = PLANE15_ORDER[i];
        const pt = planeTransforms[plane];
        if (plane === 'P00_SKY_DOME' || plane === 'P14_THEATER_CURTAINS') {
          pt.outOpacity = 1;
          pt.inOpacity = 1;
          continue;
        }

        if (i <= 2) {
          pt.outOpacity = 1 - smoothstep(0.35, 0.50, rawProgress);
          pt.inOpacity = smoothstep(0.45, 0.62, rawProgress);
          continue;
        }

        if (i <= 10) {
          const nudge = dirSign * 2.4;
          const outT = smoothstep(0.0, 0.48, rawProgress);
          const inT = smoothstep(0.48, 1.0, rawProgress);
          pt.outX = nudge * outT;
          pt.outOpacity = rawProgress < 0.48 ? 1.0 : 0.0;
          pt.inX = -nudge * (1 - inT);
          pt.inOpacity = rawProgress >= 0.48 ? 1.0 : 0.0;
          continue;
        }

        const laneSign = i % 2 === 0 ? dirSign : -dirSign;
        const travel = 15.0 + (i - 11) * 3.0;
        const outT = smoothstep(0.0, 0.48, rawProgress);
        const inT = smoothstep(0.32, 0.94, rawProgress);

        pt.outX = laneSign * outT * travel;
        pt.outY = -Math.sin(outT * Math.PI * 0.5) * 0.08;
        pt.outOpacity = rawProgress < 0.48 ? 1.0 : 0.0;

        pt.inX = -laneSign * (1 - inT) * travel;
        pt.inY = Math.sin((1 - inT) * Math.PI * 0.5) * 0.08;
        pt.inOpacity = rawProgress >= 0.48 ? 1.0 : 0.0;
      }
      break;
    }

    case 'palette-mood-morph': {
      // Seamless chromatic twilight/eclipse metamorphosis with solid opaque silhouettes
      frame.moodMix = smootherstep(0.05, 0.95, rawProgress);
      frame.cameraFovDelta = -2.0 * bell;
      frame.veilDensity = Math.pow(bell, 1.15) * 0.48;

      for (let i = 0; i < PLANE15_ORDER.length; i++) {
        const plane = PLANE15_ORDER[i];
        const pt = planeTransforms[plane];
        if (plane === 'P00_SKY_DOME' || plane === 'P14_THEATER_CURTAINS') {
          pt.outOpacity = 1;
          pt.inOpacity = 1;
          continue;
        }
        if (i <= 4) {
          pt.outOpacity = 1 - smoothstep(0.36, 0.52, rawProgress);
          pt.inOpacity = smoothstep(0.44, 0.62, rawProgress);
          continue;
        }
        pt.outOpacity = rawProgress < 0.49 ? 1.0 : 0.0;
        pt.inOpacity = rawProgress >= 0.49 ? 1.0 : 0.0;
        pt.inZ = -(1 - smoothstep(0.45, 1.0, rawProgress)) * 1.4;
      }
      break;
    }

    case 'depth-rack-bridge': {
      // Optical depth-of-field rack-focus bridge pulling distant landmarks forward cleanly
      frame.rackBlur = Math.pow(bell, 1.1) * 0.85;
      frame.cameraZPush = -2.2 * Math.sin(Math.PI * easedProgress);
      frame.cameraFovDelta = -2.8 * bell;
      frame.veilDensity = Math.pow(bell, 1.1) * 0.52;
      frame.moodMix = smoothstep(0.25, 0.78, rawProgress);

      for (let i = 0; i < PLANE15_ORDER.length; i++) {
        const plane = PLANE15_ORDER[i];
        const pt = planeTransforms[plane];
        if (plane === 'P00_SKY_DOME' || plane === 'P14_THEATER_CURTAINS') {
          pt.outOpacity = 1;
          pt.inOpacity = 1;
          continue;
        }
        if (i <= 4) {
          pt.outOpacity = 1 - smoothstep(0.36, 0.52, rawProgress);
          pt.inOpacity = smoothstep(0.44, 0.62, rawProgress);
          continue;
        }
        const outPhase = smoothstep(0, 0.49, rawProgress);
        const inPhase = smoothstep(0.44, 1.0, rawProgress);

        pt.outZ = outPhase * (3.2 + i * 0.5);
        pt.outOpacity = rawProgress < 0.49 ? 1.0 : 0.0;

        pt.inZ = -(1 - inPhase) * (8.5 - i * 0.35);
        pt.inOpacity = rawProgress >= 0.49 ? 1.0 : 0.0;
      }
      break;
    }

    case 'occluder-wipe': {
      // Continuous single-take camera wipe behind an L7/L6 foreground monolith & banner
      // Zero opacity cuts: mood & sky morph seamlessly while the foreground occluder crosses the lens
      frame.moodMix = smoothstep(0.32, 0.68, rawProgress);
      frame.veilDensity = Math.pow(bell, 1.35) * 0.24;
      frame.cameraFovDelta = -1.2 * bell;
      break;
    }

    case 'smoke-gate-charge': {
      // Continuous single-take Z-charge through shattered fortress timbers & billowing fire-smoke
      frame.moodMix = smoothstep(0.28, 0.72, rawProgress);
      frame.cameraZPush = -2.2 * Math.sin(Math.PI * easedProgress);
      frame.cameraFovDelta = 3.6 * bell;
      frame.veilDensity = Math.pow(bell, 1.1) * 0.42;
      frame.rackBlur = 0.0;
      break;
    }

    case 'ridge-crane-ascend': {
      // Continuous single-take vertical crane & forward push over a pine ridge into Ötüken dawn
      frame.moodMix = smootherstep(0.18, 0.85, rawProgress);
      frame.cameraZPush = -1.8 * Math.sin(Math.PI * easedProgress);
      frame.cameraFovDelta = 2.4 * bell;
      frame.veilDensity = Math.pow(bell, 1.2) * 0.38;
      break;
    }
  }

  syncLegacyPlaneAliases(planeTransforms);
  return frame;
}
