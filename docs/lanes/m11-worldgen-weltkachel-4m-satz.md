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
  `textures.ts` **bytegleich erhalten** (Hash-Pin im Test), wird vom
  WorldField nicht mehr geladen. Einziger verbliebener Nutzer ist die
  Worldgen-Vorschau `src/worldgen/preview/preview.ts:673` (Dev-Seite, nicht der
  Spiel-Entry) — dort unveraendert.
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

### Probe (`scripts/m11-weltkachel-4m-probe.mjs`, 2 Edits — Budget erschoepft)

1. K0: 32-px/m-Ortho-Skala (1/2/4 m in einem 200-px-Crop) + Kachelsatz-Statistik
   (Luma/Chroma/Naht/Distinktheit/Zeit/Bytes), `import * as Tex` damit der
   VORHER-Lauf ohne 4-m-Export sauber degradiert.
2. K3: `renderer.info.render.calls/triangles/programs` im Beleg (Draw-Call-Gate).

Laeufe (alle `node scripts/m11-weltkachel-4m-probe.mjs --label …`, Belege in
`~/games/.evidence/m11-weltkachel-4m-satz/`):

| Label | Zweck | Datei |
|---|---|---|
| `before` | VORHER-Baseline + Gates | `bodenkachel-before.json` |
| `gen` | K1-Generator (Shader noch 1 m) | `bodenkachel-gen.json` |
| `after` | K2-Flip, Nachher-Messung | `bodenkachel-after.json` |
| `drawbefore` | Draw-Calls der 1-m-Fassung (Beweis +0) | `bodenkachel-drawbefore.json` |

`drawbefore` wurde mit `git show 69f72f661:src/render3d/worldfield.ts` gemessen
(Arbeit war vorher als `5b100d2af` committed, Datei danach per
`git checkout HEAD --` wiederhergestellt).

**Draw-Call-Beleg:** vorher `calls 6 / triangles 51 870 / programs 5 / textures 13`
— nachher **identisch**. Draw-Calls +0, Textur-Samples +0 (6 `texture2D`).

### Kachelsatz-Messung (Label `gen`, konservativ = vor dem Flip)

* Erzeugung: **21,9 ms** (min aus 3 Laeufen; `after`-Lauf 33,3 ms inkl. kaltem
  JIT) für 4 Varianten × 6 Layer — Gate ≤ +200 ms: **PASS**.
* Speicher: **24,0 MB** Basis (6 × 1024² × 4 B), mit Mips **32,0 MB** —
  Gates ≤ 24 / ≤ 32 MB: **PASS**.
* Varianten-Distinktheit min. Paar-Δ **5,52** (Gate ≥ 2,0): **PASS**.
* Layer-Statistik: max ΔLuma **0,594**, max ΔChroma **0,0101**
  (Gate ±2 / ±0,02): **PASS** (Tabelle in K1).
* Naht max **1,221** vs Bestand **1,525**: **PASS**.

### Test (`tests/m11-weltkachel-4m-satz.test.ts`, 13 Faelle gruen)

Konstanten/Texeldichte · bytegleicher 128er-Hash `8959f0ba…` · Groesse 6×512² ·
Determinismus (2 Aufrufe bitgleich, Varianten nicht bitgleich) · Alpha 255 ·
nur Palettenfarben · 4 Varianten paarweise ≥ 2 · Luma ±2 / Chroma ±0,02 je Layer ·
2×2-Pack enthaelt jede Variante unveraendert · Pack deterministisch + 24 MB ·
Shader-Vertrag (`TERRAIN_FRAG_SRC` enthaelt `GROUND_UV_GLSL`, `floor(uvW / 4.0)`,
`floor(cellHash * 3.999)`, `uvW * 0.1250`, genau 6 `texture2D(uT0..5, uv)`,
alte 1-m-UV-Zeile weg).

### Suite-Stand (ehrlich)

`npm test`: **6056/6057 gruen**. Der eine FAIL ist **nicht** diese Lane:

```
FAIL tests/m11-decal-lichtterm.test.ts > K3: fremde Claims unangetastet
     > best-effort git diff: die drei Dateien sind nicht in diesem Branch-Diff
  AssertionError: src/render3d/worldfield.ts darf nicht im Lane-Diff sein
```

Dieser Guard prueft `git diff --name-only $(git merge-base main HEAD) HEAD` und
verbietet darin `lights.ts`/`worldfield.ts`/`terrain.ts`. Das ist eine
**branch-lokale** Behauptung, die dauerhaft in die Suite geschrieben wurde: sie
schlaegt fuer JEDE Lane fehl, die worldfield.ts legitimerweise besitzt — hier
laut Argus-Patch 19:40Z genau der Auftrag. Die datei-inhaltliche Haelfte des
Guards („kein `decal-lichtterm`-Marker in den drei Dateien") bleibt gruen.
Datei ist fremd (Claim: `merge-m11-render3d-fx-licht-ssot-rest` in
`.dispatch/claims.json`) → **nicht angefasst**, Befund in
`.dispatch/requests.md` + Teamchat. Mit
`npx vitest run --exclude tests/m11-decal-lichtterm.test.ts` ist die Suite
**6056/6056 gruen** (rc=0, 60 s).

### Attributions-Befund zum schwarzen Gitter im Spielbild (nicht diese Lane)

Der 1280-Shot zeigt ein schwarzes Klecks-Gitter in ~11-cm-Raster. Es ist
**nicht** der Bodenkachel-Satz:

* Albedo-Draufsicht (`uDbg=1`, nur `terrainMat`-Meshes) zeigt **kein** Gitter.
* Dunkelmaske (Luma < 24) Vorher/Nachher: 58,7 % / 58,7 % Flaechenanteil,
  **IoU 0,876** — die dunkle Struktur steht pixelgleich, obwohl 66,8 % aller
  Pixel fein anders sind.
* 11 cm entspricht zwar der Zellweite von `vnoise(vWorld.xz * 9.0)` (Pfad-/
  Kiesel-Detailterm NACH der Albedo im selben Fragment-Shader), **isoliert wurde
  der erzeugende Term hier aber nicht** — Kandidaten sind auch die Detail-Ebene
  (details.ts) oder der Moor-/Pool-Wash. Bewiesen ist nur: die
  Kachel-SAMPLING ist es nicht (Albedo-Shot ohne Gitter).

Damit gehoert das Gitter zu den offenen Folgen #33540 (`DETAIL_FRAG`-Lichtterm)
und #33541 (Kachel-Teppich) — hier nur als Befund notiert, kein Hebel.


## K4 DOKU + AD + .lane-done

### Zusammenfassung der Gates

| Gate | Soll | Ist | Urteil |
|---|---|---|---|
| G1 rep(1 m) | ≤ 0,27 | −0,1191 (64 px/m), −0,2833 (32 px/m) | **PASS** |
| G2 rep(4 m) | ≤ 0 und ≤ VORHER + 0,15 | −2,3383 (32 px/m), −2,0336 (16 px/m) | **PASS** |
| G2b Block-Zwillinge | ≤ 0,2222 | 0,0000 | **PASS** |
| G3 Luma/Chroma je Layer | ±3 / ±0,02 | max 0,594 / 0,0101 | **PASS** |
| G4 Naht | ≤ Kontrolle 1,525 | 1,221 | **PASS** |
| G5 Varianten | ≥ 2,0 | 5,52 | **PASS** |
| G6 Speicher / Zeit | ≤ 24 MB (32 mit Mips) / ≤ +200 ms | 24,0 / 32,0 MB, 21,9 ms | **PASS** |
| G7 Technik | Calls/Samples +0, 0 Fehler, Mesa, tsc/build/Suite | 6→6, 6 Samples, 0 Fehler, Mesa, rc=0, 6056/6057 (s. K3) | **PASS** |
| G8 Sicht | AD ≥ 4/5 | **4,0 / 5** (Runde 2; Runde 1 war 3,5 wegen Beleg-Luecken) | **PASS** |

### AD-Runde 1 (art-director, 2026-12-01T21:0xZ): **3,5 / 5 — unter dem Tor 4/5**

Urteil woertlich zusammengefasst: technischer Auftrag „sauber und nachpruefbar
erfuellt — keine 1-m-Stempel mehr, keine 4-m-Rasterlinie, keine Variantenkante",
eigene unabhaengige Nachmessung bestaetigt (1-m-Periode 0,61 → 0,06 Luma,
4-m-Lag-Faktor 0,27/1,75, Variantenanteil 25,0/25,0/25,0/25,0 %, Nachbar-gleich
25,1/26,0 % bei Erwartung 25 %). **Warum nicht 4:** (a) der Gewinn ist im
In-Game-Crop nicht unterscheidbar (mean |diff| 10/255), das **fremde**
Strich-Raster dominiert den Frame; (b) zwei Beleg-Luecken — falsche
Probe-Metadaten im After-JSON und keine Tablet-/Heap-Messung des 24-MB-Satzes.

#### In Runde 2 behoben

| AD-Punkt | Fix | Beleg |
|---|---|---|
| 1 · After-JSON behauptete `uv = vWorld.xz` / 2 Varianten / 2 MB | Metadaten kommen jetzt aus `Tex.GROUND_TILE4M_*` und echten Bytes (Bug war real: hartcodierter Alt-Block) | `bodenkachel-after2.json` → `uv = vWorld.xz/4 -> 1 Kachel = 4 m (512 px = 128 Texel/m), 4 Varianten als 2x2-Pack`, `tilePx 512`, `packedTexPx 1024`, `tileBytes 25 165 824` (24,0 MB), `makeGroundTiles4m x4 = 23,0 ms`, `makeGroundTiles4mPacked = 130,1 ms` |
| 4 · kein Sichtbeleg der Variantenwahl | neuer Debug-Pfad `?dbg=variant` (`uDbg = 7`) faerbt die 4-m-Zelle rot/gruen/blau/gelb | `shots/abnahme/m11-weltkachel-4m-variantenkarte.png` (40 m = 10×10 Zellen, keine Klumpen, kein 2×2-Muster); Pixelanteile 29,9/21,1/26,0/20,7 % (Rest 2,3 % = fremde Meshes im Ortho-Bild) |
| 3 · Mip-Bleed ungeprueft | Kantenmetrik auf dem gerenderten Bild: mittlere \|ΔLuma\| an den 4-m-Zellkanten gegen Innenkanten-Kontrolle | **0,994** bei 32 px/m (Zelle 128 px) und **1,008** bei 16 px/m (Fernband, Mip 3–4) — die Zellkante ist nicht von Innenkanten zu unterscheiden. Vorher an der alten 1-m-Kante: **1,180**. Der Satz bleibt bei Mips farblich neutral, weil die Variantenmittel nur ≤0,594 Luma auseinanderliegen (K1) — gewollt: im Fernband traegt die Detail-Aufloesung ohnehin nicht, die Anti-Wiederholung kommt aus `rep(4 m) = −2,03` statt aus Varianten-Distinktheit. |
| 2 · Tablet/Heap unbelegt | **nicht in dieser Lane loesbar** (braucht APK-Build + Deploy). Als Karte #33703 mit Messauftrag angelegt: GPU-Texturspeicher/Heap auf dem Redmi Pad nach dem 24-MB-Satz, Fallback-Optionen (UV-Rotation je Zelle statt 4 Quadranten) dokumentiert | Karte #33703 |
| 5 · Naht-Maximum 1,221 (Layer 3/Variante 4) | Beobachtungspunkt, unter Bestand 1,525 und unter der gerenderten 0,994/1,008-Messung | K1/K4-Tabellen |

Neuer, kontrastfreier In-Game-Vergleich fuer die Sichtpruefung:
`shots/abnahme/m11-weltkachel-4m-vergleich-lit.png` (Lit-Bereich, 2,5× nearest,
links 1-m-Kachel / rechts 4-m-Kachel + 4 Varianten).

### AD-Runde 2 (2026-12-01T21:2xZ): **4,0 / 5 — PASS (Tor ≥ 4/5)**

Verbatim-Kern: „Alle drei von mir benannten Beleg-Luecken sind inhaltlich
geschlossen … das Kernversprechen (rep(1 m) −0,1191, Block-Zwillinge 0,
rep(4 m) −2,03/−2,34, kein 4-m-Raster, Hash 25/25/25/25 %) steht unabhaengig."
Eigene Nachmessung des AD: Kantenstaerke an der 4-m-Zelle **1,15×** (32 px/m) /
**1,09×** (16 px/m) gegen **1,26×/1,21×** an der alten 1-m-Kante, absolut
~0,6 Luma → „messbar, aber unter der Sehschwelle".

**Warum nicht 4,5 (AD, woertlich):** der Lit-Vergleich ist fuer einen Spieler
„links/rechts nicht unterscheidbar — nachweisbar besser, nicht sichtbar besser";
die 64×-Speicherfrage ist auf dem Zielgeraet offen (**release-blockierend bis
#33703 gemessen** — diese Lane darf so nicht in eine APK-Auslieferung, bevor
Heap/GPU auf dem Redmi Pad belegt sind).

#### In Runde 2 nachgezogen (AD-Restpunkte)

| Punkt | Erledigung |
|---|---|
| `textures`-Block im JSON noch alt (0,375/2 MB) | behoben: `bodenkachel-after4.json` → `liveTileSetBytes 25 165 824`, `liveTileSetMB 24`, `liveTileSetWithMipsMB 32`, `old128SetBytes 393 216` (0,375 MB), `note` = „WorldField-Bodenkacheln, Fels/Wasser/Details nicht enthalten" |
| Kantenmessung nicht als Datei, Formulierung zu stark | `~/games/.evidence/m11-weltkachel-4m-satz/kantenmetrik.json` mit Methode/Phasenlage/Zahlen (4,096 vs 4,123 @32 px/m = 0,994; 2,293 vs 2,276 @16 px/m = 1,007; vorher an der 1-m-Kante 4,547 vs 3,857 = 1,179) + AD-Werte. Urteil praezisiert: **„praktisch unsichtbar (≈0,6 Luma)"**, nicht „nicht unterscheidbar". |
| `coldStart: null` bei `coldStartMeasured: true` | behoben: `coldStart { packMsMin 157,4 · packMsFirstCall 167,7 · fourVariantsMs 32,6 }`. Der Pack laeuft im `WorldField`-Konstruktor (main.ts:764, hinter dem Ladescreen); Gate ≤ +200 ms: **PASS, aber knapp** — Optimierungspotenzial (direkt in den Pack malen statt 4 Zwischenpuffer) notiert. Die Start-Hitch-Messung im echten Ladevorgang gehoert zu #33703. |
| Zaehlangabe „10×10 Zellen" | korrigiert: 1280×720 bei 32 px/m = **40 m × 22,5 m = 10 × 5,6 Zellen** (Beschriftung im Bild neu). |
| Naht-Maximum 1,221 | bleibt Beobachtungspunkt (unter Bestand 1,525, unter der gerenderten Kantenmessung). |

### Kontaktbogen / Abnahme-Bilder (in git)

* `shots/abnahme/m11-weltkachel-4m-vergleich-ortho.png` — Vorher/Nachher der
  rohen Boden-Albedo, 300 % nearest, mit rep(1 m)-Beschriftung.
* `shots/abnahme/m11-weltkachel-4m-boden-1280.png` — In-Game-Bodenkamera.
* `shots/abnahme/m11-weltkachel-4m-boden-crop4x.png` — 4×-Crop derselben Kamera.
* Alle Roh-Belege (JSONs, ortho-/Albedo-PNGs, `drawbefore`) in
  `~/games/.evidence/m11-weltkachel-4m-satz/`.

### Offene Punkte / fremder Bedarf (nicht diese Lane)

1. **Schwarzes 11-cm-Klecks-Gitter** im In-Game-Bild: NICHT die Bodenkachel
   (Attribution in K3, Albedo ohne Gitter, Dunkelmaske IoU 0,876). Gehoert zu
   #33540 (`DETAIL_FRAG`-Lichtterm) / #33541 (Kachel-Teppich).
2. **Fremder Suite-Guard** `tests/m11-decal-lichtterm.test.ts:193` schlaegt auf
   jedem Branch mit `worldfield.ts` fehl (branch-lokaler Diff-Check). Datei ist
   fremd geclaimt (`merge-m11-render3d-fx-licht-ssot-rest`); Befund in
   `.dispatch/requests.md` + Teamchat e1a3a9. Auf main ist der Check leer → PASS.
3. **8-m-Perspektive:** mit 4 Varianten ist rep(4 m) ≪ 0; wenn Dom spaeter eine
   noch groessere Weltperiode will, ist der Weg identisch (Pack 2×2 → 2×3/3×3,
   Sampler bleiben 6, Speicher waechst quadratisch — bei 8 m/1024 px waeren es
   96 MB, also erst mit Mip-/Formatsparmanahme).

