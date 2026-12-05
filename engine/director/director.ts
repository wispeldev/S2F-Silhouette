import * as THREE from 'three';
import {
  AspectPreset,
  AspectProfile,
  CameraKeyframe,
  DebugMode,
  LocalLightSpec,
  RenderedAudioPayload,
  ShadowStageAPI,
  ShadowStageTelemetry,
  Vec3Tuple,
  WorldSceneSpec,
  WorldSpec,
  WorldUpdateContext,
} from '../core/types.ts';
import { adaptCameraForAspect, CameraPose, resolveAspectProfile } from '../core/aspect.ts';
import { CURTAIN_CAMERA_OFFSET, StageManager } from '../core/stage.ts';
import { LightingRig } from '../core/lighting.ts';
import { PostPipeline } from '../core/post.ts';
import { createSkyMaterial } from '../shaders/sky.glsl.ts';
import { createGodRayMaterial, createVolumetricMistMaterial } from '../shaders/mist.glsl.ts';
import { createTheaterCurtains, TheaterCurtainsRig } from '../procedural/architecture.ts';
import { getUnifiedAssetTelemetry, clearUnifiedAssetTelemetry } from '../assets/unify.ts';
import { createShadowAudioSynth, ShadowAudioSynth } from '../audio/synth.ts';
import { TransitionFrame, clamp01, evaluateTransition, smootherstep } from './transitions.ts';

export type { WorldUpdateContext };

export interface WorldRuntimeOutput {
  heroPosition: Vec3Tuple;
  heroVelocity: number;
  heroX?: number;
  heroVelocityX?: number;
  extraLights?: LocalLightSpec[];
  curtainOpen?: number;
}

export interface BuiltWorld {
  spec: WorldSpec;
  /** True for V2 single-take continuous world-X stories using 'continuous' plane groups */
  continuous?: boolean;
  /** Optional continuous C2 camera spline override across the full timeline */
  evaluateCamera?(t: number): CameraPose;
  /** Called at deterministic time t (both seek(t) and step(dt)) to update rigs, creatures, gears, particles, mist */
  update(ctx: WorldUpdateContext): WorldRuntimeOutput;
  dispose?(): void;
}

export type WorldFactory = (stage: StageManager, lighting: LightingRig) => Promise<BuiltWorld>;

function lerpTuple3(a: Vec3Tuple, b: Vec3Tuple, t: number): Vec3Tuple {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function interpolateCamera(a: CameraKeyframe, b: CameraKeyframe, t: number, time: number): CameraPose {
  const k = smootherstep(0, 1, t);
  const pos = lerpTuple3(a.position, b.position, k);
  const look = lerpTuple3(a.lookAt, b.lookAt, k);
  const fov = a.fov + (b.fov - a.fov) * k;
  const roll = (a.roll ?? 0) + ((b.roll ?? 0) - (a.roll ?? 0)) * k;
  const focusZ =
    a.focusZ !== undefined || b.focusZ !== undefined
      ? THREE.MathUtils.lerp(a.focusZ ?? a.lookAt[2], b.focusZ ?? b.lookAt[2], k)
      : undefined;

  const swayAmp = THREE.MathUtils.lerp(a.swayAmp ?? 0.04, b.swayAmp ?? 0.04, k);
  const swayFreq = THREE.MathUtils.lerp(a.swayFreq ?? 0.45, b.swayFreq ?? 0.45, k);
  const swayX = Math.sin(time * swayFreq) * swayAmp;
  const swayY = Math.cos(time * swayFreq * 0.72) * swayAmp * 0.45;

  return {
    position: new THREE.Vector3(pos[0] + swayX, pos[1] + swayY, pos[2]),
    lookAt: new THREE.Vector3(look[0] + swayX * 0.35, look[1] + swayY * 0.25, look[2]),
    fov,
    roll,
    focusZ,
  };
}

/**
 * Deterministic multiplane timeline director, continuous single-take camera spline rig,
 * L5->L4 shadow coordinator, live/offline audio bridge, and window.__shadowStage API.
 */
export class StoryDirector {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly stage: StageManager;
  public readonly lighting: LightingRig;
  public readonly post: PostPipeline;

  private readonly container: HTMLElement;
  private width: number;
  private height: number;
  private explicitAspectPreset: AspectPreset | undefined;
  private aspectProfile: AspectProfile;
  private world: BuiltWorld | null = null;
  private audioSynth: ShadowAudioSynth | null = null;
  private audioLiveEnabled = false;
  private currentTime = 0;
  private lastHeroPos: Vec3Tuple = [0, 0, -5];
  private lastHeroVel = 0;
  private lastHeroX = 0;
  private lastHeroVelX = 0;
  private lastCamPos: Vec3Tuple = [0, 0.25, 12.5];
  private lastCamTarget: Vec3Tuple = [0, 0.15, -5];
  private activeSceneId = '';
  private activeTransitionId: string | null = null;
  private transitionProgress = 0;
  private fpsEstimate = 60;
  private lastStepTimestamp = performance.now();

  private mistPlaneFar: THREE.Mesh | null = null;
  private mistPlaneNear: THREE.Mesh | null = null;
  private godRayPlane: THREE.Mesh | null = null;
  private transitionVeilMat: ReturnType<typeof createVolumetricMistMaterial> | null = null;
  private transitionVeilMesh: THREE.Mesh | null = null;
  private transitionVeilSubMat: ReturnType<typeof createVolumetricMistMaterial> | null = null;
  private transitionVeilSubMesh: THREE.Mesh | null = null;
  private theaterCurtains: TheaterCurtainsRig | null = null;
  private lastCurtainApertureW = 0;
  private lastCurtainApertureH = 0;

  constructor(container: HTMLElement, width = 1280, height = 720, aspectPreset?: AspectPreset) {
    this.container = container;
    this.width = Math.max(2, Math.floor(width));
    this.height = Math.max(2, Math.floor(height));
    this.explicitAspectPreset = aspectPreset;
    this.aspectProfile = resolveAspectProfile(this.width, this.height, this.explicitAspectPreset);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.container.insertBefore(this.renderer.domElement, this.container.firstChild);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, this.aspectProfile.aspect, 0.1, 160);
    this.camera.position.set(0, 0.25, 12.5);

    this.stage = new StageManager(this.scene);
    this.lighting = new LightingRig();
    this.lighting.setAspect(this.aspectProfile.aspect);
    this.post = new PostPipeline(this.renderer, this.scene, this.camera, {
      width: this.width,
      height: this.height,
      bloomStrength: 0.34,
      bloomRadius: 0.54,
      bloomThreshold: 0.82,
    });
  }

  public async loadWorld(factory: WorldFactory, initialTime = 0): Promise<BuiltWorld> {
    if (this.world?.dispose) {
      this.world.dispose();
    }
    if (this.audioSynth) {
      this.audioSynth.dispose();
      this.audioSynth = null;
    }

    this.stage.clearAllScenes();
    clearUnifiedAssetTelemetry();

    // Persistent P00 Backlit Sky backdrop sized generously for deep Z-tunnel, crane & orbit yaw sweeps
    const skyMat = createSkyMaterial();
    this.lighting.registerMaterial(skyMat);
    const skyMesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 120), skyMat);
    skyMesh.name = 'PersistentBacklitSky';
    this.stage.addToPlane('P00_SKY_DOME', skyMesh);

    // Persistent P06 Volumetric Mist & Diagonal God-Rays sized generously for yaw/orbit/Z-flythroughs
    const mistMatFar = createVolumetricMistMaterial({ seed: 1.7, opacity: 0.58, scale: 2.3 });
    const mistMatNear = createVolumetricMistMaterial({ seed: 5.3, opacity: 0.44, scale: 3.1, speed: 0.19 });
    const godRayMat = createGodRayMaterial({ opacity: 0.38, angle: -0.46 });
    this.lighting.registerMaterial(mistMatFar);
    this.lighting.registerMaterial(mistMatNear);
    this.lighting.registerMaterial(godRayMat);

    this.mistPlaneFar = new THREE.Mesh(new THREE.PlaneGeometry(128, 64), mistMatFar);
    this.mistPlaneFar.position.set(0, -1.6, -0.6);
    this.mistPlaneFar.name = 'PersistentValleyMistFar';
    this.mistPlaneNear = new THREE.Mesh(new THREE.PlaneGeometry(124, 60), mistMatNear);
    this.mistPlaneNear.position.set(0, -2.2, 0.5);
    this.mistPlaneNear.name = 'PersistentValleyMistNear';
    this.godRayPlane = new THREE.Mesh(new THREE.PlaneGeometry(120, 62), godRayMat);
    this.godRayPlane.position.set(0, 1.4, -0.2);
    this.godRayPlane.name = 'PersistentGodRays';
    this.stage.addToPlane('P06_MID_MIST_GODRAYS', this.mistPlaneFar);
    this.stage.addToPlane('P06_MID_MIST_GODRAYS', this.mistPlaneNear);
    this.stage.addToPlane('P06_MID_MIST_GODRAYS', this.godRayPlane);

    // Persistent dual-layer Transition Mist Veil (P06 + P11) for seamless luminous scene cloaking / smoke surges
    this.transitionVeilSubMat = createVolumetricMistMaterial({
      seed: 4.1,
      opacity: 0.0,
      scale: 1.45,
      heightFade: 0.05,
      speed: 0.28,
    });
    this.transitionVeilSubMesh = new THREE.Mesh(new THREE.PlaneGeometry(128, 64), this.transitionVeilSubMat);
    this.transitionVeilSubMesh.position.set(0, 0, 0.9);
    this.transitionVeilSubMesh.visible = false;
    this.transitionVeilSubMesh.name = 'TransitionMistVeilMid';
    this.stage.addToPlane('P06_MID_MIST_GODRAYS', this.transitionVeilSubMesh);

    this.transitionVeilMat = createVolumetricMistMaterial({
      seed: 9.2,
      opacity: 0.0,
      scale: 1.55,
      heightFade: 0.06,
      speed: 0.35,
    });
    this.transitionVeilMesh = new THREE.Mesh(new THREE.PlaneGeometry(80, 44), this.transitionVeilMat);
    this.transitionVeilMesh.position.set(0, 0, 0.8);
    this.transitionVeilMesh.visible = false;
    this.transitionVeilMesh.name = 'TransitionMistVeil';
    this.stage.addToPlane('P11_NEAR_MIST_SMOKE', this.transitionVeilMesh);

    // Persistent P14 Animated Shadow-Theater Velvet Curtains (sized dynamically to active AspectProfile)
    this.lastCurtainApertureW = 0;
    this.lastCurtainApertureH = 0;
    this.theaterCurtains = createTheaterCurtains(undefined, {
      openingWidth: 8.92,
      openingHeight: 5.22,
      outerWidth: 18.0,
      outerHeight: 14.0,
      curtainWidth: 0.22,
    });
    this.syncCurtainsAperture(42 * this.aspectProfile.fovScale);
    this.stage.addToPlane('P14_THEATER_CURTAINS', this.theaterCurtains.group);

    this.world = await factory(this.stage, this.lighting);
    const firstSky = this.world.spec.scenes[0]?.sky;
    if (firstSky && this.theaterCurtains) {
      const darkCharcoal = new THREE.Color('#040202');
      const warmEspresso = new THREE.Color('#0c0603');
      const midUmber = new THREE.Color('#190c06');
      const zenith = new THREE.Color(firstSky.zenithColor || '#1e1612');
      const horizon = new THREE.Color(firstSky.horizonColor || '#6a4424');
      const sunGlow = new THREE.Color(firstSky.sunGlowColor || '#b8702e');
      const valley = darkCharcoal.clone().lerp(zenith, 0.14);
      const mid = warmEspresso.clone().lerp(zenith, 0.14).lerp(horizon, 0.08);
      const highlight = midUmber.clone().lerp(horizon, 0.12);
      const stageGlow = new THREE.Color('#3b200c').lerp(sunGlow, 0.18);
      this.theaterCurtains.setPalette({
        valley: `#${valley.getHexString()}`,
        mid: `#${mid.getHexString()}`,
        highlight: `#${highlight.getHexString()}`,
        stageGlow: `#${stageGlow.getHexString()}`,
      });
    }
    this.audioSynth = createShadowAudioSynth(this.world.spec);
    this.currentTime = THREE.MathUtils.clamp(initialTime, 0, this.world.spec.duration);

    this.mountWindowAPI();
    this.renderAt(this.currentTime);
    return this.world;
  }

  public getWorldSpec(): WorldSpec | null {
    return this.world?.spec ?? null;
  }

  public getCurrentTime(): number {
    return this.currentTime;
  }

  public getActiveSceneTitle(): string {
    if (!this.world) return '';
    const scene = this.world.spec.scenes.find((s) => s.id === this.activeSceneId);
    return scene ? scene.title : this.world.spec.scenes[0]?.title ?? '';
  }

  public async toggleLiveAudio(): Promise<boolean> {
    if (!this.audioSynth) return false;
    if (!this.audioLiveEnabled) {
      this.audioLiveEnabled = true;
      this.audioSynth.setMuted(false);
      await this.audioSynth.startLive(this.currentTime);
    } else {
      const muted = !this.audioSynth.isMuted();
      this.audioSynth.setMuted(muted);
      this.audioLiveEnabled = !muted;
    }
    return this.audioLiveEnabled;
  }

  public getAspectProfile(): AspectProfile {
    return this.aspectProfile;
  }

  public setAspectPreset(preset: AspectPreset): void {
    this.explicitAspectPreset = preset;
    this.aspectProfile = resolveAspectProfile(this.width, this.height, preset);
    this.camera.aspect = this.aspectProfile.aspect;
    this.camera.updateProjectionMatrix();
    this.lighting.setAspect(this.aspectProfile.aspect);
    if (window.__shadowStage) {
      window.__shadowStage.aspectPreset = this.aspectProfile.preset;
    }
    if (this.world) {
      this.renderAt(this.currentTime);
    }
  }

  public setSize(width: number, height: number, preset?: AspectPreset): void {
    this.width = Math.max(2, Math.floor(width));
    this.height = Math.max(2, Math.floor(height));
    if (preset !== undefined) {
      this.explicitAspectPreset = preset;
    }
    this.aspectProfile = resolveAspectProfile(
      this.width,
      this.height,
      this.explicitAspectPreset
    );
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.aspectProfile.aspect;
    this.camera.updateProjectionMatrix();
    this.lighting.setAspect(this.aspectProfile.aspect);
    this.post.setSize(this.width, this.height);
    if (window.__shadowStage) {
      window.__shadowStage.aspectPreset = this.aspectProfile.preset;
    }
    if (this.world) {
      this.renderAt(this.currentTime);
    }
  }

  private syncCurtainsAperture(baseFovDeg: number): void {
    if (!this.theaterCurtains) return;
    const curtainDist = CURTAIN_CAMERA_OFFSET;
    const halfH = curtainDist * Math.tan(THREE.MathUtils.degToRad(baseFovDeg * 0.5));
    const frustumH = halfH * 2;
    const frustumW = frustumH * this.aspectProfile.aspect;
    const openingWidth = frustumW * 1.005;
    const openingHeight = frustumH * 1.04;
    if (
      Math.abs(openingWidth - this.lastCurtainApertureW) < 0.004 &&
      Math.abs(openingHeight - this.lastCurtainApertureH) < 0.004
    ) {
      return;
    }
    this.lastCurtainApertureW = openingWidth;
    this.lastCurtainApertureH = openingHeight;
    const curtainWidth = Math.max(0.02, frustumW * this.aspectProfile.curtainWidthRatio);
    this.theaterCurtains.setAperture({
      openingWidth,
      openingHeight,
      outerWidth: Math.max(4.0, frustumW * 2.4),
      outerHeight: Math.max(4.0, frustumH * 2.4),
      curtainWidth,
    });
  }

  public setDebugMode(mode: DebugMode): void {
    this.stage.setDebugMode(mode);
    if (this.world) {
      this.renderAt(this.currentTime);
    }
  }

  public seek(t: number): void {
    if (!this.world) return;
    this.currentTime = THREE.MathUtils.clamp(t, 0, this.world.spec.duration);
    this.audioSynth?.seek(this.currentTime);
    this.renderAt(this.currentTime);
  }

  public step(dt: number): void {
    if (!this.world) return;
    const safeDt = Math.max(0, dt);
    const prevT = this.currentTime;
    this.currentTime = THREE.MathUtils.clamp(prevT + safeDt, 0, this.world.spec.duration);

    const now = performance.now();
    const wallDt = Math.max(1e-4, (now - this.lastStepTimestamp) / 1000);
    this.lastStepTimestamp = now;
    this.fpsEstimate = THREE.MathUtils.lerp(this.fpsEstimate, Math.min(120, 1 / wallDt), 0.15);

    this.audioSynth?.update(this.currentTime, safeDt);
    this.renderAt(this.currentTime);
  }

  private resolveTimelineState(t: number): {
    activeScene: WorldSceneSpec;
    incomingScene: WorldSceneSpec | null;
    transition: TransitionFrame | null;
    transitionSpecId: string | null;
    cameraPose: CameraPose;
  } {
    const spec = this.world!.spec;
    const scenes = spec.scenes;
    const transitions = spec.transitions;
    const customCam = this.world!.evaluateCamera ? this.world!.evaluateCamera(t) : null;

    // Check active transition window first
    for (const tr of transitions) {
      if (t >= tr.startTime && t <= tr.startTime + tr.duration) {
        const fromScene = scenes.find((s) => s.id === tr.fromSceneId) ?? scenes[0];
        const toScene = scenes.find((s) => s.id === tr.toSceneId) ?? scenes[scenes.length - 1];
        const frame = evaluateTransition(tr, t);
        const cameraPose =
          customCam ??
          interpolateCamera(
            fromScene.cameraEnd,
            toScene.cameraStart,
            frame.easedProgress,
            t
          );
        return {
          activeScene: fromScene,
          incomingScene: toScene,
          transition: frame,
          transitionSpecId: tr.id,
          cameraPose,
        };
      }
    }

    // Otherwise find active scene
    let activeScene = scenes[scenes.length - 1];
    for (const sc of scenes) {
      if (t >= sc.startTime && t <= sc.endTime) {
        activeScene = sc;
        break;
      }
    }

    const span = Math.max(1e-4, activeScene.endTime - activeScene.startTime);
    const sceneProgress = clamp01((t - activeScene.startTime) / span);
    const cameraPose =
      customCam ?? interpolateCamera(activeScene.cameraStart, activeScene.cameraEnd, sceneProgress, t);

    return {
      activeScene,
      incomingScene: null,
      transition: null,
      transitionSpecId: null,
      cameraPose,
    };
  }

  private renderAt(t: number): void {
    if (!this.world) return;

    const { activeScene, incomingScene, transition, transitionSpecId, cameraPose: rawCameraPose } =
      this.resolveTimelineState(t);
    const cameraPose = adaptCameraForAspect(rawCameraPose, this.aspectProfile);

    this.activeSceneId = activeScene.id;
    this.activeTransitionId = transitionSpecId;
    this.transitionProgress = transition ? transition.rawProgress : 0;
    this.lastCamPos = [cameraPose.position.x, cameraPose.position.y, cameraPose.position.z];
    this.lastCamTarget = [cameraPose.lookAt.x, cameraPose.lookAt.y, cameraPose.lookAt.z];

    // 1) Update world procedural kinematics (hero gait, mounts, creatures, banners, particles)
    const runtimeOut = this.world.update({
      time: t,
      activeScene,
      incomingScene,
      transition,
      lighting: this.lighting,
      stage: this.stage,
      aspectProfile: this.aspectProfile,
    });

    this.lastHeroPos = runtimeOut.heroPosition;
    this.lastHeroVel = runtimeOut.heroVelocity;
    this.lastHeroX = runtimeOut.heroX ?? runtimeOut.heroPosition[0];
    this.lastHeroVelX = runtimeOut.heroVelocityX ?? runtimeOut.heroVelocity;
    this.syncCurtainsAperture(cameraPose.fov);
    this.theaterCurtains?.update(runtimeOut.curtainOpen ?? 1.0, t);

    // 2) Update LightingRig (blending scenes/acts + dynamic torch/lantern spotlights)
    const mixFactor = transition ? transition.moodMix : 0;
    this.lighting.setMoodState(
      t,
      activeScene.sky,
      activeScene.mist,
      activeScene.localLights,
      incomingScene?.sky ?? null,
      incomingScene?.mist ?? null,
      incomingScene?.localLights ?? null,
      mixFactor,
      runtimeOut.extraLights ?? []
    );

    // Keep persistent L3 mist/god-rays & transition veils centered on camera X/Y across single-take pans and cranes
    const isExploded = this.stage.getDebugMode() === 'exploded';
    this.theaterCurtains?.setOverlayMode(!isExploded);
    const panX = isExploded ? 0 : cameraPose.position.x;
    const panY = isExploded ? 0 : cameraPose.position.y * 0.55;
    if (this.mistPlaneFar) {
      this.mistPlaneFar.position.x = panX;
      this.mistPlaneFar.position.y = -1.6 + panY;
    }
    if (this.mistPlaneNear) {
      this.mistPlaneNear.position.x = panX;
      this.mistPlaneNear.position.y = -2.2 + panY;
    }
    if (this.godRayPlane) {
      this.godRayPlane.position.x = panX;
      this.godRayPlane.position.y = 1.4 + panY;
    }
    if (this.transitionVeilMesh) {
      this.transitionVeilMesh.position.x = panX;
      this.transitionVeilMesh.position.y = panY;
    }
    if (this.transitionVeilSubMesh) {
      this.transitionVeilSubMesh.position.x = panX;
      this.transitionVeilSubMesh.position.y = panY;
    }

    // 3) Update StageManager transforms, continuous sky pan, cast shadows, Z-corridor parting, and debug views
    const isContinuous = Boolean(this.world.continuous);
    this.stage.setBaseCameraReference(cameraPose.position);
    this.stage.updateFrame({
      time: t,
      camera: this.camera,
      baseCameraPos: cameraPose.position,
      baseLookAt: cameraPose.lookAt,
      baseFov: cameraPose.fov,
      baseRoll: cameraPose.roll,
      baseFocusZ: cameraPose.focusZ ?? null,
      zCorridorParting: Boolean(this.world.spec.zCorridorParting),
      shadowCasterPlane: this.world.spec.shadowCasterPlane,
      shadowReceiverPlanes: this.world.spec.shadowReceiverPlanes,
      aspect: this.aspectProfile.aspect,
      activeSceneId: isContinuous ? 'continuous' : activeScene.id,
      incomingSceneId: isContinuous ? null : incomingScene?.id ?? null,
      transition,
      lighting: this.lighting,
      renderer: this.renderer,
    });

    // 4) Drive dual-layer transition mist/smoke veil overlay after StageManager sync
    const veil = transition ? transition.veilDensity : 0;
    const isDiag = this.stage.getDebugMode() !== 'normal';
    const showVeil = veil > 0.01 && !isDiag;

    if (this.transitionVeilMesh && this.transitionVeilMat) {
      this.transitionVeilMesh.visible = showVeil;
      if (showVeil) {
        this.transitionVeilMat.uniforms.uTime.value = t;
        this.transitionVeilMat.uniforms.uColor.value.set(transition!.veilColor);
        this.transitionVeilMat.uniforms.uBacklightColor.value.set(this.lighting.getSkyMood().sunGlowColor);
        this.transitionVeilMat.uniforms.uOpacity.value = clamp01(veil * 0.62);
      }
    }
    if (this.transitionVeilSubMesh && this.transitionVeilSubMat) {
      this.transitionVeilSubMesh.visible = showVeil;
      if (showVeil) {
        this.transitionVeilSubMat.uniforms.uTime.value = t * 1.1;
        this.transitionVeilSubMat.uniforms.uColor.value.set(transition!.veilColor);
        this.transitionVeilSubMat.uniforms.uBacklightColor.value.set(this.lighting.getSkyMood().sunGlowColor);
        this.transitionVeilSubMat.uniforms.uOpacity.value = clamp01(veil * 0.52);
      }
    }

    // 5) Render through HalfFloat ACES + Selective Bloom pipeline
    this.post.render({
      time: t,
      rackBlur: transition ? transition.rackBlur : 0,
      diagnosticMode: this.stage.isDiagnosticLayerMode(),
    });
  }

  public getTelemetry(): ShadowStageTelemetry {
    const info = this.renderer.info.render;
    return {
      worldId: this.world?.spec.id ?? 'uninitialized',
      aspectPreset: this.aspectProfile.preset,
      aspect: this.aspectProfile.aspect,
      time: this.currentTime,
      duration: this.world?.spec.duration ?? 0,
      activeSceneId: this.activeSceneId,
      activeTransitionId: this.activeTransitionId,
      transitionProgress: this.transitionProgress,
      debugMode: this.stage.getDebugMode(),
      cameraPosition: this.lastCamPos,
      cameraTarget: this.lastCamTarget,
      heroPosition: this.lastHeroPos,
      heroVelocity: this.lastHeroVel,
      heroX: this.lastHeroX,
      heroVelocityX: this.lastHeroVelX,
      activeLightCount: this.lighting.getActiveLightCount(),
      planePopulations: this.stage.getPlanePopulations(),
      assetSources: getUnifiedAssetTelemetry(),
      fpsEstimate: Math.round(this.fpsEstimate),
      drawCalls: info.calls,
      triangles: info.triangles,
    };
  }

  public async renderAudio(sampleRate = 48000): Promise<RenderedAudioPayload> {
    if (!this.audioSynth) {
      throw new Error('Cannot renderAudio before world is loaded.');
    }
    return this.audioSynth.renderOffline(sampleRate);
  }

  private mountWindowAPI(): void {
    const api: ShadowStageAPI = {
      ready: true,
      duration: this.world!.spec.duration,
      worldId: this.world!.spec.id,
      aspectPreset: this.aspectProfile.preset,
      worldSpec: this.world!.spec,
      seek: (t: number) => this.seek(t),
      step: (dt: number) => this.step(dt),
      setSize: (w: number, h: number) => this.setSize(w, h),
      setAspectPreset: (preset: AspectPreset) => this.setAspectPreset(preset),
      setDebugMode: (mode: DebugMode) => this.setDebugMode(mode),
      getAspectProfile: () => this.getAspectProfile(),
      getWorldSpec: () => this.getWorldSpec(),
      getTelemetry: () => this.getTelemetry(),
      renderAudio: (sampleRate?: number) => this.renderAudio(sampleRate),
    };
    window.__shadowStage = api;
  }

  public dispose(): void {
    this.world?.dispose?.();
    this.audioSynth?.dispose();
    this.post.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
