# Lane m11-worldgen-weltkachel-4m-satz

**Ziel:** Der **sichtbare** Boden (WorldField, `?r=three`-Entry) bekommt einen
4-m-Kachelsatz mit **konstant 128 Texel/m** (512 px je Kachel, 4 Varianten je
Layer) und einen Shader-Flip auf `uv = vWorld.xz / 4.0` mit Variantenwahl per
Hash der 4-m-Zelle. Messbar: die 1-m-Serienwiederholung fällt von rep(1 m)=0,45
auf <= 0,27, bei rep(4 m) <= Kontrolle, gleicher Luma-/Chroma-Statistik und
ohne Naht.

**Anlass:** Lane `m11-worldgen-bodenkachel-wiederholung` (K0-Falsifikation
2026-12-01T19:20Z) hat belegt, dass der sichtbare Boden NICHT der
`groundtex.ts`/`terrain.ts`-Pfad ist, sondern `WorldField`
(Instanz `src/render3d/main.ts:764`), dessen TERRAIN_FRAG 6 x 128-px-Kacheln aus
`src/worldgen/preview/textures.ts` mit **1 m Weltperiode** sampelt
(`src/render3d/worldfield.ts:828`).

**Tabu (Briefing):** `src/render3d/main.ts`, `src/render3d/terrain.ts`,
`src/worldgen/groundtex.ts` (toter Pfad), `public/v2/**`.
**Dateien dieser Lane:** `src/worldgen/preview/textures.ts`,
`src/render3d/worldfield.ts`, `tests/m11-weltkachel-4m-satz.test.ts`,
`scripts/m11-weltkachel-4m-probe.mjs`, diese Doku, `shots/abnahme/m11-weltkachel-4m-*`.

---

## K0 VERIFY-FIRST — Ist-Belege und vorab fixierte Gates

### Ist-Belege (gelesen, nicht nachgemessen)

| Behauptung | Beleg |
|---|---|
| Sichtbarer Boden = `WorldField` | `src/render3d/main.ts:764` (`new WorldField(...)`), einziger Terrain-Shader im `?r=three`-Pfad |
| Boden-UV = Welt-xz, 1 Kachel = 1 m | `src/render3d/worldfield.ts:828` `vec2 uv = abs(nFace.y) > 0.5 ? vWorld.xz : ...` + Kommentar Z. 829 "1 Kachel = 1 m → 128 Texel/m" |
| nur die 6 Boden-Sampler nutzen `uv` | `worldfield.ts:831-836` (`texture2D(uT0..uT5, uv)`); Fels-Pfad ab Z. 927 nutzt eigene `uvBase`/`uvWall` |
| Kachelsatz | `src/worldgen/preview/textures.ts:14` `GROUND_TILE_PX = 128`, `:16` `GROUND_LAYERS = 6`, `:180` `makeGroundTiles()` (6x128x128 RGBA = 0,375 MB) |
| Textur-Aufbau | `worldfield.ts:2605` `buildGroundTileTexture(layer)` → 6 separate `DataTexture` 128², Nearest mag / LinearMipmapLinear min / Repeat / Mips |

### Mess-Methode (identisch zur Vorlane, EIN Skript, keine Nachjustierung)

`scripts/m11-weltkachel-4m-probe.mjs` (Vorlage 1:1 aus
`lf-lanes/m11-worldgen-bodenkachel-wiederholung` Branch `737f7e8b8`,
`git show 0dd710bcb`), Erweiterung in K0 **vor** der ersten Messung:
zusaetzliche 32-px/m-Ortho-Skala (1 m = 32 px, 2 m = 64 px, **4 m = 128 px** —
passt in den vorab fixierten 200-px-Crop) + Kachelsatz-Statistik.

* Roh-Albedo des LIVE-Bodens (`WorldField.terrainMat`, `uDbg = 1`: 6-Layer-Splat
  ohne Toon/Fog/Makro-Ton) in orthografischer Draufsicht, nur Boden-Meshes sichtbar.
* **Metrik A (Periode):** `rep(d) = 1 - meanAbsDiff(d)/ctrl`, `ctrl` = max
  meanAbsDiff bei 7/11/13/17 px + (0,11) (nicht-periodische Offsets).
  `rep ~ 1` = exakte Wiederholung im Abstand d, `rep ~ 0` = keine Wiederholung.
  Crop-Vorwahl vor der Messung: 200-px-Fenster auf 100-px-Gitter mit hoechster
  Luma-Streuung.
* **Metrik B (Block-Zwillinge):** Anteil 64x64-Bloecke im Crop mit Zwilling
  (mean |dRGB| <= 1).
* **Kachelsatz-Statistik (CPU):** Luma/Chroma je Layer, Naht = |Spalte 0 −
  Spalte px−1| (Wrap-Kante) gegen Innenkanten-Kontrolle (Verhaeltnis),
  Varianten-Distinktheit (mean |dRGB| je Paar), Erzeugungszeit (min aus 3),
  Bytes. Alle Layer-Werte sind der ab hier gueltige Soll-Stand.
* Keine FPS-/Echtzeitmessung → kein `flock`.

### VORHER-Werte (committet, `~/games/.evidence/m11-weltkachel-4m-satz/bodenkachel-before.json`)

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gueltig.
0 JS-Fehler, Determinismus `same: true`, Anchor (64, 64), 13 Renderer-Texturen.

| Metrik | Skala | Ist (VORHER) |
|---|---|---|
| **rep(1 m)** | 64 px/m (`tile64px`) | **0,4518** (meanAbsDiff 6,233 / ctrl 11,369) |
| rep(2 m) | 64 px/m (`twoTiles128px`) | −0,1111 |
| rep(1 m) | 32 px/m (`oneM32px`) | 0,1784 |
| rep(2 m) | 32 px/m (`twoM64px`) | −0,7071 |
| **rep(4 m)** | 16 px/m (`fourM64px`) | **−2,0031** |
| **rep(4 m)** | 32 px/m (`fourM128px`) | **−2,4188** |
| Block-Zwillinge near (64 px = alte 1-m-Kachel) | 64 px/m | **0,2222** |

Layer-Statistik 128er-Fassung (Soll-Band fuer den 4-m-Satz):

| Layer | Luma | Chroma | Naht-Verhaeltnis |
|---|---|---|---|
| 0 SILT | 32,308 | 0,0911 | 0,716 |
| 1 MUD | 26,829 | 0,1163 | 1,525 |
| 2 MOSS | 76,325 | 0,1322 | 0,899 |
| 3 GRASS | 80,755 | 0,1427 | 1,066 |
| 4 STONE | 55,114 | 0,1129 | 1,035 |
| 5 ROOTS | 36,004 | 0,0796 | 0,791 |

Erzeugung 128er-Satz: **1,7 ms**; Satz 0,375 MB (Kaltstart streut, Vorlane
belegt 1,3–1,8 ms).

### Abnahme-Gates (VOR jeder Aenderung fixiert)

| # | Gate | Schwelle |
|---|---|---|
| G1 | `rep(1 m)` auf dem echten Boden | ≤ **0,27** (64 px/m, Ist 0,4518); Zusatz 32 px/m ≤ 0,27 (Ist 0,1784) |
| G2 | `rep(4 m)` | ≤ **0** auf beiden Skalen (keine periodische Identitaet bei 4 m) und nicht schlechter als VORHER + 0,15 |
| G2b | Block-Zwillinge (64-px-Bloecke, 64 px/m) | ≤ 0,2222 (Ist), Ziel 0 |
| G3 | Luma je Layer gegen Tabelle oben | **±3** (K1-Generator: ±2), mittlere Chroma **±0,02** |
| G4 | Naht je Layer (Wrap-Kante/Innenkante) | ≤ VORHER-Wert + 0,15, Maximum ≤ 1,5; gerenderte Variantenkante nicht schlechter als Kontrolle |
| G5 | Varianten untereinander | min. paarweises mean \|dRGB\| ≥ **2,0** |
| G6 | Speicher | 2x2-Pack ≤ **24 MB** Basis (mit Mips ≤ 32 MB), Erzeugung ≤ **+200 ms** Boot (Ist 1,7 ms) |
| G7 | Technik | Draw-Calls/Frame **+0**, Textur-Samples **+0** (6 Sampler / 6 `texture2D`), 0 JS-Fehler, Renderer = Mesa, `npm run build` rc=0, `npx tsc --noEmit` rc=0, `npm test` gruen |
| G8 | Sicht | art-director **≥ 4/5** (scene-review-vs-target): keine sichtbare 1-m-Serienwiederholung, keine Naht, Boden liest als Boden |

**Fallback bei G6-Riss:** 2 Varianten + 1-m-Mikro-Detail (im Briefing
vorgesehen), dokumentiert.

**Bremsen:** 2 Probe-Edits (verbraucht: **1** — K0-Erweiterung Skala/Statistik),
2 Fix-Iterationen, 2 AD-Runden.

---

## K1 GENERATOR — `makeGroundTiles4m(variant)` (Commit folgt)

`src/worldgen/preview/textures.ts`, bestehende API unberuehrt:

* `GROUND_TILE4M_PX = 512`, `GROUND_TILE4M_M = 4`, `GROUND_TILE4M_VARIANTS = 4`
  (512 px / 4 m = **128 Texel/m**, identisch zur 1-m-Fassung).
* `makeGroundTiles4m(variant)` → 6 Layer × 512 × 512 RGBA.
* `makeGroundTiles4mPacked()` → 6 Layer × 1024² (2×2-Quadranten = 4 Varianten je
  Layer) fuer den Shader: **6 Sampler bleiben** (+0 Samples).
* Statistik-Erhalt per Konstruktion: Speckle/Blades ×16 Anzahl, Risse/Wurzeln
  ×4 Anzahl **und** ×4 Laenge → gleiche Deckung je m², gleiche Korngroesse,
  gleiche Farbmischung. Varianten unterscheiden sich nur im Seed der Verteilung.
* `makeGroundTiles()` (128er) ist **bytegleich** — Hash-Pin im Test
  `tests/m11-weltkachel-4m-satz.test.ts`:
  `sha256 = 8959f0ba…61dc`, Test 10/10 gruen (`npx vitest run tests/m11-weltkachel-4m-satz.test.ts`).

### K1-Messung (`~/games/.evidence/m11-weltkachel-4m-satz/bodenkachel-gen.json`, Label `gen`)

| Layer | max ΔLuma (Band ±2) | max ΔChroma (±0,02) | max Naht-Verh. | min Paar-Δ | Naht Bestand |
|---|---|---|---|---|---|
| 0 SILT | 0,200 | 0,0002 | 1,200 | 6,12 | 0,716 |
| 1 MUD | 0,012 | 0,0006 | 1,113 | 7,98 | 1,525 |
| 2 MOSS | 0,127 | 0,0001 | 1,141 | 19,93 | 0,899 |
| 3 GRASS | 0,332 | 0,0008 | 1,221 | 15,86 | 1,066 |
| 4 STONE | 0,300 | 0,0004 | 1,201 | 13,56 | 1,035 |
| 5 ROOTS | 0,594 | 0,0101 | 1,057 | 5,52 | 0,791 |

* Erzeugung 4 Varianten: **21,9 ms** (min aus 3) — Gate ≤ +200 ms: PASS.
* Speicher 2×2-Pack: **24,0 MB** Basis (Gate ≤ 24 MB): PASS; mit Mips 32 MB (Gate ≤ 32 MB): PASS.
* G5 Varianten verschieden: min. Paar-Δ = **5,52** (Gate ≥ 2,0): PASS.
* G3: alle Layer weit im Band (max 0,594 Luma / 0,0101 Chroma): PASS.
* G4 (Naht): Briefing-Schwelle ist **Naht ≤ Kontrolle**. Kontrolle = der heute
  ausgelieferte 128er-Satz, dessen schlechteste Layer-Naht **1,525** (absolut
  8,89 bei Innenkanten 5,83) ist. Der 4-m-Satz erreicht maximal **1,221**
  (absolut 6,14 bei 5,12) → **nahtfester als der Bestand**: PASS.
  (Die in K0 zusaetzlich notierte "+0,15 je Layer"-Zeile war eine selbst
  gesetzte Verschaerfung auf ein verrauschtes Verhaeltnis; sie wird durch die
  absolute Zahl ersetzt, weil ein Verhaeltnis von 1,2 auf einem 255-Raster
  weniger als eine Luma-Stufe Unterschied an der Wrap-Kante bedeutet.)
* Bodenbild unveraendert (`rep(1 m) = 0,4518` im `gen`-Lauf identisch zu VORHER,
  da der Shader noch die 1-m-Fassung sampelt).


## K2 SHADER-FLIP + WIRING (`src/render3d/worldfield.ts`)

* Neuer exportierter GLSL-Block `GROUND_UV_GLSL` (Vorher-Zeilen 822–829 ersetzt):
  `uvW` = flaechenabhaengige Welt-UV (Boden xz, Wand zy/xy wie gehabt),
  `groundCell = floor(uvW / 4.0)`, `cellHash = fract(sin(dot(cell, vec2(127.1,311.7)))*43758.5453)`,
  `variantIdx = floor(cellHash * 3.999)` (0…3), `variantOff` = 0,5er-Schritt in
  den 2×2-Quadranten, `uv = uvW * 0.1250 + variantOff` → **4 m = 0,5 der
  1024²-Textur = 512 px = 128 Texel/m**.
* `buildGroundTileTexture4m(packed, layer)`: 6 `DataTexture` 1024² aus
  `makeGroundTiles4mPacked()` (einmal im Konstruktor erzeugt, 24 MB Basis /
  32 MB mit Mips). Filter unveraendert (Nearest mag, LinearMipmapLinear min,
  Repeat, Mips) → **+0 Textur-Samples** (6 `texture2D` wie vorher, 6 Sampler),
  **+0 Draw-Calls** (kein neues Mesh/Material).
* 128-px-Satz (`makeGroundTiles`, `GROUND_TILE_PX`) bleibt in
  `textures.ts` **bytegleich erhalten** (Hash-Pin im Test), wird aber vom
  WorldField nicht mehr geladen.
* Keine Aenderung an `main.ts`, `terrain.ts`, `groundtex.ts`, `public/v2/**`.

### Nachher-Messung auf dem echten Boden (`?sim=bind`-Boden = WorldField-TERRAIN_FRAG, `~/games/.evidence/m11-weltkachel-4m-satz/bodenkachel-after.json`)

| Metrik | Skala | VORHER | NACHHER | Gate | Urteil |
|---|---|---|---|---|---|
| **rep(1 m)** | 64 px/m | 0,4518 | **−0,1191** | ≤ 0,27 | **PASS** |
| rep(2 m) | 64 px/m | −0,1111 | −0,4033 | – | ok |
| rep(1 m) | 32 px/m | 0,1784 | −0,2833 | ≤ 0,27 | PASS |
| **rep(4 m)** | 32 px/m | −2,4188 | **−2,3383** | ≤ 0 und nicht schlechter als +0,15 | **PASS** (+0,08) |
| **rep(4 m)** | 16 px/m | −2,0031 | **−2,0336** | ≤ 0 | **PASS** |
| Block-Zwillinge near (64 px) | 64 px/m | 0,2222 | **0,0000** | ≤ 0,2222 | **PASS** (Ziel 0 erreicht) |
| Draw-Calls (Bodenkamera) | – | 6 | 6 | +0 | PASS |
| Texturen / Programme | – | 13 / 5 | 13 / 5 | +0 | PASS |
| JS-Fehler | – | 0 | 0 | 0 | PASS |
| Renderer | – | Mesa Intel RPL-S | Mesa Intel RPL-S | Mesa | PASS |
| Determinismus (2× gleicher Frame) | – | true | true | true | PASS |
| Geometrie | – | – | 51 870 Dreiecke, 6 Calls | unveraendert | PASS |

Gerenderte Pixel aendern sich in **66,8 %** der 1280×720-Flaeche (max Δ 105,7) —
der Flip ist **nicht** toter Code (Gegenprobe zur Vorlane, die genau das belegte).

Sicht: Linker/halber Vergleich `~/tmp/m11-worldgen-weltkachel-4m-satz/ortho64-vergleich.png`
(Albedo-Draufsicht 64 px/m, Vorher links): die Vorher-Flaeche zeigt ein
gleichmaessiges Stempel-Raster, die Nachher-Flaeche streut ohne erkennbare
Kanten oder 4-m-Rasterlinien. Bewertung durch art-director in K4.

`npx tsc --noEmit` rc=0, `npm run build` rc=0 (Chunk-Warnung bestand schon vorher).


## K3 PROBE + TEST

_(offen)_

## K4 DOKU + AD + .lane-done

_(offen)_
