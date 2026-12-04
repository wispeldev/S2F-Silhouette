import * as THREE from 'three';
import { WalkHeightFn } from '../core/types.ts';
import { getWalkSlope, tagSilhouetteGeometry } from '../procedural/terrain.ts';
import {
  createBannerRibbonGeometry,
  createHorseTailGeometry,
  updateBannerRibbon,
  updateCloakCloth,
  updateHorseTail,
} from './cloth.ts';
import { LimbIKChain, markCastShadow } from './rig.ts';
import {
  createHowlingBozkurtTexture,
  createPainterlyQuadMesh,
  createSoaringEagleTexture,
  createWarhorseTorsoTexture,
  createWolfTorsoTexture,
} from '../procedural/painterly.ts';

export interface WingedCreatureRig {
  root: THREE.Group;
  body: THREE.Group;
  headPivot: THREE.Group;
  tailPivot: THREE.Group;
  leftInnerWing: THREE.Group;
  leftOuterWing: THREE.Group;
  rightInnerWing: THREE.Group;
  rightOuterWing: THREE.Group;
  baseScale: number;
}

export interface WingedFlightInput {
  t: number;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  flapFreq?: number;
  flapAmp?: number;
  glideRatio?: number;
  headLookAngle?: number;
  facing?: 1 | -1;
}

export interface QuadrupedRig {
  root: THREE.Group;
  body: THREE.Group;
  neckPivot: THREE.Group;
  frontLeg: THREE.Group;
  backLeg: THREE.Group;
  baseScale: number;
}

export interface QuadrupedWalkInput {
  t: number;
  x: number;
  velocityX: number;
  facing: 1 | -1;
  heightFn: WalkHeightFn;
  strideFreq?: number;
}

export interface SideProfileEagleRig {
  root: THREE.Group;
  body: THREE.Group;
  headPivot: THREE.Group;
  tailPivot: THREE.Group;
  nearShoulder: THREE.Group;
  nearWrist: THREE.Group;
  farShoulder: THREE.Group;
  farWrist: THREE.Group;
  baseScale: number;
}

export interface EquineLegChain {
  hipPivot: THREE.Group;
  kneePivot: THREE.Group;
  upperLength: number;
  lowerLength: number;
  isFore: boolean;
}

export interface WarhorseRig {
  root: THREE.Group;
  body: THREE.Group;
  neckPivot: THREE.Group;
  headPivot: THREE.Group;
  tailMesh: THREE.Mesh;
  nearFore: EquineLegChain;
  farFore: EquineLegChain;
  nearHind: EquineLegChain;
  farHind: EquineLegChain;
  riderGroup?: THREE.Group;
  riderCloak?: THREE.Mesh;
  riderBanner?: THREE.Mesh;
  riderTorchCore?: THREE.Mesh;
  baseScale: number;
}

export interface WarhorseGallopInput {
  t: number;
  x: number;
  velocityX: number;
  facing: 1 | -1;
  heightFn: WalkHeightFn;
  strideLength?: number;
  windStrength?: number;
}

export interface BozkurtWolfRig {
  root: THREE.Group;
  body: THREE.Group;
  chestPivot: THREE.Group;
  neckPivot: THREE.Group;
  headPivot: THREE.Group;
  tailPivot: THREE.Group;
  nearFore: LimbIKChain;
  farFore: LimbIKChain;
  nearHind: LimbIKChain;
  farHind: LimbIKChain;
  baseScale: number;
}

export type BozkurtMode = 'trot' | 'leap' | 'howl';

export interface BozkurtMotionInput {
  t: number;
  x: number;
  velocityX?: number;
  facing?: 1 | -1;
  heightFn: WalkHeightFn;
  mode?: BozkurtMode;
  strideLength?: number;
  howlIntensity?: number; // 0..1
}

function createFeatherWingGeometry(
  span: number,
  chord: number,
  direction: -1 | 1,
  featherCount: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, chord * 0.45);
  shape.quadraticCurveTo(direction * span * 0.5, chord * 0.65, direction * span, chord * 0.15);

  for (let f = featherCount; f >= 1; f--) {
    const u = f / featherCount;
    const tipX = direction * span * u;
    const tipY = -chord * (0.28 + (1 - u) * 0.35);
    const notchX = direction * span * (u - 0.5 / featherCount);
    const notchY = tipY + chord * 0.18;
    shape.lineTo(tipX, tipY);
    if (f > 1) shape.lineTo(notchX, notchY);
  }

  shape.quadraticCurveTo(direction * span * 0.2, -chord * 0.55, 0, -chord * 0.4);
  shape.closePath();

  return tagSilhouetteGeometry(new THREE.ShapeGeometry(shape, 4));
}

/**
 * Articulated procedural winged owl rig for 2.5D shadow-theater flight and perching.
 */
export function createProceduralOwlRig(
  silhouetteMaterial: THREE.Material,
  emissiveMaterial?: THREE.Material,
  options: { scale?: number } = {}
): WingedCreatureRig {
  const scale = options.scale ?? 1.0;
  const root = new THREE.Group();
  root.name = 'ClockmakersOwlRig';

  const body = new THREE.Group();
  root.add(body);

  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(0, 0.24);
  bodyShape.quadraticCurveTo(0.2, 0.14, 0.16, -0.18);
  bodyShape.quadraticCurveTo(0, -0.34, -0.16, -0.18);
  bodyShape.quadraticCurveTo(-0.2, 0.14, 0, 0.24);
  bodyShape.closePath();
  body.add(
    new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(bodyShape, 8)), silhouetteMaterial)
  );

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.24, -0.01);
  const tailShape = new THREE.Shape();
  tailShape.moveTo(-0.07, 0);
  tailShape.lineTo(-0.19, -0.24);
  tailShape.lineTo(-0.06, -0.21);
  tailShape.lineTo(0, -0.28);
  tailShape.lineTo(0.06, -0.21);
  tailShape.lineTo(0.19, -0.24);
  tailShape.lineTo(0.07, 0);
  tailShape.closePath();
  tailPivot.add(
    new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(tailShape, 2)), silhouetteMaterial)
  );
  body.add(tailPivot);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.22, 0.02);
  const headShape = new THREE.Shape();
  headShape.moveTo(-0.14, -0.02);
  headShape.quadraticCurveTo(-0.16, 0.12, -0.12, 0.24);
  headShape.lineTo(-0.18, 0.34);
  headShape.lineTo(-0.06, 0.24);
  headShape.quadraticCurveTo(0, 0.26, 0.06, 0.24);
  headShape.lineTo(0.18, 0.34);
  headShape.lineTo(0.12, 0.24);
  headShape.quadraticCurveTo(0.16, 0.12, 0.14, -0.02);
  headShape.closePath();
  headPivot.add(
    new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(headShape, 6)), silhouetteMaterial)
  );

  if (emissiveMaterial) {
    for (const ex of [-0.055, 0.055]) {
      const eye = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.CircleGeometry(0.022, 10), { emissive: 1 }),
        emissiveMaterial
      );
      eye.position.set(ex, 0.12, 0.015);
      headPivot.add(eye);
    }
  }
  body.add(headPivot);

  const buildWing = (dir: -1 | 1) => {
    const inner = new THREE.Group();
    inner.position.set(dir * 0.12, 0.12, -0.005);
    inner.add(new THREE.Mesh(createFeatherWingGeometry(0.42, 0.26, dir, 4), silhouetteMaterial));

    const outer = new THREE.Group();
    outer.position.set(dir * 0.4, 0.04, 0);
    outer.add(new THREE.Mesh(createFeatherWingGeometry(0.48, 0.22, dir, 5), silhouetteMaterial));
    inner.add(outer);

    body.add(inner);
    return { inner, outer };
  };

  const left = buildWing(-1);
  const right = buildWing(1);
  root.scale.setScalar(scale);

  return {
    root,
    body,
    headPivot,
    tailPivot,
    leftInnerWing: left.inner,
    leftOuterWing: left.outer,
    rightInnerWing: right.inner,
    rightOuterWing: right.outer,
    baseScale: scale,
  };
}

export function wrapUnifiedWingedCreature(
  unifiedModel: THREE.Object3D,
  options: { scale?: number } = {}
): WingedCreatureRig {
  const scale = options.scale ?? 1.0;
  const root = new THREE.Group();
  root.name = 'UnifiedWingedCreatureRig';

  const body = new THREE.Group();
  body.add(unifiedModel);
  root.add(body);

  const headPivot = new THREE.Group();
  const tailPivot = new THREE.Group();
  const leftInnerWing = new THREE.Group();
  const leftOuterWing = new THREE.Group();
  const rightInnerWing = new THREE.Group();
  const rightOuterWing = new THREE.Group();
  leftInnerWing.add(leftOuterWing);
  rightInnerWing.add(rightOuterWing);
  body.add(headPivot, tailPivot, leftInnerWing, rightInnerWing);

  root.scale.setScalar(scale);
  return {
    root,
    body,
    headPivot,
    tailPivot,
    leftInnerWing,
    leftOuterWing,
    rightInnerWing,
    rightOuterWing,
    baseScale: scale,
  };
}

export function updateWingedCreature(rig: WingedCreatureRig, input: WingedFlightInput): void {
  const {
    t,
    x,
    y,
    vx = 1,
    vy = 0,
    flapFreq = 5.8,
    flapAmp = 0.62,
    glideRatio = 0.35,
    headLookAngle = 0,
    facing = vx >= 0 ? 1 : -1,
  } = input;

  rig.root.position.set(x, y, rig.root.position.z);
  rig.root.scale.x = facing * rig.baseScale;
  rig.root.scale.y = rig.baseScale;

  const glideCycle = 0.5 + 0.5 * Math.sin(t * 0.85 + 0.6);
  const flapEnvelope = THREE.MathUtils.smoothstep(glideCycle, glideRatio * 0.75, glideRatio + 0.25);

  const phase = t * flapFreq;
  const beat = Math.sin(phase) + 0.22 * Math.sin(phase * 2 - 0.5);
  const outerLag = Math.sin(phase - 0.65) + 0.22 * Math.sin((phase - 0.65) * 2 - 0.5);

  const innerAngle = beat * flapAmp * flapEnvelope + 0.14 * (1 - flapEnvelope);
  const outerAngle = outerLag * flapAmp * 0.55 * flapEnvelope - 0.08 * (1 - flapEnvelope);

  rig.rightInnerWing.rotation.z = innerAngle;
  rig.rightOuterWing.rotation.z = outerAngle;
  rig.leftInnerWing.rotation.z = -innerAngle;
  rig.leftOuterWing.rotation.z = -outerAngle;

  rig.body.position.y = -beat * 0.045 * flapEnvelope;

  const speed = Math.hypot(vx, vy);
  const climbAngle = speed > 0.05 ? Math.atan2(vy, Math.abs(vx) + 0.25) : 0;
  rig.body.rotation.z = THREE.MathUtils.clamp(climbAngle * 0.45, -0.35, 0.35);

  rig.headPivot.rotation.z = headLookAngle + Math.sin(t * 1.45) * 0.09 - rig.body.rotation.z * 0.4;
  rig.tailPivot.rotation.z = -rig.body.rotation.z * 0.5 + Math.sin(t * 2.1) * 0.06;
}

export function evaluateSoaringPath(
  t: number,
  startT: number,
  endT: number,
  startPos: [number, number],
  endPos: [number, number],
  arcHeight = 1.4
): { x: number; y: number; vx: number; vy: number } {
  const dur = Math.max(1e-4, endT - startT);
  const u = THREE.MathUtils.clamp((t - startT) / dur, 0, 1);
  const x = THREE.MathUtils.lerp(startPos[0], endPos[0], u);
  const baseY = THREE.MathUtils.lerp(startPos[1], endPos[1], u);
  const y = baseY + Math.sin(u * Math.PI) * arcHeight + Math.sin(t * 1.3) * 0.18;

  const vx = (endPos[0] - startPos[0]) / dur;
  const vy =
    (endPos[1] - startPos[1]) / dur +
    (Math.PI / dur) * Math.cos(u * Math.PI) * arcHeight +
    1.3 * Math.cos(t * 1.3) * 0.18;

  return { x, y, vx, vy };
}

export function createQuadrupedCaravanRig(
  silhouetteMaterial: THREE.Material,
  options: { scale?: number; customBody?: THREE.Object3D } = {}
): QuadrupedRig {
  const scale = options.scale ?? 1.0;
  const root = new THREE.Group();
  root.name = 'QuadrupedCaravanRig';

  const body = new THREE.Group();
  root.add(body);

  const neckPivot = new THREE.Group();
  const frontLeg = new THREE.Group();
  const backLeg = new THREE.Group();

  if (options.customBody) {
    body.add(options.customBody);
  } else {
    const torsoShape = new THREE.Shape();
    torsoShape.moveTo(-0.62, 0.72);
    torsoShape.quadraticCurveTo(-0.42, 1.15, -0.05, 1.24);
    torsoShape.quadraticCurveTo(0.32, 1.15, 0.5, 0.88);
    torsoShape.quadraticCurveTo(0.54, 0.56, 0.25, 0.54);
    torsoShape.lineTo(-0.44, 0.56);
    torsoShape.quadraticCurveTo(-0.65, 0.58, -0.62, 0.72);
    torsoShape.closePath();
    body.add(
      new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(torsoShape, 8)), silhouetteMaterial)
    );

    neckPivot.position.set(0.45, 0.78, 0.01);
    const neckShape = new THREE.Shape();
    neckShape.moveTo(-0.08, -0.06);
    neckShape.quadraticCurveTo(0.18, -0.04, 0.3, 0.36);
    neckShape.lineTo(0.48, 0.38);
    neckShape.lineTo(0.46, 0.26);
    neckShape.lineTo(0.28, 0.24);
    neckShape.quadraticCurveTo(0.12, 0.06, -0.04, 0.08);
    neckShape.closePath();
    neckPivot.add(
      new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(neckShape, 6)), silhouetteMaterial)
    );
    body.add(neckPivot);

    const buildQuadLeg = (xPos: number, pivot: THREE.Group) => {
      pivot.position.set(xPos, 0.62, 0);
      const legGeo = tagSilhouetteGeometry(new THREE.PlaneGeometry(0.1, 0.64));
      const legMesh = new THREE.Mesh(legGeo, silhouetteMaterial);
      legMesh.position.set(0, -0.32, 0);
      pivot.add(legMesh);
      body.add(pivot);
    };
    buildQuadLeg(0.32, frontLeg);
    buildQuadLeg(-0.36, backLeg);
  }

  body.add(neckPivot);
  root.scale.setScalar(scale);
  return { root, body, neckPivot, frontLeg, backLeg, baseScale: scale };
}

export function updateQuadrupedCaravan(rig: QuadrupedRig, input: QuadrupedWalkInput): void {
  const { t, x, velocityX, facing, heightFn, strideFreq = 3.6 } = input;
  const speed = Math.abs(velocityX);
  const walkAmp = Math.min(1, speed / 0.3);

  rig.root.position.x = x;
  rig.root.position.y = heightFn(x);
  rig.root.scale.x = facing * rig.baseScale;
  rig.root.scale.y = rig.baseScale;

  const slope = getWalkSlope(heightFn, x) * facing;
  const gait = Math.sin(t * strideFreq) * 0.26 * walkAmp;

  rig.body.rotation.z = slope * 0.65 + Math.sin(t * strideFreq * 2) * 0.025 * walkAmp;
  rig.body.position.y = Math.abs(Math.sin(t * strideFreq)) * 0.03 * walkAmp;
  rig.neckPivot.rotation.z = Math.sin(t * strideFreq + 0.8) * 0.08 * walkAmp - slope * 0.3;
  rig.frontLeg.rotation.z = gait;
  rig.backLeg.rotation.z = -gait;
}

// ═══════════════════════════════════════════════════════════════════════════════
// V2 ANATOMICAL CREATURES: Side-Profile Eagle, 4-Legged Warhorse, 4-Legged Bozkurt
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Creates a true side-profile soaring Steppe Eagle with hooked beak, fanned tail,
 * and 2-joint articulated near/far wings (elbow + wrist primary feather splay).
 */
export function createSideProfileEagleRig(
  silhouetteMaterial: THREE.Material,
  options: { scale?: number; castShadow?: boolean } = {}
): SideProfileEagleRig {
  const { scale = 1.0, castShadow = true } = options;
  const root = new THREE.Group();
  root.name = 'SideProfileEagleRig';

  const body = new THREE.Group();
  root.add(body);

  // 3/4-profile banking Steppe Eagle with splayed primary wingtips & subtle feather rim
  const eagleTex = createSoaringEagleTexture();
  const eagleH = 1.18;
  const eagleW = eagleH * (1024 / 640);
  const eagleMesh = createPainterlyQuadMesh(eagleTex, eagleW, eagleH, silhouetteMaterial, {
    anchorX: 0.5,
    anchorY: 0.45,
    castShadow,
    name: 'EagleSoaring34Silhouette',
  });
  body.add(eagleMesh);

  const headPivot = new THREE.Group();
  const tailPivot = new THREE.Group();
  const nearShoulder = new THREE.Group();
  const nearWrist = new THREE.Group();
  const farShoulder = new THREE.Group();
  const farWrist = new THREE.Group();

  root.scale.setScalar(scale);
  if (castShadow) markCastShadow(root, true);

  return {
    root,
    body,
    headPivot,
    tailPivot,
    nearShoulder,
    nearWrist,
    farShoulder,
    farWrist,
    baseScale: scale,
  };
}

/**
 * Deterministically animates a soaring eagle with smooth wing-beat dihedral flex,
 * thermal glide pauses, and aerodynamic pitch.
 */
export function updateSideProfileEagle(rig: SideProfileEagleRig, input: WingedFlightInput): void {
  const {
    t,
    x,
    y,
    vx = 1.5,
    vy = 0,
    flapFreq = 4.2,
    glideRatio = 0.44,
    facing = vx >= 0 ? 1 : -1,
  } = input;

  rig.root.position.set(x, y, rig.root.position.z);
  rig.root.scale.x = facing * rig.baseScale;
  rig.root.scale.y = rig.baseScale;

  const glideWave = 0.5 + 0.5 * Math.sin(t * 0.72 + 0.4);
  const flapEnv = THREE.MathUtils.smoothstep(glideWave, glideRatio * 0.65, glideRatio + 0.25);

  const phase = t * flapFreq;
  const stroke = Math.sin(phase);

  // Subtle vertical dihedral wing-beat flex & thermal lift bounce
  rig.body.scale.y = 1.0 + stroke * 0.16 * flapEnv;
  rig.body.position.y = Math.max(0, -stroke) * 0.045 * flapEnv;

  const speed = Math.hypot(vx, vy);
  const pitch = speed > 0.05 ? Math.atan2(vy, Math.abs(vx) + 0.35) : 0;
  rig.body.rotation.z = THREE.MathUtils.clamp(pitch * 0.65 + stroke * 0.05 * flapEnv, -0.45, 0.45);
}

function createEquineLegChain(
  material: THREE.Material,
  opts: {
    upperLength: number;
    lowerLength: number;
    isFore: boolean;
    x: number;
    y: number;
    z: number;
  }
): EquineLegChain {
  const { upperLength, lowerLength, isFore, x, y, z } = opts;
  const hipPivot = new THREE.Group();
  hipPivot.position.set(x, y, z);

  // Tapered muscular upper leg (forearm for foreleg, muscular gaskin thigh for hindleg)
  const upperShape = new THREE.Shape();
  const topW = isFore ? 0.115 : 0.155;
  const midW = isFore ? 0.056 : 0.068;
  upperShape.moveTo(-topW * 0.95, 0.08);
  upperShape.quadraticCurveTo(0, 0.14, topW * 0.95, 0.08);
  upperShape.bezierCurveTo(topW, -upperLength * 0.35, midW * 1.2, -upperLength * 0.72, midW, -upperLength);
  upperShape.lineTo(-midW, -upperLength);
  upperShape.bezierCurveTo(-midW * 1.15, -upperLength * 0.72, -topW, -upperLength * 0.35, -topW * 0.95, 0.08);
  upperShape.closePath();

  const upperMesh = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(upperShape, 5), { surfaceType: 'burnished-armor' }),
    material
  );
  hipPivot.add(upperMesh);

  const kneePivot = new THREE.Group();
  kneePivot.position.set(0, -upperLength, 0);
  hipPivot.add(kneePivot);

  // Slender cannon bone + fetlock joint + sculpted angled hoof resting at y = -lowerLength
  const lowerShape = new THREE.Shape();
  const kneeW = isFore ? 0.046 : 0.054;
  const ankleW = 0.028;
  lowerShape.moveTo(-kneeW, 0.03);
  lowerShape.quadraticCurveTo(0, 0.055, kneeW, 0.03);
  lowerShape.lineTo(ankleW, -lowerLength * 0.76);
  lowerShape.lineTo(ankleW + 0.015, -lowerLength * 0.88);
  lowerShape.lineTo(ankleW + 0.056, -lowerLength);
  lowerShape.lineTo(-ankleW - 0.024, -lowerLength);
  lowerShape.lineTo(-ankleW - 0.008, -lowerLength * 0.85);
  lowerShape.lineTo(-ankleW, -lowerLength * 0.72);
  lowerShape.closePath();

  const lowerMesh = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(lowerShape, 4), { surfaceType: 'burnished-armor' }),
    material
  );
  kneePivot.add(lowerMesh);

  return { hipPivot, kneePivot, upperLength, lowerLength, isFore };
}

function createLupineLegChain(
  material: THREE.Material,
  opts: {
    upperLength: number;
    lowerLength: number;
    isFore: boolean;
    x: number;
    y: number;
    z: number;
  }
): LimbIKChain {
  const { upperLength, lowerLength, isFore, x, y, z } = opts;
  const hipPivot = new THREE.Group();
  hipPivot.position.set(x, y, z);

  const topW = isFore ? 0.058 : 0.076;
  const midW = isFore ? 0.030 : 0.034;
  const upperShape = new THREE.Shape();
  upperShape.moveTo(-topW, 0.05);
  upperShape.quadraticCurveTo(0, 0.09, topW, 0.05);
  upperShape.bezierCurveTo(topW * 0.9, -upperLength * 0.35, midW * 1.1, -upperLength * 0.75, midW, -upperLength);
  upperShape.lineTo(-midW, -upperLength);
  upperShape.bezierCurveTo(-midW * 1.1, -upperLength * 0.75, -topW * 0.9, -upperLength * 0.35, -topW, 0.05);
  upperShape.closePath();

  hipPivot.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(upperShape, 4), { surfaceType: 'burnished-armor' }),
      material
    )
  );

  const kneePivot = new THREE.Group();
  kneePivot.position.set(0, -upperLength, 0);
  hipPivot.add(kneePivot);

  const anklePivot = new THREE.Group();
  anklePivot.position.set(0, -lowerLength, 0);
  kneePivot.add(anklePivot);

  const lowerShape = new THREE.Shape();
  const kW = isFore ? 0.026 : 0.030;
  const pW = 0.017;
  lowerShape.moveTo(-kW, 0.02);
  lowerShape.quadraticCurveTo(0, 0.036, kW, 0.02);
  lowerShape.lineTo(pW, -lowerLength * 0.82);
  lowerShape.lineTo(pW + 0.034, -lowerLength);
  lowerShape.lineTo(-pW - 0.012, -lowerLength);
  lowerShape.lineTo(-pW, -lowerLength * 0.80);
  lowerShape.closePath();

  kneePivot.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(lowerShape, 3), { surfaceType: 'burnished-armor' }),
      material
    )
  );

  return { hipPivot, kneePivot, anklePivot, thighLength: upperLength, shinLength: lowerLength };
}

/**
 * Builds an articulated 4-legged Steppe Warhorse silhouette rig with mounted Horse-Archer.
 */
export function createWarhorseRig(
  silhouetteMaterial: THREE.Material,
  emissiveMaterial?: THREE.Material,
  options: { scale?: number; withRider?: boolean; riderWeapon?: 'bow' | 'lance' | 'torch' | 'banner'; castShadow?: boolean } = {}
): WarhorseRig {
  const { scale = 1.0, withRider = true, riderWeapon = 'lance', castShadow = true } = options;
  const root = new THREE.Group();
  root.name = 'WarhorseRig';

  // Pivoted cleanly near hooves (y=0) so gallop pitch keeps hooves planted on terrain
  const body = new THREE.Group();
  body.position.set(0, 0, 0);
  root.add(body);

  const cavWeapon = riderWeapon === 'bow' || riderWeapon === 'banner' ? riderWeapon : 'lance';
  const cavH = 2.28;
  const cavW = cavH * (1024 / 768);
  const torsoMesh = createPainterlyQuadMesh(
    createWarhorseTorsoTexture(withRider ? cavWeapon : 'lance'),
    cavW,
    cavH,
    silhouetteMaterial,
    {
      anchorX: 0.52,
      anchorY: 26 / 768,
      castShadow,
      name: 'WarhorseTorsoSilhouette',
    }
  );
  body.add(torsoMesh);

  const neckPivot = new THREE.Group();
  const headPivot = new THREE.Group();

  // Flowing dynamic horsehair tail anchored at croup (px=266, origY=442)
  const tailMesh = new THREE.Mesh(createHorseTailGeometry(0.95), silhouetteMaterial);
  tailMesh.position.set(-0.79, 0.97, -0.025);
  body.add(tailMesh);

  // 4 real articulated 2-segment equine legs (upper arm/thigh + cannon/fetlock/hoof)
  const farFore = createEquineLegChain(silhouetteMaterial, {
    upperLength: 0.42,
    lowerLength: 0.43,
    isFore: true,
    x: 0.48,
    y: 0.85,
    z: -0.045,
  });
  const nearFore = createEquineLegChain(silhouetteMaterial, {
    upperLength: 0.42,
    lowerLength: 0.43,
    isFore: true,
    x: 0.42,
    y: 0.85,
    z: 0.045,
  });
  const farHind = createEquineLegChain(silhouetteMaterial, {
    upperLength: 0.43,
    lowerLength: 0.44,
    isFore: false,
    x: -0.53,
    y: 0.87,
    z: -0.045,
  });
  const nearHind = createEquineLegChain(silhouetteMaterial, {
    upperLength: 0.43,
    lowerLength: 0.44,
    isFore: false,
    x: -0.59,
    y: 0.87,
    z: 0.045,
  });
  body.add(farFore.hipPivot, nearFore.hipPivot, farHind.hipPivot, nearHind.hipPivot);

  let riderGroup: THREE.Group | undefined;
  let riderCloak: THREE.Mesh | undefined;
  let riderBanner: THREE.Mesh | undefined;
  let riderTorchCore: THREE.Mesh | undefined;

  if (withRider) {
    riderGroup = new THREE.Group();
    if (riderWeapon === 'bow' && emissiveMaterial) {
      riderTorchCore = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.CircleGeometry(0.056, 10), { emissive: 1 }),
        emissiveMaterial
      );
      riderTorchCore.position.set(0.245 * cavW, 0.72 * cavH, 0.025);
      riderTorchCore.userData.castShadow = false;
      riderGroup.add(riderTorchCore);
    } else if (riderWeapon === 'banner') {
      riderBanner = new THREE.Mesh(
        createBannerRibbonGeometry({ length: 1.08, baseWidth: 0.24, tipWidth: 0.04 }),
        silhouetteMaterial
      );
      riderBanner.position.set(0.154 * cavW, 0.945 * cavH, -0.01);
      riderGroup.add(riderBanner);
    } else if (riderWeapon === 'lance') {
      riderBanner = new THREE.Mesh(
        createBannerRibbonGeometry({ length: 0.64, baseWidth: 0.12, tipWidth: 0.02 }),
        silhouetteMaterial
      );
      riderBanner.position.set(0.32 * cavW, 0.745 * cavH, 0.015);
      riderGroup.add(riderBanner);
    }
    body.add(riderGroup);
  }

  root.scale.setScalar(scale);
  if (castShadow) {
    markCastShadow(root, true);
    if (riderTorchCore) riderTorchCore.userData.castShadow = false;
  }

  return {
    root,
    body,
    neckPivot,
    headPivot,
    tailMesh,
    nearFore,
    farFore,
    nearHind,
    farHind,
    riderGroup,
    riderCloak,
    riderBanner,
    riderTorchCore,
    baseScale: scale,
  };
}

function animateEquineLeg(
  leg: EquineLegChain,
  phase: number,
  blend: number,
  standHip: number,
  standKnee: number
): void {
  const swing = Math.sin(phase);
  const vel = Math.cos(phase);

  if (leg.isFore) {
    // Foreleg reaches forward (+rotation.z) and pushes backward (-rotation.z); knee bends backward (+rotation.z)
    // Wait: in Three.js XY plane with facing +X, +rotZ rotates (0,-L) toward +X! Let's keep signs consistent:
    // +rotZ swings limb FORWARD (+X), -rotZ sweeps limb BACKWARD (-X).
    // Foreleg knee bends BACKWARD toward -X during lift/swing => negative knee angle (-0.08 .. -1.18)!
    const gallopHip = swing * 0.66 + 0.04;
    const liftBend = Math.max(0, vel) * 0.96 + Math.max(0, -swing) * 0.32;
    const gallopKnee = -0.06 - liftBend;
    leg.hipPivot.rotation.z = THREE.MathUtils.lerp(standHip, gallopHip, blend);
    leg.kneePivot.rotation.z = THREE.MathUtils.lerp(standKnee, gallopKnee, blend);
  } else {
    // Hindleg: femur swings back (-rotZ) and forward (+rotZ); hock ALWAYS points backward,
    // meaning the cannon below bends forward (+rotZ: +0.18 .. +0.98)
    const gallopHip = swing * 0.46 - 0.16;
    const tuck = Math.max(0, swing) * 0.68 + Math.max(0, vel) * 0.24;
    const gallopKnee = 0.20 + tuck * 0.72;
    leg.hipPivot.rotation.z = THREE.MathUtils.lerp(standHip, gallopHip, blend);
    leg.kneePivot.rotation.z = THREE.MathUtils.lerp(standKnee, gallopKnee, blend);
  }
}

/**
 * Deterministically animates a 4-legged articulated galloping warhorse (+ mounted Alp rider) using
 * signed forward travel `(x * facing) / strideLength` and blends smoothly to calm 4-point standing.
 */
export function updateWarhorseGallop(rig: WarhorseRig, input: WarhorseGallopInput): void {
  const {
    t,
    x,
    velocityX,
    facing,
    heightFn,
    strideLength = 3.1,
    windStrength = 0.25,
  } = input;

  const speed = Math.abs(velocityX);
  rig.root.scale.x = facing * rig.baseScale;
  rig.root.scale.y = rig.baseScale;
  const isStanding = speed < 0.25;
  if (rig.riderTorchCore) rig.riderTorchCore.visible = !isStanding;

  const groundY = heightFn(x);
  const slope = getWalkSlope(heightFn, x) * facing;
  const gallopBlend = THREE.MathUtils.smoothstep(speed, 0.08, 0.95);

  const cycle = (x * facing) / Math.max(0.5, strideLength);
  const phaseRad = cycle * Math.PI * 2;
  const bounce = Math.max(-0.02, Math.sin(phaseRad + 0.6)) * 0.14 * gallopBlend;

  rig.root.position.x = x;
  rig.root.position.y = groundY + bounce * rig.baseScale;

  rig.body.rotation.z =
    slope * THREE.MathUtils.lerp(0.42, 0.66, gallopBlend) +
    Math.cos(phaseRad) * 0.075 * gallopBlend;
  rig.body.scale.y =
    1.0 +
    Math.sin(t * 2.1 + x) * 0.008 * (1 - gallopBlend) -
    Math.sin(phaseRad * 2.0) * 0.022 * gallopBlend;

  // 4-beat transverse gallop phase offsets with crisp joint articulation
  animateEquineLeg(rig.farHind, phaseRad, gallopBlend, -0.14, 0.22);
  animateEquineLeg(rig.nearHind, phaseRad + 0.18 * Math.PI * 2, gallopBlend, -0.18, 0.28);
  animateEquineLeg(rig.farFore, phaseRad + 0.48 * Math.PI * 2, gallopBlend, 0.04, -0.04);
  animateEquineLeg(rig.nearFore, phaseRad + 0.66 * Math.PI * 2, gallopBlend, -0.02, -0.04);

  updateHorseTail(rig.tailMesh, { t, velocityX, facing, windStrength });

  if (rig.riderGroup) {
    rig.riderGroup.rotation.z = (-0.08 - Math.cos(phaseRad) * 0.05) * gallopBlend;
  }
  if (rig.riderCloak) {
    updateCloakCloth(rig.riderCloak, { t, velocityX, facing, windStrength: windStrength * 1.2 });
  }
  if (rig.riderBanner) {
    updateBannerRibbon(rig.riderBanner, {
      t,
      velocityX: isStanding ? 0.1 : velocityX,
      facing,
      windStrength: windStrength * (isStanding ? 1.1 : 1.4),
    });
  }
}

/**
 * Creates a razor-sharp 4-legged articulated Steppe Grey Wolf (Bozkurt) rig for trot/leap
 * paired with the iconic seated cliff-top howling silhouette for Act IV.
 */
export function createBozkurtWolfRig(
  silhouetteMaterial: THREE.Material,
  _emissiveMaterial?: THREE.Material,
  options: { scale?: number; castShadow?: boolean } = {}
): BozkurtWolfRig {
  const { scale = 1.0, castShadow = true } = options;
  const root = new THREE.Group();
  root.name = 'BozkurtWolfRig';

  const body = new THREE.Group();
  body.position.set(0, 0, 0);
  root.add(body);

  const prowlGroup = new THREE.Group();
  prowlGroup.name = 'BozkurtArticulatedProwl';
  const wolfH = 0.90;
  const wolfW = wolfH * (1024 / 640);
  const torsoMesh = createPainterlyQuadMesh(
    createWolfTorsoTexture(),
    wolfW,
    wolfH,
    silhouetteMaterial,
    {
      anchorX: 0.5,
      anchorY: 0.0,
      castShadow,
      name: 'BozkurtTorsoMesh',
    }
  );
  prowlGroup.add(torsoMesh);

  // Articulated bushy lupine brush tail anchored at rump (-0.40, 0.51)
  const tailPivot = new THREE.Group();
  tailPivot.position.set(-0.40, 0.51, -0.02);
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0.03);
  tailShape.bezierCurveTo(-0.16, 0.04, -0.34, -0.04, -0.44, -0.18);
  tailShape.quadraticCurveTo(-0.28, -0.22, -0.14, -0.11);
  tailShape.quadraticCurveTo(-0.04, -0.05, 0, -0.03);
  tailShape.closePath();
  tailPivot.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(tailShape, 4), { surfaceType: 'burnished-armor' }),
      silhouetteMaterial
    )
  );
  prowlGroup.add(tailPivot);

  const farFore = createLupineLegChain(silhouetteMaterial, {
    upperLength: 0.21,
    lowerLength: 0.22,
    isFore: true,
    x: 0.24,
    y: 0.43,
    z: -0.03,
  });
  const nearFore = createLupineLegChain(silhouetteMaterial, {
    upperLength: 0.21,
    lowerLength: 0.22,
    isFore: true,
    x: 0.19,
    y: 0.43,
    z: 0.03,
  });
  const farHind = createLupineLegChain(silhouetteMaterial, {
    upperLength: 0.215,
    lowerLength: 0.22,
    isFore: false,
    x: -0.29,
    y: 0.435,
    z: -0.03,
  });
  const nearHind = createLupineLegChain(silhouetteMaterial, {
    upperLength: 0.215,
    lowerLength: 0.22,
    isFore: false,
    x: -0.34,
    y: 0.435,
    z: 0.03,
  });
  prowlGroup.add(farFore.hipPivot, nearFore.hipPivot, farHind.hipPivot, nearHind.hipPivot);
  body.add(prowlGroup);

  const howlTex = createHowlingBozkurtTexture();
  const howlH = 1.62;
  const howlW = howlH * (1024 / 768);
  const howlMesh = createPainterlyQuadMesh(
    howlTex,
    howlW,
    howlH,
    silhouetteMaterial,
    {
      anchorX: 0.5,
      anchorY: 24 / 768,
      castShadow,
      name: 'BozkurtStandingHowl',
    }
  );
  howlMesh.visible = false;
  body.add(howlMesh);

  body.userData.prowlGroup = prowlGroup;
  body.userData.howlMesh = howlMesh;

  root.scale.setScalar(scale);
  if (castShadow) markCastShadow(root, true);

  return {
    root,
    body,
    chestPivot: new THREE.Group(),
    neckPivot: new THREE.Group(),
    headPivot: new THREE.Group(),
    tailPivot,
    nearFore,
    farFore,
    nearHind,
    farHind,
    baseScale: scale,
  };
}

function animateWolfLeg(leg: LimbIKChain, phase: number, isFore: boolean, moveBlend: number, isLeap: boolean): void {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const amp = isLeap ? 0.72 : 0.58;
  if (isFore) {
    const standHip = 0.04;
    const standKnee = -0.04;
    const hip = s * amp + (isLeap ? 0.14 : 0.03);
    const knee = -0.06 - (Math.max(0, c) * 0.92 + Math.max(0, -s) * 0.34);
    leg.hipPivot.rotation.z = THREE.MathUtils.lerp(standHip, hip, moveBlend);
    leg.kneePivot.rotation.z = THREE.MathUtils.lerp(standKnee, knee, moveBlend);
  } else {
    const standHip = -0.16;
    const standKnee = 0.24;
    const hip = s * amp - (isLeap ? 0.22 : 0.14);
    const knee = 0.20 + Math.max(0, s) * 0.76;
    leg.hipPivot.rotation.z = THREE.MathUtils.lerp(standHip, hip, moveBlend);
    leg.kneePivot.rotation.z = THREE.MathUtils.lerp(standKnee, knee, moveBlend);
  }
}

/**
 * Deterministically drives 4-legged Bozkurt kinematics in 'trot', 'leap', or cliff-top 'howl' mode.
 */
export function updateBozkurtMotion(rig: BozkurtWolfRig, input: BozkurtMotionInput): void {
  const {
    t,
    x,
    velocityX = 0,
    facing = 1,
    heightFn,
    mode = 'trot',
    strideLength = 1.95,
    howlIntensity = 1.0,
  } = input;

  rig.root.scale.x = facing * rig.baseScale;
  rig.root.scale.y = rig.baseScale;
  const groundY = heightFn(x);
  const slope = getWalkSlope(heightFn, x) * facing;

  const prowlGroup = rig.body.userData.prowlGroup as THREE.Group | undefined;
  const howlMesh = rig.body.userData.howlMesh as THREE.Mesh | undefined;

  if (mode === 'howl') {
    if (prowlGroup) prowlGroup.visible = false;
    if (howlMesh) howlMesh.visible = true;
    rig.root.position.set(x, groundY, rig.root.position.z);
    rig.body.rotation.z = slope * 0.32 + 0.02 * Math.sin(t * 2.1) * howlIntensity;
    rig.body.scale.y = 1.0 + 0.02 * Math.sin(t * 2.1) * howlIntensity;
    return;
  }

  if (prowlGroup) prowlGroup.visible = true;
  if (howlMesh) howlMesh.visible = false;

  const speed = Math.abs(velocityX);
  const moveBlend = THREE.MathUtils.smoothstep(speed, 0.05, 0.55);
  const cycle = (x * facing) / Math.max(0.4, strideLength);
  const phaseRad = cycle * Math.PI * 2;
  const isLeap = mode === 'leap';

  const boundY = isLeap
    ? Math.max(0, Math.sin(phaseRad)) * 0.16 * moveBlend
    : Math.abs(Math.sin(phaseRad)) * 0.045 * moveBlend;
  rig.root.position.set(x, groundY + boundY * rig.baseScale, rig.root.position.z);

  rig.body.rotation.z =
    slope * 0.58 +
    (isLeap
      ? Math.cos(phaseRad) * 0.14 * moveBlend
      : Math.sin(phaseRad) * 0.035 * moveBlend);
  rig.body.scale.y = 1.0 - Math.sin(phaseRad * 2.0) * 0.022 * moveBlend;

  if (isLeap) {
    // Rotary bounding gallop: front pair stretches together, hind pair drives together
    animateWolfLeg(rig.nearFore, phaseRad + 0.15, true, moveBlend, true);
    animateWolfLeg(rig.farFore, phaseRad - 0.25, true, moveBlend, true);
    animateWolfLeg(rig.nearHind, phaseRad + Math.PI + 0.18, false, moveBlend, true);
    animateWolfLeg(rig.farHind, phaseRad + Math.PI - 0.22, false, moveBlend, true);
  } else {
    // Crisp diagonal lupine trot (nearFore+farHind in phase, farFore+nearHind opposite by PI)
    animateWolfLeg(rig.nearFore, phaseRad, true, moveBlend, false);
    animateWolfLeg(rig.farHind, phaseRad + 0.25, false, moveBlend, false);
    animateWolfLeg(rig.farFore, phaseRad + Math.PI, true, moveBlend, false);
    animateWolfLeg(rig.nearHind, phaseRad + Math.PI + 0.25, false, moveBlend, false);
  }

  rig.tailPivot.rotation.z =
    (isLeap ? 0.22 : 0.06) * moveBlend + Math.sin(t * 6.4 + phaseRad) * 0.16 * moveBlend;
}
