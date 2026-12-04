import * as THREE from 'three';
import { MistSpec } from '../core/types.ts';
import { MAX_LOCAL_LIGHTS } from './silhouette.glsl.ts';

export interface VolumetricMistOptions {
  color?: THREE.ColorRepresentation;
  secondaryColor?: THREE.ColorRepresentation;
  backlightColor?: THREE.ColorRepresentation;
  opacity?: number;
  speed?: number;
  scale?: number;
  heightFade?: number;
  seed?: number;
  receiveCastShadow?: boolean;
}

export interface VolumetricMistUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uColor: THREE.IUniform<THREE.Color>;
  uSecondaryColor: THREE.IUniform<THREE.Color>;
  uBacklightColor: THREE.IUniform<THREE.Color>;
  uOpacity: THREE.IUniform<number>;
  uSpeed: THREE.IUniform<number>;
  uScale: THREE.IUniform<number>;
  uHeightFade: THREE.IUniform<number>;
  uSeed: THREE.IUniform<number>;
  uLocalLights: THREE.IUniform<THREE.Vector3[]>;
  uLocalLightColors: THREE.IUniform<THREE.Color[]>;
  uLocalLightRadii: THREE.IUniform<number[]>;
  uLocalLightIntensities: THREE.IUniform<number[]>;
  uLocalLightSpotDirs: THREE.IUniform<THREE.Vector3[]>;
  uLocalLightSpotAngles: THREE.IUniform<number[]>;
  uLocalLightSpotSoftness: THREE.IUniform<number[]>;
  uCastShadowMap: THREE.IUniform<THREE.Texture | null>;
  uShadowMatrix: THREE.IUniform<THREE.Matrix4>;
  uReceiveCastShadow: THREE.IUniform<number>;
  uCardClipEnabled: THREE.IUniform<number>;
  uCardClipBounds: THREE.IUniform<THREE.Vector4>;
}

export type VolumetricMistMaterial = THREE.ShaderMaterial & {
  uniforms: VolumetricMistUniforms;
  userData: {
    isVolumetricMist: true;
    baseOpacity: number;
    fixedTint?: boolean;
    [key: string]: unknown;
  };
};

export interface GodRayOptions {
  color?: THREE.ColorRepresentation;
  opacity?: number;
  angle?: number;
  shimmer?: number;
  seed?: number;
}

export interface GodRayUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uColor: THREE.IUniform<THREE.Color>;
  uOpacity: THREE.IUniform<number>;
  uAngle: THREE.IUniform<number>;
  uShimmer: THREE.IUniform<number>;
  uSeed: THREE.IUniform<number>;
  uCardClipEnabled: THREE.IUniform<number>;
  uCardClipBounds: THREE.IUniform<THREE.Vector4>;
}

export type GodRayMaterial = THREE.ShaderMaterial & {
  uniforms: GodRayUniforms;
  userData: {
    isGodRay: true;
    baseOpacity: number;
    [key: string]: unknown;
  };
};

export interface TorchConeOptions {
  color?: THREE.ColorRepresentation;
  secondaryColor?: THREE.ColorRepresentation;
  opacity?: number;
  spread?: number;
  flickerSpeed?: number;
  seed?: number;
}

export interface TorchConeUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uColor: THREE.IUniform<THREE.Color>;
  uSecondaryColor: THREE.IUniform<THREE.Color>;
  uOpacity: THREE.IUniform<number>;
  uSpread: THREE.IUniform<number>;
  uFlickerSpeed: THREE.IUniform<number>;
  uSeed: THREE.IUniform<number>;
  uCardClipEnabled: THREE.IUniform<number>;
  uCardClipBounds: THREE.IUniform<THREE.Vector4>;
}

export type TorchConeMaterial = THREE.ShaderMaterial & {
  uniforms: TorchConeUniforms;
  userData: {
    isTorchCone: true;
    baseOpacity: number;
    [key: string]: unknown;
  };
};

export interface CometArrowOptions {
  headColor?: THREE.ColorRepresentation;
  tailColor?: THREE.ColorRepresentation;
  opacity?: number;
  seed?: number;
}

export type CometArrowMaterial = THREE.ShaderMaterial & {
  uniforms: {
    [uniform: string]: THREE.IUniform<unknown>;
    uTime: THREE.IUniform<number>;
    uHeadColor: THREE.IUniform<THREE.Color>;
    uTailColor: THREE.IUniform<THREE.Color>;
    uOpacity: THREE.IUniform<number>;
    uSeed: THREE.IUniform<number>;
  };
  userData: { isCometArrow: true; baseOpacity: number; [key: string]: unknown };
};

export interface StarburstImpactOptions {
  coreColor?: THREE.ColorRepresentation;
  sparkColor?: THREE.ColorRepresentation;
  opacity?: number;
  seed?: number;
  rays?: number;
}

export type StarburstImpactMaterial = THREE.ShaderMaterial & {
  uniforms: {
    [uniform: string]: THREE.IUniform<unknown>;
    uTime: THREE.IUniform<number>;
    uCoreColor: THREE.IUniform<THREE.Color>;
    uSparkColor: THREE.IUniform<THREE.Color>;
    uOpacity: THREE.IUniform<number>;
    uSeed: THREE.IUniform<number>;
    uRays: THREE.IUniform<number>;
  };
  userData: { isStarburstImpact: true; baseOpacity: number; [key: string]: unknown };
};

export interface SmokePlumeOptions {
  smokeColor?: THREE.ColorRepresentation;
  emberTint?: THREE.ColorRepresentation;
  opacity?: number;
  speed?: number;
  seed?: number;
}

export type SmokePlumeMaterial = THREE.ShaderMaterial & {
  uniforms: {
    [uniform: string]: THREE.IUniform<unknown>;
    uTime: THREE.IUniform<number>;
    uSmokeColor: THREE.IUniform<THREE.Color>;
    uEmberTint: THREE.IUniform<THREE.Color>;
    uOpacity: THREE.IUniform<number>;
    uSpeed: THREE.IUniform<number>;
    uSeed: THREE.IUniform<number>;
    uCardClipEnabled: THREE.IUniform<number>;
    uCardClipBounds: THREE.IUniform<THREE.Vector4>;
  };
  userData: { isSmokePlume: true; baseOpacity: number; [key: string]: unknown };
};

export interface FireFlameOptions {
  intensity?: number;
  windLean?: number;
  seed?: number;
  coreColor?: THREE.ColorRepresentation;
  midColor?: THREE.ColorRepresentation;
  tipColor?: THREE.ColorRepresentation;
}

export type FireFlameMaterial = THREE.ShaderMaterial & {
  uniforms: {
    [uniform: string]: THREE.IUniform<unknown>;
    uTime: THREE.IUniform<number>;
    uSeed: THREE.IUniform<number>;
    uIntensity: THREE.IUniform<number>;
    uWindLean: THREE.IUniform<number>;
    uCoreColor: THREE.IUniform<THREE.Color>;
    uMidColor: THREE.IUniform<THREE.Color>;
    uTipColor: THREE.IUniform<THREE.Color>;
  };
  userData: { isFireFlame: true; [key: string]: unknown };
};

const MIST_VERTEX_SHADER = /* glsl */ `
  uniform mat4 uShadowMatrix;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec4 vShadowCoord;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vShadowCoord = uShadowMatrix * wp;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SIMPLE_MIST_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const MIST_FRAGMENT_SHADER = /* glsl */ `
  #define MAX_LOCAL_LIGHTS 6

  uniform float uTime;
  uniform vec3 uColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uBacklightColor;
  uniform float uOpacity;
  uniform float uSpeed;
  uniform float uScale;
  uniform float uHeightFade;
  uniform float uSeed;
  uniform vec3 uLocalLights[MAX_LOCAL_LIGHTS];
  uniform vec3 uLocalLightColors[MAX_LOCAL_LIGHTS];
  uniform float uLocalLightRadii[MAX_LOCAL_LIGHTS];
  uniform float uLocalLightIntensities[MAX_LOCAL_LIGHTS];
  uniform vec3 uLocalLightSpotDirs[MAX_LOCAL_LIGHTS];
  uniform float uLocalLightSpotAngles[MAX_LOCAL_LIGHTS];
  uniform float uLocalLightSpotSoftness[MAX_LOCAL_LIGHTS];
  uniform sampler2D uCastShadowMap;
  uniform float uReceiveCastShadow;
  uniform float uCardClipEnabled;
  uniform vec4 uCardClipBounds;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec4 vShadowCoord;

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.04 + vec2(9.2, 13.4);
      a *= 0.5;
    }
    return v;
  }

  float sampleCastShadow(vec4 shadowCoord) {
    vec3 proj = shadowCoord.xyz / max(0.0001, shadowCoord.w);
    vec2 suv = proj.xy * 0.5 + 0.5;
    if (suv.x < 0.01 || suv.x > 0.99 || suv.y < 0.01 || suv.y > 0.99) {
      return 1.0;
    }
    float s = texture2D(uCastShadowMap, suv).r;
    return clamp(s, 0.0, 1.0);
  }

  void main() {
    if (uOpacity <= 0.002) {
      discard;
    }

    if (uCardClipEnabled > 0.5) {
      if (
        vWorldPos.x < uCardClipBounds.x ||
        vWorldPos.x > uCardClipBounds.z ||
        vWorldPos.y < uCardClipBounds.y ||
        vWorldPos.y > uCardClipBounds.w
      ) {
        discard;
      }
    }

    float t = uTime * uSpeed + uSeed * 19.3;
    vec2 p = vec2(vWorldPos.x * uScale * 0.075, vUv.y * uScale * 1.25);

    vec2 q = vec2(
      fbm(p + vec2(t * 0.35, -t * 0.08)),
      fbm(p + vec2(5.2 - t * 0.22, 1.3 + t * 0.09))
    );
    float ribbon = fbm(p + 1.85 * q + vec2(t * 0.28, 0.0));
    float wisp = fbm(p * 2.1 - 1.2 * q - vec2(t * 0.16, t * 0.04));

    float density = smoothstep(0.24, 0.84, ribbon * 0.68 + wisp * 0.32);
    float veilFactor = smoothstep(0.65, 0.96, uOpacity);
    density = mix(density, 1.0, veilFactor);

    float edgeX = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));
    float normalTopLimit = mix(0.84, 0.58, clamp(uHeightFade, 0.0, 1.0));
    float topStart = mix(normalTopLimit * 0.55, 0.65, veilFactor);
    float topEnd = mix(normalTopLimit, 0.95, veilFactor);
    float edgeTop = 1.0 - smoothstep(topStart, topEnd, vUv.y);
    float edgeBottom = smoothstep(0.0, 0.15, vUv.y);
    float softEnvelope = edgeX * edgeTop * edgeBottom;

    float alpha = density * softEnvelope * uOpacity;
    if (alpha <= 0.002) {
      discard;
    }

    float centerGlow = exp(-pow((vUv.x - 0.5) * 2.1, 2.0));
    vec3 mistColor = mix(uSecondaryColor, uColor, clamp(ribbon * 0.8 + 0.2, 0.0, 1.0));
    mistColor = mix(mistColor, uBacklightColor, centerGlow * 0.36);

    float shadowVis = uReceiveCastShadow > 0.5 ? sampleCastShadow(vShadowCoord) : 1.0;

    for (int i = 0; i < MAX_LOCAL_LIGHTS; i++) {
      float radius = uLocalLightRadii[i];
      float lInt = uLocalLightIntensities[i];
      if (radius > 0.01 && lInt > 0.001) {
        vec3 toPoint = vWorldPos - uLocalLights[i];
        float dist = length(toPoint);
        float scatterRadius = radius * 1.55;
        if (dist < scatterRadius) {
          vec3 dir = toPoint / max(dist, 0.0001);
          float spotFactor = 1.0;
          float coneAngle = uLocalLightSpotAngles[i];
          if (coneAngle > 0.01 && coneAngle < 3.1) {
            float cosAng = dot(dir, normalize(uLocalLightSpotDirs[i]));
            float cosOuter = cos(coneAngle * 1.15);
            float soft = clamp(uLocalLightSpotSoftness[i], 0.08, 0.95);
            float cosInner = cos(coneAngle * (1.0 - soft * 0.65));
            spotFactor = smoothstep(cosOuter, cosInner, cosAng);
          }
          float falloff = clamp(1.0 - dist / scatterRadius, 0.0, 1.0);
          float scatter = falloff * falloff * spotFactor * lInt * 0.82 * mix(0.35, 1.0, shadowVis);
          mistColor += uLocalLightColors[i] * scatter;
        }
      }
    }

    gl_FragColor = vec4(mistColor, clamp(alpha, 0.0, 0.96));
  }
`;

const GOD_RAY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uAngle;
  uniform float uShimmer;
  uniform float uSeed;
  uniform float uCardClipEnabled;
  uniform vec4 uCardClipBounds;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    if (uOpacity <= 0.002) {
      discard;
    }

    if (uCardClipEnabled > 0.5) {
      if (
        vWorldPos.x < uCardClipBounds.x ||
        vWorldPos.x > uCardClipBounds.z ||
        vWorldPos.y < uCardClipBounds.y ||
        vWorldPos.y > uCardClipBounds.w
      ) {
        discard;
      }
    }

    vec2 centered = vUv - vec2(0.5, 0.5);
    float c = cos(uAngle);
    float s = sin(uAngle);
    vec2 rot = vec2(centered.x * c - centered.y * s, centered.x * s + centered.y * c);

    float drift = uTime * 0.10 + uSeed * 7.1;
    float broadShaft = noise(vec2(rot.x * 7.0 + drift, 1.7));
    float crispBeam = pow(noise(vec2(rot.x * 14.5 - drift * 0.55, 4.2)), 1.35);
    float shafts = smoothstep(0.28, 0.82, broadShaft * 0.58 + crispBeam * 0.42);

    float fanEnvelope = exp(-pow(rot.x * 2.1, 2.0)) * 0.65 + 0.35;
    float dust = noise(vec2(rot.x * 24.0 + uTime * 0.22, rot.y * 16.0 - uTime * 0.16));
    float shimmer = 1.0 + (dust - 0.5) * uShimmer;

    float alongFade = smoothstep(-0.48, -0.10, rot.y) * (1.0 - smoothstep(0.08, 0.48, rot.y));
    float edgeX = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));
    float edgeY = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.86, 1.0, vUv.y));

    float alpha = shafts * fanEnvelope * alongFade * edgeX * edgeY * uOpacity;
    if (alpha <= 0.002) {
      discard;
    }

    gl_FragColor = vec4(uColor * shimmer * 1.22, clamp(alpha, 0.0, 0.72));
  }
`;

const TORCH_CONE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform vec3 uSecondaryColor;
  uniform float uOpacity;
  uniform float uSpread;
  uniform float uFlickerSpeed;
  uniform float uSeed;
  uniform float uCardClipEnabled;
  uniform vec4 uCardClipBounds;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    if (uOpacity <= 0.002) {
      discard;
    }

    if (uCardClipEnabled > 0.5) {
      if (
        vWorldPos.x < uCardClipBounds.x ||
        vWorldPos.x > uCardClipBounds.z ||
        vWorldPos.y < uCardClipBounds.y ||
        vWorldPos.y > uCardClipBounds.w
      ) {
        discard;
      }
    }

    vec2 p = vec2(vUv.x - 0.5, vUv.y - 0.08);
    float along = clamp(p.y / 0.92, 0.0, 1.0);
    float coneHalfWidth = mix(0.06, clamp(uSpread, 0.18, 0.50), along);

    float t = uTime * uFlickerSpeed + uSeed * 13.7;
    float sway = (noise(vec2(along * 3.5 - t * 0.6, uSeed)) - 0.5) * 0.06 * along;
    float radial = abs(p.x - sway) / max(0.02, coneHalfWidth);
    float lateralMask = 1.0 - smoothstep(0.25, 1.0, radial);

    float lengthMask = smoothstep(0.0, 0.12, p.y) * pow(1.0 - along, 1.35);
    float streaks = 0.72 + 0.28 * noise(vec2(radial * 5.0 + t * 0.4, along * 7.0 - t * 0.9));
    float flicker = 0.88 + 0.12 * sin(t * 2.4) * cos(t * 3.9 + uSeed);

    float edgeX = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
    float edgeY = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.88, 1.0, vUv.y));

    float alpha = lateralMask * lengthMask * streaks * flicker * edgeX * edgeY * uOpacity;
    if (alpha <= 0.002) {
      discard;
    }

    vec3 col = mix(uColor, uSecondaryColor, smoothstep(0.15, 0.85, along));
    gl_FragColor = vec4(col * 1.18, clamp(alpha, 0.0, 0.68));
  }
`;

const COMET_ARROW_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uHeadColor;
  uniform vec3 uTailColor;
  uniform float uOpacity;
  uniform float uSeed;

  varying vec2 vUv;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    if (uOpacity <= 0.002) discard;

    // vUv.x: 0 (tail) -> 1 (fiery arrowhead); vUv.y: 0.5 center shaft
    float taper = mix(0.08, 0.34, smoothstep(0.0, 0.9, vUv.x));
    float shaft = 1.0 - smoothstep(taper * 0.3, taper, abs(vUv.y - 0.5));
    float along = smoothstep(0.02, 0.86, vUv.x) * (1.0 - smoothstep(0.90, 0.99, vUv.x));
    float headGlow = exp(-length(vec2((vUv.x - 0.86) * 2.6, (vUv.y - 0.5) * 3.4)) * 2.2) * 1.45;

    float sparkGrain = 0.84 + 0.16 * hash12(floor(vec2(vUv.x * 24.0 - uTime * 18.0, vUv.y * 8.0) + uSeed * 19.0));
    float alpha = clamp((shaft * along * 0.95 + headGlow * 1.2) * sparkGrain, 0.0, 1.0) * uOpacity;
    if (alpha <= 0.003) discard;

    vec3 col = mix(uTailColor, uHeadColor, clamp(smoothstep(0.42, 0.92, vUv.x) + headGlow * 0.65, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.85, alpha);
  }
`;

const STARBURST_IMPACT_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCoreColor;
  uniform vec3 uSparkColor;
  uniform float uOpacity;
  uniform float uSeed;
  uniform float uRays;

  varying vec2 vUv;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    if (uOpacity <= 0.002) discard;

    vec2 d = vUv - 0.5;
    float r = length(d) * 2.0;
    if (r >= 0.98) discard;

    float ang = atan(d.y, d.x);
    float pulse = 0.72 + 0.28 * sin(uTime * 11.0 + uSeed * 23.0);

    // Sharp radial starburst rays + incandescent impact core
    float rayA = pow(abs(cos(ang * uRays * 0.5 + uSeed)), 10.0);
    float rayB = pow(abs(sin(ang * (uRays * 0.75 + 2.0) - uTime * 1.5)), 14.0);
    float spikes = (rayA * 0.75 + rayB * 0.55) * (1.0 - smoothstep(0.08, 0.92, r));
    float core = exp(-r * 5.2);
    float halo = exp(-r * 2.1) * 0.42;

    float sparkles = step(0.86, hash12(floor(vUv * 26.0 + floor(uTime * 8.0)))) * (1.0 - r);
    float alpha = clamp((core * 1.3 + spikes * 0.95 + halo + sparkles * 0.4) * pulse, 0.0, 1.0) * uOpacity;
    if (alpha <= 0.003) discard;

    vec3 col = mix(uSparkColor, uCoreColor, clamp(core * 1.25, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.95, alpha);
  }
`;

const SMOKE_PLUME_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSmokeColor;
  uniform vec3 uEmberTint;
  uniform float uOpacity;
  uniform float uSpeed;
  uniform float uSeed;
  uniform float uCardClipEnabled;
  uniform vec4 uCardClipBounds;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.05 + vec2(7.1, 11.9);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    if (uOpacity <= 0.002) discard;

    if (uCardClipEnabled > 0.5) {
      if (
        vWorldPos.x < uCardClipBounds.x ||
        vWorldPos.x > uCardClipBounds.z ||
        vWorldPos.y < uCardClipBounds.y ||
        vWorldPos.y > uCardClipBounds.w
      ) {
        discard;
      }
    }

    // Billowing plume drifting diagonally upward from watchtower brazier with zero hard borders
    float t = uTime * uSpeed + uSeed * 11.7;
    float rise = clamp(vUv.y, 0.0, 1.0);
    float windBend = rise * rise * 0.16;
    float halfW = mix(0.20, 0.48, rise);
    float dx = abs((vUv.x - 0.5) - windBend) / max(0.04, halfW);

    vec2 np = vec2((vUv.x - windBend) * 3.2, vUv.y * 3.8 - t * 0.72);
    float billow = fbm(np + fbm(np * 1.35 + vec2(t * 0.2, 0.0)));
    float plumeBody = 1.0 - smoothstep(0.14, 0.96, dx + (1.0 - billow) * 0.42);

    float edgeX = smoothstep(0.0, 0.24, vUv.x) * (1.0 - smoothstep(0.76, 1.0, vUv.x));
    float edgeY = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.50, 0.98, vUv.y));
    float alpha = plumeBody * (0.45 + 0.55 * billow) * edgeX * edgeY * uOpacity;
    if (alpha <= 0.003) discard;

    float emberGlow = (1.0 - smoothstep(0.05, 0.48, rise)) * (0.45 + 0.55 * billow);
    vec3 col = mix(uSmokeColor, uEmberTint, emberGlow * 0.72);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));
  }
`;

export function createVolumetricMistMaterial(
  options: VolumetricMistOptions = {}
): VolumetricMistMaterial {
  const opacity = options.opacity ?? 0.46;
  const uniforms: VolumetricMistUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(options.color ?? '#d9aa73') },
    uSecondaryColor: { value: new THREE.Color(options.secondaryColor ?? '#556580') },
    uBacklightColor: { value: new THREE.Color(options.backlightColor ?? '#ffd394') },
    uOpacity: { value: opacity },
    uSpeed: { value: options.speed ?? 0.14 },
    uScale: { value: options.scale ?? 2.4 },
    uHeightFade: { value: options.heightFade ?? 0.72 },
    uSeed: { value: options.seed ?? 0.0 },
    uLocalLights: { value: Array.from({ length: MAX_LOCAL_LIGHTS }, () => new THREE.Vector3()) },
    uLocalLightColors: { value: Array.from({ length: MAX_LOCAL_LIGHTS }, () => new THREE.Color()) },
    uLocalLightRadii: { value: new Array<number>(MAX_LOCAL_LIGHTS).fill(0) },
    uLocalLightIntensities: { value: new Array<number>(MAX_LOCAL_LIGHTS).fill(0) },
    uLocalLightSpotDirs: { value: Array.from({ length: MAX_LOCAL_LIGHTS }, () => new THREE.Vector3()) },
    uLocalLightSpotAngles: { value: new Array<number>(MAX_LOCAL_LIGHTS).fill(Math.PI) },
    uLocalLightSpotSoftness: { value: new Array<number>(MAX_LOCAL_LIGHTS).fill(0.4) },
    uCastShadowMap: { value: null },
    uShadowMatrix: { value: new THREE.Matrix4() },
    uReceiveCastShadow: { value: options.receiveCastShadow ? 1.0 : 0.0 },
    uCardClipEnabled: { value: 0.0 },
    uCardClipBounds: { value: new THREE.Vector4(-100, -100, 100, 100) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: MIST_VERTEX_SHADER,
    fragmentShader: MIST_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    toneMapped: false,
  }) as VolumetricMistMaterial;

  material.userData = {
    isVolumetricMist: true,
    baseOpacity: opacity,
  };
  return material;
}

export function createGodRayMaterial(options: GodRayOptions = {}): GodRayMaterial {
  const opacity = options.opacity ?? 0.28;
  const uniforms: GodRayUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(options.color ?? '#ffdca0') },
    uOpacity: { value: opacity },
    uAngle: { value: options.angle ?? -0.46 },
    uShimmer: { value: options.shimmer ?? 0.38 },
    uSeed: { value: options.seed ?? 0.0 },
    uCardClipEnabled: { value: 0.0 },
    uCardClipBounds: { value: new THREE.Vector4(-100, -100, 100, 100) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SIMPLE_MIST_VERTEX_SHADER,
    fragmentShader: GOD_RAY_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }) as GodRayMaterial;

  material.userData = {
    isGodRay: true,
    baseOpacity: opacity,
  };
  return material;
}

export function createTorchConeMaterial(options: TorchConeOptions = {}): TorchConeMaterial {
  const opacity = options.opacity ?? 0.36;
  const uniforms: TorchConeUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(options.color ?? '#ffaa44') },
    uSecondaryColor: { value: new THREE.Color(options.secondaryColor ?? '#d95b26') },
    uOpacity: { value: opacity },
    uSpread: { value: options.spread ?? 0.36 },
    uFlickerSpeed: { value: options.flickerSpeed ?? 2.4 },
    uSeed: { value: options.seed ?? 1.0 },
    uCardClipEnabled: { value: 0.0 },
    uCardClipBounds: { value: new THREE.Vector4(-100, -100, 100, 100) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SIMPLE_MIST_VERTEX_SHADER,
    fragmentShader: TORCH_CONE_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }) as TorchConeMaterial;

  material.userData = {
    isTorchCone: true,
    baseOpacity: opacity,
  };
  return material;
}

export function createCometArrowMaterial(options: CometArrowOptions = {}): CometArrowMaterial {
  const opacity = options.opacity ?? 0.95;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uHeadColor: { value: new THREE.Color(options.headColor ?? '#fff0b8') },
      uTailColor: { value: new THREE.Color(options.tailColor ?? '#f27c24') },
      uOpacity: { value: opacity },
      uSeed: { value: options.seed ?? 1.0 },
    },
    vertexShader: SIMPLE_MIST_VERTEX_SHADER,
    fragmentShader: COMET_ARROW_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }) as CometArrowMaterial;

  material.userData = { isCometArrow: true, baseOpacity: opacity };
  return material;
}

export function createStarburstImpactMaterial(
  options: StarburstImpactOptions = {}
): StarburstImpactMaterial {
  const opacity = options.opacity ?? 0.95;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCoreColor: { value: new THREE.Color(options.coreColor ?? '#fff5cc') },
      uSparkColor: { value: new THREE.Color(options.sparkColor ?? '#ff9428') },
      uOpacity: { value: opacity },
      uSeed: { value: options.seed ?? 1.0 },
      uRays: { value: options.rays ?? 12.0 },
    },
    vertexShader: SIMPLE_MIST_VERTEX_SHADER,
    fragmentShader: STARBURST_IMPACT_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }) as StarburstImpactMaterial;

  material.userData = { isStarburstImpact: true, baseOpacity: opacity };
  return material;
}

export function createSmokePlumeMaterial(options: SmokePlumeOptions = {}): SmokePlumeMaterial {
  const opacity = options.opacity ?? 0.72;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSmokeColor: { value: new THREE.Color(options.smokeColor ?? '#1f1c24') },
      uEmberTint: { value: new THREE.Color(options.emberTint ?? '#d97a36') },
      uOpacity: { value: opacity },
      uSpeed: { value: options.speed ?? 0.35 },
      uSeed: { value: options.seed ?? 1.0 },
      uCardClipEnabled: { value: 0.0 },
      uCardClipBounds: { value: new THREE.Vector4(-100, -100, 100, 100) },
    },
    vertexShader: SIMPLE_MIST_VERTEX_SHADER,
    fragmentShader: SMOKE_PLUME_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    toneMapped: false,
  }) as SmokePlumeMaterial;

  material.userData = { isSmokePlume: true, baseOpacity: opacity };
  return material;
}

const FIRE_FLAME_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uIntensity;
  uniform float uWindLean;
  uniform vec3 uCoreColor;
  uniform vec3 uMidColor;
  uniform vec3 uTipColor;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm4(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.03 + vec2(11.3, 7.1);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    float y = clamp(vUv.y, 0.0, 1.0);
    float lean = y * y * uWindLean;
    float cx = (vUv.x - 0.5) - lean;

    // 4-octave FBM scrolling vertically to warp the flame tongues
    vec2 fUv = vec2(cx * 3.4 + uSeed * 5.7, y * 2.6 - uTime * 3.2);
    float warpX = (fbm4(fUv) - 0.5) * mix(0.14, 0.42, y);
    float warpY = (fbm4(fUv * 1.4 + vec2(3.1, 8.7)) - 0.5) * 0.22;

    float dx = abs(cx + warpX);
    float heightNorm = clamp(y + warpY * y, 0.0, 1.0);

    // Rising teardrop envelope tapering smoothly toward flame tips
    float widthAtY = mix(0.28, 0.025, pow(heightNorm, 0.72)) * (1.0 - smoothstep(0.75, 1.0, heightNorm) * 0.6);
    float radial = dx / max(0.015, widthAtY);

    float flicker = 0.88 + 0.12 * sin(uTime * 11.3 + uSeed * 9.0 + y * 5.0);
    float bodyMask = (1.0 - smoothstep(0.45, 1.08, radial)) * smoothstep(0.0, 0.14, y) * (1.0 - smoothstep(0.68, 1.0, heightNorm));

    // Separate licking tongues higher up
    float tongueNoise = fbm4(vec2(cx * 6.0 + warpX * 3.0, y * 4.5 - uTime * 4.4 + uSeed));
    float flameDensity = bodyMask * (0.72 + 0.58 * tongueNoise) * flicker;

    float alpha = smoothstep(0.12, 0.52, flameDensity);
    if (alpha <= 0.005) {
      discard;
    }

    // Layered thermal gradient: hot white-gold core -> molten orange -> crimson tips
    float coreHeat = clamp((1.0 - radial * 1.15) * (1.0 - y * 0.85) * 1.35, 0.0, 1.0);
    vec3 col = mix(uTipColor, uMidColor, smoothstep(0.08, 0.58, 1.0 - y * 0.78 + flameDensity * 0.25));
    col = mix(col, uCoreColor, smoothstep(0.32, 0.88, coreHeat));

    // Soft outer heat aura around the base
    float glowAlpha = alpha * clamp(0.88 + coreHeat * 0.12, 0.0, 1.0);
    gl_FragColor = vec4(col * uIntensity * (0.85 + 0.35 * coreHeat), glowAlpha);
  }
`;

export function createFireFlameMaterial(options: FireFlameOptions = {}): FireFlameMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: options.seed ?? 1.0 },
      uIntensity: { value: options.intensity ?? 1.35 },
      uWindLean: { value: options.windLean ?? -0.14 },
      uCoreColor: { value: new THREE.Color(options.coreColor ?? '#fff4c4') },
      uMidColor: { value: new THREE.Color(options.midColor ?? '#ff7a1a') },
      uTipColor: { value: new THREE.Color(options.tipColor ?? '#b82208') },
    },
    vertexShader: SIMPLE_MIST_VERTEX_SHADER,
    fragmentShader: FIRE_FLAME_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    toneMapped: false,
  }) as FireFlameMaterial;

  material.userData = { isFireFlame: true };
  return material;
}

export function updateMistFromSpec(
  mat: VolumetricMistMaterial,
  mist: MistSpec,
  backlightColor: THREE.ColorRepresentation,
  time: number,
  planeOpacity = 1.0
): void {
  const u = mat.uniforms;
  u.uTime.value = time;
  if (!mat.userData.fixedTint) {
    u.uColor.value.set(mist.color);
    u.uSecondaryColor.value.set(mist.secondaryColor ?? mist.color);
    u.uBacklightColor.value.set(backlightColor);
    u.uOpacity.value = mist.opacity * planeOpacity;
    u.uSpeed.value = mist.speed;
    u.uScale.value = mist.scale;
    u.uHeightFade.value = mist.heightFade ?? 0.72;
  } else {
    u.uBacklightColor.value.set(backlightColor);
    u.uOpacity.value = mat.userData.baseOpacity * planeOpacity;
  }
}

export function updateGodRayFromSpec(
  mat: GodRayMaterial,
  mist: MistSpec,
  time: number,
  planeOpacity = 1.0
): void {
  const u = mat.uniforms;
  u.uTime.value = time;
  u.uColor.value.set(mist.godRayColor ?? mist.color);
  u.uAngle.value = mist.godRayAngle ?? -0.46;
  u.uOpacity.value = Math.min(0.62, (mist.godRayIntensity ?? 0.26) * 1.25) * planeOpacity;
}

export function isVolumetricMistMaterial(
  mat: THREE.Material | null | undefined
): mat is VolumetricMistMaterial {
  return Boolean(mat && (mat as THREE.ShaderMaterial).isShaderMaterial && mat.userData?.isVolumetricMist);
}

export function isGodRayMaterial(
  mat: THREE.Material | null | undefined
): mat is GodRayMaterial {
  return Boolean(mat && (mat as THREE.ShaderMaterial).isShaderMaterial && mat.userData?.isGodRay);
}

export function isTorchConeMaterial(
  mat: THREE.Material | null | undefined
): mat is TorchConeMaterial {
  return Boolean(mat && (mat as THREE.ShaderMaterial).isShaderMaterial && mat.userData?.isTorchCone);
}

export function isCometArrowMaterial(
  mat: THREE.Material | null | undefined
): mat is CometArrowMaterial {
  return Boolean(mat && (mat as THREE.ShaderMaterial).isShaderMaterial && mat.userData?.isCometArrow);
}

export function isStarburstImpactMaterial(
  mat: THREE.Material | null | undefined
): mat is StarburstImpactMaterial {
  return Boolean(mat && (mat as THREE.ShaderMaterial).isShaderMaterial && mat.userData?.isStarburstImpact);
}

export function isSmokePlumeMaterial(
  mat: THREE.Material | null | undefined
): mat is SmokePlumeMaterial {
  return Boolean(mat && (mat as THREE.ShaderMaterial).isShaderMaterial && mat.userData?.isSmokePlume);
}
