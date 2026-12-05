import * as THREE from 'three';
import type { CameraPose } from '../core/aspect.ts';
import type { CameraMoveSpec } from '../core/types.ts';

function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Evaluates a deterministic closed-form cinematic camera operator across 9 multiplane moves:
 * lateral-pan, dolly-in, z-tunnel-flythrough, dolly-out-reveal, crane-up, crane-down,
 * orbit-arc, dutch-push, and static-diorama.
 */
export function evaluateCameraMove(spec: CameraMoveSpec, t: number): CameraPose {
  const k = smootherstep(spec.startTime, spec.endTime, t);
  const bell = Math.sin(Math.PI * k);

  const baseAnchor = spec.anchor ?? [0, 0.25, 12.5];
  const baseTarget = spec.target ?? [0, 0.12, -10.0];
  const span = spec.span ?? 8.0;
  const startFov = spec.startFov ?? 36.0;
  const endFov = spec.endFov ?? startFov;
  const swayAmp = spec.swayAmp ?? 0.032;
  const swayFreq = spec.swayFreq ?? 0.48;

  const swayX = Math.sin(t * swayFreq) * swayAmp;
  const swayY = Math.cos(t * swayFreq * 0.72) * swayAmp * 0.45;

  let px = baseAnchor[0];
  let py = baseAnchor[1];
  let pz = baseAnchor[2];
  let lx = baseTarget[0];
  let ly = baseTarget[1];
  let lz = baseTarget[2];
  let fov = THREE.MathUtils.lerp(startFov, endFov, k);
  let roll = 0;
  const focusZ = spec.focusZ ?? baseTarget[2];

  switch (spec.kind) {
    case 'lateral-pan': {
      px += (k - 0.5) * span;
      lx += (k - 0.5) * span;
      break;
    }
    case 'dolly-in': {
      pz -= k * span;
      fov = THREE.MathUtils.lerp(startFov, endFov === startFov ? startFov - 4.0 : endFov, k);
      break;
    }
    case 'z-tunnel-flythrough': {
      const zTravel = k * span;
      pz -= zTravel;
      lz = Math.min(baseTarget[2] - zTravel * 0.6, pz - 12.0);
      px += Math.sin(k * Math.PI * 1.5) * 0.35;
      py += Math.sin(k * Math.PI) * 0.18;
      fov = startFov + bell * 4.2;
      break;
    }
    case 'dolly-out-reveal': {
      pz -= (1 - k) * span;
      fov = THREE.MathUtils.lerp(endFov === startFov ? startFov - 4.0 : startFov, endFov, k);
      break;
    }
    case 'crane-up': {
      py += k * span;
      ly += k * span * 0.62;
      break;
    }
    case 'crane-down': {
      py += (1 - k) * span;
      ly += (1 - k) * span * 0.62;
      break;
    }
    case 'orbit-arc': {
      const maxAngle = spec.roll ?? 0.24;
      const theta = (k - 0.5) * maxAngle * 2.0;
      const dz = baseAnchor[2] - baseTarget[2];
      const dx = baseAnchor[0] - baseTarget[0];
      const radius = Math.hypot(dx, dz);
      const baseTheta = Math.atan2(dx, dz);
      px = baseTarget[0] + Math.sin(baseTheta + theta) * radius;
      pz = baseTarget[2] + Math.cos(baseTheta + theta) * radius;
      py += bell * 0.35;
      roll = -theta * 0.14;
      break;
    }
    case 'dutch-push': {
      pz -= k * span;
      roll = THREE.MathUtils.lerp(0, spec.roll ?? 0.085, Math.sin(k * Math.PI * 0.5));
      fov = THREE.MathUtils.lerp(startFov, endFov === startFov ? startFov - 5.0 : endFov, k);
      break;
    }
    case 'static-diorama':
    default: {
      break;
    }
  }

  return {
    position: new THREE.Vector3(px + swayX, py + swayY, pz),
    lookAt: new THREE.Vector3(lx + swayX * 0.35, ly + swayY * 0.25, lz),
    fov: THREE.MathUtils.clamp(fov, 22, 74),
    roll,
    focusZ,
  };
}
