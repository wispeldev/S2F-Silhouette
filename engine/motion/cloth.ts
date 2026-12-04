import * as THREE from 'three';
import { fbm1D } from '../core/rng.ts';
import { BridgePlankRecord, SuspensionBridgeRig } from '../procedural/architecture.ts';
import { tagSilhouetteGeometry } from '../procedural/terrain.ts';

export interface CloakMeshOptions {
  topWidth: number;
  bottomWidth: number;
  height: number;
  rows?: number;
  cols?: number;
  taperCurve?: number;
}

export interface ScarfMeshOptions {
  length: number;
  baseWidth: number;
  tipWidth?: number;
  segments?: number;
}

export interface ClothUpdateOptions {
  t: number;
  velocityX?: number;
  facing?: 1 | -1;
  windStrength?: number;
  flutterSpeed?: number;
  dragFactor?: number;
  phase?: number;
}

export interface PendulumParams {
  amplitude: number;
  freq: number;
  phase: number;
  gustAmp?: number;
}

/**
 * Builds a subdivided 2D cloak/robe geometry whose top edge stays pinned at y=0,
 * hugging the front chest/thigh line while trailing gracefully at the back hem.
 */
export function createCloakGeometry(options: CloakMeshOptions): THREE.BufferGeometry {
  const {
    topWidth = 0.28,
    bottomWidth = 0.44,
    height,
    rows = 10,
    cols = 4,
    taperCurve = 1.1,
  } = options;

  const geo = new THREE.PlaneGeometry(1, 1, cols, rows);
  const pos = geo.getAttribute('position');
  const rest = new Float32Array(pos.count * 3);
  const weights = new Float32Array(pos.count);
  const trailWeights = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i) + 0.5; // 0 (back edge) .. 1 (front edge)
    const ny = 0.5 - pos.getY(i); // 0 at shoulder .. 1 at bottom hem
    const halfW = THREE.MathUtils.lerp(
      Math.min(topWidth, 0.28) * 0.5,
      Math.min(bottomWidth, 0.46) * 0.5,
      Math.pow(ny, taperCurve)
    );

    // Keep front edge aligned near torso/legs while back edge flares slightly backward
    const frontX = THREE.MathUtils.lerp(0.11, 0.14, ny);
    const backX = -halfW * 1.45 - 0.05;
    const x = THREE.MathUtils.lerp(backX, frontX, nx);
    const hemDip = Math.sin(nx * Math.PI) * 0.045 * ny;
    const y = -ny * height - hemDip;

    pos.setXYZ(i, x, y, 0);
    rest[i * 3 + 0] = x;
    rest[i * 3 + 1] = y;
    rest[i * 3 + 2] = 0;
    weights[i] = ny;
    // Back edge (nx=0) billows freely; front edge (nx=1) stays close to legs
    trailWeights[i] = ny * THREE.MathUtils.lerp(1.0, 0.18, nx);
  }

  geo.setAttribute('aClothWeight', new THREE.BufferAttribute(weights, 1));
  geo.setAttribute('aTrailWeight', new THREE.BufferAttribute(trailWeights, 1));
  geo.userData.restPositions = rest;
  geo.computeVertexNormals();
  tagSilhouetteGeometry(geo, { windWeight: 0, emissive: 0 });
  return geo;
}

/**
 * Builds a subdivided scarf ribbon geometry anchored at (0, 0) that drapes downward
 * along the back under gravity at rest and billows gracefully when moving.
 */
export function createScarfGeometry(options: ScarfMeshOptions): THREE.BufferGeometry {
  const { length, baseWidth, tipWidth = baseWidth * 0.35, segments = 12 } = options;
  const geo = new THREE.PlaneGeometry(1, 1, segments, 2);
  const pos = geo.getAttribute('position');
  const rest = new Float32Array(pos.count * 3);
  const weights = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5; // 0 at neck collar .. 1 at scarf tail
    const v = pos.getY(i); // -0.5 .. +0.5
    const halfW = THREE.MathUtils.lerp(baseWidth * 0.5, tipWidth * 0.5, u);

    // Natural gravity drape down the back (-X, -Y) rather than a horizontal stick
    const x = -Math.pow(u, 0.85) * length * 0.34;
    const y = -Math.pow(u, 1.15) * length * 0.82 + v * 2 * halfW;

    pos.setXYZ(i, x, y, 0);
    rest[i * 3 + 0] = x;
    rest[i * 3 + 1] = y;
    rest[i * 3 + 2] = 0;
    weights[i] = u;
  }

  geo.setAttribute('aClothWeight', new THREE.BufferAttribute(weights, 1));
  geo.userData.restPositions = rest;
  geo.userData.scarfLength = length;
  geo.computeVertexNormals();
  tagSilhouetteGeometry(geo, { windWeight: 0, emissive: 0 });
  return geo;
}

/**
 * Deterministically updates cloak/robe vertices based solely on time t and velocityX.
 * Keeps front silhouette anchored near legs while trailing hem flows softly behind.
 */
export function updateCloakCloth(mesh: THREE.Mesh, opts: ClothUpdateOptions): void {
  const geo = mesh.geometry;
  const rest = geo.userData.restPositions as Float32Array | undefined;
  const weightAttr = geo.getAttribute('aClothWeight') as THREE.BufferAttribute | undefined;
  const trailAttr = geo.getAttribute('aTrailWeight') as THREE.BufferAttribute | undefined;
  const pos = geo.getAttribute('position');
  if (!rest || !weightAttr || !pos) return;

  const {
    t,
    velocityX = 0,
    windStrength = 0.14,
    flutterSpeed = 4.0,
    dragFactor = 0.14,
    phase = 0,
  } = opts;

  const speedMag = Math.abs(velocityX);
  const gust = (fbm1D(t * 0.65 + phase, 3, 409) - 0.38) * windStrength * 0.65;
  const speedTrail = -THREE.MathUtils.clamp(speedMag * dragFactor, 0, 0.2);

  for (let i = 0; i < pos.count; i++) {
    const w = weightAttr.getX(i);
    const tw = trailAttr ? trailAttr.getX(i) : w;
    const rx = rest[i * 3 + 0];
    const ry = rest[i * 3 + 1];
    const rz = rest[i * 3 + 2];

    const wave1 = Math.sin(t * flutterSpeed - w * 4.2 + phase);
    const wave2 = Math.cos(t * (flutterSpeed * 1.6) - w * 6.8 + phase * 1.7) * 0.35;
    const ripple = (wave1 + wave2) * (0.028 + Math.min(0.05, speedMag * 0.025) + windStrength * 0.25);

    const dx = Math.pow(tw, 1.2) * (speedTrail + gust) + tw * ripple;
    const dy = Math.abs(speedTrail) * 0.14 * tw + tw * wave2 * 0.018;
    const dz = tw * Math.sin(t * 2.8 - w * 3.2 + phase) * 0.015;

    pos.setXYZ(i, rx + dx, ry + dy, rz + dz);
  }
  pos.needsUpdate = true;
}

/**
 * Deterministically updates trailing scarf ribbon vertices as a pure function of t and velocityX.
 * Drapes downward along the hero's back when idle/paused and trails gracefully while walking.
 */
export function updateScarfRibbon(mesh: THREE.Mesh, opts: ClothUpdateOptions): void {
  const geo = mesh.geometry;
  const rest = geo.userData.restPositions as Float32Array | undefined;
  const weightAttr = geo.getAttribute('aClothWeight') as THREE.BufferAttribute | undefined;
  const pos = geo.getAttribute('position');
  if (!rest || !weightAttr || !pos) return;

  const {
    t,
    velocityX = 0,
    windStrength = 0.15,
    flutterSpeed = 4.8,
    phase = 1.1,
  } = opts;

  const speedRatio = THREE.MathUtils.clamp(Math.abs(velocityX) / 1.35, 0, 1);
  const breeze = (fbm1D(t * 0.75 + phase, 2, 719) - 0.25) * windStrength;
  const streamAmount = THREE.MathUtils.clamp(speedRatio * 0.85 + Math.max(0, breeze) * 1.2, 0, 1);

  for (let i = 0; i < pos.count; i++) {
    const w = weightAttr.getX(i);
    const rx = rest[i * 3 + 0];
    const ry = rest[i * 3 + 1];
    const rz = rest[i * 3 + 2];

    const waveAmp = THREE.MathUtils.lerp(0.025, 0.075, streamAmount);
    const sWave =
      Math.sin(t * flutterSpeed - w * 4.8 + phase) * waveAmp +
      Math.sin(t * flutterSpeed * 1.8 - w * 7.5) * waveAmp * 0.35;

    // When moving, scarf streams backward (-X) and lifts smoothly into an S-curve
    const dx = -Math.pow(w, 1.1) * (0.36 * speedRatio + Math.max(0, breeze) * 0.35);
    const dy = Math.pow(w, 1.25) * (0.32 * speedRatio + Math.max(0, breeze) * 0.22) + w * sWave;

    pos.setXYZ(i, rx + dx, ry + dy, rz);
  }
  pos.needsUpdate = true;
}

/**
 * Pure analytical pendulum angle at time t.
 */
export function evaluatePendulumAngle(t: number, params: PendulumParams): number {
  const gust = params.gustAmp ?? 0.03;
  return (
    params.amplitude * Math.sin(params.freq * t + params.phase) +
    gust * Math.sin(params.freq * 0.41 * t + params.phase * 1.9)
  );
}

/**
 * Deterministically rotates a hanging street lantern or handheld lantern pivot.
 */
export function updateLanternSwing(
  pivot: THREE.Object3D,
  t: number,
  options: { velocityX?: number; facing?: 1 | -1; baseAmplitude?: number; freq?: number; phase?: number } = {}
): void {
  const {
    velocityX = 0,
    facing = 1,
    baseAmplitude = 0.08,
    freq = 2.1,
    phase = 0,
  } = options;

  const walkImpulse = Math.sin(t * 5.2 + phase) * Math.min(0.14, Math.abs(velocityX) * 0.07);
  const velocityLag = THREE.MathUtils.clamp(-velocityX * facing * 0.12, -0.25, 0.25);
  const windSway = evaluatePendulumAngle(t, { amplitude: baseAmplitude, freq, phase, gustAmp: 0.025 });

  pivot.rotation.z = velocityLag + windSway + walkImpulse;
}

export interface BridgeLoad {
  x: number;
  mass: number;
  radius?: number;
}

/**
 * Evaluates vertical bridge deflection at world X from wind sway + all active character/mount masses.
 */
export function evaluateBridgeDeflection(
  x: number,
  t: number,
  loads: BridgeLoad[],
  options: {
    leftX: number;
    rightX: number;
    baseSagPerMass?: number;
    swayAmp?: number;
  }
): number {
  const { leftX, rightX, baseSagPerMass = 0.145, swayAmp = 0.014 } = options;
  if (x < leftX || x > rightX) return 0;

  const span = Math.max(1e-4, rightX - leftX);
  const u = (x - leftX) / span;
  const pin = Math.sin(u * Math.PI);
  const windSway = pin * Math.sin(t * 2.1 + x * 0.65) * swayAmp;

  let loadDeflection = 0;
  for (let i = 0; i < loads.length; i++) {
    const load = loads[i];
    if (load.x < leftX - 0.8 || load.x > rightX + 0.8) continue;
    const lu = THREE.MathUtils.clamp((load.x - leftX) / span, 0, 1);
    const loadPin = Math.sin(lu * Math.PI);
    const radius = load.radius ?? 1.45;
    const dx = x - load.x;

    const localDip = -load.mass * baseSagPerMass * loadPin * Math.exp(-Math.pow(dx / radius, 2));
    const catenaryPull = -load.mass * 0.032 * loadPin * pin;
    const gaitRipple =
      Math.sin(t * 7.2 - Math.abs(dx) * 2.1) *
      0.011 *
      Math.exp(-Math.abs(dx) * 0.55) *
      load.mass *
      loadPin;

    loadDeflection += localDip + catenaryPull + gaitRipple;
  }

  return THREE.MathUtils.clamp(windSway + loadDeflection, -0.62, 0.08);
}

/**
 * Deterministically deforms suspension bridge planks, continuous carrier/handrail cables,
 * and vertical dropper ropes under multiple weighted characters and mounts.
 */
export function updateSuspensionBridgePhysics(
  bridge: SuspensionBridgeRig,
  t: number,
  loads: BridgeLoad[],
  options: {
    baseSagPerMass?: number;
    swayAmp?: number;
  } = {}
): void {
  const { baseSagPerMass = 0.145, swayAmp = 0.014 } = options;
  const defOpts = {
    leftX: bridge.leftX,
    rightX: bridge.rightX,
    baseSagPerMass,
    swayAmp,
  };

  for (let i = 0; i < bridge.planks.length; i++) {
    const p = bridge.planks[i];
    const def = evaluateBridgeDeflection(p.x, t, loads, defOpts);
    const defL = evaluateBridgeDeflection(p.x - 0.12, t, loads, defOpts);
    const defR = evaluateBridgeDeflection(p.x + 0.12, t, loads, defOpts);
    p.mesh.position.y = p.baseY + def;
    p.mesh.rotation.z = p.baseRot + Math.atan((defR - defL) / 0.24);
  }

  for (let c = 0; c < bridge.cables.length; c++) {
    const cable = bridge.cables[c];
    const pos = cable.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const def = evaluateBridgeDeflection(cable.xCoords[v], t, loads, defOpts);
      pos.setY(v, cable.baseYCoords[v] + def * cable.flexFactor);
    }
    pos.needsUpdate = true;
  }

  for (let d = 0; d < bridge.droppers.length; d++) {
    const dr = bridge.droppers[d];
    const def = evaluateBridgeDeflection(dr.x, t, loads, defOpts);
    const curDeckY = dr.baseDeckY + def * 1.0;
    const curRailY = dr.baseRailY + def * 0.62;
    const len = Math.max(0.05, curRailY - curDeckY);
    dr.mesh.position.y = (curDeckY + curRailY) * 0.5;
    dr.mesh.scale.y = len;
  }
}

/**
 * Deterministically deflects suspension bridge planks beneath the hero's footsteps at (heroX, heroY).
 */
export function updateBridgePlankDeflection(
  planks: BridgePlankRecord[],
  t: number,
  heroX: number,
  options: {
    leftX: number;
    rightX: number;
    footRadius?: number;
    maxSag?: number;
    swayAmp?: number;
  }
): void {
  const {
    leftX,
    rightX,
    footRadius = 1.15,
    maxSag = 0.14,
    swayAmp = 0.018,
  } = options;

  const heroOnBridge = heroX >= leftX - 0.5 && heroX <= rightX + 0.5;
  const span = Math.max(1e-4, rightX - leftX);

  for (let i = 0; i < planks.length; i++) {
    const p = planks[i];
    const u = Math.max(0, Math.min(1, (p.x - leftX) / span));
    const breeze = Math.sin(u * Math.PI) * Math.sin(t * 2.3 + p.x * 0.75) * swayAmp;

    let footDeflect = 0;
    let footTilt = 0;
    if (heroOnBridge) {
      const dist = p.x - heroX;
      const absD = Math.abs(dist);
      if (absD < footRadius) {
        const k = 1 - absD / footRadius;
        const smooth = k * k * (3 - 2 * k);
        footDeflect = -maxSag * smooth;
        footTilt = (dist / footRadius) * 0.11 * smooth;
      }
    }

    p.mesh.position.y = p.baseY + breeze + footDeflect;
    p.mesh.rotation.z = p.baseRot + footTilt;
  }
}

export interface BannerRibbonOptions {
  length: number;
  baseWidth: number;
  tipWidth?: number;
  forkDepth?: number;
  segments?: number;
}

/**
 * Creates a subdivided pennant / horsehair Tuğ streamer anchored at (0, 0),
 * extending along -X (wind-trailing) with an optional swallowtail notch at the tip.
 */
export function createBannerRibbonGeometry(options: BannerRibbonOptions): THREE.BufferGeometry {
  const {
    length,
    baseWidth,
    tipWidth = baseWidth * 0.42,
    forkDepth = 0.22,
    segments = 14,
  } = options;

  const geo = new THREE.PlaneGeometry(1, 1, segments, 4);
  const pos = geo.getAttribute('position');
  const rest = new Float32Array(pos.count * 3);
  const weights = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5; // 0 at pole collar .. 1 at tip
    const v = pos.getY(i); // -0.5 .. +0.5
    const halfW = THREE.MathUtils.lerp(baseWidth * 0.5, tipWidth * 0.5, u);
    const forkIndent = u > 0.8 ? ((u - 0.8) / 0.2) * (1 - Math.abs(v) * 2) * forkDepth * length : 0;
    const x = -u * length + forkIndent;
    const y = v * 2 * halfW - Math.pow(u, 1.35) * 0.24 * length;

    pos.setXYZ(i, x, y, 0);
    rest[i * 3 + 0] = x;
    rest[i * 3 + 1] = y;
    rest[i * 3 + 2] = 0;
    weights[i] = u;
  }

  geo.setAttribute('aClothWeight', new THREE.BufferAttribute(weights, 1));
  geo.userData.restPositions = rest;
  geo.computeVertexNormals();
  tagSilhouetteGeometry(geo, { windWeight: 0, emissive: 0 });
  return geo;
}

/**
 * Deterministically whips a war banner or horsehair Tuğ ribbon in steppe gusts & movement.
 */
export function updateBannerRibbon(mesh: THREE.Mesh, opts: ClothUpdateOptions): void {
  const geo = mesh.geometry;
  const rest = geo.userData.restPositions as Float32Array | undefined;
  const weightAttr = geo.getAttribute('aClothWeight') as THREE.BufferAttribute | undefined;
  const pos = geo.getAttribute('position');
  if (!rest || !weightAttr || !pos) return;

  const {
    t,
    velocityX = 0,
    windStrength = 0.28,
    flutterSpeed = 6.2,
    phase = 0.5,
  } = opts;

  const gust = 0.65 + 0.35 * fbm1D(t * 0.8 + phase, 2, 913);
  const lift = THREE.MathUtils.clamp(windStrength * gust + Math.abs(velocityX) * 0.14, 0, 0.55);

  for (let i = 0; i < pos.count; i++) {
    const w = weightAttr.getX(i);
    const rx = rest[i * 3 + 0];
    const ry = rest[i * 3 + 1];
    const rz = rest[i * 3 + 2];

    const wave =
      Math.sin(t * flutterSpeed - w * 5.6 + phase) * 0.14 +
      Math.sin(t * flutterSpeed * 1.85 - w * 9.2 + phase) * 0.055;
    const dy = Math.pow(w, 1.15) * lift * 0.45 + w * wave * (0.6 + lift);
    const dx = -Math.pow(w, 1.2) * lift * 0.18;
    pos.setXYZ(i, rx + dx, ry + dy, rz);
  }
  pos.needsUpdate = true;
}

/**
 * Builds a flowing multi-segment horse tail geometry anchored at croup (0, 0).
 */
export function createHorseTailGeometry(length = 0.72): THREE.BufferGeometry {
  return createScarfGeometry({
    length,
    baseWidth: 0.12,
    tipWidth: 0.03,
    segments: 10,
  });
}

/**
 * Deterministically streams a horse tail based on gallop speed and time t.
 */
export function updateHorseTail(mesh: THREE.Mesh, opts: ClothUpdateOptions): void {
  updateScarfRibbon(mesh, {
    ...opts,
    flutterSpeed: opts.flutterSpeed ?? 6.5,
    windStrength: opts.windStrength ?? 0.24,
  });
}
