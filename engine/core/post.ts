import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const SHADOW_THEATER_POST_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uExposure: { value: 1.06 },
    uVignetteStrength: { value: 0.24 },
    uVignetteSoftness: { value: 0.66 },
    uGrainAmount: { value: 0.0075 },
    uRackBlur: { value: 0.0 },
    uDiagnosticMode: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uExposure;
    uniform float uVignetteStrength;
    uniform float uVignetteSoftness;
    uniform float uGrainAmount;
    uniform float uRackBlur;
    uniform float uDiagnosticMode;

    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    vec3 acesFilmic(vec3 x) {
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    vec3 softShoulder(vec3 col) {
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      if (luma > 0.88) {
        float excess = luma - 0.88;
        float compressed = 0.88 + excess / (1.0 + excess * 2.4);
        col *= compressed / max(luma, 1e-4);
      }
      return min(col, vec3(0.988));
    }

    vec3 linearToSrgb(vec3 c) {
      vec3 lo = c * 12.92;
      vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
      return mix(lo, hi, step(vec3(0.0031308), c));
    }

    void main() {
      vec3 hdr;

      if (uRackBlur > 0.01 && uDiagnosticMode < 0.5) {
        vec2 dir = (vUv - vec2(0.5)) * (uRackBlur * 0.012);
        hdr = texture2D(tDiffuse, vUv).rgb * 0.36;
        hdr += texture2D(tDiffuse, vUv - dir).rgb * 0.20;
        hdr += texture2D(tDiffuse, vUv + dir).rgb * 0.20;
        hdr += texture2D(tDiffuse, vUv - dir * 2.0).rgb * 0.12;
        hdr += texture2D(tDiffuse, vUv + dir * 2.0).rgb * 0.12;
      } else {
        hdr = texture2D(tDiffuse, vUv).rgb;
      }

      if (uDiagnosticMode > 0.5) {
        vec3 mapped = softShoulder(acesFilmic(hdr));
        gl_FragColor = vec4(linearToSrgb(mapped), 1.0);
        return;
      }

      vec3 mapped = acesFilmic(hdr * uExposure);
      mapped = softShoulder(mapped);

      vec2 centered = (vUv - 0.5) * vec2(1.05, 1.0);
      float dist = length(centered);
      float vig = 1.0 - smoothstep(uVignetteSoftness * 0.55, uVignetteSoftness * 1.25, dist) * uVignetteStrength;
      mapped *= vig;

      vec3 srgb = linearToSrgb(mapped);
      float n = hash12(gl_FragCoord.xy + fract(uTime * 13.7) * 512.0) - 0.5;
      float luma = dot(srgb, vec3(0.299, 0.587, 0.114));
      float grainMask = smoothstep(0.08, 0.45, luma);
      srgb = clamp(srgb + vec3(n * uGrainAmount * grainMask), 0.0, 0.992);

      gl_FragColor = vec4(srgb, 1.0);
    }
  `,
};

export interface PostPipelineOptions {
  width: number;
  height: number;
  bloomStrength?: number;
  bloomRadius?: number;
  bloomThreshold?: number;
}

/**
 * Post-processing pipeline implementing HalfFloat HDR rendering, selective bloom
 * on warm torches/braziers/windows/sky core, ACES filmic tone mapping, subtle vignette,
 * rack-focus transition softness, and clean midtone parchment grain.
 */
export class PostPipeline {
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly finalPass: ShaderPass;
  private readonly renderTarget: THREE.WebGLRenderTarget;
  private baseBloomStrength: number;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    options: PostPipelineOptions
  ) {
    const w = Math.max(1, Math.floor(options.width));
    const h = Math.max(1, Math.floor(options.height));

    this.renderTarget = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });

    this.composer = new EffectComposer(renderer, this.renderTarget);
    this.composer.setPixelRatio(1);
    this.composer.setSize(w, h);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.baseBloomStrength = options.bloomStrength ?? 0.42;
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      this.baseBloomStrength,
      options.bloomRadius ?? 0.58,
      options.bloomThreshold ?? 0.78
    );
    this.composer.addPass(this.bloomPass);

    this.finalPass = new ShaderPass(SHADOW_THEATER_POST_SHADER);
    this.finalPass.renderToScreen = true;
    this.composer.addPass(this.finalPass);
  }

  public setSize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
  }

  public render(params: {
    time: number;
    rackBlur?: number;
    diagnosticMode?: boolean;
  }): void {
    const isDiag = Boolean(params.diagnosticMode);
    this.bloomPass.strength = isDiag ? 0.0 : this.baseBloomStrength;
    this.finalPass.uniforms.uTime.value = params.time;
    this.finalPass.uniforms.uRackBlur.value = params.rackBlur ?? 0.0;
    this.finalPass.uniforms.uDiagnosticMode.value = isDiag ? 1.0 : 0.0;
    this.composer.render();
  }

  public dispose(): void {
    this.bloomPass.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
  }
}
