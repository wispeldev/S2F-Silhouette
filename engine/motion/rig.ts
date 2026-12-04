import * as THREE from 'three';
import {
  createBannerRibbonGeometry,
  createCloakGeometry,
  createScarfGeometry,
  updateBannerRibbon,
} from './cloth.ts';
import {
  createHeroLimbTexture,
  createHeroWarriorBodyTexture,
  createPainterlyQuadMesh,
} from '../procedural/painterly.ts';
import { tagSilhouetteGeometry } from '../procedural/terrain.ts';

export type HeroStyle = 'clockmaker' | 'nomad' | 'alp';
export type HeroWeaponMode = 'lantern-staff' | 'torch-and-lance' | 'torch-and-shield' | 'tug-banner';
export type WarriorRole = 'archer' | 'spearman' | 'shieldbearer' | 'banner-bearer';

export interface HeroRigOptions {
  scale?: number;
  style?: HeroStyle;
  weaponMode?: HeroWeaponMode;
  thighLength?: number;
  shinLength?: number;
  upperArmLength?: number;
  lowerArmLength?: number;
  castShadow?: boolean;
}

export interface LimbIKChain {
  hipPivot: THREE.Group;
  kneePivot: THREE.Group;
  anklePivot: THREE.Group;
  thighLength: number;
  shinLength: number;
}

export interface HeroRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  headPivot: THREE.Group;
  cloakMesh: THREE.Mesh;
  scarfMesh: THREE.Mesh;
  frontShoulder: THREE.Group;
  frontElbow: THREE.Group;
  backShoulder: THREE.Group;
  backElbow: THREE.Group;
  staffPivot: THREE.Group;
  lanternPivot: THREE.Group;
  lanternGlowCore: THREE.Mesh;
  frontLeg: LimbIKChain;
  backLeg: LimbIKChain;
  hipRestHeight: number;
  facing: 1 | -1;
  pennantMesh?: THREE.Mesh;
}

export interface WarriorRig {
  root: THREE.Group;
  torso: THREE.Group;
  frontArm: THREE.Group;
  backArm: THREE.Group;
  headPivot: THREE.Group;
  bannerMesh?: THREE.Mesh;
  bowString?: THREE.Mesh;
  role: WarriorRole;
  baseScale: number;
}

/**
 * Recursively tags silhouette meshes so the L5 -> L4 cast-shadow pass includes them.
 */
export function markCastShadow(obj: THREE.Object3D, cast = true): THREE.Object3D {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.userData.castShadow = cast;
    }
  });
  return obj;
}

/**
 * Helper to build a tapered silhouette limb segment oriented from (0,0) to (+length, 0).
 */
function createLimbSegmentGeometry(
  length: number,
  startRadius: number,
  endRadius: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, startRadius);
  shape.quadraticCurveTo(length * 0.45, startRadius * 0.92, length, endRadius);
  shape.absarc(length, 0, endRadius, Math.PI * 0.5, -Math.PI * 0.5, true);
  shape.quadraticCurveTo(length * 0.45, -startRadius * 0.92, 0, -startRadius);
  shape.absarc(0, 0, startRadius, -Math.PI * 0.5, Math.PI * 0.5, true);
  shape.closePath();

  return tagSilhouetteGeometry(new THREE.ShapeGeometry(shape, 8));
}

/**
 * Creates a sculpted traveler/steppe boot silhouette anchored at the ankle (0, 0).
 */
function createBootGeometry(ankleHeight = 0.08): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.06, 0.03);
  shape.lineTo(0.05, 0.03);
  shape.quadraticCurveTo(0.11, -ankleHeight * 0.4, 0.21, -ankleHeight * 0.65);
  shape.quadraticCurveTo(0.24, -ankleHeight, 0.16, -ankleHeight);
  shape.lineTo(-0.07, -ankleHeight);
  shape.quadraticCurveTo(-0.09, -ankleHeight * 0.4, -0.06, 0.03);
  shape.closePath();
  return tagSilhouetteGeometry(new THREE.ShapeGeometry(shape, 6));
}

/**
 * Builds a blazing steppe torch silhouette + fiery emissive flame tip.
 */
function buildTorchAttachment(
  silhouetteMaterial: THREE.Material,
  emissiveMaterial: THREE.Material
): { pivot: THREE.Group; glowCore: THREE.Mesh } {
  const pivot = new THREE.Group();
  pivot.name = 'HeroTorch';

  const handle = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(0.042, 0.68)),
    silhouetteMaterial
  );
  handle.position.set(0, 0.12, 0);
  pivot.add(handle);

  const cup = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(0.085, 0.08)),
    silhouetteMaterial
  );
  cup.position.set(0, 0.46, 0.005);
  pivot.add(cup);

  // Sleek tapered iron-caged war torch flame (compact silhouette, zero giant yellow drop)
  const flameShape = new THREE.Shape();
  flameShape.moveTo(-0.036, 0);
  flameShape.quadraticCurveTo(-0.062, 0.11, -0.015, 0.23);
  flameShape.quadraticCurveTo(0.008, 0.30, 0.022, 0.32);
  flameShape.quadraticCurveTo(0.056, 0.17, 0.038, 0.05);
  flameShape.quadraticCurveTo(0.036, 0, 0, 0);
  flameShape.closePath();

  const glowCore = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(flameShape, 6), { emissive: 1 }),
    emissiveMaterial
  );
  glowCore.position.set(0, 0.49, 0.01);
  glowCore.userData.castShadow = false;
  pivot.add(glowCore);

  return { pivot, glowCore };
}

/**
 * Creates the articulated 2.5D silhouette hero rig with 2-bone analytical IK legs,
 * dynamic cloak/scarf meshes, and style-specific headgear & torch/lantern/lance gear.
 */
export function createHeroRig(
  silhouetteMaterial: THREE.Material,
  emissiveMaterial: THREE.Material,
  options: HeroRigOptions = {}
): HeroRig {
  const {
    scale = 1.0,
    style = 'clockmaker',
    weaponMode = style === 'alp' ? 'torch-and-lance' : 'lantern-staff',
    thighLength = 0.44,
    shinLength = 0.42,
    upperArmLength = 0.31,
    lowerArmLength = 0.29,
    castShadow = true,
  } = options;

  const hipRestHeight = thighLength + shinLength - 0.04;

  const root = new THREE.Group();
  root.name = `HeroRig_${style}`;

  const pelvis = new THREE.Group();
  pelvis.name = 'HeroPelvis';
  pelvis.position.set(0, hipRestHeight, 0);
  root.add(pelvis);

  const cloakGeo = createCloakGeometry({
    topWidth: style === 'alp' ? 0.34 : 0.28,
    bottomWidth: style === 'alp' ? 0.52 : 0.44,
    height: 1.04,
    rows: 10,
    cols: 4,
  });
  const cloakMesh = new THREE.Mesh(cloakGeo, silhouetteMaterial);
  cloakMesh.name = 'HeroCloak';
  cloakMesh.position.set(-0.06, 0.48, -0.02);
  pelvis.add(cloakMesh);

  const torso = new THREE.Group();
  torso.name = 'HeroTorso';
  pelvis.add(torso);

  if (style === 'alp') {
    torso.add(
      createPainterlyQuadMesh(createHeroWarriorBodyTexture(), 1.59, 1.59, silhouetteMaterial, {
        anchorX: 254 / 512,
        anchorY: 1 - 344 / 512,
        castShadow,
        name: 'HeroAlpPainterlyBody',
      })
    );
  } else {
    const torsoShape = new THREE.Shape();
    torsoShape.moveTo(-0.14, -0.05);
    torsoShape.quadraticCurveTo(-0.19, 0.26, -0.16, 0.52);
    torsoShape.lineTo(0.15, 0.52);
    torsoShape.quadraticCurveTo(0.18, 0.26, 0.13, -0.05);
    torsoShape.closePath();
    torso.add(
      new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(torsoShape, 6)), silhouetteMaterial)
    );
  }

  const scarfGeo = createScarfGeometry({
    length: style === 'alp' ? 0.62 : 0.72,
    baseWidth: 0.1,
    tipWidth: 0.03,
    segments: 12,
  });
  const scarfMesh = new THREE.Mesh(scarfGeo, silhouetteMaterial);
  scarfMesh.name = 'HeroScarf';
  scarfMesh.position.set(-0.08, 0.48, -0.03);
  torso.add(scarfMesh);

  // Head & iconic silhouette profile
  const headPivot = new THREE.Group();
  headPivot.name = 'HeroHead';
  headPivot.position.set(0.02, 0.54, 0.01);
  torso.add(headPivot);

  if (style !== 'alp') {
    const headShape = new THREE.Shape();
    if (style === 'clockmaker') {
      headShape.moveTo(-0.08, -0.02);
      headShape.quadraticCurveTo(-0.14, 0.1, -0.1, 0.2);
      headShape.quadraticCurveTo(-0.15, 0.26, -0.08, 0.29);
      headShape.quadraticCurveTo(-0.01, 0.28, 0.04, 0.24);
      headShape.quadraticCurveTo(0.12, 0.21, 0.11, 0.14);
      headShape.lineTo(0.14, 0.11);
      headShape.lineTo(0.1, 0.08);
      headShape.quadraticCurveTo(0.12, 0.01, 0.06, -0.04);
      headShape.lineTo(-0.04, -0.04);
      headShape.closePath();
    } else {
      headShape.moveTo(-0.12, -0.02);
      headShape.quadraticCurveTo(-0.18, 0.14, -0.1, 0.26);
      headShape.quadraticCurveTo(0.04, 0.3, 0.13, 0.2);
      headShape.quadraticCurveTo(0.15, 0.11, 0.1, 0.04);
      headShape.lineTo(0.05, -0.04);
      headShape.closePath();
    }
    headPivot.add(
      new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(headShape, 6)), silhouetteMaterial)
    );
  }

  // Articulated 2-bone arms
  const upperArmTex = style === 'alp' ? createHeroLimbTexture('upper-arm') : null;
  const lowerArmTex = style === 'alp' ? createHeroLimbTexture('lower-arm') : null;
  const buildArm = (name: string, zOffset: number) => {
    const shoulder = new THREE.Group();
    shoulder.name = `${name}Shoulder`;
    shoulder.position.set(0.04, 0.44, zOffset);

    if (upperArmTex) {
      shoulder.add(
        createPainterlyQuadMesh(
          upperArmTex,
          (256 / 180) * upperArmLength,
          (128 / 180) * upperArmLength * 1.12,
          silhouetteMaterial,
          { anchorX: 32 / 256, anchorY: 0.5, castShadow }
        )
      );
    } else {
      shoulder.add(
        new THREE.Mesh(createLimbSegmentGeometry(upperArmLength, 0.064, 0.048), silhouetteMaterial)
      );
    }

    const elbow = new THREE.Group();
    elbow.name = `${name}Elbow`;
    elbow.position.set(upperArmLength, 0, 0);
    shoulder.add(elbow);

    if (lowerArmTex) {
      elbow.add(
        createPainterlyQuadMesh(
          lowerArmTex,
          (256 / 180) * lowerArmLength,
          (128 / 180) * lowerArmLength * 1.12,
          silhouetteMaterial,
          { anchorX: 32 / 256, anchorY: 0.5, castShadow }
        )
      );
    } else {
      elbow.add(
        new THREE.Mesh(createLimbSegmentGeometry(lowerArmLength, 0.048, 0.036), silhouetteMaterial)
      );
    }

    return { shoulder, elbow };
  };

  const backArm = buildArm('BackArm', -0.035);
  torso.add(backArm.shoulder);

  const frontArm = buildArm('FrontArm', 0.045);
  torso.add(frontArm.shoulder);

  const handGroup = new THREE.Group();
  handGroup.position.set(lowerArmLength, 0, 0.01);
  frontArm.elbow.add(handGroup);

  const staffPivot = new THREE.Group();
  staffPivot.name = 'HeroStaff';
  const lanternPivot = new THREE.Group();
  lanternPivot.name = 'HeroLantern';

  let lanternGlowCore: THREE.Mesh;
  let pennantMesh: THREE.Mesh | undefined;

  if (weaponMode === 'torch-and-lance' || weaponMode === 'torch-and-shield' || weaponMode === 'tug-banner') {
    if (weaponMode === 'tug-banner') {
      // Tall wolf-head Tuğ war standard with fluttering horsehair streamer
      const pole = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.PlaneGeometry(0.036, 2.15)),
        silhouetteMaterial
      );
      pole.position.set(0, 0.55, 0);
      staffPivot.add(pole);

      const spearTip = new THREE.Shape();
      spearTip.moveTo(-0.045, 1.6);
      spearTip.lineTo(0, 1.88);
      spearTip.lineTo(0.045, 1.6);
      spearTip.closePath();
      staffPivot.add(
        new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(spearTip, 1)), silhouetteMaterial)
      );

      pennantMesh = new THREE.Mesh(
        createBannerRibbonGeometry({ length: 1.05, baseWidth: 0.24, tipWidth: 0.06, forkDepth: 0.25 }),
        silhouetteMaterial
      );
      pennantMesh.position.set(0, 1.52, -0.01);
      staffPivot.add(pennantMesh);
      handGroup.add(staffPivot);

      // Subtle glowing ember core on banner crossbar so getHeroLanternWorldPosition remains valid
      const torch = buildTorchAttachment(silhouetteMaterial, emissiveMaterial);
      torch.pivot.scale.setScalar(0.001);
      handGroup.add(torch.pivot);
      lanternGlowCore = torch.glowCore;
    } else {
      // Blazing torch in front hand
      const torch = buildTorchAttachment(silhouetteMaterial, emissiveMaterial);
      lanternPivot.add(torch.pivot);
      handGroup.add(lanternPivot);
      lanternGlowCore = torch.glowCore;

      // Lance or round Kalkan shield in back hand
      const backHand = new THREE.Group();
      backHand.position.set(lowerArmLength, 0, -0.02);
      backArm.elbow.add(backHand);

      if (weaponMode === 'torch-and-lance') {
        // Sleek back-scabbard saber hilt silhouette (zero awkward spear sticking across chest)
        const hilt = new THREE.Mesh(
          tagSilhouetteGeometry(new THREE.PlaneGeometry(0.028, 0.42)),
          silhouetteMaterial
        );
        hilt.position.set(-0.08, 0.05, -0.02);
        hilt.rotation.z = -0.35;
        backHand.add(hilt);
      } else {
        const shield = new THREE.Mesh(
          tagSilhouetteGeometry(new THREE.CircleGeometry(0.28, 18)),
          silhouetteMaterial
        );
        shield.position.set(0.04, 0, 0.02);
        backHand.add(shield);
      }
      handGroup.add(staffPivot);
    }
  } else {
    // V1 Classic Clockmaker / Nomad walking staff + suspended lantern
    const staffMesh = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.034, 1.48)),
      silhouetteMaterial
    );
    staffMesh.position.set(0, -0.44, 0);
    staffPivot.add(staffMesh);

    const crook = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.RingGeometry(0.04, 0.068, 12, 1, 0, Math.PI * 1.25)),
      silhouetteMaterial
    );
    crook.position.set(0.04, 0.3, 0);
    staffPivot.add(crook);
    handGroup.add(staffPivot);

    lanternPivot.position.set(0.11, -0.02, 0.02);
    const lChain = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.016, 0.14)),
      silhouetteMaterial
    );
    lChain.position.set(0, -0.07, 0);
    lanternPivot.add(lChain);

    const lCap = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ConeGeometry(0.085, 0.07, 4)),
      silhouetteMaterial
    );
    lCap.position.set(0, -0.15, 0);
    lCap.rotation.y = Math.PI * 0.25;
    lanternPivot.add(lCap);

    lanternGlowCore = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.09, 0.14), { emissive: 1 }),
      emissiveMaterial
    );
    lanternGlowCore.position.set(0, -0.24, 0.005);
    lanternPivot.add(lanternGlowCore);

    for (const rx of [-0.045, 0.045]) {
      const rib = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.PlaneGeometry(0.014, 0.16)),
        silhouetteMaterial
      );
      rib.position.set(rx, -0.24, 0.01);
      lanternPivot.add(rib);
    }

    const lBase = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.1, 0.026)),
      silhouetteMaterial
    );
    lBase.position.set(0, -0.32, 0.008);
    lanternPivot.add(lBase);
    handGroup.add(lanternPivot);
  }

  // Articulated 2-bone IK legs
  const thighTex = style === 'alp' ? createHeroLimbTexture('thigh') : null;
  const shinTex = style === 'alp' ? createHeroLimbTexture('shin') : null;
  const buildLeg = (name: string, xOffset: number, zOffset: number): LimbIKChain => {
    const hipPivot = new THREE.Group();
    hipPivot.name = `${name}Hip`;
    hipPivot.position.set(xOffset, 0, zOffset);

    if (thighTex) {
      hipPivot.add(
        createPainterlyQuadMesh(
          thighTex,
          (256 / 180) * thighLength,
          (128 / 180) * thighLength * 1.24,
          silhouetteMaterial,
          { anchorX: 32 / 256, anchorY: 0.5, castShadow }
        )
      );
    } else {
      hipPivot.add(
        new THREE.Mesh(createLimbSegmentGeometry(thighLength, 0.082, 0.058), silhouetteMaterial)
      );
    }

    const kneePivot = new THREE.Group();
    kneePivot.name = `${name}Knee`;
    kneePivot.position.set(thighLength, 0, 0);
    hipPivot.add(kneePivot);

    if (shinTex) {
      kneePivot.add(
        createPainterlyQuadMesh(
          shinTex,
          (256 / 180) * shinLength,
          (128 / 180) * shinLength * 1.24,
          silhouetteMaterial,
          { anchorX: 32 / 256, anchorY: 0.5, castShadow }
        )
      );
    } else {
      kneePivot.add(
        new THREE.Mesh(createLimbSegmentGeometry(shinLength, 0.056, 0.04), silhouetteMaterial)
      );
    }

    const anklePivot = new THREE.Group();
    anklePivot.name = `${name}Ankle`;
    anklePivot.position.set(shinLength, 0, 0);
    kneePivot.add(anklePivot);

    if (!shinTex) {
      anklePivot.add(new THREE.Mesh(createBootGeometry(0.085), silhouetteMaterial));
    }

    pelvis.add(hipPivot);
    return { hipPivot, kneePivot, anklePivot, thighLength, shinLength };
  };

  const backLeg = buildLeg('BackLeg', -0.02, -0.025);
  const frontLeg = buildLeg('FrontLeg', 0.02, 0.03);

  root.scale.setScalar(scale);
  if (castShadow) {
    markCastShadow(root, true);
    lanternGlowCore.userData.castShadow = false;
  }

  return {
    root,
    pelvis,
    torso,
    headPivot,
    cloakMesh,
    scarfMesh,
    frontShoulder: frontArm.shoulder,
    frontElbow: frontArm.elbow,
    backShoulder: backArm.shoulder,
    backElbow: backArm.elbow,
    staffPivot,
    lanternPivot,
    lanternGlowCore,
    frontLeg,
    backLeg,
    hipRestHeight,
    facing: 1,
    pennantMesh,
  };
}

/**
 * Creates an animated supporting steppe warrior silhouette (archer, spearman, shieldbearer, or banner-bearer)
 * for battle lines, fortress ramparts, and Kurultay formations.
 */
export function createWarriorSilhouetteRig(
  silhouetteMaterial: THREE.Material,
  options: { role: WarriorRole; scale?: number; facing?: 1 | -1; castShadow?: boolean }
): WarriorRig {
  const { role, scale = 1.0, facing = 1, castShadow = true } = options;
  const root = new THREE.Group();
  root.name = `WarriorRig_${role}`;

  const torso = new THREE.Group();
  torso.position.set(0, 0.85, 0);
  root.add(torso);

  // Planted athletic warrior stance legs
  for (const [lx, rot] of [
    [-0.14, -0.22],
    [0.14, 0.24],
  ] as Array<[number, number]>) {
    const leg = new THREE.Mesh(
      createLimbSegmentGeometry(0.84, 0.075, 0.045),
      silhouetteMaterial
    );
    leg.position.set(lx * 0.4, 0.84, lx > 0 ? 0.02 : -0.02);
    leg.rotation.z = -Math.PI * 0.5 + rot;
    root.add(leg);
  }

  // Tunic / kaftan skirt + torso
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-0.2, -0.24);
  bodyShape.lineTo(-0.16, 0.52);
  bodyShape.lineTo(0.16, 0.52);
  bodyShape.lineTo(0.22, -0.24);
  bodyShape.closePath();
  torso.add(
    new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(bodyShape, 1)), silhouetteMaterial)
  );

  // Head + steppe börk helmet
  const headPivot = new THREE.Group();
  headPivot.position.set(0.02, 0.56, 0.01);
  const helmetShape = new THREE.Shape();
  helmetShape.moveTo(-0.1, -0.02);
  helmetShape.lineTo(-0.13, 0.2);
  helmetShape.lineTo(0, 0.36);
  helmetShape.lineTo(0.13, 0.18);
  helmetShape.lineTo(0.09, -0.02);
  helmetShape.closePath();
  headPivot.add(
    new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(helmetShape, 2)), silhouetteMaterial)
  );
  torso.add(headPivot);

  const frontArm = new THREE.Group();
  frontArm.position.set(0.06, 0.42, 0.04);
  frontArm.add(new THREE.Mesh(createLimbSegmentGeometry(0.56, 0.055, 0.036), silhouetteMaterial));
  torso.add(frontArm);

  const backArm = new THREE.Group();
  backArm.position.set(-0.04, 0.42, -0.04);
  backArm.add(new THREE.Mesh(createLimbSegmentGeometry(0.52, 0.052, 0.035), silhouetteMaterial));
  torso.add(backArm);

  let bannerMesh: THREE.Mesh | undefined;
  let bowString: THREE.Mesh | undefined;

  if (role === 'archer') {
    // Curved Turkic composite recurve bow in front hand
    const bowShape = new THREE.Shape();
    bowShape.moveTo(0.54, 0.0);
    bowShape.quadraticCurveTo(0.76, 0.35, 0.42, 0.58);
    bowShape.lineTo(0.38, 0.55);
    bowShape.quadraticCurveTo(0.68, 0.33, 0.5, 0.0);
    bowShape.quadraticCurveTo(0.68, -0.33, 0.38, -0.55);
    bowShape.lineTo(0.42, -0.58);
    bowShape.quadraticCurveTo(0.76, -0.35, 0.54, 0.0);
    bowShape.closePath();
    frontArm.add(
      new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(bowShape, 8)), silhouetteMaterial)
    );

    const arrow = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.78, 0.02)),
      silhouetteMaterial
    );
    arrow.position.set(0.38, 0.02, 0.01);
    frontArm.add(arrow);
  } else if (role === 'spearman') {
    const spear = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.034, 2.35)),
      silhouetteMaterial
    );
    spear.position.set(0.52, 0.25, 0.02);
    spear.rotation.z = -0.78;
    frontArm.add(spear);
  } else if (role === 'shieldbearer') {
    // Side-profile curved Kalkan shield held at forearm/chest height (never covering head)
    const shield = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.CircleGeometry(0.3, 18), { surfaceType: 'hammered-metal' }),
      silhouetteMaterial
    );
    shield.scale.set(0.58, 1.0, 1.0);
    shield.position.set(0.36, -0.05, 0.05);
    frontArm.add(shield);

    // Curved saber held ready in back hand
    const saber = new THREE.Shape();
    saber.moveTo(0.46, 0);
    saber.quadraticCurveTo(0.75, 0.25, 0.96, 0.62);
    saber.lineTo(0.91, 0.65);
    saber.quadraticCurveTo(0.68, 0.28, 0.44, 0.04);
    saber.closePath();
    backArm.add(
      new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.ShapeGeometry(saber, 6), { surfaceType: 'hammered-metal' }),
        silhouetteMaterial
      )
    );
  } else {
    // Banner-bearer holding tall war Tuğ
    const pole = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.04, 2.85)),
      silhouetteMaterial
    );
    pole.position.set(0.48, 0.95, 0.02);
    frontArm.add(pole);

    bannerMesh = new THREE.Mesh(
      createBannerRibbonGeometry({ length: 1.25, baseWidth: 0.28, tipWidth: 0.06, forkDepth: 0.24 }),
      silhouetteMaterial
    );
    bannerMesh.position.set(0.48, 2.25, 0.01);
    frontArm.add(bannerMesh);
  }

  root.scale.set(facing * scale, scale, scale);
  if (castShadow) markCastShadow(root, true);

  return { root, torso, frontArm, backArm, headPivot, bannerMesh, bowString, role, baseScale: scale };
}

/**
 * Deterministically animates supporting steppe warriors (archers drawing, spearmen thrusting,
 * banner-bearers bracing against steppe winds).
 */
export function updateWarriorPose(
  rig: WarriorRig,
  t: number,
  options: { phase?: number; windStrength?: number } = {}
): void {
  const { phase = 0, windStrength = 0.28 } = options;
  const p = t + phase;

  rig.torso.rotation.z = Math.sin(p * 1.8) * 0.04;
  rig.headPivot.rotation.z = Math.cos(p * 1.4) * 0.05;

  if (rig.role === 'archer') {
    // Aim upward at ~38 degrees with rhythmic draw cycle
    rig.frontArm.rotation.z = 0.62 + Math.sin(p * 1.5) * 0.08;
    rig.backArm.rotation.z = 0.55 - (0.5 + 0.5 * Math.sin(p * 1.5)) * 0.38;
  } else if (rig.role === 'spearman') {
    rig.frontArm.rotation.z = 0.18 + Math.sin(p * 3.1) * 0.14;
    rig.backArm.rotation.z = -0.35 + Math.cos(p * 3.1) * 0.1;
  } else if (rig.role === 'shieldbearer') {
    rig.frontArm.rotation.z = -0.36 + Math.sin(p * 2.2) * 0.06;
    rig.backArm.rotation.z = 0.52 + Math.sin(p * 3.4) * 0.14;
  } else {
    rig.frontArm.rotation.z = 0.08 + Math.sin(p * 1.4) * 0.04;
    if (rig.bannerMesh) {
      updateBannerRibbon(rig.bannerMesh, { t: p, windStrength, flutterSpeed: 5.8 });
    }
  }
}

/**
 * Solves analytical 2-bone IK in the XY plane so the knee bends naturally forward (+X in local hero space).
 */
export function solveTwoBoneLegIK(
  chain: LimbIKChain,
  localTargetX: number,
  localTargetY: number,
  footAngle: number
): void {
  const L1 = chain.thighLength;
  const L2 = chain.shinLength;
  const minD = Math.abs(L1 - L2) + 0.03;
  const maxD = (L1 + L2) * 0.992;

  const rawDist = Math.hypot(localTargetX, localTargetY);
  const d = THREE.MathUtils.clamp(rawDist, minD, maxD);

  const alpha = Math.atan2(localTargetY, localTargetX);
  const cosBeta = THREE.MathUtils.clamp(
    (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d),
    -1,
    1
  );
  const beta = Math.acos(cosBeta);

  const hipAngle = alpha + beta;
  const kneeX = L1 * Math.cos(hipAngle);
  const kneeY = L1 * Math.sin(hipAngle);

  const clampedTargetX = rawDist > 1e-5 ? (localTargetX / rawDist) * d : 0;
  const clampedTargetY = rawDist > 1e-5 ? (localTargetY / rawDist) * d : -d;
  const shinAngle = Math.atan2(clampedTargetY - kneeY, clampedTargetX - kneeX);

  chain.hipPivot.rotation.z = hipAngle;
  chain.kneePivot.rotation.z = shinAngle - hipAngle;
  chain.anklePivot.rotation.z = footAngle - shinAngle;
}

/**
 * Returns the world-space XYZ position of the hero's handheld torch/lantern glow core
 * so LightingRig can attach a dynamic warm rim light directly to it.
 */
export function getHeroLanternWorldPosition(rig: HeroRig, target = new THREE.Vector3()): THREE.Vector3 {
  rig.root.updateMatrixWorld(true);
  rig.lanternGlowCore.getWorldPosition(target);
  return target;
}
