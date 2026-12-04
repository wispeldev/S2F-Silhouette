# Procedural Worldbuilding, Terrain Contact, Destruction & Calligraphy

Reference for `engine/procedural/terrain.ts`, `engine/procedural/foliage.ts`, `engine/procedural/architecture.ts`, `engine/procedural/waves.ts`, `engine/procedural/particles.ts`, and `engine/procedural/painterly.ts`.

---

## 1. Terrain & `TerrainContactSolver` (`engine/procedural/terrain.ts`)

Never position characters, vehicles, buildings, or props at arbitrary hand-guessed Y coordinates. Every walkable plane (`P07_REAR_ACTION`, `P08_MID_TERRAIN`, `P09_HERO_ACTION`) MUST couple geometry and actor placement through an analytical `WalkHeightFn = (x: number) => number`:

- **Walk Function Builders:**
  - `createPathWalkHeight(waypoints)`: piecewise smooth elevation profile.
  - `createBridgeWalkHeight(leftX, leftY, rightX, rightY, sag)`: catenary bridge deck matching `createSuspensionBridge`.
  - `createCompositeWalkHeight(spans: WalkSpan[])`: stitches cliffs, ramps, bridges, and plateaus into one continuous `WalkHeightFn`.
  - `getWalkSlope(heightFn, x, eps = 0.08)`: analytical slope for foot pitch and torso lean.
- **`createTerrainContactSolver(plane, heightFn)` (`TerrainContactSolver`):**
  - Exposes `getGroundY(x)`, `getGroundSlope(x)`, and `snapObject(obj, x, footOffset)` so every tree stump, barricade, brazier, watchtower plinth, and actor rests solidly on terrain with zero floating gaps or buried boots.
- **Terrain Mesh Builders:**
  - `createRidgeSilhouette` (far/mid jagged peaks), `createCanyonCliff` (stepped gorge walls), `createSteppedPathway`, `createCraggyTerrainStrip` (rocky slope with crest grass tufts), `createDesertDunes` (`evaluateDuneHeight`), `createCanyonMonolith` (26-step stratified rock spire with multi-pinnacle crown — never a sharp single triangle), `createRibbonSegment`, and `createForegroundRootsAndRocks` / `createSceneForegroundProps`.
- **Off-Frustum Margin Rule:** Extend floor/ridge/wall geometry well past visible edges (`±24` to `±28` units in continuous worlds, or wide `wingPadding >= 14` on architectural halls) so camera pans, transitions, and `9:16` / `1:1` framing never expose straight vertical termination edges.
- **Geometry Tagging (`tagSilhouetteGeometry`):** Populates `aWindWeight`, `aEmissive`, `aSurfaceType` (`MaterialClass`), and world-scale UVs consistently on custom `ShapeGeometry` meshes.

---

## 2. Botanical Foliage, Waves & Particles

### Foliage (`engine/procedural/foliage.ts`)
- **`createGnarledTree(material, options: GnarledTreeOptions)`:**
  - Styles: `'pine-bonsai' | 'ancient-oak' | 'willow' | 'desert-acacia'`.
  - Recursive tapered Bezier trunks/boughs (`createTaperedBranchGeometry`) paired with `createLacyPineCanopyTexture` (`1024×1024` padded oval botanical alpha cards with backlit sky-peek air gaps — zero flat card clipping or spiky sawtooth blobs).
  - Tag foliage canopy materials with `materialClass: 'velvet-paper'`, `alphaTest: 0.35–0.45`, and `windStrength` anchored at `windBaseY`.
- **`createSplinteringTree(material, options: SplinteringTreeOptions)`:**
  - Dynamic fracturing tree rig (`SplinteringTreeRig.update(fallProgress, time)`): splits cleanly at a jagged fracture hinge into a rooted stump, tipping upper trunk with splinter teeth, lagging/snapping secondary boughs, flying wood shards, and impact dust. Ideal for storm strikes, siege impacts, orbital debris, or landslides.
- **`createHangingVines`, `createThornyBramble`, `createMossyRockCluster`:**
  - Keep bramble arch heights restrained (`0.25–0.55`) so foreground arcs never cut horizontally across bottom-center hero action. Anchor hanging vines with upper corner-weighted leaf valances (`>= 0.16` leaf scale).

### Stylized Waves (`engine/procedural/waves.ts`)
- `createStylizedWaves(material, options)` + `updateStylizedWaves(rig, t)`: multi-band curling shadow-theater wave crests (`createWaveBandMesh`) for oceanic voyages, coastal storms, river crossings, or bioluminescent tides.

### GPU-Instanced Particles (`engine/procedural/particles.ts`)
- `createParticleSystem(options: ParticleSystemOptions)` -> `DeterministicParticleSystem`:
  - `kind`: `'embers' | 'sparks' | 'fireflies' | 'dust' | 'mist-wisps' | 'arrows' | 'pebbles'`.
  - Evaluated strictly from `uTime` (`setTime(t)`, `setOpacity(o)`, `setIntensity(i)`).
  - Keep `sparks`/`embers` anchored near logical light/heat sources (braziers, thrusters, forge fires, mist floors) rather than drifting aimlessly over dark stone walls.

---

## 3. Genre-Adaptive Architecture & Destruction (`engine/procedural/architecture.ts`)

Every architectural builder accepts `silhouetteMaterial` and `emissiveMaterial` and adapts cleanly across historical, fantasy, sci-fi, or urban stories:

| Builder | Archetype & Genre Adaptations |
| :--- | :--- |
| `createFortressGatehouse` | Multi-tiered bastion with arched portal, portcullis iron spikes, and **collapsible right upper bastion** (`group.userData.updateCollapse(collapseT, absTime)`) with 14 ballistic rubble blocks + impact smoke plume (`SmokePlumeMaterial`). Adapts to medieval citadels, bunker blast doors, or industrial locks. |
| `createFortressWatchtower` / `createMountainWatchtower` | Stone/timber lookout tower with cantilevered gallery, arrow/sensor slits, sweeping roof, signal brazier, and fluttering banner. |
| `createCliffsideCitadel` | Dramatic multi-tier cliff fortress / skyline silhouette with lit windows and hanging lanterns. |
| `createGothicLancetHall` | Pointed lancet arches, hood moldings, `plinthY` floor lock, `pendulums: PendulumRig[]`, `centerRose: false` option (keeps central arch clear for chandeliers/reactors), and `wingPadding >= 14`. |
| `createObservatorySpire` | Tiered pagoda/observatory dome, cantilevered overlook, telescope barrel, and rotating `armillaryOuter`/`armillaryInner` rings (also serves steampunk/sci-fi radar or astral temples). |
| `createViaductAndWindmill` | Multi-arch masonry viaduct with rotating 4-sail lattice windmill (`windmillHub`). |
| `createSuspensionBridge` | Catenary cables, vertical droppers, and individual `BridgePlankRecord[]` planks that sag under moving actors via `updateBridgePlankDeflection` / `updateSuspensionBridgePhysics`. |
| `createDesertHorseshoeArcade` / `createDesertCitadel` | Keyhole/horseshoe arches with `createMoorishStarLattice` octagram filigree, ogee dome, minaret, and astrolabe rings. |
| `createClockworkGear` | Openwork spoked silhouette gear for mechanical, industrial, or sci-fi machinery. |
| `createSummitBalcony` | Cliffside overlook balcony with `strutAnchorSide: 'left' | 'right' | 'both'` anchored into cliff rock. |
| `createHangingLantern` | Curved iron bracket + pivoting lantern (`updateLanternSwing`); always mount onto a post, beam, or arch. |
| `createOrkhonMonolith` / `createTugBannerStand` / `createChevauxDeFrise` | Inscribed stone stele/obelisk, standard/flagpole with dynamic `BannerRibbon`, and spiked timber barricades. |

> **Building New Genre Silhouettes (Sci-Fi, Cyberpunk, Oceanic, Noir):** Compose clean `THREE.Shape` + `ShapeGeometry` hulls, gantries, cranes, neon-slit skyscrapers, or submarine conning towers, pass them through `tagSilhouetteGeometry(geo, { surfaceType: 'hammered-metal' | 'stone-strata' | 'carved-wood', emissive })`, and bind `ShadowSilhouetteMaterial` so every custom structure receives horizon backlight, local spotlights, and `P09 -> P08` cast shadows identically.

---

## 4. Structural Projectiles & R/G Brush-Stroke Title Reveals

### Structural `ShapeGeometry` Projectiles (vs Particle Sparks)
- For hero-scale spears, harpoons, energy bolts, falling debris, or siege arrows that embed into barricades, hulls, or shields:
  - Build explicit `THREE.Shape` / `ShapeGeometry` shafts with feathered fletching or fins (`tagSilhouetteGeometry(..., { surfaceType: 'hammered-metal' })`), paired with optional `CometArrowMaterial` wake streaks or `StarburstImpactMaterial` impact flashes on collision.
  - Drive flight along parabolic ballistic curves parameterized strictly by `(t - tLaunch) / flightDur`, clamping at `tImpact` when `stayEmbedded: true`.
- Reserve `createParticleSystem({ kind: 'arrows' })` for background volleys (`P08` / `P10`) where slender curved comet streaks read cleanly at distance.

### Procedural R/G Channel Brush-Stroke Calligraphy / Title Reveal (`engine/procedural/painterly.ts`)
Any title, chapter heading, emblem, or world-native script can be revealed stroke-by-stroke without external video overlays:
1. Rasterize ordered brush splines onto an offscreen `1024×320` buffer (`covBuf` for dry-brush coverage with `fbm1D` bristle edge grain, `progBuf` for monotonic stroke timing `[0.02..0.98]`).
2. Pack **Red (`R`) = stroke coverage mask** and **Green (`G`) = progressive draw order** into a `THREE.CanvasTexture` (`THREE.NoColorSpace`).
3. Render with a lightweight `ShaderMaterial` (`uMap`, `uProgress`, `uFade`, `uTime`, `uBaseColor`, `uTipColor`) that compares `order` against `uProgress` and highlights the moving active brush tip (`activeHead`) with a warm luminous ember/gold glow.
4. Place opening titles on `P14_THEATER_CURTAINS` (over closed curtains before reveal) or in-world inscriptions on `P09_HERO_ACTION` / `P08_MID_TERRAIN`.
