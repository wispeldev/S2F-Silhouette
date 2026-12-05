import * as THREE from 'three';
import { MaterialClass } from '../core/types.ts';

export const MAX_LOCAL_LIGHTS = 6;
export const SILHOUETTE_BASE_HEX = '#030305';

export type EmissiveMode = 'none' | 'uniform' | 'uv-rect' | 'vertex-attr';

export function materialClassToFloat(cls?: MaterialClass): number {
  switch (cls) {
    case 'stone-strata':
    case 'rock-strata':
      return 1.0;
    case 'gnarled-bark':
      return 2.0;
    case 'carved-wood':
      return 3.0;
    case 'hammered-metal':
    case 'burnished-armor':
      return 4.0;
    case 'woven-felt':
      return 5.0;
    case 'velvet-curtain':
      return 6.0;
    case 'velvet-paper':
    default:
      return 0.0;
  }
}

export interface ShadowSilhouetteOptions {
  /** Base silhouette velvet color (defaults to #030305) */
  baseColor?: THREE.ColorRepresentation;
  /** Atmospheric Z-haze tint color (lower valley haze) */
  hazeColor?: THREE.ColorRepresentation;
  /** Atmospheric Z-haze tint color near upper peaks (cool twilight indigo/slate) */
  hazeTopColor?: THREE.ColorRepresentation;
  /** 0 = pure foreground silhouette, 1 = deep atmospheric haze wash */
  hazeAmount?: number;
  /** Horizon backlight rim color */
  backlightColor?: THREE.ColorRepresentation;
  /** Horizon backlight rim strength */
  backlightIntensity?: number;
  /** Normalized world direction toward the horizon light source */
  sunDir?: THREE.Vector3;
  /** Fresnel/bevel rim exponent */
  rimPower?: number;
  /** Multiplier for directional and local rim highlights */
  rimBoost?: number;
  /** Surface relief class revealed in lit zones while unlit cores stay velvet #030305 */
  materialClass?: MaterialClass;
  /** Normal-map perturbation strength for procedural surface relief */
  reliefStrength?: number;
  /** World-space scale for procedural surface relief */
  reliefScale?: number;
  /** Optional per-vertex float attribute aSurfaceType [0..6] (-1 uses materialClass) */
  useSurfaceAttr?: boolean;
  /** Optional alpha cutout map (e.g., lacy Canvas2D botanical foliage) */
  alphaMap?: THREE.Texture | null;
  /** Optional high-res procedural Canvas2D painterly sprite/mountain RGBA texture */
  colorMap?: THREE.Texture | null;
  /** Alpha cutout threshold when alphaMap or colorMap is provided */
  alphaTest?: number;
  /** Whether this material receives P09->P08 projected cast shadows */
  receiveCastShadow?: boolean;
  /** Optional emissive window/lantern/moon-core color */
  emissiveColor?: THREE.ColorRepresentation;
  /** Emissive multiplier (>1.0 triggers selective bloom) */
  emissiveIntensity?: number;
  /** Controls how emissive mask is evaluated */
  emissiveMode?: EmissiveMode;
  /** UV rectangle [uMin, vMin, uMax, vMax] when emissiveMode === 'uv-rect' */
  emissiveUvRect?: THREE.Vector4;
  /** Vertex wind sway amplitude (0 disables wind sway) */
  windStrength?: number;
  /** Vertex wind sway frequency in rad/sec */
  windFreq?: number;
  /** Per-mesh wind phase offset */
  windPhase?: number;
  /** Local Y baseline where wind sway is anchored (0 motion at roots) */
  windBaseY?: number;
  /** Scale factor mapping (position.y - windBaseY) to [0..1.8] wind weight */
  windHeightScale?: number;
  /** Cardstock/paper tooth micro-grain strength (applied cleanly to lit/hazed surfaces) */
  toothAmount?: number;
  /** Overall opacity (1.0 opaque, <1.0 during multiplane transitions) */
  opacity?: number;
  /** Three.js side mode (defaults to DoubleSide for flat 2.5D silhouettes) */
  side?: THREE.Side;
  /** Initial transparent state */
  transparent?: boolean;
  /** Initial depthWrite state */
  depthWrite?: boolean;
  /** Optional wind vertex attribute support */
  useWindAttr?: boolean;
}

export interface ShadowSilhouetteUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uBaseColor: THREE.IUniform<THREE.Color>;
  uHazeColor: THREE.IUniform<THREE.Color>;
  uHazeTopColor: THREE.IUniform<THREE.Color>;
  uHazeAmount: THREE.IUniform<number>;
  uBacklightColor: THREE.IUniform<THREE.Color>;
  uBacklightIntensity: THREE.IUniform<number>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uRimPower: THREE.IUniform<number>;
  uRimBoost: THREE.IUniform<number>;
  uMaterialClass: THREE.IUniform<number>;
  uReliefStrength: THREE.IUniform<number>;
  uReliefScale: THREE.IUniform<number>;
  uAlphaMap: THREE.IUniform<THREE.Texture | null>;
  uHasAlphaMap: THREE.IUniform<number>;
  uColorMap: THREE.IUniform<THREE.Texture | null>;
  uHasColorMap: THREE.IUniform<number>;
  uAlphaTest: THREE.IUniform<number>;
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
  uShadowMaskPass: THREE.IUniform<number>;
  uEmissiveColor: THREE.IUniform<THREE.Color>;
  uEmissiveIntensity: THREE.IUniform<number>;
  uEmissiveMode: THREE.IUniform<number>;
  uEmissiveUvRect: THREE.IUniform<THREE.Vector4>;
  uWindStrength: THREE.IUniform<number>;
  uWindFreq: THREE.IUniform<number>;
  uWindPhase: THREE.IUniform<number>;
  uWindBaseY: THREE.IUniform<number>;
  uWindHeightScale: THREE.IUniform<number>;
  uToothAmount: THREE.IUniform<number>;
  uFocusBlur: THREE.IUniform<number>;
  uOpacity: THREE.IUniform<number>;
  uCardClipEnabled: THREE.IUniform<number>;
  uCardClipBounds: THREE.IUniform<THREE.Vector4>;
}

export type ShadowSilhouetteMaterial = THREE.ShaderMaterial & {
  uniforms: ShadowSilhouetteUniforms;
  userData: {
    isShadowSilhouette: true;
    baseHazeAmount: number;
    baseRimBoost: number;
    baseEmissiveIntensity: number;
    baseTransparent: boolean;
    baseDepthWrite: boolean;
    receiveCastShadowOverride?: boolean;
    [key: string]: unknown;
  };
};

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uWindStrength;
  uniform float uWindFreq;
  uniform float uWindPhase;
  uniform float uWindBaseY;
  uniform float uWindHeightScale;
  uniform mat4 uShadowMatrix;

  #ifdef USE_EMISSIVE_ATTR
    attribute float aEmissive;
  #endif
  #ifdef USE_WIND_ATTR
    attribute float aWindWeight;
  #endif
  #ifdef USE_SURFACE_ATTR
    attribute float aSurfaceType;
  #endif

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;
  varying float vEmissiveAttr;
  varying float vSurfaceType;
  varying vec4 vShadowCoord;

  void main() {
    vUv = uv;
    #ifdef USE_EMISSIVE_ATTR
      vEmissiveAttr = aEmissive;
    #else
      vEmissiveAttr = 0.0;
    #endif
    #ifdef USE_SURFACE_ATTR
      vSurfaceType = aSurfaceType;
    #else
      vSurfaceType = -1.0;
    #endif

    vec3 pos = position;

    if (uWindStrength > 0.0001) {
      #ifdef USE_WIND_ATTR
        float hWeight = clamp(aWindWeight, 0.0, 2.0);
      #else
        float hWeight = clamp((pos.y - uWindBaseY) * uWindHeightScale, 0.0, 1.8);
        hWeight = hWeight * hWeight;
      #endif
      float phase = uTime * uWindFreq + uWindPhase + pos.x * 0.42 + pos.y * 0.25;
      float gust = sin(phase) * 0.68 + sin(phase * 2.17 + 1.3) * 0.32;
      pos.x += gust * uWindStrength * hWeight;
      pos.y += cos(phase * 1.4) * uWindStrength * 0.16 * hWeight;
    }

    vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vShadowCoord = uShadowMatrix * worldPosition;

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  #define MAX_LOCAL_LIGHTS 6

  uniform float uTime;
  uniform vec3 uBaseColor;
  uniform vec3 uHazeColor;
  uniform vec3 uHazeTopColor;
  uniform float uHazeAmount;
  uniform vec3 uBacklightColor;
  uniform float uBacklightIntensity;
  uniform vec3 uSunDir;
  uniform float uRimPower;
  uniform float uRimBoost;
  uniform float uMaterialClass;
  uniform float uReliefStrength;
  uniform float uReliefScale;
  uniform sampler2D uAlphaMap;
  uniform float uHasAlphaMap;
  uniform sampler2D uColorMap;
  uniform float uHasColorMap;
  uniform float uAlphaTest;
  uniform vec3 uLocalLights[MAX_LOCAL_LIGHTS];
  uniform vec3 uLocalLightColors[MAX_LOCAL_LIGHTS];
  uniform float uLocalLightRadii[MAX_LOCAL_LIGHTS];
  uniform float uLocalLightIntensities[MAX_LOCAL_LIGHTS];
  uniform vec3 uLocalLightSpotDirs[MAX_LOCAL_LIGHTS];
  uniform float uLocalLightSpotAngles[MAX_LOCAL_LIGHTS];
  uniform float uLocalLightSpotSoftness[MAX_LOCAL_LIGHTS];
  uniform sampler2D uCastShadowMap;
  uniform float uReceiveCastShadow;
  uniform float uShadowMaskPass;
  uniform vec3 uEmissiveColor;
  uniform float uEmissiveIntensity;
  uniform float uEmissiveMode;
  uniform vec4 uEmissiveUvRect;
  uniform float uToothAmount;
  uniform float uFocusBlur;
  uniform float uOpacity;
  uniform float uCardClipEnabled;
  uniform vec4 uCardClipBounds;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;
  varying float vEmissiveAttr;
  varying float vSurfaceType;
  varying vec4 vShadowCoord;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float smoothNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm3(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 3; i++) {
      v += a * smoothNoise(p);
      p = rot * p * 2.07 + vec2(7.3, 13.9);
      a *= 0.5;
    }
    return v;
  }

  float paperTooth(vec2 coord) {
    float fine = smoothNoise(coord * 22.0);
    float medium = smoothNoise(coord * 6.5 + 11.3);
    return (fine * 0.6 + medium * 0.4) - 0.5;
  }

  // Painterly shadow-theater surface relief (zero rectangular brick grids!)
  float evalSurfaceHeight(vec2 wp, float cls) {
    if (cls < 0.5) {
      // 0: velvet-paper
      return smoothNoise(wp * 12.0) * 0.22;
    } else if (cls < 1.5) {
      // 1: rock-strata / stone-strata (organic isotropic granite/stone mottling, zero horizontal scanlines)
      float coarse = fbm3(wp * 1.15 + vec2(1.9, 4.3));
      float fine = fbm3(wp * 2.85 + vec2(coarse * 1.35, -coarse * 1.15));
      return coarse * 0.58 + fine * 0.42;
    } else if (cls < 2.5) {
      // 2: gnarled-bark (organic twisting bark fissures)
      float twist = fbm3(wp * vec2(1.1, 0.35)) * 1.6;
      float ridges = fbm3(vec2(wp.x * 2.8 + twist, wp.y * 0.45));
      float fibers = smoothNoise(wp * vec2(7.5, 1.5));
      return ridges * 0.65 + fibers * 0.35;
    } else if (cls < 3.5) {
      // 3: carved-wood (subtle hardwood grain)
      float grain = fbm3(vec2(wp.x * 0.65, wp.y * 2.8 + fbm3(wp * vec2(0.4, 1.2)) * 1.1));
      float fine = smoothNoise(wp * vec2(2.0, 9.0));
      return grain * 0.55 + fine * 0.25;
    } else if (cls < 4.5) {
      // 4: burnished-armor / hammered-metal (curved armor plates & shield specular highlights)
      float sheen = fbm3(wp * 2.4) * 0.55;
      float brushed = smoothNoise(wp * vec2(14.0, 3.2)) * 0.32;
      return sheen + brushed;
    } else if (cls < 5.5) {
      // 5: woven-felt (soft fabric drape folds)
      float fold = fbm3(wp * vec2(1.4, 2.2)) * 0.65;
      float weave = smoothNoise(wp * 16.0) * 0.22;
      return fold + weave;
    } else {
      // 6: velvet-curtain (deep vertical stage drapery folds)
      float foldPhase = vUv.x * 26.0 + sin(vUv.y * 3.14159) * 1.4;
      float primaryFold = sin(foldPhase) * 0.5 + 0.5;
      float secondaryFold = sin(foldPhase * 2.1 + 1.1) * 0.25 + 0.25;
      return primaryFold * 0.72 + secondaryFold * 0.28;
    }
  }

  // 4-tap PCF sampling on P09->P08 behind-layer projected shadow map
  float sampleCastShadow(vec4 shadowCoord) {
    vec3 proj = shadowCoord.xyz / max(0.0001, shadowCoord.w);
    vec2 suv = proj.xy * 0.5 + 0.5;
    if (suv.x < 0.01 || suv.x > 0.99 || suv.y < 0.01 || suv.y > 0.99) {
      return 1.0;
    }
    vec2 texel = vec2(1.0 / 440.0, 1.0 / 256.0);
    float s = 0.0;
    s += texture2D(uCastShadowMap, suv + vec2(-texel.x, -texel.y)).r;
    s += texture2D(uCastShadowMap, suv + vec2( texel.x, -texel.y)).r;
    s += texture2D(uCastShadowMap, suv + vec2(-texel.x,  texel.y)).r;
    s += texture2D(uCastShadowMap, suv + vec2( texel.x,  texel.y)).r;
    return clamp(s * 0.25, 0.0, 1.0);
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

    if (uHasAlphaMap > 0.5) {
      float alphaSample = texture2D(uAlphaMap, vUv).a;
      if (alphaSample < uAlphaTest) {
        discard;
      }
    }

    vec4 colorTex = vec4(1.0);
    if (uHasColorMap > 0.5) {
      colorTex = texture2D(uColorMap, vUv);
      if (colorTex.a < uAlphaTest) {
        discard;
      }
    }

    if (uShadowMaskPass > 0.5) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }

    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) {
      N = -N;
    }
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float haze = clamp(uHazeAmount, 0.0, 0.96);

    float shadowVis = 1.0;
    if (uReceiveCastShadow > 0.5) {
      shadowVis = sampleCastShadow(vShadowCoord);
    }
    float shadowAtten = mix(0.08, 1.0, shadowVis);

    if (uHasColorMap > 0.5) {
      vec3 painted = colorTex.rgb;
      painted *= mix(0.62, 1.0, shadowVis);

      // Intentional class-calibrated silhouette rim contouring:
      // - Mountains (rock-strata): subtle atmospheric ridge highlight separating stacked layers cleanly
      // - Actors/Creatures: strictly directional top/sun-facing rim masked off lower ground contact (zero hoof cutout halos)
      float activeClassMap = vSurfaceType >= -0.25 ? vSurfaceType : uMaterialClass;
      float isMountainRock = (activeClassMap > 0.5 && activeClassMap < 1.5) ? 1.0 : 0.0;
      vec2 rimTexel = vec2(0.0020, 0.0025);
      if (isMountainRock > 0.5) {
        float minNeighborA = min(
          min(
            texture2D(uColorMap, clamp(vUv + vec2(rimTexel.x, 0.0), 0.0, 1.0)).a,
            texture2D(uColorMap, clamp(vUv - vec2(rimTexel.x, 0.0), 0.0, 1.0)).a
          ),
          min(
            texture2D(uColorMap, clamp(vUv + vec2(0.0, rimTexel.y), 0.0, 1.0)).a,
            texture2D(uColorMap, clamp(vUv - vec2(0.0, rimTexel.y), 0.0, 1.0)).a
          )
        );
        float edgeRim = clamp(colorTex.a - minNeighborA, 0.0, 1.0);
        vec3 ridgeTint = mix(uHazeTopColor * 1.45, uBacklightColor, 0.45);
        painted += ridgeTint * (edgeRim * 0.14 * (1.0 - haze * 0.5));
      } else {
        float upA = texture2D(uColorMap, clamp(vUv + vec2(0.0, rimTexel.y), 0.0, 1.0)).a;
        float sunSign = uSunDir.x >= 0.0 ? 1.0 : -1.0;
        float sunSideA = texture2D(uColorMap, clamp(vUv + vec2(sunSign * rimTexel.x * 0.85, rimTexel.y * 0.65), 0.0, 1.0)).a;
        float topEdge = clamp(colorTex.a - min(upA, sunSideA), 0.0, 1.0);
        float groundClear = smoothstep(0.08, 0.24, vUv.y);
        float actorRim = max(uRimBoost, 0.75) * (1.0 - haze * 0.7) * 0.34 * groundClear;
        painted += uBacklightColor * (topEdge * uBacklightIntensity * actorRim);
      }

      vec3 localSpill = vec3(0.0);
      for (int i = 0; i < MAX_LOCAL_LIGHTS; i++) {
        float radius = uLocalLightRadii[i];
        float lInt = uLocalLightIntensities[i];
        if (radius > 0.01 && lInt > 0.001) {
          vec3 toLight = uLocalLights[i] - vWorldPos;
          float dist = length(toLight);
          if (dist < radius) {
            vec3 L = toLight / max(dist, 0.0001);
            float normDist = clamp(1.0 - dist / radius, 0.0, 1.0);
            float atten = normDist * normDist;

            float spotFactor = 1.0;
            float coneAngle = uLocalLightSpotAngles[i];
            if (coneAngle > 0.01 && coneAngle < 3.1) {
              vec3 sDir = normalize(uLocalLightSpotDirs[i]);
              float cosAng = dot(-L, sDir);
              float cosOuter = cos(coneAngle);
              float soft = clamp(uLocalLightSpotSoftness[i], 0.05, 0.95);
              float cosInner = cos(coneAngle * (1.0 - soft * 0.72));
              spotFactor = smoothstep(cosOuter, cosInner, cosAng);
            }

            if (spotFactor > 0.002) {
              float luma = max(painted.r, max(painted.g, painted.b));
              float catchMask = 0.03 + 0.45 * smoothstep(0.08, 0.42, luma);
              float facing = clamp(abs(dot(N, L)) * 0.55 + 0.45, 0.0, 1.0);
              localSpill += uLocalLightColors[i] * (facing * catchMask * atten * spotFactor * lInt * shadowAtten * 0.07);
            }
          }
        }
      }
      painted += localSpill;
      vec3 heightHaze = mix(uHazeColor, uHazeTopColor, smoothstep(-0.2, 5.2, vWorldPos.y));
      painted = mix(painted, heightHaze, haze * 0.84);

      float toothP = paperTooth(vWorldPos.xy * 4.5 + vUv * 16.0);
      float pLuma = max(painted.r, max(painted.g, painted.b));
      painted += painted * (toothP * uToothAmount * 1.4 * smoothstep(0.02, 0.14, pLuma));

      gl_FragColor = vec4(painted, uOpacity * colorTex.a);
      return;
    }

    // Velvet silhouette base darkened at foreground, lifted by height-graded cool-to-warm Z-haze in distance
    vec3 heightHazeColor = mix(uHazeColor, uHazeTopColor, smoothstep(-0.2, 5.2, vWorldPos.y));
    vec3 color = mix(uBaseColor, heightHazeColor, haze);

    // Procedural surface relief normal (strictly revealed in lit firelight/stage zones)
    float activeClass = vSurfaceType >= -0.25 ? vSurfaceType : uMaterialClass;
    vec3 N_rel = N;
    float reliefHeight = 0.0;
    if (uReliefStrength > 0.001 && activeClass > 0.25) {
      vec2 rp = vWorldPos.xy * max(0.15, uReliefScale);
      float eps = 0.025;
      float hC = evalSurfaceHeight(rp, activeClass);
      float hX = evalSurfaceHeight(rp + vec2(eps, 0.0), activeClass);
      float hY = evalSurfaceHeight(rp + vec2(0.0, eps), activeClass);
      reliefHeight = hC;
      vec2 grad = vec2(hX - hC, hY - hC) / eps;
      N_rel = normalize(N + vec3(-grad.x, -grad.y, 0.0) * (uReliefStrength * 0.14));
    }

    // Cast shadow attenuation on behind layers (P08 behind P09 actors)
    color = mix(uBaseColor, color, mix(0.55, 1.0, shadowVis));

    // 1) Horizon backlight rim spill on silhouette bevels/edges (plus soft vertical drapery folds on velvet-curtain)
    float focusRimPow = mix(max(1.0, uRimPower), 1.0, clamp(uFocusBlur * 0.65, 0.0, 0.75));
    float fresnelRim = pow(1.0 - ndotv, focusRimPow);
    float sideEdge = 1.0 - abs(N.z);
    vec3 sunN = normalize(uSunDir);
    float sunAlign = clamp(dot(N, sunN) * 0.5 + 0.5, 0.0, 1.0);
    float backRim = (fresnelRim * 0.85 + sideEdge * 0.62) * mix(0.32, 1.0, sunAlign);
    // Subtle top-facing relief catch along rocky terrain crests & bark ridges so layers separate cleanly
    if (activeClass > 0.5 && activeClass < 2.5) {
      float crestCatch = max(0.0, N_rel.y) * (1.0 - smoothstep(1.5, 4.0, abs(vWorldPos.y + 1.8))) * uReliefStrength;
      backRim += crestCatch * 0.36;
    }
    if (activeClass > 5.5) {
      // Draped velvet curtain: soft inner-edge stage light catching vertical folds
      float innerEdge = smoothstep(0.0, 0.9, vUv.x) * (1.0 - smoothstep(0.1, 1.0, vUv.x));
      float foldCatch = clamp(dot(N_rel, sunN), 0.0, 1.0) * (0.45 + 0.55 * reliefHeight);
      backRim += foldCatch * (0.35 + 0.65 * innerEdge) * uReliefStrength;
    }
    float rimPlaneFade = 1.0 - haze * 0.65;
    color += uBacklightColor * (backRim * uBacklightIntensity * uRimBoost * rimPlaneFade * shadowAtten);

    // 2) Up to 6 dynamic local point/spot lights (firelight, braziers, starbursts, torches)
    for (int i = 0; i < MAX_LOCAL_LIGHTS; i++) {
      float radius = uLocalLightRadii[i];
      float lInt = uLocalLightIntensities[i];
      if (radius > 0.01 && lInt > 0.001) {
        vec3 toLight = uLocalLights[i] - vWorldPos;
        float dist = length(toLight);
        if (dist < radius) {
          vec3 L = toLight / max(dist, 0.0001);
          float normDist = clamp(1.0 - dist / radius, 0.0, 1.0);
          float atten = normDist * normDist;

          float spotFactor = 1.0;
          float coneAngle = uLocalLightSpotAngles[i];
          if (coneAngle > 0.01 && coneAngle < 3.1) {
            vec3 sDir = normalize(uLocalLightSpotDirs[i]);
            float cosAng = dot(-L, sDir);
            float cosOuter = cos(coneAngle);
            float soft = clamp(uLocalLightSpotSoftness[i], 0.05, 0.95);
            float cosInner = cos(coneAngle * (1.0 - soft * 0.72));
            spotFactor = smoothstep(cosOuter, cosInner, cosAng);
          }

          if (spotFactor > 0.002) {
            float facingEdge = max(0.0, dot(N_rel, L));
            float rawFacing = max(0.0, dot(N, L));
            float grazingRim = fresnelRim * (0.65 + 0.85 * rawFacing);
            float edgeCatch = mix(0.05, 1.48, sideEdge) * pow(facingEdge, 0.72);

            float reliefLit = 0.0;
            if (activeClass > 0.25 && uReliefStrength > 0.001) {
              vec3 H = normalize(L + V);
              bool isArmor = activeClass > 3.5 && activeClass < 4.5;
              float specPow = isArmor ? 26.0 : 9.0;
              float specAmt = isArmor ? 0.46 : (activeClass > 2.5 && activeClass < 3.5 ? 0.20 : 0.12);
              float spec = pow(max(0.0, dot(N_rel, H)), specPow) * specAmt;
              float reliefContrast = clamp(dot(N_rel, normalize(vec3(L.x, L.y, 0.30))), 0.0, 1.0);
              float cavity = mix(0.65, 1.22, clamp(reliefHeight + 0.35, 0.0, 1.0));
              reliefLit = (reliefContrast * 0.24 * cavity + spec) * uReliefStrength;
            }

            float proxBounce = 0.045 * pow(normDist, 1.85);
            float spill = (edgeCatch * 0.68 + grazingRim * 0.92 + reliefLit + proxBounce) * atten * spotFactor * lInt * shadowAtten;

            color += uLocalLightColors[i] * spill * uRimBoost * 0.74;
          }
        }
      }
    }

    // Multiplicative, luminance-gated cardstock tooth: zero speckle on #030305 velvet blacks
    float tooth = paperTooth(vWorldPos.xy * 4.5 + vUv * 16.0);
    float surfaceLuma = max(color.r, max(color.g, color.b));
    float toothMask = smoothstep(0.008, 0.11, surfaceLuma);
    float focusTooth = uToothAmount * (1.0 - clamp(uFocusBlur, 0.0, 0.85));
    color += color * (tooth * focusTooth * 2.4 * toothMask);
    color = max(color, uBaseColor * 0.92);

    // 3) Optional emissive window / lantern / torch-core / moon-core mask
    float emissiveMask = 0.0;
    if (uEmissiveIntensity > 0.0001) {
      if (uEmissiveMode < 0.5) {
        emissiveMask = 0.0;
      } else if (uEmissiveMode < 1.5) {
        emissiveMask = 1.0;
      } else if (uEmissiveMode < 2.5) {
        vec2 lo = smoothstep(uEmissiveUvRect.xy - 0.02, uEmissiveUvRect.xy + 0.02, vUv);
        vec2 hi = 1.0 - smoothstep(uEmissiveUvRect.zw - 0.02, uEmissiveUvRect.zw + 0.02, vUv);
        emissiveMask = lo.x * lo.y * hi.x * hi.y;
      } else {
        emissiveMask = clamp(vEmissiveAttr, 0.0, 1.0);
      }
    }

    if (emissiveMask > 0.001) {
      color += uEmissiveColor * (uEmissiveIntensity * emissiveMask);
    }

    gl_FragColor = vec4(color, uOpacity);
  }
`;

function emissiveModeToFloat(mode: EmissiveMode | undefined, intensity: number): number {
  if (!mode) {
    return intensity > 0 ? 1.0 : 0.0;
  }
  switch (mode) {
    case 'none':
      return 0.0;
    case 'uniform':
      return 1.0;
    case 'uv-rect':
      return 2.0;
    case 'vertex-attr':
      return 3.0;
  }
}

function createZeroVec3Array(): THREE.Vector3[] {
  return Array.from({ length: MAX_LOCAL_LIGHTS }, () => new THREE.Vector3());
}

function createZeroColorArray(): THREE.Color[] {
  return Array.from({ length: MAX_LOCAL_LIGHTS }, () => new THREE.Color(0x000000));
}

function createZeroNumberArray(fill = 0): number[] {
  return new Array<number>(MAX_LOCAL_LIGHTS).fill(fill);
}

/**
 * Creates a ShadowSilhouetteMaterial tailored for 15-plane shadow theater:
 * velvet-black cardstock silhouettes with Z-depth atmospheric haze, horizon
 * backlight + up to 6 dynamic local point/spot lights, organic lit-zone
 * surface relief (rock strata, bark, wood, burnished armor, felt, velvet curtain),
 * P09->P08 cast shadow reception, and alphaMap foliage cutouts.
 */
export function createShadowSilhouetteMaterial(
  options: ShadowSilhouetteOptions = {}
): ShadowSilhouetteMaterial {
  const emissiveIntensity = options.emissiveIntensity ?? 0.0;
  const hazeAmount = options.hazeAmount ?? 0.0;
  const rimBoost = options.rimBoost ?? 1.0;
  const opacity = options.opacity ?? 1.0;
  const hasColorMap = Boolean(options.colorMap);
  const baseTransparent = options.transparent ?? (hasColorMap ? true : opacity < 0.999);
  const baseDepthWrite = options.depthWrite ?? !baseTransparent;
  const materialClass = options.materialClass ?? 'velvet-paper';
  const defaultRelief = materialClass === 'velvet-paper' ? 0.06 : 0.42;
  const hasAlphaMap = Boolean(options.alphaMap);

  const uniforms: ShadowSilhouetteUniforms = {
    uTime: { value: 0 },
    uBaseColor: { value: new THREE.Color(options.baseColor ?? SILHOUETTE_BASE_HEX) },
    uHazeColor: { value: new THREE.Color(options.hazeColor ?? '#d9a870') },
    uHazeTopColor: { value: new THREE.Color(options.hazeTopColor ?? '#2f3554') },
    uHazeAmount: { value: hazeAmount },
    uBacklightColor: { value: new THREE.Color(options.backlightColor ?? '#f6c37a') },
    uBacklightIntensity: { value: options.backlightIntensity ?? 0.42 },
    uSunDir: { value: (options.sunDir ?? new THREE.Vector3(0.0, 0.25, -1.0)).clone().normalize() },
    uRimPower: { value: options.rimPower ?? 2.4 },
    uRimBoost: { value: rimBoost },
    uMaterialClass: { value: materialClassToFloat(materialClass) },
    uReliefStrength: { value: options.reliefStrength ?? defaultRelief },
    uReliefScale: { value: options.reliefScale ?? 1.0 },
    uAlphaMap: { value: options.alphaMap ?? null },
    uHasAlphaMap: { value: hasAlphaMap ? 1.0 : 0.0 },
    uColorMap: { value: options.colorMap ?? null },
    uHasColorMap: { value: hasColorMap ? 1.0 : 0.0 },
    uAlphaTest: { value: options.alphaTest ?? (hasColorMap ? 0.08 : 0.38) },
    uLocalLights: { value: createZeroVec3Array() },
    uLocalLightColors: { value: createZeroColorArray() },
    uLocalLightRadii: { value: createZeroNumberArray(0) },
    uLocalLightIntensities: { value: createZeroNumberArray(0) },
    uLocalLightSpotDirs: { value: createZeroVec3Array() },
    uLocalLightSpotAngles: { value: createZeroNumberArray(Math.PI) },
    uLocalLightSpotSoftness: { value: createZeroNumberArray(0.4) },
    uCastShadowMap: { value: null },
    uShadowMatrix: { value: new THREE.Matrix4() },
    uReceiveCastShadow: { value: options.receiveCastShadow ? 1.0 : 0.0 },
    uShadowMaskPass: { value: 0.0 },
    uEmissiveColor: { value: new THREE.Color(options.emissiveColor ?? '#ffbe5c') },
    uEmissiveIntensity: { value: emissiveIntensity },
    uEmissiveMode: { value: emissiveModeToFloat(options.emissiveMode, emissiveIntensity) },
    uEmissiveUvRect: { value: (options.emissiveUvRect ?? new THREE.Vector4(0, 0, 1, 1)).clone() },
    uWindStrength: { value: options.windStrength ?? 0.0 },
    uWindFreq: { value: options.windFreq ?? 1.35 },
    uWindPhase: { value: options.windPhase ?? 0.0 },
    uWindBaseY: { value: options.windBaseY ?? 0.0 },
    uWindHeightScale: { value: options.windHeightScale ?? 0.28 },
    uToothAmount: { value: options.toothAmount ?? 0.02 },
    uFocusBlur: { value: 0.0 },
    uOpacity: { value: opacity },
    uCardClipEnabled: { value: 0.0 },
    uCardClipBounds: { value: new THREE.Vector4(-100, -100, 100, 100) },
  };

  const defines: Record<string, string | number> = {};
  if (options.emissiveMode === 'vertex-attr') {
    defines.USE_EMISSIVE_ATTR = 1;
  }
  if (options.useWindAttr) {
    defines.USE_WIND_ATTR = 1;
  }
  if (options.useSurfaceAttr) {
    defines.USE_SURFACE_ATTR = 1;
  }

  const material = new THREE.ShaderMaterial({
    uniforms,
    defines,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: options.side ?? THREE.DoubleSide,
    transparent: baseTransparent,
    depthWrite: baseDepthWrite,
    toneMapped: false,
  }) as ShadowSilhouetteMaterial;

  material.userData = {
    isShadowSilhouette: true,
    baseHazeAmount: hazeAmount,
    baseRimBoost: rimBoost,
    baseEmissiveIntensity: emissiveIntensity,
    baseTransparent,
    baseDepthWrite,
    receiveCastShadowOverride: options.receiveCastShadow,
  };

  return material;
}

export function isShadowSilhouetteMaterial(
  mat: THREE.Material | null | undefined
): mat is ShadowSilhouetteMaterial {
  return Boolean(mat && (mat as THREE.ShaderMaterial).isShaderMaterial && mat.userData?.isShadowSilhouette);
}

/**
 * Clones a ShadowSilhouetteMaterial with a high-res Canvas2D RGBA colorMap texture while
 * preserving base plane lighting, haze overrides, cast-shadow flags, and relief settings.
 */
export function cloneSilhouetteMaterialWithColorMap(
  baseMaterial: THREE.Material,
  colorMap: THREE.Texture,
  overrides: {
    alphaTest?: number;
    transparent?: boolean;
    depthWrite?: boolean;
    hazeOverride?: number;
    materialClass?: MaterialClass;
  } = {}
): ShadowSilhouetteMaterial {
  const src = isShadowSilhouetteMaterial(baseMaterial) ? baseMaterial : null;
  const mat = createShadowSilhouetteMaterial({
    baseColor: src ? src.uniforms.uBaseColor.value : SILHOUETTE_BASE_HEX,
    hazeColor: src ? src.uniforms.uHazeColor.value : '#8ca2b8',
    hazeTopColor: src ? src.uniforms.uHazeTopColor.value : '#2f3554',
    hazeAmount: overrides.hazeOverride ?? (src ? src.userData.baseHazeAmount : 0),
    backlightColor: src ? src.uniforms.uBacklightColor.value : '#f6c37a',
    backlightIntensity: src ? src.uniforms.uBacklightIntensity.value : 0.42,
    sunDir: src ? src.uniforms.uSunDir.value : undefined,
    rimPower: src ? src.uniforms.uRimPower.value : 2.4,
    rimBoost: src ? src.userData.baseRimBoost : 1.0,
    materialClass: overrides.materialClass,
    toothAmount: src ? src.uniforms.uToothAmount.value : 0.015,
    receiveCastShadow: src ? Boolean(src.userData.receiveCastShadowOverride) : false,
    colorMap,
    alphaTest: overrides.alphaTest ?? 0.08,
    transparent: overrides.transparent ?? true,
    depthWrite: overrides.depthWrite ?? false,
  });
  if (src && overrides.materialClass === undefined) {
    mat.uniforms.uMaterialClass.value = src.uniforms.uMaterialClass.value;
    mat.uniforms.uReliefStrength.value = src.uniforms.uReliefStrength.value;
    mat.uniforms.uReliefScale.value = src.uniforms.uReliefScale.value;
  }
  if (src?.userData.hazeOverride !== undefined) {
    mat.userData.hazeOverride = src.userData.hazeOverride;
  }
  if (overrides.hazeOverride !== undefined) {
    mat.userData.hazeOverride = overrides.hazeOverride;
  }
  return mat;
}
