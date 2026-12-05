import * as THREE from 'three';
import { createRng, randRange } from '../core/rng.ts';

export type ParticleKind =
  | 'embers'
  | 'sparks'
  | 'fireflies'
  | 'dust'
  | 'mist-wisps'
  | 'arrows'
  | 'pebbles'
  | 'rain'
  | 'snow'
  | 'bubbles'
  | 'shooting-stars';

export interface ParticleSystemOptions {
  kind: ParticleKind;
  count: number;
  bounds: { x: number; y: number; z: number };
  center?: [number, number, number];
  color?: THREE.ColorRepresentation;
  secondaryColor?: THREE.ColorRepresentation;
  size?: number;
  speed?: number;
  opacity?: number;
  intensity?: number;
  direction?: 1 | -1;
  seed?: number | string;
}

export interface DeterministicParticleSystem {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  setTime(t: number): void;
  setOpacity(opacity: number): void;
  setIntensity(intensity: number): void;
  dispose(): void;
}

const PARTICLE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uKind;
  uniform float uDirection;
  uniform vec3 uBounds;
  uniform vec3 uCenter;
  uniform float uSize;

  attribute vec3 aSeedPos;
  attribute vec4 aParams; // x: speedScale, y: phase, z: sizeScale, w: swirlAmp

  varying vec2 vUv;
  varying float vLife;
  varying float vTwinkle;
  varying float vMix;

  void main() {
    vUv = uv;
    float t = uTime * uSpeed * aParams.x + aParams.y * 17.31;
    vec3 pos = aSeedPos;
    float angle = 0.0;

    if (uKind < 0.5) {
      // Embers: upward drift with sinuous thermal curl & wrap
      float cycle = fract(aSeedPos.y * 0.5 + 0.5 + t * 0.14);
      pos.y = (cycle - 0.5) * uBounds.y;
      pos.x += sin(t * 1.4 + aParams.y * 6.28) * aParams.w * (0.4 + cycle);
      pos.z += cos(t * 1.1 + aParams.y * 9.42) * aParams.w * 0.35;
      vLife = sin(cycle * 3.14159265);
      vTwinkle = 0.72 + 0.28 * sin(t * 7.5 + aParams.y * 19.0);
    } else if (uKind < 1.5) {
      // Golden sparks: brisk upward & diagonal rise with bright burst
      float cycle = fract(aSeedPos.y * 0.5 + 0.5 + t * 0.26);
      pos.y = (cycle - 0.5) * uBounds.y;
      pos.x += sin(t * 2.8 + aParams.y * 12.5) * aParams.w * 1.2 + (cycle - 0.5) * 0.8;
      vLife = pow(sin(cycle * 3.14159265), 0.7);
      vTwinkle = 0.55 + 0.45 * sin(t * 13.0 + aParams.y * 23.0);
    } else if (uKind < 2.5) {
      // Fireflies: lazy figure-eight wandering & slow bioluminescent pulse
      pos.x += sin(t * 0.7 + aParams.y * 6.283) * aParams.w * 1.6;
      pos.y += sin(t * 1.15 + aParams.y * 3.141) * aParams.w * 0.9;
      pos.z += cos(t * 0.6 + aParams.y * 4.71) * aParams.w * 0.4;
      vLife = 0.85;
      vTwinkle = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(t * 2.1 + aParams.y * 17.0), 2.0);
    } else if (uKind < 3.5) {
      // Dust motes: gentle drifting suspension in light shafts
      pos.x += sin(t * 0.42 + aParams.y * 6.28) * aParams.w;
      pos.y += cos(t * 0.35 + aParams.y * 5.1) * aParams.w * 0.65;
      vLife = 0.9;
      vTwinkle = 0.5 + 0.5 * sin(t * 1.6 + aParams.y * 11.0);
    } else if (uKind < 4.5) {
      // Mist wisps: broad slow horizontal ribbon drift
      float cycleX = fract(aSeedPos.x * 0.5 + 0.5 + t * 0.045);
      pos.x = (cycleX - 0.5) * uBounds.x;
      pos.y += sin(t * 0.45 + aParams.y * 6.28) * aParams.w * 0.45;
      vLife = sin(cycleX * 3.14159265);
      vTwinkle = 0.8 + 0.2 * sin(t * 0.9 + aParams.y * 7.0);
    } else if (uKind < 5.5) {
      // Curved comet-trail flaming arrows: parabolic arc aligned to instantaneous tangent
      float cycle = fract(aSeedPos.x * 0.5 + 0.5 + t * 0.42);
      float arcX = (cycle - 0.5) * uDirection;
      float arcH = 4.0 * cycle * (1.0 - cycle);
      pos.x = arcX;
      pos.y = aSeedPos.y * 0.35 + (arcH - 0.35) * 1.1;
      float vx = uDirection * uBounds.x;
      float vy = 4.0 * (1.0 - 2.0 * cycle) * 1.1 * uBounds.y * 0.5;
      angle = atan(vy, vx);
      vLife = smoothstep(0.0, 0.08, cycle) * (1.0 - smoothstep(0.9, 1.0, cycle));
      vTwinkle = 0.78 + 0.22 * sin(t * 16.0 + aParams.y * 27.0);
    } else if (uKind < 6.5) {
      // Kicked-up hoof pebbles & dirt clods flying backward from hooves
      float cycle = fract(aSeedPos.x * 0.5 + 0.5 + t * 0.85);
      pos.x = -cycle * uDirection * 0.45 + aSeedPos.x * 0.5;
      pos.y = (cycle * (1.0 - cycle) * 2.2 - 0.4) * 0.5 + aSeedPos.y * 0.2;
      vLife = sin(cycle * 3.14159265);
      vTwinkle = 0.85;
    } else if (uKind < 7.5) {
      // Rain streaks: fast slanted downward fall
      float cycle = fract(aSeedPos.y * 0.5 + 0.5 - t * 1.15);
      pos.y = (cycle - 0.5) * uBounds.y;
      pos.x = aSeedPos.x * uBounds.x * 0.5 + (0.5 - cycle) * uDirection * 0.9;
      angle = -uDirection * 0.18;
      vLife = sin(cycle * 3.14159265);
      vTwinkle = 0.78;
    } else if (uKind < 8.5) {
      // Snowflakes: gentle downward float with lateral sinus drift
      float cycle = fract(aSeedPos.y * 0.5 + 0.5 - t * 0.12);
      pos.y = (cycle - 0.5) * uBounds.y;
      pos.x = aSeedPos.x * uBounds.x * 0.5 + sin(t * 1.2 + aParams.y * 6.283) * aParams.w * 0.75;
      vLife = sin(cycle * 3.14159265);
      vTwinkle = 0.65 + 0.35 * sin(t * 2.2 + aParams.y * 13.0);
    } else if (uKind < 9.5) {
      // Underwater bubbles: buoyant rise with harmonic wobble
      float cycle = fract(aSeedPos.y * 0.5 + 0.5 + t * 0.24);
      pos.y = (cycle - 0.5) * uBounds.y;
      pos.x = aSeedPos.x * uBounds.x * 0.5 + sin(t * 2.6 + aParams.y * 9.42) * aParams.w * 0.45;
      vLife = smoothstep(0.0, 0.12, cycle) * (1.0 - smoothstep(0.85, 1.0, cycle));
      vTwinkle = 0.85 + 0.15 * sin(t * 4.0 + aParams.y * 11.0);
    } else {
      // Shooting stars: periodic diagonal meteor streaks across high sky
      float cycle = fract(aParams.y + t * 0.18);
      float burst = clamp(cycle / 0.22, 0.0, 1.0);
      float isLit = step(cycle, 0.22);
      pos.x = (aSeedPos.x * 0.4 + (burst - 0.5) * uDirection * 0.9) * uBounds.x * 0.5;
      pos.y = (0.25 + aSeedPos.y * 0.25 - burst * 0.22) * uBounds.y * 0.5;
      angle = -uDirection * 0.32;
      vLife = isLit * sin(burst * 3.14159265);
      vTwinkle = 1.0;
    }

    vec3 worldCenter = uCenter + vec3(
      uKind > 0.5 && uKind < 4.5 ? pos.x * uBounds.x * 0.5 : pos.x,
      uKind < 1.5 ? pos.y : (uKind > 6.5 && uKind < 9.5 ? pos.y : pos.y * uBounds.y * 0.5),
      pos.z * uBounds.z * 0.5
    );
    if (uKind < 0.5 || (uKind > 3.5 && uKind < 4.5)) {
      worldCenter.x = uCenter.x + (uKind > 3.5 ? pos.x : pos.x * uBounds.x * 0.5);
    } else if ((uKind < 1.5 || uKind > 4.5) && uKind < 6.5) {
      worldCenter.x = uCenter.x + pos.x * (uKind > 4.5 && uKind < 5.5 ? uBounds.x : uBounds.x * 0.5);
    } else if (uKind > 6.5) {
      worldCenter.x = uCenter.x + pos.x;
    }

    vMix = fract(aParams.y * 3.71);
    float s = uSize * aParams.z * (uKind > 3.5 && uKind < 4.5 ? 6.5 : 1.0);
    vec2 quadScale = uKind > 9.5
      ? vec2(s * 7.5, s * 0.85)
      : uKind > 6.5 && uKind < 7.5
        ? vec2(s * 0.22, s * 3.2)
        : uKind > 5.5 && uKind < 6.5
          ? vec2(s * 0.45, s * 0.45)
          : uKind > 4.5 && uKind < 5.5
            ? vec2(s * 6.8, s * 1.65)
            : uKind > 3.5 && uKind < 4.5
              ? vec2(s * 2.8, s * 0.72)
              : vec2(s);

    float c = cos(angle);
    float sn = sin(angle);
    vec2 localP = vec2(position.x * quadScale.x, position.y * quadScale.y);
    vec2 rotated = vec2(localP.x * c - localP.y * sn, localP.x * sn + localP.y * c);
    vec3 vertexPos = worldCenter + vec3(rotated.x, rotated.y, 0.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vertexPos, 1.0);
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uOpacity;
  uniform float uBaseOpacity;
  uniform float uIntensity;
  uniform float uKind;

  varying vec2 vUv;
  varying float vLife;
  varying float vTwinkle;
  varying float vMix;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float radial;

    if (uKind > 9.5) {
      // Shooting star meteor tail + luminous head
      float tail = smoothstep(-1.0, 0.85, p.x) * smoothstep(0.24, 0.0, abs(p.y));
      float head = exp(-dot(vec2(p.x - 0.82, p.y), vec2(p.x - 0.82, p.y * 2.0)) * 28.0);
      radial = max(tail * 0.65, head * 1.35);
    } else if (uKind > 8.5) {
      // Translucent specular bubble ring
      float d = length(p);
      if (d > 1.0) discard;
      float rim = exp(-pow((d - 0.76) / 0.16, 2.0)) * 0.85;
      float glint = exp(-dot(p - vec2(-0.32, 0.34), p - vec2(-0.32, 0.34)) * 22.0) * 0.9;
      radial = clamp(rim + glint + (1.0 - d) * 0.12, 0.0, 1.0);
    } else if (uKind > 7.5) {
      // Soft feather snow mote
      float d = length(p);
      if (d > 1.0) discard;
      radial = smoothstep(1.0, 0.1, d) * 0.78;
    } else if (uKind > 6.5) {
      // Crisp rain streak
      float streak = smoothstep(0.45, 0.0, abs(p.x)) * (1.0 - abs(p.y));
      radial = streak * 0.62;
    } else if (uKind > 5.5) {
      // Dark/warm hoof pebble clod
      float d = length(p);
      if (d > 1.0) discard;
      radial = smoothstep(1.0, 0.25, d) * 0.9;
    } else if (uKind > 4.5) {
      // Crisp slender airborne arrow hairline with tiny warm tip accent
      float curveY = p.y - 0.24 * (1.0 - p.x) * (1.0 - p.x);
      float tailTaper = pow(smoothstep(-1.0, 0.72, p.x), 2.1);
      float thickness = mix(0.018, 0.062, smoothstep(0.35, 0.90, p.x));
      float shaft = smoothstep(thickness, 0.0, abs(curveY)) * tailTaper;
      float head = exp(-dot(vec2(p.x - 0.84, curveY), vec2(p.x - 0.84, curveY * 3.4)) * 34.0);
      radial = max(shaft * 0.75, head * 0.95);
    } else {
      float d = length(p);
      if (d > 1.0) discard;
      if (uKind > 3.5) {
        float falloff = smoothstep(1.0, 0.0, d);
        radial = falloff * falloff * 0.45;
      } else {
        float core = exp(-d * d * 7.5);
        float halo = smoothstep(1.0, 0.0, d) * 0.45;
        radial = core + halo;
      }
    }

    vec3 col = mix(uColorA, uColorB, vMix) * uIntensity;
    float alpha = radial * vLife * vTwinkle * uOpacity * uBaseOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const KIND_INDEX: Record<ParticleKind, number> = {
  embers: 0,
  sparks: 1,
  fireflies: 2,
  dust: 3,
  'mist-wisps': 4,
  arrows: 5,
  pebbles: 6,
  rain: 7,
  snow: 8,
  bubbles: 9,
  'shooting-stars': 10,
};

/**
 * Creates a GPU-instanced deterministic particle system whose motion depends solely on uTime.
 */
export function createParticleSystem(
  options: ParticleSystemOptions
): DeterministicParticleSystem {
  const {
    kind,
    count,
    bounds,
    center = [0, 0, 0],
    color = kind === 'dust' ? '#f5dca8' : kind === 'mist-wisps' ? '#c8b8a4' : '#ffab4c',
    secondaryColor = kind === 'mist-wisps' ? '#7a879e' : '#ffe29c',
    size = kind === 'dust' ? 0.055 : kind === 'mist-wisps' ? 0.42 : 0.09,
    speed = 1.0,
    opacity = 0.85,
    intensity = kind === 'mist-wisps' ? 0.95 : 1.65,
    direction = 1,
    seed = `particles-${kind}`,
  } = options;

  const rng = createRng(seed);
  const baseGeo = new THREE.PlaneGeometry(1, 1);
  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = baseGeo.index;
  instGeo.attributes.position = baseGeo.attributes.position;
  instGeo.attributes.uv = baseGeo.attributes.uv;
  instGeo.instanceCount = count;

  const seedPositions = new Float32Array(count * 3);
  const params = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    seedPositions[i * 3 + 0] = randRange(rng, -1, 1);
    seedPositions[i * 3 + 1] = randRange(rng, -1, 1);
    seedPositions[i * 3 + 2] = randRange(rng, -1, 1);

    params[i * 4 + 0] = randRange(rng, 0.7, 1.35);
    params[i * 4 + 1] = rng();
    params[i * 4 + 2] = randRange(rng, 0.55, 1.45);
    params[i * 4 + 3] = randRange(rng, 0.18, 0.65);
  }

  instGeo.setAttribute('aSeedPos', new THREE.InstancedBufferAttribute(seedPositions, 3));
  instGeo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 4));
  // Large bounding sphere prevents accidental frustum culling during camera moves
  instGeo.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(center[0], center[1], center[2]),
    Math.max(bounds.x, bounds.y, bounds.z) + 12
  );

  const material = new THREE.ShaderMaterial({
    vertexShader: PARTICLE_VERT,
    fragmentShader: PARTICLE_FRAG,
    transparent: true,
    depthWrite: false,
    blending:
      kind === 'mist-wisps' || kind === 'pebbles' || kind === 'rain'
        ? THREE.NormalBlending
        : THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uSpeed: { value: speed },
      uKind: { value: KIND_INDEX[kind] },
      uDirection: { value: direction },
      uBounds: { value: new THREE.Vector3(bounds.x, bounds.y, bounds.z) },
      uCenter: { value: new THREE.Vector3(center[0], center[1], center[2]) },
      uSize: { value: size },
      uColorA: { value: new THREE.Color(color) },
      uColorB: { value: new THREE.Color(secondaryColor) },
      uOpacity: { value: 1.0 },
      uBaseOpacity: { value: opacity },
      uIntensity: { value: intensity },
    },
  });

  const mesh = new THREE.Mesh(instGeo, material);
  mesh.name = `Particles_${kind}`;
  mesh.frustumCulled = false;
  mesh.userData.castShadow = false;

  return {
    mesh,
    material,
    setTime(t: number) {
      material.uniforms.uTime.value = t;
    },
    setOpacity(nextOpacity: number) {
      material.uniforms.uBaseOpacity.value = nextOpacity;
    },
    setIntensity(nextIntensity: number) {
      material.uniforms.uIntensity.value = nextIntensity;
    },
    dispose() {
      baseGeo.dispose();
      instGeo.dispose();
      material.dispose();
    },
  };
}
