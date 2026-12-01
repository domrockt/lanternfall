# Lane m11-assets-gegner-harpy-imp-groesse

**Ziel (Briefing 2026-12-01):** Die letzten zwei Gegnertypen unter dem Groessenband
schliessen: **harpy −9,9 %** und **imp −5,7 %** (Soll ±2,2 % des Groessenbands, gemessen mit
der frozen Probe `scripts/m11-gegner-kante-groesse-probe.mjs`). Ursache laut Vor-Lane
(`docs/lanes/m11-render3d-gegner-kante-und-groesse.md` K3): `computeContentFill` ueberschaetzt
die GEZEICHNETE Fuellung dieser zwei Zellen (harpy 78,9 % gemessen / 87,5 % im Sheet,
imp 82,6 % / 87,5 %) — die Zelle enthaelt hoehere Alpha-Texel als der gerenderte Frame zeigt.
Hebel ist **nur** ein Zell-Zuschnitt/Fill-Neuableitung dieser zwei Sheets; **kein** Forge-Re-Render,
**kein** Renderer-Eingriff.

**Claim:** `public/v2/enemies/harpy/`, `public/v2/enemies/imp/`,
`assets/recipes/enemies/{harpy,imp}.json`, `scripts/m11-gegner-harpy-imp-groesse.mjs`,
`tests/m11-gegner-harpy-imp-groesse.test.ts`, diese Doku, `shots/abnahme/m11-gegner-harpy-imp-groesse-*.png`.
Tabu: `public/v2/enemies/{bat,spider,crow,bog_rat,reaper_bat}/` (Lane bat-spider-reforge),
alle anderen Typ-Dirs, `src/render3d/**`, `src/palette.ts`, `GAME.md`.

## K0 VERIFY-FIRST — Laufzeitquelle + Build-Schritt (2026-12-01)

**Befund: die Laufzeitquelle des Inhalts ist das per-Typ-Sheet, nicht `atlas-combined.*`.**

- `src/render3d/billboards.ts:752-770` (`loadSheetCanvas`) laedt
  `GET /v2/enemies/<id>/atlas.png` (`img.src = ...`, Zeile 756) → `bindSheets()` → Rebuild des
  kombinierten Runtime-Atlas.
- `src/render3d/sprites.ts:555-618` (`buildBillboardAtlas`) kopiert den 384²-Sheet-Block
  **1:1** (`blockPx = CELL * ATLAS_COLS = 384`, `billboards.ts:601-609`, keine Skalierung) in
  die kombinierte DataTexture. Aenderungen an `harpy/atlas.png` bzw. `imp/atlas.png` wirken
  damit direkt im Renderpfad.
- `public/v2/enemies/atlas-combined.ktx2` + `.json` sind **nur ein optionales ASTC-Upgrade**
  (`src/render3d/sprites.ts:673-674`); der Guard `sprites.ts:822-831` bindet sie nur, wenn
  `manifest.checksum === fnv1a32(runtimeBake)`. Nach einer Sheet-Aenderung ist der Bake
  **stale** → Log `[sprites] ASTC-Atlas veraltet … RGBA8-Fallback bleibt` und der korrigierte
  per-Typ-Inhalt wird gezeichnet (Preis: VRAM, Optik/Kante unveraendert).
- Repo-Build-Schritt fuer die Combined-Atlanten existiert:
  `scripts/m11-atlas-ktx2-bake.mjs` (Header: App `?sim=bind` → RGBA-Bytes →
  ASTC-Encode → `atlas-combined.ktx2` + Manifest). Er ist **nicht** Teil des Content-Pfads; der
  Re-Bake nach Sheet-Aenderungen laeuft in der eigenen Lane
  `m11-render3d-atlas-ktx2-rebake`. Diese Lane fasst `atlas-combined.*` daher **nicht** an.

**Baseline-Hashes (vor Fix):**

| Datei | sha256 |
|---|---|
| `public/v2/enemies/harpy/atlas.png` | `d89cdabccf6410c7716c575b07875d3e001b72ca9ded35884f235fb05a986cdd` |
| `public/v2/enemies/imp/atlas.png` | `427821c3f64ce070a4a54da2619f6e08b5b78ee5eeb8d54f263cce47f460bbbf` |
| `public/v2/enemies/atlas-combined.ktx2` (unveraendert) | `947663dcc3cd7f03d446ff1a731e4a8f8331c8f4212208eb61bfd2698c669577` |
| `public/v2/enemies/atlas-combined.json` `bakedAt` | `2026-12-01T14:26:03.857Z`, `blocks 6`, `edge 2304` |

## K1 VORHER-Messung — frozen Probe, 2-Lauf-Stabilisierung

Werkzeug: `scripts/m11-gegner-kante-groesse-probe.mjs` (frozen, in dieser Lane **nicht
editiert**), echter Renderpfad `dist/`, `?res=host&sim=bind`, 1280×720, Kamera
`CAM_SETUP.game` (dist 25 / tilt 50 / fov 25), 2.5 m vor dem Anker, alle anderen Meshes aus,
Shot mit/ohne Figur → Diff-Maske.

2-Shot-Stabilisierung (Briefing; die frozen Probe selbst hat nur `sheetsReady` + 40 Frames
Settle): die Probe wird mehrfach mit gleicher Pose/Tag-Kette gefahren; gemessen wird erst,
wenn Laeufe dieselben Kennzahlen liefern (Diff ~0, sonst Prop-/Chunk-Artefakt wie bei
bat +169 %). Alle JSONs bleiben als Beleg erhalten.

**Lauf-Protokoll (2026-12-01):** Der erste Lauf ohne `--query noastc=1` traf den inzwischen
gebackenen ASTC-Atlas; `window.__lf3dBillboardAtlas.texture.image.data` fehlt dann, die Probe
kann die Huellkurven-Zelle nicht bestimmen und misst als "huell" die Bogen-Pose frame 0
(harpy −23,6 %, imp −10,7 %) — **ungueltig fuer die Groesse**. Die Vor-Lane hat vor dem KTX2-Bake
(RGBA8) gemessen; gleiche Bedingung wird mit `--query noastc=1` hergestellt (der Probe-Vertrag
selbst nutzt diesen Pfad fuer die Bake-Extraktion). Drei Laeufe, gleiche Pose/Kamera:

| Lauf | harpy huell | Delta | imp huell | Delta |
|---|---|---|---|---|
| run1 | 1,0968 m | −5,93 % | 0,8507 m | −5,58 % |
| run2 | 1,1425 m | −2,02 % | 0,8506 m | −5,59 % |
| run3 | 1,1222 m | −3,76 % | 0,8542 m | −5,19 % |
| **Median** | **1,1222 m** | **−3,76 %** | **0,8507 m** | **−5,58 %** |

- Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, **0 JS-Fehler**,
  Huellkurven-Pose `frame 0 / dir 2` (Rueckenansicht) bei beiden Typen, `fillLaufzeit 0,8750`
  (96er-Zelle, Alpha-Schwelle 128), Quad harpy 1,3326 m / imp 1,0297 m.
- **harpy streut ±2 pp** (Kamm-Zeilen liegen mit 1–3 px genau auf dem 3-px-Denoise-Boden der
  Probe); imp ist stabil. Vorher-Wert = Median der 3 Laeufe; K4 nutzt dasselbe Protokoll.
- Der im Briefing genannte Vorher-Wert harpy −9,9 % stammt aus dem Stand **vor**
  `m11-assets-gegner-sheet-hardalpha` (Binary-Alpha/1-px-Kontur, Commits 125818fce/4c09df887)
  und ist auf dem heutigen Branch nicht mehr reproduzierbar; gemessen wird der Ist-Stand.
  imp (−5,7 % im Briefing) ist bestaetigt (−5,6 %).
- Belege: `~/games/.evidence/m11-assets-gegner-harpy-imp-groesse/vorher/`
  (`probe.json`, `probe-run{1,2,3}.json`, `probe-run*.log`, `harpy-huell.png`, `imp-huell.png`,
  `kontaktbogen-alle-weich-hart.png`).

## K2 FIX — Zell-Zuschnitt/Fill-Neuableitung (2026-12-01)

**Werkzeug:** `scripts/m11-gegner-harpy-imp-groesse.mjs` (neu; Muster
`m11-wisp-zellbleed-import.mjs`: eigener PNG-Decoder/-Encoder, reine Messfunktionen).

**Befund am Sheet (vor Fix):** Die hoechste Zelle ist bei harpy die Rueckenansicht
(Reihe 2, `frame 0, dir 2`, 84 px) und bei imp die Seitenansicht (Reihe 1/3, 84 px). Am
Ober-/Unterrand dieser Zellen stehen **1–2 px breite Fransenzeilen** (Kamm-, Schwanz-,
Hornspitze), die im 96→~50-px-Nearest-Frame unter dem 3-px-Silhouettenboden der Probe
liegen. `computeContentFill` zaehlt sie aber als Fuellung (87,5 %), obwohl der gezeichnete
Frame nur ~84 % (harpy) bzw. ~83 % (imp) zeigt.

**Regel (vorab festgelegt, `MIN_ROW_PX = 3`):** Je Zelle wird die Alpha-BBox am Ober- und
Unterrand auf Zeilen mit **>= 3 deckenden Texeln** zurueckgeschnitten; nur diese Randzeilen
werden transparent (RGB=0). Das Innere, die Zell-Zuordnung (0=S, 1=W, 2=N, 3=Spiegel(W)),
das 96-px/4×4-Layout, binaeres Alpha und die Palette (max. 8 Toene je Zelle) bleiben
unveraendert. 3 px ist exakt der Silhouettenboden der frozen Probe (`DIFF_FN`:
"eine Zeile zaehlt nur als Silhouette, wenn sie >= 3 Figurenpixel hat") — damit messen
Sheet und Renderer dieselbe Figur. Kein Re-Forge, kein Renderer-Eingriff.

**Quelle:** die auf main abgenommene 384²-Ableitung (`atlas.png`), die den 512²-Block-Inhalt
der Schmiede-Ableitung 1:1 traegt und in `m11-assets-gegner-sheet-hardalpha` binaer/1-px-Kontur
gehaertet wurde. Ein erneutes 512er-Resampling wuerde diese AD-Abnahme (Palette/Kontur)
verwerfen; der Zuschnitt ist deshalb ein reiner Rand-Crop der validierten Ableitung.
Bei imp wurde die Ableitung aus derselben Quelle (`imp_albedo.png`) in
`m11-assets-zellframing-rest-a` mit Union-Bbox `{x0:-5,y0:-9,side:291}` erzeugt, bei harpy in
`...-rest-b` mit `{x0:-11,y0:-10,side:296}` — beide Fenster bleiben unangetastet.

**Ergebnis (`--apply --write`, Beleg `~/games/.evidence/.../apply.json`):**

| Typ | Fill vorher | Fill nachher | entfernte Fransenzeilen (Zellen) | Bleed | Alpha binaer | Palette max |
|---|---|---|---|---|---|---|
| harpy | 0,8750 (84 px) | **0,8542** (82 px) | 2 (r2c0: 1 oben + 1 unten) | 0/0 | ja | 8 |
| imp | 0,8750 (84 px) | **0,8438** (81 px) | 3 (r1/r3c3: 2 oben + 1 unten u. a.) | 0/0 | ja | 8 |

Erwartete Quad-/Sichtaenderung: harpy ×0,875/0,8542 = **+2,4 %**, imp ×0,875/0,8438 = **+3,7 %**
(K4 misst nach). Sheet-sha256 nach Fix: harpy `a582ed7f…cdba`, imp `d4cfd5db…615e`.
Vorher/Nachher-4x-Kontaktbogen (unverzerrt): `~/games/.evidence/.../{harpy,imp}-vorher-nachher-4x.png`
— sichtbar nur die 1–2-px-Spitzen kuerzer, Koerper/Silhouette unveraendert.

**Folgen (bewusst, nicht in dieser Karte versteckt):**

- Die per-Typ-Hashes in `public/v2/enemies/atlas-combined.json` sind nach jeder Sheet-Aenderung
  stale (Test `tests/render3d-atlas-ktx2-rebake.test.ts` verlangt "neu backen"). Der
  dokumentierte Repo-Schritt `node scripts/m11-atlas-ktx2-bake.mjs` wird deshalb in K4
  ausgefuehrt (kein Handedit an `atlas-combined.*`).
- Vier Fremd-Tests pinnen die alten Fills/Outlier (kante-groesse, klassen-bind-rest,
  klassenband, sheet-hardalpha). Das ist ein **beabsichtigter Vertragswechsel** dieser Lane;
  die Pins werden mit den K4-Messwerten aktualisiert und im Commit begruendet.

