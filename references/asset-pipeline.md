# Keyless CC0/MIT Asset Pipeline & Style-Unification Pass

Reference for `scripts/fetch-asset.mjs`, `engine/assets/rubric.ts`, and `engine/assets/unify.ts`.

---

## 1. Zero Paid API Policy & Decision Rubric (`engine/assets/rubric.ts`)

Never paywall or block a film on external image/3D generation APIs. Evaluate every non-terrain element through `decideAssetStrategy(spec: ElementSpec)` (`RUBRIC_RULES`):

| `ElementSpec.kind` | Strategy | Preferred Source | Rationale |
| :--- | :--- | :--- | :--- |
| `sky`, `mist`, `terrain`, `water`, `particles` | `procedural` | `internal` | Must align to continuous FBM uniforms, analytical `WalkHeightFn`, and frustum bounds. |
| `foliage`, `architecture` | `procedural` | `internal` | Branching trees need wind attributes (`aWindWeight`); buildings need exact stage/aspect bounds. |
| `hero` | `procedural` | `internal` | Articulated heroes require 2-bone IK limbs, cloth rigs, and weapon/lantern sockets (`needsArticulation !== false`). |
| `creature` (articulated) | `procedural` | `internal` | Galloping mounts, bounding wolves, and articulated multi-joint raptors (`needsArticulation: true`) stay procedural. |
| `creature` (static / soaring profile) | `fetch-svg` | `phylopic` | Biological fauna silhouettes (owls, whales, stags, camels, sharks, ravens) gain crisp anatomy via PhyloPic CC0/PD SVGs. |
| `ornament` | `fetch-svg` | `iconify` | Dials, compasses, anchors, runes, astrological symbols, and filigree use MIT/CC0 Iconify vectors. |
| `prop` | `fetch-glb` | `polyhaven` | Complex 3D silhouettes (hanging lanterns, chandeliers, chests, astrolabes, barrels) use lightweight CC0 PolyHaven GLBs stripped and rebound to `ShadowSilhouetteMaterial`. |

Use `inferMaterialClass(specOrId)` to pick the default `MaterialClass` (`'hammered-metal'`, `'gnarled-bark'`, `'stone-strata'`, `'velvet-paper'`, etc.) and `findManifestMatch(manifest, query, format)` to reuse cached entries in `assets/fetched/manifest.json`.

---

## 2. Keyless Asset Fetcher (`scripts/fetch-asset.mjs`)

Queries three keyless open-license repositories and strictly rejects restrictive licenses:
- **PhyloPic API v2 (`https://api.phylopic.org`):** `CC0-1.0` and Public Domain Mark (`pdm/1.0`) SVGs only.
- **Iconify API (`https://api.iconify.design`):** Allowed SPDX licenses `CC0-1.0`, `Unlicense`, `MIT`, `ISC`, `Apache-2.0`.
- **PolyHaven API (`https://api.polyhaven.com`):** CC0 3D models packed into self-contained `.glb` files within a `<= 3 MB` binary budget.

### CLI Usage
```bash
node scripts/fetch-asset.mjs --query "owl" --source phylopic --type svg --out assets/fetched
node scripts/fetch-asset.mjs --query "compass" --source iconify --type svg --out assets/fetched
node scripts/fetch-asset.mjs --query "lantern" --source polyhaven --type glb --out assets/fetched
node scripts/fetch-asset.mjs --query "anchor" --list   # Inspect candidates & licenses without downloading
```

Every download appends metadata to `assets/fetched/manifest.json` (`{ id, source, license, query, localPath, format, fetchedAt, url, attribution }`).

---

## 3. Style-Unification Pass (`engine/assets/unify.ts`)

**Rule:** Never mount raw colored SVGs or PBR-textured GLBs into a scene. Pass every external asset through `unifySVG`, `unifySVGTextSync`, or `unifyGLB` (or `createSvgSilhouetteTexture` + `createPainterlyQuadMesh` for rasterized 2.5D cards):

### `unifySVG(svgUrlOrText, silhouetteMaterial, options: UnifyOptions)`
- Parses SVG paths via `SVGLoader`, auto-flips Y when needed (`flipY`), extrudes crisp 2.5D silhouettes (`extrudeDepth`, `bevelEnabled`), normalizes height to `targetHeight`, aligns pivot (`'center' | 'bottom-center' | 'top-center'`), optionally splits `<g>` sub-groups (`splitGroups: true`) for wing/limb rigging (`wrapUnifiedWingedCreature`), and binds `ShadowSilhouetteMaterial`.
- For synchronous bundle-time loading (`import svgRaw from '...svg?raw'`), use `unifySVGTextSync(svgRaw, silhouetteMaterial, options)`.

### `unifyGLB(glbUrl, silhouetteMaterial, options: UnifyOptions)`
- Loads `.glb` / `.gltf` via `GLTFLoader` and strips all PBR albedo/normal/roughness textures.
- Automatically hides transparent glass sub-meshes (`/glass|pane|window|lens|crystal/i`) so lantern/porthole cages stay open to backlit sky & fog.
- Illuminates bulb/flame sub-meshes (`/lamp|flame|bulb|candle/i`) with warm emissive glow.
- Clamps 3D curved rim response (`uRimPower >= 5.2`, `uRimBoost <= 0.34`, `hazeOverride = 0.0` on near/hero planes) so rounded 3D geometry preserves a deep velvet `#030305` core with a razor-thin warm rim instead of turning shiny gold or plastic.

### Bundler-Safe Imports & Telemetry
- Resolve fetched files via `new URL('../../assets/fetched/<file>', import.meta.url).href` or `?raw` static imports so `vite build` bundles cleanly with zero 404s.
- `getUnifiedAssetTelemetry()` reports `'fetched-unified'` vs `'procedural-fallback'` vs `'procedural'` inside `window.__shadowStage.getTelemetry().assetSources`.
