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

## K1 GENERATOR

_(offen)_

## K2 SHADER-FLIP + WIRING

_(offen)_

## K3 PROBE + TEST

_(offen)_

## K4 DOKU + AD + .lane-done

_(offen)_
