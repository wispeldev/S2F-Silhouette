# Articulated Motion Rigs, IK Gaits, Creatures & Cloth Physics

Reference for `engine/motion/rig.ts`, `engine/motion/gait.ts`, `engine/motion/creature.ts`, `engine/motion/cloth.ts`, and `engine/core/rng.ts`.

---

## 1. Pure Closed-Form Determinism Rule

Every rig, gait, cloth, and creature update function MUST be a **pure closed-form function of absolute time `t`** (seeded via `createRng` from `engine/core/rng.ts`, never `Math.random()`, `Date.now()`, or frame-accumulated state). Calling `window.__shadowStage.seek(t)` directly and stepping frame-by-frame via `step(1 / fps)` MUST produce bit-identical poses.

---

## 2. Humanoid IK Rigs & Gaits (`engine/motion/rig.ts`, `engine/motion/gait.ts`)

### `createHeroRig(material, emissiveMaterial, options?: HeroRigOptions)`
Builds an articulated 2.5D silhouette humanoid (`pelvis`, `torso`, `headPivot`, `cloakMesh`, `scarfMesh`, `frontShoulder`/`frontElbow`, `backShoulder`/`backElbow`, `staffPivot`, `lanternPivot`, `lanternGlowCore`, `frontLeg`/`backLeg` `LimbIKChain`, `pennantMesh?`):
- **`style`:** `'clockmaker' | 'nomad' | 'alp'` (customize or compose additional silhouettes via `rig.torso`/`headPivot` attachments or `createPainterlyQuadMesh` overlays).
- **`weaponMode`:** `'lantern-staff' | 'torch-and-lance' | 'torch-and-shield' | 'tug-banner'`.
- **`castShadow`:** `true` tags all non-emissive meshes (`markCastShadow`) so the `P09 -> P08` shadow pass projects the hero onto midground terrain.
- **`getHeroLanternWorldPosition(rig, target)`:** Extracts exact world-space coordinates of the hero's carried torch/lantern/beacon so a `LocalLightSpec` (`castsShadow: true`) tracks the hand dynamically.

### Analytical 2-Bone Leg IK (`solveTwoBoneLegIK`)
- `solveTwoBoneLegIK(chain, hipWorldX, hipWorldY, targetFootX, targetFootY, facing, kneeBendDir)` solves exact hip and knee angles from thigh/shin lengths (`thighLength`, `shinLength`) so boots plant firmly on any sloped `WalkHeightFn` without skating or floating.
- `BOOT_SOLE_OFFSET = 0.085` keeps ankle pivots aligned cleanly with ground elevation.

### Timeline Travel & Gait (`evaluateHeroTimelineSpan`, `updateHeroGait`)
- **`evaluateHeroTimelineSpan(span: HeroTimelineSpan, sceneStart, sceneEnd, t)`:**
  - Supports smoothstep start/end (when `entrySpeed = 0, exitSpeed = 0`) OR cubic Hermite `in-media-res` continuous cruise (`entrySpeed > 0`, `exitSpeed > 0`) so characters are already in stride at `t = 0` and across act boundaries.
  - Respects `pauseWindows: Array<{ start, end }>` with smooth deceleration/acceleration ramps (`0.25s` envelope) and returns `{ x, velocityX, facing, lanternLift, isPaused }`.
- **`updateHeroGait(rig, input: HeroGaitInput)`:**
  - Evaluates stride phase from traveled X distance (`strideLength`), lifts swing foot smoothly over terrain, plants stance foot onto `heightFn(footX) + BOOT_SOLE_OFFSET`, drives pelvis bob, torso lean from `getWalkSlope(heightFn, x)`, arm counter-swing, and cloth drag.
- **`generateFootstepCues(span, sceneStart, sceneEnd, options)`:**
  - Deterministically scans stride zero-crossings to emit `AudioCueEvent` (`'footstep'` or `'hoofbeat'`) synchronized to exact foot-plant timestamps.

### Supporting Warriors & Crowds (`createWarriorSilhouetteRig`, `updateWarriorPose`)
- `WarriorRole`: `'archer' | 'spearman' | 'shieldbearer' | 'banner-bearer'`.
- Keep shields/weapons positioned below chin level (e.g. chest/forearm height) so helmeted heads and facial profiles remain clearly readable in silhouette.
- Use `createGarrisonGuard` and `createDuelingWarriorsPair` (`architecture.ts`) for animated rampart archers and background silhouettes.

---

## 3. Quadruped, Winged & Mechanical Creature Rigs (`engine/motion/creature.ts`)

### Four-Legged Locomotion (Equine & Lupine / Canid)
1. **Galloping Mounts (`createWarhorseRig`, `updateWarhorseGallop`):**
   - 4 articulated 2-bone `EquineLegChain` limbs (`nearFore`, `farFore`, `nearHind`, `farHind`), deep muscular barrel/chest/croup, `neckPivot`, `headPivot`, animated `tailMesh` (`updateHorseTail`), plus optional articulated rider (`riderGroup`, `riderCloak`, `riderBanner`, `riderTorchCore`).
   - `updateWarhorseGallop` drives realistic phase-offset 4-beat gallop (`canter`/`gallop` suspension + grounded hoof contact on `heightFn(x)`), keeping stride matched to `velocityX` (`0` skating). When `Math.abs(velocityX) < 0.08`, smoothly settles into a grounded standing pose.
2. **Pack / Caravan Quadrupeds (`createQuadrupedCaravanRig`, `updateQuadrupedCaravan`):**
   - Articulated long-necked pack/camel/beast rig (`neckPivot`, `frontLeg`, `backLeg`, `body`) for desert, alpine, or alien caravan silhouettes.
3. **Lupine / Canid Rigs (`createBozkurtWolfRig`, `updateBozkurtMotion`):**
   - Seamless overlapping chest/loin torso (zero pinched waist), ruffed neck, and anatomical canine IK (`solveCanineLegIK` with backward-bending foreleg elbows `-1` and forward-bending hindleg hocks `+1`).
   - Three continuous modes (`BozkurtMode`): `'trot'` (4-beat ground-hugging trot), `'leap'` (parabolic chasm/obstacle vault), and `'howl'` (all 4 paws planted flat on `heightFn` with chest/neck/head lifted skyward and jaw/tail articulation).

### Winged Flight & Soaring (`createProceduralOwlRig`, `createSideProfileEagleRig`, `wrapUnifiedWingedCreature`)
- **Multi-Joint Wings:** `leftInnerWing` / `leftOuterWing` (or `nearShoulder`/`nearWrist` & `farShoulder`/`farWrist` in side profile) with scalloped primary feather geometry (`createFeatherWingGeometry`).
- **`updateWingedCreature` / `updateSideProfileEagle`:** Blends flapping stroke phases with banked thermal soaring (`glideRatio`), pitching `body`, `headPivot`, and `tailPivot` cleanly along velocity tangent `(vx, vy)`.
- **`evaluateSoaringPath`:** Parametric figure-eight / ascending thermal spline returning `{ x, y, vx, vy, facing }` cleanly clear of foreground trees and arches.
- **`wrapUnifiedWingedCreature`:** Wraps a PhyloPic CC0 SVG creature (`unifySVG` with `splitGroups: true`) into a flapping `WingedCreatureRig`.

### Mechanical & Custom Genre Rigs
For sci-fi mechs, drones, submersible tentacles, clockwork automatons, or locomotives:
- Compose pivot hierarchies (`THREE.Group`) using `tagSilhouetteGeometry(..., { surfaceType: 'hammered-metal' | 'burnished-armor' })`.
- Drive leg pistons/walkers with `solveTwoBoneLegIK`, rotating rotors/gears as linear functions of `t`, and trailing cables/antennae with `updateScarfRibbon` or `updateBannerRibbon`.

---

## 4. Secondary Cloth, Banners & Suspension Bridge Physics (`engine/motion/cloth.ts`)

| Helper | Geometry & Behavior | Anti-Artifact Rule |
| :--- | :--- | :--- |
| `createCloakGeometry` + `updateCloakCloth` | Pinned at shoulders (`y=0`), front edge hugs torso/thighs while weighted back hem (`aTrailWeight`) billows behind | Never balloon cloak forward across chest or detach from shoulder line |
| `createScarfGeometry` + `updateScarfRibbon` | Drapes downward (`-Y`, `-X`) under gravity at rest; flows into S-curve traveling waves with `velocityX` + `windStrength` | Never stick out stiffly like a horizontal rod when hero is paused |
| `createBannerRibbonGeometry` + `updateBannerRibbon` | Pennant/standard ribbon with forked swallowtail tip rippling cleanly in wind | Keep wave amplitude proportional to `u` distance from flagpole |
| `createHorseTailGeometry` + `updateHorseTail` | Dynamic tail plume reacting to gallop cadence and wind | Anchor root cleanly at croup |
| `evaluatePendulumAngle` + `updateLanternSwing` | Damped multi-harmonic swing (`amplitude`, `freq`, `phase`, `gustAmp`) for hanging lamps, chandeliers, pendulums | Always anchor pivot to a bracket, beam, or arch soffit |
| `evaluateBridgeDeflection` + `updateBridgePlankDeflection` / `updateSuspensionBridgePhysics` | Computes Gaussian mass deflection (`BridgeLoad[]`) across individual bridge planks, vertical droppers, and catenary handrail/carrier cables | Pass active hero + mount + creature X positions & masses every frame |
