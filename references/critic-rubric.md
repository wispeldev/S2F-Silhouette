# Quantitative QA & 6-Dimension Visual Critic Rubric

Reference for `scripts/measure.mjs` and mandatory Gate 2 / Gate 3 visual inspection across `16:9`, `9:16`, and `1:1`.

---

## 1. Automated Quantitative Gates (`scripts/measure.mjs`)

Run standalone (`node scripts/measure.mjs --dir outputs/round-1 --video outputs/round-1/preview.mp4`) or automatically via `capture.mjs`. Produces `metrics.json` enforcing 4 automated checks:

| Gate | Pass Threshold | What It Catches |
| :--- | :--- | :--- |
| `noBlackFrames` | `p95 >= 18` AND `nonBlackCoveragePct >= 2.0` on every still & MP4 sample | Failed shader compile, missing lights, black curtain stuck closed, camera aimed outside stage |
| `highlightControl` | `highlightClipPct < 1.0%` (`y >= 252` or RGB `>= 254`) | Blown-out sky core, excessive bloom threshold, over-bright emissive windows |
| `depthContrast` | Sky plane `P00` `p50` minus foreground `P13` `darkCoreMean` is strongly positive (`> 20`, ideally `45+`) & `foreHasVelvetSilhouette === true` | Washed-out foreground haze, lifted `#030305` blacks, weak sky backlight |
| `livingMotion` | Positive `meanAbsDelta` across consecutive motion-strip frames (`motion_proof_strip.png`) and keyframes | Frozen `uTime`, static hero at `t=0`, broken particle/cloth/camera updates |

Secondary checks to inspect in `metrics.json`:
- Foreground `darkCoreMean` should stay deep (`~1.0–15.0`, never `> 25` grey speckle).
- Transition midpoints (`t12.png`, `t23.png`, `t34.png`) should NOT collapse into pale mid-grey (`shadowCoveragePct` dropping steeply with faint X-ray edges indicates double-exposure opacity bugs).

---

## 2. The 6-Dimension Visual Critic Rubric (Target `>= 8.5 / 10` Across All 6)

Before requesting Gate 2 approval or shipping Gate 3 video, inspect **every** generated PNG directly via `read_file`:
- Scene stills (`s1..sN`) & transition midpoints (`t12..`)
- `storyboard.png` (native aspect grid)
- `motion_proof_strip.png` (`t=0.00..0.66s` proving immediate active motion)
- `exploded.png` (`38°` off-axis 15-plane stack)
- `layers_5x3.png` (all 15 planes `P00..P14` isolated on neutral grey)

Score each dimension strictly from `1–10`:

1. **Visual Grandeur & Depth Hierarchy (`1–10`)**
   - Crisp `#030305` foreground silhouettes (`P12`–`P13`) contrasting against luminous backlit `P00_SKY_DOME` and receding atmospheric haze (`P01..P05`).
   - Zero crude primitives (no sharp single-triangle cliffs, no blocky rectangular roofs, no sawtooth foliage, no hovering wire-like vines).
   - Focal actors and props remain unobstructed by foreground trees/roots during key narrative beats.
2. **Lighting, Directional Rim-Glow & Mist Atmosphere (`1–10`)**
   - Rich multi-stop zenith-to-horizon sky contrast without flat washes.
   - Directional top-only rim highlights catching upper edges and sun-facing crests (zero glowing neon bottom outlines on grounded boots/walls).
   - Visible `P06` diagonal god-ray shafts and borderless FBM mist ribbons (zero quad edges).
   - Warm local torch/lantern/engine light spilling naturally onto adjacent planks, masonry, and foliage.
3. **Living Motion Fluidity (`1–10`)**
   - Immediate living motion from `t = 0.0` (`motion_proof_strip.png` shows clear stride/particle/cloth progression, never frozen statues).
   - Grounded IK feet/hooves/paws locked onto `TerrainContactSolver` / `WalkHeightFn` (no floating heels, sunk hooves, or skating).
   - Natural gravity-draped scarves/cloaks at rest and fluid waves in motion; synchronized suspension bridge sag and pendulum/banner motion.
4. **Transition Continuity (`1–10`)**
   - Zero ghostly `50%` double-exposure overlaps or floating emissive windows over faded walls.
   - Zero vertical guillotine wall/terrain edge cuts crossing viewport center.
   - Continuous hero, companion, and light identity across all scenes.
5. **Asset Style-Cohesion & Multi-Aspect Framing (`1–10`)**
   - Unified SVGs/GLBs read as native backlit shadow-theater cutouts/forms (never glossy PBR plastic).
   - **Aspect Integrity (`16:9` / `9:16` / `1:1`):**
     - `9:16`: Sky dome, mist planes, and terrain fill 100% height edge-to-edge with zero top/bottom voids or letterbox bars; vertical architecture/trees/tall rigs use the vertical canvas; hero stays centered with tight camera lead; curtains sit slender at left/right margins (`curtainWidth ~2.5%` of frustum width).
     - `1:1`: Balanced central vignette with clean curtain symmetry and breathing room above hero.
     - `16:9`: Sweeping horizontal panorama, wide foreground wing framing, and unobstructed sightlines.
6. **Audio & Render Stability (`1–10`)**
   - Zero console errors, WebGL warnings, or black frames; exact `ffprobe` frame count & duration; `-16 LUFS` 2-pass normalized stereo AAC mux.

---

## 3. Common Failure Modes & Direct Fixes

| Symptom | Root Cause | Exact Fix |
| :--- | :--- | :--- |
| Top/bottom black void or clipped mist on `9:16` | Sky/mist planes sized only for `16:9` | Ensure `StoryDirector` scales `P00_SKY_DOME` and mist planes dynamically for `aspectProfile` and use taller horizon/architecture composition |
| Curtains swallowing `9:16` screen or floating gaps | Static `openingWidth: 8.92` on `P14_THEATER_CURTAINS` | Size `createTheaterCurtains` aperture dynamically from camera FOV & active aspect ratio |
| Hero clipped off-screen in `9:16` or `1:1` | Camera spline uses wide `16:9` horizontal lead offset | Route camera pose through `adaptCameraForAspect(pose, aspectProfile)` and tighten horizontal framing |
| Grey static speckles on `#030305` foreground | Un-gated grain/paper tooth | Gate `uToothAmount` and `PostPipeline` grain via `smoothstep` above shadow floor |
| Hero floating or skating over terrain | Hardcoded `y` or mismatch between `velocityX` and `strideLength` | Couple placement via `createTerrainContactSolver` + `evaluateHeroTimelineSpan` |
| Neon glowing outline on 3D GLB prop | High `uRimBoost` on curved normals | Rely on `unifyGLB` clamping (`uRimPower >= 5.2`, `uRimBoost <= 0.34`, `hazeOverride = 0.0`) |
| Ghostly X-ray trees or floating windows mid-transition | Opacity fading to `0.5` on `P04..P13` | Keep silhouettes `1.0` or `0.0` behind `TransitionMistVeil` peak or `occluder-wipe` |
