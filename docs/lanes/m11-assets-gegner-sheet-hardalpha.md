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

## Vorher/Nachher

(folgt in K2/K5)
