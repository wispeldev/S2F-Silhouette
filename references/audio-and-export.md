# Procedural Web Audio Synthesis, Mastering & CLI Export Pipeline

Reference for `engine/audio/synth.ts`, `scripts/scaffold.mjs`, `scripts/capture.mjs`, `scripts/contact-sheet.mjs`, and `scripts/measure.mjs`.

---

## 1. Procedural 48 kHz Web Audio Synthesizer (`engine/audio/synth.ts`)

`createShadowAudioSynth(world: WorldSpec)` (`ShadowAudioSynth`) and `renderWorldAudio(world, sampleRate = 48000)` synthesize the full ambience, modal score, and foley deterministically from `createRng` + `WorldSpec` — zero external MP3/WAV packs required.

### Dual Execution Modes
- **Live Interactive Preview (`AudioContext`):** `startLive(t)`, `seek(t)`, `update(t, dt)`, `setMuted(bool)` for browser playback.
- **Deterministic Offline Render (`OfflineAudioContext`):** `renderOffline(48000)` renders sample-accurate 48 kHz stereo PCM into `RenderedAudioPayload` (`{ wavBase64, sampleRate, duration, channels }`) via `encodeWav16Stereo` + `uint8ToBase64`.

### Soundscape & Reverb Architecture
- **Hall Convolution IR (`createHallImpulseBuffer`):** Deterministic stereo impulse response (early reflections + damped exponential tail) shared across wet/dry buses so score and foley inhabit the same cavernous physical space.
- **Seamless Ambience Bed (`createSeamlessNoiseBuffer` + `scheduleAmbienceBed`):** Equal-power looped pink-weighted noise modulated by slow LFO sweeps across `AmbientMoodKind`:
  - `'twilight-wind'`, `'deep-gorge'`, `'clockwork-hall'`, `'celestial-dawn'`, `'desert-dusk'`, `'steppe-dusk'`, `'canyon-ambush'`, `'night-siege'`, `'otuken-dawn'`, `'deep-space'`, `'noir-rain'`, `'ocean-abyss'`.
- **Modal Score & Drone Pad (`scheduleDronePad` + `scheduleModalScore`):**
  - Low bowed sub/drone pad tracking scene root pitch.
  - Karplus-Strong plucked string synthesis (`synthesizePluckBuffer`) for harp/koto/kopuz motifs, additive crystalline chimes (`scheduleCrystallineChime`), and optional rhythmic frame/war-drum patterns (`scheduleDavulHit`).

### All 25 Procedural Audio Cue Classes (`AudioCueKind`)

Every `AudioCueEvent` supports `{ time, kind, intensity (0.05..1.0), pan (-1..+1), pitch (0.5..2.0), label? }`:

| Cue Kind | Acoustic Synthesis | Typical Trigger |
| :--- | :--- | :--- |
| `'footstep'` | Low triangle thud + bandpass gravel/timber grit burst | `generateFootstepCues` aligned to IK stride plants |
| `'hoofbeat'` | 4-beat gallop thud cluster + turf grit scatter | Mounted gallop / cavalry beats |
| `'bridge-creak'` | Filtered sawtooth wood groan sweep | Stepping onto `SuspensionBridgeRig` planks |
| `'transition-whoosh'` | Swept bandpass noise burst into hall IR | Scene boundaries & rapid camera pushes |
| `'wind-gust'` | Resonant bandpass wind swell | Ridge crests, canyon gaps, storms |
| `'ambient-shift'` | Soft harmonic chime cue (`293.66 Hz`) | Subtle mood/lighting shifts |
| `'bell-toll'` | Inharmonic bronze bell partials (`0.5x..2.756x`) | Watchtowers, clocks, harbor beacons |
| `'observatory-chime'` | Cascading stereo crystalline chord (`D5, A5, D6, F#6`) | Star/portal reveals, finale resolutions |
| `'davul-hit'` | Deep membrane pitch-drop boom (`tokmak`) or crisp rim slap (`citpit`) | Ceremonial, siege, or epic percussion hits |
| `'kopuz-accent'` | Resonant plucked string + harmonic drone | Dramatic motif accents |
| `'arrow-whoosh'` | High-to-low Doppler whistle + rushing air | Flying arrows, darts, energy bolts, thrusters |
| `'steel-clash'` | 5 inharmonic metallic partials + high-pass spark burst | Blade parries, hull impacts, gear locks |
| `'wolf-howl'` | Dual-formant vibrato harmonic glide into canyon echo | Creature/wolf calls in wilderness scenes |
| `'banner-snap'` | Crisp snapping cloth bandpass transient | Standards, sails, or flags catching wind |
| `'fire-crackle'` | Warm hearth noise + staggered micro-pop sparks | Torches, braziers, campfires, thrusters |
| `'curtain-swish'` | Plush velvet bandpass sweep + wooden track glide | `P14_THEATER_CURTAINS` opening & closing |
| `'stone-collapse'` | Sub-bass tremor (`58 -> 24 Hz`) + 6 staggered rubble impacts | Collapsing bastions, landslides, splintering impacts |
| `'synth-pad'` | Detuned 3-oscillator sawtooth pad with low-pass sweep | Sci-Fi, ambient transitions, dreamscapes |
| `'thruster-hum'` | Sub-52 Hz sine + 160 Hz low-pass noise rumble | Starships, rockets, orbital thrusters |
| `'laser-pulse'` | Rapid frequency-swept resonant sawtooth bolt | Sci-Fi weapons, energy barriers |
| `'rain-bed'` | Band-limited 1.4–5.2 kHz granular pink rain hiss | Noir alleys, storms, rainy nights |
| `'thunder-crack'` | Sharp crackling noise burst sweeping down to 85 Hz in hall IR | Lightning strikes, dramatic storms |
| `'train-rhythm'` | Dual-hit rhythmic rail clack (`520 / 680 Hz`) | Locomotives, bridge crossings |
| `'sonar-ping'` | High-Q `1180 Hz` pure sine ping into cavern reverb | Submarines, deep ocean exploration |
| `'whale-call'` | Slow expressive formant pitch-glide (`165 -> 245 -> 132 Hz`) | Ocean abyss, maritime majesty |

---

## 2. Project Scaffolder (`scripts/scaffold.mjs`)

Creates a clean, self-contained film workspace by copying `templates/`, `engine/ -> src/engine/`, and `scripts/ -> scripts/` with zero leftover `outputs/`, `node_modules/`, or demo worlds:

```bash
node scripts/scaffold.mjs --out ./my-space-odyssey --name my-space-odyssey --aspect 9:16
```

| Flag | Default | Purpose |
| :--- | :--- | :--- |
| `--out, -o <dir>` | *(required)* | Target project folder |
| `--name, -n <slug>` | sanitized folder name | Sets `package.json` `name` and project title tokens |
| `--aspect, -a <16:9\|9:16\|1:1>` | `16:9` | Locks default aspect in `package.json` & `src/main.ts` |
| `--force, -f` | `false` | Overwrite inside non-empty target directory |

---

## 3. Deterministic Capture & `-16 LUFS` Export (`scripts/capture.mjs`)

`capture.mjs` boots an in-process Vite server, launches local Chromium/Chrome/Edge via `playwright-core` (zero browser download), waits for `window.__shadowStage.ready === true`, applies `--aspect` + `--size`, and fails immediately on any `console.error`, `pageerror`, failed request, lost WebGL context, or black frame.

### Key CLI Flags

| Flag | Values / Default | Purpose |
| :--- | :--- | :--- |
| `--aspect` | `16:9` \| `9:16` \| `1:1` (auto-detected from `--size` or `16:9`) | Sets `?aspect=<preset>` and auto-defaults `--size` (`1920x1080`, `1080x1920`, `1080x1080`) |
| `--quality` | `1080p` \| `4k` (default `1080p`) | Auto-sets `3840×2160` (`16:9`), `2160×3840` (`9:16`), or `2160×2160` (`1:1`) when `--size` is omitted |
| `--codec` | `h264` \| `h265` (default `h264`) | Encodes H.264 High (`crf 18`) or HEVC H.265 (`libx265`, `-tag:v hvc1`, `crf 20`) |
| `--voiceover` | `<path/to/voice.wav\|mp3>` | Sidechain-ducks synth/foley `-6 dB` under narration before `-16 LUFS` mastering |
| `--size` | `<WxH>` (even dimensions required for `yuv420p`) | Explicit pixel resolution (e.g. `1280x720`, `1080x1920`, `900x900`) |
| `--out` | `outputs/round-1` | Destination directory for PNGs, JSON metrics, WAV, and MP4 |
| `--fps` | `30` (`24` \| `30` \| `60`) | Deterministic step rate (`step(1 / fps)`) |
| `--world` | optional `<world-id>` | Passes `?world=<id>` if a project exposes multiple worlds |
| `--stills-only` | boolean | Captures dynamic scene start/mid/end stills, transition midpoints (`t12..`), `storyboard.png`, `motion_proof_strip.png`, `exploded.png`, and `layers_5x3.png` (NO MP4) |
| `--exploded` / `--layers` | boolean | Captures `38°` exploded stack and/or isolated `layer_0..14.png` + `layers_5x3.png` |
| `--motion-strip` / `--strip-times` | boolean / `t0,t1,t2,t3` | Captures 4x1 sequential motion strip (default `0.0,0.22,0.44,0.66`) |
| `--gallop-strip` | `t0,t1,...` | Optional secondary motion proof strip |
| `--diag-time` | `<seconds>` | Timestamp used for `exploded.png` and `layers_5x3.png` |
| `--video` | boolean | Pipes every stepped frame as PNG into FFmpeg (`libx264`, `-profile:v high`, `-level 4.1`, `-pix_fmt yuv420p`, `BT.709`, `-crf 18`, `+faststart`) |
| `--audio` / `--no-audio` | `--audio` enabled by default with `--video` | Calls `renderAudio(48000)`, runs 2-pass FFmpeg `loudnorm=I=-16:TP=-1.5:LRA=11`, muxes `aac 192k 48kHz stereo` |
| `--tag` / `--video-name` | optional string | Appends suffix to outputs or sets custom MP4 filename |

### Verification Pipeline
1. After muxing, `capture.mjs` runs `ffprobe -count_frames` to verify exact `h264`, `yuv420p`, `width×height`, `frames === round(duration * fps)`, duration tolerance (`<= 0.15s`), and audio stream presence.
2. Automatically runs `measureDirectory` (`scripts/measure.mjs`) and writes `metrics.json`, failing on any `FAIL` gate.

### Standalone Contact Sheets (`scripts/contact-sheet.mjs`)
Preserves native tile aspect ratios cleanly across `16:9`, `9:16`, and `1:1` (zero stretching or cropping):
```bash
node scripts/contact-sheet.mjs --mode storyboard --dir outputs/gate2
node scripts/contact-sheet.mjs --mode layers --dir outputs/gate2
node scripts/contact-sheet.mjs --mode motion-strip --dir outputs/gate2
node scripts/contact-sheet.mjs --mode compare --a outputs/round-1 --b outputs/round-2 --out outputs/compare.png
```
