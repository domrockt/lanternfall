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
