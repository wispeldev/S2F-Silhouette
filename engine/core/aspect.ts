import * as THREE from 'three';

export type AspectPreset = '16:9' | '9:16' | '1:1';

export interface AspectProfile {
  preset: AspectPreset;
  /** Physical viewport width / height ratio */
  aspect: number;
  width: number;
  height: number;
  isPortrait: boolean;
  isSquare: boolean;
  isLandscape: boolean;
  /** Vertical FOV multiplier (>1.0 on portrait/square to preserve stage width while expanding sky/ground height) */
  fovScale: number;
  /** Additional camera Z pullback in world units for narrower horizontal aspect ratios */
  zPullback: number;
  /** Blend weight [0..1] centering camera X toward lookAt X on narrower viewports */
  horizontalCenterWeight: number;
  /** Vertical framing lift in world units for taller compositions */
  verticalFramingBias: number;
  /** Curtain edge width as a fraction of viewport frustum width (~0.025 = 2.5%) */
  curtainWidthRatio: number;
}

export interface CameraPose {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
  roll?: number;
  focusZ?: number;
}

export function parseAspectPreset(value: string | null | undefined): AspectPreset | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (trimmed === '16:9' || trimmed === '9:16' || trimmed === '1:1') {
    return trimmed;
  }
  return undefined;
}

export function getPresetDefaultSize(preset: AspectPreset): { width: number; height: number } {
  switch (preset) {
    case '9:16':
      return { width: 1080, height: 1920 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '16:9':
    default:
      return { width: 1920, height: 1080 };
  }
}

export function getPresetTargetAspect(preset: AspectPreset): number {
  switch (preset) {
    case '9:16':
      return 9 / 16;
    case '1:1':
      return 1;
    case '16:9':
    default:
      return 16 / 9;
  }
}

/**
 * Resolves a deterministic AspectProfile from viewport dimensions and an optional explicit preset.
 */
export function resolveAspectProfile(
  width: number,
  height: number,
  preset?: AspectPreset
): AspectProfile {
  const fallback = getPresetDefaultSize(preset ?? '16:9');
  const safeW = Number.isFinite(width) && width > 1 ? Math.floor(width) : fallback.width;
  const safeH = Number.isFinite(height) && height > 1 ? Math.floor(height) : fallback.height;
  const aspect = safeW / Math.max(1, safeH);

  const resolvedPreset: AspectPreset =
    preset ?? (aspect < 0.82 ? '9:16' : aspect <= 1.22 ? '1:1' : '16:9');

  if (resolvedPreset === '9:16') {
    return {
      preset: '9:16',
      aspect,
      width: safeW,
      height: safeH,
      isPortrait: true,
      isSquare: false,
      isLandscape: false,
      fovScale: 1.34,
      zPullback: 1.35,
      horizontalCenterWeight: 0.85,
      verticalFramingBias: 0.28,
      curtainWidthRatio: 0.025,
    };
  }

  if (resolvedPreset === '1:1') {
    return {
      preset: '1:1',
      aspect,
      width: safeW,
      height: safeH,
      isPortrait: false,
      isSquare: true,
      isLandscape: false,
      fovScale: 1.16,
      zPullback: 0.65,
      horizontalCenterWeight: 0.45,
      verticalFramingBias: 0.14,
      curtainWidthRatio: 0.025,
    };
  }

  return {
    preset: '16:9',
    aspect,
    width: safeW,
    height: safeH,
    isPortrait: false,
    isSquare: false,
    isLandscape: true,
    fovScale: 1.0,
    zPullback: 0.0,
    horizontalCenterWeight: 0.0,
    verticalFramingBias: 0.0,
    curtainWidthRatio: 0.025,
  };
}

/**
 * Adapts a 16:9-authored CameraPose cleanly for portrait (9:16) or square (1:1) native framing
 * without squeezing or black bars.
 * - 16:9: preserves exact original pose.
 * - 9:16: centers horizontal lead toward lookAt.x, expands vertical FOV and pulls Z back slightly.
 * - 1:1: balances centering and vertical expansion between 16:9 and 9:16.
 */
export function adaptCameraForAspect(pose: CameraPose, profile: AspectProfile): CameraPose {
  if (profile.preset === '16:9' && profile.fovScale === 1.0 && profile.zPullback === 0.0) {
    return {
      position: pose.position.clone(),
      lookAt: pose.lookAt.clone(),
      fov: pose.fov,
      roll: pose.roll,
      focusZ: pose.focusZ,
    };
  }

  const posX = THREE.MathUtils.lerp(
    pose.position.x,
    pose.lookAt.x,
    profile.horizontalCenterWeight
  );
  const lookX = THREE.MathUtils.lerp(
    pose.lookAt.x,
    posX,
    profile.horizontalCenterWeight * 0.25
  );
  const posY = pose.position.y + profile.verticalFramingBias;
  const lookY = pose.lookAt.y + profile.verticalFramingBias * 0.65;
  const posZ = pose.position.z + profile.zPullback;
  const fov = THREE.MathUtils.clamp(pose.fov * profile.fovScale, 26, 72);

  return {
    position: new THREE.Vector3(posX, posY, posZ),
    lookAt: new THREE.Vector3(lookX, lookY, pose.lookAt.z),
    fov,
    roll: pose.roll,
    focusZ: pose.focusZ,
  };
}
