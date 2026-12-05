/**
 * Shared TypeScript contracts for S2F-Silhouette:
 * 15-plane Z-axis cinema stack (P00..P14) with legacy L0..L8 mapping,
 * organic shadow-theater material classes, terrain-contact solver,
 * directional spotlight/shadow specs, continuous single-take transitions,
 * multi-aspect framing profiles (16:9, 9:16, 1:1), procedural audio cues,
 * asset manifest/unification, and deterministic API.
 */

import type { AspectPreset, AspectProfile } from './aspect.ts';
import type { LightingRig } from './lighting.ts';
import type { StageManager } from './stage.ts';
import type { TransitionFrame } from '../director/transitions.ts';

export type { AspectPreset, AspectProfile };

export type Vec2Tuple = [number, number];
export type Vec3Tuple = [number, number, number];

/**
 * Canonical V3 15-plane cinema depth slots from distant backlit sky dome (P00)
 * to draped velvet theater curtains (P14).
 */
export type PlaneId15 =
  | 'P00_SKY_DOME'
  | 'P01_FAR_PEAKS_A'
  | 'P02_FAR_PEAKS_B'
  | 'P03_FAR_MIST'
  | 'P04_DISTANT_FORTRESS'
  | 'P05_MID_FAR_PEAKS'
  | 'P06_MID_MIST_GODRAYS'
  | 'P07_REAR_ACTION'
  | 'P08_MID_TERRAIN'
  | 'P09_HERO_ACTION'
  | 'P10_PROJECTILES_FX'
  | 'P11_NEAR_MIST_SMOKE'
  | 'P12_FORE_ROCKS_ROOTS'
  | 'P13_FORE_TREES_CANOPY'
  | 'P14_THEATER_CURTAINS';

/**
 * Legacy V1/V2 9-plane depth IDs kept mapped onto the 15-plane stage for backward compatibility.
 */
export type LegacyPlaneId =
  | 'L0_SKY'
  | 'L1_HORIZON'
  | 'L2_FAR_VALLEY'
  | 'L3_MID_MIST'
  | 'L4_MID_ARCH'
  | 'L5_HERO'
  | 'L6_NEAR_ARCH'
  | 'L7_FORE_FRAME'
  | 'L8_PROSCENIUM';

export type PlaneId = PlaneId15 | LegacyPlaneId;

export const PLANE15_ORDER: readonly PlaneId15[] = [
  'P00_SKY_DOME',
  'P01_FAR_PEAKS_A',
  'P02_FAR_PEAKS_B',
  'P03_FAR_MIST',
  'P04_DISTANT_FORTRESS',
  'P05_MID_FAR_PEAKS',
  'P06_MID_MIST_GODRAYS',
  'P07_REAR_ACTION',
  'P08_MID_TERRAIN',
  'P09_HERO_ACTION',
  'P10_PROJECTILES_FX',
  'P11_NEAR_MIST_SMOKE',
  'P12_FORE_ROCKS_ROOTS',
  'P13_FORE_TREES_CANOPY',
  'P14_THEATER_CURTAINS',
] as const;

export const LEGACY_PLANE_ORDER: readonly LegacyPlaneId[] = [
  'L0_SKY',
  'L1_HORIZON',
  'L2_FAR_VALLEY',
  'L3_MID_MIST',
  'L4_MID_ARCH',
  'L5_HERO',
  'L6_NEAR_ARCH',
  'L7_FORE_FRAME',
  'L8_PROSCENIUM',
] as const;

export const PLANE_ORDER: readonly PlaneId15[] = PLANE15_ORDER;

export const ALL_PLANE_IDS: readonly PlaneId[] = [
  ...PLANE15_ORDER,
  ...LEGACY_PLANE_ORDER,
] as const;

export const LEGACY_TO_PLANE15: Record<LegacyPlaneId, PlaneId15> = {
  L0_SKY: 'P00_SKY_DOME',
  L1_HORIZON: 'P01_FAR_PEAKS_A',
  L2_FAR_VALLEY: 'P04_DISTANT_FORTRESS',
  L3_MID_MIST: 'P06_MID_MIST_GODRAYS',
  L4_MID_ARCH: 'P08_MID_TERRAIN',
  L5_HERO: 'P09_HERO_ACTION',
  L6_NEAR_ARCH: 'P12_FORE_ROCKS_ROOTS',
  L7_FORE_FRAME: 'P13_FORE_TREES_CANOPY',
  L8_PROSCENIUM: 'P14_THEATER_CURTAINS',
};

export function resolvePlaneId15(plane: PlaneId): PlaneId15 {
  return (plane in LEGACY_TO_PLANE15
    ? LEGACY_TO_PLANE15[plane as LegacyPlaneId]
    : plane) as PlaneId15;
}

/**
 * Canonical 15-plane Z-depths (camera at positive Z looking toward -Z).
 */
export const PLANE15_Z_DEPTHS: Record<PlaneId15, number> = {
  P00_SKY_DOME: -72,
  P01_FAR_PEAKS_A: -62,
  P02_FAR_PEAKS_B: -54,
  P03_FAR_MIST: -48,
  P04_DISTANT_FORTRESS: -42,
  P05_MID_FAR_PEAKS: -35,
  P06_MID_MIST_GODRAYS: -29,
  P07_REAR_ACTION: -22,
  P08_MID_TERRAIN: -16,
  P09_HERO_ACTION: -10,
  P10_PROJECTILES_FX: -6,
  P11_NEAR_MIST_SMOKE: -3,
  P12_FORE_ROCKS_ROOTS: 0.5,
  P13_FORE_TREES_CANOPY: 3.2,
  P14_THEATER_CURTAINS: 6.0,
};

export const PLANE_Z_DEPTHS: Record<PlaneId, number> = {
  ...PLANE15_Z_DEPTHS,
  L0_SKY: PLANE15_Z_DEPTHS.P00_SKY_DOME,
  L1_HORIZON: PLANE15_Z_DEPTHS.P01_FAR_PEAKS_A,
  L2_FAR_VALLEY: PLANE15_Z_DEPTHS.P04_DISTANT_FORTRESS,
  L3_MID_MIST: PLANE15_Z_DEPTHS.P06_MID_MIST_GODRAYS,
  L4_MID_ARCH: PLANE15_Z_DEPTHS.P08_MID_TERRAIN,
  L5_HERO: PLANE15_Z_DEPTHS.P09_HERO_ACTION,
  L6_NEAR_ARCH: PLANE15_Z_DEPTHS.P12_FORE_ROCKS_ROOTS,
  L7_FORE_FRAME: PLANE15_Z_DEPTHS.P13_FORE_TREES_CANOPY,
  L8_PROSCENIUM: PLANE15_Z_DEPTHS.P14_THEATER_CURTAINS,
};

/**
 * Subtle parallax weight per plane across the 15-plane cinema stack.
 */
export const PLANE15_PARALLAX: Record<PlaneId15, number> = {
  P00_SKY_DOME: 0.06,
  P01_FAR_PEAKS_A: 0.14,
  P02_FAR_PEAKS_B: 0.22,
  P03_FAR_MIST: 0.30,
  P04_DISTANT_FORTRESS: 0.38,
  P05_MID_FAR_PEAKS: 0.48,
  P06_MID_MIST_GODRAYS: 0.58,
  P07_REAR_ACTION: 0.72,
  P08_MID_TERRAIN: 0.85,
  P09_HERO_ACTION: 1.0,
  P10_PROJECTILES_FX: 1.08,
  P11_NEAR_MIST_SMOKE: 1.14,
  P12_FORE_ROCKS_ROOTS: 1.24,
  P13_FORE_TREES_CANOPY: 1.34,
  P14_THEATER_CURTAINS: 0.0, // Theater curtains stay locked to camera frame
};

export const PLANE_PARALLAX: Record<PlaneId, number> = {
  ...PLANE15_PARALLAX,
  L0_SKY: PLANE15_PARALLAX.P00_SKY_DOME,
  L1_HORIZON: PLANE15_PARALLAX.P01_FAR_PEAKS_A,
  L2_FAR_VALLEY: PLANE15_PARALLAX.P04_DISTANT_FORTRESS,
  L3_MID_MIST: PLANE15_PARALLAX.P06_MID_MIST_GODRAYS,
  L4_MID_ARCH: PLANE15_PARALLAX.P08_MID_TERRAIN,
  L5_HERO: PLANE15_PARALLAX.P09_HERO_ACTION,
  L6_NEAR_ARCH: PLANE15_PARALLAX.P12_FORE_ROCKS_ROOTS,
  L7_FORE_FRAME: PLANE15_PARALLAX.P13_FORE_TREES_CANOPY,
  L8_PROSCENIUM: PLANE15_PARALLAX.P14_THEATER_CURTAINS,
};

export type MaterialClass =
  | 'velvet-paper'
  | 'stone-strata'
  | 'rock-strata'
  | 'gnarled-bark'
  | 'carved-wood'
  | 'hammered-metal'
  | 'burnished-armor'
  | 'woven-felt'
  | 'velvet-curtain';

export interface LocalLightSpec {
  id: string;
  position: Vec3Tuple;
  color: string;
  intensity: number;
  radius: number;
  flickerAmp?: number;
  flickerFreq?: number;
  /** Optional normalized spotlight direction for directional torch/fire cones */
  spotDir?: Vec3Tuple;
  /** Optional spotlight half-cone angle in radians (e.g., 0.55; omit for omnidirectional) */
  spotAngle?: number;
  /** Softness of the spotlight cone boundary [0..1] */
  spotSoftness?: number;
  /** Marks this light as the primary L5->L4 shadow-casting torch/brazier source */
  castsShadow?: boolean;
}

export interface SkyMoodSpec {
  zenithColor: string;
  midColor: string;
  horizonColor: string;
  sunGlowColor: string;
  hazeColor: string;
  /** Normalized sky UV [0..1, 0..1] for sun/moon/portal luminous core */
  sunPosition: Vec2Tuple;
  sunRadius: number;
  sunIntensity: number;
  eclipseRing?: number;
  starDensity?: number;
  cloudOpacity?: number;
  fogDensity?: number;
  planetRing?: number;
  nebulaIntensity?: number;
  nebulaColor?: string;
}

export interface MistSpec {
  color: string;
  secondaryColor?: string;
  opacity: number;
  speed: number;
  scale: number;
  heightFade?: number;
  godRayIntensity?: number;
  godRayAngle?: number;
  godRayColor?: string;
}

export interface CameraKeyframe {
  position: Vec3Tuple;
  lookAt: Vec3Tuple;
  fov: number;
  roll?: number;
  focusZ?: number;
  swayAmp?: number;
  swayFreq?: number;
}

export type CameraMoveKind =
  | 'lateral-pan'
  | 'dolly-in'
  | 'z-tunnel-flythrough'
  | 'dolly-out-reveal'
  | 'crane-up'
  | 'crane-down'
  | 'orbit-arc'
  | 'dutch-push'
  | 'static-diorama';

export interface CameraMoveSpec {
  kind: CameraMoveKind;
  startTime: number;
  endTime: number;
  anchor?: Vec3Tuple;
  target?: Vec3Tuple;
  startFov?: number;
  endFov?: number;
  /** Distance traveled for dolly/pan/crane moves (world units) */
  span?: number;
  /** Roll angle in radians for dutch-push / orbit-arc */
  roll?: number;
  /** Focal plane Z coordinate for subtle depth-of-field separation */
  focusZ?: number;
  swayAmp?: number;
  swayFreq?: number;
}

export type TransitionKind =
  | 'z-flythrough'
  | 'mist-veil-wipe'
  | 'stage-wings-slide'
  | 'palette-mood-morph'
  | 'depth-rack-bridge'
  | 'occluder-wipe'
  | 'smoke-gate-charge'
  | 'ridge-crane-ascend';

export interface TransitionSpec {
  id: string;
  kind: TransitionKind;
  fromSceneId: string;
  toSceneId: string;
  startTime: number;
  duration: number;
  direction?: 'left' | 'right' | 'forward';
  veilColor?: string;
  rackFocusDepth?: number;
}

export type AudioCueKind =
  | 'footstep'
  | 'bridge-creak'
  | 'transition-whoosh'
  | 'bell-toll'
  | 'observatory-chime'
  | 'wind-gust'
  | 'ambient-shift'
  | 'davul-hit'
  | 'kopuz-accent'
  | 'hoofbeat'
  | 'arrow-whoosh'
  | 'steel-clash'
  | 'wolf-howl'
  | 'banner-snap'
  | 'fire-crackle'
  | 'curtain-swish'
  | 'stone-collapse'
  | 'synth-pad'
  | 'thruster-hum'
  | 'laser-pulse'
  | 'rain-bed'
  | 'thunder-crack'
  | 'train-rhythm'
  | 'sonar-ping'
  | 'whale-call';

export interface AudioCueEvent {
  time: number;
  kind: AudioCueKind;
  intensity: number;
  pan?: number; // -1 left .. +1 right
  pitch?: number; // multiplier around 1.0
  label?: string;
}

export interface HeroTimelineSpan {
  startX: number;
  endX: number;
  facing: 1 | -1;
  speedScale?: number;
  lanternLift?: number; // 0..1
  /** Optional non-zero entry/exit velocity weights [0..1] for in-media-res continuous travel */
  entrySpeed?: number;
  exitSpeed?: number;
  pauseWindows?: Array<{ start: number; end: number }>;
}

export type AmbientMoodKind =
  | 'twilight-wind'
  | 'deep-gorge'
  | 'clockwork-hall'
  | 'celestial-dawn'
  | 'desert-dusk'
  | 'steppe-dusk'
  | 'canyon-ambush'
  | 'night-siege'
  | 'otuken-dawn'
  | 'deep-space'
  | 'noir-rain'
  | 'ocean-abyss';

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
  speaker?: string;
}

export interface WorldSceneSpec {
  id: string;
  title: string;
  subtitle?: string;
  startTime: number;
  endTime: number;
  sky: SkyMoodSpec;
  mist: MistSpec;
  localLights: LocalLightSpec[];
  cameraStart: CameraKeyframe;
  cameraEnd: CameraKeyframe;
  heroSpan?: HeroTimelineSpan;
  ambientMood?: AmbientMoodKind;
}

export interface WorldSpec {
  id: string;
  title: string;
  subtitle: string;
  duration: number;
  scenes: WorldSceneSpec[];
  transitions: TransitionSpec[];
  audioCues: AudioCueEvent[];
  subtitles?: SubtitleCue[];
  /** Enable camera-proximity parting/fading on foreground/mid planes during deep Z flythroughs */
  zCorridorParting?: boolean;
  /** Optional plane casting directional offscreen shadows (defaults to P09_HERO_ACTION) */
  shadowCasterPlane?: PlaneId15;
  /** Optional receiver planes for directional cast shadows (defaults to P06 + P08) */
  shadowReceiverPlanes?: PlaneId15[];
}

export type DebugMode =
  | 'normal'
  | 'exploded'
  | 'layer:0'
  | 'layer:1'
  | 'layer:2'
  | 'layer:3'
  | 'layer:4'
  | 'layer:5'
  | 'layer:6'
  | 'layer:7'
  | 'layer:8'
  | 'layer:9'
  | 'layer:10'
  | 'layer:11'
  | 'layer:12'
  | 'layer:13'
  | 'layer:14';

export type AssetSourceStatus = 'fetched-unified' | 'procedural-fallback' | 'procedural';

export interface AssetTelemetryRecord {
  id: string;
  source: AssetSourceStatus;
  plane: PlaneId;
}

export interface WorldUpdateContext {
  time: number;
  activeScene: WorldSceneSpec;
  incomingScene: WorldSceneSpec | null;
  transition: TransitionFrame | null;
  lighting: LightingRig;
  stage: StageManager;
  aspectProfile: AspectProfile;
}

export interface ShadowStageTelemetry {
  worldId: string;
  aspectPreset: AspectPreset;
  aspect: number;
  time: number;
  duration: number;
  activeSceneId: string;
  activeTransitionId: string | null;
  transitionProgress: number;
  debugMode: DebugMode;
  cameraPosition: Vec3Tuple;
  cameraTarget: Vec3Tuple;
  heroPosition: Vec3Tuple;
  heroVelocity: number;
  /** World-space hero X coordinate and signed horizontal velocity (positive = moving +X) */
  heroX?: number;
  heroVelocityX?: number;
  activeLightCount: number;
  planePopulations: Record<PlaneId15, number>;
  assetSources: AssetTelemetryRecord[];
  fpsEstimate: number;
  drawCalls: number;
  triangles: number;
}

export interface RenderedAudioPayload {
  wavBase64: string;
  sampleRate: number;
  duration: number;
  channels: number;
}

export interface ShadowStageAPI {
  ready: boolean;
  duration: number;
  worldId: string;
  aspectPreset: AspectPreset;
  worldSpec: WorldSpec;
  seek(t: number): void;
  step(dt: number): void;
  setSize(w: number, h: number): void;
  setAspectPreset(preset: AspectPreset): void;
  setDebugMode(mode: DebugMode): void;
  getAspectProfile(): AspectProfile;
  getWorldSpec(): WorldSpec | null;
  getTelemetry(): ShadowStageTelemetry;
  renderAudio(sampleRate?: number): Promise<RenderedAudioPayload>;
}

export interface AssetManifestEntry {
  id: string;
  source: 'phylopic' | 'iconify' | 'polyhaven' | string;
  license: string;
  query: string;
  localPath: string;
  format: 'svg' | 'glb' | 'gltf';
  fetchedAt: string;
  url?: string;
  attribution?: string;
}

export interface UnifyOptions {
  id?: string;
  plane?: PlaneId;
  targetHeight?: number;
  extrudeDepth?: number;
  bevelEnabled?: boolean;
  centerPivot?: 'center' | 'bottom-center' | 'top-center';
  splitGroups?: boolean;
  flipY?: boolean;
  emissiveColor?: string;
  emissiveIntensity?: number;
  rimBoost?: number;
  doubleSided?: boolean;
  materialClass?: MaterialClass;
  reliefStrength?: number;
  reliefScale?: number;
  castShadow?: boolean;
}

export type WalkHeightFn = (x: number) => number;

/**
 * Strict per-plane terrain contact solver guaranteeing zero floating actors or sunk hooves.
 */
export interface TerrainContactSolver {
  plane: PlaneId15;
  getGroundY(x: number): number;
  getGroundSlope(x: number, eps?: number): number;
  snapObject(obj: { position: { x: number; y: number } }, x: number, footOffset?: number): number;
}

export interface ElementSpec {
  id: string;
  kind:
    | 'terrain'
    | 'sky'
    | 'mist'
    | 'foliage'
    | 'architecture'
    | 'water'
    | 'particles'
    | 'creature'
    | 'ornament'
    | 'prop'
    | 'hero';
  complexity: 'simple' | 'organic-branching' | 'ornate-biological' | 'mechanical-3d';
  needsArticulation?: boolean;
  hasPreferredAssetQuery?: string;
}

export interface AssetStrategyDecision {
  strategy: 'procedural' | 'fetch-svg' | 'fetch-glb';
  preferredSource: 'internal' | 'phylopic' | 'iconify' | 'polyhaven';
  rationale: string;
}

declare global {
  interface Window {
    __shadowStage?: ShadowStageAPI;
  }
}
