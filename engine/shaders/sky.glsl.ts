import * as THREE from 'three';
import { SkyMoodSpec } from '../core/types.ts';

export interface SkyMaterialOptions {
  mood?: Partial<SkyMoodSpec>;
  opacity?: number;
}

export interface SkyUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uZenithColor: THREE.IUniform<THREE.Color>;
  uMidColor: THREE.IUniform<THREE.Color>;
  uHorizonColor: THREE.IUniform<THREE.Color>;
  uSunGlowColor: THREE.IUniform<THREE.Color>;
  uHazeColor: THREE.IUniform<THREE.Color>;
  uSunPosition: THREE.IUniform<THREE.Vector2>;
  uSunRadius: THREE.IUniform<number>;
  uSunIntensity: THREE.IUniform<number>;
  uEclipseRing: THREE.IUniform<number>;
  uStarDensity: THREE.IUniform<number>;
  uCloudOpacity: THREE.IUniform<number>;
  uPlanetRing: THREE.IUniform<number>;
  uNebulaIntensity: THREE.IUniform<number>;
  uNebulaColor: THREE.IUniform<THREE.Color>;
  uOpacity: THREE.IUniform<number>;
  uAspect: THREE.IUniform<number>;
  uSkyScrollX: THREE.IUniform<number>;
  uCardClipEnabled: THREE.IUniform<number>;
  uCardClipBounds: THREE.IUniform<THREE.Vector4>;
}

export type BacklitSkyMaterial = THREE.ShaderMaterial & {
  uniforms: SkyUniforms;
  userData: {
    isBacklitSky: true;
    [key: string]: unknown;
  };
};

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uZenithColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunGlowColor;
  uniform vec3 uHazeColor;
  uniform vec2 uSunPosition;
  uniform float uSunRadius;
  uniform float uSunIntensity;
  uniform float uEclipseRing;
  uniform float uStarDensity;
  uniform float uCloudOpacity;
  uniform float uPlanetRing;
  uniform float uNebulaIntensity;
  uniform vec3 uNebulaColor;
  uniform float uOpacity;
  uniform float uAspect;
  uniform float uSkyScrollX;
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
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = rot * p * 2.02 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  float starLayer(vec2 uv, float scale, float density, float time) {
    vec2 gv = uv * scale;
    vec2 id = floor(gv);
    vec2 f = fract(gv) - 0.5;
    float rnd = hash21(id);
    if (rnd > density) return 0.0;

    vec2 offset = vec2(hash21(id + 13.7), hash21(id + 71.3)) - 0.5;
    float d = length(f - offset * 0.65);
    float size = mix(0.013, 0.034, fract(rnd * 37.0));
    float core = smoothstep(size, 0.0, d);
    float twinkle = 0.72 + 0.28 * sin(time * (1.8 + fract(rnd * 19.0) * 2.6) + rnd * 40.0);
    return core * twinkle;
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

    float y = clamp(vUv.y, 0.0, 1.0);

    // 1) Crisp twilight indigo/slate zenith -> dusty violet mid -> focused warm valley horizon
    vec3 baseSky = mix(uHorizonColor, uMidColor, smoothstep(0.08, 0.36, y));
    baseSky = mix(baseSky, uZenithColor, smoothstep(0.32, 0.72, y));

    // Aspect-corrected radial distance from valley light core
    vec2 delta = vUv - uSunPosition;
    delta.x *= uAspect;
    float dist = length(delta);

    // 2) Focused warm radial valley glow (tight in canyon center; keeps upper sky deep starry indigo)
    float dawnFactor = smoothstep(0.16, 0.20, uSunRadius);
    float highMask = 1.0 - smoothstep(0.18, mix(0.48, 0.56, dawnFactor), y) * (1.0 - smoothstep(0.32, 0.65, uSunPosition.y));
    if (dawnFactor > 0.005) {
      highMask *= (1.0 - smoothstep(0.55, 0.85, y) * 0.65 * dawnFactor);
    }
    float lateralMask = exp(-abs(vUv.x - uSunPosition.x) * 2.5);
    float tightScatter = exp(-dist * 4.4) * 0.46 + exp(-dist * 9.0) * 0.44;
    float horizonBand = exp(-abs(y - uSunPosition.y) * 7.2) * (0.12 + 0.30 * lateralMask);
    vec3 color = baseSky + uSunGlowColor * (tightScatter * uSunIntensity * 0.46 * highMask + horizonBand * 0.18 * highMask);

    float r = max(0.018, uSunRadius);
    if (uEclipseRing > 0.01) {
      float disc = 1.0 - smoothstep(r * 0.76, r * 1.12, dist);
      float corona = exp(-abs(dist - r) / max(0.012, r * 0.42)) * 0.95;
      float angle = atan(delta.y, delta.x);
      float rays = 0.85 + 0.15 * sin(angle * 7.0 + uTime * 0.35) * cos(angle * 3.0 - uTime * 0.22);
      vec3 coronaGlow = uSunGlowColor * corona * rays * (0.9 + uEclipseRing * 1.35) * uSunIntensity;
      vec3 occultColor = mix(baseSky * 0.42, uZenithColor * 0.32, 0.6);
      color = mix(color, occultColor, disc * uEclipseRing);
      color += coronaGlow;
      color += uSunGlowColor * disc * (1.0 - uEclipseRing) * uSunIntensity * 0.65;
    } else {
      float softCore = exp(-dist / max(0.04, r * 0.55)) * 0.42 + exp(-dist / max(0.09, r * 1.2)) * 0.22;
      color += uSunGlowColor * softCore * uSunIntensity * highMask * (1.0 - dawnFactor * 0.45);

      // Crisp luminous rising sun orb & warm golden inner halo (preserves upper cobalt-indigo -> crimson sky)
      if (dawnFactor > 0.005) {
        float sunDisc = (1.0 - smoothstep(r * 0.20, r * 0.28, dist)) * dawnFactor;
        float sunHalo = exp(-dist / max(0.032, r * 0.44)) * 0.72 * dawnFactor;
        color += uSunGlowColor * (sunDisc * 1.15 + sunHalo * uSunIntensity * 0.52);
      }
    }

    // 2b) Optional tilted planetary ring & cosmic nebula (Sci-Fi / Deep-Space moods)
    if (uPlanetRing > 0.005) {
      float pr = max(0.04, r * 0.85);
      float pBody = 1.0 - smoothstep(pr * 0.94, pr * 1.04, dist);
      float limbGlow = exp(-abs(dist - pr) / max(0.01, pr * 0.14)) * (0.45 + 0.55 * clamp(delta.y / pr + 0.3, 0.0, 1.0));
      vec2 rotD = vec2(delta.x * 0.94 + delta.y * 0.34, -delta.x * 0.34 + delta.y * 0.94);
      float ringDist = length(vec2(rotD.x, rotD.y * 3.8));
      float ringBand = smoothstep(pr * 1.18, pr * 1.32, ringDist) * (1.0 - smoothstep(pr * 1.95, pr * 2.25, ringDist));
      float ringFrontMask = rotD.y < 0.0 ? 1.0 : (1.0 - pBody);
      color = mix(color, uZenithColor * 0.28, pBody * 0.85 * uPlanetRing);
      color += uSunGlowColor * (limbGlow * 0.65 + ringBand * ringFrontMask * 0.55) * uPlanetRing;
    }

    if (uNebulaIntensity > 0.005) {
      vec2 nebUv = vec2(vUv.x * uAspect * 1.3 + uSkyScrollX * 0.008, vUv.y * 1.6);
      float n1 = fbm(nebUv + vec2(uTime * 0.004, -uTime * 0.002));
      float n2 = fbm(nebUv * 2.1 + vec2(n1 * 1.4, -n1 * 0.8));
      float nebMask = smoothstep(0.42, 0.82, n1 * 0.6 + n2 * 0.4) * smoothstep(0.18, 0.52, y);
      vec3 nebTint = mix(uNebulaColor, uSunGlowColor, smoothstep(0.55, 0.88, n2) * 0.45);
      color += nebTint * (nebMask * uNebulaIntensity * 0.72);
    }

    // 3) Two-layer volumetric twilight/storm cloud mass with deep indigo cores & warm peach-gold undersides
    float scrollParallax = uSkyScrollX * 0.012;
    float totalCloud = 0.0;
    if (uCloudOpacity > 0.005) {
      vec2 cloudUv = vec2(vUv.x * uAspect * 1.15 + uTime * 0.014 + scrollParallax, vUv.y * 2.15);
      float q = fbm(cloudUv + vec2(uTime * 0.006, 0.0));
      float cloud = fbm(cloudUv * 1.45 + vec2(q * 1.5, -q * 0.65));
      float detailCloud = fbm(cloudUv * 2.9 + vec2(-q * 1.2, q * 0.85));
      float combinedCloud = cloud * 0.72 + detailCloud * 0.28;
      float bandMask = smoothstep(0.24, 0.48, y) * (1.0 - smoothstep(0.84, 0.99, y));
      float cloudMask = smoothstep(0.42, 0.78, combinedCloud) * bandMask;
      totalCloud = cloudMask;

      float rimSample = fbm(cloudUv * 1.45 + vec2(q * 1.5, -q * 0.65) - normalize(delta + 1e-4) * 0.075);
      float undersideEdge = clamp(cloud - rimSample, 0.0, 1.0) * 3.4;
      float sunProx = exp(-dist * 2.1) * (0.45 + 0.55 * highMask);
      float dawnWarm = smoothstep(0.16, 0.21, uSunRadius);

      vec3 cloudCore = mix(uZenithColor * 0.62, uMidColor * 0.78, 0.42 + 0.28 * sunProx);
      vec3 warmUnderTarget = mix(uSunGlowColor, uHorizonColor * 1.15, dawnWarm * 0.52);
      vec3 cloudUnderlit = mix(uMidColor * 1.12, warmUnderTarget, 0.46 + 0.54 * sunProx);
      vec3 cloudCol = mix(cloudCore, cloudUnderlit, clamp(undersideEdge * 0.95 + sunProx * 0.42, 0.0, 1.0));

      color = mix(color, cloudCol, cloudMask * uCloudOpacity);
    }

    // 4) Fine, delicate upper-sky starfield cleanly occluded by rolling storm clouds
    if (uStarDensity > 0.001) {
      float starRegion = smoothstep(0.46, 0.78, y) * (1.0 - smoothstep(0.0, r * 2.2, exp(-dist * 3.5)) * 0.45);
      vec2 sUv = vec2(vUv.x * uAspect + scrollParallax * 0.45, vUv.y);
      float s1 = starLayer(sUv, 52.0, uStarDensity * 0.16, uTime);
      float s2 = starLayer(sUv + vec2(3.1, 7.4), 108.0, uStarDensity * 0.11, uTime * 1.25);
      float cloudOcclusion = 1.0 - clamp(totalCloud * (0.45 + 0.45 * uCloudOpacity), 0.0, 0.88);
      float stars = (s1 + s2 * 0.7) * starRegion * cloudOcclusion;
      color += mix(vec3(0.86, 0.92, 1.0), uSunGlowColor, 0.15) * stars * 1.15;
    }

    float edgeSoft = 1.0 - 0.14 * smoothstep(0.42, 0.96, length(vUv - 0.5));
    color *= edgeSoft;

    gl_FragColor = vec4(color, uOpacity);
  }
`;

export function createSkyMaterial(options: SkyMaterialOptions = {}): BacklitSkyMaterial {
  const mood = options.mood ?? {};
  const uniforms: SkyUniforms = {
    uTime: { value: 0 },
    uZenithColor: { value: new THREE.Color(mood.zenithColor ?? '#0b142b') },
    uMidColor: { value: new THREE.Color(mood.midColor ?? '#283659') },
    uHorizonColor: { value: new THREE.Color(mood.horizonColor ?? '#e09e58') },
    uSunGlowColor: { value: new THREE.Color(mood.sunGlowColor ?? '#ffd996') },
    uHazeColor: { value: new THREE.Color(mood.hazeColor ?? '#a6826c') },
    uSunPosition: {
      value: new THREE.Vector2(mood.sunPosition?.[0] ?? 0.5, mood.sunPosition?.[1] ?? 0.24),
    },
    uSunRadius: { value: mood.sunRadius ?? 0.16 },
    uSunIntensity: { value: mood.sunIntensity ?? 1.1 },
    uEclipseRing: { value: mood.eclipseRing ?? 0.0 },
    uStarDensity: { value: mood.starDensity ?? 0.65 },
    uCloudOpacity: { value: mood.cloudOpacity ?? 0.32 },
    uPlanetRing: { value: mood.planetRing ?? 0.0 },
    uNebulaIntensity: { value: mood.nebulaIntensity ?? 0.0 },
    uNebulaColor: { value: new THREE.Color(mood.nebulaColor ?? mood.midColor ?? '#4a3070') },
    uOpacity: { value: options.opacity ?? 1.0 },
    uAspect: { value: 16 / 9 },
    uSkyScrollX: { value: 0.0 },
    uCardClipEnabled: { value: 0.0 },
    uCardClipBounds: { value: new THREE.Vector4(-100, -100, 100, 100) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: (options.opacity ?? 1.0) < 0.999,
    depthWrite: false,
    toneMapped: false,
  }) as BacklitSkyMaterial;

  material.userData = { isBacklitSky: true };
  return material;
}

export function updateSkyMaterial(
  mat: BacklitSkyMaterial,
  mood: SkyMoodSpec,
  time: number,
  opacity = 1.0,
  aspect = 16 / 9,
  skyScrollX = 0.0
): void {
  const u = mat.uniforms;
  u.uTime.value = time;
  u.uZenithColor.value.set(mood.zenithColor);
  u.uMidColor.value.set(mood.midColor);
  u.uHorizonColor.value.set(mood.horizonColor);
  u.uSunGlowColor.value.set(mood.sunGlowColor);
  u.uHazeColor.value.set(mood.hazeColor);
  u.uSunPosition.value.set(mood.sunPosition[0], mood.sunPosition[1]);
  u.uSunRadius.value = mood.sunRadius;
  u.uSunIntensity.value = mood.sunIntensity;
  u.uEclipseRing.value = mood.eclipseRing ?? 0.0;
  u.uStarDensity.value = mood.starDensity ?? 0.55;
  u.uCloudOpacity.value = mood.cloudOpacity ?? 0.32;
  u.uPlanetRing.value = mood.planetRing ?? 0.0;
  u.uNebulaIntensity.value = mood.nebulaIntensity ?? 0.0;
  u.uNebulaColor.value.set(mood.nebulaColor ?? mood.midColor);
  u.uOpacity.value = opacity;
  u.uAspect.value = aspect;
  u.uSkyScrollX.value = skyScrollX;
  mat.transparent = opacity < 0.999;
}

export function isBacklitSkyMaterial(
  mat: THREE.Material | null | undefined
): mat is BacklitSkyMaterial {
  return Boolean(mat && (mat as THREE.ShaderMaterial).isShaderMaterial && mat.userData?.isBacklitSky);
}
