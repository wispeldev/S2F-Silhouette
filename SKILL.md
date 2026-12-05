---
name: S2F-Silhouette
description: >-
  Universal Creative Director's 15-plane backlit 2.5D shadow-theater cinema studio in Three.js/WebGL for ANY story genre (space/sci-fi, fantasy, historical war, noir mystery, oceanic expedition, folklore, cyberpunk) across native 16:9 widescreen, 9:16 portrait (Reels/Shorts/TikTok with zero black bars), and 1:1 square framing. Features P00..P14 Z-depth stack, Z-corridor proximity auto-parting & dynamic Z-haze for deep flythroughs, 9 cinematic camera moves + roll & focusZ, directional top-only rim lighting, overlay-locked woven velvet curtains, procedural R/G brush-stroke title reveals, planetary rings/nebulae/rain/snow/bubbles, articulated IK humanoid/quadruped/winged/vehicle rigs, TerrainContactSolver + deformable bridges, splintering trees & collapsing masonry, keyless CC0/MIT assets, 48 kHz -16 LUFS Web Audio synthesis across 25 cues + voiceover sidechain ducking + UTF-8 subtitles, and deterministic H.264/H.265 1080p/4K MP4 export. Enforces a mandatory 3-gate human-in-the-loop workflow (story.md -> real WebGL PNG storyboard -> final render). Invoke with /S2F-Silhouette or when asked to create any shadow-theater film, multiplane silhouette animation, or backlit diorama story.
license: AGPL-3.0
compatibility: >-
  Requires Node.js 20+, Vite, Three.js, local Chromium/Chrome/Edge (via playwright-core), and FFmpeg/ffprobe on PATH for deterministic H.264 + -16 LUFS audio muxing. Zero Python or paid APIs required.
metadata:
  author: Korhan & Contributors
  version: "0.0.2"
---

# S2F-Silhouette

**S2F-Silhouette is a universal Creative Director's 15-plane backlit shadow-theater studio — NEVER hardcoded to any single demo story.** Any film (deep-space odyssey, historical siege, oceanic expedition, noir mystery, folklore fable, fantasy quest, or cyberpunk chase) is directed fresh by applying this skill to a clean scaffolded project.

Every shot renders pure `#030305` velvet silhouettes and luminous atmospheric gradients across **15 physical Z-depth planes (`P00_SKY_DOME` at `Z = -72` through `P14_THEATER_CURTAINS` at `Z = +6.0`)**, exposes a deterministic `window.__shadowStage` API, synthesizes 48 kHz stereo Web Audio with Hall IR reverb, and enforces quantitative + visual inspection gates before final MP4 export.

---

## 1. Native Multi-Aspect Architecture (`16:9`, `9:16`, `1:1`)

**CRITICAL RULE — NEVER squeeze, letterbox, or center-crop `16:9` into `9:16` or `1:1`.** Every film MUST be composed natively for its chosen `AspectPreset` (`'16:9' | '9:16' | '1:1'`):

1. **Sky Dome Gradient Elevation (`P00_SKY_DOME`):** Raise `sunPosition.y` (`0.30–0.44`) and expand upper zenith/mid color bands on `9:16` so tall portrait skies feel monumental from bottom crags to zenith stars with zero top/bottom gaps.
2. **Vertical vs Horizontal Architecture Scale:**
   - On **`16:9` (`1920×1080`)**: Use wide viaducts, suspension bridges, sweeping ridges, and horizontal travel spans (`X` travel).
   - On **`9:16` (`1080×1920`)**: Emphasize tall towers, cliffside citadels, towering trees, orbital elevators, diving submersibles, and soaring aerial paths; keep hero-to-companion X spacing compact (`<= 3.5` world units) during dramatic beats.
   - On **`1:1` (`1080×1080`)**: Favor centered symmetrical portals, eclipse moons, duels, and balanced vertical breathing room.
3. **Hero Horizontal Camera Lead (`adaptCameraForAspect`):** `engine/core/aspect.ts` automatically centers camera X lead toward `lookAt.x` (`horizontalCenterWeight: 0.85` on `9:16`, `0.45` on `1:1`, `0.0` on `16:9`), adjusts `verticalFramingBias`, pulls `Z` slightly back, and scales vertical FOV (`1.34×` on `9:16`, `1.16×` on `1:1`) so stage width stays readable while expanding sky/foreground height.
4. **Curtain Drape Proportions (`P14_THEATER_CURTAINS`):** `StoryDirector` scales curtain aperture and `curtainWidth` (`~2.5%` of viewport frustum width) dynamically to the active aspect ratio so side drapes frame cleanly without pinching a narrow `9:16` viewport.
5. **Title & Calligraphy Layout:** Size opening curtain titles and in-world brush-stroke callouts inside safe central margins (`<= 75%` of `aspectProfile` inner opening width) so text never clips behind `9:16` drapes.

> Read [references/aspect-and-camera.md](references/aspect-and-camera.md) for `AspectProfile`, camera lead/crane/shake math, and all 8 multiplane transitions.

---

## 2. Studio Creative Systems & Reference Routing

Combine these engine systems freely to serve the story's genre, era, and mood:

| Studio System | Capabilities | Reference | Engine / Script |
| :--- | :--- | :--- | :--- |
| **Native Aspect, Z-Corridor Camera & 8 Transitions** | `resolveAspectProfile`, `adaptCameraForAspect`, `evaluateCameraMove` (**9 moves**: `lateral-pan`, `dolly-in`, `z-tunnel-flythrough`, `dolly-out-reveal`, `crane-up`, `crane-down`, `orbit-arc`, `dutch-push`, `static-diorama`), `roll`, `focusZ`, Z-corridor proximity auto-parting & near-fade, 8 transition operators | [aspect-and-camera.md](references/aspect-and-camera.md) | `engine/core/aspect.ts`, `engine/director/camera.ts`, `director.ts`, `transitions.ts` |
| **15-Plane Stack, Dynamic Rim & Multi-Genre Shaders** | `P00..P14`, dynamic camera-distance Z-haze, `uFocusBlur`, `ShadowSilhouetteMaterial` (9 `MaterialClass` reliefs, dynamic `shadowCasterPlane`/`shadowReceiverPlanes`), `BacklitSkyMaterial` (+ `planetRing`, `nebulaIntensity`), `VolumetricMistMaterial`, `GodRayMaterial`, overlay-locked `createTheaterCurtains` | [layers-and-lighting.md](references/layers-and-lighting.md) | `engine/core/stage.ts`, `lighting.ts`, `post.ts`, `engine/shaders/*.glsl.ts` |
| **IK Rigs, Quadrupeds, Vehicles, Wings & Cloth** | Closed-form 2-bone IK `createHeroRig` / `updateHeroGait`, `createWarriorSilhouetteRig`, `createWarhorseRig`, `createBozkurtWolfRig`, `createQuadrupedCaravanRig`, `createProceduralOwlRig`, `createSideProfileEagleRig`, **`createVehicleMotionRig`** (`starship`, `submarine`, `train`, `boat`), `cloth.ts` cloaks/banners & `updateBridgePlankDeflection` | [motion-and-rigs.md](references/motion-and-rigs.md) | `engine/motion/rig.ts`, `gait.ts`, `creature.ts`, `vehicle.ts`, `cloth.ts`, `engine/core/rng.ts` |
| **Terrain, Destruction, Titles & Multi-Genre FX** | `TerrainContactSolver` + `createCompositeWalkHeight`, `createGnarledTree`, `createSplinteringTree`, `createFortressGatehouse`, `createObservatorySpire`, `createGothicLancetHall`, `createSuspensionBridge`, `createStylizedWaves`, **11 particle modes** (`rain`, `snow`, `bubbles`, `shooting-stars`, etc.), structural projectiles, R/G brush-stroke reveals | [procedural-worldbuilding.md](references/procedural-worldbuilding.md) | `engine/procedural/terrain.ts`, `foliage.ts`, `architecture.ts`, `waves.ts`, `particles.ts`, `painterly.ts` |
| **Keyless CC0/MIT Asset Pipeline** | `decideAssetStrategy`, zero-key `fetch-asset.mjs` (PhyloPic CC0/PD, Iconify MIT/CC0, PolyHaven `<= 3 MB` CC0 GLB), `unifySVG`, `unifyGLB` | [asset-pipeline.md](references/asset-pipeline.md) | `engine/assets/rubric.ts`, `unify.ts`, `scripts/fetch-asset.mjs` |
| **48 kHz Audio, Voiceover, Subtitles & 4K Export** | `OfflineAudioContext` + Hall IR reverb, **25 cues** & **12 moods** (`deep-space`, `noir-rain`, `ocean-abyss`, etc.), **`--voiceover` sidechain ducking**, UTF-8 `#cinema-subtitle`, **`--quality 1080p\|4k`**, **`--codec h264\|h265`**, `-16 LUFS` 2-pass `loudnorm`, `ffprobe` | [audio-and-export.md](references/audio-and-export.md) | `engine/audio/synth.ts`, `scripts/scaffold.mjs`, `capture.mjs`, `contact-sheet.mjs` |
| **Quantitative QA & Visual Critic** | `measure.mjs` (`noBlackFrames`, `highlightControl < 1%`, `depthContrast`, `livingMotion`) + 6-dimension visual rubric (`>= 8.5/10`) across `16:9`, `9:16`, `1:1` | [critic-rubric.md](references/critic-rubric.md) | `scripts/measure.mjs` |

---

## 3. Three Intake Paths

> **Path Convention:** `<skill_dir>` is the folder containing this `SKILL.md`. Always invoke `scripts/scaffold.mjs` and `scripts/fetch-asset.mjs` relative to `<skill_dir>/scripts/` (or inside the scaffolded project's `scripts/`).

Route every user request into one of these three entry paths before authoring `story.md`:

> **Intake Disambiguation Rule:** Check first whether the user supplied local SVGs, GLBs, scripts, or briefs (Path 3). If the request omits core parameters (aspect ratio `16:9` / `9:16` / `1:1`, duration, genre/visual world, hero/creature cast, or sky/lighting mood), run Path 2 (`/grill-me`), skipping only questions already answered explicitly.

1. **Path 1 — Direct Prompt (`/S2F-Silhouette <topic>`):**
   The user provides a clear story, genre, aspect ratio, and pacing. Synthesize the **Declarative World Spec** (Section 5) and proceed straight to **Gate 1 (`story.md`)**.
2. **Path 2 — Interactive `/grill-me` Director Interview:**
   When the prompt is open-ended or underspecified, interview the user **one question at a time** with `(Recommended)` defaults:
   - **Aspect Ratio & Target Platform:** `16:9` widescreen (`1920×1080`), `9:16` portrait Reels/Shorts/TikTok (`1080×1920`), or `1:1` square (`1080×1080`)
   - **Genre, Era & Setting:** (e.g., deep-space orbital dock, oceanic storm voyage, historical citadel siege, noir city viaduct, enchanted forest folklore, cyberpunk rooftop run)
   - **Duration & Pacing:** `24–36s` continuous single-take or `3–5` scene arc
   - **Lead Hero, Mounts & Companions:** Humanoid IK traveler/warrior/astronaut/detective, quadruped mounts/wolves/beasts, winged birds/drones, or vessels
   - **Sky, Rim-Light & Mist Palette Arc:** Twilight indigo-amber, crimson eclipse, bioluminescent abyss, toxic neon smog, or golden dawn
   - **Title Reveal & Audio Score Mood:** Opening curtain brush-stroke title, ambient wind/hall mood, and signature foley cues
   Lock answers into the Declarative World Spec, then proceed to **Gate 1 (`story.md`)**.
3. **Path 3 — Existing Assets / Brief Ingest:**
   When the user provides a story brief, script, or local SVG/GLB assets:
   - Audit every non-terrain element through `decideAssetStrategy(spec)`.
   - Fetch missing CC0/MIT SVGs or lightweight GLBs via `node <skill_dir>/scripts/fetch-asset.mjs --query "<term>" --type svg|glb --out <project>/assets/fetched`.
   - Ensure every external asset will pass through `unifySVG` / `unifyGLB` (`ShadowSilhouetteMaterial`), then proceed to **Gate 1 (`story.md`)**.

---

## 4. Mandatory 3-Gate Human-in-the-Loop Workflow (HARD STOPS)

**RULE: NEVER jump straight to final MP4 rendering.** Every project MUST clear Gate 1 and Gate 2 with explicit human approval.

> **Turn-Boundary Anti-Bypass Rule:** Even if the user asks *"make me a 30s video about X"* or *"render the MP4 now"*, you MUST **end your turn** after presenting Gate 1 (`story.md`) and wait for an explicit user reply, and you MUST **end your turn** after presenting Gate 2 (`storyboard.png` + `motion_proof_strip.png` + `exploded.png` + `layers_5x3.png`) and wait for an explicit user reply. Never chain Gate 1 → Gate 2 → Gate 3 in one turn unless the user explicitly writes `"skip Gate 1"` or `"skip Gate 2"`.

### Gate 1 — Creative Blueprint (`story.md`) — HARD STOP

Write `<project>/story.md` containing:
- **Concept & Genre:** Title, logline, tone, and chosen **Aspect Ratio (`16:9` | `9:16` | `1:1`)** with native framing notes (sky elevation, vertical vs horizontal architecture scale, hero lead, curtain drape styling).
- **Scene Timeline (`3–5` Scenes, `20–38s`):** Start/end timestamps, narrative beat, transition operator (`8` choices), and camera choreography.
- **15-Plane Cast & Architecture Plan (`P00..P14`):** Exact placement of sky dome, far peaks, mist/god-rays, distant landmarks, midground architecture/destructibles, `WalkHeightFn` / `TerrainContactSolver` hero action, structural projectiles/FX, near smoke, and foreground framing wings + opening/closing `P14_THEATER_CURTAINS` brush-stroke title reveal.
- **Sky, Mist & Rim-Light Palette Arc:** Per-scene `SkyMoodSpec`, `MistSpec`, and `LocalLightSpec` (`castsShadow: true` primary source + accent lights).
- **Audio Cue Sheet:** Per-scene `ambientMood` + timed `AudioCueEvent[]` across the 17 procedural cue classes.

**HARD STOP — END TURN.** Present `story.md` to the user and wait for explicit approval or revisions before scaffolding code.

---

### Gate 2 — Real WebGL PNG Storyboard & Visual Critique — HARD STOP

Only after explicit Gate 1 approval:

1. **Scaffold & Implement:**
   ```bash
   node <skill_dir>/scripts/scaffold.mjs --out <project_dir> --name <project-slug> --aspect <16:9|9:16|1:1>
   cd <project_dir>
   npm install
   ```
   Author `src/world-<slug>.ts` (pure deterministic `WorldSpec` + `BuiltWorld`), wire it into `src/main.ts`, and verify TypeScript & production bundle cleanly (on Windows PowerShell 5.1, use `;` instead of `&&`):
   ```bash
   npx tsc --noEmit; npm run build
   ```
2. **Capture Diagnostic WebGL Stills Only (NO MP4 yet):**
   ```bash
   node scripts/capture.mjs --aspect <16:9|9:16|1:1> --stills-only --exploded --layers --out outputs/gate2
   ```
   This emits dynamic scene start/mid/end stills, transition midpoints (`t12.png`, ...), `storyboard.png`, `motion_proof_strip.png`, `exploded.png`, `layers_5x3.png` (`layers/layer_0..14.png`), and `metrics.json`.
3. **Mandatory Visual Inspection via `read_file`:**
   Inspect `outputs/gate2/storyboard.png`, `outputs/gate2/motion_proof_strip.png`, `outputs/gate2/exploded.png`, `outputs/gate2/layers_5x3.png`, key scene/transition PNGs, and `metrics.json` directly using `read_file` against [references/critic-rubric.md](references/critic-rubric.md) (`>= 8.5 / 10` on all 6 dimensions; zero black frames, zero highlight clip `>= 1%`, zero floating feet/architecture, zero `9:16` black bars or curtain squeeze). Fix any visual defect and re-capture stills until clean.

**HARD STOP — END TURN.** Present `storyboard.png`, `motion_proof_strip.png`, `exploded.png`, key scene stills, and `metrics.json` summary to the user. Wait for explicit Gate 2 approval before rendering video.

---

### Gate 3 — Final Audio-Muxed Render & Verification

Only after explicit Gate 2 approval:

1. **Deterministic Full-Resolution Video + `-16 LUFS` Audio Render:**
   ```bash
   node scripts/capture.mjs --aspect <16:9|9:16|1:1> --quality 1080p|4k --codec h264|h265 --fps 30 --video --audio --out outputs/final
   # Optional voiceover narration mix (auto-ducks music/foley -6 dB before -16 LUFS mastering):
   # node scripts/capture.mjs --aspect 9:16 --video --voiceover narration.wav --out outputs/final
   ```
   (`capture.mjs` auto-selects `1920x1080` for `16:9`, `1080x1920` for `9:16`, or `1080x1080` for `1:1`; pass `--size <WxH>` to override with even dimensions.)
2. **Verify `ffprobe`, `metrics.json` & Final Frames:**
   Confirm `capture.mjs` reports `PASS` on all metrics (`noBlackFrames`, `highlightControl < 1%`, `depthContrast`, `livingMotion`), exact `ffprobe` frame count (`duration * fps`) and duration, `h264` + `yuv420p` + `48000 Hz` stereo AAC mux, and zero browser/WebGL errors. Inspect key rendered outputs before delivering the MP4 path to the user.

---

## 5. Declarative World Spec Template

Include this summary block at the top of `<project>/story.md` before coding:

```text
BRIEF        <user prompt / genre / intake path>
PROJECT      <project-slug, title, subtitle, durationSec>
ASPECT       <16:9 | 9:16 | 1:1 — native sky elevation, architecture scale, hero lead, curtain drape>
PALETTE_ARC  <per-scene SkyMoodSpec, MistSpec, LocalLightSpec[] & castsShadow source>
PLANES       <P00..P14 cast, TerrainContactSolver WalkHeightFn spans, destructibles, projectiles>
MOTION       <HeroRig / Creature / Vehicle / Cloth / Bridge deflection & closed-form t curves>
TRANSITIONS  <per-boundary TransitionKind from the 8 operators>
TITLE_REVEAL <opening P14 curtain & in-world R/G brush-stroke calligraphy/title plan>
ASSETS       <procedural vs keyless PhyloPic/Iconify/PolyHaven CC0/MIT items via unifySVG/unifyGLB>
AUDIO        <per-scene ambientMood + timed AudioCueEvent[] across 17 cue classes, -16 LUFS>
QA_TARGETS   <storyboard.png, motion_proof_strip.png, exploded.png, layers_5x3.png, metrics.json PASS>
```

---

## 6. Core Invariants & Pre-Delivery Checklist

- [ ] **Universal & Clean:** Zero hardcoded demo world names or leftover artifacts; world is built purely for the user's story.
- [ ] **Native Multi-Aspect (`16:9` / `9:16` / `1:1`):** Zero squeezed frames, zero letterbox black bars, full-bleed `P00_SKY_DOME` and mist planes, slender aspect-scaled `P14_THEATER_CURTAINS`, and `adaptCameraForAspect` lead framing.
- [ ] **Pure Closed-Form Determinism:** `window.__shadowStage.seek(t)` and sequential `step(1 / fps)` produce identical state (`createRng` only — zero `Math.random()` or `Date.now()`).
- [ ] **Grounded Terrain Contact:** Every walking character, mount, tree stump, barricade, and building plinth is locked to `TerrainContactSolver` / `WalkHeightFn` with generous off-frustum margins (`±24..28`).
- [ ] **Directional Top-Only Rim & Velvet Blacks:** Foreground `#030305` silhouettes stay velvety dark (`darkCoreMean` low, zero noisy grain speckle), with directional top/sun-side rim catch and zero PBR plastic sheen on unified assets.
- [ ] **Zero Ghostly Crossfades or Guillotine Cuts:** Never fade `P04..P13` silhouettes to `0.5` alpha simultaneously or drag finite wall edges across center.
- [ ] **3-Gate Compliance & Verified Export:** Gate 1 (`story.md`) and Gate 2 (real WebGL PNG storyboard inspected via `read_file`) explicitly approved; Gate 3 MP4 passes `ffprobe` + `metrics.json` (`overall: "PASS"`).
