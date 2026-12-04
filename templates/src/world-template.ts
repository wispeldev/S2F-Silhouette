import * as THREE from 'three';
import { LightingRig } from './engine/core/lighting.ts';
import { StageManager } from './engine/core/stage.ts';
import { WorldSpec } from './engine/core/types.ts';
import { BuiltWorld, WorldUpdateContext } from './engine/director/director.ts';
import {
  createProceduralOwlRig,
  updateWingedCreature,
} from './engine/motion/creature.ts';
import { evaluateHeroTimelineSpan, updateHeroGait } from './engine/motion/gait.ts';
import { createHeroRig } from './engine/motion/rig.ts';
import { createObservatorySpire } from './engine/procedural/architecture.ts';
import { createGnarledTree } from './engine/procedural/foliage.ts';
import { createParticleSystem } from './engine/procedural/particles.ts';
import {
  createCraggyTerrainStrip,
  createForegroundRootsAndRocks,
  createRidgeSilhouette,
  createTerrainContactSolver,
  tagSilhouetteGeometry,
} from './engine/procedural/terrain.ts';
import { createVolumetricMistMaterial } from './engine/shaders/mist.glsl.ts';
import { createShadowSilhouetteMaterial } from './engine/shaders/silhouette.glsl.ts';

function terrainHeight(x: number): number {
  return (
    -1.65 +
    Math.sin(x * 0.21) * 0.55 +
    Math.cos(x * 0.09 + 0.4) * 0.35 +
    THREE.MathUtils.smoothstep(x, 2.0, 12.0) * 0.75
  );
}

function midTerrainHeight(x: number): number {
  return -1.05 + Math.sin(x * 0.16 + 0.9) * 0.65 + Math.cos(x * 0.08) * 0.4;
}

export async function createStarterWorld(
  stage: StageManager,
  lighting: LightingRig
): Promise<BuiltWorld> {
  const spec: WorldSpec = {
    id: 'starter-silhouette-world',
    title: 'Lantern on the Ridge',
    subtitle: 'Genre-agnostic 15-plane backlit shadow-theater starter',
    duration: 12.0,
    scenes: [
      {
        id: 'dusk-ascent',
        title: 'Act I — Twilight Ridge Approach',
        subtitle: 'A lone traveler carries warm lantern light across the misty ridge',
        startTime: 0.0,
        endTime: 6.2,
        ambientMood: 'twilight-wind',
        sky: {
          zenithColor: '#091229',
          midColor: '#25355a',
          horizonColor: '#d98f4e',
          sunGlowColor: '#ffd996',
          hazeColor: '#9b7b6c',
          sunPosition: [0.54, 0.25],
          sunRadius: 0.16,
          sunIntensity: 1.15,
          starDensity: 0.6,
          cloudOpacity: 0.34,
          fogDensity: 1.0,
        },
        mist: {
          color: '#d4a370',
          secondaryColor: '#4c5e7d',
          opacity: 0.46,
          speed: 0.14,
          scale: 2.2,
          heightFade: 0.72,
          godRayIntensity: 0.28,
          godRayAngle: -0.44,
          godRayColor: '#ffd899',
        },
        localLights: [
          {
            id: 'shrine-brazier',
            position: [6.8, terrainHeight(6.8) + 1.35, -15.4],
            color: '#ff9f45',
            intensity: 2.1,
            radius: 7.5,
            flickerAmp: 0.08,
            flickerFreq: 4.5,
          },
        ],
        cameraStart: {
          position: [-4.2, 0.25, 12.5],
          lookAt: [-2.6, 0.05, -10.0],
          fov: 42,
          swayAmp: 0.03,
          swayFreq: 0.42,
        },
        cameraEnd: {
          position: [1.6, 0.35, 12.1],
          lookAt: [3.2, 0.15, -10.0],
          fov: 41,
          swayAmp: 0.03,
          swayFreq: 0.42,
        },
        heroSpan: {
          startX: -5.2,
          endX: 1.8,
          facing: 1,
          lanternLift: 0.38,
          entrySpeed: 0.85,
          exitSpeed: 0.9,
        },
      },
      {
        id: 'summit-beacon',
        title: 'Act II — Horizon Beacon',
        subtitle: 'Golden dawn crests behind the distant spire',
        startTime: 6.2,
        endTime: 12.0,
        ambientMood: 'celestial-dawn',
        sky: {
          zenithColor: '#121a38',
          midColor: '#3f3d66',
          horizonColor: '#ee9b54',
          sunGlowColor: '#ffe3a8',
          hazeColor: '#ba8b6a',
          sunPosition: [0.58, 0.29],
          sunRadius: 0.19,
          sunIntensity: 1.32,
          starDensity: 0.32,
          cloudOpacity: 0.3,
          fogDensity: 0.92,
        },
        mist: {
          color: '#e5b884',
          secondaryColor: '#666384',
          opacity: 0.42,
          speed: 0.16,
          scale: 2.4,
          heightFade: 0.68,
          godRayIntensity: 0.36,
          godRayAngle: -0.38,
          godRayColor: '#ffe4ad',
        },
        localLights: [
          {
            id: 'shrine-brazier',
            position: [6.8, terrainHeight(6.8) + 1.35, -15.4],
            color: '#ffb25c',
            intensity: 2.5,
            radius: 8.5,
            flickerAmp: 0.09,
            flickerFreq: 4.8,
          },
        ],
        cameraStart: {
          position: [1.6, 0.35, 12.1],
          lookAt: [3.2, 0.15, -10.0],
          fov: 41,
          swayAmp: 0.03,
          swayFreq: 0.42,
        },
        cameraEnd: {
          position: [6.2, 0.65, 11.4],
          lookAt: [7.0, 0.5, -10.0],
          fov: 40,
          swayAmp: 0.025,
          swayFreq: 0.38,
        },
        heroSpan: {
          startX: 1.8,
          endX: 7.4,
          facing: 1,
          lanternLift: 0.55,
          entrySpeed: 0.9,
          exitSpeed: 0.25,
          pauseWindows: [{ start: 10.6, end: 12.0 }],
        },
      },
    ],
    transitions: [
      {
        id: 'act1-to-act2',
        kind: 'palette-mood-morph',
        fromSceneId: 'dusk-ascent',
        toSceneId: 'summit-beacon',
        startTime: 5.4,
        duration: 1.6,
        veilColor: '#d9a46e',
      },
    ],
    audioCues: [
      { time: 0.15, kind: 'curtain-swish', intensity: 0.65, pan: 0 },
      { time: 6.1, kind: 'ambient-shift', intensity: 0.72, pan: 0.1 },
      { time: 8.2, kind: 'observatory-chime', intensity: 0.75, pan: 0.25 },
      { time: 10.6, kind: 'bell-toll', intensity: 0.68, pan: 0.2 },
    ],
  };

  const cont = 'continuous';

  // Per-plane silhouette materials (dark #030305 velvet core + directional rim + Z-haze)
  const matP01 = createShadowSilhouetteMaterial({ materialClass: 'stone-strata', rimBoost: 0.72 });
  const matP02 = createShadowSilhouetteMaterial({ materialClass: 'stone-strata', rimBoost: 0.76 });
  const matP04 = createShadowSilhouetteMaterial({ materialClass: 'carved-wood', rimBoost: 0.85 });
  const matP05 = createShadowSilhouetteMaterial({ materialClass: 'stone-strata', rimBoost: 0.8 });
  const matP07 = createShadowSilhouetteMaterial({ materialClass: 'woven-felt', rimBoost: 0.92 });
  const matP08 = createShadowSilhouetteMaterial({
    materialClass: 'rock-strata',
    rimBoost: 0.88,
    receiveCastShadow: true,
  });
  const matP09 = createShadowSilhouetteMaterial({ materialClass: 'woven-felt', rimBoost: 1.05 });
  const matP12 = createShadowSilhouetteMaterial({ materialClass: 'rock-strata', rimBoost: 0.68 });
  const matP13 = createShadowSilhouetteMaterial({
    materialClass: 'gnarled-bark',
    rimBoost: 0.7,
    windStrength: 0.11,
    windFreq: 1.4,
  });

  const emissiveWarm = createShadowSilhouetteMaterial({
    emissiveColor: '#ffb85c',
    emissiveIntensity: 2.3,
    emissiveMode: 'vertex-attr',
    rimBoost: 0.4,
  });

  // P01 & P02: Distant mountain ridges (wide pan coverage + deep bottomY for native 9:16 & 1:1)
  const farPeaksA = createRidgeSilhouette(matP01, {
    width: 150,
    baseY: -4.2,
    bottomY: -50,
    maxHeight: 19.0,
    minHeight: 1.8,
    valleyDip: 0.42,
    valleyCenter: 0.52,
    seed: 'starter-peaks-a',
  });
  stage.addToPlane('P01_FAR_PEAKS_A', farPeaksA, cont);

  const farPeaksB = createRidgeSilhouette(matP02, {
    width: 140,
    baseY: -4.4,
    bottomY: -45,
    maxHeight: 14.5,
    minHeight: 1.5,
    valleyDip: 0.34,
    valleyCenter: 0.48,
    seed: 'starter-peaks-b',
  });
  stage.addToPlane('P02_FAR_PEAKS_B', farPeaksB, cont);

  // P03: Far horizon mist
  const farMistMat = createVolumetricMistMaterial({ seed: 2.9, opacity: 0.28, scale: 1.8 });
  lighting.registerMaterial(farMistMat);
  const farMistMesh = new THREE.Mesh(new THREE.PlaneGeometry(130, 36), farMistMat);
  farMistMesh.position.set(0, -1.0, 0);
  stage.addToPlane('P03_FAR_MIST', farMistMesh, cont);

  // P04: Distant landmark spire on ridge
  const landmark = createObservatorySpire(matP04, emissiveWarm, { scale: 0.92, seed: 'starter-spire' });
  landmark.group.position.set(9.2, -1.6, 0);
  stage.addToPlane('P04_DISTANT_FORTRESS', landmark.group, cont);

  // P05: Mid-far foothills
  const midFarPeaks = createRidgeSilhouette(matP05, {
    width: 120,
    baseY: -3.6,
    bottomY: -34,
    maxHeight: 9.2,
    minHeight: 1.0,
    valleyDip: 0.28,
    seed: 'starter-peaks-c',
  });
  stage.addToPlane('P05_MID_FAR_PEAKS', midFarPeaks, cont);

  // P07: Soaring companion owl across the valley
  const flyer = createProceduralOwlRig(matP07, emissiveWarm, { scale: 0.72 });
  stage.addToPlane('P07_REAR_ACTION', flyer.root, cont);

  // P08: Midground terrain & silhouette tree (receives P09->P08 cast shadows)
  const midTerrain = createCraggyTerrainStrip(matP08, {
    xStart: -28,
    xEnd: 34,
    bottomY: -24,
    heightFn: midTerrainHeight,
    tuftCount: 22,
    seed: 'starter-mid-terrain',
  });
  stage.addToPlane('P08_MID_TERRAIN', midTerrain, cont);

  const midTree = createGnarledTree(matP08, {
    height: 5.2,
    lean: 0.18,
    style: 'pine-bonsai',
    seed: 'starter-mid-tree',
  });
  midTree.position.set(5.4, midTerrainHeight(5.4) - 0.15, 0.1);
  stage.addToPlane('P08_MID_TERRAIN', midTree, cont);

  // P09: Hero craggy ridge + waymarker lantern + articulated traveler
  const heroSolver = createTerrainContactSolver('P09_HERO_ACTION', terrainHeight);
  const heroTerrain = createCraggyTerrainStrip(matP09, {
    xStart: -26,
    xEnd: 32,
    bottomY: -20,
    heightFn: terrainHeight,
    tuftCount: 24,
    seed: 'starter-hero-terrain',
  });
  stage.addToPlane('P09_HERO_ACTION', heroTerrain, cont);

  // Stone waymarker shrine at x = 6.8
  const shrinePost = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(0.28, 1.45), { surfaceType: 'stone-strata' }),
    matP09
  );
  shrinePost.position.set(6.8, terrainHeight(6.8) + 0.68, -0.05);
  shrinePost.userData.castShadow = false;
  stage.addToPlane('P09_HERO_ACTION', shrinePost, cont);

  const shrineFlame = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.CircleGeometry(0.16, 16), { emissive: 1 }),
    emissiveWarm
  );
  shrineFlame.position.set(6.8, terrainHeight(6.8) + 1.42, 0.02);
  shrineFlame.userData.castShadow = false;
  stage.addToPlane('P09_HERO_ACTION', shrineFlame, cont);

  const hero = createHeroRig(matP09, emissiveWarm, {
    scale: 1.05,
    style: 'nomad',
    weaponMode: 'lantern-staff',
    castShadow: true,
  });
  stage.addToPlane('P09_HERO_ACTION', hero.root, cont);

  // P10: Drifting golden fireflies
  const fireflies = createParticleSystem({
    kind: 'fireflies',
    count: 34,
    bounds: { x: 24, y: 8, z: 2.5 },
    center: [1.5, 0.6, 0],
    color: '#ffd485',
    secondaryColor: '#ff9642',
    size: 0.18,
    speed: 0.75,
    seed: 'starter-fireflies',
  });
  stage.addToPlane('P10_PROJECTILES_FX', fireflies.mesh, cont);

  // P11: Subtle low-lying drifting mist ribbon (keeps hero ridge silhouette dark & crisp)
  const nearMistMat = createVolumetricMistMaterial({ seed: 7.4, opacity: 0.16, scale: 2.8, speed: 0.22 });
  lighting.registerMaterial(nearMistMat);
  const nearMistMesh = new THREE.Mesh(new THREE.PlaneGeometry(70, 16), nearMistMat);
  nearMistMesh.position.set(0, -4.4, 0);
  stage.addToPlane('P11_NEAR_MIST_SMOKE', nearMistMesh, cont);

  // P12: Foreground framing rocks & roots
  const foreRocksLeft = createForegroundRootsAndRocks(matP12, {
    side: 'left',
    width: 5.4,
    height: 3.1,
    seed: 'starter-fore-left',
  });
  foreRocksLeft.position.set(-5.6, -3.5, 0);
  const foreRocksRight = createForegroundRootsAndRocks(matP12, {
    side: 'right',
    width: 5.4,
    height: 3.1,
    seed: 'starter-fore-right',
  });
  foreRocksRight.position.set(10.5, -3.5, 0);
  stage.addToPlane('P12_FORE_ROCKS_ROOTS', foreRocksLeft, cont);
  stage.addToPlane('P12_FORE_ROCKS_ROOTS', foreRocksRight, cont);

  // P13: Foreground framing canopy silhouettes
  const foreTreeLeft = createGnarledTree(matP13, {
    height: 5.6,
    lean: 0.52,
    style: 'ancient-oak',
    seed: 'starter-fore-tree-l',
  });
  foreTreeLeft.position.set(-6.0, -3.5, 0);
  stage.addToPlane('P13_FORE_TREES_CANOPY', foreTreeLeft, cont);

  const foreTreeRight = createGnarledTree(matP13, {
    height: 5.4,
    lean: -0.52,
    style: 'ancient-oak',
    seed: 'starter-fore-tree-r',
  });
  foreTreeRight.position.set(10.8, -3.5, 0);
  stage.addToPlane('P13_FORE_TREES_CANOPY', foreTreeRight, cont);

  return {
    spec,
    continuous: true,
    update(ctx: WorldUpdateContext) {
      const { time, activeScene, aspectProfile } = ctx;
      const span = activeScene.heroSpan ?? spec.scenes[0].heroSpan!;
      const sample = evaluateHeroTimelineSpan(
        span,
        activeScene.startTime,
        activeScene.endTime,
        time
      );

      updateHeroGait(hero, {
        t: time,
        x: sample.x,
        velocityX: sample.velocityX,
        facing: sample.facing,
        heightFn: (x) => heroSolver.getGroundY(x),
        lanternLift: sample.lanternLift,
      });

      const heroY = heroSolver.getGroundY(sample.x);

      // Animate distant armillary & soaring creature
      landmark.armillaryOuter.rotation.z = time * 0.28;
      landmark.armillaryInner.rotation.z = -time * 0.42;

      const flyX = -4.0 + time * 1.15;
      const flyY = 3.2 + Math.sin(time * 0.55) * 0.65;
      updateWingedCreature(flyer, {
        t: time,
        x: flyX,
        y: flyY,
        vx: 1.15,
        vy: Math.cos(time * 0.55) * 0.35,
        flapFreq: 2.1,
        flapAmp: 0.42,
        glideRatio: 0.45,
        facing: 1,
      });

      fireflies.setTime(time);
      farMistMesh.position.x = sample.x * 0.3;
      nearMistMesh.position.x = sample.x * 0.7;

      // Subtle opening curtain reveal across [0..0.85s], staying open cleanly thereafter
      const curtainOpen = THREE.MathUtils.lerp(
        0.72,
        1.0,
        THREE.MathUtils.smoothstep(time, 0.0, 0.85)
      );

      // Keep hero-carried lantern light casting dynamic P09 -> P08 silhouette shadow
      const lanternX = sample.x + sample.facing * 0.62;
      const lanternY = heroY + 1.38 + sample.lanternLift * 0.3;
      const spotRadius = aspectProfile.isPortrait ? 8.2 : 7.4;

      return {
        heroPosition: [sample.x, heroY, -10],
        heroVelocity: Math.abs(sample.velocityX),
        heroX: sample.x,
        heroVelocityX: sample.velocityX,
        curtainOpen,
        extraLights: [
          {
            id: 'hero-lantern',
            position: [lanternX, lanternY, -9.2],
            color: '#ffbe66',
            intensity: 2.35,
            radius: spotRadius,
            flickerAmp: 0.06,
            flickerFreq: 5.2,
            castsShadow: true,
          },
        ],
      };
    },
    dispose() {
      fireflies.dispose();
    },
  };
}
