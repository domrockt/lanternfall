# Lane m11-assets-gegner-sheet-hardalpha

Ziel: belegte Wurzel der weichen Gegner-Raender. Der Renderer-Sampler ist hart (Nearest, keine Mipmaps);
weich ist der **Sheet-Quellstand**: `public/v2/enemies/*/atlas.png` traegt 3,4-4,0 % halbtransparente Texel
(banshee 5792, skeleton 6785 von je ~147k), RGB = 92 % von Vollfarbe bei Teil-Alpha (kein Premultiply),
und 96-px-Zellen werden mit ~50 Bild-px gezeigt (Minifikation 1,9x). Harte Pixelkante gibt es nur mit
Palettisierung + Binaer-Alpha im Sheet.

Typen (Claim des Disponenten): banshee, skeleton, scarecrow, bogzombie, cultist, harpy, imp, golem.
Nicht anfassen: die 22 anderen Typ-Dirs, `public/v2/enemies/atlas-combined.*`, `src/render3d/**` (nur lesen), GAME.md.

## Akzeptanzgrenzen (VOR der Messung festgeschrieben, 01.12.)

| Kriterium | Grenze | Messung |
|---|---|---|
| Halbtransparente Texel (0 < a < 255) je Atlas | **0** (0 %) in allen 8 Zellrastern | K1 (vorher) / K2+K4 (nachher) |
| Distinkte Toene je Zelle (opake Texel) | **<= 8** | K2, K4 |
| Zellraster | 96 px, cols/rows exakt wie `sheet.json`, Bildmasse bitgleich 384x384 | K2, K4 |
| Determinismus | 2. `--apply`-Lauf erzeugt bitgleiche Dateien (sha256 gleich) | K2, K4 |
| Sichtbar-Hoehe je Typ (`contentFillForType`) | Abweichung **<= +-2,2 %** gegen Vorher-Wert | K3 |
| Renderer-Bindung | 8/8 Typen laden, **0 404**, **0 JS-Fehler** | K3 |
| Art-Director | **>= 4/5** auf Kontaktbogen 2x/4x; cultist + bogzombie behalten 1-px-Kontur | K5 |
| Technik | `npx tsc --noEmit` rc=0, `npm run build` rc=0, volle Vitest-Suite gruen | K5 |

Nur wenn die Sichtbar-Hoehe das +-2,2-%-Band verlaesst: Befund + Zahl dokumentieren, Folgekarten-Text schreiben —
**kein Edit in `src/render3d/**`** (fremder Claim).

## Karten

- #31042 K1 VORHER-Messung (`scripts/m11-sheet-hardalpha.mjs`, Inventar + Messung, Baseline-Commit)
- #31043 K2 Umrechnung (`--apply`: Binaer-Alpha a>=128 -> 255, Ent-Premultiply, max 8 Toene je Zelle, deterministisch)
- #31044 K3 Bindung + Sichtbar-Hoehe im Renderer (nur lesen)
- #31045 K4 Test `tests/render3d-sheet-hardalpha.test.ts` (PNG-Decode)
- #31046 K5 NACHHER Kontaktbogen + AD-Urteil + Doku + `.lane-done`

## K1 VORHER-Messung (#31042)

Werkzeug: `node scripts/m11-sheet-hardalpha.mjs --measure --tag vorher` (~1,4 s, kein flock — reine Pixelarbeit).
Belege: `~/games/.evidence/m11-assets-gegner-sheet-hardalpha/vorher-messung.json`,
`kontakt-vorher-2x.png`, `vorher-<typ>-2x.png`.

Definitionen (so auch im JSON):
- **partial** = Texel mit `0 < a < 255` (jede weiche Kante)
- **mid ≥128** = `128 <= a < 255` — genau die Texel, die der Renderer mit `alphaTest` (a > 127)
  tatsaechlich zeichnet. **Diese Zahl ist die Briefing-Zahl** (banshee 5792, skeleton 6785 ✔ deckungsgleich).
- **low <128** = `0 < a < 128` — wird bei der Binarisierung verworfen (Silhouetten-Verlust)
- **premult** = Mittel ueber alle Teil-Alpha-Texel von `luma(rgb*255/a) / luma(naechster voll opaker Nachbar, r<=4 px)`;
  1,0 = RGB ist die Vollfarbe (Straight-Alpha), < 1 = dunkler Saeum. (Andere Definition als die 92 % im Briefing;
  eigene Gegenprobe, beide zeigen Verdunkelung.)
- **Toene/Zelle** = distinkte RGB unter den opaken Texeln (`a >= 128`) je 96-px-Zelle, max ueber 16 Zellen
- **fill** = Alpha-BBox-Hoehe / Zelle bei Schwelle `>127` (identisch zu `measureCellContent` in `src/render3d/billboards.ts`)

| Typ | Masse | Datei | partial (0<a<255) | mid ≥128 | low <128 | premult | Toene/Zelle max / mean | fill |
|---|---|---|---|---|---|---|---|---|
| banshee | 384x384 | 108.9 KB | 11980 (8.12 %) | 5792 (3.93 %) | 6188 | 0.603 | 1932 / 1430.5 | 0.875 |
| skeleton | 384x384 | 92.8 KB | 13311 (9.03 %) | 6785 (4.60 %) | 6526 | 0.632 | 1215 / 991 | 0.8438 |
| scarecrow | 384x384 | 133.2 KB | 13918 (9.44 %) | 6915 (4.69 %) | 7003 | 0.621 | 2482 / 1748.6 | 0.8646 |
| bogzombie | 384x384 | 126.5 KB | 13640 (9.25 %) | 6682 (4.53 %) | 6958 | 0.632 | 2144 / 1619.4 | 0.8646 |
| cultist | 384x384 | 125.3 KB | 12600 (8.54 %) | 6154 (4.17 %) | 6446 | 0.618 | 2165 / 1595.4 | 0.8542 |
| harpy | 384x384 | 121.0 KB | 13523 (9.17 %) | 6661 (4.52 %) | 6862 | 0.598 | 2014 / 1630.6 | 0.875 |
| imp | 384x384 | 142.2 KB | 14940 (10.13 %) | 7548 (5.12 %) | 7392 | 0.603 | 2357 / 1978.6 | 0.875 |
| golem | 384x384 | 147.4 KB | 13592 (9.22 %) | 6802 (4.61 %) | 6790 | 0.619 | 2535 / 2035.2 | 0.8646 |

Befunde K1:
1. **Raster in Ordnung**: alle 8 Atlanten 384x384 = 4x4x96 px wie `sheet.json`; kein Zellversatz.
2. **Halbtransparenz belegt**: 8,1-10,1 % aller Texel sind Teil-Alpha, davon 3,9-5,1 % oberhalb der
   Renderer-Schwelle (mid ≥128) → im Bild sichtbar als Saeum. Zusaetzlich 6 188-7 392 Texel (4,2-5,0 %)
   unter 128, die eine Binarisierung verwirft.
3. **Kein Premultiply, aber verdunkelte Kante**: die ent-premultiplizierte Kantenfarbe liegt im Mittel bei
   0,60 des naechsten opaken Nachbarn (56 % der Kantentexel > 15 % dunkler) → bei Binarisierung ohne
   Ent-Premultiply entstuenden dunkle Saeume.
4. **Farbrauschen**: 991-2035 distinkte Farben je Zelle (Resampling-Artefakte, kein Pixel-Art-Stand) —
   Soll ist <= 8.
5. **Silhouette**: `contour.cellMinKeep` 0,90-0,93 → die Binarisierung bei 128 verliert im schlechtesten
   Typ ~7-10 % der 1-px-Kontur; das ist die Grenze, an der AD die Lesbarkeit prueft (K5).
6. **Hoehen-Grundlage**: `fill` 0,844-0,875 (Zellfuellung) ist die Basis der ±2,2-%-Messung in K3.

## K3 Renderer-Bindung + Sichtbar-Hoehe (#31044, nur lesen)

Werkzeug: `node scripts/m11-sheet-hardalpha.mjs --ingame` — baut einen Mini-Entry
(BillboardLayer + TerrainRing + LightsRig + PostPipeline, sonst nichts), setzt 8 Figuren
(je 1 pro Typ) in eine Reihe, wartet auf `window.__lf3dBillboardAtlas.sheetsReady`,
laesst 1 Frame rendern und liest die Werte aus den Probe-Hooks (`contentFillForType`,
`blockForType`, `texture.image`). Playwright/Chromium `--use-angle=gles-egl`.

Belege: `~/games/.evidence/m11-assets-gegner-sheet-hardalpha/{ingame.json,ingame-szene.png,
ingame-atlas.png,ingame-default-astc.json}` · Szene-Screenshot in git:
`shots/abnahme/m11-sheet-hardalpha-renderer-8typen.png`.

| Kriterium | Ist |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader |
| `sheetsReady` | true |
| 8 Typen im `atlas.status.real` | **8/8** (banshee, skeleton, scarecrow, bogzombie, cultist, harpy, imp, golem) |
| `atlas.status.fallback` | leer |
| Requests `/v2/enemies/<id>/atlas.png` | 16x 200 (alle SHEET_CLASSES), **0x 404** |
| JS-/Console-Fehler | **0** |
| Atlas-Textur (Laufzeit) | 2304², 6 Bloecke, `magFilter`/`minFilter` = 1003 (Nearest), `generateMipmaps` false |
| Partial-Alpha in den 8 Typ-Bloecken der **GPU-Textur** | **0** |
| Toene je Zelle in der GPU-Textur (max) | **8** |

Sichtbar-Hoehe je Typ (`contentFillForType` nach dem Bind; Baseline = K1-Wert derselben Zelle):

| Typ | fill vorher | fill nachher | Delta | billboardHeightM | Band ±2,2 % |
|---|---|---|---|---|---|
| banshee | 0.875 | 0.875 | 0,000 % | 1,454 | in |
| skeleton | 0.8438 | 0.84375 | −0,006 % | 1,382 | in |
| scarecrow | 0.8646 | 0.86458 | −0,002 % | 1,594 | in |
| bogzombie | 0.8646 | 0.86458 | −0,002 % | 1,287 | in |
| cultist | 0.8542 | 0.85417 | −0,004 % | 1,365 | in |
| harpy | 0.875 | 0.875 | 0,000 % | 1,333 | in |
| imp | 0.875 | 0.875 | 0,000 % | 1,030 | in |
| golem | 0.8646 | 0.86458 | −0,002 % | 1,962 | in |

Das Delta ist nicht zufaellig klein: `computeContentFill` misst mit
`BILLBOARD_ALPHA_TEST_BYTE = 127` und `byte > 127`; die Binarisierung setzt genau
`a >= 128 -> 255`. Die gezaehlte Texelmenge ist damit **bitgleich** dieselbe, die BBox
kann sich nicht verschieben. Konsequenz: **keine Folgekarte fuer die Hoehe**, und
`src/render3d/**` bleibt unangetastet (kein Befund gegen das ±2,2-%-Band).

### Befund, der eine Folgekarte braucht (fremder Claim, hier NICHT gefixt)

`--ingame --astc` (Default-Pfad der App, ohne `?noastc=1`) zeigt: dieser Rechner
**unterstuetzt ASTC** (`WEBGL_compressed_texture_astc` = true) und die App laedt dann
`/v2/enemies/atlas-combined.{json,ktx2}` (beide 200) — die **vorgebackene** Textur aus
`scripts/m11-atlas-ktx2-bake.mjs`, gebacken aus den ALTEN weichen Sheets. Auf
ASTC-Geraeten (diese iGPU, Android GLES 3.2) sieht der Spieler also weiterhin die weiche
Kante, bis jemand `atlas-combined.*` neu backt. `public/v2/enemies/atlas-combined.*` ist
fremder Claim → nicht angefasst. Folgekarten-Text:
**„m11-atlas-astc-rebake: atlas-combined.ktx2 aus den gehaerteten Sheets neu backen
(scripts/m11-atlas-ktx2-bake.mjs, Qualitaetsgate unveraendert), danach mit ?astc-Default
nachweisen, dass die 8 Typ-Bloecke partial=0 sind; Beleg ingame-default-astc.json dieser
Lane als Vorher-Stand.“**

Eigener Fehlversuch (dokumentiert): der erste Probe-Lauf zeigte nur Boden. Ursachen:
(a) ohne `PostPipeline` gibt der Billboard-Shader lineare Farbe aus (Figuren fast
schwarz), (b) die Quads sind mit `yRot = PI` gedreht und das Material ist `FrontSide` —
eine Kamera auf der +z-Seite sieht die Rueckseite (back-face culled). Fix nur in der
Probe (Post + Kamera auf −z), kein Renderer-Edit.

## K5 Abnahme (#31046)

Kontaktboegen in git (`shots/abnahme/`, nearest-vergroessert, dunkler Grund):
- `m11-sheet-hardalpha-vorher-2x.png` — 8 Typen, Stand `abeb0088` (vor der Lane)
- `m11-sheet-hardalpha-nachher-2x.png` — derselbe Aufbau nach der Umrechnung
- `m11-sheet-hardalpha-paar-4x.png` — je Typ vorher | nachher (Zelle dir0/frame0), 4x
- `m11-sheet-hardalpha-renderer-8typen.png` — laufender Renderer (K3)

### Nebenwirkung auf den bestehenden Test `render3d-zellframing-hoehe-top6` (Fremddatei, nachgezogen)

Die volle Suite war nach der Umrechnung rot: `tests/render3d-zellframing-hoehe-top6.test.ts`
pinnt `contentH` je Typ exakt, gemessen mit `ALPHA_SCHWELLE = 8` (`scripts/m11-zellframing-hoehe.mjs`).
Genau diese Fransen (a = 8..127) entfernt die Binarisierung, also sinkt `contentH` um 0-2 px
(Median ueber 16 Zellen): banshee 79,5 -> 78,5 · scarecrow 83 -> 81 · cultist 82 -> 81 ·
bogzombie 80 -> 78 · golem 81,5 -> 81 · skeleton 77 -> 77. Daraus folgt eine um 0,6-2,5 %
groessere "benoetigte Quad-Hoehe" in DIESER Metrik.
Wichtig: der Renderer misst mit `BILLBOARD_ALPHA_TEST_BYTE = 127` (`byte > 127`) — dort ist
die Texelmenge bitgleich, die Sichtbar-Hoehe aendert sich **nicht** (K3: Delta <= 0,006 %).
Deshalb wurden **nur die 6 Baseline-Zahlen** nachgezogen (Begruendung im Testkopf, Assertions
unveraendert) und eine Zeile in `/home/ai/games/.dispatch/requests.md` hinterlegt (Datei ist
nicht in `claims.json`). Das ist die Ausnahme "Test pinnt alten Quellstand": Vertrag = contentH
der AKTUELLEN Sheets, nicht der weichen Vorgaenger.

### Technik

- `npx tsc --noEmit` rc=0, `npm run build` rc=0 (Log `~/tmp/m11-assets-gegner-sheet-hardalpha-build.log`)
- volle Suite: **519 Dateien / 5465 Tests gruen** (Log `~/tmp/m11-assets-gegner-sheet-hardalpha-test2.log`)
- Renderer: 0 x 404, 0 JS-Fehler (K3)

## Vorher/Nachher

Stand nach K2 (#31043, `node scripts/m11-sheet-hardalpha.mjs --apply --write`):

| Typ | Datei | partial (0<a<255) | Toene/Zelle (max) | fill (Schwelle >127) |
|---|---|---|---|---|
| banshee | 108.9 KB -> 16.2 KB | 11980 -> **0** | 1932 -> **8** | 0.875 -> 0.875 |
| skeleton | 92.8 KB -> 19.2 KB | 13311 -> **0** | 1215 -> **8** | 0.8438 -> 0.8438 |
| scarecrow | 133.2 KB -> 21.6 KB | 13918 -> **0** | 2482 -> **8** | 0.8646 -> 0.8646 |
| bogzombie | 126.5 KB -> 21.8 KB | 13640 -> **0** | 2144 -> **8** | 0.8646 -> 0.8646 |
| cultist | 125.3 KB -> 21.2 KB | 12600 -> **0** | 2165 -> **8** | 0.8542 -> 0.8542 |
| harpy | 121.0 KB -> 22.3 KB | 13523 -> **0** | 2014 -> **8** | 0.875 -> 0.875 |
| imp | 142.2 KB -> 25.9 KB | 14940 -> **0** | 2357 -> **8** | 0.875 -> 0.875 |
| golem | 147.4 KB -> 26.4 KB | 13592 -> **0** | 2535 -> **8** | 0.8646 -> 0.8646 |

Alle 8: Raster 384x384/4x4x96 unveraendert, `sheet.json` unangetastet, Dateiname gleich,
`npx vitest`-relevanter Speicher: 1,0-1,7 MB -> 130-211 KB gesamt.

### K2 Umrechnung (#31043) — was genau passiert

1. **Ent-Premultiply**: fuer `0 < a < 255` wird `rgb * 255/a` gerechnet und geklemmt. Grund: K1 zeigt
   Kantenfarben bei 0,60 des naechsten opaken Nachbarn; ohne diesen Schritt waere der Saeum in der
   8-Ton-Palette mitquantisiert worden (dunkle Kontur um jede Figur).
2. **Binaer-Alpha**: `a >= 128 -> 255`, sonst `0`; RGB der verworfenen Texel wird auf 0 gesetzt
   (kein Farb-Bleed in Mipmaps/Filter). Sattelfall: im Bestand liegen 118 Texel exakt auf `a = 127`
   (von 54 165 Teil-Alpha-Texeln unter 128) — sie fallen auf 0. Das ist die richtige Seite, weil der
   Shader `a > 127` testet (`BILLBOARD_ALPHA_TEST_BYTE`): a=127 wird dort ebenfalls nicht gezeichnet.
3. **Palette je Zelle**: deterministischer Median-Cut auf die Randverteilung der Farben, Palette-Eintrag =
   **Medoid** (existierende Farbe nahe dem gewichteten Mittel, nicht das Mittel selbst — ein RGB-Mittel
   ueber Hue-Grenzen entsaettigt: erster Versuch machte Banshee-Gruen mint und Golem-Glow braun).
   Basis sind die voll opaken Texel (`a = 255`); erst wenn die < 25 % der opaken Texel stellen, kommen die
   ent-premultiplizierten Kantenfarben dazu. Jeder opake Texel wird auf den naechsten Ton gemappt
   (Gleichstand -> niedrigerer Index).
4. **Invarianten**: Zellraster/Reihenfolge/Posenzahl aus `sheet.json` unveraendert, `sheet.json` nicht
   geschrieben, Ausgabe deterministisch (`--apply` zweimal = bitgleich; `sha256sum -c` ueber alle 8 Dateien
   nach zweitem `--write` OK) und idempotent (Umrechnung des Ergebnisses = bitgleich).

Ehrliche Nebenwirkung: 8 Toene je Zelle glaettet die eingebackene Mikro-Schattierung (vorher 1000-2500
Farben). Figuren/Anrisse bleiben, feine Glows (Golem-Gruen) verschwinden. Das ist die AD-Frage in K5.

Belege: `~/games/.evidence/m11-assets-gegner-sheet-hardalpha/{apply-write.json,nachher-messung.json,
kontakt-paar-4x.png,nachher-<typ>-2x.png}`.
