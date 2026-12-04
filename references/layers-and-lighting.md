# Layers, Rim Lighting, Procedural Shaders & Velvet Curtains

Reference for `engine/core/stage.ts`, `engine/core/lighting.ts`, `engine/core/post.ts`, `engine/shaders/*.glsl.ts`, and `createTheaterCurtains` in `engine/procedural/architecture.ts`.

---

## 1. The 15-Plane Z-Axis Cinema Stack (`P00..P14`)

Defined in `engine/core/types.ts` (`PLANE15_ORDER`, `PLANE15_Z_DEPTHS`, `PLANE15_PARALLAX`, `DEFAULT_PLANE15_HAZE`). The camera looks from positive `Z` toward `-Z`. Legacy V1/V2 9-plane IDs (`L0_SKY..L8_PROSCENIUM`) remain mapped via `LEGACY_TO_PLANE15` and `resolvePlaneId15(plane)`.

| Plane ID (`PlaneId15`) | Index | Z Depth | Parallax | Default Haze | Recommended Content |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `P00_SKY_DOME` | 0 | `-72.0` | `0.06` | `0.00` | `createSkyMaterial` full-bleed backlit sky, sun/moon/nebula core, stars, clouds |
| `P01_FAR_PEAKS_A` | 1 | `-62.0` | `0.14` | `0.72` | Distant mountain ridges, orbital rings, oceanic horizon mesas (highest haze) |
| `P02_FAR_PEAKS_B` | 2 | `-54.0` | `0.22` | `0.56` | Secondary far mountain ranges, distant megastructures, monolith silhouettes |
| `P03_FAR_MIST` | 3 | `-48.0` | `0.30` | `0.00` | Deep valley/atmospheric mist ribbons separating distant peaks |
| `P04_DISTANT_FORTRESS` | 4 | `-42.0` | `0.38` | `0.44` | Far citadels, spaceport spires, lighthouses, distant viaducts |
| `P05_MID_FAR_PEAKS` | 5 | `-35.0` | `0.48` | `0.31` | Mid-far crags, ruins, canyon walls, tree-line ridges |
| `P06_MID_MIST_GODRAYS` | 6 | `-29.0` | `0.58` | `0.00` | `createVolumetricMistMaterial` far/near ribbons + `createGodRayMaterial` light shafts |
| `P07_REAR_ACTION` | 7 | `-22.0` | `0.72` | `0.16` | Flanking riders/escorts, rear guards, distant flying creatures, patrolling vessels |
| `P08_MID_TERRAIN` | 8 | `-16.0` | `0.85` | `0.09` | Midground terrain terraces, gatehouses, arches, bridges; receives `P09 -> P08` cast shadows |
| `P09_HERO_ACTION` | 9 | `-10.0` | `1.00` | `0.02` | Primary walkable `WalkHeightFn` terrain, `HeroRig`, companion rigs, focal props |
| `P10_PROJECTILES_FX` | 10 | `-6.0` | `1.08` | `0.00` | Structural projectiles, `CometArrowMaterial`, `StarburstImpactMaterial`, `FireFlameMaterial`, embers |
| `P11_NEAR_MIST_SMOKE` | 11 | `-3.0` | `1.14` | `0.00` | Near drifting smoke wisps, `SmokePlumeMaterial`, `TransitionMistVeil` foreground cloaks |
| `P12_FORE_ROCKS_ROOTS` | 12 | `+0.5` | `1.24` | `0.008` | Deep `#030305` foreground rocks, gnarled roots, brambles, low framing monoliths |
| `P13_FORE_TREES_CANOPY` | 13 | `+3.2` | `1.34` | `0.00` | Nearest `#030305` framing trees, hanging vines, corner canopy valances |
| `P14_THEATER_CURTAINS` | 14 | `+6.0` | `0.00` | `0.00` | Camera-locked woven velvet curtains (`createTheaterCurtains`), opening/closing title cards |

### Legacy 9-Plane Aliases (`LEGACY_TO_PLANE15`)
- `L0_SKY -> P00_SKY_DOME`, `L1_HORIZON -> P01_FAR_PEAKS_A`, `L2_FAR_VALLEY -> P04_DISTANT_FORTRESS`
- `L3_MID_MIST -> P06_MID_MIST_GODRAYS`, `L4_MID_ARCH -> P08_MID_TERRAIN`, `L5_HERO -> P09_HERO_ACTION`
- `L6_NEAR_ARCH -> P12_FORE_ROCKS_ROOTS`, `L7_FORE_FRAME -> P13_FORE_TREES_CANOPY`, `L8_PROSCENIUM -> P14_THEATER_CURTAINS`

### `StageManager` (`engine/core/stage.ts`)
- `getPlaneGroup(plane)` / `addToPlane(plane, obj)`: attaches persistent meshes across the whole timeline (`P00_SKY_DOME`, `P14_THEATER_CURTAINS`, or continuous single-take worlds).
- `getScenePlaneGroup(sceneId, plane)` / `addToPlane(plane, obj, sceneId)`: scopes geometry to a specific scene so transition operators can translate/swap scene groups cleanly.
- `setDebugMode(mode: DebugMode)`:
  - `'normal'`: standard multiplane rendering on `#030305` background; `P14_THEATER_CURTAINS` tracks camera offset (`CURTAIN_CAMERA_OFFSET = 6.5`).
  - `'exploded'`: orbits camera `38°` off-axis (`#14171f` backdrop) and enables `uCardClipEnabled` / `uCardClipBounds` so every plane `P00..P14` renders as a bordered physical theater card.
  - `'layer:0'`..`'layer:14'`: isolates a single plane on `#4a4a50` neutral diagnostic grey for `5×3` anatomy inspection (`layers_5x3.png`).
- **Offscreen Cast Shadow Pass (`P09 -> P08`):** `StageManager` renders a `512×288` orthographic shadow mask from the primary `castsShadow: true` torch/lantern/beacon onto `P08_MID_TERRAIN` meshes with `receiveCastShadow: true`.

---

## 2. `ShadowSilhouetteMaterial` (`engine/shaders/silhouette.glsl.ts`)

Factory: `createShadowSilhouetteMaterial(options?: ShadowSilhouetteOptions)`.

### Base Velvet & Atmospheric Z-Haze
- Base silhouette color defaults to `SILHOUETTE_BASE_HEX = '#030305'`.
- `LightingRig` computes per-plane haze via `getPlaneHazeAmount(plane, fogDensity)` (overridable via `material.userData.hazeOverride`).
- Vertical haze gradient blends `uHazeColor` (lower valley warmth/mist) into `uHazeTopColor` (upper peak cool slate/indigo) along `smoothstep(-0.2, 5.2, vWorldPos.y)`.

### Directional Top-Only Rim Lighting & Local Point/Spot Lights
- **Horizon Backlight Rim:** Computed from Fresnel (`pow(1.0 - ndotv, uRimPower)`), edge grazing (`1.0 - abs(N.z)`), and sun alignment (`dot(N, normalize(uSunDir))`).
  - For painted/textured RGBA quads (`uColorMap`), `ShadowSilhouetteMaterial` samples upward (`+Y`) and sun-side (`uSunDir.x`) alpha neighbors to produce **directional top-only rim lighting** (`topEdge * groundClear`), preventing unnatural neon bottom-rim outlines on grounded characters and structures.
- **Up to 6 Dynamic Local Lights (`MAX_LOCAL_LIGHTS = 6`):**
  - Supports omnidirectional point lights AND directional spotlight cones (`spotDir`, `spotAngle`, `spotSoftness` in `LocalLightSpec`) for torches, searchlights, engines, lanterns, or braziers.
  - Projects grazing rim spill, procedural surface specular/cavity relief, and proximity bounce onto nearby planes, attenuated by the `P09 -> P08` cast shadow mask.

### 9 Material Surface Classes (`MaterialClass`)
Set via `materialClass` option or per-vertex `aSurfaceType` attribute (`tagSilhouetteGeometry(..., { surfaceType })`). Surface relief reveals subtly **only in lit firelight/rim zones** while unlit cores stay pure velvet `#030305`:
- `'velvet-paper'` (`0.0`) — crisp cardstock cutout (default for actors, canopies, props)
- `'stone-strata'` / `'rock-strata'` (`1.0`) — horizontal stratified masonry & crag ridges
- `'gnarled-bark'` (`2.0`) — vertical twisted wood grain on trunks & boughs
- `'carved-wood'` (`3.0`) — timber planks, bridge rails, observatory beams
- `'hammered-metal'` / `'burnished-armor'` (`4.0`) — sharp specular catch (`specPow = 26.0`) on blades, hulls, armor, portcullis iron
- `'woven-felt'` (`5.0`) — soft fabric nap on cloaks, banners, tunics
- `'velvet-curtain'` (`6.0`) — heavy stage drapery fold catch along inner stage edge

### Emissive, Wind & Luminance-Gated Cardstock Tooth
- **`emissiveMode`:** `'none' | 'uniform' | 'uv-rect' | 'vertex-attr'` (`aEmissive` `[0..1]`). Set `emissiveIntensity >= 1.2–1.8` to trigger selective HDR bloom.
- **Height-Weighted Wind Sway:** `windStrength`, `windFreq`, `windPhase`, `windBaseY`, `windHeightScale`, or `useWindAttr: true` with `aWindWeight`. Anchors roots at `0` sway while upper branches/grass tips sway smoothly.
- **Luminance-Gated Paper Tooth (`uToothAmount`):** Attenuated by `smoothstep(0.008, 0.11, surfaceLuma)` so `#030305` foreground shadows remain velvety dark with zero grey speckle.

---

## 3. Procedural Sky, Mist, God-Rays, Fire & Smoke Shaders

### `BacklitSkyMaterial` (`engine/shaders/sky.glsl.ts`)
Factory: `createSkyMaterial(options?: SkyMaterialOptions)` driven by `SkyMoodSpec`:
- `zenithColor`, `midColor`, `horizonColor`, `sunGlowColor`, `hazeColor`
- `sunPosition` (normalized `[0..1, 0..1]` UV), `sunRadius`, `sunIntensity`, `eclipseRing` (optional glowing corona ring), `starDensity`, `cloudOpacity`, `fogDensity`
- Supports continuous horizontal parallax drift via `LightingRig.setSkyScrollX(scrollX)` and aspect-aware sun disc circularity via `uAspect`.
- **Contrast Discipline:** Keep `zenithColor` dark enough on twilight/space/night scenes (`#04081a`–`#121a32`) so `P00` vs `P13` contrast exceeds `20` luma units and stars read crisply.

### Atmospheric & VFX Shaders (`engine/shaders/mist.glsl.ts`)
| Factory | Purpose | Key Options |
| :--- | :--- | :--- |
| `createVolumetricMistMaterial` | Domain-warped FBM mist ribbons with 4-edge soft UV fade (zero quad borders) & local light scatter | `color`, `secondaryColor`, `backlightColor`, `opacity`, `speed`, `scale`, `heightFade`, `seed`, `receiveCastShadow` |
| `createGodRayMaterial` | Diagonal `AdditiveBlending` light shafts on `P06_MID_MIST_GODRAYS` with shimmer & fan falloff | `color`, `opacity`, `angle`, `shimmer`, `seed` |
| `createTorchConeMaterial` | Directional flickering light cone for torches, headlamps, searchlights | `color`, `secondaryColor`, `opacity`, `spread`, `flickerSpeed`, `seed` |
| `createCometArrowMaterial` | Curved luminous projectile streak with bright core & tapering ember tail | `headColor`, `tailColor`, `opacity`, `seed` |
| `createStarburstImpactMaterial` | Multi-ray radial impact flash (`rays`, `coreColor`, `sparkColor`) | `coreColor`, `sparkColor`, `opacity`, `rays`, `seed` |
| `createSmokePlumeMaterial` | Rising billowing FBM smoke plume tinted by bottom ember bounce | `smokeColor`, `emberTint`, `opacity`, `speed`, `seed` |
| `createFireFlameMaterial` | Animated multi-tongue flickering flame shader for braziers, torches, thrusters | `intensity`, `windLean`, `coreColor`, `midColor`, `tipColor`, `seed` |

---

## 4. Scene-Adaptive Woven Velvet Theater Curtains (`P14_THEATER_CURTAINS`)

Factory: `createTheaterCurtains(undefined, options)` + `createVelvetCurtainMaterial()` (`engine/procedural/architecture.ts`).

- **Physical Pleated Geometry:** Left/right draped curtain panels (`26×28` grid) with gravity row drag, opening wave ripples, center-seam anti-Z-fighting offset, outer matte aperture frame, and a retracting top cloth header (`valanceMesh`) that lifts cleanly upward off-frame as `openFrac` moves from `0.0` (closed) to `1.0` (open).
- **Woven Micro-Grain Shader:** Procedural warp + weft + nap noise (`185.0` / `235.0` spatial frequency) with symmetric fold shading (`if (n.z < 0.0) n = -n` so left and right panels shade identically) and warm inner-edge bounce from the illuminated stage (`uStageGlow`).
- **Scene-Adaptive Palette (`setPalette`):** `StoryDirector` derives dark velvet `valley`, `mid`, `highlight`, and `stageGlow` colors from `firstSky` (`zenithColor`, `horizonColor`, `sunGlowColor`) — or any custom scene mood via `theaterCurtains.setPalette({ valley, mid, highlight, stageGlow })` (e.g., deep indigo velvet for deep-space, crimson-espresso for historical drama, slate-teal for oceanic noir).
- **Multi-Aspect Framing (`setAperture`):** `StoryDirector` calls `theaterCurtains.setAperture({ openingWidth, openingHeight, outerWidth, outerHeight, curtainWidth })` (`CurtainApertureOptions`) dynamically from the active camera FOV and aspect ratio (`curtainWidth ~2.5%` of frustum width when open) and retracts the top header cleanly upward so `16:9`, `9:16`, and `1:1` frames are never pinched or letterboxed.

---

## 5. `LightingRig` & `PostPipeline`

- **`LightingRig` (`engine/core/lighting.ts`):**
  - `setMoodState(time, skyFrom, mistFrom, lightsFrom, skyTo, mistTo, lightsTo, mixFactor, extraLights)` smoothly blends `mixSkyMood`, `mixMistSpec`, and `mixLocalLights` (deterministic flicker via `flickerAmp` / `flickerFreq`), updating all registered `ShadowSilhouetteMaterial`, `BacklitSkyMaterial`, `VolumetricMistMaterial`, and `GodRayMaterial` uniforms every frame.
- **`PostPipeline` (`engine/core/post.ts`):**
  - HalfFloat HDR `EffectComposer` + `UnrealBloomPass` (selective `bloomThreshold = 0.82`) + custom `SHADOW_THEATER_POST_SHADER` implementing ACES filmic tone mapping with soft highlight shoulder (`< 1%` highlight clip), rack-focus blur (`setRackBlur`), lens vignette, and luminance-gated post-sRGB grain (`0.0075` gated above shadow floor `smoothstep(0.08, 0.45, luma)`).
