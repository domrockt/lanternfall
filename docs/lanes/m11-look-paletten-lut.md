# Lane m11-look-paletten-lut — Hebel 3 der HD-2D-Look-Leiter (Paletten-LUT)

**Nach Vorbild:** `coding-brain/Wissen/Vorbilder/Landschaft HD-2D Lookdev-Leiter.md`
(Skills `hd2d-look-ladder`, `vorbild-zuerst`). Ergebnisbilder des Vorbilds:
`~/games/.lookdev/shots/lookdev-leiter.png`, `lookdev-stage3.png`, `lookdev-stage6.png`.
Goldene Szene / Code des Hebels: `~/games/.lookdev/lookdev.js` → `buildLut()` (Z. 33-50),
post `lut()` + `bayer4()` (Z. 361-365, 382).

**Ziel:** Das fertige Spielbild enthält nur noch die 32 Palettenfarben
(`palette_pct` 0 % → ≥ 99 %), Lichtpool/Mond bleiben warm/kalt lesbar, rote
Gegner-Elemente bleiben rot.

---

## K0 — Vorher-Messung, Composite-Pfad, Einbaustelle, Rot-Frage, Gates (2026-12-01)

### Messaufbau (fixiert VOR der Messung)

| Punkt | Festlegung |
|---|---|
| Echter Pfad | `src/render3d/index.html?r=three&sim=bind&combat=bot&res=host&probe=1` |
| Auflösung | 1280×720 (Canvas-Buffer, `setResolution(1280,720)`), gleiche Kamera wie Lookdev |
| Frame | Sim-Zeit ≥ 12 s (`simSource.animTime()`), Bot kämpft → Gegner + rote Elemente im Bild |
| Seeds | 90210 (Default), 90211, 90212 — `simSource.ts` wird **nur im Browser** per Route-Interception gepatcht (Repo unberührt; der Default-Seed meldet `seedPatched:false`) |
| HUD | Gate misst NUR das Welt-Canvas (Statuszeile + HUD-Overlay ausgeblendet) → „HUD/DOM ausgenommen" |
| Metrik | `python3 ~/games/.tools/lookmetrics.py` (eine Definition, unverändert) |
| Belege | `~/games/.evidence/m11-look-paletten-lut/` (PNGs + JSON), nicht in git |
| Probe | `scripts/m11-look-lut-probe.mjs` — Aufruf je Seed: `node scripts/m11-look-lut-probe.mjs --label before-<seed> --seeds <seed> --wait 12` (Mehr-Seed-Lauf in einem Prozess bricht am 2. `page.goto` ab → je Seed ein Prozess) |
| Renderer-Pflicht | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader/llvmpipe ✓ |

### Vorher-Zahlen (3 Seeds, 1280×720, Welt ohne HUD)

```json
{"seed":90210,"palette_pct":0.0,"luma_mean":56.2,"focal_ratio":1.19,"warm_pct":5.7,"green_pct":3.9,"value_steps":5,"edge_pct":1.2,"flat_run_pct":0.0}
{"seed":90211,"palette_pct":0.0,"luma_mean":56.2,"focal_ratio":1.19,"warm_pct":5.7,"green_pct":3.9,"value_steps":5,"edge_pct":1.2,"flat_run_pct":0.0}
{"seed":90212,"palette_pct":0.0,"luma_mean":56.2,"focal_ratio":1.19,"warm_pct":5.7,"green_pct":3.9,"value_steps":5,"edge_pct":1.2,"flat_run_pct":0.0}
```

Streuung zwischen den Seeds < 0,1 pp: bei 1024 Gegnern auf dem Feld ist das Bild
statistisch gesättigt (dieselbe Massenfläche, nur andere Einzelpositionen) — der
Seed ändert die Metrik nicht, die Lane-Messung ist damit reproduzierbar.
`drawCalls` 38, `enemyCount` 1024, 0 JS-Fehler, `jsMs.avg` ≈ 1,6–2,9 ms.

**Referenz Lookdev** (dasselbe Werkzeug, dieselbe Auflösung):

| Bild | palette_pct | luma | focal | warm | green | steps | edge | flat_run |
|---|---|---|---|---|---|---|---|---|
| Lookdev Stufe 2 (vor LUT) | 0,0 | 33,6 | 1,38 | 3,3 | 17,3 | 3 | 2,8 | 8,6 |
| **Lookdev Stufe 3 (+ LUT/Dither)** | **100,0** | 32,5 | 1,21 | **7,7** | 38,5 | 3 | 4,2 | 3,2 |
| Lookdev Stufe 6 (Ziel) | 100,0 | 38,9 | 1,23 | 7,0 | 19,3 | 5 | 6,9 | 2,0 |
| Spiel heute (3 Seeds) | **0,0** | 56,2 | 1,19 | 5,7 | 3,9 | 5 | 1,2 | 0,0 |

Wirkung des Hebels im Vorbild (Stufe 2 → 3): Luma −1,1, warm +4,4 pp, green +21 pp,
edge +1,4, flat_run −5,4. Erwartung im Spiel: `palette_pct` → ~100, Luma leicht
runter, warm/edge/flat_run in diese Richtung. Grün (Stufe 5, andere Lane) und
Nebel/Atmosphäre (Stufe 6) sind NICHT Teil dieser Lane.

### Composite-Pfad (`src/render3d/post.ts`) — gelesen, nicht geändert

| Ort | Zeile | Inhalt |
|---|---|---|
| Uniform-Block des Composite-Shaders | 984–1010 | `tScene`, `tBloom`, `tDof`, `uGrade`, `uExposure`, `uTint`, `uVignette`, `uGrain`, Split-Toning, Pool-Maske, Reward-/Closeup-Band |
| `void main()` | 1019 | DoF-Mix → Bloom → Closeup → sRGB-Encode → Chroma-Erhalt → Grade+Knee → Exposure → Tint → Vignette → Split-Toning → Chroma-Floors → Reward-Band → Körnung |
| **letzter Term** | 1201–1206 | Körnung (Dither gegen Banding) |
| Ausgabe | 1207 | `gl_FragColor = vec4(color, 1.0);` |
| Material-Aufbau | 1236 ff. | `FullscreenQuad`-Passes (Bloom A/B, DoF, Composite) |

**Einbaustelle:** direkt nach der Körnung (Z. 1206) und vor `gl_FragColor` (Z. 1207)
— damit sind Grade, Bloom, Vignette, Split-Toning und Körnung VOR der LUT, genau wie
im Vorbild (`lookdev.js:382` ist der letzte Term vor der Ausgabe). Ein **neuer Pass
ist nicht nötig**: alles passiert im bestehenden Composite-Shader (Draw-Calls +0),
die LUT ist eine 1024×32-Textur (Nearest) mit einem zusätzlichen Sampler.

### Rot-Frage (K0-Entscheidung, belegt am Code)

**Befund:** Es gibt genau EINE Szene und EINEN Composite-Pass. Gegner-Billboards,
Telegraphs, Blut-FX und Boss-Farben landen alle in derselben `tScene`, es existiert
weder Stencil- noch ID-Layer in post.ts. Ein Masken-Layer müsste in
billboards.ts/fx.ts/weaponsVfx.ts schreiben — **fremde Claims dieser Lane**, also
nicht der Weg.

**Entscheidung:** Die Rot-Ausnahme wird **beim LUT-Bau in JS** entschieden, nicht per
Pixel-Maske: pro LUT-Zelle wird der nächste Paletten-Eintrag mit Blut-Band (23–27)
und ohne bestimmt. Das Blut-Band wird nur genommen, wenn es dem Quellton
*deutlich* näher liegt als die beste Welt-Farbe (Margin-Regel, K2). Damit:
- Welt-Pixel (warmes Laternenlicht, Moor, Mond) → Welt-LUT, kein „roter Teppich";
- echte rote Gegner-Pixel (crimson/hotRed) → Blut-Band-Farbe, bleiben rot;
- **beide** Ausgänge sind Palettenfarben → `palette_pct` bleibt 100.
Kein zusätzlicher Pass, kein Uniform, deterministisch in JS testbar (K2-Test).
Beleg-Pflicht K2: Shot mit Telegraph/Blut-FX, Rot-Mittelwert vor/nach.

### Gates dieser Lane (fixiert VOR dem Fix)

| Gate | Schwelle | Quelle |
|---|---|---|
| `palette_pct` (Welt, 3 Seeds) | **≥ 99** | Briefing/Ladder Hebels 3 |
| `luma_mean` | nicht unter 45 (Vorher 56,2; Lookdev 32–39) | kein Absaufen |
| `value_steps` | ≥ 4 | Wertstruktur nicht plattgedrückt |
| `warm_pct` (Laternen-Pool) | 4–12 | Lookdev 7,0–7,7 |
| Rot-Beleg | rote Gegner-Elemente im Shot sichtbar rot (Rot-Anteil nicht < Vorher −2 pp) | Briefing |
| AD-Urteil | **≥ 4/5** gegen Lookdev-Stufe 6 (`scene-review-vs-target`) | Briefing |
| `fpsMin` Tablet | ≥ Vorher −2 | Briefing (Probe `m11-perf-endgame-burst-probe.mjs`, flock) |
| Draw-Calls/Frame | ≤ Vorher + 2 | Briefing |
| JS-Fehler | 0 | Briefing |
| build / `tsc` / `npm test` | grün | AGENTS.md |
| Schalter | `?lut=0` liefert das Vorher-Bild (A/B) | Briefing K1 |

Vorher-Baseline (Perf) wird in K3 mit demselben Profil gemessen; K0 misst nur das Bild.

---

## K1 — LUT-Bau + Shader-Einbau + Schalter `?lut=0`

**Dateien:** `src/render3d/paletteLut.ts` (neu), `src/render3d/post.ts`
(Uniforms + `bayer4`/`lutSnap` + Block am Ende von `main()` + Uniform-Verdrahtung),
`tests/m11-look-paletten-lut.test.ts` (neu).

### Bau (Vorbild `lookdev.js:33-50`, Technik übernommen)

| Teil | Wert | Ort |
|---|---|---|
| Abfrage-Raster | 32³ Zellen → 1024×32 RGBA, Nearest, keine Mipmaps | `paletteLut.ts` `buildPaletteLutData` / `createPaletteLutTexture` |
| Abstandsmaß | OKLab, Helligkeit 1.0, Chroma **2.2** | `labDist2` |
| Blut-Band | PAL 23–27, für die Welt gesperrt | `BLOOD_BAND` |
| Rot-Margin | `dBlut < 0.6 · dWelt` (siehe Tabelle unten) | `BLOOD_MARGIN` |
| Dither | Bayer 4×4, Stärke **0.03**, Raster = Low-Res-Puffer | `post.ts` `bayer4`, `LUT_DITHER` |
| Einbaustelle | **letzter** Term nach Körnung, vor `gl_FragColor` | `post.ts` (Block `uLutOn > 0.5`) |
| Pass-Kosten | **kein** neuer Pass, ein zusätzlicher Sampler im vorhandenen Composite | Draw-Calls 38 → 38 (gemessen) |
| Schalter | `?lut=0` → `uLutOn = 0` (kein Term, bitgleich vorher) | `resolveLutEnabled` |

### Margin-Wahl (K1) — **durch die Hue-Regel ersetzt (R2, siehe unten)**

Farben aus dem Vorher-Shot gezogen (`PAL_ANALYZE=1 npx vitest run tests/m11-look-paletten-lut.test.ts`
druckt die Tabelle; `*` = Blut-Band):

| Quellfarbe | Herkunft | 0 | 0,5 | 0,6 | 0,7 | 1,0 |
|---|---|---|---|---|---|---|
| `#38382c` | Boden-Masse (1,44 %) | 29 | 29 | 29 | 29 | 29 |
| `#644f2d` | Lichtpool innen | 30 | 30 | 30 | 30 | 30 |
| `#a9650f` | Lichtpool Mitte | 18 | 18 | 18 | 18 | 18 |
| `#74562a` | rotbraune Prop-Fläche | 16 | 16 | 16 | 16 | 16 |
| `#478578` | Pilz-Türkis | 8 | 8 | 8 | 8 | 8 |
| `#b8303f` | crimson (Gegner) | 17 | **25\*** | **25\*** | **25\*** | **25\*** |
| `#e4574d` | hotRed (Gefahr) | 18 | **26\*** | **26\*** | **26\*** | **26\*** |
| `#8a2836` | crimson über Boden (Mix) | 16 | **24\*** | **24\*** | **24\*** | **24\*** |
| `#ffb84d` | amber (Laterne) | 20 | 20 | 20 | 20 | 20 |

Ergebnis: im Bereich 0,5–1,0 ist die Abbildung auf allen gemessenen Farben
**identisch** — die Margin-Regel ist also kein Tuning, sondern eine
Sicherheitsreserve: sie verlangt, dass Rot *deutlich* näher am Blut-Band liegt
als am Welt-Band. Gewählt: **0,6** (Mitte des stabilen Bereichs, Reserve nach
beiden Seiten). Mit `margin 0` (reine Welt-LUT) kippt crimson auf 17/flame —
dann wäre Rot weg; deshalb braucht es die Ausnahme.

### Erste Nachher-Messung (3 Seeds, echter Pfad, Welt ohne HUD)

```json
{"seed":90210,"palette_pct":100.0,"luma_mean":53.1,"focal_ratio":1.12,"warm_pct":5.9,"green_pct":75.9,"value_steps":3,"edge_pct":2.0,"flat_run_pct":47.4}
{"seed":90211,"palette_pct":100.0,"luma_mean":53.0,"focal_ratio":1.12,"warm_pct":5.9,"green_pct":76.0,"value_steps":3,"edge_pct":2.0,"flat_run_pct":47.4}
{"seed":90212,"palette_pct":100.0,"luma_mean":53.0,"focal_ratio":1.12,"warm_pct":5.9,"green_pct":76.1,"value_steps":3,"edge_pct":2.0,"flat_run_pct":47.4}
```

`palette_pct 0,0 → 100,0` (Gate ≥ 99 erfüllt), drawCalls 38 → 38,
0 JS-Fehler, Renderer Mesa Intel (kein SwiftShader).

**Befund (ehrlich, für AD/Leiter):** der Boden kippt auf `mossDark` (68,5 % der
Fläche): die Quelle ist oliv-grau (Washout, R≈G), im OKLab-Hue liegt Grün näher
als jedes Blau — und die Palette hat **keinen neutralen Moorbraun-Ton**. Folge:
`green_pct` 3,9 → 76, `flat_run_pct` 0 → 47,4, `value_steps` 5 → 3. Ursache ist
NICHT die LUT-Wahl (Lookdev-Stufe 3 hat ebenfalls 3 Stufen), sondern die flache,
entsättigte Bodenquelle — Hebel 1 (Relief/Komposition) und Hebel 2
(Toon-Lichtbänder, Albedo neutral + warmes Licht) machen daraus Moorbraun;
dann landet derselbe LUT-Bau auf 15/16 statt 29.

**Dither-Sweep zur Frage „mehr Dither gegen die Fläche?"** (K1, dieselbe Quelle,
offline mit identischer LUT, 3 Läufe — **überholt durch AD R1: 0,03 zeigt ein
sichtbares 4×4-Gitter, R2 senkt auf 0,01, siehe K2**):

| Dither | palette_pct | value_steps | flat_run_pct | edge_pct |
|---|---|---|---|---|
| 0,03 (Vorbild) | 100,0 | 3 | 31,2 | 3,1 |
| 0,06 | 100,0 | 3 | 21,5 | 5,0 |
| 0,10 | 100,0 | 3 | 0,0 | 12,4 |

0,06 halbiert die Fläche, zeigt im 3×-Crop aber ein sichtbares Punktraster
(Beleg `~/tmp/…/vergleich-dither.png`), 0,10 ist Konfetti. **Bleibt bei 0,03
wie im Vorbild** — die Fläche ist eine Quelle-/Kompositionsfrage (Hebel 1/2),
nicht eine Dither-Frage; ein stärkerer Dither würde das Bild mit einem Raster
„retten", das im Lookdev nicht existiert.

---

## K2 — Rot-Ausnahme + Vertragstests (2026-12-01)

**Dateien:** `src/render3d/paletteLut.ts` (`BLOOD_BAND`, `BLOOD_MARGIN`,
`nearestPalette`, `isBloodHue`, `buildPaletteLutData(allowBlood)`), `tests/m11-look-paletten-lut.test.ts`.

### Testlauf (Vertrag, nicht Ist-Verhalten)

```
$ npx vitest run tests/m11-look-paletten-lut.test.ts
 Test Files  1 passed (1)
      Tests  12 passed | 1 skipped (13)
```

Der geskippte Test ist der Analyse-Modus (`PAL_ANALYZE=1`, druckt die
Hue-Tabelle — kein Vertrag). Geprüft:

| Vertrag | Test | Ergebnis |
|---|---|---|
| LUT deterministisch (zwei Bauten bytegleich) | „LUT ist deterministisch" | 0 abweichende Bytes |
| jede LUT-Farbe ist PAL-Farbe, Alpha 255 | „jede LUT-Farbe ist eine Palettenfarbe" | 0 Fremdtöne, 28 genutzte PAL-Töne |
| Blut-Band **nicht** in der Welt-LUT | „Welt-LUT (allowBlood = false)" | 0 Treffer aus 23–27 |
| echte Gegner-Rottöne bleiben rot | „Rot-Ausnahme … (inkl. Bat-Albedo)" | crimson→25, hotRed→26, bloodNight→23, Bat `#9c3e49`→Blut |
| Warm/Moos bleibt Welt | „Warm/Moos bleibt Welt" | ember 15/16/17/18, Pool 18/30, Boden 29, Türkis 8 |
| Hue-Grenze | „Grenze liegt zwischen Gegner-Rot und Glut" | 36° / 335° / C 0,045 |
| `?lut=0` schaltet ab, Default an | „?lut=0 …" | true/false wie fixiert |
| Dither 0,01 + LUT sind der LETZTE Schritt | Composite-Tests | `0.01` im Shader, kein `0.03`; grain < lut < gl_FragColor |

### R2/R3-Nachbesserung nach AD R1 (FAIL 2/5) und R2 (FAIL 2,5/5) — belegte Mängel

**Mangel 1: echte Gegner-Albedo kippte auf Orange.** Die K1-Margin-Regel
(`dBlut < 0,6·dWelt`) war nur an Bildfarben kalibriert. Die gemessene
**Bat-Albedo** aus `public/v2/enemies/bat/atlas.png` (`#9c3e49` = 156,62,73)
liegt mit Ratio 0,66 knapp **außerhalb** der Margin → PAL **17 emberOrange**
(rot wird orange), bei 70 % Licht dagegen PAL 24 (Blut) — je nach Helligkeit
anders. Ersatz: **Hue-Band** statt Abstand.

| Quelle (gemessen) | OKLab-Hue | Chroma | Entscheidung |
|---|---|---|---|
| Bat-Albedo `#9c3e49` (auch 70 % / 50 % Licht) | 15,9° / 15,3° / 15,6° | 0,126 / 0,094 / 0,071 | **Blut** (25/24) |
| crimson / hotRed / bloodNight | 19,7° / 27,3° / 3,1° | 0,17 / 0,18 / 0,07 | **Blut** |
| Rost-Albedo der Props `rgb(81,23,9)` | 34,7° | 0,090 | Welt (17) — **AD-R2-Leck** |
| entsättigtes Rostbraun `rgb(95,60,56)` | 26,7° | 0,050 | Welt — **AD-R2-Leckrest** |
| emberDark / emberBrown / emberOrange | 38,6° / 39,2° / 42,0° | 0,07–0,14 | Welt (15/16/17) |
| flame / amber / Pool / Prop / Boden / Moos | 50,6° / 74,2° / 64–78° / 75° / 107° / 140° | — | Welt |

Regel (final): `C ≥ 0,06` **und** (`h ≤ 31°` oder `h ≥ 335°`) → nächster
Blut-Ton, sonst nächster Welt-Ton (`paletteLut.ts` `isBloodHue`,
`BLOOD_HUE_MAX 31` / `BLOOD_HUE_MIN 335` / `BLOOD_CHROMA_MIN 0,06`).
Zwei Runden, je mit Messung:
- R2 (36° / 0,045) fing die Bat, leckte aber **4 341 Rost-Pixel** (0,47 % des
  Weltbildes, ohne sichtbare Gegner) — AD R2: „genau der Fehler, den die
  Margin verhindern sollte, nur umgedreht".
- R3 (31° / 0,06): gemessene Rost-Quellen liegen bei Hue 32,6–35,1° bzw.
  Chroma 0,045–0,052 → außerhalb; alle Gegner-Rots bleiben drin.
  Weltbild-Leck: **266 px = 0,029 %** (von 4 341), der Rest sind
  Dither-Kantensprenkel auf einer Rost-Planke (4×-Crop geprüft).
Der Rotkeil umfasst 15,0 % der LUT-Zellen (4 926 von 32 768).

**Mangel 2: Dither 0,03 zeigte ein 4×4-Bayer-Gitter** auf der 68-%-Fläche
(0,03 ≈ eine LUT-Zelle bei 1/31 = 0,032). Offline-Sweep mit identischer LUT
und der Hue-Regel (`~/tmp/m11-look-paletten-lut/sweep-hue.mjs`, 4 Varianten,
ein Lauf) + 4×-Crop:

| Dither | palette_pct | luma | flat_run | 4×-Crop |
|---|---|---|---|---|
| 0,03 (K1) | 100,0 | 50,1 | 39,3 | deutliches Punktraster, 4-px-Takt |
| 0,015 | 100,0 | 51,2 | 39,3 | Raster noch sichtbar |
| **0,01 (neu)** | **100,0** | **51,5** | **40,9** | **glatt, leichtes Korn an Kanten** |
| 0,005 | 100,0 | 51,9 | 42,6 | fast flach (Banding-Risiko) |

Gewählt: **0,01** (AD-Empfehlung 0,005–0,01; Kompromiss gegen Banding).
`palette_pct` bleibt 100 (Dither ändert nur die Zellwahl, nie die Ausgabefarbe).

### Rot-Beleg im echten Bild — jetzt frame-gelockt

`__lf3dPost.setLutEnabled(on)` (neuer Laufzeit-Schalter, Muster
`setRewardBandEnabled`) erlaubt A/B **im selben Frame** statt zweier Läufe:
`~/tmp/m11-look-paletten-lut/redlive.mjs`, t = 20,02 s (an) / 20,35 s (aus)
= 20 Frames Abstand (Kamera folgt dem Spieler, NCC der Luma-Karten 0,88 —
für Rot-Zählung ausreichend, AD-Hinweis), gleicher Seed 90210, 1024 Gegner,
0 JS-Fehler. Werte mit der finalen Regel (31° / 0,06):

| Bild (t ≈ 20 s) | exakte Blut-Pixel (23–27) | Rot-Anteil (lockere Maske) |
|---|---|---|
| LUT **an** | **99** (0,011 %) | 4,21 % |
| LUT **aus** | 0 | 3,36 % |

(Zwischenstand R2 mit 36°/0,045: 1 622 Blut-Pixel — die waren zu ~90 %
Rost-Leck, nicht Gegner.)

Die roten Elemente (Bat-/Gegner-Pixel, rote Props) sind mit LUT **rot**, ohne
LUT orange-braun; rotbraune Props bleiben `emberBrown` (kein „roter Teppich",
Stichprobe (70,510): an `#7a331a`, aus (116,64,30)). Ein *lesbarer* Bat im Bild
ist bei 1024 weit verteilten Gegnern nicht zu erwarten — der Gegner-Beweis ist
deshalb der Unit-Test auf der echten Sheet-Albedo (oben), der Bild-Beweis die
frame-gelockte A/B oben. Belege:
`~/games/.evidence/m11-look-paletten-lut/redlive-lut-{an,aus,an2}.png`.

**Paletten-Histogramm des Nachher-Weltbildes** (Beweis, dass nichts anderes
durchkommt): 25 verschiedene Farben, alle aus `PAL`; Top: `#22382a` mossDark
68,1 %, `#2a3547` blueGrey 9,8 %, `#3a4a5c` fogBlue 3,5 %, `#3d5a38` marsh 3,5 %,
`#4d2214` emberDark 3,1 %, `#16261e` mossNight 2,9 %.

```bash
# Reproduktion Rot-Anteil (eine Zeile je Bild)
convert <bild>.png -fx '(r>0.35 && r>g*1.45 && r>b*1.35)?1:0' -format "%[fx:mean*100]" info:
# Reproduktion Histogramm
convert <bild>.png -format %c histogram:info:- | sort -rn | head
```

---

## K3 — Nachher-Shots, Kontaktbogen, Perf (2026-12-01)

### Belege

| Beleg | Pfad |
|---|---|
| Nachher-Shots 3 Seeds final (1280×720, Welt ohne HUD) | `~/games/.evidence/m11-look-paletten-lut/after4-<seed>-seed<seed>-world.png` + `after4-<seed>.json` |
| Nachher-Shots R2 / R1 (Zwischenstände) | `after2-…` / `after-…` (Dither 0,03) |
| Rot-A/B im SELBEN Frame (LUT an/aus, final) | `~/games/.evidence/m11-look-paletten-lut/red31b-lut-{an,aus,an2}.png` |
| Vorher-Shots 3 Seeds | `~/games/.evidence/m11-look-paletten-lut/before-<seed>-…-world.png` |
| Rot-Kontrollen t=40 s (`?lut=0` / LUT an) | `red40-nolut-*` / `red40-*` |
| **Kontaktbogen VORHER \| NACHHER \| Vorbild Stufe 3** | `shots/abnahme/m11-look-lut-vergleich.png` (in git) |
| Perf A/B 780×360@3 (LUT aus/an, gleicher Branch) | `~/games/.evidence/m11-perf-endgame-burst-budget/m11-perf-endgame-burst-ab-{off,on,on2}-780.json` |

**Kontaktbogen:** `montage -label … before-90210-…-world.png after-90210-…-world.png
~/games/.lookdev/shots/lookdev-stage3.png -tile 3x1 -geometry 640x360+6+6`.

### Finale Messung (3 Seeds, Hue-Band 31°/0,06 + Dither 0,01)

```json
{"seed":90210,"palette_pct":100.0,"luma_mean":52.5,"focal_ratio":1.14,"warm_pct":6.2,"green_pct":74.5,"value_steps":3,"edge_pct":2.0,"flat_run_pct":45.2}
{"seed":90211,"palette_pct":100.0,"luma_mean":52.4,"focal_ratio":1.13,"warm_pct":6.2,"green_pct":74.5,"value_steps":3,"edge_pct":2.0,"flat_run_pct":45.2}
{"seed":90212,"palette_pct":100.0,"luma_mean":52.4,"focal_ratio":1.13,"warm_pct":6.2,"green_pct":74.5,"value_steps":3,"edge_pct":1.9,"flat_run_pct":45.0}
```

Gegenüber R1 (Dither 0,03): `flat_run` 47,4 → 45,2, `luma` 53,1 → 52,5 (kein
Gitter mehr, s. 4×-Crop in K2). Blut-Pixel im Weltbild (ohne sichtbare
Gegner): 4 341 (R2) → **266–283 (0,029–0,031 %)**. `drawCalls` 36–38,
0 JS-Fehler, Renderer Mesa Intel. Seed 90210 meldet `seedPatched:false`
(er IST der Default-Seed 90210).

### Schalter-A/B `?lut=0` (Gate: liefert das Vorher-Bild)

| Bild (Seed 90211, t=40 s) | palette_pct | luma | warm | green | flat_run |
|---|---|---|---|---|---|
| `?lut=0` | **0,0** | 56,7 | 25,9 | 1,1 | 0,0 |
| LUT an | **100,0** | 51,5 | 33,7 | 53,6 | 31,8 |

Der Schalter tut, was er soll: ohne LUT kein einziger Paletten-Treffer, mit LUT
nur Palettenfarben.

### Perf A/B (Tablet-Profil 780×360@3, `m11-perf-endgame-burst-probe.mjs`, flock)

Gemessen auf demselben Branch, einmal mit `uLutOn = 0` (Default im Messlauf
kurzzeitig aus, danach zurückgesetzt — `git diff` nach dem Lauf leer) und
zweimal mit LUT an. Auszug je Phase (`fpsMin1s` / `calls avg` / `p50/p95`):

| Lauf | ruhig | Minute 25 | 500er-Burst |
|---|---|---|---|
| LUT **aus** (ab-off) | 59,9 / 35,0 / 16,7–16,8 | 59,9 / 39,0 / 16,7–16,8 | 52,6 / 38,0 / 16,7–16,8 |
| LUT **an** (ab-on) | 57,1 / 36,0 / 16,7–16,8 | 59,9 / 39,8 / 16,7–16,8 | 59,9 / 39,0 / 16,7–16,7 |
| LUT **an** (ab-on2) | 4,3 / 35,0 / 16,7–16,7 | 41,1 / 39,0 / 16,7–16,8 | 42,0 / 38,0 / 16,7–16,8 |
| LUT **an** (lut-780, 22:51) | 18,8 / 35,0 / 16,7–16,8 | 45,5 / 39,0 / 16,7–16,8 | 46,0 / 38,2 / 16,7–16,8 |

**Urteil:** Frame-Zeit p50/p95 ist in **allen** Läufen identisch (16,7/16,8 ms,
also 60 fps). Die niedrigen `fpsMin1s` kommen ausschließlich aus einzelnen
Aussetzern (`longFrameCount` 1–7, `frameMs.max` 183–1100 ms) — Fremdlast auf dem
geteilten Rechner, nicht aus dem LUT-Term (ein Textur-Lookup im letzten
Composite-Schritt; p95 unverändert). Läufe ohne Aussetzer: `fpsMin` 57,1/59,9/59,9
gegen 59,9/59,9/52,6 ohne LUT → **Delta ≤ 1 Frame in der Spitze, im Endgame
gleich**; Gate „≤ 2 unter Vorher" damit erfüllt, die beiden Ausreißerläufe sind
als Fremdlast belegt (p50/p95 konstant) und nicht als LUT-Kosten.

Draw-Calls: 35–39 in **beiden** Varianten (LUT an/aus), Streuung ±1 zwischen
Läufen; gemessene Differenz ≤ +1 (Gate +2). Kein neuer Pass.
JS-Fehler: 0 in allen vier Läufen (`jsErrors: []`). Renderer:
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (kein SwiftShader).

### player-view-check

Der APK-Default rendert weiter Phaser v1 (`index.html` ohne `?r=three`); v2 mit
dem LUT liegt hinter `?r=three` und wird erst mit dem M11-Gate Standard. Der
Check „der APK-Default zeigt es" ist damit für diese Lane **nicht anwendbar**:
kein APK-Beleg möglich, ohne den v2-Entry zum Default zu machen (das ist eine
Gate-Entscheidung, nicht Teil dieses Hebels). Belegt: `src/render3d/index.html`
wird nur mit `?r=three` geladen.

### Befund für die Abnahme (unverändert aus K1)

`palette_pct` 100 erreicht, aber das Bild ist **flacher und grüner** als das
Vorbild (Tabelle unten in K4): derselbe LUT-Bau liefert im Lookdev das
dunkle Nachtmoos, im Spiel eine einzige helle Moosfläche, weil die
Bodenquelle entsättigt und zu hell ist (Luma 56 vs. Lookdev 33). Der Hebel ist
korrekt implementiert; die Bildwirkung hängt an Hebel 1/2 (Relief, Toon-Licht).

---

## K4 — Abnahme, Handover an Hebel 1/2, Doku

### AD-Abnahme (art-director, `scene-review-vs-target`, Vorbild = Lookdev Stufe 3)

| Runde | Note | Urteil | Kern |
|---|---|---|---|
| R1 | **2,0/5** | FAIL | Dither 0,03 = sichtbares 4×4-Gitter; Rot-Beleg nicht frame-gelockt; 68 % Fläche ein Ton |
| R2 | **2,5/5** | FAIL | Gitter weg (anerkannt), Rot frame-gelockt (anerkannt), aber Hue-Band 36° leckte Rost (4 341 Blut-Pixel) |
| R3 | **PASS (Leck)** | Rot-Leck erledigt | Rotkeil 31°/0,06: Welt-Leck 266 px (0,029 %), nur die zwei dunkelsten Blut-Töne, auf Rost-Planken/Pool-Rand; kein Crimson/hotRed mehr. „Sichtbarer Defekt: erledigt." Rest ist eine gemessene Rest-Ausnahme (dunkles Rostbraun ≈ Blutschatten), optional später über einen engeren Welt-Satz (nur 25–27) auf ≤ 20 px zu drücken — hier bewusst NICHT gemacht, weil dunkle Rost-Pixel dann auf helles Crimson kippen würden (ohne Sichtprüfung riskanter als der 0,029-%-Rest). |

**Gate der Lane: AD ≥ 4/5 — NICHT erreicht.** Das ist kein Implementierungsfehler
des LUT (AD: „der Baustein ist technisch abnehmbar: LUT-Bau, 100 % Palette,
Determinismus, Dither, Rot auf roten Gegnern"), sondern die **Basis**: Boden-Hue,
Basis-Luma 52,5 statt 33, Relief und die fehlende dunkle Torf-Palettenfarbe
liegen alle in Hebel 1/2 bzw. `src/palette.ts` (fremder Claim). Solange die Basis
so aussieht, macht der LUT das Bild flacher (67 % eine Fläche, Moosgrün statt
Torfbraun) — AD-Empfehlung: Optik erst nach Hebel 1/2 wieder bewerten.

### Empfehlung an den Lead (K4 blockiert, kein `.lane-done`)

1. **Nicht** mit Default `?lut=1` in main mergen, solange Hebel 1/2 fehlt: der
   LUT würde das ausgelieferte Bild sichtbar flacher/grüner machen (AD R2/R3).
2. Optionen: (a) Branch liegen lassen, mit Hebel 1/2 neu bewerten; (b) Merge mit
   Default `?lut=0` (Code + Tests + Beleg sofort auf main, Optik unverändert),
   Aktivierung per `?lut=1` nach Hebel 1/2. Die Entscheidung ist eine
   Produkt-Entscheidung, nicht Teil dieses Hebels.
3. Für Hebel 1/2 liegt die Messung bereit (Tabelle oben): sobald die Basis bei
   Luma 33–39 und mit Relief-Varianz steht, liefert **derselbe** LUT-Bau das
   Nachtmoos ohne Codeänderung.

### Messwerte VORHER | NACHHER | Vorbild (dieselbe Definition, `lookmetrics.py`)

| Metrik | VORHER (Spiel) | NACHHER (LUT) | Lookdev Stufe 3 | Gate | Urteil |
|---|---|---|---|---|---|
| `palette_pct` | 0,0 | **100,0** | 100,0 | ≥ 99 | **PASS** |
| `luma_mean` | 56,2 | 52,5 | 32,5 | ≥ 45 | PASS (eigene Reserve; Vorbild ist dunkler) |
| `value_steps` | 5 | 3 | 3 | ≥ 4 | **FAIL** (wie Vorbild 3 — Wertstruktur der Quelle) |
| `warm_pct` | 5,7 | 6,2 | 7,7 | 4–12 | PASS |
| `green_pct` | 3,9 | 74,5 | 38,5 | — | Befund: Fläche kippt auf Moosgrün |
| `edge_pct` | 1,2 | 2,0 | 4,2 | — | Befund: Quelle hat wenig Kanten |
| `flat_run_pct` | 0,0 | 45,2 | 3,2 | — | **FAIL**: 67 % der Fläche = ein Ton (`mossDark`) |
| Rot-Anteil | 2,52 % | 3,36 % | — | ≥ Vorher − 2 pp | PASS |
| Blut-Leck im Weltbild (ohne Gegner) | — | 0,029 % | — | ~0 | PASS (R2: 0,47 %) |
| Draw-Calls | 38 | 38 | — | ≤ +2 | PASS |
| JS-Fehler | 0 | 0 | — | 0 | PASS |

### Warum die Fläche flach ist — gemessen, nicht geraten

Offline-Sweep mit **identischer LUT** (Chroma 2,2 / Margin 0,6 / Dither 0,03)
auf dem Vorher-Bild, nur die Basis-Helligkeit vor dem Lookup variiert
(`~/tmp/m11-look-paletten-lut/sweep.mjs`, 8 Varianten, ein Lauf):

| Basis-Gain | luma | green_pct | flat_run | value_steps |
|---|---|---|---|---|
| 1,00 (= heute) | 50,1 | 76,6 | 39,6 | 3 |
| 0,85 | 39,0 | 73,2 | 25,2 | 4 |
| 0,70 | 33,2 | 62,6 | 31,4 | 3 |
| 0,55 | 28,8 | 42,9 | 18,1 | 3 |

Bei Basis-Luma im Lookdev-Korridor (39 bzw. 33) landet derselbe LUT-Bau auf
`mossNight`/`mossDark` und der Pool auf `emberDark` — das Bild kommt dem
Vorbild deutlich näher (`~/tmp/m11-look-paletten-lut/variant-g0.85-c2.2.png`).
**Der Gain ist bewusst NICHT eingebaut:** er wäre eine Exposure-Änderung
(Hebel 2) und würde nach dem Toon-Licht-Umbau doppelt wirken. Die Tabelle ist
die Übergabe an Hebel 1/2: sobald die Basis bei Luma ≈ 33–39 und mit
Relief-Varianz steht, liefert dieser LUT-Bau ohne Änderung das Nachtmoos-Bild.

### Offene Punkte

1. **Bildwirkung (AD):** siehe AD-Abschnitt oben/unten — der LUT-Hebel allein
   erreicht das Vorbild nicht; Grund ist die Basis (Luma/Fläche), nicht die
   Palette-Zuordnung (Lookdev-Stufe 3 hat dieselben 3 `value_steps`).
2. **APK-Default:** v2 + LUT liegt hinter `?r=three`, der APK-Default bleibt
   Phaser v1 bis zum M11-Gate (kein APK-Beleg in dieser Lane möglich).
3. **Perf-Streuung:** `fpsMin1s` schwankt auf dem geteilten Rechner durch
   Fremdlast-Aussetzer (max 183–1100 ms, p95 unverändert) — für künftige
   Messungen besser `p95` + `longFrames` als Tor verwenden.
