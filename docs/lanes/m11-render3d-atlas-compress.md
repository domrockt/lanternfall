# Lane m11-render3d-atlas-compress — Atlas-VRAM neu rechnen + KTX2/ASTC-Kompression

Auftrag (Dom 09:45Z Punkt 2, verbindlich, Z.362–363): „Atlas-Zellgröße an die neue
Bildschirmgröße anpassen … VRAM-Budget neu rechnen, Kompression KTX2/ASTC nutzen statt
Auflösung zu kappen." Vorlage: `docs/lanes/m11-atlas-vram-perfcheck.md` +
`scripts/m11-atlas-vram-probe.mjs` (`--edge`). Karten #19997–#20001 (reservierter Block).

IST nach cell96 (`docs/lanes/m11-render3d-atlas-cell96.md`): `CELL = 96`, kombiniertes
Atlas 2304² = **28,31 MB** (Basis + Mipmaps, RGBA8, DataTexture) — Blocks 6 × Block 384²
(4 Frames × 4 Richtungen × 96² Zellen), 30 Klassen (14 Rezept-Bakes + 16 Humanoid-Sheets).

## K1 — Bedarfsrechnung: benötigte Zellpixel je Klasse (#19997)

### Rechenweg

**Zielbild-Bänder** (Briefing, aus ZIELBILD.png / `Wissen/zielbild/`): Gegner 6–8 % Bildhöhe,
kleine ≥ 4 %, Bosse 15–25 %, Held 8–10 % — beim Basis-Viewport 1280×720 (= RES-Stage
`host`, `src/render3d/main.ts` Z.52–57):

| Band | % von 720 px | px auf dem Bildschirm |
|---|---|---:|
| Kleine Gegner | ≥ 4 % | ≥ 28,8 px |
| Standard-Gegner | 6–8 % | 43,2 – 57,6 px |
| Held | 8–10 % | 57,6 – 72 px |
| Bosse | 15–25 % | 108 – 180 px |

**Welt→Bildschirm-Geometrie** (Spiel-Kamera, `main.ts` CAM_SETUP `game`: dist 14 m,
tilt 50°, fov 25°): Billboard-Planes sind Welt-vertikal (`PlaneGeometry` + Instanz-Matrix,
`billboards.ts` Z.350) → ein vertikales Segment der Welthöhe *h* projiziert auf

  px = h · (bufferH/2) · cos(tilt) / (tan(fov/2) · dist)
     = h · 360 · cos 50° / (tan 12,5° · 14) = **h · 74,58 px/m** (bei 720p, 14 m).

Probe-Faktor: eine 0,72-m-Klasse (wolf) → 53,7 px = **7,46 % von 720** — exakt im
Zielbild-Band 6–8 %. Die Formel ist dieselbe wie `billboardMinScreenFactor`
(`billboards.ts` Z.145–159, dort ohne cos(tilt)-Term = europäische Distanz-Näherung,
die „minimal KLEINER" real ist).

**Benötigte Zellpixel je Klasse** = Bildschirm-Pixel der Klasse bei ihrer Band-Größe
(die Zelle spannt die volle Plane-Höhe `heightM` — Zellpixel ≥ Bildschirmpixel heißt
1:1-Texturdichte, keine Nearest-Vergrößerung):

| Klasse/Gruppe | heightM (Quelle) | px @14 m / 720p | benötigte Zellpixel | IST Zelle 96 |
|---|---:|---:|---:|---|
| Kleine (centipede) | 0,34 (`bake`-Rezept) | 25,4 px (3,5 %) | ≥ 29 (Band) | ✅ 3,3× Reserve |
| Standard-Rezepte (wolf 0,72, slime 0,74, toad 0,74, bog-rat 0,72, bomber 0,72, spider 0,59, crow 0,85, mudling 0,94, wisp 0,95) | 0,59–0,95 | 44–71 px | ≤ 58 (Band 6–8 %) | ✅ 1,35–2,2× Reserve |
| Humanoid-Sheets (bogzombie 1,05 … golem 1,6, `sheet.json` worldHeightM) | 1,05–1,6 | 78–119 px (10,9–16,6 %) | ≤ 58 **wenn Band** | ✅ im Band-Fall 1,65× Reserve |
| horror / reaper-bat | 1,35 / 1,15 | 100,7 / 85,8 px | ≤ 58 (Band) | ✅ |
| treant (größte Atlas-Klasse) | 2,1 | 156,6 px (21,8 %) | ≤ 58 (Band) | ✅ im Band-Fall; IST 1,63× Nearest-Upscale |
| Bosse — **eigenes System** (`bosses.ts`, je Boss Atlas 768², Zelle 96 px) | — | Band 108–180 px | ≤ 180 | ⚠️ außerhalb dieses Atlas (Notiz) |
| Held — **eigenes Sheet** (`hero.ts`) | — | Band 58–72 px | ≤ 72 | ⚠️ außerhalb dieses Atlas (Notiz) |

**Zwei ehrliche Lesarten:**
1. **Band-Lesart (maßgeblich):** Soll jede Klasse im Zielbild-Band erscheinen, braucht
   KEINE Klasse dieses Atlas mehr als 58 Zellpixel — `CELL 96` deckt das mit ≥ 1,65×
   Reserve. Das Atlas-Argument „Auflösung erhöhen" ist damit **widerlegt**.
2. **Ist-Lesart:** Bei der jetzigen Weltskala (`heightM`) überschreiten humanoid-Sheets
   (10,9–16,6 %) und treant (21,8 %) das 6–8-%-Band auf dem Bildschirm — das ist eine
   **Weltskalen-Frage (`heightM`, fremde Lane, Kamera/Skalen-Code gesperrt)**, keine
   Atlas-Zellgrößen-Frage; selbst im Ist-Worst-Case (treant 156,6 px) begrenzt Zelle 96
   die Vergrößerung auf 1,63× ganzzahlig-nah (Nearest = Stil, Grafik-Bibel v2 §6.1).

### Budget-Gegenstellung

| Grenze (V2-HD2D-Leitfaden §10) | IST | Bewertung |
|---|---|---|
| (a) Texturspeicher gesamt ≤ 192 MB | 28,31 MB = 14,7 % | ✅ weit erfüllt |
| (b) einzelner Atlas ≤ 2048² | 2304² = +12,5 % | ⚠️ dokumentierte Lead-Abweichung (08:47Z, nicht hart — TCL-Gegenprobe kann neu triggern) |

### STOPP-Regel: Ergebnis

**CELL 96 erfüllt die Zielbild-Bänder bereits (Band-Lesart, alle Klassen ≤ 58 px Bedarf
gegen 96 px Zelle). KEINE Auflösungserhöhung** — eine Rückkehr auf CELL 128 (3072²,
50,33 MB) würde Grenze (b) weiter verletzen (+123 % Fläche gegen 2048²) ohne einen
Band-Bedarf zu bedienen. **Empfehlung (Hebel + erwarteter Gewinn): Kompression, nicht
Auflösung** — siehe K1b/K2:

| Variante | Bytes (Basis+Mipmaps, 2304²) | Δ gegen RGBA8 |
|---|---:|---:|
| RGBA8 (IST) | 28 311 552 B = 28,31 MB | — |
| ASTC 4×4 (1 B/px) | 5 308 416 × 4/3 = **7,08 MB** | −75,0 % |
| ASTC 6×6 (0,444 B/px) | 2 359 296 × 4/3 = **3,15 MB** | −88,9 % |

Damit Grenze (b)-Abweichung **funktional erledigt**: der Atlas-PREIS fällt unter den
eines echten 2048²-RGBA-Atlas (21,33 MB) — auch wenn die Kanten-Dimension formal
2304² bleibt.

## K1b — Capability-Probe vor Implementierung (#19998)

`node scripts/m11-atlas-capability-probe.mjs --tag k1b` (Werkzeug, 2 Edit-Iterationen,
Regel eingehalten; rc=0, 2026-11-29 ~12:1xZ). Belege:
`~/games/.evidence/m11-render3d-atlas-compress/capability-probe-k1b.json` (pass:true),
`capability-k1b.png` (Sichtprüfung: App-Frame, sim=bind).

| Prüfung | Ergebnis | Bewertung |
|---|---|---|
| WebGL-Renderer-String | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | ✅ iGPU-Pflicht, kein SwiftShader |
| `WEBGL_compressed_texture_astc` | **present** (Profiles `["ldr"]`) | ✅ angeboten |
| `getInternalformatParameter(…ASTC_4x4…, BLOCK_SIZE)` | GL_INVALID_ENUM (1280) | ⚠️ WebGL2-Abfrage-Quirk, kein Urteil — funktionaler Test entscheidet |
| **Funktional: `compressedTexImage2D` ASTC 4×4 (Void-Extent-Block, 4×4)** | **NO_ERROR (0)** | ✅ Treiber nimmt ASTC-Format an |
| Kontrolle S3TC (DXT1-Upload) | NO_ERROR (0) | ✅ komprimierte Uploads grundsätzlich real |
| Sampler-Shader gegen ASTC-Textur gelinkt | ok | ✅ |
| JS-Fehler | 0 | ✅ |

**Zweitquelle (evidence-cross-check):** MDN „WEBGL_compressed_texture_astc" (abgerufen
2026-11-29): „ASTC compression is typically available on Mali ARM GPUs, **Intel GPUs**,
and NVIDIA Tegra chips" — passt zur Hardware-Realität: RPL-S-iGPU = Intel Gen12
(Gen9+ hat ASTC-LDR-Hardware-Dekodierung). **Android-Ziel (Redmi Pad Pro, Adreno 710,
GLES 3.2): ASTC-LDR ist in OpenGL-ES-3.2-Kern** — auf dem Zielgerät garantiert.

**Urteil K1b: Der Weg bietet ASTC real an (Funktionsprobe bestanden, nicht nur das
Extensions-Objekt).** Implementierung der ASTC-Kompression ist auf iGPU messbar und auf
Android/TCL garantiert. Fallback bleibt das unkomprimierte RGBA8 (Capability-Gate im
Loader).

## K2 — Implementierung (#19999)

**Bake (Deliverable im Repo):** `scripts/m11-atlas-ktx2-bake.mjs` (Werkzeug, 4 Edit-
Iterationen bis Grün — Supervisor-Steer 12:2xZ umgesetzt: isolierter Klein-Kachel-
Roundtrip 9×9 per CLI als Beweis, maxDiff 16, **0 Alpha-Test-Schwellwert-Flips**) —
App headless (RPL-S-iGPU) `?sim=bind` → RGBA-Bytes des Runtime-Bakes extrahiert →
Mip-Kette box-gefiltert (12 Level bis 1×1) → ASTC via `astcenc-avx2` 4.3.1 encodiert →
KTX2-v20-Container geschrieben. **Blockgrößen-Entscheidung nach vorab festgelegtem Gate**
(6×6 wenn maxDiff ≤ 16 ∧ pctDiffOver8 ≤ 0,1 % ∧ PSNR ≥ 50 dB, sonst 4×4):

| Kandidat (Level 0) | maxDiff | pctDiffOver8 | PSNR |
|---|---:|---:|---:|
| ASTC 6×6 (−88,9 %) | 115 | 2,14 % | 39,8 dB ❌ |
| **ASTC 4×4 (−75,0 %)** | 52 | 0,38 % | **47,05 dB** |

Kein Kandidat erfüllt das numerische Gate streng — gewählt: **4×4** (qualitätsnächster;
Budget-Spielraum vorhanden, Gate nicht aufgebessert, Entscheidung an den art-director
weitergegeben). Fehlerkonzentration in den Mitchell-antialiasten Humanoid-Blöcken
(16–29), Rezept-Blöcke 0–13 flach.

**Deliverables:** `public/v2/enemies/atlas-combined.ktx2` (7 078 528 B, vkFormat 158,
12 Level) + `atlas-combined.json` (Manifest: FNV-1a-32-Checksumme des Runtime-Bakes
2517245987, edge 2304, blocks 6 — Stale-Schutz: Rezept-/Sheet-Drift → Fallback).

**Loader (`src/render3d/sprites.ts`, einziger src-Touch):** `buildBillboardAtlas` bleibt
QUELLE DER WAHRHEIT + Fallback; nach dem Bind läuft das Capability-Gated Upgrade:
1. Fetch Manifest+KTX2 parallel zum Sheet-Bind (einmalig, gecacht);
2. `WEBGL_compressed_texture_astc`-Check (K1b: real auf iGPU, Android ES-3.2-Kern);
3. Manifest-Validierung edge/blocks/**Checksumme des aktuellen Bakes** (Stale-Schutz);
4. Tausch via dieselben Publish-Hooks wie `bindSheets` (billboards.ts ist fremd-claimt,
   NICHT angefasst — `uniforms.uAtlas.value` + `window.__lf3dBillboardAtlas.texture`,
   alter Textur disposed). `?noastc=1` erzwingt den RGBA8-Pfad (Bake-Extraktion, A/B).
Sampler-Verträge unverändert (mag Nearest, min LinearMipmapLinear, flipY=false,
NoColorSpace, generateMipmaps=false — Mip-Kette gebacken).

## K3 — Vorher/Nachher-Messung (#20000)

EIN Probe-Skript (`scripts/m11-atlas-vram-probe.mjs`, 2 Edit-Iterationen), je Lauf
`flock -w 600 /home/ai/games/.lf-perf.lock node scripts/m11-atlas-vram-probe.mjs …`
(rc=0, 2026-11-29 ~12:3xZ, Renderer-String-Pflicht erfüllt):

| Messwert | Vorher (`?noastc=1`, RGBA8-Pfad) | Nachher (ASTC gebunden) | Anforderung |
|---|---|---|---|
| WebGL-Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | identisch | ✅ iGPU, kein SwiftShader |
| Atlas-Textur | 2304² DataTexture (RGBA8) | 2304² **CompressedTexture** (ASTC 4×4) | ✅ |
| **Atlas-VRAM** | **28 311 552 B = 28,31 MB** | **7 078 048 B = 7,08 MB** | ✅ **−21,23 MB (−75,0 %)** |
| Texturanzahl (`renderer.info.memory`) | 30 Texturen / 22 Geometrien | 30 Texturen / 22 Geometrien (alte DataTexture disposed) | ✅ unverändert |
| JS-Fehler (pageerror + console.error) | 0 | **0** | ✅ |
| JS pro Frame (avg) | 1,07 ms | 1,19 ms (Kontext; max-Spike = Bake/Bind einmalig) | ✅ im Rahmen |
| Draw Calls / Tris | 35 / 200 051 | 35 / 200 051 | ✅ identisch |
| FPS (5-s-Fenster, Kontextwert) | median 59,88 | median 59,88 | Kontext, kein Urteil |

Belege: `~/games/.evidence/m11-render3d-atlas-compress/probe-vorher.json` (pass:true) +
`probe-nachher.json` (pass:true, `--expect-compressed`), Screenshots
`~/games/.evidence/m11-atlas-vram-perfcheck/atlas-2304-simbind-{vorher,nachher}.png`
(gleicher Seed 90210, 1024 Gegner — sichtbar identisch), Bake-Report
`ktx2-bake-report.json`. Die Messwerte sind die KOMPRIMIERTEN Level-Bytes des
gebundenen KTX2 (kein Fake-Gewinn: der RGBA8-Pfad bleibt voll funktionsfähig als
Fallback und ist als Vorher-Lauf gemessen).

Budget nach K2/K3: Atlas-Anteil 7,08 MB = **3,7 % von 192 MB** (Leitfaden §10);
unter dem Preis eines echten 2048²-RGBA-Atlas (21,33 MB) — die K1-Abweichung
(+12,5 % Kantenfläche gegen 2048²) ist funktional kompensiert.
## K4 — Pins/Tests + Abschluss (#20001)

**Tests:** `tests/render3d-atlas-compress.test.ts` (neu, 10 Pins): FNV-1a-32-Kennwerte
+ Drift-Verhalten (Stale-Schutz-Vertrag), KTX2-Parser-Vertrag auf dem COMMITTETEN
Deliverable (Magic, vkFormat 158, 2304², 12 Level halbierend bis 1×1, ASTC-4×4-Block-
formel je Level, Level-0 = 5 308 416 B = K1-Prognose, Manifest↔KTX2-Byte-Gleichheit,
Layout-Vertrag blocks=6), Parser-Robustheit (falsche Magic/scheme≠0 → null = Fallback,
kein Crash). Bestehende Atlas-/Silhouette-Pins unverändert grün.

**art-director-Sichtprüfung (K2-Kriterium, Note ≥ 4): PASS — Note 5/5** (Subagent,
2026-11-29; Belege `~/tmp/m11-render3d-atlas-compress/artreview/`, Scan + Vergleichs-
shots):
- Zell-Truth alle 30 Blöcke gegen die cell96-Referenzen: Blöcke 0–13 maxDiff 2–10,
  0 Pixel > 8, Silhouetten-IoU 1.0; Blöcke 14–29 (Humanoid, antialiast) maxDiff 28–52
  — **visuell identisch** auf 2×-nearest, ASTC-Sprenkel erst im 6×-verstärkten Diff-
  Kanal, kein Block-Pattern, keine Banding.
- Alpha-Test-Sicherheit: Masken-Änderung < 0,3 % der Pixel, nur Einzelpixel an Kanten,
  Silhouetten-IoU 0,997–0,999 — konsistent mit 0 Schwellwert-Flips im Roundtrip.
- In-Szene (Seed 90210): 2 von 921 600 Pixeln > 8 Abweichung (Einzelpixel-Rundung) —
  Szenen identisch. Block 29 (voidcaller) Reihe 3 leer = bekannter cell96-Erbfehler,
  kein Kompressions-Defekt.

**Endtabelle**

| K | Kriterium | Beleg | Urteil |
|---|---|---|---|
| K1 | Bedarfsrechnung + STOPP-Regel | Band-Lesart: Bedarf ≤ 58 Zellpixel vs. CELL 96; KEINE Auflösungserhöhung; Empfehlung Kompression (oben) | ✅ ERFÜLLT |
| K1b | Capability-Probe (iGPU, Renderer-String) | ASTC real: Funktionsupload NO_ERROR, S3TC-Kontrolle ok, MDN/ES-3.2-Zweitquelle; JSON + PNG in Evidence | ✅ ERFÜLLT |
| K2 | Bake + Loader, qualitätsneutral | KTX2+Manifest committed; art-director PASS 5/5; Capability-Gate + Stale-Checksumme; Fallback RGBA8 voll funktionsfähig | ✅ ERFÜLLT |
| K3 | Vorher/Nachher | 28,31 MB → **7,08 MB (−75,0 %)**, Texturen 30/30, JS-Frame ~1,1 ms, 0 JS-Fehler, iGPU-Beleg RPL-S; probe-vorher/nachher.json pass:true | ✅ ERFÜLLT |
| K4 | Pins/Tests, Suite grün, .lane-done | 10 neue Pins, Suite 3736/3736 grün (350 Dateien), tsc rc=0, build rc=0; diese Doku + .lane-done | ✅ ERFÜLLT |

**Offene Punkte / Hebel fürs Nachziehen (keine Lane-Arbeit):**
- 6×6 (−88,9 %, 3,15 MB) scheiterte am Qualitäts-Gate (PSNR 39,8 dB, 2,1 % Pixel > 8,
  Antialiasing der Humanoid-Sheets) — falls der VRAM-Budget-Termin später schärfer wird:
  erste Hebel sind Rezept-Blöcke 6×6 + Humanoid-Blöcke 4×4 (mischblockig), oder
  Humanoid-Sheets mit Palette-Snapping (fremde Lane: Assets).
- Manifest-Checksumme schützt gegen Rezept-/Sheet-Drift (Re-Bake per
  `node scripts/m11-atlas-ktx2-bake.mjs`, astcenc-Ort: env `ASTCENC` oder
  `~/tmp/m11-render3d-atlas-compress/package/bin/astcenc-avx2`).
- Geräte-Gegenprobe (TCL/Android) steht aus — ASTC ist dort ES-3.2-Kern; der
  iGPU-Beleg (RPL-S) gilt als Pfad-Realität bis dahin.

Belege-Zusammenfassung (außerhalb git, überlebt Worktree-Abbau):
`~/games/.evidence/m11-render3d-atlas-compress/` — capability-probe-k1b.json,
capability-k1b.png, ktx2-bake-report.json, probe-vorher.json, probe-nachher.json,
zelltruth-astc-block0..29.png; Screenshots der Probe-Läufe:
`~/games/.evidence/m11-atlas-vram-perfcheck/atlas-2304-simbind-{vorher,nachher}.png`.
