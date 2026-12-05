# S2F-Silhouette

[![Sürüm](https://img.shields.io/badge/s%C3%BCr%C3%BCm-v0.0.1-c97a2e?style=flat-square)](CHANGELOG.md)
[![Three.js](https://img.shields.io/badge/Three.js-r175-000000?style=flat-square&logo=threedotjs)](https://threejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=fff)](engine/)
[![WebGL2](https://img.shields.io/badge/WebGL2-GLSL%2015--Katman-E34F26?style=flat-square&logo=webgl&logoColor=fff)](engine/shaders/)
[![FFmpeg](https://img.shields.io/badge/FFmpeg-H.264%20%2F%20-16%20LUFS-007808?style=flat-square&logo=ffmpeg&logoColor=fff)](scripts/capture.mjs)
[![Lisans](https://img.shields.io/badge/lisans-AGPL--3.0-blue?style=flat-square)](LICENSE)

[**English (README.md)**](README.md) | **Türkçe** | [Değişiklik Günlüğü (v0.0.1)](CHANGELOG.md)

**S2F-Silhouette**, Three.js / WebGL, deterministik prosedürel shader'lar, eklemli IK karakter/yaratık rigleri, anahtarsız CC0/MIT varlık birleştirme, 48 kHz Web Audio sentezi ve kare-senkronlu FFmpeg MP4 çıktısı üzerine kurulu evrensel **15 Katmanlı Arkadan Aydınlatmalı 2.5D Gölge Tiyatrosu Sinema Stüdyosu** ve Agent Skill'idir (`/S2F-Silhouette`).

**Herhangi bir hikâye türü için** — derin uzay yolculuğu, tarihi kuşatma, kara film (noir), okyanus keşfi, halk masalı, fantastik macera veya siberpunk takip — **`16:9` geniş ekran**, **`9:16` dikey** (sıfır siyah şeritli Reels / Shorts / TikTok) ve **`1:1` kare** oranlarda yerel (native) olarak üretilir.

---

## Video Demo & Storyboard Vitrini

> *`/S2F-Silhouette` kullanılarak üretilmiş örnek film (*Bozkurt'un Şafağı* — 42 sn kesintisiz tek-plan 16:9 render, `-16 LUFS` ses).* Skill ile başlatılan her yeni proje doğrudan sizin hikâye fikrinize, türünüze ve seçtiğiniz ekran oranına (`16:9`, `9:16` veya `1:1`) özel sıfırdan inşa edilir.

| 16:9 Ana Film (`1920×1080` · 30 fps · Sesli) |
| :---: |
| [![16:9 Gölge Tiyatrosu Önizlemesi](docs/media/preview-16x9.gif)](docs/media/demo-16x9.mp4)<br>[▶ 16:9 MP4 İzle / İndir (`demo-16x9.mp4`)](docs/media/demo-16x9.mp4) |

### 4 Perdeli Ön-Render Storyboard (`16:9`)
![16:9 4 Perdeli Storyboard](docs/media/storyboard-16x9.png)

---

## Yerel Çoklu Oran Mimarisi (`16:9` · `9:16` · `1:1`)

S2F-Silhouette, `16:9` bir sahneyi **asla** `9:16` içine sıkıştırmaz, letterbox siyah şerit eklemez veya kenarlardan kırpmaz. Her film kendi kamera frustumunu, gökyüzü kubbesini, sis şeritlerini ve kadife tiyatro perdelerini `resolveAspectProfile` ve `adaptCameraForAspect` (`engine/core/aspect.ts`) ile hedef orana göre yerel olarak kurar:

| Oran Ön Ayarı | Varsayılan Çözünürlük | Kadraj & Yaratıcı Kompozisyon |
| :--- | :---: | :--- |
| **`16:9`** Geniş Ekran | `1920×1080` | Geniş yatay panoramalar, asimetrik üçte-bir kamera payı, uzun asma köprüler/viyadükler, yan kanat çerçevelemesi |
| **`9:16`** Yerel Dikey | `1080×1920` | Yükseltilmiş gökyüzü kubbesi, yüksek kuleler ve ağaçlar, merkeze çekilmiş karakter takibi (`lookAt.x`'e `%85` yaklaşım), ince `~%2,5` kenar perdeleri, sıfır siyah şerit |
| **`1:1`** Kare | `1080×1080` | Dengeli merkezi anıtsal kadraj, simetrik kemerler/kapılar, kalibre edilmiş dikey görüş açısı (`1.16×`) |

---

## Temel Stüdyo Sistemleri

- **15 Katmanlı Z-Derinlik Sinema Yığını (`P00..P14`):** Arkadan aydınlatmalı gökyüzü kubbesinden (`Z = -72`) uzak dağlara, sis/tanrı ışıklarına, arka aksiyona, orta zemin arazisine, ana kahraman katmanına (`Z = -10`), ok/efekt katmanına, yakın dumana, ön plan kök/ağaçlara ve kameraya kilitli kadife perdelere (`Z = +6.0`) kadar tam derinlik ayrımı (`L0..L8` geriye dönük uyumlu takma adlarıyla).
- **Yönlü Üstten Kontur Işığı & 9 Yüzey Sınıfı (`ShadowSilhouetteMaterial`):** Saf `#030305` kadife silüetler, soğuktan sıcağa Z-sis geçişi, yönlü ufuk arka konturu, sahne başına 6'ya kadar dinamik nokta/spot yerel ışık, `P09 -> P08` gerçek gölge düşürme, parlaklık eşikli kağıt dokusu ve 9 materyal sınıfı (`velvet-paper`, `stone-strata`, `gnarled-bark`, `carved-wood`, `hammered-metal`, `burnished-armor`, `woven-felt`, `velvet-curtain`, `rock-strata`).
- **Sahneyle Uyumlu Dokuma Kadife Perdeler (`createTheaterCurtains`):** Çözgü/atkı/hav mikro dokulu `26×28` fiziksel kıvrımlı perde panelleri, açılırken tamamen yukarı çekilen üst başlık ve sahne gökyüzünden türetilen uyumlu koyu renk paleti.
- **Prosedürel R/G Fırça Darbeli Başlık & Kaligrafi Açılışı:** Perde üstünde veya sahne zemininde çizgi çizgi parlayarak oluşan kuru fırça harf/damga maskeleri (`painterly.ts`).
- **Eklemli IK Rigler, Dört Ayaklılar, Kanatlar & Kumaş Fiziği:** Deterministik 2-eklemli insan yürüme IK'sı (`createHeroRig`, `updateHeroGait`), dörtnala/tırıs koşan at ve kurt rigleri (`createWarhorseRig`, `createBozkurtWolfRig`, `createQuadrupedCaravanRig`), kanat çırpan/süzülen kuşlar (`createProceduralOwlRig`, `createSideProfileEagleRig`) ve yerçekimi etkisinde pelerin/atkı/sancaklar (`cloth.ts`).
- **Zemin Teması, Fizik & Yıkım:** `TerrainContactSolver` + analitik `WalkHeightFn`, kütle ağırlığına göre esneyen asma köprü (`SuspensionBridgeRig`), kıymıklanarak çok parçalı devrilen ağaçlar (`createSplinteringTree`), taş bloklara ayrılarak yıkılan kale burçları ve yapısal `ShapeGeometry` ok/mermiler.
- **Anahtarsız CC0/MIT Varlık Birleştirme:** `scripts/fetch-asset.mjs` aracı PhyloPic, Iconify ve PolyHaven'dan ücretsiz CC0/PD/MIT SVG ve `<= 3 MB` GLB modelleri indirir; `unifySVG` ve `unifyGLB` hepsini `ShadowSilhouetteMaterial` estetiğine kilitler.
- **48 kHz `-16 LUFS` Web Audio Sentezi:** Salon IR yankısı, eksiksiz pembe gürültü rüzgar yatakları, Karplus-Strong telli çalgılar, modal dronlar ve 17 prosedürel ses sınıfı (`footstep`, `hoofbeat`, `bell-toll`, `steel-clash`, `stone-collapse`, `curtain-swish` vb.).

---

## `/S2F-Silhouette` Skill Kullanımı

Yapay zekâ çalışma alanınızda **`/S2F-Silhouette`** komutunu çağırın (veya [`SKILL.md`](SKILL.md) dosyasını yükleyin). Skill **3 Kapılı (3-Gate) İnsan Onaylı Yönetmen Akışı** uygular:

1. **Alım (3 Yol):** Doğrudan Prompt, Etkileşimli `/grill-me` Yönetmen Röportajı veya Mevcut Dosya/Metin İçe Aktarma.
2. **Kapı 1 (`story.md`) — Onay Durağı:** Hikâye türü, yerel oran (`16:9` / `9:16` / `1:1`), 15 katmanlı sahne/mimari planı, ışık/renk yayı ve ses zaman çizelgesi netleşir.
3. **Kapı 2 (Gerçek WebGL PNG Storyboard) — Onay Durağı:** Proje kurulur, TypeScript dünyası derlenir; `--stills-only` ile kareler, `storyboard.png`, `motion_proof_strip.png`, `exploded.png`, `layers_5x3.png` ve `metrics.json` üretilip görsel olarak denetlenir. Video render öncesi onayınız alınır.
4. **Kapı 3 (Final Render & Doğrulama):** H.264 High (`yuv420p`, `BT.709`) video ve 2 geçişli `-16 LUFS` stereo AAC (`192k`, `48 kHz`) ses birleştirilir, `ffprobe` ile tam kare sayısı ve süre doğrulanır.

---

## Hızlı Başlangıç (CLI)

Gereksinimler: **Node.js 20+**, yerel **Chrome / Chromium / Edge** ve `PATH` üzerinde **FFmpeg / ffprobe**.

```bash
# 1. Yeni bağımsız gölge-tiyatrosu projesi oluştur (16:9, 9:16 veya 1:1)
node scripts/scaffold.mjs --out ./benim-filmim --name benim-filmim --aspect 9:16

# 2. Bağımlılıkları kur & tarayıcıda canlı önizle
cd benim-filmim
npm install
npm run dev

# 3. İsteğe bağlı anahtarsız CC0/MIT silüet veya 3D obje indir
node scripts/fetch-asset.mjs --query "whale" --source phylopic --type svg --out assets/fetched
node scripts/fetch-asset.mjs --query "compass" --source iconify --type svg --out assets/fetched

# 4. Kapı 2: Deterministik WebGL storyboard & 15 katman tanı görselleri üret (henüz MP4 yok)
npx tsc --noEmit
npm run build
node scripts/capture.mjs --aspect 9:16 --stills-only --exploded --layers --out outputs/gate2

# 5. Kapı 3: Final sesli MP4 render al (-16 LUFS, H.264 High)
node scripts/capture.mjs --aspect 9:16 --fps 30 --video --audio --out outputs/final
```

> **Windows PowerShell 5.1 notu:** Komutları `&&` yerine `;` ile bağlayın (ör. `npx tsc --noEmit; npm run build`).

---

## Depo Yapısı

```text
S2F-Silhouette/
├── SKILL.md                          # Yönetmen skill talimatları & 3 kapılı iş akışı
├── README.md                         # İngilizce dokümantasyon & vitrin
├── README.tr.md                      # Türkçe dokümantasyon & vitrin
├── CHANGELOG.md                      # Sürüm notları (v0.0.1)
├── LICENSE                           # GNU AGPL-3.0 Lisansı
├── package.json                      # Paket meta verileri, betikler & Three/Vite/Playwright bağımlılıkları
├── .gitignore
├── docs/
│   └── media/                        # 16:9 demo MP4, önizleme GIF ve 4 perdeli storyboard PNG
├── engine/                           # Yeniden kullanılabilir TypeScript çok katmanlı motoru
│   ├── core/                         # aspect.ts, types.ts, rng.ts, stage.ts, lighting.ts, post.ts
│   ├── shaders/                      # silhouette.glsl.ts, sky.glsl.ts, mist.glsl.ts
│   ├── procedural/                   # terrain.ts, foliage.ts, architecture.ts, waves.ts, particles.ts, painterly.ts
│   ├── motion/                       # rig.ts, gait.ts, creature.ts, cloth.ts
│   ├── assets/                       # rubric.ts, unify.ts
│   ├── audio/                        # synth.ts (48 kHz Web Audio + 17 ses sınıfı)
│   └── director/                     # director.ts (StoryDirector), transitions.ts (8 geçiş operatörü)
├── scripts/                          # Python gerektirmeyen Node CLI araçları
│   ├── scaffold.mjs                  # Proje oluşturucu (--out, --name, --aspect)
│   ├── capture.mjs                   # Vite + playwright-core + FFmpeg yakalama & -16 LUFS birleştirme
│   ├── contact-sheet.mjs             # Oran koruyucu storyboard, 5x3 katman, hareket şeridi, A/B kıyaslama
│   ├── measure.mjs                   # pngjs parlaklık/kırpılma/kontrast/hareket analizörü
│   └── fetch-asset.mjs               # Anahtarsız PhyloPic / Iconify / PolyHaven CC0/MIT indirici
├── templates/                        # scaffold.mjs tarafından kopyalanan tür-bağımsız başlangıç şablonu
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   └── src/                          # main.ts (?aspect=...), world-template.ts, vite-env.d.ts
└── references/                       # Detaylı teknik kılavuzlar
    ├── aspect-and-camera.md          # 16:9 / 9:16 / 1:1 kadraj, adaptCameraForAspect, 8 geçiş
    ├── layers-and-lighting.md        # P00..P14 Z-derinlikleri, yönlü kontur ışığı, shader'lar, perdeler
    ├── motion-and-rigs.md            # İnsan IK, 4-bacaklı/kanatlı/mekanik rigler, kumaş & köprü esnemesi
    ├── procedural-worldbuilding.md   # TerrainContactSolver, kıymıklı ağaçlar, duvar yıkımı, fırça yazılar
    ├── asset-pipeline.md             # decideAssetStrategy, fetch-asset.mjs, unifySVG/unifyGLB
    ├── audio-and-export.md           # OfflineAudioContext, 17 ses, -16 LUFS, CLI referansı
    └── critic-rubric.md              # Nicel eşikler & 6 boyutlu PNG denetim kriterleri
```

---

## Lisans & Ticari Kullanım

- **[GNU Affero General Public License v3.0 (AGPL-3.0)](LICENSE)** altında lisanslanmıştır.
- Açık kaynak kullanım ve ağ/sunucu tabanlı dağıtımlarda kaynak kodun AGPL-3.0 kapsamında açıkça paylaşılması zorunludur.
- **Ticari / Kapalı Kaynak Kullanım İzni:** S2F-Silhouette'i kaynak kod paylaşımı olmadan kapalı kaynaklı ürünlerde, tescilli iş hatlarında veya ticari servislerde kullanmak için hak sahibinden **önceden yazılı izin / ayrı ticari lisans** alınması gerekir (`wispeldev@gmail.com`).
