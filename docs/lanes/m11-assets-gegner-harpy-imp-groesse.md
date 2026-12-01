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

**Regel (Iteration 2, `MIN_ROW_PX = 4`):** Je Zelle wird die Alpha-BBox am Ober- und
Unterrand auf Zeilen mit **>= 4 deckenden Texeln** zurueckgeschnitten; nur diese Randzeilen
werden transparent (RGB=0). Das Innere, die Zell-Zuordnung (0=S, 1=W, 2=N, 3=Spiegel(W)),
das 96-px/4×4-Layout, binaeres Alpha und die Palette (max. 8 Toene je Zelle) bleiben
unveraendert. Kein Re-Forge, kein Renderer-Eingriff.

**Warum 4 und nicht 3 (K4-Messung, ehrlich):** Iteration 1 (Commit 4c397a2f0) schnitt auf
`>= 3` Texel (= exakt der 3-px-Silhouettenboden der Probe). Die Messung kippte aber zwischen
Laeufen um 1–2 px: die verbliebenen 3-Texel-Spitzen sind bei 96 → ~47 Bild-px nur
1,5–2 Bild-px breit und liegen damit UNTER dem 3-px-Zeilenboden; `bbox.y0` schwankte
(harpy 27/28/29, imp 28/29), harpy las −0,06 bis −3,98 %, imp −0,48 bis −3,09 %. Mit
`>= 4` Texeln sind die Randzeilen 5–8 Texel breit (≈ 3,3–4,0 Bild-px) und werden stabil
gezaehlt. Das ist eine Zuschnitt-, keine Renderer-Aenderung; die Spike-Spitzen (Kamm/Horn)
werden dabei um 2–4 Texel kuerzer (im 1x-Frame ~2 px, 4x-Beleg:
`.../harpy-min3-vs-min4.png`).

**Quelle:** die auf main abgenommene 384²-Ableitung (`atlas.png`), die den 512²-Block-Inhalt
der Schmiede-Ableitung 1:1 traegt und in `m11-assets-gegner-sheet-hardalpha` binaer/1-px-Kontur
gehaertet wurde. Ein erneutes 512er-Resampling wuerde diese AD-Abnahme (Palette/Kontur)
verwerfen; der Zuschnitt ist deshalb ein reiner Rand-Crop der validierten Ableitung.
Bei imp wurde die Ableitung aus derselben Quelle (`imp_albedo.png`) in
`m11-assets-zellframing-rest-a` mit Union-Bbox `{x0:-5,y0:-9,side:291}` erzeugt, bei harpy in
`...-rest-b` mit `{x0:-11,y0:-10,side:296}` — beide Fenster bleiben unangetastet.
Nach dem Zuschnitt laeuft **einmal** `hardenSheet` (1-px-Kontur auf die neu freigelegten
Randzeilen, Alpha unveraendert), damit das PNG unter dem hardalpha-Tool idempotent bleibt
(Test `render3d-sheet-hardalpha`); ohne diesen Schritt aenderte das Tool 40 Kontur-Texel.

**Ergebnis (`--apply --write`, Beleg `~/games/.evidence/.../apply.json`):**

| Typ | Fill vorher | Fill nachher | entfernte Fransenzeilen | Bleed | Alpha binaer | Palette max |
|---|---|---|---|---|---|---|
| harpy | 0,8750 (84 px) | **0,8229** (79 px) | 5 (r2c0: 1 oben + 4 Kammreihen) | 0/0 | ja | 8 |
| imp | 0,8750 (84 px) | **0,8333** (80 px) | 4 (r1/r3c3 u. a.: 3 oben + 1 unten) | 0/0 | ja | 8 |

Sheet-sha256 final: harpy `f48db918…20ba`, imp `dc046c74…b3d9`.
Vorher/Nachher-4x-Kontaktbogen: `~/games/.evidence/.../{harpy,imp}-vorher-nachher-4x.png`
und `harpy-min3-vs-min4.png` — Koerper/Silhouette unveraendert, nur die duennen Spitzen kuerzer.

**KTX2-Rebake (dokumentierter Repo-Schritt, kein Handedit):** Nach der Sheet-Aenderung sind
die per-Typ-Hashes im Manifest stale (`tests/render3d-atlas-ktx2-rebake.test.ts` fordert
"neu backen"). Ausgefuehrt: `node scripts/m11-atlas-ktx2-bake.mjs` (HOME auf ein Temp-Verzeichnis
umgelenkt, damit der fremde Evidence-Ordner `m11-render3d-atlas-compress` nicht ueberschrieben
wird; `ASTCENC` gesetzt). Ergebnis: 4×4, 7 078 048 B, `checksum 3268502120`, Harpy/Imp-Hashes
im Manifest = `f48db918…`/`dc046c74…`. Beleg `nachher/ktx2-bake-report-final.json`.

**Fremd-Test-Pins (beabsichtigter Vertragswechsel, im Commit begruendet):** Vier Tests pinnen
den alten Fill/Outlier-Stand: `render3d-gegner-kante-groesse` (Mess-Tabelle + Outlier),
`render3d-gegner-klassen-bind-rest` (FILL-Drift-Pin), `render3d-gegner-klassenband`
(MEASURED-Fill) und `render3d-sheet-hardalpha` (FILL_BASELINE). Die Vertraege selbst bleiben:
Fill = Alpha-BBox bei Schwelle 127, Kompensation = 1/fill, Bogen-Pose <= Band-Obergrenze,
Binarisierung aendert die Maske nicht. Nur die Ist-Zahlen der zwei bewusst geaenderten Sheets
und die Outlier-Liste (jetzt nur noch `wisp`) werden nachgezogen. Grund: die alten Pins
beschrieben genau den Defekt, den diese Lane behebt.

**Folgen (bewusst, nicht in dieser Karte versteckt):**

- Die per-Typ-Hashes in `public/v2/enemies/atlas-combined.json` sind nach jeder Sheet-Aenderung
  stale (Test `tests/render3d-atlas-ktx2-rebake.test.ts` verlangt "neu backen"). Der
  dokumentierte Repo-Schritt `node scripts/m11-atlas-ktx2-bake.mjs` wird deshalb in K4
  ausgefuehrt (kein Handedit an `atlas-combined.*`).
- Vier Fremd-Tests pinnen die alten Fills/Outlier (kante-groesse, klassen-bind-rest,
  klassenband, sheet-hardalpha). Das ist ein **beabsichtigter Vertragswechsel** dieser Lane;
  die Pins werden mit den K4-Messwerten aktualisiert und im Commit begruendet.


## K4 NACHHER — gleiche frozen Probe + Gates (2026-12-01)

Protokoll identisch zu K1: `--query noastc=1`, 1280×720, `?res=host&sim=bind`, Kamera
`CAM_SETUP.game`, Huellkurven-Pose (frame 0/dir 2), 2 stabile Laeufe (Diff 0 zwischen den
Laeufen: harpy 1,1599/1,1599 m, imp 0,8968/0,8967 m). Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, **0 JS-Fehler**.

| Typ | Quad | Soll (h×1,06) | Figur vorher (K1-Median) | Delta | Figur nachher (K4) | Delta | Fill | Ziel |
|---|---|---|---|---|---|---|---|---|
| harpy | 1,4169 m | 1,1660 m | 1,1222 m | −3,76 % | **1,1599 m** | **−0,51 %** | 0,8229 | ±2,2 % |
| imp | 1,0812 m | 0,9011 m | 0,8507 m | −5,58 % | **0,8968 m** | **−0,47 %** | 0,8333 | ±2,2 % |

(Im Nachbar-Lauf misst dieselbe Probe imp 0,8986 m = −0,27 %; beide Laeufe im Band. Die
frame0-Spalte der Probe ist posenabhaengig und **kein** Groessenbeleg — nur `huell`.)

**Nachbar-Kontaktbogen (gleiche Probe/Kamera, 6 Typen, 0 JS-Fehler, alle im Band):**

| Typ | Figur | Delta |
|---|---|---|
| skeleton | 1,1837 m | +1,52 % |
| cultist | 1,1435 m | −1,94 % |
| knight | 1,3394 m | +1,08 % |
| harpy | 1,1600 m | −0,51 % |
| wraith | 1,2515 m | −1,62 % |
| imp | 0,8986 m | −0,27 % |

In-Game-Kontaktbogen (in git): `shots/abnahme/m11-gegner-harpy-imp-groesse-nachher-kontaktbogen.png`
(je Typ weich | hart | frame 0; harpy/imp stehen zwischen den Nachbarn, nicht angeschnitten).
Voll-Belege: `~/games/.evidence/m11-assets-gegner-harpy-imp-groesse/nachher/`
(`probe-final-run{1,2}.json`, `nachbarn-probe-final.json`, `kontaktbogen-nachbarn-final.png`).

**Tore:** `npx tsc --noEmit` rc=0 · `npm run build` rc=0 · volle Suite **5649/5649** gruen
(535 Dateien, Lauf 15:40) · 0 JS-Fehler · Fremd-Sheets unveraendert (Test c) · Zell-Bleed 0/0.

**Einordnung des Probe-`pass: false`:** Das JSON setzt `pass=false`, weil `kantenOk=0` ist
(die Kante-Metrik der Vor-Lane, 55–73 % Mischpixel am huell-Saum). Das ist **nicht** das
Groessen-Tor: `imBand 6/6`, `maxDeltaProzent 1,94`, Harpy/Imp exakt im ±2,2-%-Korridor.
Kanten-Saum bleibt offener Punkt der Kante-/Sheet-Lane (kein Rueckbau hier).

## K5 Abnahme — AD-Urteil + Bilanz (2026-12-01)

**art-director (In-Game-Kontaktbogen, K4-Belege): PASS, 4,25/5** (Mittel >= 4, kein Kriterium < 3):

| Kriterium | Note | Befund |
|---|---|---|
| 1 Relative Groesse | **5** | Harpy 51 px figurePx zwischen Cultist (50) und Skeleton (52); imp 0,899 m. Kein Zwerg/Riese. |
| 2 Silhouette nicht angeschnitten | **4** | Zuschnitt entfernt nur 1–5 Zeilen mit <=3 px (Harpy-Kammzeilen 5–8 = 21 px); Spitze bleibt spitz, nur stumpfer; Fuesse/Fluegel/Schwanz unberuehrt, Bleed 0/0. |
| 3 Harte Kante/Lesbarkeit | **3** | frame0 hart/klar; huell traegt den bekannten 1–2-px-Saum (55–73 % weich) — **unveraendert durch den Zuschnitt**, offener Punkt der Kante-/Sheet-Lane. |
| 4 Keine neuen Artefakte | **5** | Pixel-Diff min3→min4: nur Zeilenloeschung, `besterShift=+0`, kein Versatz/Fransen/Naht. |

AD-Fazit: "Harpyie/Imp-Zuschnitt (min4), Groessenband harpy/imp, Nachbarn im selben Lauf,
keine Artefakte" = ok; nichts muss neu. Nachbessern (nicht diese Lane): Kanten-Saum der
huell-Varianten; Beleg-Hygiene nachgezogen (`harpy-min3-vs-min4.png` liegt jetzt in
`~/games/.evidence/m11-assets-gegner-harpy-imp-groesse/`, Probe-JSON ist eine Kopie des
frozen Werkzeugs mit fremdem `lane`-Feld und hardcodiertem Evidence-Pfad).

**Offener Punkt fuer Dom (nicht Lane-Scope):** Imp rendert 5,42 % Bildhoehe und liegt damit
unter Doms 6–8-%-Band; Ursache ist `worldHeightM: 0.85` in `public/v2/enemies/imp/sheet.json`
(Klassenhoehe), **nicht** der Zuschnitt. Eine Aenderung waere eine Balance-/Klassen-Entscheidung
(HEIGHT_BY_CLASS + Rezept), kein Groessen-Fix dieser Lane.

**Bilanz:** Ursache war die Fuellungs-Ueberschaetzung der hoechsten Zelle (Fransenzeilen zaehlen
als Alpha-BBox, werden im 96→~47-px-Nearest-Frame aber nicht als Silhouette gezaehlt). Hebel:
Zell-Zuschnitt/Fill-Neuableitung (MIN_ROW_PX=4) + hardalpha-Kontur + dokumentierter KTX2-Rebake.
Kein Renderer- und kein Forge-Eingriff; nur `public/v2/enemies/{harpy,imp}/atlas.png` (plus
`atlas-combined.*` als Build-Artefakt) geaendert. Ergebnis: harpy −3,76 % → −0,51 %,
imp −5,58 % → −0,47 % (gleiche frozen Probe), 0 JS-Fehler, Suite gruen.
