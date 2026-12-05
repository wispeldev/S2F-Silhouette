import * as THREE from 'three';
import {
  DebugMode,
  PLANE15_ORDER,
  PLANE15_PARALLAX,
  PLANE15_Z_DEPTHS,
  PlaneId,
  PlaneId15,
  resolvePlaneId15,
} from './types.ts';
import { TransitionFrame } from '../director/transitions.ts';
import { LightingRig } from './lighting.ts';
import { isShadowSilhouetteMaterial } from '../shaders/silhouette.glsl.ts';

interface PlaneSlot {
  id: PlaneId15;
  index: number;
  baseZ: number;
  parallax: number;
  container: THREE.Group;
  persistentGroup: THREE.Group;
  sceneGroups: Map<string, THREE.Group>;
  diagnosticFrame: THREE.LineLoop;
  cardBounds: THREE.Vector4;
}

const NORMAL_BG = new THREE.Color('#030305');
const EXPLODED_BG = new THREE.Color('#14171f');
const LAYER_DIAGNOSTIC_BG = new THREE.Color('#4a4a50');
const SHADOW_CLEAR_BG = new THREE.Color('#ffffff');
export const CURTAIN_CAMERA_OFFSET = 1.2;

/**
 * Canonical card dimensions at each Z plane for 15-plane exploded diorama inspection.
 */
function getDiagnosticCardSize(
  plane: PlaneId15,
  baseCamZ = 12.5,
  fovDeg = 42,
  aspect = 16 / 9
): [number, number] {
  if (plane === 'P14_THEATER_CURTAINS') {
    const halfH = CURTAIN_CAMERA_OFFSET * Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
    const halfW = halfH * aspect;
    return [halfW * 2.2, halfH * 2.2];
  }
  const z = PLANE15_Z_DEPTHS[plane];
  const dist = Math.max(4.0, baseCamZ - z);
  const halfH = dist * Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
  const halfW = halfH * aspect;
  return [halfW * 1.92, halfH * 1.92];
}

function createDiagnosticBorder(w: number, h: number, colorHex: string): THREE.LineLoop {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const pts = [
    new THREE.Vector3(-hw, -hh, 0),
    new THREE.Vector3(hw, -hh, 0),
    new THREE.Vector3(hw, hh, 0),
    new THREE.Vector3(-hw, hh, 0),
  ];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const loop = new THREE.LineLoop(geo, mat);
  loop.visible = false;
  loop.renderOrder = 999;
  return loop;
}

/**
 * 15-Plane Z-axis cinema stage manager (P00_SKY_DOME .. P14_THEATER_CURTAINS),
 * with seamless legacy L0..L8 mapping for V1 worlds.
 */
export class StageManager {
  public readonly root = new THREE.Group();
  private readonly scene: THREE.Scene;
  private readonly slots = new Map<PlaneId15, PlaneSlot>();
  private debugMode: DebugMode = 'normal';
  private baseCameraReference = new THREE.Vector3(0, 0.25, 12.5);
  private lastDiagnosticAspect = 16 / 9;
  private lastDiagnosticFov = 42;

  private readonly shadowTarget: THREE.WebGLRenderTarget;
  private readonly shadowCamera: THREE.OrthographicCamera;
  private readonly shadowMatrix = new THREE.Matrix4();
  private readonly biasMatrix = new THREE.Matrix4();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root.name = 'ShadowStageRoot';
    this.scene.add(this.root);
    this.scene.background = NORMAL_BG.clone();

    this.shadowTarget = new THREE.WebGLRenderTarget(512, 288, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
    this.shadowCamera = new THREE.OrthographicCamera(-11, 11, 6.5, -6.5, 0.5, 40);

    PLANE15_ORDER.forEach((planeId, index) => {
      const baseZ = PLANE15_Z_DEPTHS[planeId];
      const parallax = PLANE15_PARALLAX[planeId];

      const container = new THREE.Group();
      container.name = `Plane_${planeId}`;
      container.position.set(0, 0, baseZ);

      const persistentGroup = new THREE.Group();
      persistentGroup.name = `${planeId}_persistent`;
      container.add(persistentGroup);

      const [cw, ch] = getDiagnosticCardSize(planeId);
      const cardBounds = new THREE.Vector4(-cw * 0.5, -ch * 0.5, cw * 0.5, ch * 0.5);
      const borderColor = planeId === 'P14_THEATER_CURTAINS' ? '#ffd599' : '#8fa8c8';
      const diagnosticFrame = createDiagnosticBorder(cw, ch, borderColor);
      container.add(diagnosticFrame);

      this.root.add(container);

      this.slots.set(planeId, {
        id: planeId,
        index,
        baseZ,
        parallax,
        container,
        persistentGroup,
        sceneGroups: new Map(),
        diagnosticFrame,
        cardBounds,
      });
    });
  }

  public setBaseCameraReference(pos: THREE.Vector3): void {
    this.baseCameraReference.copy(pos);
  }

  public syncDiagnosticAspect(aspect: number, fovDeg = 42): void {
    const safeAspect = Math.max(0.25, aspect);
    const safeFov = THREE.MathUtils.clamp(fovDeg, 20, 80);
    if (
      Math.abs(safeAspect - this.lastDiagnosticAspect) < 0.01 &&
      Math.abs(safeFov - this.lastDiagnosticFov) < 0.5
    ) {
      return;
    }
    this.lastDiagnosticAspect = safeAspect;
    this.lastDiagnosticFov = safeFov;

    for (const planeId of PLANE15_ORDER) {
      const slot = this.slots.get(planeId)!;
      const [cw, ch] = getDiagnosticCardSize(planeId, this.baseCameraReference.z, safeFov, safeAspect);
      slot.cardBounds.set(-cw * 0.5, -ch * 0.5, cw * 0.5, ch * 0.5);
      const hw = cw * 0.5;
      const hh = ch * 0.5;
      const pts = [
        new THREE.Vector3(-hw, -hh, 0),
        new THREE.Vector3(hw, -hh, 0),
        new THREE.Vector3(hw, hh, 0),
        new THREE.Vector3(-hw, hh, 0),
      ];
      slot.diagnosticFrame.geometry.dispose();
      slot.diagnosticFrame.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    }
  }

  public getPlaneGroup(plane: PlaneId): THREE.Group {
    const p15 = resolvePlaneId15(plane);
    const slot = this.slots.get(p15);
    if (!slot) throw new Error(`Unknown plane id: ${plane}`);
    return slot.persistentGroup;
  }

  public getScenePlaneGroup(sceneId: string, plane: PlaneId): THREE.Group {
    const p15 = resolvePlaneId15(plane);
    const slot = this.slots.get(p15);
    if (!slot) throw new Error(`Unknown plane id: ${plane}`);
    let group = slot.sceneGroups.get(sceneId);
    if (!group) {
      group = new THREE.Group();
      group.name = `${p15}_scene_${sceneId}`;
      slot.container.add(group);
      slot.sceneGroups.set(sceneId, group);
    }
    return group;
  }

  public addToPlane(plane: PlaneId, obj: THREE.Object3D, sceneId?: string): void {
    const target = sceneId ? this.getScenePlaneGroup(sceneId, plane) : this.getPlaneGroup(plane);
    target.add(obj);
  }

  public clearAllScenes(): void {
    for (const slot of this.slots.values()) {
      for (const group of slot.sceneGroups.values()) {
        slot.container.remove(group);
      }
      slot.sceneGroups.clear();
      slot.persistentGroup.clear();
    }
  }

  public setDebugMode(mode: DebugMode): void {
    this.debugMode = mode;
    if (mode === 'normal') {
      this.scene.background = NORMAL_BG.clone();
    } else if (mode === 'exploded') {
      this.scene.background = EXPLODED_BG.clone();
    } else {
      this.scene.background = LAYER_DIAGNOSTIC_BG.clone();
    }
  }

  public getDebugMode(): DebugMode {
    return this.debugMode;
  }

  public isDiagnosticLayerMode(): boolean {
    return this.debugMode.startsWith('layer:');
  }

  /**
   * Renders a lightweight 512x288 offscreen cast-shadow mask from the active torch/firelight
   * direction covering P09_HERO_ACTION actors onto P08_MID_TERRAIN behind surfaces.
   */
  public renderShadowPass(
    renderer: THREE.WebGLRenderer,
    lighting: LightingRig,
    focusPos: THREE.Vector3,
    casterPlane: PlaneId15 = 'P09_HERO_ACTION'
  ): void {
    if (this.debugMode !== 'normal') {
      lighting.setCastShadowState(null, null, false);
      return;
    }

    const primaryLight = lighting.getPrimaryShadowLight();
    if (!primaryLight) {
      lighting.setCastShadowState(null, null, false);
      return;
    }

    const casterZ = PLANE15_Z_DEPTHS[casterPlane];
    const dx = THREE.MathUtils.clamp(primaryLight.position.x - focusPos.x, -7, 7);
    const dy = THREE.MathUtils.clamp(primaryLight.position.y - focusPos.y, -4, 5);
    const throwX = Math.abs(dx) < 1.5
      ? -0.44
      : -Math.sign(dx) * THREE.MathUtils.clamp(0.32 + Math.abs(dx) * 0.055, 0.32, 0.56);
    const throwY = -THREE.MathUtils.clamp(0.12 + Math.max(0, dy) * 0.08, 0.12, 0.34);
    const projDir = new THREE.Vector3(throwX, throwY, -1.0).normalize();

    const targetCenter = new THREE.Vector3(
      focusPos.x + projDir.x * 2.6,
      focusPos.y + 0.35 + projDir.y * 2.0,
      casterZ - 3.0
    );
    this.shadowCamera.position.copy(targetCenter).sub(projDir.clone().multiplyScalar(14.0));
    this.shadowCamera.lookAt(targetCenter);
    this.shadowCamera.updateMatrixWorld();
    this.shadowCamera.updateProjectionMatrix();

    this.shadowMatrix.multiplyMatrices(
      this.shadowCamera.projectionMatrix,
      this.shadowCamera.matrixWorldInverse
    );

    const prevBg = this.scene.background;
    const prevTarget = renderer.getRenderTarget();
    const prevVis = new Map<THREE.Object3D, boolean>();
    const saveVis = (obj: THREE.Object3D) => {
      if (!prevVis.has(obj)) prevVis.set(obj, obj.visible);
    };
    const modifiedMaterials: Array<{ mat: THREE.ShaderMaterial; prevPass: number }> = [];

    for (const planeId of PLANE15_ORDER) {
      const slot = this.slots.get(planeId)!;
      saveVis(slot.container);
      const isCasterPlane = planeId === casterPlane;
      slot.container.visible = isCasterPlane && slot.container.visible;
      if (isCasterPlane && slot.container.visible) {
        slot.container.traverse((obj) => {
          if (obj === slot.container || obj === slot.diagnosticFrame) return;
          const mesh = obj as THREE.Mesh;
          if ((obj as THREE.Points).isPoints || obj.userData?.castShadow === false) {
            saveVis(obj);
            obj.visible = false;
            return;
          }
          if (mesh.material) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              if (isShadowSilhouetteMaterial(m)) {
                modifiedMaterials.push({
                  mat: m,
                  prevPass: m.uniforms.uShadowMaskPass.value,
                });
                m.uniforms.uShadowMaskPass.value = 1.0;
              } else if ((m as THREE.ShaderMaterial).isShaderMaterial) {
                saveVis(obj);
                obj.visible = false;
              }
            }
          }
        });
      }
    }

    this.scene.background = SHADOW_CLEAR_BG;
    renderer.setRenderTarget(this.shadowTarget);
    renderer.clear();
    renderer.render(this.scene, this.shadowCamera);
    renderer.setRenderTarget(prevTarget);
    this.scene.background = prevBg;

    for (const entry of modifiedMaterials) {
      entry.mat.uniforms.uShadowMaskPass.value = entry.prevPass;
    }
    for (const [obj, vis] of prevVis.entries()) {
      obj.visible = vis;
    }

    this.biasMatrix.copy(this.shadowMatrix);
    lighting.setCastShadowState(this.shadowTarget.texture, this.biasMatrix, true);
  }

  public updateFrame(params: {
    time: number;
    camera: THREE.PerspectiveCamera;
    baseCameraPos: THREE.Vector3;
    baseLookAt: THREE.Vector3;
    baseFov: number;
    baseRoll?: number;
    baseFocusZ?: number | null;
    zCorridorParting?: boolean;
    shadowCasterPlane?: PlaneId15;
    shadowReceiverPlanes?: PlaneId15[];
    aspect: number;
    activeSceneId: string;
    incomingSceneId: string | null;
    transition: TransitionFrame | null;
    lighting: LightingRig;
    renderer?: THREE.WebGLRenderer;
  }): void {
    const {
      time,
      camera,
      baseCameraPos,
      baseLookAt,
      baseFov,
      baseRoll = 0,
      baseFocusZ = null,
      zCorridorParting = false,
      shadowCasterPlane = 'P09_HERO_ACTION',
      shadowReceiverPlanes,
      aspect,
      activeSceneId,
      incomingSceneId,
      transition,
      lighting,
      renderer,
    } = params;

    lighting.setAspect(aspect);
    lighting.setShadowReceiverPlanes(shadowReceiverPlanes);
    this.syncDiagnosticAspect(aspect, baseFov);

    const isExploded = this.debugMode === 'exploded';
    const layerPrefix = 'layer:';
    const isolatedLayerIdx = this.debugMode.startsWith(layerPrefix)
      ? Number(this.debugMode.slice(layerPrefix.length))
      : -1;

    if (isExploded) {
      const pivotX = baseCameraPos.x;
      const pivotZ = -31.0;
      const radius = 82.0;
      const azimuth = THREE.MathUtils.degToRad(38);
      const elevation = THREE.MathUtils.degToRad(11.0);
      const cx = pivotX + Math.sin(azimuth) * Math.cos(elevation) * radius;
      const cy = Math.sin(elevation) * radius + 0.6;
      const cz = pivotZ + Math.cos(azimuth) * Math.cos(elevation) * radius;

      camera.position.set(cx, cy, cz);
      camera.fov = 38;
      camera.aspect = aspect;
      camera.lookAt(pivotX - 1.5, 0.0, pivotZ + 2.5);
      camera.updateProjectionMatrix();
    } else if (isolatedLayerIdx >= 0) {
      camera.position.copy(baseCameraPos);
      camera.fov = baseFov;
      camera.aspect = aspect;
      camera.lookAt(baseLookAt);
      camera.updateProjectionMatrix();
    } else {
      const zPush = transition ? transition.cameraZPush : 0;
      const xShift = transition ? transition.cameraXShift : 0;
      const fovDelta = transition ? transition.cameraFovDelta : 0;

      camera.position.set(
        baseCameraPos.x + xShift,
        baseCameraPos.y,
        baseCameraPos.z + zPush
      );
      camera.fov = baseFov + fovDelta;
      camera.aspect = aspect;
      camera.lookAt(baseLookAt.x + xShift * 0.65, baseLookAt.y, baseLookAt.z);
      if (Math.abs(baseRoll) > 1e-5) {
        camera.rotateZ(baseRoll);
      }
      camera.updateProjectionMatrix();
    }

    lighting.setSkyScrollX(camera.position.x);
    lighting.setCameraDepthState(isExploded ? 12.5 : camera.position.z, isExploded ? null : baseFocusZ);

    const camDeltaX = camera.position.x - this.baseCameraReference.x;
    const camDeltaY = camera.position.y - this.baseCameraReference.y;
    const transitionActive = Boolean(transition && transition.active && incomingSceneId);
    const clipCenterX = isExploded ? baseCameraPos.x : 0;

    const fovExpandY =
      Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) /
      Math.tan(THREE.MathUtils.degToRad(21));
    const aspectExpandY =
      aspect < 16 / 9
        ? Math.max(1.0, fovExpandY * 1.16, aspect < 0.85 ? 1.56 : 1.28)
        : Math.max(1.0, fovExpandY);
    lighting.setSkyQuadAspect(isExploded ? 16 / 9 : (16 / 9) / aspectExpandY);

    for (const planeId of PLANE15_ORDER) {
      const slot = this.slots.get(planeId)!;
      const visibleInDebug = isolatedLayerIdx < 0 || slot.index === isolatedLayerIdx;
      slot.container.visible = visibleInDebug;
      slot.diagnosticFrame.visible = isExploded;

      if (!visibleInDebug) continue;

      if (isExploded) {
        slot.container.position.set(clipCenterX, 0, slot.baseZ);
        slot.container.quaternion.identity();
        slot.container.scale.setScalar(1);
        slot.diagnosticFrame.position.set(0, 0, 0);
      } else if (planeId === 'P14_THEATER_CURTAINS') {
        const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        slot.container.position.copy(camera.position).addScaledVector(camForward, CURTAIN_CAMERA_OFFSET);
        slot.container.quaternion.copy(camera.quaternion);

        const usesDynamicAperture = slot.persistentGroup.children.some(
          (child) => Boolean(child.userData?.dynamicCurtainAperture)
        );
        if (usesDynamicAperture) {
          const refFov = Math.max(10, baseFov);
          const deltaFovScale =
            Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) /
            Math.tan(THREE.MathUtils.degToRad(refFov * 0.5));
          slot.container.scale.setScalar(deltaFovScale);
        } else {
          const aspectScaleX = Math.max(0.25, aspect / (16 / 9));
          slot.container.scale.set(aspectScaleX * fovExpandY, fovExpandY, 1);
        }
      } else if (planeId === 'P00_SKY_DOME') {
        slot.container.position.set(
          camera.position.x,
          camera.position.y * 0.65,
          camera.position.z - 84.5
        );
        slot.container.scale.set(1, aspectExpandY, 1);
      } else {
        const distToCam = camera.position.z - slot.baseZ;
        if (distToCam < 0.55) {
          slot.container.visible = false;
          continue;
        }
        const parallaxOffset = (1.0 - slot.parallax) * 0.16;
        const partFactor =
          zCorridorParting && slot.index >= 7 && slot.index <= 13 && distToCam < 4.8
            ? 1.0 - THREE.MathUtils.smoothstep(distToCam, 0.9, 4.8)
            : 0.0;
        slot.container.position.set(
          camDeltaX * parallaxOffset,
          camDeltaY * parallaxOffset * 0.5,
          slot.baseZ
        );
        const isMistPlane =
          planeId === 'P03_FAR_MIST' ||
          planeId === 'P06_MID_MIST_GODRAYS' ||
          planeId === 'P11_NEAR_MIST_SMOKE';
        slot.container.scale.set(
          1 + partFactor * 0.24,
          isMistPlane ? aspectExpandY : 1 + partFactor * 0.06,
          1
        );
      }

      const clipBounds = isExploded
        ? new THREE.Vector4(
            slot.cardBounds.x + clipCenterX,
            slot.cardBounds.y,
            slot.cardBounds.z + clipCenterX,
            slot.cardBounds.w
          )
        : null;

      const pt = transitionActive && transition ? transition.planeTransforms[planeId] : null;
      const distFade =
        !isExploded && planeId !== 'P00_SKY_DOME' && planeId !== 'P14_THEATER_CURTAINS'
          ? THREE.MathUtils.smoothstep(camera.position.z - slot.baseZ, 0.75, 2.6)
          : 1.0;

      slot.persistentGroup.position.set(0, 0, 0);
      slot.persistentGroup.scale.setScalar(1);
      lighting.syncPlaneObject(slot.persistentGroup, planeId, time, distFade, clipBounds);

      for (const [sceneId, group] of slot.sceneGroups.entries()) {
        if (transitionActive && pt && incomingSceneId && !isExploded) {
          if (sceneId === activeSceneId) {
            const effOp = pt.outOpacity * distFade;
            group.visible = effOp > 0.005;
            group.position.set(pt.outX, pt.outY, pt.outZ);
            group.scale.setScalar(pt.outScale);
            if (group.visible) {
              lighting.syncPlaneObject(group, planeId, time, effOp, null);
            }
          } else if (sceneId === incomingSceneId) {
            const effOp = pt.inOpacity * distFade;
            group.visible = effOp > 0.005;
            group.position.set(pt.inX, pt.inY, pt.inZ);
            group.scale.setScalar(pt.inScale);
            if (group.visible) {
              lighting.syncPlaneObject(group, planeId, time, effOp, null);
            }
          } else {
            group.visible = false;
          }
        } else {
          const isCurrent = sceneId === activeSceneId || sceneId === 'continuous';
          group.visible = isCurrent;
          group.position.set(0, 0, 0);
          group.scale.setScalar(1);
          if (isCurrent) {
            lighting.syncPlaneObject(group, planeId, time, distFade, clipBounds);
          }
        }
      }
    }

    if (renderer && this.debugMode === 'normal') {
      this.renderShadowPass(renderer, lighting, baseLookAt, shadowCasterPlane);
      const receivers = shadowReceiverPlanes && shadowReceiverPlanes.length > 0
        ? shadowReceiverPlanes
        : (['P06_MID_MIST_GODRAYS', 'P08_MID_TERRAIN'] as const);
      for (const recPlane of receivers) {
        const recSlot = this.slots.get(recPlane);
        if (!recSlot || !recSlot.container.visible) continue;
        const recFade = THREE.MathUtils.smoothstep(camera.position.z - recSlot.baseZ, 0.75, 2.6);
        lighting.syncPlaneObject(recSlot.persistentGroup, recPlane, time, recFade, null);
        for (const group of recSlot.sceneGroups.values()) {
          if (group.visible) {
            lighting.syncPlaneObject(group, recPlane, time, recFade, null);
          }
        }
      }
    }
  }

  public getPlanePopulations(): Record<PlaneId15, number> {
    const counts = {} as Record<PlaneId15, number>;
    for (const planeId of PLANE15_ORDER) {
      const slot = this.slots.get(planeId)!;
      let count = 0;
      const countVisible = (group: THREE.Object3D) => {
        if (!group.visible) return;
        group.traverse((obj) => {
          if (!obj.visible) return;
          if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
            count++;
          }
        });
      };
      countVisible(slot.persistentGroup);
      for (const sg of slot.sceneGroups.values()) {
        countVisible(sg);
      }
      counts[planeId] = count;
    }
    return counts;
  }

  public dispose(): void {
    this.shadowTarget.dispose();
  }
}
