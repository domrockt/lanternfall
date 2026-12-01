# Lane m11-render3d-atlas-ktx2-rebake

Ziel: `public/v2/enemies/atlas-combined.ktx2` + Manifest aus dem AKTUELLEN Sheet-Satz neu backen,
damit der Stale-Guard in `src/render3d/sprites.ts` (Manifest-Checksumme = FNV-1a-32 des Runtime-Bakes,
`sprites.ts:825`) wieder greift und der Default-Pfad die komprimierte ASTC-Textur bindet.
Reiner VRAM-/Speicher-Fix — **keine Optik-, Hoehen- oder Renderer-Aenderung**. Kein `src/render3d/**`-Edit,
keine per-Typ-`atlas.png` angefasst.

Ausgangslage (Briefing): nach `m11-assets-gegner-sheet-hardalpha` (Merge) war der kombinierte Atlas stale —
Default-Pfad band **2304² RGBA8 = 21,2 MB (~28,3 MB mit Mips)** statt **7,08 MB ASTC**.
Base dieses Laufs: `main` @ `b8d8aee6` — enthaelt **auch** `m11-assets-gegner-8typen-reforge-w3`
(slime, mudling, horror, wolf, toad, bomber, treant, centipede) → dieser Stand ist mitgebacken,
ein zweiter Re-Bake nach dem w3-Merge ist damit NICHT noetig.

## Akzeptanzgrenzen (VOR der Messung festgeschrieben, 01.12.)

| Kriterium | Grenze | Messung |
|---|---|---|
| Gebundene Textur Default-Pfad (`?sim=bind`, ohne `?noastc=1`) | **ASTC** (`isCompressedTexture`, `compressed.format=ASTC`), Kante 2304 | K1 (vorher), K3 (nachher) |
| Kompressed-Groesse | **<= 8 MB** Basis, **<= 10 MB** inkl. gebackener Mip-Kette | K2/K3 `compressedBytes` |
| Bindung | 8/8 Typen, **0 404**, **0 JS-Fehler** | K1/K3 |
| Renderer | Mesa Intel RPL-S iGPU, **kein** SwiftShader/llvmpipe | K1/K3 |
| Sichtbar-Hoehe (`contentFillForType`) je Typ | Delta **0,000 %** | K1/K3 |
| Vergleichs-Shot vorher/nachher | **Pixel-Diff <= 0,5 %** (fuzz 2 % = >5/255 Kanal-Delta) | K3 |
| Technik | `tsc` rc=0, `build` rc=0, volle Suite gruen | K4/K5 |

## Karten

- #32433 K1 VORHER · #32434 K2 RE-BAKE · #32435 K3 NACHHER · #32436 K4 Vertragstest · #32437 K5 Doku+.lane-done

## K1 VORHER (#32433): Default-Pfad bindet RGBA8

Zwei vorhandene Probe-Wege, kein neues Messskript:

1. `node scripts/m11-atlas-vram-probe.mjs --tag vorher --out …/vorher.json`
   (unter `flock /home/ai/games/.lf-perf.lock` — das Skript misst ein 5-s-FPS-Fenster) → Format, VRAM.
2. `node scripts/m11-sheet-hardalpha.mjs --ingame --astc` → Sichtbar-Hoehe je Typ, 404s, JS-Fehler, Szene-Shot.
   (Schreibt in die Evidence der hardalpha-Lane; Originale vorher gesichert und danach zurueckgelegt,
   Kopien unter `~/games/.evidence/m11-render3d-atlas-ktx2-rebake/`.)

| Kennzahl | VORHER (Default-Pfad) |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (valid, kein SwiftShader) |
| Gebundene Textur | **RGBA8 DataTexture**, `isCompressedTexture=false`, `compressed=null` |
| Kante | 2304 x 2304 px |
| VRAM Basis | 21 233 664 B = **21,23 MB** |
| VRAM + Mip-Kette | 28 311 552 B = **28,31 MB** (27,0 MiB) |
| Sheets | 30/30 real, `sheetsReady=true`, 0 Fallback |
| 404 / JS-Fehler | **0 / 0** |
| Sichtbar-Hoehe 8 Typen | banshee 0,875 · skeleton 0,84375 · scarecrow 0,864583 · bogzombie 0,864583 · cultist 0,854167 · harpy 0,875 · imp 0,875 · golem 0,864583 (Baseline) |

Belege: `~/games/.evidence/m11-render3d-atlas-ktx2-rebake/vorher.json` (pass=true),
`vorher-ingame.json` (8/8, fill-Baseline), `vorher-szene.png`, `vorher-simbind.png`.
Alter Manifest-Stand: `checksum 445140146`, `bakedAt 2026-12-01T12:56Z`, ktx2-SHA256 `62a3b5b0…`.

## K2 RE-BAKE (#32434): ASTC 4x4, 7,08 MB, deterministisch

`node scripts/m11-atlas-ktx2-bake.mjs` (vorhandenes Skript, keine Ad-hoc-Variante) — laeuft headless gegen
`dist` (`?sim=bind`), extrahiert den RGBA-Runtime-Bake, encodiert die 12-Level-Mip-Kette mit astcenc und
schreibt `public/v2/enemies/atlas-combined.ktx2` + `-json`. Laufzeit: **12,8-15,8 s**.

Qualitaetsgate des Skripts (unveraendert, EINE Wahl, kein Hand-Loop): 6x6 nur wenn maxDiff <= 16,
pctOver8 <= 0,1 %, PSNR >= 50 dB (Level 0).

| Gate | maxDiff | pctDiffOver8 | PSNR | Urteil |
|---|---|---|---|---|
| 6x6 | 221 | 1,8746 % | 39,42 dB | FAIL |
| **4x4 (gewaehlt)** | 69 | 0,2882 % | 48,06 dB | ok |
| Kette L0 (final, 4x4) | 56 | 0,2648 % | 48,38 dB | — |

Determinismus (2 erfolgreiche Laeufe): ktx2 **bitgleich**, SHA-256
`947663dcc3cd7f03d446ff1a731e4a8f8331c8f4212208eb61bfd2698c669577` (7 078 528 B Datei / 7 078 048 B
Level-Bytes), `payloadSha256` identisch; nur `bakedAt` unterscheidet sich (Zeitstempel).
Ein dritter Lauf brach mit `waitForFunction`-Timeout ab (paralleler Port-/Last-Flake der Probe, kein
Bake-Fehler); die Wiederholung war wieder bitgleich.

Manifest-Kern: `vkFormat 158` (ASTC 4x4), `blockW/H 4/4`, `edge 2304`, `blocks 6`, `levelCount 12`,
`compressedBytes 7 078 048`, `checksum 2445819691` (FNV-1a-32 des Runtime-Bakes → Guard greift),
`sheets` (sha256 je per-Typ-`atlas.png`, 23 Dirs), `sheetSetSha256`, `ktx2Sha256`, `payloadSha256`.

Zwei kleine Haertungen am Bake-Skript (Werkzeug, innerhalb der 2-Edit-Grenze):

1. **Extraction-URL `…?sim=bind&noastc=1`.** Seit der Re-Bake ist der Guard gueltig; ohne den Flag tauscht
   `upgradeAtlasToAstc` (`src/render3d/sprites.ts:796-815`) die DataTexture ~250 ms nach dem Sheet-Bind
   gegen die CompressedTexture — `image.data` waere beim naechsten Bake weg. `?noastc=1` ist genau der in
   `sprites.ts` fuer die Bake-Extraktion vorgesehene Pfad; die RGBA-Bytes sind identisch.
2. **`--verify-bind`** (K3-Beleg, s. u.) + Sheet-/Determinismus-Hashes im Manifest (K4-Vertrag).

`git status` nach dem Bake: nur `atlas-combined.json` + `.ktx2` geaendert — **keine per-Typ-`atlas.png`**.

## K3 NACHHER (#32435): ASTC gebunden, Optik/Hoehe unveraendert

### Befund vorab: der vorhandene VRAM-Probe liest das Format zu frueh

`scripts/m11-atlas-vram-probe.mjs` bricht seine Timeline ab, sobald `sheetsReady` **und** Kante 2304
gemeldet sind (`:127`), und liest `result.atlas` unmittelbar danach (`:133`). Der ASTC-Tausch in
`sprites.ts` ist aber **asynchron**: `upgradeAtlasToAstc` wartet in 250-ms-Schritten auf den finalen
Bind (`sprites.ts:807`), holt Manifest+ktx2 und ersetzt erst dann die Textur. Ergebnis dieses Laufs:
`nachher-vram-probe-race.json` meldet `isCompressedTexture=false` / RGBA8 — 0,6 s spaeter steht im
selben Tab `[sprites] ASTC-Atlas gebunden (4x4): 7078048 B komprimiert statt 28311552 B RGBA8+Mipmaps`.
Das ist eine **Probe-Race, kein Guard-Fehler** (K1-Vorherwert war davon unberuehrt: da war der Atlas real stale).
Fuer K3 daher der Bake-eigene Modus `--verify-bind` (wartet bis 30 s auf
`__lf3dBillboardAtlas.compressed` + `isCompressedTexture`) — spricht dieselbe Runtime, kein Renderer-Edit.

### Nachher-Messung (Default-Pfad, `?sim=bind`, kein `?noastc=1`)

| Kennzahl | VORHER | NACHHER |
|---|---|---|
| Renderer | Mesa Intel RPL-S (OpenGL ES 3.2) | **gleich** |
| Gebundene Textur | RGBA8 DataTexture | **ASTC 4x4 CompressedTexture** (`compressed.format=ASTC`, `block 4x4`, `levels 12`) |
| Kante | 2304 x 2304 | 2304 x 2304 |
| VRAM | 21,23 MB (28,31 MB mit Mips) | **7 078 048 B = 7,08 MB** (6,75 MiB, inkl. gebackener Mip-Kette) |
| Sheets | 30/30 real, 0 Fallback | **30/30**, 8/8 hardalpha-Typen, 0 Fallback |
| 404 / JS-Fehler | 0 / 0 | **0 / 0** |
| `[sprites]`-Log | — | `ASTC-Atlas gebunden (4x4): 7078048 B komprimiert statt 28311552 B RGBA8+Mipmaps` |
| Bind-Latenz (nach Sheet-Bind) | — | 5 148 ms (Warten auf `compressed`; inkl. ktx2-Fetch/Parse im Probe-Tab) |

Sichtbar-Hoehe (`contentFillForType`, gleiche Messung wie K3 der hardalpha-Lane) — **alle 8 Typen Delta 0,000 %**:

| Typ | fill vorher | fill nachher | Delta | im Band (±2,2 %) |
|---|---|---|---|---|
| banshee | 0,875 | 0,875 | 0,000 % | ja |
| skeleton | 0,84375 | 0,84375 | 0,000 % | ja |
| scarecrow | 0,864583 | 0,864583 | 0,000 % | ja |
| bogzombie | 0,864583 | 0,864583 | 0,000 % | ja |
| cultist | 0,854167 | 0,854167 | 0,000 % | ja |
| harpy | 0,875 | 0,875 | 0,000 % | ja |
| imp | 0,875 | 0,875 | 0,000 % | ja |
| golem | 0,864583 | 0,864583 | 0,000 % | ja |

### Vergleichs-Shot (ohne sichtbare Aenderung)

`shots/abnahme/m11-atlas-ktx2-rebake-vergleich.png` — linke Haelfte VORHER (RGBA8), rechte NACHHER
(ASTC 4x4), identische Kamera/Licht/Typen (1280x720 je Seite, aus `m11-sheet-hardalpha.mjs --ingame --astc`).

Pixel-Diff der beiden 1280x720-Szenen (ImageMagick, gleiche Quelle):

| Metrik | Wert |
|---|---|
| AE (jedes abweichende Byte, auch ±1 LSB) | 749 346 px (81,3 %) |
| AE **fuzz 1 %** (>2,55/255) | 21 854 px (2,37 %) |
| AE **fuzz 2 %** (>5,10/255) | **0 px (0,000 %)** → Grenze 0,5 % eingehalten |
| RMSE / PSNR | 0,43 % / 47,24 dB |

Die AE ohne Fuzz zaehlt das erwartete ASTC-4x4-Quantisierungsrauschen (±1-2 LSB, flaechig, unsichtbar);
ab >5/255 Kanal-Delta ist **kein** Pixel mehr unterschiedlich. Kante/Hoehe/Silhouette also unveraendert,
der Unterschied ist reine Speicher-/Verfahrensart.

Belege: `~/games/.evidence/m11-render3d-atlas-ktx2-rebake/nachher-bind.json` (pass=true),
`nachher-ingame.json`, `nachher-szene.png`, `diff-szene.png`, `nachher-vram-probe-race.json` (Race-Beleg).

## K4 Vertragstest (#32436)

`tests/render3d-atlas-ktx2-rebake.test.ts` (9 Tests, grün) pinnt ohne Browser:

1. **Manifest ↔ KTX2**: Magic/Header parst, `vkFormat` = Manifest, Kante = `blocks × ATLAS_COLS × CELL`
   (6 × 4 × 96 = 2304 — keine Hardpin-Zahl), Levelzahl, je Level `ceil(w/bw)·ceil(h/bh)·16` Byte,
   Summe = `compressedBytes`, `compressedBytes <= 8 000 000`.
2. **Sheet-Satz**: `manifest.sheets` deckt exakt die `public/v2/enemies/*/atlas.png` auf Platte ab,
   jeder sha256 stimmt (Sheet-Drift ohne Re-Bake ⇒ **rot**, statt still auf RGBA8 zu fallen),
   `sheetSetSha256` reproduzierbar, die 8 hardalpha-Typen enthalten.
3. **Determinismus/Integritaet**: `ktx2Sha256` = sha256 der Datei, `payloadSha256` = sha256 des Manifests
   ohne `bakedAt` (zwei Bakes ⇒ gleicher Wert, s. K2), `checksum` (FNV-1a-32 des Runtime-Bakes) gesetzt.

Kein `src/render3d/**`-Edit, kein Umgehen des Stale-Guards: der Test dokumentiert nur den gebackenen Stand;
die Binde-Entscheidung bleibt bei `sprites.ts` (K3 belegt sie im Browser).

## K5 Abnahme (#32437)

| Tor | Befehl / Beleg | Ergebnis |
|---|---|---|
| Default-Pfad bindet ASTC | `scripts/m11-atlas-ktx2-bake.mjs --verify-bind` nach frischem `npm run build` | **PASS**: `format ASTC`, `4x4`, 7 078 048 B, 12 Level, Kante 2304, 0 404, 0 JS, Mesa RPL-S, `waitMs 3969` |
| VRAM <= 8 MB / <= 10 MB mit Mips | Manifest `compressedBytes` (Summe aller 12 Level) | **7,08 MB** (statt 28,31 MB) = **-75,0 %** |
| Sheets/404/JS | `m11-sheet-hardalpha.mjs --ingame --astc` + `--verify-bind` | 8/8 hardalpha-Typen, 30/30 real, 0 404, 0 JS |
| Hoehen-Delta | wie K3 | 8/8 Typen **0,000 %** |
| Vergleichs-Shot | `shots/abnahme/m11-atlas-ktx2-rebake-vergleich.png` | Pixel-Diff fuzz 2 % = **0 px**, RMSE 0,43 % |
| Typen/Test | `npx tsc --noEmit`, `npm run build` | rc=0 / rc=0 |
| Volle Suite | `npm test` | **528 Dateien / 5581 Tests gruen** |
| Tabu eingehalten | `git status` / Diff | kein `src/render3d/**`, keine per-Typ-`atlas.png` |

Finaler Bind-Beleg nach dem letzten Build: `~/games/.evidence/m11-render3d-atlas-ktx2-rebake/final-bind.json`
(pass=true, `[sprites] ASTC-Atlas gebunden (4x4): 7078048 B komprimiert statt 28311552 B RGBA8+Mipmaps`).

## Offene Punkte

1. **w3-Reforge ist mitgebacken** (main @ `b8d8aee6`): slime, mudling, horror, wolf, toad, bomber, treant,
   centipede sind im 23-Dir-Sheet-Satz → **kein zweiter Re-Bake** wegen `m11-assets-gegner-8typen-reforge-w3` noetig.
2. **Jeder kuenftige Sheet-Merge braucht einen Re-Bake** — sonst faellt der Renderer still auf RGBA8 zurueck
   (Guard greift, aber teuer). `tests/render3d-atlas-ktx2-rebake.test.ts` macht das jetzt **rot** (Sheet-sha256
   vs. Manifest). Besonders relevant fuer die noch nicht gemergte Lane `m11-render3d-gegner-klassen-bind-rest`
   (deren Branch ebenfalls `atlas-combined.*` anfasst): nach deren Merge Job `node scripts/m11-atlas-ktx2-bake.mjs`
   + `npm run build` erneut laufen lassen.
3. **Probe-Race** in `scripts/m11-atlas-vram-probe.mjs` (`:127`/`:133`) bleibt bestehen (fremde Datei, nicht
   angefasst): sie meldet nach einem gueltigen Re-Bake faelschlich RGBA8. Wer den VRAM-Pfad prueft, nimmt
   `scripts/m11-atlas-ktx2-bake.mjs --verify-bind` (wartet auf `hook.compressed`) oder wartet im Probe-Tab
   auf `__lf3dBillboardAtlas.compressed`.
4. Qualitaetsgate des Bakes waehlt weiterhin **4x4** (6x6 verfehlt die vorab fixierten Schwellen deutlich,
   maxDiff 221); 6x6 (3,15 MB) waere erst mit einer weicheren Kontur-/Toon-Quelle erreichbar. Kein Hand-Loop.
