# Changelog

All notable changes to **S2F-Silhouette** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.0.2] - 2026-12-05

### Added & Improved
- **True Z-Depth Camera & Multiplane Flythrough Readiness:**
  - `engine/director/camera.ts`: 9 closed-form deterministic camera moves (`lateral-pan`, `dolly-in`, `z-tunnel-flythrough`, `dolly-out-reveal`, `crane-up`, `crane-down`, `orbit-arc`, `dutch-push`, `static-diorama`) with `roll` and `focusZ` support.
  - Overlay-locked `P14_THEATER_CURTAINS` (`CURTAIN_CAMERA_OFFSET = 1.2`, `depthTest: false`, `renderOrder: 999` in normal cinema view; 3D depth-sorted in `exploded` view) so curtains stay in front even during deep `-Z` camera flights.
  - `StageManager` Z-corridor proximity auto-parting (`zCorridorParting`), near-camera fade (`smoothstep(0.75, 2.6, distToCam)`), dynamic `shadowCasterPlane`/`shadowReceiverPlanes`, and full X/Y/Z tracking for `P00_SKY_DOME` and mist planes.
  - Camera-distance dynamic Z-haze and plane-aware focus softness (`uFocusBlur`) in `LightingRig` & `ShadowSilhouetteMaterial`.
- **Multi-Genre Shaders, Vehicles, Particles & Audio:**
  - `BacklitSkyMaterial`: Planetary ring (`planetRing`) and cosmic FBM nebula (`nebulaIntensity`, `nebulaColor`) support.
  - `particles.ts`: 4 new modes (`rain`, `snow`, `bubbles`, `shooting-stars`) alongside existing 7.
  - `engine/motion/vehicle.ts`: Procedural silhouette vehicle rigs (`starship`, `submarine`, `train`, `boat`).
  - `engine/audio/synth.ts`: 8 new procedural cue classes (`synth-pad`, `thruster-hum`, `laser-pulse`, `rain-bed`, `thunder-crack`, `train-rhythm`, `sonar-ping`, `whale-call`) and 3 ambient moods (`deep-space`, `noir-rain`, `ocean-abyss`).
- **Voiceover Ducking, Subtitles, 4K/H.265 Export & Smoke Tests:**
  - `templates/`: `#cinema-subtitle` UTF-8 cinema caption overlay synchronized in both preview and headless capture.
  - `scripts/capture.mjs`: `--quality 1080p|4k`, `--codec h264|h265`, and `--voiceover <audio>` sidechain ducking (`-6 dB`) before `-16 LUFS` 2-pass `loudnorm`.
  - `tests/smoke.mjs`: Automated `npm test` verification covering aspect presets, all 9 camera moves, transitions, scripts syntax, and `scaffold.mjs`.

## [0.0.1] - 2026-12-05

### Added
- **Universal 15-Plane Multiplane Engine (`engine/`):**
  - 15-plane Z-depth cinema stack (`P00_SKY_DOME` at `Z = -72` through `P14_THEATER_CURTAINS` at `Z = +6.0`) with backwards-compatible legacy `L0..L8` aliases.
  - True native multi-aspect support (`engine/core/aspect.ts`) for `16:9` landscape (`1920x1080`), `9:16` portrait (`1080x1920`), and `1:1` square (`1080x1080`) via `resolveAspectProfile` and `adaptCameraForAspect` — zero squeezed or letterboxed frames.
  - Custom `ShadowSilhouetteMaterial` (`engine/shaders/silhouette.glsl.ts`) with directional top-only rim lighting, up to 6 dynamic local point/spot lights, procedural surface relief across 9 `MaterialClass` presets, `P09 -> P08` cast shadow reception, luminance-gated cardstock tooth, and height-weighted wind sway.
  - Procedural `BacklitSkyMaterial`, `VolumetricMistMaterial`, `GodRayMaterial`, `TorchConeMaterial`, `CometArrowMaterial`, `StarburstImpactMaterial`, `SmokePlumeMaterial`, and `FireFlameMaterial` shaders.
  - Scene-adaptive woven velvet theater curtains (`createTheaterCurtains` / `createVelvetCurtainMaterial`) that scale cleanly to viewport aspect/FOV.
  - `TerrainContactSolver` and analytical `WalkHeightFn` coupling (`createCompositeWalkHeight`), deformable `SuspensionBridgeRig`, splintering falling trees (`createSplinteringTree`), collapsible masonry bastions, and structural `ShapeGeometry` projectiles.
  - Deterministic closed-form IK locomotion for humanoids (`createHeroRig`, `createWarriorSilhouetteRig`, `updateHeroGait`), quadrupeds (`createWarhorseRig`, `createBozkurtWolfRig`, `createQuadrupedCaravanRig`), winged creatures (`createProceduralOwlRig`, `createSideProfileEagleRig`), and cloth/banner physics (`cloth.ts`).
  - Procedural R/G channel brush-stroke calligraphy/title mask reveal helpers (`painterly.ts`).
  - Keyless CC0/MIT asset strategy & style-unification pipeline (`engine/assets/rubric.ts`, `engine/assets/unify.ts`).
  - Deterministic 48 kHz Web Audio synthesizer (`engine/audio/synth.ts`) with Hall IR convolution reverb, Karplus-Strong plucked strings, modal drones, and 17 procedural cue classes.
  - 8 smooth multiplane transition operators (`engine/director/transitions.ts`) and deterministic `StoryDirector` (`window.__shadowStage`) API.
- **Zero-Python Node CLI Tooling (`scripts/`):**
  - `scripts/scaffold.mjs`: Scaffolds clean, genre-agnostic shadow-theater projects with target `--aspect`.
  - `scripts/capture.mjs`: Headless Vite + `playwright-core` + FFmpeg capture pipeline supporting `--aspect`, `--stills-only`, `--exploded`, `--layers`, `--video`, and `--audio` (`-16 LUFS` 2-pass `loudnorm` + `H.264 High` + `ffprobe` verification).
  - `scripts/contact-sheet.mjs`: Aspect-preserving `pngjs` compositors for storyboards, `5x3` layer anatomy sheets, motion strips, and A/B comparisons.
  - `scripts/measure.mjs`: Quantitative PNG/MP4 telemetry analyzer (`noBlackFrames`, `highlightControl`, `depthContrast`, `livingMotion`).
  - `scripts/fetch-asset.mjs`: Keyless PhyloPic / Iconify / PolyHaven CC0/MIT asset fetcher.
- **Creative Director Skill, Docs & References (`SKILL.md`, `README.md`, `README.tr.md`, `references/`):**
  - Licensed under **GNU AGPL-3.0** (`LICENSE`) with explicit commercial-permission / proprietary-use licensing notice (`README.md`, `README.tr.md`).
  - Bilingual English & Turkish documentation with embedded `16:9` preview GIF, full `16:9` audio-mastered demo video (`docs/media/demo-16x9.mp4`), and 4-act storyboard (`docs/media/storyboard-16x9.png`).
  - 3 Intake Paths (Direct Prompt, `/grill-me` Director Interview, Existing Assets/Brief Ingest) and mandatory 3-Gate Human-in-the-Loop workflow (`story.md` -> Real WebGL PNG Storyboard -> Final Render).
  - 7 comprehensive technical manuals covering aspect/camera, layers/lighting, motion/rigs, procedural worldbuilding, asset pipeline, audio/export, and the visual critic rubric.
