# Native Multi-Aspect Framing (`16:9`, `9:16`, `1:1`), Camera & Transitions

Reference for `engine/core/aspect.ts`, `engine/director/director.ts`, and `engine/director/transitions.ts`.

---

## 1. Native Multi-Aspect Architecture (Zero Squeeze, Zero Crop, Zero Black Bars)

**Iron Rule:** Never squeeze, letterbox, or center-crop a `16:9` widescreen render into `9:16` or `1:1`. Every film must be designed natively for its chosen `AspectPreset` (`'16:9' | '9:16' | '1:1'`) across sky gradient elevation, architectural height, hero horizontal lead, curtain proportions, and title placement.

### `AspectProfile` (`engine/core/aspect.ts`)

| Preset | Default Size | `fovScale` | `zPullback` | `horizontalCenterWeight` | `verticalFramingBias` | `curtainWidthRatio` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `'16:9'` | `1920×1080` | `1.00` | `0.00` | `0.00` | `0.00` | `0.025` (2.5%) |
| `'9:16'` | `1080×1920` | `1.34` | `+1.35` | `0.85` | `+0.28` | `0.025` (2.5%) |
| `'1:1'` | `1080×1080` | `1.16` | `+0.65` | `0.45` | `+0.14` | `0.025` (2.5%) |

- **`resolveAspectProfile(width, height, preset?)`:** Derives `AspectProfile` deterministically from viewport dimensions and optional `?aspect=16:9|9:16|1:1` URL param / `--aspect` CLI flag.
- **`adaptCameraForAspect(pose: CameraPose, profile: AspectProfile)`:**
  - `16:9`: Preserves exact authored camera coordinates and horizontal lead.
  - `9:16`: Blends `camera.position.x` `85%` toward `lookAt.x` (`horizontalCenterWeight = 0.85`) so lead characters and mounts stay centered in the narrow vertical corridor, lifts `posY` by `+0.28` (`verticalFramingBias`), pulls Z back by `+1.35`, and expands vertical FOV (`fov * 1.34`, clamped `[26, 72]`) so sky zenith and foreground terrain fill `100%` edge-to-edge.
  - `1:1`: Balances centering (`0.45`), vertical lift (`+0.14`), and FOV expansion (`1.16`).

### Creative Direction Per Aspect Ratio

1. **`16:9` Widescreen Cinema (`1920×1080`):**
   - Stage sweeping horizontal panoramas, long viaducts/bridges, cavalry/caravan travel spans, and asymmetric rule-of-thirds camera lead (`camera.position.x` trailing or leading `lookAt.x`).
   - Frame left/right foreground `P13_FORE_TREES_CANOPY` wings generously without crowding the middle two-thirds.
2. **`9:16` Portrait Vertical (`1080×1920` — Reels / Shorts / TikTok):**
   - Exploit verticality: tall cliffside citadels, towering trees, soaring aerial creatures, ascending god-rays, orbital elevators, and higher sky-dome gradients (`sunPosition` around `y = 0.30–0.42`).
   - Keep active hero-to-companion X spacing tight (`<= 3.5` world units) during key dramatic beats so both subjects remain crisp inside the vertical frame.
   - Use `ctx.aspectProfile.isPortrait` inside `world.update(ctx)` if an ornament, title card, or wing tree should reposition subtly for portrait readability.
3. **`1:1` Square (`1080×1080` — Feeds / Editorial):**
   - Compose symmetrical or centered monumental silhouettes (arched portals, eclipse moons, duels, observatories) with clean vertical breathing room above and grounded strata below.

### Dynamic Sky, Mist & Curtain Scaling
- `StoryDirector` scales `P00_SKY_DOME`, `P03_FAR_MIST` / `P06_MID_MIST_GODRAYS`, `TransitionMistVeil`, and `P14_THEATER_CURTAINS` aperture dynamically to the active camera FOV and aspect ratio (`setSize(w, h)`, `setAspectPreset(preset)`).
- `createTheaterCurtains` keeps edge drapes slender (`curtainWidth ~2.5%` of frustum width when open) and retracts the top header cleanly upward so `9:16` and `1:1` frames are never pinched or letterboxed.

---

## 2. `StoryDirector`, Camera Splines & Lead/Crane/Shake Math (`engine/director/director.ts`)

### Keyframe, Continuous Splines & 9 Camera Move Operators (`engine/director/camera.ts`)
- **Scene Keyframes (`WorldSceneSpec`):** Define `cameraStart` and `cameraEnd` (`CameraKeyframe`: `position`, `lookAt`, `fov`, optional `roll`, `focusZ`, `swayAmp`, `swayFreq`).
- **9 Camera Move Operators (`evaluateCameraMove(spec, t)`):** Compose `'lateral-pan'`, `'dolly-in'`, `'z-tunnel-flythrough'`, `'dolly-out-reveal'`, `'crane-up'`, `'crane-down'`, `'orbit-arc'`, `'dutch-push'`, or `'static-diorama'` cleanly inside `BuiltWorld.evaluateCamera(t)`.
- **Z-Corridor Readiness (`zCorridorParting: true`, `roll`, `focusZ`):**
  - `P14_THEATER_CURTAINS` locks at `CURTAIN_CAMERA_OFFSET = 1.2` with `depthTest: false` + `renderOrder = 999`, so curtains stay in front even when flying deep to `Z = -40`.
  - Planes within `distToCam < 4.8` smoothly part outward (`zCorridorParting: true`) and fade (`smoothstep(0.75, 2.6, distToCam)`) before hiding at `0.55`, eliminating near-clip pops.
  - Atmospheric Z-haze dynamically clears as `camera.position.z` approaches distant planes (`P04..P08`), and `focusZ` drives subtle plane-aware focus softness (`uFocusBlur`).
- **Continuous Single-Take Camera (`BuiltWorld.evaluateCamera(t)`):** For unbroken single-take journeys (`continuous: true`), evaluate `x(t)` directly from the hero's travel curve plus controlled **horizontal lead**, **vertical crane**, and **impact shake**:
  - **Horizontal Lead:** `camX = heroX + leadOffset(t)` (e.g., `+1.8..+2.8` ahead of travel direction in `16:9`; automatically centered by `adaptCameraForAspect` on `9:16`).
  - **Vertical Crane:** Smooth `smootherstep` elevation climb over ridges, canyons, or towers (`camY` rising while `lookAt.y` tracks summit landmarks).
  - **Damped Impact Shake:** Pure closed-form damped sinusoid triggered strictly from event timestamps (`dt = t - tImpact`):
    ```ts
    const shakeY = dt > 0 && dt < 0.85
      ? Math.sin(dt * 42.0) * Math.exp(-dt * 5.2) * 0.11
      : 0;
    ```
    Never accumulate velocity or random offsets across frames.

---

## 3. All 8 Multiplane Transition Operators (`engine/director/transitions.ts`)

`evaluateTransition(spec: TransitionSpec, t: number)` returns a deterministic `TransitionFrame` (`cameraZPush`, `cameraXShift`, `cameraFovDelta`, `veilDensity`, `veilColor`, `moodMix`, `rackBlur`, and per-plane `planeTransforms`).

### Anti-Double-Exposure Invariant
Never crossfade two scenes' silhouette planes (`P04..P13`) at `0.5 / 0.5` alpha simultaneously — overlapping backlit cutouts produce muddy grey X-ray ghosts. Keep silhouettes opaque (`1.0` or `0.0`) and conceal swaps behind physical occluders or peak luminous mist.

| `TransitionKind` | Behavior | Best Used For |
| :--- | :--- | :--- |
| `'z-flythrough'` | Camera pushes forward along `-Z` (`cameraZPush = -3.6 * sin(π·eased)`), foreground `P11..P13` wings part wide, incoming stage emerges behind luminous mist peak (`rawProgress >= 0.48`). | Entering citadels, portals, valleys, or space stations |
| `'mist-veil-wipe'` | Sweeps dual-layer FBM `TransitionMistVeil` across `P06` & `P11` (`veilDensity` peaking at `0.62`) with gentle lateral shift (`cameraXShift`). | Atmospheric scene changes across fog, storm, or ocean |
| `'stage-wings-slide'` | Physical `P11..P13` foreground framing wings slide off-stage (`travel = 15..21`) while wide `P03..P10` stages stay anchored (`±2.4`) and swap crisply behind mist peak. | Classic theatrical curtain/wing scene shifts (requires wide terrain bounds `±24..28` so no vertical cut edges cross center) |
| `'palette-mood-morph'` | Smoothly morphs `SkyMoodSpec`, `MistSpec`, and `LocalLightSpec[]` with subtle zoom (`cameraFovDelta = -2.0 * bell`). | Time-of-day shifts (dusk -> eclipse -> dawn) over continuous ground |
| `'depth-rack-bridge'` | Combines `-Z` push (`-2.2`), optical rack-focus blur (`rackBlur` up to `0.85`), and Z-plane scaling to promote a distant landmark (`P04`) into `P09_HERO_ACTION`. | Pulling distant towers, moons, or ships into hero focus |
| `'occluder-wipe'` | Zero opacity cuts: a continuous single-take camera glides past a close `P12`/`P13` monolith, pillar, or banner while sky & mood morph behind the occluder (`veilDensity = 0.24`). | Unbroken single-take lateral journeys |
| `'smoke-gate-charge'` | Single-take `-Z` charge (`-2.2`) + wide FOV surge (`+3.6°`) through billowing smoke/fire haze with `rackBlur = 0.0` (razor-sharp action). | Breaching gates, storming asteroid fields, dramatic entrances |
| `'ridge-crane-ascend'` | Single-take vertical crane climb + forward Z-push (`-1.8`) and wide dawn/vista reveal (`moodMix` across `[0.18, 0.85]`). | Cresting mountain ridges, surfacing from abyss, final reveal |

---

## 4. `window.__shadowStage` API Contract (`engine/core/types.ts`)

Every world mounts `window.__shadowStage` (`ShadowStageAPI`):

```ts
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
```

URL query parameters supported by `templates/src/main.ts`:
- `?aspect=16:9|9:16|1:1` — locks viewport aspect preset & resizes `StoryDirector`
- `?capture=1` — hides interactive browser HUD for clean Playwright captures
- `?t=<seconds>` — boots directly at a specific timestamp
