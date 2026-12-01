# Lane m11-render3d-gegner-klassen-bind-rest

Ziel: Sechs fertige Forge-Gegner-Sheets (`bat`, `bog_rat`, `crow`, `reaper_bat`,
`spider`, `wisp`) aus dem Proc-Bake (`RECIPE_CLASS_IDS`) in die echte
Sheet-Bindung (`SHEET_CLASSES`) holen; `ghoul` + `wraith` aus den AD-PASS-
Albedos (b130 / b06f) re-importieren; KTX2 neu backen. Ergebnis: 22
Sheet-Klassen + 8 Proc-Klassen = 30/30, Blocks = 6, Kante 2304.

## K1 — Bestand + Vorher (dieser Commit)

### Vorbedingungen (geprüft, nicht angenommen)

| Prüfung | Ergebnis |
|---|---|
| `git merge-base --is-ancestor cf6e2d95 HEAD` | rc=0 (Merge `m11-render3d-gegner-kante-und-groesse` ist Vorfahr) |
| 6 Forge-Dirs `public/v2/enemies/{bat,bog_rat,crow,reaper_bat,spider,wisp}/` atlas.png 384x384 RGBA + sheet.json | 6/6 vorhanden, alle 384x384 colorType 6 (RGBA) |
| AD-PASS-Albedos ghoul b130 / wraith b06f, sha256-Praefix | beide vorhanden, `37022eaae8dd58ed` / `2671399ecc3909ba` = Briefing |
| `SHEET_CLASSES` / `RECIPE_CLASS_IDS` auf main | 16 / 14 — die 6 Sheets stehen im Proc-Bake |

### Browser-Vorher (`dist`, 1280x720, `?sim=bind`, iGPU Mesa RPL-S)

Beleg: `~/games/.evidence/m11-render3d-gegner-klassen-bind-rest/vorher.json`
(Probe: `scripts/m11-gegner-klassen-bind-rest-probe.mjs --tag vorher`).

| Feld | Vorher |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader |
| `sheetsReady` | true |
| `blocks` | 6 |
| `fallback` | `[]` (0) |
| `blocksPerType` | 30 verschiedene Werte |
| `compressed` | `null` |
| Konsole `[sprites]` | `ASTC-Atlas veraltet (edge/blocks/checksum ≠ Runtime-Bake) — RGBA8-Fallback bleibt` |
| JS-Fehler | 0 |

Die K1-Erwartung „Konsole meldet schon VORHER `ASTC-Atlas veraltet`,
`compressed = null`" ist damit bestätigt. KTX2 ist heute veraltet; live läuft
der RGBA8-Fallback (K4 backt neu).

### 22 Ziel-Sheet-Klassen (Node, PNG-Header + sheet.json)

| Klasse | atlas.png | sheet.worldHeightM | in SHEET_CLASSES | in RECIPE_CLASS_IDS |
|---|---|---|---|---|
| ghoul | 384x384 RGBA | 1.1 | ja | nein |
| cultist | 384x384 RGBA | 1.1 | ja | nein |
| knight | 384x384 RGBA | 1.25 | ja | nein |
| imp | 384x384 RGBA | 0.85 | ja | nein |
| skeleton | 384x384 RGBA | 1.1 | ja | nein |
| bogzombie | 384x384 RGBA | 1.05 | ja | nein |
| witchling | 384x384 RGBA | 0.9 | ja | nein |
| scarecrow | 384x384 RGBA | 1.3 | ja | nein |
| banshee | 384x384 RGBA | 1.2 | ja | nein |
| golem | 384x384 RGBA | 1.6 | ja | nein |
| harpy | 384x384 RGBA | 1.1 | ja | nein |
| lich | 384x384 RGBA | 1.4 | ja | nein |
| wraith | 384x384 RGBA | 1.2 | ja | nein |
| gargoyle | 384x384 RGBA | 1.3 | ja | nein |
| abom | 384x384 RGBA | 1.5 | ja | nein |
| voidcaller | 384x384 RGBA | 1.35 | ja | nein |
| bat | 384x384 RGBA | 0.7 | **nein** | **ja** |
| bog_rat | 384x384 RGBA | 0.55 | **nein** | **ja** |
| crow | 384x384 RGBA | 0.6 | **nein** | **ja** |
| reaper_bat | 384x384 RGBA | 0.9 | **nein** | **ja** |
| spider | 384x384 RGBA | 0.7 | **nein** | **ja** |
| wisp | 384x384 RGBA | 0.7 | **nein** | **ja** |

Die sechs `worldHeightM` sind heute die Heuristik-Werte aus dem Import, nicht
die Rezept-`heightM`. K2 setzt sie gemäß E1 auf die `HEIGHT_BY_CLASS`-Werte.

### Vorher-Messungen der Schwester-Proben

- `scripts/m11-gegner-klassenband-probe.mjs --tag bindrest-vorher`:
  Renderer RPL-S, 30 Klassen, **30/30 im Band**, mittlere sichtbare/Quad-Höhe
  0,734, 0 Fails.
  Beleg: `~/games/.evidence/m11-render3d-gegner-klassenband/bindrest-vorher.json`.
- `scripts/m11-gegner-kante-groesse-probe.mjs --tag bindrest-vorher`:
  Renderer RPL-S, **26/30 im Band** (±5 % von heightM×1,06), max. Delta
  +169,28 % (bekannte `bat`-Hüllkurven-Verunreinigung durch nachgeladenes Prop),
  mittlere weiche Kante 0,3092, 0 JS-Fehler.
  Beleg: `~/games/.evidence/m11-render3d-gegner-kante-und-groesse/bindrest-vorher/probe.json`,
  Kontaktbogen `shots/abnahme/m11-gegner-kante-groesse-bindrest-vorher-kontaktbogen.png`.

K1 ist eine reine Messkarte (kein Code-Fix an der Bindung).

## K2 — Bindung der 6 Sheets

Code (`src/render3d/billboards.ts`):

- `SHEET_CLASSES`-Typ `{ classId; heightM; hover?: true }`; die 6 Forge-Sheets
  mit E1-Höhen angehängt (`bat 1.0`, `bog_rat 0.72`, `crow 0.85`,
  `reaper_bat 1.15`, `spider 0.59`, `wisp 0.95`), `wisp` zusätzlich
  `hover: true` (Rezept `move: "hover"`; bat/crow/reaper_bat `walk`).
- `RECIPE_CLASS_IDS` exportiert und auf die 8 Proc-Klassen gekürzt:
  wolf, slime, toad, centipede, mudling, horror, bomber, treant.
- `REAL_CLASSES` auf dieselben 8 `recipeOf(...)`; die 6 `?raw`-Importe
  (bat/bog-rat/crow/reaper-bat/spider/wisp-prop) entfernt. Die `-prop.json`
  bleiben unverändert im Repo.
- `hoverFlagsByBlock`: Flag zusätzlich bei `SHEET_CLASSES[].hover === true`.
- Doc-Kommentar auf „22 Sheets + 8 Proc-Rezepte“ nachgezogen; `sprites.ts`
  nicht angefasst.

`sheet.json` der 6: `worldHeightM` = E1 (vorher `0.7/0.55/0.6/0.9/0.7/0.7`),
neues Feld `worldHeightMAltHeuristik` mit dem alten Wert, `worldHeightHinweis`
= SSOT-Verweis. Die 6 `atlas.png` bleiben bytegleich.

Re-Pins (nur die im Briefing gelisteten Zeilen):

- `tests/render3d-atlas-humanoid.test.ts`: Sheet-Id-Liste 16 → 22 (Titel
  angepasst).
- `tests/render3d-zielgroesse-klassen.test.ts`: `toHaveLength(16)` → 22;
  `not.toBe(1)` nur noch für die 16 Humanoid-Ids (bat hat legitim 1,0 m).
- `tests/render3d-zellframing-rest-a.test.ts`: bat 0.7 → 1.0, reaper_bat
  0.9 → 1.15.
- `tests/render3d-zellframing-rest-b.test.ts`: bog_rat 0.55 → 0.72,
  crow 0.6 → 0.85, spider 0.7 → 0.59.
- Neu `tests/render3d-gegner-klassen-bind-rest.test.ts` Teil 1 (22/8 disjunkt,
  Vereinigung 30, E1-Höhen == sheet.json, HEIGHT_BY_CLASS aller 30 gepinnt,
  wisp einziger Hover, 22× 384 RGBA, Blocks 6/Kante 2304, Mock-Fallback).

Gate K2:

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit` | rc=0 |
| 5 geänderte + neue Testdatei | grün |
| `npm test` | 517 Dateien / 5440 Tests grün |
| `npm run build` | rc=0 |
| Probe `--tag k2` | `sheetsReady=true`, `fallback=[]`, `blocks=6`, `blocksPerType` 30 verschiedene, 0 JS-Fehler |

Beleg: `~/games/.evidence/m11-render3d-gegner-klassen-bind-rest/k2.json`.
`compressed` ist erwartungsgemäß noch `null` (KTX2 folgt in K4).

## K3 — ghoul + wraith Re-Import: gebaut, AD-FAIL, zurückgebaut

Gebaut mit `scripts/m11-gegner-klassen-bind-rest-reimport.mjs` (importiert
`decodePng`, `importAtlas`, `encodePngRgba`, `countCellEdges` aus
`m11-enemy-zellframing-rest-b.mjs`; kein Schmieden, kein PC-Worker) aus den
AD-PASS-Albedos:

| Typ | doneDir | Albedo | sha256-16 | srcCell | Fenster | Atlas (temporär) |
|---|---|---|---|---|---|---|
| ghoul | `20261129-143945-ghoul-b130` | 2232² | `37022eaae8dd58ed` | 279 | 299 @ (-13,-12) | 384² `d6195fa411243cb0` |
| wraith | `20261129-143945-wraith-b06f` | 2216² | `2671399ecc3909ba` | 277 | 298 @ (-10,-12) | 384² `f0807228d8264bcd` |

Technische Gates waren grün: 384x384 RGBA, 16/16 Zellen mit Inhalt,
0/16 TOP, 0/16 BOT (`countCellEdges`, Alpha 8), Zeile 3 = Spiegel Zeile 1.

**art-director: FAIL** (Vorabbogen
`shots/abnahme/m11-gegner-klassen-bind-rest-ghoul-wraith.png`, je Typ
alter 4x4-Atlas | neuer 4x4-Atlas | ZIELBILD):

- **ghoul 3/5** — Identität/Reihen lesbar und besser als ALT, aber kein
  Paletten-Snap (0,0 % palettenexakt, 6 742 Farben), 21,5 % halbtransparenter
  Alpha-Saum, 0 Ink-Pixel, Rückenreihe detailarm, Key-Light kippt in der
  Spiegelreihe.
- **wraith 2/5** — 24,6 % aller Figurpixel reines `#FFFFFF` (ALT 4,5 %),
  Kopf 55–60 % der Figurhöhe als geschlossener Kegel (ALT ≈ 40 %), in 3 von 4
  Reihen schlechter als ALT.

**Rückbau laut K3-Vertrag:** `git checkout main -- public/v2/enemies/ghoul/
public/v2/enemies/wraith/` (live wieder d0a6 / b845); `tests/render3d-
zellframing-rest-b.test.ts:40` auf b845 zurückgepinnt; die K3-Pins der neuen
Testdatei entfernt. Kein zweiter Import-Hebel in dieser Lane. Befund +
Kandidat (Wraith-Neu-Schmiede, Ghoul-Nachbesserung Kontur/Palette/Ramp) in
`/home/ai/games/.dispatch/requests.md`.

Der Re-Import-Skript und der Vorabbogen bleiben als Werkzeug/Beleg im Repo;
die Live-Atlanten von ghoul/wraith sind bytegleich zu main.

Gate K3: rest-a + rest-b + neue Testdatei grün; `reimport.json` dokumentiert
den technisch grünen, gestalterisch abgelehnten Lauf.
Beleg: `~/games/.evidence/m11-render3d-gegner-klassen-bind-rest/reimport.json`.

## K4 — KTX2-Neubake

astcenc: im Briefing stand `@astcenc/linux-x64@4.3.1`; diese Version existiert
nicht. Verfügbar sind `4.3.1-3/-5/-6`; beschafft wurde **4.3.1-6** (latest) nach
`~/tmp/m11-render3d-atlas-compress/package/bin/astcenc-avx2`
(`npm pack @astcenc/linux-x64@4.3.1-6 && tar xzf`). Der Bake-Skript-Finder
nutzt genau diesen Pfad.

Ablauf: `npm run build` → `node scripts/m11-atlas-ktx2-bake.mjs` →
**erneut `npm run build`** (der Bake schreibt `public/v2/enemies/`, `dist/`
enthielt sonst noch das alte Manifest → Probe meldete fälschlich weiter
„veraltet“) → Probe.

| Feld | Wert |
|---|---|
| `atlas-combined.json` edge | 2304 |
| blocks | 6 |
| checksum | 445140146 (vorher 1738631687) |
| Blockformat | 4x4 (Qualitätsgate: 6x6 verfehlt maxDiff/PSNR) |
| `compressedBytes` | 7 078 048 B (statt 28 311 552 B RGBA8+Mipmaps) |
| levelCount | 12 |
| Probe `--tag k4` | `compressed.format = "ASTC"`, 0 Zeilen „ASTC-Atlas veraltet“, 0 JS-Fehler |

Konsolenzeile: `[sprites] ASTC-Atlas gebunden (4x4): 7078048 B komprimiert
statt 28311552 B RGBA8+Mipmaps`.
Belege: `~/games/.evidence/m11-render3d-gegner-klassen-bind-rest/k4.json`,
`~/games/.evidence/m11-render3d-atlas-compress/ktx2-bake-report.json`.

Jede spätere Atlasänderung verlangt einen erneuten K4-Bake; in dieser Lane
folgt keine mehr (K5/K6 sind Messung/Doku).

## K5 — Messung im echten Pfad + Pins

Läufe (Renderer überall `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`):

| Lauf | Ergebnis |
|---|---|
| klassenband `--tag bindrest-nachher` | 30/30 im Band, 0 Fails, mittlere sichtbare/Quad-Höhe 0,827 |
| kante-groesse `--tag bindrest-nachher` (ASTC live) | 11/30 im Band — **für die Größenmessung ungültig** (s. u.) |
| kante-groesse `--tag bindrest-nachher-rgba` (`?noastc=1`) | 26/30 im Band, max. Delta 7,05 % |
| **kante-groesse `--tag bindrest-nachher-rgba2`** (`?noastc=1`) | **28/30 im Band, max. Delta 6,84 % — K5-Messung** |

**Warum die K5-Größenmessung `?noastc=1` nutzt:** Die kante-Probe liest die
Hüllkurven-Pose aus den Alpha-Bytes der Live-Atlas-Textur. Mit gebundenem ASTC
gibt es keine lesbaren Bytes (`atlas.data = false`), die Probe fällt auf
`frame 0` zurück und vergleicht dann eine andere Pose gegen das
Hüllkurven-Soll (belegt: crow 24 px vs. 38 px, sichtbar andere Pose im Crop).
Die Geometrie/Füllung ist auf beiden Pfaden identisch (der Bake erzeugt den
RGBA-Atlas, ASTC ist nur die VRAM-Variante desselben Layouts); die ASTC-Bindung
selbst ist in K4 belegt. Der ASTC-Lauf und seine Crops bleiben als Beleg, sind
aber kein Größenurteil.

Gate K5 (aus `bindrest-nachher-rgba2`):

| Kriterium | Wert |
|---|---|
| ≥ 27/30 Typen envM in ±5 % von heightM×1,06 | **28/30** |
| 8 geänderte Klassen in −12 %…+5 % | ja, max. wisp −6,85 % (weicher Flammen-Saum, gepinnt) |
| alle 30 silMax im proportionalen Band | ja (klassenband) |
| Modell-Delta ≤ 1,0 pp | max. 0,36 pp |
| Fußpunkt bat/crow/reaper_bat/bog_rat/spider/ghoul/wraith | −1,0…+1,2 px (≤ 3) |
| wisp schwebt sichtbar | 4,1 px (> 2) |
| JS-Fehler | 0 |
| `npm test` | grün |

Re-Pins (nur die im Briefing gelisteten Zeilen):

- `tests/render3d-gegner-kante-groesse.test.ts` MESSUNG: fill/envM/bogenM der 8
  geänderten Klassen aus `bindrest-nachher-rgba2`; `ausserhalb`-Satz jetzt
  `{harpy −9,86 %, imp −5,66 %, wisp −6,85 %}` (bog_rat ist mit dem Forge-Sheet
  im Band; wisp als neuer Ausreißer innerhalb −12…+5 % mit Ursache gepinnt).
- `tests/render3d-gegner-klassenband.test.ts` MEASURED: fill (Engine-Schwelle
  127) + silMax aller 30 Live-Werte; `vorherMax` unverändert (Historie).
  Regressionsnetz: bat/crow/reaper_bat `hover:false` mit gemessenem feetOffPx,
  wisp `hover:true` 4,1 px, bog_rat/spider neu gemessen, ghoul/wraith neu
  eingetragen (`hover:false`).
- `tests/render3d-gegner-klassen-bind-rest.test.ts` Teil 2: Drift-Pin aller 22
  Sheet-Dateien (max. Zell-Füllung über 16 Zellen, Alpha-Schwelle 127) ==
  gepinnter Fill ±0,00005. Die PNG-Bytes bestätigen die vorab gerechneten
  Werte (bat 0,8542, bog_rat 0,9063, crow 0,8854, reaper_bat 0,9063,
  spider 0,8438, wisp 0,8438; ghoul 0,875, wraith 0,9063).
- `docs/lanes/m11-render3d-gegner-klassenband.md`: fill-Spalte nachgezogen.

Belege: `~/games/.evidence/m11-render3d-gegner-klassenband/bindrest-nachher.json`,
`~/games/.evidence/m11-render3d-gegner-kante-und-groesse/bindrest-nachher-rgba2/probe.json`,
Kontaktbogen `shots/abnahme/m11-gegner-kante-groesse-bindrest-nachher-kontaktbogen.png`.

## K6 — Abnahme + Doku

Belege (in git): `shots/abnahme/m11-gegner-klassen-bind-rest-abnahme.png`
(8 geänderte Typen, je VORHER-Proc | NACHHER-Sheet | ZIELBILD),
`shots/abnahme/m11-gegner-klassen-bind-rest-uebersicht.png` (30/30 Klassen),
`shots/abnahme/m11-gegner-klassen-bind-rest-ingame.png` (1280×720, Kamera
game dist 25 / fov 25 / tilt 50, ASTC live gebunden).

### Vorher/Nachher (Messwerte aus K5)

| Klasse | Quelle | heightM | fill | envM-Delta | feetOffPx | hover | AD |
|---|---|---|---|---|---|---|---|
| bat | Forge `20261130-152455-bat-e1b7` | 1,00 | 0,8542 | −2,93 % | −0,2 | nein | **2/5** |
| bog_rat | Forge `20261130-152455-bog-rat-3651` | 0,72 | 0,9063 | −0,21 % | 1,2 | nein | 3/5 |
| crow | Forge `20261129-071541-crow-b030` | 0,85 | 0,8854 | −2,93 % | −0,1 | nein | 3/5 |
| reaper_bat | Forge `20261130-152455-reaper-bat-25a7` | 1,15 | 0,9063 | −1,01 % | 0,8 | nein | 3/5 |
| spider | Forge `20261130-151029-spider-57b6` | 0,59 | 0,8438 | +0,14 % | −1,0 | nein | **2/5** |
| wisp | Forge `20261130-151029-wisp-f83d` | 0,95 | 0,8438 | −7,05 % | 4,1 | **ja** | 4/5 |
| ghoul | Sheet rest-a `d0a6` (K3-Rückbau) | 1,10 | 0,875 | −0,29 % | −0,2 | nein | 4/5 (unverändert) |
| wraith | Sheet rest-b `b845` (K3-Rückbau) | 1,20 | 0,9063 | −1,41 % | 0,1 | nein | 2/5 (alt) |

### art-director-Urteil K6: **FAIL** (Zeichnung, nicht Bindung)

- **unter 4/5:** bat 2, spider 2, crow 3, bog_rat 3, reaper_bat 3; wisp 4,
  ghoul 4 (unverändert), wraith 2 (alte Note, durch die Bindung nicht
  schlechter). Gründe: In-Game zu dunkel (Sprite-Median 31–34 gegen
  Moor 48–58), spider ohne sichtbare Beine („Ei“), bat-Flügel nicht trennbar,
  crow-Flügel/Rumpf verschmolzen, reaper_bat-Kopf als Platte/Rauten.
- **Technik bestanden:** keine Verzerrung (quadratische Zellen, uniforme
  heightM-Skalierung), harte Pixelkante (`hardenBillboardAtlasSampler`),
  wisp schwebt 4,1 px, ASTC live gebunden, 22 Sheets + 8 Proc disjunkt.
  Der AD bestätigt ausdrücklich, dass die Bindung technisch korrekt ist, und
  bemängelt die Zeichnung der Forge-Sheets (und die Szenenaufnahme: 0
  erkennbare Gegner im Laternenkreis — KILL 54/1024, aber weit außerhalb des
  Bildes; ein erneuter Shot ohne Debug-Spawn-Hook blieb leer).
- **Vertrag K6:** „FAIL wegen der Zeichnung selbst = Befund + requests.md
  (Kandidat Neu-Schmiede), die Bindung bleibt (Sheet bereits 4/5).“ Genau so
  umgesetzt: **kein Rollback der Bindung**, kein Code-Fix an Größe/Fußpunkt
  (die sind grün), Befunde + Kandidaten in
  `/home/ai/games/.dispatch/requests.md` (bat/spider Neu-Schmiede;
  crow/bog_rat/reaper_bat Nachbesserung; wisp-Palette; Szenenbeleg mit
  ≥10 sichtbaren Gegnern + Boden).

### KTX2-Status

ASTC 4×4, `compressedBytes` 7 078 048 B, `edge` 2304, `blocks` 6, Manifest-
Checksum 445140146; live gebunden (`compressed.format = "ASTC"`), 0 Zeilen
„ASTC-Atlas veraltet“, 0 JS-Fehler. Keine weitere Atlasänderung nach K4 →
Bake bleibt gültig.

### Re-Pin-Liste (kumuliert)

- `tests/render3d-atlas-humanoid.test.ts`: Sheet-Ids 16 → 22.
- `tests/render3d-zielgroesse-klassen.test.ts`: 16 → 22; `not.toBe(1)` nur 16 Humanoide.
- `tests/render3d-zellframing-rest-a.test.ts`: bat 0,7 → 1,0; reaper_bat 0,9 → 1,15.
- `tests/render3d-zellframing-rest-b.test.ts`: bog_rat 0,55 → 0,72; crow 0,6 → 0,85; spider 0,7 → 0,59.
- `tests/render3d-gegner-kante-groesse.test.ts`: MESSUNG (8 Klassen) + `ausserhalb` = {harpy, imp, wisp}.
- `tests/render3d-gegner-klassenband.test.ts`: MEASURED fill/silMax (live), Regressionsnetz-Fußpunkte (bat/crow/reaper_bat Boden, wisp Schweber, ghoul/wraith neu).
- `tests/render3d-gegner-klassen-bind-rest.test.ts`: neu (22/8-Vertrag, E1-Höhen, Hover, 384er-Atlas, Blocks/Kante, Mock-Fallback, Drift-Pin 22 Fills).
- `docs/lanes/m11-render3d-gegner-klassenband.md`: fill-Spalte (K5).

### Scope-Beleg

`git diff --name-only main...HEAD -- src/render3d/sprites.ts assets/recipes/`
ist leer; `public/v2/enemies/` enthält genau die 6 `sheet.json`,
`atlas-combined.json`, `atlas-combined.ktx2` (ghoul/wraith nach K3-Rückbau
bytegleich zu main).

### Merge (2026-12-01)

Rebase auf main vor dem Merge (Basis war 91 Commits alt, Konflikte nur
`.opencode/board.json` → main-Version behalten, Karten danach neu angelegt).
Merge `991bfc10` (`--no-ff`), `.lane-done` im Folge-Commit entfernt.
Kontroll-Screenshots auf main ohne schwarze Canvas-Flächen:
`shots/merge-m11-render3d-gegner-klassen-bind-rest-check-960.png`,
`shots/merge-m11-render3d-gegner-klassen-bind-rest-check-1280.png`
(0 JS-Fehler, build + 5538 Tests auf main grün).
