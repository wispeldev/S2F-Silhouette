import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {
  AssetSourceStatus,
  AssetTelemetryRecord,
  MaterialClass,
  PlaneId,
  UnifyOptions,
} from '../core/types.ts';
import {
  isShadowSilhouetteMaterial,
  materialClassToFloat,
  type ShadowSilhouetteMaterial,
} from '../shaders/silhouette.glsl.ts';
import { inferMaterialClass } from './rubric.ts';

export interface UnifiedAssetResult {
  group: THREE.Group;
  telemetry: AssetTelemetryRecord;
  bounds: { width: number; height: number; depth: number };
  sourceKind: 'svg' | 'glb';
  partGroups: Record<string, THREE.Group>;
}

const telemetryRegistry = new Map<string, AssetTelemetryRecord>();

function recordTelemetry(id: string, source: AssetSourceStatus, plane: PlaneId): AssetTelemetryRecord {
  const entry: AssetTelemetryRecord = { id, source, plane };
  telemetryRegistry.set(id, entry);
  return entry;
}

export function getUnifiedAssetTelemetry(): AssetTelemetryRecord[] {
  return Array.from(telemetryRegistry.values());
}

export function clearUnifiedAssetTelemetry(): void {
  telemetryRegistry.clear();
}

function applyReliefUniforms(
  mat: ShadowSilhouetteMaterial,
  materialClass?: MaterialClass,
  reliefStrength?: number,
  reliefScale?: number
): void {
  if (materialClass !== undefined) {
    mat.userData.materialClass = materialClass;
    mat.uniforms.uMaterialClass.value = materialClassToFloat(materialClass);
  }
  if (reliefStrength !== undefined) {
    mat.uniforms.uReliefStrength.value = reliefStrength;
  }
  if (reliefScale !== undefined) {
    mat.uniforms.uReliefScale.value = reliefScale;
  }
}

/**
 * Clones a ShadowSilhouetteMaterial only when per-asset overrides (rimBoost,
 * emissiveColor, emissiveIntensity, doubleSided, materialClass, relief) are requested,
 * preserving userData flags so StageManager and LightingController continue to drive it.
 */
function resolveSilhouetteMaterial(
  baseMaterial: ShadowSilhouetteMaterial,
  options: UnifyOptions,
  isThreeDimGlb = false
): ShadowSilhouetteMaterial {
  const needsCustomTuning =
    isThreeDimGlb ||
    options.emissiveColor !== undefined ||
    options.emissiveIntensity !== undefined ||
    options.rimBoost !== undefined ||
    options.doubleSided !== undefined ||
    options.materialClass !== undefined ||
    options.reliefStrength !== undefined ||
    options.reliefScale !== undefined;

  if (!needsCustomTuning) {
    return baseMaterial;
  }

  const cloned = baseMaterial.clone() as ShadowSilhouetteMaterial;
  cloned.userData = {
    ...baseMaterial.userData,
    isShadowSilhouette: true,
  };

  if (options.doubleSided !== undefined) {
    cloned.side = options.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
  }

  if (isShadowSilhouetteMaterial(cloned)) {
    if (isThreeDimGlb) {
      // Curved 3D GLB normals have high sideEdge across tubular rims and bezels; tighten Fresnel rim
      // power (>= 5.2) and cap rimBoost (<= 0.34) so 3D props keep velvet #040407 cores with zero neon outlines.
      const clampedRim = Math.min(options.rimBoost ?? 0.28, 0.34);
      cloned.uniforms.uRimBoost.value = clampedRim;
      cloned.userData.baseRimBoost = clampedRim;
      cloned.uniforms.uRimPower.value = Math.max(cloned.uniforms.uRimPower.value, 5.2);
      if (
        options.plane === 'L5_HERO' ||
        options.plane === 'L6_NEAR_ARCH' ||
        options.plane === 'L7_FORE_FRAME' ||
        options.plane === 'L8_PROSCENIUM'
      ) {
        cloned.userData.hazeOverride = 0.0;
      }
    } else if (options.rimBoost !== undefined) {
      cloned.uniforms.uRimBoost.value = options.rimBoost;
      cloned.userData.baseRimBoost = options.rimBoost;
    }

    if (options.emissiveColor !== undefined) {
      cloned.uniforms.uEmissiveColor.value.set(options.emissiveColor);
    }
    if (options.emissiveIntensity !== undefined) {
      cloned.uniforms.uEmissiveIntensity.value = options.emissiveIntensity;
      cloned.userData.baseEmissiveIntensity = options.emissiveIntensity;
      if (options.emissiveIntensity > 0 && cloned.uniforms.uEmissiveMode.value < 0.5) {
        cloned.uniforms.uEmissiveMode.value = 1.0;
      }
    }

    const resolvedClass = options.materialClass ?? (options.id ? inferMaterialClass(options.id) : undefined);
    const defaultRelief =
      resolvedClass && resolvedClass !== 'velvet-paper'
        ? options.reliefStrength ?? (isThreeDimGlb ? 0.40 : 0.48)
        : options.reliefStrength;
    applyReliefUniforms(cloned, resolvedClass, defaultRelief, options.reliefScale);
  }

  return cloned;
}

/**
 * Reverses triangle winding after a negative-Y scale so vertex normals
 * remain outward-facing for bevel Fresnel rim-light highlights.
 */
function flipGeometryWinding(geometry: THREE.BufferGeometry): void {
  const index = geometry.getIndex();
  if (index) {
    const arr = index.array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    index.needsUpdate = true;
  } else {
    for (const attrName of Object.keys(geometry.attributes)) {
      const attr = geometry.getAttribute(attrName);
      if (!(attr instanceof THREE.BufferAttribute)) continue;
      const itemSize = attr.itemSize;
      const count = attr.count;
      const arr = attr.array as Float32Array;
      for (let i = 0; i + 2 < count; i += 3) {
        for (let k = 0; k < itemSize; k++) {
          const i1 = (i + 1) * itemSize + k;
          const i2 = (i + 2) * itemSize + k;
          const tmp = arr[i1];
          arr[i1] = arr[i2];
          arr[i2] = tmp;
        }
      }
      attr.needsUpdate = true;
    }
  }
  geometry.computeVertexNormals();
}

/**
 * Synthesizes normalized [0..1] planar XY UVs on geometries that lack UVs or have
 * unnormalized SVG coordinate UVs, ensuring consistent cardstock paper-tooth grain.
 */
function ensureNormalizedPlanarUVs(geometry: THREE.BufferGeometry, bounds?: THREE.Box3): void {
  geometry.computeBoundingBox();
  const box = bounds ?? geometry.boundingBox;
  if (!box) return;

  const size = new THREE.Vector3();
  box.getSize(size);
  const invW = size.x > 1e-5 ? 1 / size.x : 1;
  const invH = size.y > 1e-5 ? 1 / size.y : 1;

  const posAttr = geometry.getAttribute('position');
  if (!posAttr) return;

  const uvArray = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    uvArray[i * 2] = (x - box.min.x) * invW;
    uvArray[i * 2 + 1] = (y - box.min.y) * invH;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));
}

function normalizeAndPivotGroup(
  container: THREE.Group,
  targetHeight: number,
  pivotMode: NonNullable<UnifyOptions['centerPivot']>
): { width: number; height: number; depth: number } {
  container.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(container);

  if (box.isEmpty()) {
    return { width: 0, height: 0, depth: 0 };
  }

  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  box.getSize(rawSize);
  box.getCenter(rawCenter);

  const safeHeight = rawSize.y > 1e-5 ? rawSize.y : Math.max(rawSize.x, rawSize.z, 1);
  const scale = targetHeight / safeHeight;

  const pivotOffset = new THREE.Vector3(-rawCenter.x, -rawCenter.y, -rawCenter.z);
  if (pivotMode === 'bottom-center') {
    pivotOffset.y = -box.min.y;
  } else if (pivotMode === 'top-center') {
    pivotOffset.y = -box.max.y;
  }

  // Bake normalization into a calibrated inner pivot group so the returned root
  // group retains clean identity position (0,0,0), rotation (0,0,0), scale (1,1,1).
  const inner = new THREE.Group();
  inner.name = 'unified-pivot';
  while (container.children.length > 0) {
    inner.add(container.children[0]);
  }
  inner.scale.setScalar(scale);
  inner.position.copy(pivotOffset).multiplyScalar(scale);
  container.add(inner);
  container.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(container);
  const finalSize = new THREE.Vector3();
  finalBox.getSize(finalSize);
  return {
    width: finalSize.x,
    height: finalSize.y,
    depth: finalSize.z,
  };
}

function createProceduralFallbackMesh(
  hint: string,
  material: ShadowSilhouetteMaterial,
  targetHeight: number,
  pivotMode: NonNullable<UnifyOptions['centerPivot']>
): { group: THREE.Group; bounds: { width: number; height: number; depth: number } } {
  const lower = hint.toLowerCase();
  const shape = new THREE.Shape();

  if (lower.includes('owl')) {
    // Crisp fallback flying/perched owl silhouette
    shape.moveTo(0, 1.0);
    shape.quadraticCurveTo(0.22, 0.92, 0.2, 0.65);
    shape.quadraticCurveTo(0.95, 0.9, 1.15, 0.35);
    shape.quadraticCurveTo(0.65, 0.25, 0.24, 0.1);
    shape.quadraticCurveTo(0.28, -0.45, 0.12, -0.9);
    shape.lineTo(0, -0.72);
    shape.lineTo(-0.12, -0.9);
    shape.quadraticCurveTo(-0.28, -0.45, -0.24, 0.1);
    shape.quadraticCurveTo(-0.65, 0.25, -1.15, 0.35);
    shape.quadraticCurveTo(-0.95, 0.9, -0.2, 0.65);
    shape.quadraticCurveTo(-0.22, 0.92, 0, 1.0);
  } else if (lower.includes('camel')) {
    // Crisp fallback dromedary camel silhouette
    shape.moveTo(-0.9, -0.8);
    shape.lineTo(-0.75, 0.05);
    shape.quadraticCurveTo(-0.55, 0.5, -0.1, 0.72);
    shape.quadraticCurveTo(0.2, 0.78, 0.42, 0.22);
    shape.quadraticCurveTo(0.65, 0.35, 0.85, 0.62);
    shape.lineTo(1.05, 0.56);
    shape.lineTo(0.88, 0.32);
    shape.quadraticCurveTo(0.68, -0.05, 0.52, -0.2);
    shape.lineTo(0.56, -0.8);
    shape.lineTo(0.42, -0.8);
    shape.lineTo(0.35, -0.26);
    shape.lineTo(-0.48, -0.26);
    shape.lineTo(-0.65, -0.8);
    shape.closePath();
  } else if (lower.includes('lantern')) {
    // Crisp fallback hanging lantern silhouette
    shape.moveTo(-0.28, 0.85);
    shape.lineTo(0.28, 0.85);
    shape.lineTo(0.42, 0.45);
    shape.lineTo(0.32, -0.55);
    shape.lineTo(0.18, -0.85);
    shape.lineTo(-0.18, -0.85);
    shape.lineTo(-0.32, -0.55);
    shape.lineTo(-0.42, 0.45);
    shape.closePath();
  } else {
    // Crisp diamond-medallion ornament fallback
    shape.moveTo(0, 1.0);
    shape.quadraticCurveTo(0.45, 0.45, 1.0, 0);
    shape.quadraticCurveTo(0.45, -0.45, 0, -1.0);
    shape.quadraticCurveTo(-0.45, -0.45, -1.0, 0);
    shape.quadraticCurveTo(-0.45, 0.45, 0, 1.0);
  }

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
    curveSegments: 14,
  });
  ensureNormalizedPlanarUVs(geometry);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'procedural-fallback-mesh';

  const group = new THREE.Group();
  group.name = `fallback-${hint}`;
  group.add(mesh);

  const bounds = normalizeAndPivotGroup(group, targetHeight, pivotMode);
  return { group, bounds };
}

/**
 * Synchronous SVG text -> unified 2.5D ShadowSilhouetteMaterial mesh group.
 */
export function unifySVGTextSync(
  svgText: string,
  silhouetteMaterial: ShadowSilhouetteMaterial,
  options: UnifyOptions = {}
): UnifiedAssetResult {
  const id = options.id ?? 'svg-asset';
  const plane: PlaneId = options.plane ?? 'L5_HERO';
  const targetHeight = options.targetHeight ?? 2.0;
  const extrudeDepth = options.extrudeDepth ?? 0.06;
  const bevelEnabled = options.bevelEnabled ?? extrudeDepth > 0;
  const pivotMode = options.centerPivot ?? 'bottom-center';
  const flipY = options.flipY ?? true;
  const materialClass = options.materialClass ?? inferMaterialClass(id);
  const material = resolveSilhouetteMaterial(silhouetteMaterial, { ...options, id, materialClass });
  const shouldCastShadow = options.castShadow ?? (plane === 'L5_HERO' || plane === 'L6_NEAR_ARCH');

  const loader = new SVGLoader();
  const parsed = loader.parse(svgText);

  const rootGroup = new THREE.Group();
  rootGroup.name = id;

  const partGroups: Record<string, THREE.Group> = {};
  const generatedMeshes: Array<{ mesh: THREE.Mesh; centerX: number; groupId?: string }> = [];

  for (const pathData of parsed.paths) {
    const style = pathData.userData?.style ?? {};
    const fillAttr = style.fill;
    const strokeAttr = style.stroke;
    const shapes = fillAttr !== 'none' ? SVGLoader.createShapes(pathData) : [];
    const nodeId =
      (pathData.userData?.node as Element | undefined)?.getAttribute?.('id') ?? undefined;

    if (shapes.length > 0) {
      for (const shape of shapes) {
        let geometry: THREE.BufferGeometry;
        if (extrudeDepth > 0) {
          geometry = new THREE.ExtrudeGeometry(shape, {
            depth: extrudeDepth,
            bevelEnabled,
            bevelThickness: extrudeDepth * 0.24,
            bevelSize: extrudeDepth * 0.18,
            bevelSegments: 3,
            curveSegments: 18,
          });
        } else {
          geometry = new THREE.ShapeGeometry(shape, 18);
        }

        if (flipY) {
          geometry.scale(1, -1, 1);
          flipGeometryWinding(geometry);
        }

        geometry.computeBoundingBox();
        const meshCenter = new THREE.Vector3();
        geometry.boundingBox?.getCenter(meshCenter);

        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = nodeId || `svg-shape-${generatedMeshes.length}`;
        generatedMeshes.push({ mesh, centerX: meshCenter.x, groupId: nodeId });
      }
    } else if (strokeAttr && strokeAttr !== 'none') {
      const strokeStyle = {
        ...style,
        strokeWidth: style.strokeWidth || 2,
      };
      for (const subPath of pathData.subPaths) {
        const points = subPath.getPoints();
        if (points.length < 2) continue;
        const strokeGeom = SVGLoader.pointsToStroke(points, strokeStyle);
        if (!strokeGeom || !strokeGeom.getAttribute('position')?.count) continue;
        if (flipY) {
          strokeGeom.scale(1, -1, 1);
          flipGeometryWinding(strokeGeom);
        }
        strokeGeom.computeBoundingBox();
        const meshCenter = new THREE.Vector3();
        strokeGeom.boundingBox?.getCenter(meshCenter);

        const mesh = new THREE.Mesh(strokeGeom, material);
        mesh.name = nodeId || `svg-stroke-${generatedMeshes.length}`;
        generatedMeshes.push({ mesh, centerX: meshCenter.x, groupId: nodeId });
      }
    }
  }

  if (generatedMeshes.length === 0) {
    throw new Error(`SVG "${id}" produced zero renderable shapes`);
  }

  // Compute combined bounding box for unified UV mapping and optional wing/limb grouping.
  const totalBox = new THREE.Box3();
  for (const item of generatedMeshes) {
    item.mesh.geometry.computeBoundingBox();
    if (item.mesh.geometry.boundingBox) {
      totalBox.union(item.mesh.geometry.boundingBox);
    }
  }
  const totalCenter = new THREE.Vector3();
  const totalSize = new THREE.Vector3();
  totalBox.getCenter(totalCenter);
  totalBox.getSize(totalSize);

  for (const item of generatedMeshes) {
    ensureNormalizedPlanarUVs(item.mesh.geometry, totalBox);
  }

  if (options.splitGroups) {
    const band = totalSize.x * 0.14;
    const leftWing = new THREE.Group();
    leftWing.name = 'left-wing';
    const rightWing = new THREE.Group();
    rightWing.name = 'right-wing';
    const body = new THREE.Group();
    body.name = 'body';

    for (const item of generatedMeshes) {
      const dx = item.centerX - totalCenter.x;
      if (generatedMeshes.length > 1 && dx < -band) {
        leftWing.add(item.mesh);
      } else if (generatedMeshes.length > 1 && dx > band) {
        rightWing.add(item.mesh);
      } else {
        body.add(item.mesh);
      }
    }

    if (leftWing.children.length > 0) {
      rootGroup.add(leftWing);
      partGroups['left-wing'] = leftWing;
    }
    if (body.children.length > 0) {
      rootGroup.add(body);
      partGroups.body = body;
    }
    if (rightWing.children.length > 0) {
      rootGroup.add(rightWing);
      partGroups['right-wing'] = rightWing;
    }
    rootGroup.userData.partGroups = partGroups;
  } else {
    const body = new THREE.Group();
    body.name = 'body';
    for (const item of generatedMeshes) {
      body.add(item.mesh);
    }
    rootGroup.add(body);
    partGroups.body = body;
  }

  const bounds = normalizeAndPivotGroup(rootGroup, targetHeight, pivotMode);
  const telemetry = recordTelemetry(id, 'fetched-unified', plane);
  rootGroup.userData.assetTelemetry = telemetry;
  rootGroup.userData.castShadow = shouldCastShadow;
  rootGroup.userData.materialClass = materialClass;
  rootGroup.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.userData.castShadow = shouldCastShadow;
    }
  });

  return {
    group: rootGroup,
    telemetry,
    bounds,
    sourceKind: 'svg',
    partGroups,
  };
}

/**
 * Loads an SVG URL or inline SVG markup and unifies it into crisp 2.5D shadow-theater
 * meshes driven by ShadowSilhouetteMaterial. Falls back cleanly to a procedural silhouette
 * only if loading or parsing fails at runtime.
 */
export async function unifySVG(
  svgUrlOrText: string,
  silhouetteMaterial: ShadowSilhouetteMaterial,
  options: UnifyOptions = {}
): Promise<UnifiedAssetResult> {
  const id = options.id ?? (svgUrlOrText.trim().startsWith('<') ? 'inline-svg' : svgUrlOrText);
  const plane: PlaneId = options.plane ?? 'L5_HERO';
  const targetHeight = options.targetHeight ?? 2.0;
  const pivotMode = options.centerPivot ?? 'bottom-center';

  try {
    let svgText = svgUrlOrText;
    if (!svgUrlOrText.trim().startsWith('<')) {
      const response = await fetch(svgUrlOrText);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} fetching SVG "${svgUrlOrText}"`);
      }
      svgText = await response.text();
      if (!svgText.includes('<svg')) {
        throw new Error(`Response from "${svgUrlOrText}" is not valid SVG markup`);
      }
    }
    return unifySVGTextSync(svgText, silhouetteMaterial, { ...options, id, plane });
  } catch (err) {
    console.warn(`[unifySVG] Falling back to procedural silhouette for "${id}":`, err);
    const mat = resolveSilhouetteMaterial(silhouetteMaterial, options);
    const fallback = createProceduralFallbackMesh(id, mat, targetHeight, pivotMode);
    const telemetry = recordTelemetry(id, 'procedural-fallback', plane);
    fallback.group.userData.assetTelemetry = telemetry;
    return {
      group: fallback.group,
      telemetry,
      bounds: fallback.bounds,
      sourceKind: 'svg',
      partGroups: { body: fallback.group },
    };
  }
}

function disposeOriginalPbrMaterial(mat: THREE.Material): void {
  const rec = mat as unknown as Record<string, unknown>;
  const textureKeys = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'aoMap',
    'emissiveMap',
    'alphaMap',
    'bumpMap',
    'displacementMap',
    'envMap',
    'lightMap',
    'specularMap',
  ];
  for (const key of textureKeys) {
    const tex = rec[key];
    if (tex && tex instanceof THREE.Texture) {
      tex.dispose();
    }
  }
  mat.dispose();
}

/**
 * Loads a GLB/GLTF 3D model, strips arbitrary PBR textures and gloss, normalizes
 * scale/bounds/pivot, and converts every mesh to ShadowSilhouetteMaterial so 3D depth
 * catches dramatic horizon rim-glow and local lantern highlights.
 */
export async function unifyGLB(
  glbUrl: string,
  silhouetteMaterial: ShadowSilhouetteMaterial,
  options: UnifyOptions = {}
): Promise<UnifiedAssetResult> {
  const id = options.id ?? glbUrl;
  const plane: PlaneId = options.plane ?? 'L5_HERO';
  const targetHeight = options.targetHeight ?? 2.0;
  const pivotMode = options.centerPivot ?? 'bottom-center';
  const defaultClass = options.materialClass ?? inferMaterialClass(id);
  const shouldCastShadow = options.castShadow ?? (plane === 'L5_HERO' || plane === 'L6_NEAR_ARCH');

  const unifiedMat = resolveSilhouetteMaterial(
    silhouetteMaterial,
    { ...options, id, plane, materialClass: defaultClass },
    true
  );
  const woodMat =
    defaultClass === 'carved-wood'
      ? unifiedMat
      : resolveSilhouetteMaterial(
          silhouetteMaterial,
          { ...options, id, plane, materialClass: 'carved-wood' },
          true
        );
  const metalMat =
    defaultClass === 'hammered-metal'
      ? unifiedMat
      : resolveSilhouetteMaterial(
          silhouetteMaterial,
          { ...options, id, plane, materialClass: 'hammered-metal' },
          true
        );
  const stoneMat =
    defaultClass === 'stone-strata'
      ? unifiedMat
      : resolveSilhouetteMaterial(
          silhouetteMaterial,
          { ...options, id, plane, materialClass: 'stone-strata' },
          true
        );
  const lampMat = resolveSilhouetteMaterial(
    silhouetteMaterial,
    {
      ...options,
      id,
      plane,
      materialClass: 'velvet-paper',
      rimBoost: 0.12,
      emissiveColor: options.emissiveColor ?? '#ffbe5c',
      emissiveIntensity: options.emissiveIntensity ?? 1.45,
    },
    true
  );

  try {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(glbUrl);

    const rootGroup = new THREE.Group();
    rootGroup.name = id;

    const sceneRoot = gltf.scene;
    let meshCount = 0;

    sceneRoot.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      meshCount++;

      const origMats = Array.isArray(child.material) ? child.material : [child.material];
      const tagText = `${child.name} ${origMats.map((m) => m?.name ?? '').join(' ')}`.toLowerCase();
      const isGlassPane = /(glass|pane|window|lens|crystal)/.test(tagText);
      const isEmissiveCore = /(lamp|flame|bulb|candle|wick|ember|glow|fire)/.test(tagText);

      // Strip arbitrary PBR materials & textures cleanly.
      for (const m of origMats) {
        if (m) disposeOriginalPbrMaterial(m);
      }

      if (isGlassPane) {
        // Hide opaque glass sheets so openwork ironwork silhouettes let backlit arches shine through.
        child.visible = false;
        child.material = unifiedMat;
        return;
      }

      const geom = child.geometry;
      if (geom instanceof THREE.BufferGeometry) {
        if (!geom.getAttribute('normal')) {
          geom.computeVertexNormals();
        }
        if (!geom.getAttribute('uv')) {
          ensureNormalizedPlanarUVs(geom);
        }
      }

      if (isEmissiveCore) {
        child.material = lampMat;
        child.userData.castShadow = false;
      } else if (/(trim|clamp|bolt|metal|brass|iron|blade|chain|connection)/.test(tagText)) {
        child.material = metalMat;
        child.userData.castShadow = shouldCastShadow;
      } else if (/(wood|handle|haft|shaft|plank|timber|body)/.test(tagText) && id.toLowerCase().includes('shield')) {
        child.material = woodMat;
        child.userData.castShadow = shouldCastShadow;
      } else if (/(wood|handle|haft|shaft|plank|timber)/.test(tagText)) {
        child.material = woodMat;
        child.userData.castShadow = shouldCastShadow;
      } else if (/(stone|rock|cliff|masonry)/.test(tagText)) {
        child.material = stoneMat;
        child.userData.castShadow = shouldCastShadow;
      } else {
        child.material = unifiedMat;
        child.userData.castShadow = shouldCastShadow;
      }
      child.castShadow = false;
      child.receiveShadow = false;
    });

    if (meshCount === 0) {
      throw new Error(`GLB "${glbUrl}" contained zero meshes`);
    }

    rootGroup.add(sceneRoot);
    const bounds = normalizeAndPivotGroup(rootGroup, targetHeight, pivotMode);
    const telemetry = recordTelemetry(id, 'fetched-unified', plane);
    rootGroup.userData.assetTelemetry = telemetry;
    rootGroup.userData.castShadow = shouldCastShadow;
    rootGroup.userData.materialClass = defaultClass;

    return {
      group: rootGroup,
      telemetry,
      bounds,
      sourceKind: 'glb',
      partGroups: { body: sceneRoot },
    };
  } catch (err) {
    console.warn(`[unifyGLB] Falling back to procedural silhouette for "${id}":`, err);
    const fallback = createProceduralFallbackMesh(id, unifiedMat, targetHeight, pivotMode);
    const telemetry = recordTelemetry(id, 'procedural-fallback', plane);
    fallback.group.userData.assetTelemetry = telemetry;
    return {
      group: fallback.group,
      telemetry,
      bounds: fallback.bounds,
      sourceKind: 'glb',
      partGroups: { body: fallback.group },
    };
  }
}
