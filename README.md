# S2F-Silhouette `v0.0.1`

**Universal Creative Director's 15-Plane Backlit 2.5D Shadow-Theater Cinema Studio** powered by Three.js / WebGL, deterministic procedural shaders, articulated IK rigs, keyless CC0/MIT assets, 48 kHz Web Audio synthesis, and frame-accurate FFmpeg MP4 export.

Built for **any story genre** — deep-space odysseys, historical sieges, noir mysteries, oceanic expeditions, folklore fables, fantasy quests, or cyberpunk chases — rendered natively in **`16:9` widescreen**, **`9:16` portrait** (Reels / Shorts / TikTok with zero black bars), or **`1:1` square**.

---

## Native Multi-Aspect Architecture (`16:9` · `9:16` · `1:1`)

S2F-Silhouette **never** squeezes, letterboxes, or center-crops a `16:9` composition into `9:16`. Every film scales its camera frustum, horizon sky dome, mist ribbons, and velvet theater curtains natively via `resolveAspectProfile` and `adaptCameraForAspect` (`engine/core/aspect.ts`):

| Aspect Preset | Default Output | Framing & Creative Composition |
| :--- | :---: | :--- |
| **`16:9`** Widescreen | `1920×1080` | Sweeping horizontal panoramas, asymmetric rule-of-thirds camera lead, wide viaducts/bridges, generous foreground wing framing |
| **`9:16`** Portrait Native | `1080×1920` | Vertical sky dome elevation, towering architecture/trees, tight horizontal lead centering (`85%` toward `lookAt.x`), slender `~2.5%` curtain drapes, zero black bars |
| **`1:1`** Square | `1080×1080` | Balanced central monumental framing, symmetrical arches/portals, calibrated vertical FOV (`1.16×`) |

---

## Key Studio Systems

- **15-Plane Z-Depth Cinema Stack (`P00..P14`):** Backlit sky dome (`Z = -72`) through distant peaks, mist/god-rays, rear action, midground terrain, hero action (`Z = -10`), projectiles/FX, near smoke, foreground roots/trees, and camera-locked velvet curtains (`Z = +6.0`). Backwards-compatible `L0..L8` aliases included.
- **Directional Top-Only Rim Lighting & 9 Surface Classes (`ShadowSilhouetteMaterial`):** Pure `#030305` velvet silhouettes with cool-to-warm vertical Z-haze, directional horizon backlight rim, up to 6 dynamic local point/spot lights, `P09 -> P08` offscreen cast shadows, luminance-gated paper tooth, and height-weighted wind sway across 9 material classes (`velvet-paper`, `stone-strata`, `gnarled-bark`, `carved-wood`, `hammered-metal`, `burnished-armor`, `woven-felt`, `velvet-curtain`, `rock-strata`).
- **Scene-Adaptive Woven Velvet Curtains (`createTheaterCurtains`):** Physical pleated cloth panels (`26×28` grid) with retracting top header, warp/weft/nap micro-grain shader, and palette colors derived automatically from the scene sky.
- **Procedural R/G Brush-Stroke Title & Calligraphy Reveals:** Offscreen dry-brush splines packed into Red (coverage mask) + Green (stroke draw order) channels for stroke-by-stroke luminous reveals on curtains or in-world stone.
- **Articulated IK Rigs, Quadrupeds, Wings & Cloth:** Closed-form deterministic 2-bone humanoid leg IK (`createHeroRig`, `updateHeroGait`), galloping equine & canine rigs (`createWarhorseRig`, `createBozkurtWolfRig`, `createQuadrupedCaravanRig`), flapping/soaring wings (`createProceduralOwlRig`, `createSideProfileEagleRig`), and gravity-draped cloaks/scarves/banners (`cloth.ts`).
- **Terrain Coupling, Physics & Destruction:** `TerrainContactSolver` + analytical `WalkHeightFn`, deformable `SuspensionBridgeRig` planks & cables, splintering falling trees (`createSplinteringTree`), collapsible fortress masonry with ballistic rubble & smoke plumes, and structural `ShapeGeometry` projectiles.
- **Keyless CC0/MIT Asset Unification:** `scripts/fetch-asset.mjs` pulls CC0/PD/MIT SVGs and `<= 3 MB` GLBs from PhyloPic, Iconify, and PolyHaven; `unifySVG` and `unifyGLB` strip PBR textures and lock silhouettes into `ShadowSilhouetteMaterial`.
- **48 kHz `-16 LUFS` Web Audio Synth:** Pure Web Audio `OfflineAudioContext` engine with Hall IR convolution reverb, seamless pink-noise wind beds, Karplus-Strong plucked strings, modal drones, and 17 procedural cue classes (`footstep`, `hoofbeat`, `bell-toll`, `steel-clash`, `stone-collapse`, `curtain-swish`, etc.).

---

## Using the `/S2F-Silhouette` Skill

Invoke **`/S2F-Silhouette`** in your AI coding workspace (or load [`SKILL.md`](SKILL.md)). The skill enforces a **3-Gate Human-in-the-Loop Workflow**:

1. **Intake (3 Paths):** Direct Prompt, Interactive `/grill-me` Director Interview, or Existing Assets/Brief Ingest.
2. **Gate 1 (`story.md`) — Approval Stop:** Locks genre, native aspect (`16:9` / `9:16` / `1:1`), 15-plane cast & architecture plan, sky/mist palette arc, and audio cue sheet.
3. **Gate 2 (Real WebGL PNG Storyboard) — Approval Stop:** Scaffolds project, builds TypeScript world, captures `--stills-only` + `storyboard.png` + `motion_proof_strip.png` + `exploded.png` + `layers_5x3.png`, verifies `metrics.json`, and inspects every PNG visually before rendering video.
4. **Gate 3 (Final Render & Verification):** Renders deterministic H.264 High (`yuv420p`, `BT.709`) MP4 muxed with 2-pass `-16 LUFS` stereo AAC (`192k`, `48 kHz`) and verifies exact frame count & duration via `ffprobe`.

---

## Quickstart (CLI)

Prerequisites: **Node.js 20+**, local **Chrome / Chromium / Edge**, and **FFmpeg / ffprobe** on `PATH`.

```bash
# 1. Scaffold a new standalone shadow-theater project (16:9, 9:16, or 1:1)
node scripts/scaffold.mjs --out ./my-shadow-film --name my-shadow-film --aspect 9:16

# 2. Install dependencies & preview interactively
cd my-shadow-film
npm install
npm run dev

# 3. Fetch optional CC0/MIT silhouettes or 3D props (zero API keys)
node scripts/fetch-asset.mjs --query "whale" --source phylopic --type svg --out assets/fetched
node scripts/fetch-asset.mjs --query "compass" --source iconify --type svg --out assets/fetched

# 4. Gate 2: Capture deterministic WebGL storyboard & 15-plane diagnostics (no MP4 yet)
npx tsc --noEmit
npm run build
node scripts/capture.mjs --aspect 9:16 --stills-only --exploded --layers --out outputs/gate2

# 5. Gate 3: Render final audio-muxed MP4 (-16 LUFS, H.264 High)
node scripts/capture.mjs --aspect 9:16 --fps 30 --video --audio --out outputs/final
```

> **Windows PowerShell 5.1 tip:** Chain commands with `;` (e.g., `npx tsc --noEmit; npm run build`) instead of `&&`.

---

## Repository Structure

```text
S2F-Silhouette/
├── SKILL.md                          # Creative Director skill instructions & 3-gate workflow
├── README.md                         # Project documentation & quickstart
├── CHANGELOG.md                      # Release notes (v0.0.1)
├── LICENSE                           # MIT License
├── package.json                      # Package metadata, scripts & Three/Vite/Playwright deps
├── .gitignore
├── engine/                           # Reusable TypeScript multiplane engine
│   ├── core/                         # aspect.ts, types.ts, rng.ts, stage.ts, lighting.ts, post.ts
│   ├── shaders/                      # silhouette.glsl.ts, sky.glsl.ts, mist.glsl.ts
│   ├── procedural/                   # terrain.ts, foliage.ts, architecture.ts, waves.ts, particles.ts, painterly.ts
│   ├── motion/                       # rig.ts, gait.ts, creature.ts, cloth.ts
│   ├── assets/                       # rubric.ts, unify.ts
│   ├── audio/                        # synth.ts (48 kHz Web Audio + 17 cue classes)
│   └── director/                     # director.ts (StoryDirector), transitions.ts (8 operators)
├── scripts/                          # Zero-Python Node CLI tooling
│   ├── scaffold.mjs                  # Project scaffolder (--out, --name, --aspect)
│   ├── capture.mjs                   # Vite + playwright-core + FFmpeg capture & -16 LUFS mux
│   ├── contact-sheet.mjs             # Aspect-preserving storyboards, 5x3 layers, motion strips, A/B compare
│   ├── measure.mjs                   # pngjs luma/clip/contrast/motion-delta analyzer
│   └── fetch-asset.mjs               # Keyless PhyloPic / Iconify / PolyHaven CC0/MIT fetcher
├── templates/                        # Genre-agnostic starter project copied by scaffold.mjs
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   └── src/                          # main.ts (?aspect=...), world-template.ts, vite-env.d.ts
└── references/                       # Deep technical manuals
    ├── aspect-and-camera.md          # 16:9 / 9:16 / 1:1 framing, adaptCameraForAspect, 8 transitions
    ├── layers-and-lighting.md        # P00..P14 Z-depths, directional rim light, shaders, curtains
    ├── motion-and-rigs.md            # Humanoid IK, 4-leg/winged/mechanical rigs, cloth & bridge sag
    ├── procedural-worldbuilding.md   # TerrainContactSolver, splintering trees, masonry, brush titles
    ├── asset-pipeline.md             # decideAssetStrategy, fetch-asset.mjs, unifySVG/unifyGLB
    ├── audio-and-export.md           # OfflineAudioContext, 17 cues, -16 LUFS, CLI reference
    └── critic-rubric.md              # Quantitative thresholds & 6-dimension PNG inspection rubric
```

---

## License

Released under the [MIT License](LICENSE).
