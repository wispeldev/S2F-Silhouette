import * as THREE from 'three';
import { createRng, randRange } from '../core/rng.ts';
import { WalkHeightFn } from '../core/types.ts';
import { createBannerRibbonGeometry } from '../motion/cloth.ts';
import {
  createFireFlameMaterial,
  createSmokePlumeMaterial,
  FireFlameMaterial,
  SmokePlumeMaterial,
} from '../shaders/mist.glsl.ts';
import {
  createMountainWatchtowerTexture,
  createPainterlyQuadMesh,
} from './painterly.ts';
import { createRibbonSegment, tagSilhouetteGeometry } from './terrain.ts';

export interface ObservatoryOptions {
  scale?: number;
  seed?: number | string;
}

export interface ObservatoryRig {
  group: THREE.Group;
  armillaryOuter: THREE.Group;
  armillaryInner: THREE.Group;
  windowMeshes: THREE.Mesh[];
  beaconCore: THREE.Mesh;
}

export interface ViaductOptions {
  width: number;
  height: number;
  archCount?: number;
  archHeightRatio?: number;
  parapetHeight?: number;
  includeWindmill?: boolean;
  windmillX?: number;
  windmillScale?: number;
}

export interface ViaductRig {
  group: THREE.Group;
  windmillHub: THREE.Group | null;
}

export interface SuspensionBridgeOptions {
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  sag?: number;
  plankCount?: number;
  handrailHeight?: number;
  seed?: number | string;
}

export interface BridgePlankRecord {
  mesh: THREE.Mesh;
  x: number;
  baseY: number;
  baseRot: number;
}

export interface BridgeCableRecord {
  mesh: THREE.Mesh;
  yOffset: number;
  sagScale: number;
  flexFactor: number;
  basePositions: Float32Array;
  xCoords: Float32Array;
  baseYCoords: Float32Array;
}

export interface BridgeDropperRecord {
  mesh: THREE.Mesh;
  x: number;
  baseDeckY: number;
  baseRailY: number;
}

export interface SuspensionBridgeRig {
  group: THREE.Group;
  planks: BridgePlankRecord[];
  cables: BridgeCableRecord[];
  droppers: BridgeDropperRecord[];
  handrailHeight: number;
  leftX: number;
  rightX: number;
  leftY: number;
  rightY: number;
  sag: number;
}

export interface ClockworkGearOptions {
  radius: number;
  teeth?: number;
  spokeCount?: number;
  hubRadiusRatio?: number;
  rimThicknessRatio?: number;
  toothDepth?: number;
}

export interface GothicHallOptions {
  width: number;
  height: number;
  archCount?: number;
  pendulumCount?: number;
  wingPadding?: number;
  centerRose?: boolean;
  plinthY?: number;
}

export interface PendulumRig {
  pivot: THREE.Group;
  length: number;
  phase: number;
  amplitude: number;
  freq: number;
}

export interface GothicHallRig {
  group: THREE.Group;
  pendulums: PendulumRig[];
}

export interface HangingLanternOptions {
  scale?: number;
  bracketSide?: 'left' | 'right' | 'overhead';
  includeBracket?: boolean;
}

export interface HangingLanternRig {
  group: THREE.Group;
  lanternPivot: THREE.Group;
  glowCore: THREE.Mesh;
}

export interface BalconyOptions {
  width?: number;
  railingHeight?: number;
  includeCanopy?: boolean;
  strutAnchorSide?: 'left' | 'right' | 'both';
}

export interface DesertArcadeOptions {
  width: number;
  height: number;
  archCount?: number;
  wingPadding?: number;
}

export interface DesertCitadelOptions {
  scale?: number;
  seed?: number | string;
}

export interface ProsceniumOptions {
  openingWidth?: number;
  openingHeight?: number;
  outerWidth?: number;
  outerHeight?: number;
  cornerSize?: number;
}

/**
 * Helper to create a curved pagoda / observatory roof tier silhouette with upturned eaves.
 */
function createPagodaRoofGeometry(
  baseWidth: number,
  height: number,
  eaveCurl = 0.24
): THREE.BufferGeometry {
  const hw = baseWidth * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  // Sweeping concave roof slope to ridge crown
  shape.quadraticCurveTo(-hw * 0.45, height * 0.16, -hw * 0.12, height);
  // Central roof finial bump
  shape.lineTo(0, height * 1.12);
  shape.lineTo(hw * 0.12, height);
  shape.quadraticCurveTo(hw * 0.45, height * 0.16, hw, 0);
  // Upturned eave tips
  shape.quadraticCurveTo(hw * 0.92, -eaveCurl * 0.55, hw * 0.78, -eaveCurl * 0.18);
  shape.lineTo(-hw * 0.78, -eaveCurl * 0.18);
  shape.quadraticCurveTo(-hw * 0.92, -eaveCurl * 0.55, -hw, 0);
  shape.closePath();

  return tagSilhouetteGeometry(new THREE.ShapeGeometry(shape, 12));
}

/**
 * Creates a carved lattice balustrade panel with open backlit cutouts.
 */
function createBalustradePanel(
  material: THREE.Material,
  width: number,
  height: number,
  bays = 4
): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.5, 0);
  shape.lineTo(-width * 0.5, height);
  shape.lineTo(width * 0.5, height);
  shape.lineTo(width * 0.5, 0);
  shape.closePath();

  const marginX = 0.06;
  const marginY = 0.08;
  const bayW = (width - marginX * (bays + 1)) / bays;
  const bayH = height - marginY * 2;

  if (bayW > 0.04 && bayH > 0.04) {
    for (let i = 0; i < bays; i++) {
      const x0 = -width * 0.5 + marginX + i * (bayW + marginX);
      const hole = new THREE.Path();
      hole.moveTo(x0, marginY);
      hole.lineTo(x0, marginY + bayH * 0.75);
      hole.quadraticCurveTo(x0 + bayW * 0.5, marginY + bayH, x0 + bayW, marginY + bayH * 0.75);
      hole.lineTo(x0 + bayW, marginY);
      hole.closePath();
      shape.holes.push(hole);
    }
  }

  const geo = tagSilhouetteGeometry(new THREE.ShapeGeometry(shape, 1));
  return new THREE.Mesh(geo, material);
}

/**
 * 1. Multi-tiered Observatory spire, cantilevered side gazebo, celestial astrolabe dome,
 * and warm glowing window slits.
 */
export function createObservatorySpire(
  silhouetteMaterial: THREE.Material,
  emissiveMaterial: THREE.Material,
  options: ObservatoryOptions = {}
): ObservatoryRig {
  const { scale = 1.0 } = options;
  const group = new THREE.Group();
  group.name = 'ObservatorySpire';

  const windowMeshes: THREE.Mesh[] = [];

  // Main stone/timber foundation podium overhanging cliff
  const baseShape = new THREE.Shape();
  baseShape.moveTo(-2.6, -1.5);
  baseShape.lineTo(-2.75, 0.25);
  baseShape.lineTo(2.75, 0.25);
  baseShape.lineTo(2.6, -1.5);
  baseShape.closePath();
  group.add(new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(baseShape, 1)), silhouetteMaterial));

  // Cantilevered diagonal timber struts beneath left gazebo overlook
  for (const sx of [-2.45, -1.95, -1.45]) {
    group.add(createRibbonSegment(silhouetteMaterial, sx, 0.2, sx + 0.55, -0.78, 0.1, 0, 0.01, 2));
  }

  // Left cantilevered lookout gazebo pavilion
  const gazeboX = -2.05;
  const gazeboBalustrade = createBalustradePanel(silhouetteMaterial, 1.55, 0.52, 4);
  gazeboBalustrade.position.set(gazeboX, 0.25, 0.02);
  group.add(gazeboBalustrade);

  for (const px of [-0.7, -0.25, 0.25, 0.7]) {
    const colGeo = tagSilhouetteGeometry(new THREE.PlaneGeometry(0.08, 1.35));
    const col = new THREE.Mesh(colGeo, silhouetteMaterial);
    col.position.set(gazeboX + px, 0.92, 0.01);
    group.add(col);
  }
  const gazeboRoof = new THREE.Mesh(createPagodaRoofGeometry(2.15, 0.85, 0.2), silhouetteMaterial);
  gazeboRoof.position.set(gazeboX, 1.58, 0.02);
  group.add(gazeboRoof);

  // Main two-tier Observatory hall body
  const lowerHallGeo = tagSilhouetteGeometry(new THREE.PlaneGeometry(3.5, 1.45));
  const lowerHall = new THREE.Mesh(lowerHallGeo, silhouetteMaterial);
  lowerHall.position.set(0.55, 0.96, 0);
  group.add(lowerHall);

  // Glowing mullioned window slits in lower hall
  for (const wx of [-0.65, -0.1, 0.45, 1.0, 1.55]) {
    const winGeo = tagSilhouetteGeometry(new THREE.PlaneGeometry(0.24, 0.62), { emissive: 1 });
    const win = new THREE.Mesh(winGeo, emissiveMaterial);
    win.position.set(wx, 0.96, 0.025);
    group.add(win);
    windowMeshes.push(win);

    // Subtle vertical lattice mullion over glowing window
    const barGeo = tagSilhouetteGeometry(new THREE.PlaneGeometry(0.03, 0.64));
    const bar = new THREE.Mesh(barGeo, silhouetteMaterial);
    bar.position.set(wx, 0.96, 0.035);
    group.add(bar);
  }

  // First sweeping pagoda eave roof
  const tier1Roof = new THREE.Mesh(createPagodaRoofGeometry(4.6, 1.05, 0.26), silhouetteMaterial);
  tier1Roof.position.set(0.55, 1.65, 0.02);
  group.add(tier1Roof);

  // Second upper gallery & glowing lantern slit windows
  const upperHallGeo = tagSilhouetteGeometry(new THREE.PlaneGeometry(2.55, 0.98));
  const upperHall = new THREE.Mesh(upperHallGeo, silhouetteMaterial);
  upperHall.position.set(0.55, 2.55, 0);
  group.add(upperHall);

  for (const wx of [-0.15, 0.3, 0.8, 1.25]) {
    const winGeo = tagSilhouetteGeometry(new THREE.PlaneGeometry(0.18, 0.42), { emissive: 1 });
    const win = new THREE.Mesh(winGeo, emissiveMaterial);
    win.position.set(wx, 2.58, 0.025);
    group.add(win);
    windowMeshes.push(win);
  }

  // Second sweeping eave roof
  const tier2Roof = new THREE.Mesh(createPagodaRoofGeometry(3.45, 0.88, 0.24), silhouetteMaterial);
  tier2Roof.position.set(0.55, 3.0, 0.02);
  group.add(tier2Roof);

  // Celestial dome & brass telescope cupola at summit
  const domeShape = new THREE.Shape();
  domeShape.absarc(0, 0, 0.82, 0, Math.PI, false);
  domeShape.closePath();
  const domeMesh = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(domeShape, 18)),
    silhouetteMaterial
  );
  domeMesh.position.set(0.55, 3.68, 0.01);
  group.add(domeMesh);

  // Telescope barrel poking from dome slit
  const scope = createRibbonSegment(silhouetteMaterial, 0.55, 4.08, 1.48, 4.78, 0.16, 0, 0.03, 2);
  group.add(scope);

  // Rotating Celestial Armillary Rings & Observatory Spire Beacon
  const armillaryOuter = new THREE.Group();
  armillaryOuter.position.set(0.55, 4.55, 0.04);
  const outerRingGeo = tagSilhouetteGeometry(new THREE.RingGeometry(0.62, 0.72, 32));
  armillaryOuter.add(new THREE.Mesh(outerRingGeo, silhouetteMaterial));
  // Cardinal teeth on outer ring
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const tick = new THREE.Mesh(tagSilhouetteGeometry(new THREE.PlaneGeometry(0.06, 0.16)), silhouetteMaterial);
    tick.position.set(Math.cos(a) * 0.74, Math.sin(a) * 0.74, 0);
    tick.rotation.z = a + Math.PI * 0.5;
    armillaryOuter.add(tick);
  }
  group.add(armillaryOuter);

  const armillaryInner = new THREE.Group();
  armillaryInner.position.set(0.55, 4.55, 0.05);
  const innerRingGeo = tagSilhouetteGeometry(new THREE.RingGeometry(0.38, 0.46, 28));
  armillaryInner.add(new THREE.Mesh(innerRingGeo, silhouetteMaterial));
  group.add(armillaryInner);

  const beaconGeo = tagSilhouetteGeometry(new THREE.CircleGeometry(0.18, 20), { emissive: 1 });
  const beaconCore = new THREE.Mesh(beaconGeo, emissiveMaterial);
  beaconCore.position.set(0.55, 4.55, 0.045);
  group.add(beaconCore);

  // Tall pinnacle spire needle
  const spireShape = new THREE.Shape();
  spireShape.moveTo(-0.07, 0);
  spireShape.lineTo(0, 0.95);
  spireShape.lineTo(0.07, 0);
  spireShape.closePath();
  const spireMesh = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(spireShape, 1)),
    silhouetteMaterial
  );
  spireMesh.position.set(0.55, 4.48, 0.01);
  group.add(spireMesh);

  group.scale.setScalar(scale);
  return { group, armillaryOuter, armillaryInner, windowMeshes, beaconCore };
}

/**
 * 2. Multi-arch stone viaduct with corbelled parapet and optional rotating windmill tower.
 */
export function createViaductAndWindmill(
  silhouetteMaterial: THREE.Material,
  emissiveMaterial: THREE.Material,
  options: ViaductOptions
): ViaductRig {
  const {
    width,
    height,
    archCount = 5,
    archHeightRatio = 0.66,
    parapetHeight = 0.35,
    includeWindmill = true,
    windmillX = -width * 0.28,
    windmillScale = 1.0,
  } = options;

  const group = new THREE.Group();
  group.name = 'ViaductAndWindmill';

  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(-hw, height);
  shape.lineTo(hw, height);
  shape.lineTo(hw, 0);
  shape.closePath();

  // Carve masonry arch bays via Shape.holes
  const pierWidth = width / (archCount * 3.1 + 1);
  const bayWidth = (width - pierWidth * (archCount + 1)) / archCount;
  const springY = height * archHeightRatio * 0.58;
  const crownY = height * archHeightRatio;

  for (let i = 0; i < archCount; i++) {
    const xL = -hw + pierWidth + i * (bayWidth + pierWidth);
    const xR = xL + bayWidth;
    const cx = (xL + xR) * 0.5;
    const archHole = new THREE.Path();
    archHole.moveTo(xL, 0);
    archHole.lineTo(xL, springY);
    archHole.quadraticCurveTo(xL, crownY, cx, crownY);
    archHole.quadraticCurveTo(xR, crownY, xR, springY);
    archHole.lineTo(xR, 0);
    archHole.closePath();
    shape.holes.push(archHole);
  }

  const viaductMesh = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(shape, 12)),
    silhouetteMaterial
  );
  group.add(viaductMesh);

  // Corbelled parapet battlements along the top deck
  const crenelCount = Math.max(8, Math.floor(width / 0.85));
  const crenelW = width / crenelCount;
  for (let c = 0; c < crenelCount; c++) {
    if (c % 2 === 0) {
      const merlon = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.PlaneGeometry(crenelW * 0.72, parapetHeight)),
        silhouetteMaterial
      );
      merlon.position.set(-hw + (c + 0.5) * crenelW, height + parapetHeight * 0.5, 0.01);
      group.add(merlon);
    }
  }

  let windmillHub: THREE.Group | null = null;
  if (includeWindmill) {
    const millGroup = new THREE.Group();
    millGroup.name = 'ClockworkWindmill';
    millGroup.position.set(windmillX, height, 0.04);

    // Tapered stone windmill tower
    const towerShape = new THREE.Shape();
    towerShape.moveTo(-0.95, 0);
    towerShape.lineTo(-0.62, 3.2);
    towerShape.lineTo(0.62, 3.2);
    towerShape.lineTo(0.95, 0);
    towerShape.closePath();
    millGroup.add(new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(towerShape, 1)), silhouetteMaterial));

    // Conical shingled roof cap
    const capShape = new THREE.Shape();
    capShape.moveTo(-0.78, 3.15);
    capShape.quadraticCurveTo(-0.35, 4.1, 0, 4.45);
    capShape.quadraticCurveTo(0.35, 4.1, 0.78, 3.15);
    capShape.closePath();
    millGroup.add(new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(capShape, 6)), silhouetteMaterial));

    // Warm glowing circular mill window
    const winMesh = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.CircleGeometry(0.22, 16), { emissive: 1 }),
      emissiveMaterial
    );
    winMesh.position.set(0, 1.85, 0.02);
    millGroup.add(winMesh);

    // Rotating 4-blade lattice windmill sails
    windmillHub = new THREE.Group();
    windmillHub.position.set(0, 2.95, 0.08);
    const hubCap = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.CircleGeometry(0.18, 16)),
      silhouetteMaterial
    );
    windmillHub.add(hubCap);

    const bladeLength = 2.65;
    for (let b = 0; b < 4; b++) {
      const bladePivot = new THREE.Group();
      bladePivot.rotation.z = (b * Math.PI) / 2 + 0.35;

      // Main wooden spar
      const spar = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.PlaneGeometry(0.085, bladeLength)),
        silhouetteMaterial
      );
      spar.position.set(0, bladeLength * 0.5, 0);
      bladePivot.add(spar);

      // Lattice sail frame (outer rail + cross battens)
      const sailW = 0.54;
      const sailStart = 0.55;
      const sailEnd = bladeLength - 0.08;
      const sideRail = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.PlaneGeometry(0.035, sailEnd - sailStart)),
        silhouetteMaterial
      );
      sideRail.position.set(sailW, (sailStart + sailEnd) * 0.5, 0);
      bladePivot.add(sideRail);

      const rungCount = 8;
      for (let r = 0; r <= rungCount; r++) {
        const ry = THREE.MathUtils.lerp(sailStart, sailEnd, r / rungCount);
        const rung = new THREE.Mesh(
          tagSilhouetteGeometry(new THREE.PlaneGeometry(sailW, 0.028)),
          silhouetteMaterial
        );
        rung.position.set(sailW * 0.5, ry, 0);
        bladePivot.add(rung);
      }

      // Vertical lattice mid-rib
      const midRib = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.PlaneGeometry(0.025, sailEnd - sailStart)),
        silhouetteMaterial
      );
      midRib.position.set(sailW * 0.5, (sailStart + sailEnd) * 0.5, 0);
      bladePivot.add(midRib);

      windmillHub.add(bladePivot);
    }

    millGroup.add(windmillHub);
    millGroup.scale.setScalar(windmillScale);
    group.add(millGroup);
  }

  return { group, windmillHub };
}

/**
 * 3. Catenary rope-and-plank suspension bridge with per-plank deflection records.
 */
export function createSuspensionBridge(
  material: THREE.Material,
  options: SuspensionBridgeOptions
): SuspensionBridgeRig {
  const {
    leftX,
    leftY,
    rightX,
    rightY,
    sag = 0.95,
    plankCount = 34,
    handrailHeight = 0.85,
    seed = 'bridge',
  } = options;

  const rng = createRng(seed);
  const group = new THREE.Group();
  group.name = 'SuspensionBridge';

  const span = Math.max(0.5, rightX - leftX);
  const evalDeckY = (t: number) =>
    THREE.MathUtils.lerp(leftY, rightY, t) - 4 * t * (1 - t) * sag;

  // Heavy timber abutment posts at both cliff edges
  for (const end of [
    { x: leftX, y: leftY, dir: -1 },
    { x: rightX, y: rightY, dir: 1 },
  ]) {
    for (const offset of [0, end.dir * 0.36]) {
      const post = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.PlaneGeometry(0.14, handrailHeight + 0.55)),
        material
      );
      post.position.set(end.x + offset, end.y + (handrailHeight - 0.1) * 0.5, 0.02);
      post.rotation.z = end.dir * -0.05;
      group.add(post);
    }
    // Tie-back anchor ropes pinned into cliff rock
    group.add(
      createRibbonSegment(
        material,
        end.x,
        end.y + handrailHeight * 0.92,
        end.x + end.dir * 1.25,
        end.y - 0.2,
        0.032,
        0.04,
        0.01,
        4
      )
    );
  }

  // Continuous deformable sagging handrail cables (upper + mid) and deck carrier cable
  const cableSegments = 32;
  const cables: BridgeCableRecord[] = [];
  for (const [yOffset, thickness, sagScale, flexFactor] of [
    [handrailHeight, 0.038, 1.08, 0.62],
    [handrailHeight * 0.5, 0.022, 1.03, 0.78],
    [-0.04, 0.045, 1.0, 1.0],
  ] as Array<[number, number, number, number]>) {
    const cableSag = sag * sagScale;
    const vertCount = (cableSegments + 1) * 2;
    const positions = new Float32Array(vertCount * 3);
    const basePositions = new Float32Array(vertCount * 3);
    const xCoords = new Float32Array(vertCount);
    const baseYCoords = new Float32Array(vertCount);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    for (let i = 0; i <= cableSegments; i++) {
      const u = i / cableSegments;
      const x = leftX + u * span;
      const y = THREE.MathUtils.lerp(leftY, rightY, u) - 4 * u * (1 - u) * cableSag + yOffset;
      const uNext = Math.min(1, u + 0.01);
      const uPrev = Math.max(0, u - 0.01);
      const dx = (uNext - uPrev) * span;
      const dy =
        THREE.MathUtils.lerp(leftY, rightY, uNext) -
        4 * uNext * (1 - uNext) * cableSag -
        (THREE.MathUtils.lerp(leftY, rightY, uPrev) - 4 * uPrev * (1 - uPrev) * cableSag);
      const len = Math.max(1e-4, Math.hypot(dx, dy));
      const nx = (-dy / len) * (thickness * 0.5);
      const ny = (dx / len) * (thickness * 0.5);

      const v0 = i * 2;
      const v1 = v0 + 1;
      positions[v0 * 3 + 0] = x + nx;
      positions[v0 * 3 + 1] = y + ny;
      positions[v0 * 3 + 2] = 0.015;
      positions[v1 * 3 + 0] = x - nx;
      positions[v1 * 3 + 1] = y - ny;
      positions[v1 * 3 + 2] = 0.015;

      xCoords[v0] = x;
      xCoords[v1] = x;
      baseYCoords[v0] = y + ny;
      baseYCoords[v1] = y - ny;

      uvs[v0 * 2 + 0] = u;
      uvs[v0 * 2 + 1] = 1;
      uvs[v1 * 2 + 0] = u;
      uvs[v1 * 2 + 1] = 0;

      if (i < cableSegments) {
        const n0 = (i + 1) * 2;
        const n1 = n0 + 1;
        indices.push(v0, v1, n0, v1, n1, n0);
      }
    }
    basePositions.set(positions);

    const cableGeo = new THREE.BufferGeometry();
    cableGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    cableGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    cableGeo.setIndex(indices);
    cableGeo.computeVertexNormals();
    tagSilhouetteGeometry(cableGeo, { surfaceType: 'carved-wood' });

    const cableMesh = new THREE.Mesh(cableGeo, material);
    cableMesh.name = 'BridgeCableRibbon';
    group.add(cableMesh);
    cables.push({
      mesh: cableMesh,
      yOffset,
      sagScale,
      flexFactor,
      basePositions,
      xCoords,
      baseYCoords,
    });
  }

  // Dynamic vertical dropper ropes connecting handrail to deck (scale.y stretches cleanly with deflection)
  const droppers: BridgeDropperRecord[] = [];
  const dropperCount = Math.max(10, Math.round(plankCount * 0.6));
  for (let d = 1; d < dropperCount; d++) {
    const t = d / dropperCount;
    const dx = leftX + t * span;
    const deckY = evalDeckY(t);
    const railY =
      THREE.MathUtils.lerp(leftY, rightY, t) - 4 * t * (1 - t) * (sag * 1.08) + handrailHeight;
    const dropLen = Math.max(0.05, railY - deckY);
    const dropGeo = tagSilhouetteGeometry(new THREE.PlaneGeometry(0.024, 1), {
      surfaceType: 'carved-wood',
    });
    const dropMesh = new THREE.Mesh(dropGeo, material);
    dropMesh.position.set(dx, (deckY + railY) * 0.5, 0.01);
    dropMesh.scale.y = dropLen;
    group.add(dropMesh);
    droppers.push({
      mesh: dropMesh,
      x: dx,
      baseDeckY: deckY,
      baseRailY: railY,
    });
  }

  // Individual weathered wooden planks
  const planks: BridgePlankRecord[] = [];
  const stepX = span / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const t = (p + 0.5) / plankCount;
    const px = leftX + t * span;
    const py = evalDeckY(t);
    const slope = (evalDeckY(Math.min(1, t + 0.02)) - evalDeckY(Math.max(0, t - 0.02))) / (0.04 * span);
    const baseRot = Math.atan(slope) + randRange(rng, -0.05, 0.05);
    const pw = stepX * randRange(rng, 0.72, 0.9);
    const ph = randRange(rng, 0.075, 0.115);

    const plankShape = new THREE.Shape();
    plankShape.moveTo(-pw * 0.52, -ph * 0.5);
    plankShape.lineTo(-pw * 0.48, ph * 0.5);
    plankShape.lineTo(pw * 0.5, ph * 0.46);
    plankShape.lineTo(pw * 0.52, -ph * 0.52);
    plankShape.closePath();

    const plankMesh = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(plankShape, 1)),
      material
    );
    plankMesh.position.set(px, py - 0.03, 0.03);
    plankMesh.rotation.z = baseRot;
    group.add(plankMesh);
    planks.push({ mesh: plankMesh, x: px, baseY: py - 0.03, baseRot });
  }

  return { group, planks, cables, droppers, handrailHeight, leftX, rightX, leftY, rightY, sag };
}

/**
 * 4. Giant silhouetted clockwork gear with trapezoidal teeth and spoked openwork cutouts.
 */
export function createClockworkGear(
  material: THREE.Material,
  options: ClockworkGearOptions
): THREE.Mesh {
  const {
    radius,
    teeth = 18,
    spokeCount = 6,
    hubRadiusRatio = 0.22,
    rimThicknessRatio = 0.16,
    toothDepth = radius * 0.14,
  } = options;

  const outerR = radius;
  const rootR = radius - toothDepth;
  const innerRimR = rootR * (1 - rimThicknessRatio);
  const hubR = rootR * hubRadiusRatio;

  const shape = new THREE.Shape();
  const stepAngle = (Math.PI * 2) / teeth;

  for (let i = 0; i < teeth; i++) {
    const a0 = i * stepAngle;
    const a1 = a0 + stepAngle * 0.18;
    const a2 = a0 + stepAngle * 0.32;
    const a3 = a0 + stepAngle * 0.58;
    const a4 = a0 + stepAngle * 0.72;

    const p0x = Math.cos(a0) * rootR;
    const p0y = Math.sin(a0) * rootR;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);

    shape.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    shape.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
    shape.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
  }
  shape.closePath();

  // Central axle bore hole
  const axleHole = new THREE.Path();
  axleHole.absarc(0, 0, hubR * 0.42, 0, Math.PI * 2, true);
  shape.holes.push(axleHole);

  // Radial spoke sector cutouts so backlit sky & mist shine right through the clockwork
  if (spokeCount >= 3 && innerRimR > hubR * 1.25) {
    const sectorAngle = (Math.PI * 2) / spokeCount;
    const spokeAngularPad = 0.14;
    for (let s = 0; s < spokeCount; s++) {
      const sa0 = s * sectorAngle + spokeAngularPad;
      const sa1 = (s + 1) * sectorAngle - spokeAngularPad;
      if (sa1 <= sa0) continue;

      const cutout = new THREE.Path();
      cutout.absarc(0, 0, hubR, sa0, sa1, false);
      cutout.lineTo(Math.cos(sa1) * innerRimR, Math.sin(sa1) * innerRimR);
      cutout.absarc(0, 0, innerRimR, sa1, sa0, true);
      cutout.closePath();
      shape.holes.push(cutout);
    }
  }

  const geo = tagSilhouetteGeometry(new THREE.ShapeGeometry(shape, 1));
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'ClockworkGear';
  return mesh;
}

/**
 * Helper to create a spoked Gothic rose-tracery medallion inside a circular opening.
 */
function createRoseTraceryWheel(
  material: THREE.Material,
  outerRadius: number,
  spokeCount = 8
): THREE.Group {
  const wheel = new THREE.Group();
  const outerRing = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.RingGeometry(outerRadius * 0.82, outerRadius, 28)),
    material
  );
  wheel.add(outerRing);

  const innerRing = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.RingGeometry(outerRadius * 0.22, outerRadius * 0.34, 20)),
    material
  );
  wheel.add(innerRing);

  for (let s = 0; s < spokeCount; s++) {
    const a = (s / spokeCount) * Math.PI * 2;
    const spoke = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(outerRadius * 0.08, outerRadius * 1.68)),
      material
    );
    spoke.rotation.z = a;
    wheel.add(spoke);
  }
  return wheel;
}

/**
 * Helper to create a Moorish 8-pointed Rub el Hizb geometric star lattice (for desert arches).
 */
function createMoorishStarLattice(
  material: THREE.Material,
  outerRadius: number
): THREE.Group {
  const starGroup = new THREE.Group();
  const r = outerRadius;
  const inner = r * 0.62;

  // Two rotated interlocking 4-point star frames forming an 8-point Moorish octagram
  for (let rot = 0; rot < 2; rot++) {
    const sq = new THREE.Shape();
    const s = r * 0.72;
    sq.moveTo(-s, -s);
    sq.lineTo(s, -s);
    sq.lineTo(s, s);
    sq.lineTo(-s, s);
    sq.closePath();

    const hole = new THREE.Path();
    const hs = s * 0.74;
    hole.moveTo(-hs, -hs);
    hole.lineTo(hs, -hs);
    hole.lineTo(hs, hs);
    hole.lineTo(-hs, hs);
    hole.closePath();
    sq.holes.push(hole);

    const frame = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(sq, 1)),
      material
    );
    frame.rotation.z = rot * (Math.PI * 0.25);
    starGroup.add(frame);
  }

  // Delicate inner diamond filigree cross
  const rosette = new THREE.Shape();
  for (let p = 0; p < 8; p++) {
    const a = (p / 8) * Math.PI * 2;
    const rad = p % 2 === 0 ? inner * 0.72 : inner * 0.32;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (p === 0) rosette.moveTo(px, py);
    else rosette.lineTo(px, py);
  }
  rosette.closePath();
  starGroup.add(new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(rosette, 1)), material));

  return starGroup;
}

/**
 * 5. Towering Gothic lancet arches with clustered columns, capitals, rose tracery,
 * flanking masonry wings (zero side slits), and articulated swinging pendulums.
 */
export function createGothicLancetHall(
  silhouetteMaterial: THREE.Material,
  options: GothicHallOptions
): GothicHallRig {
  const {
    width,
    height,
    archCount = 3,
    pendulumCount = 3,
    wingPadding = 10,
    centerRose = true,
    plinthY = 5.85,
  } = options;
  const group = new THREE.Group();
  group.name = 'GothicLancetHall';

  const hw = width * 0.5;
  const totalHw = hw + wingPadding;
  const wallShape = new THREE.Shape();
  wallShape.moveTo(-totalHw, 0);
  wallShape.lineTo(-totalHw, height);
  wallShape.lineTo(totalHw, height);
  wallShape.lineTo(totalHw, 0);
  wallShape.closePath();

  const pierW = width / (archCount * 3.4 + 1);
  const bayW = (width - pierW * (archCount + 1)) / archCount;
  const springY = height * 0.54;
  const apexY = height * 0.86;

  for (let i = 0; i < archCount; i++) {
    const xL = -hw + pierW + i * (bayW + pierW);
    const xR = xL + bayW;
    const cx = (xL + xR) * 0.5;

    const lancet = new THREE.Path();
    lancet.moveTo(xL, 0);
    lancet.lineTo(xL, springY);
    lancet.quadraticCurveTo(xL + bayW * 0.06, apexY * 0.94, cx, apexY);
    lancet.quadraticCurveTo(xR - bayW * 0.06, apexY * 0.94, xR, springY);
    lancet.lineTo(xR, 0);
    lancet.closePath();
    wallShape.holes.push(lancet);
  }

  group.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(wallShape, 14), {
        surfaceType: 'stone-strata',
        uvScale: 0.28,
      }),
      silhouetteMaterial
    )
  );

  // Architectural moldings: plinth bases & smooth pier capitals at floor/springline
  for (let i = 0; i <= archCount; i++) {
    const pierCenterX = -hw + pierW * 0.5 + i * (bayW + pierW);

    // Subtle molded Gothic pier capital aligned cleanly with springline
    const capShape = new THREE.Shape();
    capShape.moveTo(-pierW * 0.52, springY - 0.24);
    capShape.quadraticCurveTo(-pierW * 0.56, springY + 0.05, -pierW * 0.58, springY + 0.14);
    capShape.lineTo(pierW * 0.58, springY + 0.14);
    capShape.quadraticCurveTo(pierW * 0.56, springY + 0.05, pierW * 0.52, springY - 0.24);
    capShape.closePath();
    const capMesh = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(capShape, 4)),
      silhouetteMaterial
    );
    capMesh.position.set(pierCenterX, 0, 0.03);
    group.add(capMesh);

    // Stepped stone pier plinth base sitting on floor line
    const plinth = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(pierW * 1.18, 0.95)),
      silhouetteMaterial
    );
    plinth.position.set(pierCenterX, plinthY + 0.45, 0.03);
    group.add(plinth);
  }

  // Smooth continuous lancet archivolt hood-moldings & rose-window tracery
  const centerIdx = archCount % 2 === 1 ? Math.floor(archCount / 2) : -1;
  for (let i = 0; i < archCount; i++) {
    const xL = -hw + pierW + i * (bayW + pierW);
    const xR = xL + bayW;
    const cx = (xL + xR) * 0.5;
    const mOut = 0.22;

    const hoodShape = new THREE.Shape();
    hoodShape.moveTo(xL - mOut, springY);
    hoodShape.quadraticCurveTo(xL + bayW * 0.04 - mOut, apexY * 0.95 + mOut * 0.5, cx, apexY + mOut);
    hoodShape.quadraticCurveTo(xR - bayW * 0.04 + mOut, apexY * 0.95 + mOut * 0.5, xR + mOut, springY);
    hoodShape.lineTo(xR, springY);
    hoodShape.quadraticCurveTo(xR - bayW * 0.06, apexY * 0.94, cx, apexY);
    hoodShape.quadraticCurveTo(xL + bayW * 0.06, apexY * 0.94, xL, springY);
    hoodShape.closePath();
    group.add(
      new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(hoodShape, 12)), silhouetteMaterial)
    );

    if (centerRose || i !== centerIdx) {
      const wheel = createRoseTraceryWheel(silhouetteMaterial, bayW * 0.22, 8);
      wheel.position.set(cx, apexY * 0.78, 0.02);
      group.add(wheel);
    }
  }

  // Swinging brass-silhouette pendulums hung from the upper vault
  const pendulums: PendulumRig[] = [];
  for (let p = 0; p < pendulumCount; p++) {
    const px = THREE.MathUtils.lerp(-hw * 0.65, hw * 0.65, pendulumCount === 1 ? 0.5 : p / (pendulumCount - 1));
    const len = height * (0.48 + (p % 2) * 0.14);

    const pivot = new THREE.Group();
    pivot.name = `Pendulum_${p}`;
    pivot.position.set(px, height * 0.95, 0.06 + p * 0.02);

    const rod = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.055, len)),
      silhouetteMaterial
    );
    rod.position.set(0, -len * 0.5, 0);
    pivot.add(rod);

    const bobDisc = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.CircleGeometry(0.42, 24)),
      silhouetteMaterial
    );
    bobDisc.position.set(0, -len, 0);
    pivot.add(bobDisc);

    const bobInnerRing = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.RingGeometry(0.46, 0.54, 24)),
      silhouetteMaterial
    );
    bobInnerRing.position.set(0, -len, 0.01);
    pivot.add(bobInnerRing);

    group.add(pivot);
    pendulums.push({
      pivot,
      length: len,
      phase: p * 1.45,
      amplitude: 0.22 + (p % 2) * 0.06,
      freq: 1.25 - (p % 2) * 0.18,
    });
  }

  return { group, pendulums };
}

/**
 * 6. Hanging street lantern on an ornate curved wrought-iron bracket.
 */
export function createHangingLantern(
  silhouetteMaterial: THREE.Material,
  emissiveMaterial: THREE.Material,
  options: HangingLanternOptions = {}
): HangingLanternRig {
  const { scale = 1.0, bracketSide = 'left', includeBracket = true } = options;
  const group = new THREE.Group();
  group.name = 'HangingLantern';

  const dir = bracketSide === 'right' ? -1 : 1;

  if (includeBracket && bracketSide !== 'overhead') {
    // Curved S-scroll iron arm extending out from wall/pillar
    group.add(createRibbonSegment(silhouetteMaterial, 0, 0.2, dir * 0.72, 0.42, 0.05, -0.14, 0, 8));
    // Lower ornamental scroll brace
    group.add(createRibbonSegment(silhouetteMaterial, 0, -0.24, dir * 0.48, 0.34, 0.036, 0.12, 0, 6));
  }

  const lanternPivot = new THREE.Group();
  lanternPivot.position.set(bracketSide === 'overhead' ? 0 : dir * 0.72, bracketSide === 'overhead' ? 0 : 0.42, 0.01);

  // Suspension chain
  const chain = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(0.025, 0.28)),
    silhouetteMaterial
  );
  chain.position.set(0, -0.14, 0);
  lanternPivot.add(chain);

  // Lantern peaked cap
  const capShape = new THREE.Shape();
  capShape.moveTo(-0.22, -0.36);
  capShape.lineTo(0, -0.24);
  capShape.lineTo(0.22, -0.36);
  capShape.closePath();
  lanternPivot.add(new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(capShape, 1)), silhouetteMaterial));

  // Glowing inner lantern glass core
  const glowShape = new THREE.Shape();
  glowShape.moveTo(-0.14, -0.36);
  glowShape.lineTo(-0.11, -0.68);
  glowShape.lineTo(0.11, -0.68);
  glowShape.lineTo(0.14, -0.36);
  glowShape.closePath();
  const glowCore = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(glowShape, 1), { emissive: 1 }),
    emissiveMaterial
  );
  glowCore.position.z = 0.005;
  lanternPivot.add(glowCore);

  // Vertical protective lantern cage bars
  for (const bx of [-0.13, 0, 0.13]) {
    const bar = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.022, 0.34)),
      silhouetteMaterial
    );
    bar.position.set(bx, -0.52, 0.012);
    lanternPivot.add(bar);
  }

  // Bottom lantern base & finial tip
  const baseShape = new THREE.Shape();
  baseShape.moveTo(-0.15, -0.68);
  baseShape.lineTo(0.15, -0.68);
  baseShape.lineTo(0, -0.82);
  baseShape.closePath();
  lanternPivot.add(new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(baseShape, 1)), silhouetteMaterial));

  group.add(lanternPivot);
  group.scale.setScalar(scale);
  return { group, lanternPivot, glowCore };
}

/**
 * 7. Summit cliff-edge balcony balustrade with cliff-anchored struts and overhanging eave.
 */
export function createSummitBalcony(
  material: THREE.Material,
  options: BalconyOptions = {}
): THREE.Group {
  const {
    width = 5.4,
    railingHeight = 0.86,
    includeCanopy = true,
    strutAnchorSide = 'left',
  } = options;
  const group = new THREE.Group();
  group.name = 'SummitBalcony';

  const hw = width * 0.5;

  // Heavy deck slab
  const deck = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(width + 0.3, 0.24)),
    material
  );
  deck.position.set(0, -0.12, 0.01);
  group.add(deck);

  // Diagonal cantilevered cliff support struts anchored strictly on the cliff-supported side
  const strutRanges: Array<[number, number, number]> =
    strutAnchorSide === 'left'
      ? [[-hw * 0.85, -hw * 0.06, -0.85]]
      : strutAnchorSide === 'right'
        ? [[hw * 0.06, hw * 0.85, 0.85]]
        : [
            [-hw * 0.85, -hw * 0.25, -0.75],
            [hw * 0.25, hw * 0.85, 0.75],
          ];

  for (const [sMin, sMax, dxDir] of strutRanges) {
    const count: number = strutRanges.length === 1 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const topX = THREE.MathUtils.lerp(sMin, sMax, count === 1 ? 0.5 : i / (count - 1));
      const botX = topX + dxDir;
      group.add(createRibbonSegment(material, topX, -0.2, botX, -1.6, 0.14, 0, 0, 2));
    }
  }

  // Pierced geometric balustrade panels
  const panelCount = 3;
  const panelW = width / panelCount;
  for (let i = 0; i < panelCount; i++) {
    const panel = createBalustradePanel(material, panelW - 0.12, railingHeight * 0.82, 4);
    panel.position.set(-hw + (i + 0.5) * panelW, 0, 0.02);
    group.add(panel);

    const post = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.11, railingHeight + 0.12)),
      material
    );
    post.position.set(-hw + i * panelW, (railingHeight + 0.12) * 0.5, 0.025);
    group.add(post);
  }
  const endPost = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(0.11, railingHeight + 0.12)),
    material
  );
  endPost.position.set(hw, (railingHeight + 0.12) * 0.5, 0.025);
  group.add(endPost);

  // Continuous top handrail
  const handrail = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(width + 0.22, 0.09)),
    material
  );
  handrail.position.set(0, railingHeight, 0.03);
  group.add(handrail);

  // Optional overhanging pavilion columns & curved eave above left side of balcony
  if (includeCanopy) {
    for (const cx of [-hw + 0.25, -hw + 1.45]) {
      const col = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.PlaneGeometry(0.16, 3.1)),
        material
      );
      col.position.set(cx, 1.55, 0.01);
      group.add(col);
    }
    const eave = new THREE.Mesh(createPagodaRoofGeometry(4.2, 1.25, 0.3), material);
    eave.position.set(-hw + 1.15, 3.05, 0.02);
    group.add(eave);
  }

  return group;
}


/**
 * 8. Carved dark-wood theatrical proscenium arch with sleek beveled molding
 * and smooth curved corner filigree (L8_PROSCENIUM).
 */
export function createProsceniumArch(
  material: THREE.Material,
  options: ProsceniumOptions = {}
): THREE.Group {
  const {
    openingWidth = 10.42,
    openingHeight = 5.68,
    outerWidth = 18.5,
    outerHeight = 11.5,
    cornerSize = 0.86,
  } = options;

  const group = new THREE.Group();
  group.name = 'ProsceniumArch';

  const hwOut = outerWidth * 0.5;
  const hhOut = outerHeight * 0.5;
  const hwIn = openingWidth * 0.5;
  const hhIn = openingHeight * 0.5;

  // Outer frame with softly rounded viewport aperture
  const frameShape = new THREE.Shape();
  frameShape.moveTo(-hwOut, -hhOut);
  frameShape.lineTo(hwOut, -hhOut);
  frameShape.lineTo(hwOut, hhOut);
  frameShape.lineTo(-hwOut, hhOut);
  frameShape.closePath();

  const innerHole = new THREE.Path();
  const radius = 0.26;
  innerHole.moveTo(-hwIn + radius, -hhIn);
  innerHole.lineTo(hwIn - radius, -hhIn);
  innerHole.quadraticCurveTo(hwIn, -hhIn, hwIn, -hhIn + radius);
  innerHole.lineTo(hwIn, hhIn - radius);
  innerHole.quadraticCurveTo(hwIn, hhIn, hwIn - radius, hhIn);
  innerHole.lineTo(-hwIn + radius, hhIn);
  innerHole.quadraticCurveTo(-hwIn, hhIn, -hwIn, hhIn - radius);
  innerHole.lineTo(-hwIn, -hhIn + radius);
  innerHole.quadraticCurveTo(-hwIn, -hhIn, -hwIn + radius, -hhIn);
  innerHole.closePath();
  frameShape.holes.push(innerHole);

  const frameMesh = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(frameShape, 6), {
      surfaceType: 'carved-wood',
      uvScale: 0.45,
    }),
    material
  );
  group.add(frameMesh);

  // Subtle recessed inner molding bead
  const trimThickness = 0.065;
  const trimShape = new THREE.Shape();
  trimShape.moveTo(-hwIn - trimThickness, -hhIn - trimThickness);
  trimShape.lineTo(hwIn + trimThickness, -hhIn - trimThickness);
  trimShape.lineTo(hwIn + trimThickness, hhIn + trimThickness);
  trimShape.lineTo(-hwIn - trimThickness, hhIn + trimThickness);
  trimShape.closePath();
  trimShape.holes.push(innerHole);
  const trimMesh = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(trimShape, 6), {
      surfaceType: 'carved-wood',
      uvScale: 0.5,
    }),
    material
  );
  trimMesh.position.z = -0.02;
  group.add(trimMesh);

  // Smooth sweeping carved corner filigree scrolls (no blocky stepped corner notches)
  const corners: Array<{ x: number; y: number; sx: number; sy: number }> = [
    { x: -hwIn, y: hhIn, sx: 1, sy: -1 },
    { x: hwIn, y: hhIn, sx: -1, sy: -1 },
    { x: -hwIn, y: -hhIn, sx: 1, sy: 1 },
    { x: hwIn, y: -hhIn, sx: -1, sy: 1 },
  ];

  for (const c of corners) {
    const s = cornerSize;
    const spandrel = new THREE.Shape();
    spandrel.moveTo(0, 0);
    spandrel.lineTo(s, 0);
    spandrel.quadraticCurveTo(s * 0.42, s * 0.06, s * 0.24, s * 0.24);
    spandrel.quadraticCurveTo(s * 0.06, s * 0.42, 0, s);
    spandrel.closePath();

    const filigree = new THREE.Path();
    filigree.moveTo(s * 0.08, s * 0.08);
    filigree.lineTo(s * 0.42, s * 0.08);
    filigree.quadraticCurveTo(s * 0.2, s * 0.16, s * 0.08, s * 0.42);
    filigree.closePath();
    spandrel.holes.push(filigree);

    const bracketMesh = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(spandrel, 6)),
      material
    );
    bracketMesh.position.set(c.x, c.y, 0.02);
    bracketMesh.scale.set(c.sx, c.sy, 1);
    group.add(bracketMesh);

    // Delicate inner scroll spiral flourish
    const curl = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.RingGeometry(s * 0.07, s * 0.115, 16, 1, 0, Math.PI * 1.45)),
      material
    );
    curl.position.set(c.x + c.sx * s * 0.28, c.y + c.sy * s * 0.28, 0.03);
    group.add(curl);
  }

  return group;
}


/**
 * 9. Desert-native Moorish / Nabataean horseshoe sandstone arcade with stepped merlon
 * battlements, fluted columns, and carved 8-point star spandrel medallions.
 */
export function createDesertHorseshoeArcade(
  silhouetteMaterial: THREE.Material,
  options: DesertArcadeOptions
): GothicHallRig {
  const { width, height, archCount = 3, wingPadding = 10 } = options;
  const group = new THREE.Group();
  group.name = 'DesertHorseshoeArcade';

  const hw = width * 0.5;
  const totalHw = hw + wingPadding;
  const parapetH = 0.65;
  const wallTop = height - parapetH;

  const wallShape = new THREE.Shape();
  wallShape.moveTo(-totalHw, 0);
  wallShape.lineTo(-totalHw, wallTop);
  wallShape.lineTo(totalHw, wallTop);
  wallShape.lineTo(totalHw, 0);
  wallShape.closePath();

  const pierW = width / (archCount * 3.3 + 1);
  const bayW = (width - pierW * (archCount + 1)) / archCount;
  const springY = wallTop * 0.52;
  const archR = bayW * 0.54;
  const crownY = springY + archR * 1.32;

  for (let i = 0; i < archCount; i++) {
    const xL = -hw + pierW + i * (bayW + pierW);
    const xR = xL + bayW;
    const cx = (xL + xR) * 0.5;
    const inset = bayW * 0.1;

    // Keyhole / horseshoe profile pinching inward at the jamb before curving to an ogee crown
    const archHole = new THREE.Path();
    archHole.moveTo(xL + inset, 0);
    archHole.lineTo(xL + inset, springY * 0.88);
    archHole.quadraticCurveTo(xL - bayW * 0.08, springY + archR * 0.45, cx, crownY);
    archHole.quadraticCurveTo(xR + bayW * 0.08, springY + archR * 0.45, xR - inset, springY * 0.88);
    archHole.lineTo(xR - inset, 0);
    archHole.closePath();
    wallShape.holes.push(archHole);
  }

  group.add(
    new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(wallShape, 12)), silhouetteMaterial)
  );

  // Stepped crenellated merlon battlements along the parapet
  const merlonCount = Math.floor((totalHw * 2) / 1.15);
  const stepX = (totalHw * 2) / merlonCount;
  for (let m = 0; m < merlonCount; m++) {
    if (m % 2 === 0) {
      const mx = -totalHw + (m + 0.5) * stepX;
      const merlon = new THREE.Shape();
      merlon.moveTo(-stepX * 0.36, 0);
      merlon.lineTo(-stepX * 0.36, parapetH * 0.55);
      merlon.lineTo(-stepX * 0.2, parapetH * 0.55);
      merlon.lineTo(-stepX * 0.2, parapetH);
      merlon.lineTo(stepX * 0.2, parapetH);
      merlon.lineTo(stepX * 0.2, parapetH * 0.55);
      merlon.lineTo(stepX * 0.36, parapetH * 0.55);
      merlon.lineTo(stepX * 0.36, 0);
      merlon.closePath();
      const mesh = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.ShapeGeometry(merlon, 1)),
        silhouetteMaterial
      );
      mesh.position.set(mx, wallTop - 0.02, 0.01);
      group.add(mesh);
    }
  }

  // Stepped capitals & 8-point star spandrel medallions above each arch
  for (let i = 0; i <= archCount; i++) {
    const px = -hw + pierW * 0.5 + i * (bayW + pierW);
    const cap = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(pierW * 1.35, 0.36)),
      silhouetteMaterial
    );
    cap.position.set(px, springY * 0.88, 0.03);
    group.add(cap);
  }

  for (let i = 0; i < archCount; i++) {
    const cx = -hw + pierW + i * (bayW + pierW) + bayW * 0.5;
    const star = createMoorishStarLattice(silhouetteMaterial, bayW * 0.19);
    star.position.set(cx, crownY * 0.85, 0.02);
    group.add(star);
  }

  return { group, pendulums: [] };
}

/**
 * 10. Desert Brass Astronomical Citadel & Minaret Spire with bulbous ogee dome,
 * crescent finial, arched colonnade windows, and rotating brass astrolabe rings.
 */
export function createDesertCitadel(
  silhouetteMaterial: THREE.Material,
  emissiveMaterial: THREE.Material,
  options: DesertCitadelOptions = {}
): ObservatoryRig {
  const { scale = 1.0 } = options;
  const group = new THREE.Group();
  group.name = 'DesertBrassCitadel';

  const windowMeshes: THREE.Mesh[] = [];

  // Sandstone citadel base podium with stepped buttress flare
  const baseShape = new THREE.Shape();
  baseShape.moveTo(-2.9, -1.6);
  baseShape.lineTo(-2.7, 0.65);
  baseShape.lineTo(2.7, 0.65);
  baseShape.lineTo(2.9, -1.6);
  baseShape.closePath();
  group.add(new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(baseShape, 1)), silhouetteMaterial));

  // Flanking slender minaret tower on the left with cantilevered balcony
  const minaretX = -2.05;
  const minaretBody = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(0.85, 3.6)),
    silhouetteMaterial
  );
  minaretBody.position.set(minaretX, 2.3, 0);
  group.add(minaretBody);

  const muqarnasBalcony = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(1.32, 0.24)),
    silhouetteMaterial
  );
  muqarnasBalcony.position.set(minaretX, 3.45, 0.02);
  group.add(muqarnasBalcony);

  // Minaret lantern dome & crescent spire
  const minDome = new THREE.Shape();
  minDome.moveTo(-0.42, 0);
  minDome.quadraticCurveTo(-0.5, 0.55, 0, 1.05);
  minDome.quadraticCurveTo(0.5, 0.55, 0.42, 0);
  minDome.closePath();
  const minDomeMesh = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(minDome, 10)),
    silhouetteMaterial
  );
  minDomeMesh.position.set(minaretX, 4.1, 0.01);
  group.add(minDomeMesh);

  // Glowing arched minaret window
  const minWin = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(0.2, 0.52), { emissive: 1 }),
    emissiveMaterial
  );
  minWin.position.set(minaretX, 3.82, 0.03);
  group.add(minWin);
  windowMeshes.push(minWin);

  // Main central citadel keep & crenellated parapet
  const keep = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(3.4, 2.0)),
    silhouetteMaterial
  );
  keep.position.set(0.55, 1.6, 0);
  group.add(keep);

  // Glowing keyhole/arched palace windows
  for (const wx of [-0.55, 0.0, 0.55, 1.1, 1.65]) {
    const winGeo = tagSilhouetteGeometry(new THREE.PlaneGeometry(0.22, 0.68), { emissive: 1 });
    const win = new THREE.Mesh(winGeo, emissiveMaterial);
    win.position.set(wx, 1.5, 0.025);
    group.add(win);
    windowMeshes.push(win);
  }

  // Drum & grand bulbous ogee celestial brass dome
  const drum = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(2.3, 0.65)),
    silhouetteMaterial
  );
  drum.position.set(0.55, 2.9, 0.01);
  group.add(drum);

  const domeShape = new THREE.Shape();
  domeShape.moveTo(-1.28, 0);
  domeShape.quadraticCurveTo(-1.55, 0.78, -0.65, 1.45);
  domeShape.quadraticCurveTo(-0.15, 1.78, 0, 2.15);
  domeShape.quadraticCurveTo(0.15, 1.78, 0.65, 1.45);
  domeShape.quadraticCurveTo(1.55, 0.78, 1.28, 0);
  domeShape.closePath();
  const domeMesh = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(domeShape, 14)),
    silhouetteMaterial
  );
  domeMesh.position.set(0.55, 3.18, 0.02);
  group.add(domeMesh);

  // Rotating brass astrolabe rings & glowing celestial beacon at dome crown
  const armillaryOuter = new THREE.Group();
  armillaryOuter.position.set(0.55, 5.25, 0.04);
  armillaryOuter.add(
    new THREE.Mesh(tagSilhouetteGeometry(new THREE.RingGeometry(0.56, 0.66, 32)), silhouetteMaterial)
  );
  group.add(armillaryOuter);

  const armillaryInner = new THREE.Group();
  armillaryInner.position.set(0.55, 5.25, 0.05);
  armillaryInner.add(
    new THREE.Mesh(tagSilhouetteGeometry(new THREE.RingGeometry(0.32, 0.4, 24)), silhouetteMaterial)
  );
  group.add(armillaryInner);

  const beaconCore = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.CircleGeometry(0.2, 20), { emissive: 1 }),
    emissiveMaterial
  );
  beaconCore.position.set(0.55, 5.25, 0.045);
  group.add(beaconCore);

  group.scale.setScalar(scale);
  return { group, armillaryOuter, armillaryInner, windowMeshes, beaconCore };
}

export interface WatchtowerOptions {
  scale?: number;
  burning?: boolean;
}

export interface WatchtowerRig {
  group: THREE.Group;
  beaconCore: THREE.Mesh;
  bannerMesh: THREE.Mesh;
}

/**
 * 11. Steppe Frontier Karakol Watchtower (stone masonry base + cantilevered log gallery
 * + conical roof + glowing arrow slits + signal fire brazier + wolf-head TuÄŸ).
 */
export function createFortressWatchtower(
  silhouetteMaterial: THREE.Material,
  emissiveMaterial: THREE.Material,
  options: WatchtowerOptions = {}
): WatchtowerRig {
  const { scale = 1.0, burning = true } = options;
  const group = new THREE.Group();
  group.name = 'FortressWatchtower';

  // Tapered stone masonry base podium
  const stoneBase = new THREE.Shape();
  stoneBase.moveTo(-1.35, -1.0);
  stoneBase.lineTo(-1.05, 2.2);
  stoneBase.lineTo(1.05, 2.2);
  stoneBase.lineTo(1.35, -1.0);
  stoneBase.closePath();
  group.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(stoneBase, 1), {
        surfaceType: 'stone-strata',
        uvScale: 0.32,
      }),
      silhouetteMaterial
    )
  );

  // Cantilevered timber fighting gallery struts & log parapet
  for (const sx of [-1.05, 1.05]) {
    const dir = sx > 0 ? 1 : -1;
    group.add(createRibbonSegment(silhouetteMaterial, sx * 0.85, 1.75, sx + dir * 0.48, 2.25, 0.12, 0, 0.02, 2));
  }
  const deck = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(3.1, 0.32), {
      surfaceType: 'carved-wood',
      uvScale: 0.4,
    }),
    silhouetteMaterial
  );
  deck.position.set(0, 2.32, 0.02);
  group.add(deck);

  // Timber upper watch room + arrow slits
  const upperRoom = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(2.15, 1.55), {
      surfaceType: 'carved-wood',
      uvScale: 0.4,
    }),
    silhouetteMaterial
  );
  upperRoom.position.set(0, 3.18, 0.01);
  group.add(upperRoom);

  for (const wx of [-0.52, 0, 0.52]) {
    const slit = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.14, 0.46), { emissive: 1 }),
      emissiveMaterial
    );
    slit.position.set(wx, 3.18, 0.03);
    group.add(slit);
  }

  // Sweeping shingled watchtower roof + signal brazier platform
  const roof = new THREE.Mesh(createPagodaRoofGeometry(3.25, 1.1, 0.16), silhouetteMaterial);
  roof.position.set(0, 3.92, 0.02);
  group.add(roof);

  // Signal fire brazier cage & blazing beacon
  const brazier = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(0.44, 0.24), {
      surfaceType: 'hammered-metal',
      uvScale: 0.6,
    }),
    silhouetteMaterial
  );
  brazier.position.set(0, 5.12, 0.03);
  group.add(brazier);

  const flameShape = new THREE.Shape();
  flameShape.moveTo(-0.12, 0);
  flameShape.quadraticCurveTo(-0.16, 0.24, -0.03, 0.48);
  flameShape.quadraticCurveTo(0.05, 0.56, 0.08, 0.38);
  flameShape.quadraticCurveTo(0.16, 0.22, 0.12, 0);
  flameShape.closePath();
  const beaconCore = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(flameShape, 6), { emissive: 1 }),
    emissiveMaterial
  );
  beaconCore.position.set(0, 5.2, 0.04);
  beaconCore.visible = burning;
  group.add(beaconCore);

  // Side standard pole & fluttering TuÄŸ pennant
  const pole = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(0.05, 2.2), { surfaceType: 'carved-wood' }),
    silhouetteMaterial
  );
  pole.position.set(-1.18, 4.4, 0.02);
  group.add(pole);

  const bannerMesh = new THREE.Mesh(
    createBannerRibbonGeometry({ length: 1.35, baseWidth: 0.28, tipWidth: 0.06, forkDepth: 0.26 }),
    silhouetteMaterial
  );
  bannerMesh.position.set(-1.18, 5.35, 0.01);
  group.add(bannerMesh);

  group.scale.setScalar(scale);
  return { group, beaconCore, bannerMesh };
}

export interface FortressGatehouseOptions {
  width?: number;
  height?: number;
  breached?: boolean;
}

/**
 * 12. Ornate multi-tiered cliffside & steppe fortified citadel gatehouse with cantilevered
 * flared-eave watch pavilions, lattice galleries, glowing mullioned windows, hanging lanterns,
 * stone cliff staircase with slender railings, and central arched gate (no flat toy box).
 */
export function createFortressGatehouse(
  silhouetteMaterial: THREE.Material,
  emissiveMaterial: THREE.Material,
  options: FortressGatehouseOptions = {}
): THREE.Group {
  const { width = 12.5, height = 9.4, breached = true } = options;
  const group = new THREE.Group();
  group.name = 'FortressGatehouse';

  const hw = width * 0.5;
  const gateW = 3.8;
  const gateH = 4.6;

  // Tapered stepped stone bastion silhouette (battered walls, zero flat box silhouette)
  // Right outer upper bastion (x = +2.2..+4.9, y = 0.44..0.64*height) is built separately so it collapses in Act III!
  const wallShape = new THREE.Shape();
  wallShape.moveTo(-hw * 1.06, -0.6);
  wallShape.lineTo(-hw * 0.94, height * 0.64);
  wallShape.lineTo(-gateW * 0.88, height * 0.64);
  wallShape.lineTo(-gateW * 0.78, height * 0.88);
  wallShape.lineTo(gateW * 0.78, height * 0.88);
  wallShape.lineTo(gateW * 0.88, height * 0.64);
  wallShape.lineTo(hw * 0.44, height * 0.64);
  wallShape.lineTo(hw * 0.46, height * 0.44);
  wallShape.lineTo(hw * 0.99, height * 0.40);
  wallShape.lineTo(hw * 1.06, -0.6);
  wallShape.closePath();

  const portal = new THREE.Path();
  portal.moveTo(-gateW * 0.48, -0.6);
  portal.lineTo(-gateW * 0.48, gateH * 0.6);
  portal.quadraticCurveTo(-gateW * 0.4, gateH * 0.94, 0, gateH);
  portal.quadraticCurveTo(gateW * 0.4, gateH * 0.94, gateW * 0.48, gateH * 0.6);
  portal.lineTo(gateW * 0.48, -0.6);
  portal.closePath();
  wallShape.holes.push(portal);

  group.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(wallShape, 12), {
        surfaceType: 'stone-strata',
        uvScale: 0.25,
      }),
      silhouetteMaterial
    )
  );

  // Sculpted portal archivolt + portcullis spikes
  const portcullisBar = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(gateW * 0.92, 0.1), {
      surfaceType: 'hammered-metal',
    }),
    silhouetteMaterial
  );
  portcullisBar.position.set(0, gateH * 0.72, 0.02);
  group.add(portcullisBar);

  for (let p = -2; p <= 2; p++) {
    const px = p * (gateW * 0.165);
    const barTop = gateH * (0.94 - Math.abs(p) * 0.07);
    const barBot = gateH * 0.58;
    const spike = new THREE.Shape();
    spike.moveTo(-0.04, barTop);
    spike.lineTo(0.04, barTop);
    spike.lineTo(0.04, barBot + 0.16);
    spike.lineTo(0, barBot);
    spike.lineTo(-0.04, barBot + 0.16);
    spike.closePath();
    const spikeMesh = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(spike, 1), { surfaceType: 'hammered-metal' }),
      silhouetteMaterial
    );
    spikeMesh.position.set(px, 0, 0.02);
    group.add(spikeMesh);
  }

  // Sweeping multi-tiered flared eave roofs & open colonnade watch galleries atop gatehouse & flanks
  const centralGallery = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(gateW * 1.48, 1.32), { surfaceType: 'carved-wood' }),
    silhouetteMaterial
  );
  centralGallery.position.set(0, height * 0.88 + 0.62, 0.01);
  group.add(centralGallery);

  const centralRoof = new THREE.Mesh(
    createPagodaRoofGeometry(gateW * 1.88, 1.25, 0.28),
    silhouetteMaterial
  );
  centralRoof.position.set(0, height * 0.88 + 1.26, 0.02);
  group.add(centralRoof);

  // Upper finial cupola on central gatehouse roof
  const cupola = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(2.1, 0.72), { surfaceType: 'carved-wood' }),
    silhouetteMaterial
  );
  cupola.position.set(0, height * 0.88 + 2.38, 0.01);
  group.add(cupola);
  const topRoof = new THREE.Mesh(createPagodaRoofGeometry(2.85, 0.88, 0.22), silhouetteMaterial);
  topRoof.position.set(0, height * 0.88 + 2.72, 0.02);
  group.add(topRoof);

  // Flanking open timber lookout pavilions with filigree railings + hanging lanterns
  // Left pavilion stays solid on main bastion; right pavilion rides the collapsible right bastion!
  const rightCollapsibleGroup = new THREE.Group();
  rightCollapsibleGroup.name = 'RightBastionCollapsible';
  group.add(rightCollapsibleGroup);

  const rightMasonry = new THREE.Shape();
  rightMasonry.moveTo(hw * 0.45, height * 0.44);
  rightMasonry.lineTo(hw * 0.44, height * 0.64);
  rightMasonry.lineTo(hw * 0.94, height * 0.64);
  rightMasonry.lineTo(hw * 0.99, height * 0.40);
  rightMasonry.closePath();
  rightCollapsibleGroup.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(rightMasonry, 2), {
        surfaceType: 'stone-strata',
        uvScale: 0.25,
      }),
      silhouetteMaterial
    )
  );

  for (const side of [-1, 1] as const) {
    const px = side * (hw * 0.72);
    const baseY = height * 0.64;
    const host = side > 0 ? rightCollapsibleGroup : group;

    const rail = createBalustradePanel(silhouetteMaterial, 2.25, 0.44, 5);
    rail.position.set(px, baseY, 0.02);
    host.add(rail);

    for (const cx of [-0.95, -0.32, 0.32, 0.95]) {
      const col = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.PlaneGeometry(0.08, 1.42), { surfaceType: 'carved-wood' }),
        silhouetteMaterial
      );
      col.position.set(px + cx, baseY + 0.72, 0.015);
      host.add(col);
    }

    const wingRoof = new THREE.Mesh(createPagodaRoofGeometry(3.05, 0.96, 0.24), silhouetteMaterial);
    wingRoof.position.set(px, baseY + 1.42, 0.02);
    host.add(wingRoof);

    // Delicate hanging lanterns dangling from pavilion eave tips
    for (const ex of [-1.28, 1.28]) {
      const lantern = createHangingLantern(silhouetteMaterial, emissiveMaterial, {
        bracketSide: 'overhead',
        includeBracket: false,
        scale: 0.72,
      });
      lantern.group.position.set(px + ex, baseY + 1.42, 0.03);
      host.add(lantern.group);
    }
  }

  // Glowing fine mullioned lattice windows across central watch hall & cupola (compact traditional slits)
  for (const [wx, wy, ww, wh] of [
    [-1.4, height * 0.88 + 0.64, 0.13, 0.31],
    [-0.7, height * 0.88 + 0.64, 0.13, 0.31],
    [0, height * 0.88 + 0.64, 0.15, 0.34],
    [0.7, height * 0.88 + 0.64, 0.13, 0.31],
    [1.4, height * 0.88 + 0.64, 0.13, 0.31],
    [-0.48, height * 0.88 + 2.38, 0.10, 0.22],
    [0, height * 0.88 + 2.38, 0.10, 0.22],
    [0.48, height * 0.88 + 2.38, 0.10, 0.22],
  ]) {
    const win = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(ww, wh), { emissive: 1 }),
      emissiveMaterial
    );
    win.position.set(wx, wy, 0.025);
    group.add(win);

    // Delicate cross-lattice window mullions (vertical + horizontal)
    const vBar = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.022, wh + 0.02)),
      silhouetteMaterial
    );
    vBar.position.set(wx, wy, 0.035);
    group.add(vBar);

    const hBar = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(ww + 0.02, 0.02)),
      silhouetteMaterial
    );
    hBar.position.set(wx, wy, 0.036);
    group.add(hBar);
  }

  // Stone wall battlements/merlons along flanking bastion shoulders
  for (const side of [-1, 1]) {
    const startX = side * (gateW * 0.94);
    const endX = side * (hw * 0.92);
    const host = side > 0 ? rightCollapsibleGroup : group;
    for (let m = 0; m < 4; m++) {
      const mx = THREE.MathUtils.lerp(startX, endX, m / 3);
      const merlon = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.PlaneGeometry(0.32, 0.26), { surfaceType: 'stone-strata' }),
        silhouetteMaterial
      );
      merlon.position.set(mx, height * 0.64 + 0.12, 0.01);
      host.add(merlon);
    }
  }

  // Breached timber gate beams + 7 raging procedural GLSL fire plumes across burning gatehouse
  const fireMats: FireFlameMaterial[] = [];
  if (breached) {
    for (const [bx, ang, len] of [
      [-gateW * 0.4, 0.36, 2.2],
      [gateW * 0.4, -0.38, 2.2],
    ] as Array<[number, number, number]>) {
      const plank = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.PlaneGeometry(0.2, len), { surfaceType: 'carved-wood' }),
        silhouetteMaterial
      );
      plank.position.set(bx, len * 0.46, 0.04);
      plank.rotation.z = ang;
      group.add(plank);
    }

    const siegeFlames: THREE.Mesh[] = [];
    for (const [fx, fy, fw, fh, sd] of [
      [-hw * 0.78, height * 0.64 + 0.18, 1.05, 1.68, 2.1],
      [-gateW * 0.56, gateH * 0.88, 1.18, 1.82, 4.7],
      [0.0, height * 0.88 + 1.12, 1.12, 1.75, 5.8],
      [-gateW * 0.12, gateH * 0.64, 0.95, 1.42, 6.9],
      [gateW * 0.42, height * 0.88 + 0.95, 1.05, 1.65, 7.3],
      [hw * 0.62, height * 0.44 + 0.22, 1.02, 1.62, 9.5],
      [hw * 0.78, height * 0.64 + 0.22, 0.96, 1.48, 11.1],
    ] as Array<[number, number, number, number, number]>) {
      const fMat = createFireFlameMaterial({
        intensity: 1.52,
        windLean: -0.22,
        seed: sd,
      });
      fireMats.push(fMat);
      const fMesh = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), fMat);
      fMesh.position.set(fx, fy + fh * 0.42, 0.055);
      fMesh.userData.castShadow = false;
      (fx > hw * 0.65 && fy > height * 0.5 ? rightCollapsibleGroup : group).add(fMesh);
      siegeFlames.push(fMesh);
    }
    group.userData.flames = siegeFlames;
  }

  // Tumbling masonry rubble blocks + collapse dust cloud triggered when right bastion breaks
  const rubbleRng = createRng('gate-collapse-rubble');
  const rubbleBlocks: Array<{
    mesh: THREE.Mesh;
    x0: number;
    y0: number;
    vx: number;
    vy0: number;
    rotVel: number;
    targetGroundY: number;
    delay: number;
  }> = [];
  for (let r = 0; r < 14; r++) {
    const bw = randRange(rubbleRng, 0.36, 0.78);
    const bh = randRange(rubbleRng, 0.28, 0.58);
    const rock = new THREE.Shape();
    rock.moveTo(-bw * 0.5, -bh * 0.36);
    rock.lineTo(-bw * 0.42, bh * 0.45);
    rock.lineTo(bw * 0.12, bh * 0.52);
    rock.lineTo(bw * 0.52, bh * 0.24);
    rock.lineTo(bw * 0.46, -bh * 0.44);
    rock.closePath();
    const bMesh = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(rock, 1), { surfaceType: 'stone-strata' }),
      silhouetteMaterial
    );
    bMesh.visible = false;
    group.add(bMesh);
    rubbleBlocks.push({
      mesh: bMesh,
      x0: THREE.MathUtils.lerp(hw * 0.48, hw * 0.95, r / 13) + randRange(rubbleRng, -0.18, 0.18),
      y0: THREE.MathUtils.lerp(height * 0.48, height * 0.78, (r % 4) / 3),
      vx: randRange(rubbleRng, -0.45, 0.75),
      vy0: randRange(rubbleRng, -0.4, 1.2),
      rotVel: randRange(rubbleRng, -4.5, 4.5),
      targetGroundY: randRange(rubbleRng, 0.15, 0.58),
      delay: randRange(rubbleRng, 0.0, 0.26),
    });
  }

  const collapseDustMat: SmokePlumeMaterial = createSmokePlumeMaterial({
    smokeColor: '#241a18',
    emberTint: '#ff9642',
    opacity: 0.0,
    speed: 0.55,
    seed: 23.4,
  });
  const collapseDustPlane = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 4.2), collapseDustMat);
  collapseDustPlane.position.set(hw * 0.68, 1.55, 0.18);
  collapseDustPlane.userData.castShadow = false;
  collapseDustPlane.visible = false;
  group.add(collapseDustPlane);

  group.userData.updateCollapse = (collapseT: number, absTime: number) => {
    collapseDustMat.uniforms.uTime.value = absTime;
    if (collapseT <= 0) {
      rightCollapsibleGroup.visible = true;
      rightCollapsibleGroup.position.set(0, 0, 0);
      rightCollapsibleGroup.rotation.z = 0;
      for (const rb of rubbleBlocks) rb.mesh.visible = false;
      collapseDustPlane.visible = false;
      return;
    }

    if (collapseT < 0.36) {
      const k = collapseT / 0.36;
      rightCollapsibleGroup.visible = true;
      rightCollapsibleGroup.position.set(Math.sin(collapseT * 62) * 0.04 * k, -k * 0.12, 0);
      rightCollapsibleGroup.rotation.z = -k * 0.11;
      for (const rb of rubbleBlocks) rb.mesh.visible = false;
      collapseDustPlane.visible = false;
      return;
    }

    rightCollapsibleGroup.visible = false;
    const fallTime = collapseT - 0.36;
    for (let i = 0; i < rubbleBlocks.length; i++) {
      const rb = rubbleBlocks[i];
      const dt = Math.max(0, fallTime - rb.delay);
      rb.mesh.visible = true;
      const g = 13.8;
      const rawY = rb.y0 + rb.vy0 * dt - 0.5 * g * dt * dt;
      if (rawY > rb.targetGroundY) {
        rb.mesh.position.set(rb.x0 + rb.vx * dt, rawY, 0.14 + (i % 3) * 0.02);
        rb.mesh.rotation.z = rb.rotVel * dt;
      } else {
        const settleT = dt - Math.sqrt(Math.max(0, (2 * (rb.y0 - rb.targetGroundY)) / g));
        const bounce = settleT > 0 && settleT < 0.3 ? Math.sin((settleT / 0.3) * Math.PI) * 0.14 : 0;
        const maxDx = rb.vx * 0.72;
        rb.mesh.position.set(rb.x0 + maxDx, rb.targetGroundY + bounce, 0.14 + (i % 3) * 0.02);
        rb.mesh.rotation.z = rb.rotVel * 0.65;
      }
    }

    const impactAge = fallTime - 0.52;
    if (impactAge > 0 && impactAge < 2.8) {
      collapseDustPlane.visible = true;
      const rise = THREE.MathUtils.smoothstep(impactAge, 0, 0.45);
      const fade = 1.0 - THREE.MathUtils.smoothstep(impactAge, 0.9, 2.8);
      collapseDustMat.uniforms.uOpacity.value = rise * fade * 0.78;
      collapseDustPlane.scale.set(0.7 + rise * 0.65, 0.6 + rise * 0.75, 1);
    } else {
      collapseDustPlane.visible = false;
    }
  };

  // Living garrison archers on flanking lookout galleries (animated draw) + rampart duelists
  const rampartArchers: Array<{ guard: THREE.Group; phase: number }> = [];
  for (const [gx, gy, role, facing, ph] of [
    [-hw * 0.72 - 0.35, height * 0.64 + 0.04, 'archer', -1, 0.2],
    [-hw * 0.72 + 0.35, height * 0.64 + 0.04, 'spearman', -1, 1.1],
    [-gateW * 0.28, height * 0.88 + 0.04, 'archer', -1, 1.8],
    [gateW * 0.36, height * 0.88 + 0.04, 'archer', -1, 2.7],
  ] as Array<[number, number, 'archer' | 'spearman', 1 | -1, number]>) {
    const g = createGarrisonGuard(silhouetteMaterial, { role, scale: 0.76, facing });
    g.position.set(gx, gy, 0.03);
    group.add(g);
    if (role === 'archer') {
      rampartArchers.push({ guard: g, phase: ph });
    }
  }
  group.userData.rampartArchers = rampartArchers;

  const rampartDuel = createDuelingWarriorsPair(silhouetteMaterial, emissiveMaterial, {
    scale: 0.78,
    seed: 'gate-rampart-duel',
  });
  rampartDuel.position.set(-gateW * 0.68, height * 0.88, 0.03);
  group.add(rampartDuel);

  // Flanking burning iron wall sconces with procedural fire shader
  for (const [idx, bx] of [-gateW * 0.66, gateW * 0.66].entries()) {
    const sconce = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.28, 0.22), { surfaceType: 'hammered-metal' }),
      silhouetteMaterial
    );
    sconce.position.set(bx, gateH * 0.62, 0.04);
    group.add(sconce);

    const sFireMat = createFireFlameMaterial({
      intensity: 1.35,
      windLean: -0.14,
      seed: 14.2 + idx * 3.1,
    });
    fireMats.push(sFireMat);
    const flame = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.64), sFireMat);
    flame.position.set(bx, gateH * 0.62 + 0.32, 0.055);
    flame.userData.castShadow = false;
    group.add(flame);
  }
  group.userData.fireMats = fireMats;

  return group;
}

/**
 * 12b. Multi-tiered cliffside pavilion citadel & winding stone stair with wooden handrail
 * perched on steep gorge cliffs (signature diorama architectural anchor for Act 2).
 */
export function createCliffsideCitadel(
  silhouetteMaterial: THREE.Material,
  emissiveMaterial: THREE.Material,
  options: { scale?: number; stairSteps?: number } = {}
): THREE.Group {
  const { scale = 1.0, stairSteps = 18 } = options;
  const group = new THREE.Group();
  group.name = 'CliffsideCitadel';

  // Cliff bastion stone foundation reaching full gorge depth (never cuts off horizontally in mid-chasm)
  const cliffShape = new THREE.Shape();
  cliffShape.moveTo(-1.8, -13.5);
  cliffShape.lineTo(-2.1, -1.8);
  cliffShape.lineTo(-2.55, 0.15);
  cliffShape.lineTo(3.2, 0.15);
  cliffShape.lineTo(3.4, -13.5);
  cliffShape.closePath();
  group.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(cliffShape, 1), {
        surfaceType: 'stone-strata',
        uvScale: 0.24,
      }),
      silhouetteMaterial
    )
  );

  for (const sx of [-2.4, -1.85, -1.3]) {
    group.add(createRibbonSegment(silhouetteMaterial, sx, 0.12, sx + 0.62, -0.95, 0.1, 0, 0.01, 2));
  }

  // Left open cliffside lookout gazebo + hanging lanterns
  const gx = -1.75;
  const rail = createBalustradePanel(silhouetteMaterial, 1.7, 0.45, 5);
  rail.position.set(gx, 0.15, 0.02);
  group.add(rail);

  for (const cx of [-0.72, -0.24, 0.24, 0.72]) {
    const col = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.065, 1.38), { surfaceType: 'carved-wood' }),
      silhouetteMaterial
    );
    col.position.set(gx + cx, 0.84, 0.015);
    group.add(col);
  }
  const gRoof = new THREE.Mesh(createPagodaRoofGeometry(2.35, 0.92, 0.24), silhouetteMaterial);
  gRoof.position.set(gx, 1.52, 0.02);
  group.add(gRoof);

  for (const ex of [-1.02, 1.02]) {
    const lant = createHangingLantern(silhouetteMaterial, emissiveMaterial, {
      bracketSide: 'overhead',
      includeBracket: false,
      scale: 0.65,
    });
    lant.group.position.set(gx + ex, 1.52, 0.03);
    group.add(lant.group);
  }

  // Main stepped cliffside hall + upper tier pavilion + fine glowing lattice windows
  const mainHall = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(3.2, 1.55), { surfaceType: 'carved-wood' }),
    silhouetteMaterial
  );
  mainHall.position.set(0.95, 0.92, 0.01);
  group.add(mainHall);

  for (const wx of [-0.12, 0.4, 0.95, 1.48, 2.0]) {
    const win = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.12, 0.31), { emissive: 1 }),
      emissiveMaterial
    );
    win.position.set(wx, 0.94, 0.025);
    group.add(win);
    const bar = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.02, 0.33)),
      silhouetteMaterial
    );
    bar.position.set(wx, 0.94, 0.035);
    group.add(bar);
    const hBar = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.14, 0.018)),
      silhouetteMaterial
    );
    hBar.position.set(wx, 0.94, 0.036);
    group.add(hBar);
  }

  const tier1Roof = new THREE.Mesh(createPagodaRoofGeometry(4.25, 1.12, 0.28), silhouetteMaterial);
  tier1Roof.position.set(0.95, 1.68, 0.02);
  group.add(tier1Roof);

  const upperHall = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(2.1, 1.05), { surfaceType: 'carved-wood' }),
    silhouetteMaterial
  );
  upperHall.position.set(1.05, 2.66, 0.01);
  group.add(upperHall);

  for (const wx of [0.5, 1.05, 1.6]) {
    const win = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.10, 0.23), { emissive: 1 }),
      emissiveMaterial
    );
    win.position.set(wx, 2.68, 0.025);
    group.add(win);
    const bar = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.018, 0.25)),
      silhouetteMaterial
    );
    bar.position.set(wx, 2.68, 0.035);
    group.add(bar);
  }

  const tier2Roof = new THREE.Mesh(createPagodaRoofGeometry(2.95, 0.94, 0.24), silhouetteMaterial);
  tier2Roof.position.set(1.05, 3.16, 0.02);
  group.add(tier2Roof);

  // Winding stepped stone cliff staircase grounded on solid sloped cliff rock (zero floating comb steps)
  const stairStartX = -2.1;
  const stairStartY = 0.08;
  const stairEndX = -4.25;
  const stairEndY = -2.25;

  // Curved cliff-arch rock buttress under the winding staircase (anchors into right cliff bastion instead of dropping vertically into chasm)
  const stairRock = new THREE.Shape();
  stairRock.moveTo(-1.8, -13.5);
  stairRock.lineTo(-2.0, -4.4);
  stairRock.quadraticCurveTo(stairEndX - 0.05, stairEndY - 1.35, stairEndX - 0.25, stairEndY - 0.14);
  for (let s = stairSteps; s >= 0; s--) {
    const t = s / stairSteps;
    const sx = THREE.MathUtils.lerp(stairStartX, stairEndX, t);
    const sy = THREE.MathUtils.lerp(stairStartY, stairEndY, t) - Math.sin(t * Math.PI) * 0.28;
    stairRock.lineTo(sx, sy - 0.04);
  }
  stairRock.lineTo(stairStartX + 0.3, -13.5);
  stairRock.closePath();
  group.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(stairRock, 1), {
        surfaceType: 'stone-strata',
        uvScale: 0.24,
      }),
      silhouetteMaterial
    )
  );
  let prevPostX = stairStartX;
  let prevPostY = stairStartY + 0.48;

  for (let s = 0; s <= stairSteps; s++) {
    const t = s / stairSteps;
    const sx = THREE.MathUtils.lerp(stairStartX, stairEndX, t);
    const sy = THREE.MathUtils.lerp(stairStartY, stairEndY, t) - Math.sin(t * Math.PI) * 0.28;

    const tread = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.32, 0.14), { surfaceType: 'stone-strata' }),
      silhouetteMaterial
    );
    tread.position.set(sx, sy, 0.02);
    group.add(tread);

    if (s % 2 === 0) {
      const post = new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.PlaneGeometry(0.036, 0.52), { surfaceType: 'carved-wood' }),
        silhouetteMaterial
      );
      post.position.set(sx, sy + 0.26, 0.025);
      group.add(post);

      if (s > 0) {
        group.add(
          createRibbonSegment(
            silhouetteMaterial,
            prevPostX,
            prevPostY,
            sx,
            sy + 0.52,
            0.028,
            0,
            0.01,
            1
          )
        );
      }
      prevPostX = sx;
      prevPostY = sy + 0.52;
    }
  }

  // Garrison guards keeping watch inside cliffside lookout gazebo & climbing staircase
  for (const [gx, gy, role, facing] of [
    [-1.95, 0.16, 'spearman', -1],
    [-1.45, 0.16, 'archer', -1],
    [-2.75, -0.72, 'spearman', 1],
    [-3.55, -1.55, 'archer', -1],
  ] as Array<[number, number, 'archer' | 'spearman', 1 | -1]>) {
    const guard = createGarrisonGuard(silhouetteMaterial, { role, scale: 0.62, facing });
    guard.position.set(gx, gy, 0.03);
    group.add(guard);
  }

  group.scale.setScalar(scale);
  return group;
}


export interface TugBannerOptions {
  height?: number;
  streamerCount?: number;
  scale?: number;
}

export interface TugBannerRig {
  group: THREE.Group;
  banners: THREE.Mesh[];
}

/**
 * 13. Tall carved Turkic wolf-head TuÄŸ war standard with tiered horsehair streamers.
 */
export function createTugBannerStand(
  silhouetteMaterial: THREE.Material,
  options: TugBannerOptions = {}
): TugBannerRig {
  const { height = 6.2, streamerCount = 3, scale = 1.0 } = options;
  const group = new THREE.Group();
  group.name = 'TugBannerStand';

  // Carved timber shaft
  const shaft = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(0.11, height), {
      surfaceType: 'carved-wood',
      uvScale: 0.45,
    }),
    silhouetteMaterial
  );
  shaft.position.set(0, height * 0.5, 0);
  group.add(shaft);

  // Spear/crescent wolf-head finial at crown
  const crown = new THREE.Shape();
  crown.moveTo(-0.08, height);
  crown.lineTo(-0.18, height + 0.35);
  crown.lineTo(0, height + 0.78);
  crown.lineTo(0.18, height + 0.35);
  crown.lineTo(0.08, height);
  crown.closePath();
  group.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(crown, 2), { surfaceType: 'hammered-metal' }),
      silhouetteMaterial
    )
  );

  // Horizontal yak-hair crossbar & tiered fluttering horsehair ribbons
  const crossbar = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(1.15, 0.08), { surfaceType: 'carved-wood' }),
    silhouetteMaterial
  );
  crossbar.position.set(0, height - 0.35, 0.01);
  group.add(crossbar);

  const banners: THREE.Mesh[] = [];
  for (let b = 0; b < streamerCount; b++) {
    const len = 2.1 - b * 0.32;
    const bw = 0.38 - b * 0.06;
    const banner = new THREE.Mesh(
      createBannerRibbonGeometry({ length: len, baseWidth: bw, tipWidth: 0.05, forkDepth: 0.25 }),
      silhouetteMaterial
    );
    banner.position.set(-0.04, height - 0.38 - b * 0.55, -0.01 * (b + 1));
    group.add(banner);
    banners.push(banner);
  }

  group.scale.setScalar(scale);
  return { group, banners };
}

/**
 * 14. Sharpened timber chevaux-de-frise war barricade stakes.
 */
export function createChevauxDeFrise(
  silhouetteMaterial: THREE.Material,
  options: { width?: number; height?: number; stakeCount?: number; seed?: number | string } = {}
): THREE.Group {
  const { width = 3.2, height = 1.35, stakeCount = 5, seed = 'stakes' } = options;
  const rng = createRng(seed);
  const group = new THREE.Group();
  group.name = 'ChevauxDeFrise';

  // Horizontal timber crossbeam
  const beam = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(width, 0.14), {
      surfaceType: 'carved-wood',
      uvScale: 0.45,
    }),
    silhouetteMaterial
  );
  beam.position.set(0, height * 0.36, 0.02);
  group.add(beam);

  for (let i = 0; i < stakeCount; i++) {
    const sx = THREE.MathUtils.lerp(-width * 0.42, width * 0.42, i / Math.max(1, stakeCount - 1));
    const len = height * randRange(rng, 1.05, 1.35);
    const stake = new THREE.Shape();
    stake.moveTo(-0.06, -0.15);
    stake.lineTo(-0.045, len * 0.78);
    stake.lineTo(0, len);
    stake.lineTo(0.045, len * 0.78);
    stake.lineTo(0.06, -0.15);
    stake.closePath();

    const mesh = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(stake, 1), {
        surfaceType: 'carved-wood',
        uvScale: 0.45,
      }),
      silhouetteMaterial
    );
    mesh.position.set(sx, 0, i % 2 === 0 ? 0.03 : -0.01);
    mesh.rotation.z = (i % 2 === 0 ? -1 : 1) * randRange(rng, 0.35, 0.58);
    group.add(mesh);
  }

  return group;
}

export interface TheaterCurtainsOptions {
  openingWidth?: number;
  openingHeight?: number;
  outerWidth?: number;
  outerHeight?: number;
  curtainWidth?: number;
  valleyColor?: string;
  midColor?: string;
  highlightColor?: string;
  stageGlowColor?: string;
}

export interface CurtainPaletteColors {
  valley?: string;
  mid?: string;
  highlight?: string;
  stageGlow?: string;
}

export interface CurtainApertureOptions {
  openingWidth: number;
  openingHeight: number;
  outerWidth?: number;
  outerHeight?: number;
  curtainWidth?: number;
}

export interface TheaterCurtainsRig {
  group: THREE.Group;
  material: THREE.ShaderMaterial;
  update(openFrac: number, time: number): void;
  setPalette(colors: CurtainPaletteColors): void;
  setAperture(aperture: CurtainApertureOptions): void;
  setOverlayMode(enabled: boolean): void;
}

/**
 * Dimensional scene-adaptive dark shadow-theater velvet shader with woven cloth micro-grain,
 * soft pleat rib shading, and warm inner-edge bounce from the illuminated stage.
 */
export function createVelvetCurtainMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpenFrac: { value: 1 },
      uOpacity: { value: 1 },
      uHalfW: { value: 4.5 },
      uHalfH: { value: 2.6 },
      uValley: { value: new THREE.Color('#080503') },
      uMid: { value: new THREE.Color('#1b1109') },
      uHighlight: { value: new THREE.Color('#362112') },
      uStageGlow: { value: new THREE.Color('#6e421e') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying vec3 vNormalW;
      void main() {
        vUv = uv;
        vLocalPos = position;
        vNormalW = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpenFrac;
      uniform float uOpacity;
      uniform float uHalfW;
      uniform float uHalfH;
      uniform vec3 uValley;
      uniform vec3 uMid;
      uniform vec3 uHighlight;
      uniform vec3 uStageGlow;
      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying vec3 vNormalW;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        // Flip normal consistently toward camera so left & right mirrored panels shade identically
        vec3 n = normalize(vNormalW);
        if (n.z < 0.0) n = -n;

        float lightDir = dot(n, normalize(vec3(0.0, 0.24, 0.97)));
        float foldShade = clamp(0.28 + 0.72 * lightDir, 0.0, 1.0);
        float velvetRim = pow(1.0 - clamp(abs(n.z), 0.0, 1.0), 1.85);

        // Woven heavy-linen / velvet micro-grain (warp + weft + fine velvet nap)
        float warp = sin(vLocalPos.x * 185.0 + vUv.x * 40.0) * 0.5 + 0.5;
        float weft = sin(vLocalPos.y * 235.0) * 0.5 + 0.5;
        float napNoise = hash21(floor(vLocalPos.xy * 120.0));
        float weave = mix(0.88, 1.14, warp * 0.42 + weft * 0.36 + napNoise * 0.22);

        // Symmetric theatrical spotlight & soft warm inner-edge bounce from stage lantern glow
        float cx = abs(vLocalPos.x) / max(1.0, uHalfW);
        float cy = (vLocalPos.y + 0.05) / max(1.0, uHalfH);
        float spotGlow = exp(-(cx * cx * 1.65 + cy * cy * 1.45));
        float innerEdgeBounce = smoothstep(0.66, 0.995, vUv.x) * (0.28 + 0.72 * foldShade) * (0.22 + 0.78 * uOpenFrac);

        vec3 col = mix(uValley, uMid, foldShade) * weave;
        col = mix(col, uHighlight * weave, clamp(velvetRim * 0.55 + spotGlow * 0.18 * (0.4 + 0.6 * foldShade), 0.0, 1.0));
        col += uStageGlow * innerEdgeBounce * 0.14;

        gl_FragColor = vec4(col, uOpacity);
      }
    `,
    side: THREE.DoubleSide,
  });
  mat.userData.castShadow = false;
  return mat;
}

/**
 * 15. Animated pleated dark shadow-theater curtains with woven fabric texture,
 * billowing cloth lag, sleek retracting top header, and dynamic aspect-aware aperture (P14_THEATER_CURTAINS).
 */
export function createTheaterCurtains(
  _legacyMaterial?: THREE.Material,
  options: TheaterCurtainsOptions = {}
): TheaterCurtainsRig {
  const {
    openingWidth = 8.85,
    openingHeight = 4.92,
    outerWidth = 18.0,
    outerHeight = 11.0,
    curtainWidth = 0.22,
    valleyColor = '#080503',
    midColor = '#1b1109',
    highlightColor = '#362112',
    stageGlowColor = '#6e421e',
  } = options;

  const material = createVelvetCurtainMaterial();
  (material.uniforms.uValley.value as THREE.Color).set(valleyColor);
  (material.uniforms.uMid.value as THREE.Color).set(midColor);
  (material.uniforms.uHighlight.value as THREE.Color).set(highlightColor);
  (material.uniforms.uStageGlow.value as THREE.Color).set(stageGlowColor);

  const maskMat = new THREE.MeshBasicMaterial({
    color: '#060403',
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  material.depthTest = false;
  material.depthWrite = false;
  const group = new THREE.Group();
  group.name = 'TheaterCurtains';
  group.userData.dynamicCurtainAperture = true;

  let curOpeningW = openingWidth;
  let curOpeningH = openingHeight;
  let hwIn = openingWidth * 0.5;
  let hhIn = openingHeight * 0.5;
  let hwOut = Math.max(outerWidth * 0.5, hwIn + 2.0);
  let hhOut = Math.max(outerHeight * 0.5, hhIn + 2.0);
  let curCurtainW = curtainWidth;
  let panelH = openingHeight * 1.12;
  let panelW = hwIn + curOpeningW * 0.06;
  let lastOpenFrac = 1.0;
  let lastTime = 0.0;

  const valanceCols = 32;
  const valanceRows = 6;
  let valanceH = curOpeningH * 0.048;
  const cols = 26;
  const rows = 28;

  const buildMaskGeometry = (): THREE.ShapeGeometry => {
    const maskShape = new THREE.Shape();
    maskShape.moveTo(-hwOut, -hhOut);
    maskShape.lineTo(hwOut, -hhOut);
    maskShape.lineTo(hwOut, hhOut);
    maskShape.lineTo(-hwOut, hhOut);
    maskShape.closePath();

    const aperture = new THREE.Path();
    aperture.moveTo(-hwIn, -hhIn);
    aperture.lineTo(hwIn, -hhIn);
    aperture.lineTo(hwIn, hhIn);
    aperture.lineTo(-hwIn, hhIn);
    aperture.closePath();
    maskShape.holes.push(aperture);

    return new THREE.ShapeGeometry(maskShape, 1);
  };

  const buildValanceGeometry = (): THREE.PlaneGeometry => {
    valanceH = curOpeningH * 0.048;
    const vw = curOpeningW * 1.12;
    const valanceGeo = new THREE.PlaneGeometry(vw, valanceH, valanceCols, valanceRows);
    const vPos = valanceGeo.getAttribute('position');
    const vUvAttr = valanceGeo.getAttribute('uv');
    for (let i = 0; i < vPos.count; i++) {
      const vx = vPos.getX(i);
      const u = vx / vw + 0.5;
      const v = vPos.getY(i) / valanceH + 0.5;
      const gentleBow = Math.sin(u * Math.PI) * curOpeningH * 0.006 * (1 - v);
      const pleatZ = Math.sin(u * Math.PI * 16.0) * curOpeningW * 0.004 * (1 - v * 0.5);
      vPos.setXYZ(i, vx, hhIn + curOpeningH * 0.06 - (1 - v) * (valanceH - gentleBow), pleatZ + 0.03);
      vUvAttr.setXY(i, 0.15 + u * 0.7, Math.min(0.95, 0.05 + v * 0.85));
    }
    valanceGeo.computeVertexNormals();
    return valanceGeo;
  };

  const maskMesh = new THREE.Mesh(buildMaskGeometry(), maskMat);
  maskMesh.position.z = -0.04;
  maskMesh.renderOrder = 998;
  maskMesh.userData.castShadow = false;
  group.add(maskMesh);

  const valanceMesh = new THREE.Mesh(buildValanceGeometry(), material);
  valanceMesh.renderOrder = 999;
  valanceMesh.userData.castShadow = false;
  group.add(valanceMesh);

  const panels: Array<{
    side: -1 | 1;
    mesh: THREE.Mesh;
    geo: THREE.PlaneGeometry;
  }> = [];

  for (const side of [-1, 1] as const) {
    const geo = new THREE.PlaneGeometry(panelW, panelH, cols, rows);
    const mesh = new THREE.Mesh(geo, material);
    mesh.renderOrder = 999;
    mesh.userData.castShadow = false;
    group.add(mesh);
    panels.push({ side, mesh, geo });
  }

  material.uniforms.uHalfW.value = hwIn;
  material.uniforms.uHalfH.value = hhIn;

  const update = (openFracRaw: number, time: number): void => {
    const openFrac = THREE.MathUtils.clamp(openFracRaw, 0, 1);
    lastOpenFrac = openFrac;
    lastTime = time;
    material.uniforms.uTime.value = time;
    material.uniforms.uOpenFrac.value = openFrac;

    // Retract top cloth header completely upward out of frame as curtains open
    const vFrac = THREE.MathUtils.clamp(openFrac / 0.55, 0, 1);
    const smoothValance = vFrac * vFrac * (3 - 2 * vFrac);
    valanceMesh.position.y = smoothValance * curOpeningH * 0.25;
    valanceMesh.visible = openFrac > 0.04 && openFrac < 0.65;

    const motionBell = Math.sin(openFrac * Math.PI);

    for (const panel of panels) {
      const { side, geo } = panel;
      const pos = geo.getAttribute('position');
      const uv = geo.getAttribute('uv');
      const outerX = side * (hwIn + curOpeningW * 0.04);
      const baseZOffset = side < 0 ? 0.008 : 0.018;
      const overlap = curOpeningW * 0.003;
      const innerClosedX = side < 0 ? overlap : -overlap;
      const innerOpenX = side * Math.max(curOpeningW * 0.02, hwIn - curCurtainW);

      for (let i = 0; i < pos.count; i++) {
        const u = uv.getX(i);
        const v = uv.getY(i);

        const rowDrag = (1 - v) * 0.18 + Math.sin(v * Math.PI) * 0.09;
        const effectiveOpen = THREE.MathUtils.clamp(openFrac - motionBell * rowDrag * 0.55, 0, 1);
        const smoothOpen = effectiveOpen * effectiveOpen * (3 - 2 * effectiveOpen);

        // Graceful subtle arch along top/bottom edges when open — ultra-slender perimeter frame
        const edgeArch = smoothOpen * (curOpeningW * 0.002 + Math.pow((v - 0.5) * 2.0, 2) * (curOpeningW * 0.015));
        const curInnerX = THREE.MathUtils.lerp(innerClosedX, innerOpenX, smoothOpen) + side * edgeArch;

        const wave = Math.sin(v * 6.5 - time * 4.8 + openFrac * 7.0) * (curOpeningW * (0.0014 + motionBell * 0.009)) * u;
        const x = THREE.MathUtils.lerp(outerX, curInnerX, u) - side * wave;
        const ly = (v - 0.5) * panelH + curOpeningH * 0.004;

        // Pronounced vertical velvet pleats even when closed, tapering cleanly toward center seam
        const seamFade = THREE.MathUtils.lerp(1.0, THREE.MathUtils.smoothstep(0.0, 0.18, smoothOpen) * 0.8 + 0.2, Math.pow(u, 3));
        const pleatAmp = THREE.MathUtils.lerp(curOpeningW * 0.012, curOpeningW * 0.018, smoothOpen) * (0.45 + 0.55 * Math.abs(v - 0.36)) * seamFade;
        const pleatZ = Math.sin(u * Math.PI * 13.0) * pleatAmp + wave * 0.4 + baseZOffset;

        pos.setXYZ(i, x, ly, pleatZ);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    }
  };

  const setPalette = (colors: CurtainPaletteColors): void => {
    if (colors.valley) (material.uniforms.uValley.value as THREE.Color).set(colors.valley);
    if (colors.mid) (material.uniforms.uMid.value as THREE.Color).set(colors.mid);
    if (colors.highlight) (material.uniforms.uHighlight.value as THREE.Color).set(colors.highlight);
    if (colors.stageGlow) (material.uniforms.uStageGlow.value as THREE.Color).set(colors.stageGlow);
  };

  const setAperture = (aperture: CurtainApertureOptions): void => {
    curOpeningW = Math.max(0.25, aperture.openingWidth);
    curOpeningH = Math.max(0.25, aperture.openingHeight);
    hwIn = curOpeningW * 0.5;
    hhIn = curOpeningH * 0.5;
    hwOut = Math.max((aperture.outerWidth ?? curOpeningW * 2.2) * 0.5, hwIn + curOpeningW * 0.25);
    hhOut = Math.max((aperture.outerHeight ?? curOpeningH * 2.2) * 0.5, hhIn + curOpeningH * 0.25);
    curCurtainW = aperture.curtainWidth ?? Math.max(0.02, curOpeningW * 0.025);
    panelH = curOpeningH * 1.12;
    panelW = hwIn + curOpeningW * 0.06;

    material.uniforms.uHalfW.value = hwIn;
    material.uniforms.uHalfH.value = hhIn;

    maskMesh.geometry.dispose();
    maskMesh.geometry = buildMaskGeometry();

    valanceMesh.geometry.dispose();
    valanceMesh.geometry = buildValanceGeometry();

    for (const panel of panels) {
      panel.geo.dispose();
      panel.geo = new THREE.PlaneGeometry(panelW, panelH, cols, rows);
      panel.mesh.geometry = panel.geo;
    }

    update(lastOpenFrac, lastTime);
  };

  const setOverlayMode = (enabled: boolean): void => {
    material.depthTest = !enabled;
    maskMat.depthTest = !enabled;
    maskMesh.renderOrder = enabled ? 998 : 0;
    valanceMesh.renderOrder = enabled ? 999 : 0;
    for (const panel of panels) {
      panel.mesh.renderOrder = enabled ? 999 : 0;
    }
  };

  update(1.0, 0.0);
  return { group, material, update, setPalette, setAperture, setOverlayMode };
}

export interface MountainWatchtowerOptions {
  peakWidth?: number;
  peakHeight?: number;
  towerScale?: number;
  seed?: number | string;
}

/**
 * 16. Steep jagged mountain peak topped with a burning stone watchtower & smoke plume (P04).
 */
export function createMountainWatchtower(
  silhouetteMaterial: THREE.Material,
  _emissiveMaterial: THREE.Material,
  options: MountainWatchtowerOptions = {}
): { group: THREE.Group; flameCore: THREE.Mesh } {
  const { peakWidth = 7.5, peakHeight = 7.8, towerScale = 0.72, seed = 'wt-v4' } = options;
  const group = new THREE.Group();
  group.name = 'MountainWatchtower';

  // High-resolution craggy peak + stone watchtower sprite anchored at the summit ledge (py=344 of 768)
  const totalH = peakHeight / (424 / 768);
  const totalW = Math.max(peakWidth, totalH * (512 / 768));
  const spireMesh = createPainterlyQuadMesh(
    createMountainWatchtowerTexture(String(seed)),
    totalW,
    totalH,
    silhouetteMaterial,
    {
      anchorX: 0.5,
      anchorY: 424 / 768,
      materialClass: 'rock-strata',
      name: 'MountainWatchtowerPainterly',
    }
  );
  group.add(spireMesh);

  // Animated GLSL beacon flame burning inside the rooftop brazier basket
  const fs = towerScale;
  const fireMat = createFireFlameMaterial({
    intensity: 1.4,
    windLean: -0.22,
    seed: typeof seed === 'number' ? seed : seed.length * 1.7,
  });
  const flameCore = new THREE.Mesh(new THREE.PlaneGeometry(0.76 * fs, 1.24 * fs), fireMat);
  flameCore.position.set(0, (254 / 768) * totalH + 0.42 * fs, 0.04);
  flameCore.userData.castShadow = false;
  group.add(flameCore);
  group.userData.fireMats = [fireMat];

  return { group, flameCore };
}

export interface ShieldWallOptions {
  xStart: number;
  xEnd: number;
  heightFn: WalkHeightFn;
  soldierCount?: number;
  spearCount?: number;
  facing?: 1 | -1;
  collapseZone?: [number, number];
  seed?: number | string;
}

export interface CombatSoldierRig {
  group: THREE.Group;
  torso: THREE.Group;
  swordArm: THREE.Group;
  shieldArm: THREE.Group;
  sparkMesh: THREE.Mesh;
  role: 'swordsman' | 'defender' | 'duelist';
  phase: number;
  baseX: number;
  baseY: number;
  baseFacing: 1 | -1;
  baseScale: number;
  crushedByCollapse: boolean;
}

export interface ShieldWallRig {
  group: THREE.Group;
  starbursts: THREE.Mesh[];
  pennants: THREE.Mesh[];
  soldiers: CombatSoldierRig[];
}

function buildCombatSoldierRig(
  silhouetteMaterial: THREE.Material,
  emissiveMaterial: THREE.Material,
  opts: {
    role: 'swordsman' | 'defender' | 'duelist';
    phase: number;
    baseX: number;
    baseY: number;
    facing: 1 | -1;
    scale: number;
    crushedByCollapse: boolean;
  }
): CombatSoldierRig {
  const { role, phase, baseX, baseY, facing, scale, crushedByCollapse } = opts;
  const group = new THREE.Group();
  group.name = `CombatSoldier_${role}`;

  // Planted fighting legs
  for (const [hx, kx, fx] of [
    [-0.09, -0.17, -0.26],
    [0.10, 0.22, 0.28],
  ]) {
    const leg = new THREE.Shape();
    leg.moveTo(hx - 0.055, 0.54);
    leg.lineTo(kx - 0.045, 0.28);
    leg.lineTo(fx - 0.035, 0.0);
    leg.lineTo(fx + 0.075, 0.0);
    leg.lineTo(kx + 0.045, 0.28);
    leg.lineTo(hx + 0.06, 0.54);
    leg.closePath();
    group.add(
      new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.ShapeGeometry(leg, 3), { surfaceType: 'burnished-armor' }),
        silhouetteMaterial
      )
    );
  }

  const torso = new THREE.Group();
  torso.position.set(0, 0.48, 0);
  group.add(torso);

  // Flowing cloak
  const cloak = new THREE.Shape();
  cloak.moveTo(-0.08, 0.48);
  cloak.bezierCurveTo(-0.28, 0.26, -0.38, -0.02, -0.40, -0.22);
  cloak.quadraticCurveTo(-0.18, -0.14, -0.10, 0.05);
  cloak.closePath();
  torso.add(new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(cloak, 4)), silhouetteMaterial));

  // Tapered armored torso
  const armor = new THREE.Shape();
  armor.moveTo(-0.15, -0.04);
  armor.quadraticCurveTo(-0.12, 0.22, -0.16, 0.52);
  armor.quadraticCurveTo(0, 0.58, 0.16, 0.52);
  armor.quadraticCurveTo(0.12, 0.22, 0.16, -0.04);
  armor.closePath();
  torso.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(armor, 4), { surfaceType: 'burnished-armor' }),
      silhouetteMaterial
    )
  );

  // Pointed Steppe Helmet
  const helm = new THREE.Shape();
  helm.moveTo(-0.08, 0.52);
  helm.quadraticCurveTo(-0.10, 0.72, 0.02, 0.86);
  helm.quadraticCurveTo(0.13, 0.72, 0.09, 0.52);
  helm.closePath();
  torso.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(helm, 4), { surfaceType: 'burnished-armor' }),
      silhouetteMaterial
    )
  );

  // Animated sword arm + curved Turkish kılıç saber
  const swordArm = new THREE.Group();
  swordArm.position.set(0.08, 0.44, 0.025);
  const armBar = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(0.32, 0.075), { surfaceType: 'burnished-armor' }),
    silhouetteMaterial
  );
  armBar.position.set(0.15, 0.0, 0);
  swordArm.add(armBar);

  const saber = new THREE.Shape();
  saber.moveTo(0.28, -0.01);
  saber.quadraticCurveTo(0.56, 0.18, 0.76, 0.46);
  saber.quadraticCurveTo(0.62, 0.10, 0.30, 0.04);
  saber.closePath();
  swordArm.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(saber, 5), { surfaceType: 'hammered-metal' }),
      silhouetteMaterial
    )
  );
  torso.add(swordArm);

  // Animated round Kalkan shield arm
  const shieldArm = new THREE.Group();
  shieldArm.position.set(0.12, 0.34, 0.045);
  const shieldMesh = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.CircleGeometry(role === 'defender' ? 0.28 : 0.22, 16), {
      surfaceType: 'burnished-armor',
    }),
    silhouetteMaterial
  );
  shieldMesh.position.set(0.18, 0.02, 0);
  shieldArm.add(shieldMesh);
  torso.add(shieldArm);

  // Crisp timed steel-clash spark triggered right at strike impact
  const spark = new THREE.Shape();
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const rad = k % 2 === 0 ? 0.18 : 0.04;
    if (k === 0) spark.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else spark.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  spark.closePath();
  const sparkMesh = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(spark, 1), { emissive: 1 }),
    emissiveMaterial
  );
  sparkMesh.position.set(0.46, 0.56, 0.07);
  sparkMesh.visible = false;
  sparkMesh.userData.castShadow = false;
  torso.add(sparkMesh);

  return {
    group,
    torso,
    swordArm,
    shieldArm,
    sparkMesh,
    role,
    phase,
    baseX,
    baseY,
    baseFacing: facing,
    baseScale: scale,
    crushedByCollapse,
  };
}

/**
 * 17. Active melee combat line of articulated swordsmen, shield-blockers, clash sparks,
 * and crushable soldiers positioned under the fortress wall (P08).
 */
export function createShieldWallFormation(
  silhouetteMaterial: THREE.Material,
  emissiveMaterial: THREE.Material,
  options: ShieldWallOptions
): ShieldWallRig {
  const {
    xStart,
    xEnd,
    heightFn,
    soldierCount = 18,
    spearCount = 26,
    facing = -1,
    collapseZone = [38.9, 41.2],
    seed = 'shield-wall',
  } = options;
  const rng = createRng(seed);
  const group = new THREE.Group();
  group.name = 'ShieldWallFormation';

  const starbursts: THREE.Mesh[] = [];
  const pennants: THREE.Mesh[] = [];
  const soldiers: CombatSoldierRig[] = [];

  for (let i = 0; i < soldierCount; i++) {
    const u = i / Math.max(1, soldierCount - 1);
    const sx = THREE.MathUtils.lerp(xStart, xEnd, u) + randRange(rng, -0.12, 0.12);
    const sy = heightFn(sx);
    const rowZ = (i % 2 === 0 ? 0.09 : -0.08) + randRange(rng, -0.02, 0.02);
    const sc = randRange(rng, 1.12, 1.28);

    const role: CombatSoldierRig['role'] =
      i % 3 === 0 ? 'swordsman' : i % 3 === 1 ? 'defender' : 'duelist';
    const pairPhase = Math.floor(i / 2) * 1.15;
    const sFacing: 1 | -1 = i % 2 === 0 ? 1 : facing;
    const crushed = sx >= collapseZone[0] && sx <= collapseZone[1];

    const rig = buildCombatSoldierRig(silhouetteMaterial, emissiveMaterial, {
      role,
      phase: pairPhase,
      baseX: sx,
      baseY: sy,
      facing: sFacing,
      scale: sc,
      crushedByCollapse: crushed,
    });
    rig.group.position.set(sx, sy, rowZ);
    rig.group.scale.set(sFacing * sc, sc, 1);
    group.add(rig.group);
    soldiers.push(rig);
  }

  // Bristling thicket of angled siege spears & war pennants
  for (let p = 0; p < spearCount; p++) {
    const u = p / Math.max(1, spearCount - 1);
    const px = THREE.MathUtils.lerp(xStart - 0.3, xEnd + 0.3, u);
    const py = heightFn(px) + 1.15;
    const isFront = p < Math.floor(spearCount * 0.45);
    const angle = isFront
      ? facing * randRange(rng, 1.05, 1.45)
      : facing * randRange(rng, 0.14, 0.48);

    const len = randRange(rng, 2.5, 3.3);
    const spear = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.032, len), {
        surfaceType: 'carved-wood',
      }),
      silhouetteMaterial
    );
    spear.position.set(px - Math.sin(angle) * len * 0.4, py + Math.cos(angle) * len * 0.4, 0.04);
    spear.rotation.z = angle;
    group.add(spear);

    if (!isFront && p % 4 === 0) {
      const pen = new THREE.Mesh(
        createBannerRibbonGeometry({ length: 0.68, baseWidth: 0.14, tipWidth: 0.02 }),
        silhouetteMaterial
      );
      pen.position.set(
        px - Math.sin(angle) * len * 0.78,
        py + Math.cos(angle) * len * 0.78,
        0.045
      );
      group.add(pen);
      pennants.push(pen);
    }
  }

  for (const frac of [0.16, 0.54]) {
    const bx = THREE.MathUtils.lerp(xStart, xEnd, frac);
    const by = heightFn(bx) + 1.15;
    const burst = new THREE.Shape();
    const spikes = 8;
    for (let k = 0; k < spikes * 2; k++) {
      const a = (k / (spikes * 2)) * Math.PI * 2;
      const rad = k % 2 === 0 ? 0.22 : 0.05;
      const vx = Math.cos(a) * rad;
      const vy = Math.sin(a) * rad;
      if (k === 0) burst.moveTo(vx, vy);
      else burst.lineTo(vx, vy);
    }
    burst.closePath();

    const burstMesh = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(burst, 1), { emissive: 1 }),
      emissiveMaterial
    );
    burstMesh.position.set(bx, by, 0.12);
    burstMesh.userData.castShadow = false;
    group.add(burstMesh);
    starbursts.push(burstMesh);
  }

  return { group, starbursts, pennants, soldiers };
}

/**
 * Animates active melee sword swings, shield parries, timed steel-clash sparks,
 * and physically flattens/crushes soldiers beneath collapsing fortress masonry.
 */
export function updateShieldWallCombat(
  rig: ShieldWallRig,
  t: number,
  collapseProgress = 0
): void {
  const cp = THREE.MathUtils.clamp(collapseProgress, 0, 1);

  for (let i = 0; i < rig.soldiers.length; i++) {
    const s = rig.soldiers[i];
    if (s.crushedByCollapse && cp > 0.005) {
      s.group.position.set(s.baseX + cp * 0.14 * (i % 2 === 0 ? 1 : -1), s.baseY - cp * 0.34, s.group.position.z);
      s.group.rotation.z = (i % 2 === 0 ? -1 : 1) * cp * 1.42;
      s.group.scale.set(s.baseFacing * s.baseScale, s.baseScale * (1 - cp * 0.58), 1);
      s.sparkMesh.visible = false;
      continue;
    }

    s.group.position.set(s.baseX, s.baseY, s.group.position.z);
    s.group.rotation.z = 0;
    s.group.scale.set(s.baseFacing * s.baseScale, s.baseScale, 1);

    const w = t * 4.4 + s.phase;
    const strike = Math.sin(w);
    const snap = Math.pow(Math.max(0, strike), 2);

    if (s.role === 'swordsman') {
      s.torso.rotation.z = -0.06 - strike * 0.16;
      s.swordArm.rotation.z = 0.85 - snap * 1.55;
      s.shieldArm.rotation.z = -0.15 + Math.cos(w) * 0.18;
      s.sparkMesh.visible = strike > 0.86;
      if (s.sparkMesh.visible) {
        s.sparkMesh.scale.setScalar(0.8 + Math.sin(t * 28 + i) * 0.35);
      }
    } else if (s.role === 'defender') {
      s.torso.rotation.z = 0.08 - strike * 0.10;
      s.shieldArm.rotation.z = 0.22 + snap * 0.52;
      s.swordArm.rotation.z = -0.24 + Math.cos(w) * 0.58;
      s.sparkMesh.visible = strike > 0.88;
      if (s.sparkMesh.visible) {
        s.sparkMesh.scale.setScalar(0.75 + Math.cos(t * 25 + i) * 0.3);
      }
    } else {
      const wFast = t * 5.2 + s.phase;
      const sf = Math.sin(wFast);
      s.torso.rotation.z = -0.10 - sf * 0.15;
      s.swordArm.rotation.z = 0.45 - Math.cos(wFast) * 0.95;
      s.shieldArm.rotation.z = 0.12 + Math.max(0, -sf) * 0.42;
      s.sparkMesh.visible = Math.abs(Math.cos(wFast)) > 0.93;
    }
  }
}

/**
 * 18. Small living garrison/celebrating silhouette warrior (archer on rampart, spearman lookout,
 * or cheering steppe warrior raising sword/spear in victory).
 */
export function createGarrisonGuard(
  silhouetteMaterial: THREE.Material,
  options: { role?: 'archer' | 'spearman' | 'cheering'; scale?: number; facing?: 1 | -1 } = {}
): THREE.Group {
  const { role = 'spearman', scale = 1.0, facing = -1 } = options;
  const group = new THREE.Group();
  group.name = `GarrisonGuard_${role}`;

  // Athletic tapered booted legs (natural stance instead of straight rectangles)
  for (const [hipX, kneeX, footX] of [
    [-0.08, -0.14, -0.22],
    [0.08, 0.18, 0.22],
  ]) {
    const leg = new THREE.Shape();
    leg.moveTo(hipX - 0.055, 0.52);
    leg.lineTo(kneeX - 0.045, 0.28);
    leg.lineTo(footX - 0.035, 0.0);
    leg.lineTo(footX + 0.075, 0.0);
    leg.lineTo(kneeX + 0.045, 0.28);
    leg.lineTo(hipX + 0.06, 0.52);
    leg.closePath();
    group.add(
      new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.ShapeGeometry(leg, 3), { surfaceType: 'burnished-armor' }),
        silhouetteMaterial
      )
    );
  }

  // Flowing steppe cloak + sculpted tapered armored torso/skirt + pointed nomadic helmet
  const cloak = new THREE.Shape();
  cloak.moveTo(-0.08, 0.94);
  cloak.bezierCurveTo(-0.26, 0.72, -0.34, 0.44, -0.36, 0.24);
  cloak.quadraticCurveTo(-0.18, 0.28, -0.1, 0.46);
  cloak.closePath();
  group.add(
    new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(cloak, 4)), silhouetteMaterial)
  );

  const body = new THREE.Shape();
  body.moveTo(-0.14, 0.42);
  body.quadraticCurveTo(-0.11, 0.66, -0.15, 0.96);
  body.quadraticCurveTo(0, 1.02, 0.15, 0.96);
  body.quadraticCurveTo(0.11, 0.66, 0.15, 0.42);
  body.quadraticCurveTo(0, 0.39, -0.14, 0.42);
  body.closePath();
  group.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(body, 4), { surfaceType: 'burnished-armor' }),
      silhouetteMaterial
    )
  );

  const head = new THREE.Shape();
  head.moveTo(-0.07, 0.96);
  head.quadraticCurveTo(-0.09, 1.12, 0.0, 1.26);
  head.quadraticCurveTo(0.10, 1.12, 0.08, 0.96);
  head.closePath();
  group.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(head, 4), { surfaceType: 'burnished-armor' }),
      silhouetteMaterial
    )
  );

  if (role === 'archer') {
    const bowRig = new THREE.Group();
    bowRig.position.set(0.06, 0.88, 0.015);
    const arm = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.32, 0.075)),
      silhouetteMaterial
    );
    arm.position.set(0.14, 0.0, 0);
    arm.rotation.z = 0.08;
    bowRig.add(arm);

    const bow = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.RingGeometry(0.24, 0.28, 12, 1, -Math.PI * 0.42, Math.PI * 0.84)),
      silhouetteMaterial
    );
    bow.position.set(0.18, 0.02, 0.005);
    bowRig.add(bow);
    group.add(bowRig);
    group.userData.bowRig = bowRig;
  } else if (role === 'cheering') {
    // Raised triumphant arm + authentic curved Turkish kılıç saber held high skyward
    const raisedArm = new THREE.Shape();
    raisedArm.moveTo(0.08, 0.92);
    raisedArm.quadraticCurveTo(0.18, 1.06, 0.20, 1.26);
    raisedArm.lineTo(0.12, 1.28);
    raisedArm.quadraticCurveTo(0.08, 1.10, 0.02, 0.96);
    raisedArm.closePath();
    group.add(
      new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(raisedArm, 3)), silhouetteMaterial)
    );

    const saber = new THREE.Shape();
    saber.moveTo(0.15, 1.24);
    saber.quadraticCurveTo(0.28, 1.48, 0.22, 1.82);
    saber.quadraticCurveTo(0.32, 1.54, 0.19, 1.24);
    saber.closePath();
    group.add(
      new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.ShapeGeometry(saber, 5), { surfaceType: 'hammered-metal' }),
        silhouetteMaterial
      )
    );
  } else {
    // Upright lookout spear held forward
    const spear = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.036, 1.65), { surfaceType: 'carved-wood' }),
      silhouetteMaterial
    );
    spear.position.set(0.18, 0.86, 0.015);
    spear.rotation.z = -0.14;
    group.add(spear);
  }

  group.scale.set(facing * scale, scale, 1);
  return group;
}

/**
 * 19. Dynamic pair of clashing dueling swordsmen with raised shields, lunging silhouettes,
 * crossed curved blades, and a crisp steel-clash ember spark.
 */
export function createDuelingWarriorsPair(
  silhouetteMaterial: THREE.Material,
  emissiveMaterial: THREE.Material,
  options: { scale?: number; seed?: string } = {}
): THREE.Group {
  const { scale = 1.0 } = options;
  const group = new THREE.Group();
  group.name = 'DuelingWarriorsPair';

  const fighters: Array<{
    side: -1 | 1;
    torso: THREE.Group;
    bladePivot: THREE.Group;
    shield: THREE.Mesh;
  }> = [];

  for (const side of [-1, 1] as const) {
    const w = new THREE.Group();
    w.position.set(side * 0.56, 0, side * 0.02);
    w.scale.x = -side; // Face inward toward each other

    const frontLeg = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.13, 0.62), { surfaceType: 'burnished-armor' }),
      silhouetteMaterial
    );
    frontLeg.position.set(0.16, 0.28, 0);
    frontLeg.rotation.z = -0.38;
    w.add(frontLeg);

    const backLeg = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.12, 0.64), { surfaceType: 'burnished-armor' }),
      silhouetteMaterial
    );
    backLeg.position.set(-0.18, 0.28, -0.01);
    backLeg.rotation.z = 0.42;
    w.add(backLeg);

    const torsoGroup = new THREE.Group();
    torsoGroup.position.set(0, 0.48, 0);
    w.add(torsoGroup);

    const torso = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.32, 0.56), { surfaceType: 'burnished-armor' }),
      silhouetteMaterial
    );
    torso.position.set(0.04, 0.24, 0);
    torso.rotation.z = -0.22;
    torsoGroup.add(torso);

    const cloak = new THREE.Shape();
    cloak.moveTo(-0.08, 0.44);
    cloak.quadraticCurveTo(-0.34, 0.24, -0.44, -0.12);
    cloak.lineTo(-0.12, 0.02);
    cloak.closePath();
    torsoGroup.add(new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(cloak, 4)), silhouetteMaterial));

    const helm = new THREE.Shape();
    helm.moveTo(-0.08, 0.48);
    helm.quadraticCurveTo(-0.1, 0.70, 0.04, 0.84);
    helm.quadraticCurveTo(0.14, 0.68, 0.1, 0.48);
    helm.closePath();
    torsoGroup.add(new THREE.Mesh(tagSilhouetteGeometry(new THREE.ShapeGeometry(helm, 4)), silhouetteMaterial));

    const shield = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.CircleGeometry(0.24, 16), { surfaceType: 'burnished-armor' }),
      silhouetteMaterial
    );
    shield.position.set(0.24, 0.24, 0.03);
    torsoGroup.add(shield);

    const bladePivot = new THREE.Group();
    bladePivot.position.set(0.14, 0.42, 0.02);
    const blade = new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.PlaneGeometry(0.055, 0.86), { surfaceType: 'hammered-metal' }),
      silhouetteMaterial
    );
    blade.position.set(0.18, 0.28, 0);
    blade.rotation.z = -0.62;
    bladePivot.add(blade);
    torsoGroup.add(bladePivot);

    group.add(w);
    fighters.push({ side, torso: torsoGroup, bladePivot, shield });
  }

  const clash = new THREE.Shape();
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const rad = k % 2 === 0 ? 0.18 : 0.04;
    if (k === 0) clash.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else clash.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  clash.closePath();
  const sparkMesh = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.ShapeGeometry(clash, 1), { emissive: 1 }),
    emissiveMaterial
  );
  sparkMesh.position.set(0, 1.24, 0.06);
  sparkMesh.userData.castShadow = false;
  group.add(sparkMesh);

  group.userData.updateDuel = (t: number, phase = 0) => {
    const s = Math.sin(t * 4.8 + phase);
    for (const f of fighters) {
      const dir = f.side;
      f.torso.rotation.z = -0.10 * s * dir;
      f.bladePivot.rotation.z = 0.42 * s * dir;
      f.shield.position.y = 0.24 + Math.max(0, -s * dir) * 0.14;
    }
    sparkMesh.visible = Math.abs(s) > 0.85;
    sparkMesh.scale.setScalar(0.8 + Math.abs(s) * 0.4);
  };

  group.scale.setScalar(scale);
  return group;
}

/**
 * 20. Carved Göktürk / Orhun Runic Stone Stele (Bengü Taş) with tortoise pedestal base,
 * weathered tapered monolith shaft, arched crest, and carved stone relief without window-like cutouts.
 */
export function createOrkhonMonolith(
  silhouetteMaterial: THREE.Material,
  _emissiveMaterial: THREE.Material,
  options: { height?: number; scale?: number } = {}
): THREE.Group {
  const { height = 2.65, scale = 1.0 } = options;
  const group = new THREE.Group();
  group.name = 'OrkhonMonolith';

  // Stepped stone foundation + carved tortoise pedestal base silhouette
  const plinth = new THREE.Mesh(
    tagSilhouetteGeometry(new THREE.PlaneGeometry(1.24, 0.26), { surfaceType: 'stone-strata' }),
    silhouetteMaterial
  );
  plinth.position.set(0, 0.13, 0);
  group.add(plinth);

  const tortoise = new THREE.Shape();
  tortoise.moveTo(-0.56, 0.24);
  tortoise.quadraticCurveTo(-0.58, 0.48, -0.32, 0.56);
  tortoise.quadraticCurveTo(0, 0.62, 0.36, 0.54);
  tortoise.quadraticCurveTo(0.58, 0.46, 0.62, 0.34);
  tortoise.lineTo(0.46, 0.24);
  tortoise.closePath();
  group.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(tortoise, 6), { surfaceType: 'stone-strata' }),
      silhouetteMaterial
    )
  );

  // Weathered tapered Bengü Taş monolith shaft with slightly irregular chiseled stone edge
  const stele = new THREE.Shape();
  stele.moveTo(-0.32, 0.48);
  stele.lineTo(-0.29, height * 0.46);
  stele.lineTo(-0.26, height * 0.76);
  stele.lineTo(-0.24, height * 0.88);
  stele.quadraticCurveTo(-0.14, height * 1.02, 0, height * 1.06);
  stele.quadraticCurveTo(0.16, height * 1.01, 0.24, height * 0.86);
  stele.lineTo(0.28, height * 0.52);
  stele.lineTo(0.32, 0.48);
  stele.closePath();
  group.add(
    new THREE.Mesh(
      tagSilhouetteGeometry(new THREE.ShapeGeometry(stele, 8), {
        surfaceType: 'stone-strata',
        uvScale: 0.32,
      }),
      silhouetteMaterial
    )
  );

  // Carved stone cap cornice & subtle Tamga horned crest finial at top (zero glowing windows)
  for (const side of [-1, 1]) {
    const horn = new THREE.Shape();
    horn.moveTo(side * 0.04, height * 1.04);
    horn.quadraticCurveTo(side * 0.18, height * 1.12, side * 0.12, height * 1.18);
    horn.quadraticCurveTo(side * 0.06, height * 1.10, 0, height * 1.05);
    horn.closePath();
    group.add(
      new THREE.Mesh(
        tagSilhouetteGeometry(new THREE.ShapeGeometry(horn, 4), { surfaceType: 'stone-strata' }),
        silhouetteMaterial
      )
    );
  }

  group.scale.setScalar(scale);
  return group;
}
