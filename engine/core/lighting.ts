import * as THREE from 'three';
import {
  LocalLightSpec,
  MistSpec,
  PLANE15_Z_DEPTHS,
  PlaneId,
  PlaneId15,
  SkyMoodSpec,
  resolvePlaneId15,
} from './types.ts';
import {
  MAX_LOCAL_LIGHTS,
  isShadowSilhouetteMaterial,
} from '../shaders/silhouette.glsl.ts';
import {
  isBacklitSkyMaterial,
  updateSkyMaterial,
} from '../shaders/sky.glsl.ts';
import {
  isCometArrowMaterial,
  isGodRayMaterial,
  isSmokePlumeMaterial,
  isStarburstImpactMaterial,
  isTorchConeMaterial,
  isVolumetricMistMaterial,
  updateGodRayFromSpec,
  updateMistFromSpec,
} from '../shaders/mist.glsl.ts';

const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _cOut = new THREE.Color();
const _curtainWarm = new THREE.Color('#c8824c');

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function mixColorHex(hexA: string, hexB: string, t: number): string {
  _cA.set(hexA);
  _cB.set(hexB);
  _cOut.copy(_cA).lerp(_cB, clamp01(t));
  return `#${_cOut.getHexString()}`;
}

export function mixSkyMood(from: SkyMoodSpec, to: SkyMoodSpec, t: number): SkyMoodSpec {
  const k = clamp01(t);
  return {
    zenithColor: mixColorHex(from.zenithColor, to.zenithColor, k),
    midColor: mixColorHex(from.midColor, to.midColor, k),
    horizonColor: mixColorHex(from.horizonColor, to.horizonColor, k),
    sunGlowColor: mixColorHex(from.sunGlowColor, to.sunGlowColor, k),
    hazeColor: mixColorHex(from.hazeColor, to.hazeColor, k),
    sunPosition: [
      lerp(from.sunPosition[0], to.sunPosition[0], k),
      lerp(from.sunPosition[1], to.sunPosition[1], k),
    ],
    sunRadius: lerp(from.sunRadius, to.sunRadius, k),
    sunIntensity: lerp(from.sunIntensity, to.sunIntensity, k),
    eclipseRing: lerp(from.eclipseRing ?? 0, to.eclipseRing ?? 0, k),
    starDensity: lerp(from.starDensity ?? 0.45, to.starDensity ?? 0.45, k),
    cloudOpacity: lerp(from.cloudOpacity ?? 0.3, to.cloudOpacity ?? 0.3, k),
    fogDensity: lerp(from.fogDensity ?? 1.0, to.fogDensity ?? 1.0, k),
    planetRing: lerp(from.planetRing ?? 0.0, to.planetRing ?? 0.0, k),
    nebulaIntensity: lerp(from.nebulaIntensity ?? 0.0, to.nebulaIntensity ?? 0.0, k),
    nebulaColor: mixColorHex(
      from.nebulaColor ?? from.midColor,
      to.nebulaColor ?? to.midColor,
      k
    ),
  };
}

export function mixMistSpec(from: MistSpec, to: MistSpec, t: number): MistSpec {
  const k = clamp01(t);
  return {
    color: mixColorHex(from.color, to.color, k),
    secondaryColor: mixColorHex(
      from.secondaryColor ?? from.color,
      to.secondaryColor ?? to.color,
      k
    ),
    opacity: lerp(from.opacity, to.opacity, k),
    speed: lerp(from.speed, to.speed, k),
    scale: lerp(from.scale, to.scale, k),
    heightFade: lerp(from.heightFade ?? 0.72, to.heightFade ?? 0.72, k),
    godRayIntensity: lerp(from.godRayIntensity ?? 0.24, to.godRayIntensity ?? 0.24, k),
    godRayAngle: lerp(from.godRayAngle ?? -0.46, to.godRayAngle ?? -0.46, k),
    godRayColor: mixColorHex(
      from.godRayColor ?? from.color,
      to.godRayColor ?? to.color,
      k
    ),
  };
}

export function mixLocalLights(
  from: LocalLightSpec[],
  to: LocalLightSpec[],
  t: number
): LocalLightSpec[] {
  const k = clamp01(t);
  if (k <= 0.0001) return from.slice(0, MAX_LOCAL_LIGHTS);
  if (k >= 0.9999) return to.slice(0, MAX_LOCAL_LIGHTS);

  const result: LocalLightSpec[] = [];
  const usedTo = new Set<string>();

  for (const a of from) {
    const match = to.find((b) => b.id === a.id);
    if (match) {
      usedTo.add(match.id);
      result.push({
        id: a.id,
        position: [
          lerp(a.position[0], match.position[0], k),
          lerp(a.position[1], match.position[1], k),
          lerp(a.position[2], match.position[2], k),
        ],
        color: mixColorHex(a.color, match.color, k),
        intensity: lerp(a.intensity, match.intensity, k),
        radius: lerp(a.radius, match.radius, k),
        flickerAmp: lerp(a.flickerAmp ?? 0, match.flickerAmp ?? 0, k),
        flickerFreq: lerp(a.flickerFreq ?? 4.0, match.flickerFreq ?? 4.0, k),
        spotDir: match.spotDir ?? a.spotDir,
        spotAngle:
          a.spotAngle !== undefined && match.spotAngle !== undefined
            ? lerp(a.spotAngle, match.spotAngle, k)
            : match.spotAngle ?? a.spotAngle,
        spotSoftness:
          a.spotSoftness !== undefined && match.spotSoftness !== undefined
            ? lerp(a.spotSoftness, match.spotSoftness, k)
            : match.spotSoftness ?? a.spotSoftness,
        castsShadow: match.castsShadow ?? a.castsShadow,
      });
    } else {
      result.push({
        ...a,
        intensity: a.intensity * (1 - k),
      });
    }
  }

  for (const b of to) {
    if (usedTo.has(b.id)) continue;
    result.push({
      ...b,
      intensity: b.intensity * k,
    });
  }

  result.sort((x, y) => y.intensity - x.intensity);
  return result.slice(0, MAX_LOCAL_LIGHTS);
}

/**
 * Canonical Z-haze weight across all 15 cinema planes (P00..P14) so far peaks,
 * burning watchtowers, mid ridges, and foreground silhouettes separate organically.
 */
const DEFAULT_PLANE15_HAZE: Record<PlaneId15, number> = {
  P00_SKY_DOME: 0.0,
  P01_FAR_PEAKS_A: 0.72,
  P02_FAR_PEAKS_B: 0.56,
  P03_FAR_MIST: 0.0,
  P04_DISTANT_FORTRESS: 0.44,
  P05_MID_FAR_PEAKS: 0.31,
  P06_MID_MIST_GODRAYS: 0.0,
  P07_REAR_ACTION: 0.16,
  P08_MID_TERRAIN: 0.09,
  P09_HERO_ACTION: 0.02,
  P10_PROJECTILES_FX: 0.0,
  P11_NEAR_MIST_SMOKE: 0.0,
  P12_FORE_ROCKS_ROOTS: 0.008,
  P13_FORE_TREES_CANOPY: 0.0,
  P14_THEATER_CURTAINS: 0.0,
};

export function getPlaneHazeAmount(plane: PlaneId, fogDensity = 1.0): number {
  const p15 = resolvePlaneId15(plane);
  return clamp01(DEFAULT_PLANE15_HAZE[p15] * fogDensity);
}

export interface EvaluatedLightSlot {
  id: string;
  position: THREE.Vector3;
  color: THREE.Color;
  radius: number;
  intensity: number;
  spotDir: THREE.Vector3;
  spotAngle: number;
  spotSoftness: number;
  castsShadow: boolean;
}

/**
 * Manages active SkyMoodSpec, MistSpec, up to 6 dynamic LocalLightSpec instances,
 * P09->P08 cast shadow state, and continuous sky scroll across all 15 planes.
 */
export class LightingRig {
  private skyMood: SkyMoodSpec;
  private mistSpec: MistSpec;
  private localLights: LocalLightSpec[] = [];
  private evaluatedLights: EvaluatedLightSlot[];
  private sunDir = new THREE.Vector3(0, 0.25, -1).normalize();
  private registeredMaterials = new Set<THREE.Material>();
  private aspect = 16 / 9;
  private skyQuadAspect: number | null = null;
  private skyScrollX = 0;
  private castShadowMap: THREE.Texture | null = null;
  private shadowMatrix = new THREE.Matrix4();
  private hasCastShadows = false;
  private cameraZ = 12.5;
  private focusZ: number | null = null;
  private shadowReceiverSet = new Set<PlaneId15>(['P06_MID_MIST_GODRAYS', 'P08_MID_TERRAIN']);

  constructor(initialSky?: SkyMoodSpec, initialMist?: MistSpec) {
    this.skyMood = initialSky ?? {
      zenithColor: '#0b142b',
      midColor: '#283659',
      horizonColor: '#e09e58',
      sunGlowColor: '#ffd996',
      hazeColor: '#a6826c',
      sunPosition: [0.5, 0.24],
      sunRadius: 0.16,
      sunIntensity: 1.1,
      eclipseRing: 0.0,
      starDensity: 0.65,
      cloudOpacity: 0.32,
      fogDensity: 1.0,
    };

    this.mistSpec = initialMist ?? {
      color: '#d9aa73',
      secondaryColor: '#556580',
      opacity: 0.45,
      speed: 0.14,
      scale: 2.3,
      heightFade: 0.72,
      godRayIntensity: 0.28,
      godRayAngle: -0.46,
      godRayColor: '#ffdca0',
    };

    this.evaluatedLights = Array.from({ length: MAX_LOCAL_LIGHTS }, () => ({
      id: '',
      position: new THREE.Vector3(),
      color: new THREE.Color('#ffbe5c'),
      radius: 0,
      intensity: 0,
      spotDir: new THREE.Vector3(0, -1, 0),
      spotAngle: Math.PI,
      spotSoftness: 0.4,
      castsShadow: false,
    }));
  }

  public setAspect(aspect: number): void {
    this.aspect = Math.max(0.25, aspect);
  }

  public setSkyQuadAspect(aspect: number | null): void {
    this.skyQuadAspect = aspect !== null ? Math.max(0.25, aspect) : null;
  }

  public setSkyScrollX(scrollX: number): void {
    this.skyScrollX = scrollX;
  }

  public setCameraDepthState(cameraZ: number, focusZ: number | null = null): void {
    this.cameraZ = cameraZ;
    this.focusZ = focusZ;
  }

  public setShadowReceiverPlanes(planes?: PlaneId15[]): void {
    this.shadowReceiverSet.clear();
    if (!planes || planes.length === 0) {
      this.shadowReceiverSet.add('P06_MID_MIST_GODRAYS');
      this.shadowReceiverSet.add('P08_MID_TERRAIN');
      return;
    }
    for (const p of planes) {
      this.shadowReceiverSet.add(p);
    }
  }

  public setCastShadowState(
    texture: THREE.Texture | null,
    matrix: THREE.Matrix4 | null,
    enabled: boolean
  ): void {
    this.castShadowMap = texture;
    if (matrix) {
      this.shadowMatrix.copy(matrix);
    }
    this.hasCastShadows = enabled && Boolean(texture);
  }

  public registerMaterial(material: THREE.Material): void {
    this.registeredMaterials.add(material);
  }

  public unregisterMaterial(material: THREE.Material): void {
    this.registeredMaterials.delete(material);
  }

  public getSkyMood(): SkyMoodSpec {
    return this.skyMood;
  }

  public getMistSpec(): MistSpec {
    return this.mistSpec;
  }

  public getActiveLightCount(): number {
    return this.evaluatedLights.filter((l) => l.intensity > 0.005 && l.radius > 0.01).length;
  }

  public getPrimaryShadowLight(): EvaluatedLightSlot | null {
    let best: EvaluatedLightSlot | null = null;
    for (const slot of this.evaluatedLights) {
      if (slot.intensity <= 0.01 || slot.radius <= 0.1) continue;
      if (slot.castsShadow) return slot;
      if (!best || slot.intensity > best.intensity) {
        best = slot;
      }
    }
    return best;
  }

  public setMoodState(
    time: number,
    skyFrom: SkyMoodSpec,
    mistFrom: MistSpec,
    lightsFrom: LocalLightSpec[],
    skyTo?: SkyMoodSpec | null,
    mistTo?: MistSpec | null,
    lightsTo?: LocalLightSpec[] | null,
    mixFactor = 0,
    extraLights: LocalLightSpec[] = []
  ): void {
    if (skyTo && mixFactor > 0.0001) {
      this.skyMood = mixSkyMood(skyFrom, skyTo, mixFactor);
    } else {
      this.skyMood = skyFrom;
    }

    if (mistTo && mixFactor > 0.0001) {
      this.mistSpec = mixMistSpec(mistFrom, mistTo, mixFactor);
    } else {
      this.mistSpec = mistFrom;
    }

    const baseLights =
      lightsTo && mixFactor > 0.0001
        ? mixLocalLights(lightsFrom, lightsTo, mixFactor)
        : lightsFrom;

    const merged: LocalLightSpec[] = [...extraLights, ...baseLights];
    const deduped: LocalLightSpec[] = [];
    const seen = new Set<string>();
    for (const light of merged) {
      if (seen.has(light.id)) continue;
      seen.add(light.id);
      deduped.push(light);
      if (deduped.length >= MAX_LOCAL_LIGHTS) break;
    }
    this.localLights = deduped;

    const sx = (this.skyMood.sunPosition[0] - 0.5) * 2.0;
    const sy = (this.skyMood.sunPosition[1] - 0.25) * 1.4 + 0.18;
    this.sunDir.set(sx, sy, -1.0).normalize();

    for (let i = 0; i < MAX_LOCAL_LIGHTS; i++) {
      const slot = this.evaluatedLights[i];
      const spec = this.localLights[i];
      if (!spec) {
        slot.id = '';
        slot.radius = 0;
        slot.intensity = 0;
        slot.castsShadow = false;
        continue;
      }
      const amp = spec.flickerAmp ?? 0.06;
      const freq = spec.flickerFreq ?? 4.2;
      const flicker =
        1.0 +
        amp *
          (Math.sin(time * freq + i * 2.3) * 0.65 +
            Math.cos(time * freq * 1.73 + i * 4.1) * 0.35);

      slot.id = spec.id;
      slot.position.set(spec.position[0], spec.position[1], spec.position[2]);
      slot.color.set(spec.color);
      slot.radius = spec.radius;
      slot.intensity = Math.max(0, spec.intensity * flicker);
      if (spec.spotDir) {
        slot.spotDir.set(spec.spotDir[0], spec.spotDir[1], spec.spotDir[2]).normalize();
      } else {
        slot.spotDir.set(0, -1, 0);
      }
      slot.spotAngle = spec.spotAngle ?? Math.PI;
      slot.spotSoftness = spec.spotSoftness ?? 0.42;
      slot.castsShadow = Boolean(spec.castsShadow);
    }
  }

  public syncRegistered(time: number, planeOpacity = 1.0): void {
    for (const mat of this.registeredMaterials) {
      this.syncMaterial(mat, time, 'P09_HERO_ACTION', planeOpacity, null);
    }
  }

  public syncPlaneObject(
    obj: THREE.Object3D,
    plane: PlaneId,
    time: number,
    opacity = 1.0,
    cardClipBounds: THREE.Vector4 | null = null
  ): void {
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        this.syncMaterial(mat, time, plane, opacity, cardClipBounds);
      }
    });
  }

  public syncMaterial(
    mat: THREE.Material,
    time: number,
    plane: PlaneId,
    opacity = 1.0,
    cardClipBounds: THREE.Vector4 | null = null
  ): void {
    const p15 = resolvePlaneId15(plane);

    if (isShadowSilhouetteMaterial(mat)) {
      const u = mat.uniforms;
      u.uTime.value = time;
      u.uHazeColor.value.set(this.skyMood.hazeColor);
      // Cool twilight slate-indigo atmospheric lift at high mountain elevations
      _cA.set(this.skyMood.zenithColor);
      _cB.set(this.skyMood.midColor);
      u.uHazeTopColor.value.copy(_cA).lerp(_cB, 0.72);
      const basePlaneHaze = getPlaneHazeAmount(p15, this.skyMood.fogDensity ?? 1.0);
      const planeWorldZ = PLANE15_Z_DEPTHS[p15];
      const defaultDist = Math.max(2.0, 12.5 - planeWorldZ);
      const curDist = Math.max(0.0, this.cameraZ - planeWorldZ);
      const distScale = THREE.MathUtils.clamp(curDist / defaultDist, 0.08, 1.35);
      const dynamicPlaneHaze = clamp01(basePlaneHaze * distScale);
      const overrideHaze = mat.userData.hazeOverride as number | undefined;
      u.uHazeAmount.value =
        overrideHaze !== undefined ? overrideHaze : Math.max(dynamicPlaneHaze, mat.userData.baseHazeAmount * distScale);
      u.uFocusBlur.value =
        this.focusZ !== null
          ? THREE.MathUtils.clamp((Math.abs(planeWorldZ - this.focusZ) - 6.0) / 36.0, 0.0, 1.0)
          : 0.0;

      if (p15 === 'P14_THEATER_CURTAINS') {
        // Draped burgundy-velvet theater curtains: subtle warm inner stage light catching folds
        u.uBacklightColor.value.copy(_curtainWarm).lerp(_cA.set(this.skyMood.sunGlowColor), 0.25);
        u.uBacklightIntensity.value = 0.22;
        u.uReliefStrength.value = Math.min(u.uReliefStrength.value, 0.48);
        u.uSunDir.value.set(0.0, 0.35, 0.85).normalize();
      } else {
        u.uBacklightColor.value.set(this.skyMood.sunGlowColor);
        u.uBacklightIntensity.value = 0.36 + this.skyMood.sunIntensity * 0.24;
        u.uSunDir.value.copy(this.sunDir);
      }

      for (let i = 0; i < MAX_LOCAL_LIGHTS; i++) {
        const slot = this.evaluatedLights[i];
        u.uLocalLights.value[i].copy(slot.position);
        u.uLocalLightColors.value[i].copy(slot.color);
        u.uLocalLightRadii.value[i] = slot.radius;
        u.uLocalLightIntensities.value[i] = slot.intensity;
        u.uLocalLightSpotDirs.value[i].copy(slot.spotDir);
        u.uLocalLightSpotAngles.value[i] = slot.spotAngle;
        u.uLocalLightSpotSoftness.value[i] = slot.spotSoftness;
      }

      const wantsShadow =
        mat.userData.receiveCastShadowOverride !== undefined
          ? Boolean(mat.userData.receiveCastShadowOverride)
          : this.shadowReceiverSet.has(p15);
      u.uReceiveCastShadow.value = this.hasCastShadows && wantsShadow ? 1.0 : 0.0;
      u.uCastShadowMap.value = this.castShadowMap;
      u.uShadowMatrix.value.copy(this.shadowMatrix);

      u.uOpacity.value = opacity;
      u.uCardClipEnabled.value = cardClipBounds ? 1.0 : 0.0;
      if (cardClipBounds) {
        u.uCardClipBounds.value.copy(cardClipBounds);
      }

      const fading = opacity < 0.995;
      mat.transparent = fading || mat.userData.baseTransparent;
      mat.depthWrite = fading ? false : mat.userData.baseDepthWrite;
      return;
    }

    if (isBacklitSkyMaterial(mat)) {
      updateSkyMaterial(
        mat,
        this.skyMood,
        time,
        opacity,
        this.skyQuadAspect ?? this.aspect,
        this.skyScrollX
      );
      mat.uniforms.uCardClipEnabled.value = cardClipBounds ? 1.0 : 0.0;
      if (cardClipBounds) {
        mat.uniforms.uCardClipBounds.value.copy(cardClipBounds);
      }
      return;
    }

    if (isVolumetricMistMaterial(mat)) {
      const u = mat.uniforms;
      updateMistFromSpec(mat, this.mistSpec, this.skyMood.sunGlowColor, time, opacity);
      for (let i = 0; i < MAX_LOCAL_LIGHTS; i++) {
        const slot = this.evaluatedLights[i];
        u.uLocalLights.value[i].copy(slot.position);
        u.uLocalLightColors.value[i].copy(slot.color);
        u.uLocalLightRadii.value[i] = slot.radius;
        u.uLocalLightIntensities.value[i] = slot.intensity;
        u.uLocalLightSpotDirs.value[i].copy(slot.spotDir);
        u.uLocalLightSpotAngles.value[i] = slot.spotAngle;
        u.uLocalLightSpotSoftness.value[i] = slot.spotSoftness;
      }
      u.uCastShadowMap.value = this.castShadowMap;
      u.uShadowMatrix.value.copy(this.shadowMatrix);
      u.uReceiveCastShadow.value =
        this.hasCastShadows && this.shadowReceiverSet.has(p15) ? 1.0 : 0.0;
      u.uCardClipEnabled.value = cardClipBounds ? 1.0 : 0.0;
      if (cardClipBounds) {
        u.uCardClipBounds.value.copy(cardClipBounds);
      }
      return;
    }

    if (isGodRayMaterial(mat)) {
      updateGodRayFromSpec(mat, this.mistSpec, time, opacity);
      mat.uniforms.uCardClipEnabled.value = cardClipBounds ? 1.0 : 0.0;
      if (cardClipBounds) {
        mat.uniforms.uCardClipBounds.value.copy(cardClipBounds);
      }
      return;
    }

    if (isTorchConeMaterial(mat) || isSmokePlumeMaterial(mat)) {
      const u = mat.uniforms;
      u.uTime.value = time;
      u.uOpacity.value = mat.userData.baseOpacity * opacity;
      u.uCardClipEnabled.value = cardClipBounds ? 1.0 : 0.0;
      if (cardClipBounds) {
        u.uCardClipBounds.value.copy(cardClipBounds);
      }
      return;
    }

    if (isCometArrowMaterial(mat) || isStarburstImpactMaterial(mat)) {
      mat.uniforms.uTime.value = time;
      mat.uniforms.uOpacity.value = mat.userData.baseOpacity * opacity;
      return;
    }

    const shader = mat as THREE.ShaderMaterial;
    if (shader.isShaderMaterial && shader.uniforms) {
      if (shader.uniforms.uTime) shader.uniforms.uTime.value = time;
      if (shader.uniforms.uOpacity) shader.uniforms.uOpacity.value = opacity;
      if (shader.uniforms.uLightColor) {
        shader.uniforms.uLightColor.value.set(this.skyMood.sunGlowColor);
      }
    } else if ('opacity' in mat && typeof mat.opacity === 'number') {
      const baseOp =
        typeof mat.userData?.baseOpacity === 'number' ? mat.userData.baseOpacity : 1.0;
      if (mat.userData && mat.userData.baseOpacity === undefined) {
        mat.userData.baseOpacity = mat.opacity;
      }
      mat.opacity = baseOp * opacity;
      if (opacity < 0.995) mat.transparent = true;
    }
  }
}
