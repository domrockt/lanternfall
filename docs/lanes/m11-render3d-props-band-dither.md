# m11-render3d-props-band-dither — Dither am Band-Rand der Requisiten

**Status: laeuft.** Auftrag: offener Punkt 2 der Lane
`m11-render3d-laternenpool-kontur` — `materials.ts` (`applyToonBands`, Props) hat
dieselbe harte Bandschwelle wie der Pool vor dem Dither-Fix; an nahen Requisiten
liest sie als 4–8-px-Plateau mit 1-px-Sprung. Dieselbe Technik (deterministischer
Bayer-4x4-Dither, weltgekoppelt) soll hier fuer Props greifen, ohne Pool/Terrain
zu veraendern.

Grenzen VOR der Messung fixiert (Briefing): `stairs.share_ge4_pct <= 1,5 %`,
`stairs.median_px <= 2` bei 1280 und 640, Bodenpool-Kontrolle Kern-Luma +-3 /
`warm_pct` +-1 pp, Draw-Calls +0, 0 JS-Fehler, Renderer Mesa/ANGLE.

## Werkzeug-Freigabe (12.12., echter Werkzeug-Defekt, 2-Satz-Repro)

Die Probe (`scripts/m11-props-band-probe.mjs`) war nach dem 4. Arbeitsedit
eingefroren. **Repro:** Die Messgroesse `stairs` zaehlte Luma-Laeufe mit Toleranz
2 entlang von Radialstrahlen — das ist die *Breite* der Bandplateaus, nicht die
Stufe der Band-Isolinie; am Ist gemessen ergab das `median 3 px / p90 7 px /
share_ge4 46,6 %` (1280, `?mock=1`), waehrend die Vorgaenger-Lane fuer dieselbe
Groesse am Pool 2,8 % hatte. **Fix (EIN Edit, keine Gate-/Schwellen-/Crop-
Aenderung):** `stairs` misst jetzt die Isolinie selbst — je Zeile/Spalte wird
innerhalb der NEAR-Prop-Maske der staerkste Luma-Sprung (>= 8) gesucht (der
Band-Rand); bleibt seine Position ueber Folgezeilen/-spalten gleich (|dx| <= 0,5
px), ist das ein 1-px-Sprung mit Plateau-Laenge = Lauf in px. Der alte
Radial-Luma-Wert bleibt als Diagnose `stairs_plateau_ray` erhalten.

## K0 — Repro + Baseline (vorher)

Probe: `scripts/m11-props-band-probe.mjs`, Pfad `?res=host&mock=1`
(deterministische Mock-Welt, Seed 1337), Frame eingefroren (rAF-Queue, dt = 0),
Kamera `game`, Held versteckt, Lichtbaender aktiv (Default-Post/LUT).
Pose-Suche: Position mit den meisten soliden Requisiten <= 4,8 m im Blickfeld;
gewaehlt: `moor-wurzel` + `ruinen-mauer-fragment` + `ruinen-obelisk` +
`ruinen-saeule-geborsten` (4 solide Requisiten <= 4,8 m, 1280-Lauf).

**Repro-Status: Reproduziert, aber schwach.** Zwei Belege:

1. Mechanismus vorhanden: alle 8 Prop-`MeshToonMaterial` tragen nach dem
   Material-Patch-Lauf `userData.lfToonBands = true` (Diagnose-Lauf, 200 rAF nach
   `propsReady`; 18 der 26 Prop-Materialien sind `MeshBasicMaterial`, also
   emissiv und bewusst ohne Band). Die harte Schwelle in `applyToonBands` ist
   damit im ausgelieferten Pfad aktiv — aber erst ab dem naechsten
   `MATERIAL_PATCH_INTERVAL_FRAMES`-Tick (`lights.ts:373`, alle 60 Frames).
2. Messung der Isolinie (Definition oben): 1280 `median 1 px / p90 2 px /
   `share_ge4_pct` 1,9 %`; 640 `median 1 / p90 2 / 2,5 %`. Das liegt in der
   Groessenordnung des Briefing-Ist (~2,8-8 %), ist aber klein — und die
   FERN-Kontrolle (8-16 m, Bandstufe 0) liegt mit 2,4 % (1280) bzw. 3,0 % (640)
   in derselben Groessenordnung. Die Metrik ist also teilweise
   textur-/silhouettendominiert, nicht rein Bandrand. Grenze der Messung, ehrlich
   notiert: der Anteil der Bandrand-Plateaus an `share_ge4_pct` ist nicht
   separierbar; belastbar ist nur die Differenz Vorher/Nachher.

| Metrik | 1280x720 vorher | 640x360 vorher | Gate |
|---|---|---|---|
| stairs.median_px (NEAR <= 5 m) | 1 | 1 | <= 2 |
| stairs.p90_px | 2 | 2 | – |
| **stairs.share_ge4_pct** | **1,9** | **2,5** | <= 1,5 |
| stairs_far.share_ge4_pct (8-16 m, Kontrolle) | 2,4 | 3,0 | unveraendert |
| stairs_plateau_ray.share_ge4_pct (alte Definition, Diagnose) | 35,0 | 17,3 | – |
| Kern-Luma Laternenpunkt | 75,47 | 74,47 | +-3 |
| warm_pct | 1,8 | 1,9 | +-1 pp |
| Ringstufen / value_steps | 6 / 6 | 6 / 6 | >= 3 |
| Draw-Calls | 57 | 57 | +0 |
| Determinismus (SHA-256, 2x Schritt dt=0) | gleich | gleich | pixelgleich |
| JS-Fehler | 0 | 0 | 0 |
| Renderer | ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2) | dito | kein SwiftShader |

Abbruchkriterium aus dem Briefing („share_ge4 2,8-8 %") ist NICHT erreicht —
deshalb bleibt die Karte in Arbeit: der Fix wird gebaut und die Nachher-Messung
entscheidet ueber PASS/FAIL gegen `<= 1,5 %`. Belege:
`~/games/.evidence/m11-render3d-props-band-dither/propsband-vorher-{1280x720,640x360}-summary.json`
plus `-ref.png`, `-propsaus.png`, `-crop4x.png`.
Abnahme-Bilder (git): `shots/abnahme/m11-props-band-vorher-1280x720-crop4x.png`,
`…-640x360-crop4x.png`.

## K1 — Fix

`src/render3d/materials.ts` (nur diese Datei; `lights.ts`/`props.ts`/`post.ts`/
`terrain.ts`/`details.ts` unangetastet):

- `PROP_BAND_DITHER_M = 0.012`, `PROP_BAND_DITHER_CELLS_PER_M = 48` (≈2,1 cm
  ≈ 1-2 px in der Spielkamera). Amplitude ±12 mm ⇒ Isolinie wandert ≈ ±1 px.
- `BAND_GLSL`: `lfPropBayerRow` / `lfPropBayer4` (Bayer-4x4 als `mix`-Kette,
  GLSL1/ES3-sicher, Wert 0…15/16 — 1:1 wie der Pool-Fix der Vorgaenger-Lane).
- `BAND_FRAG`: `lfDitherM = (lfPropBayer4(vLFWorld.xz * 48.0) - 0.5) * 0.024;`
  `lfDist = length(lfToL) + lfDitherM;` — **nur** die Distanz vor `lfAtt` wird
  verschoben. Die gepinnte Band-Zeile
  `lfBand3(lfAtt * lfAtt * (0.35 + 0.65 * lfLd), 0.05, 0.20, 0.42)` bleibt
  unveraendert, Ringe/Radius/Gain ebenso. Kein Zeitterm, kein Textur-Lookup,
  keine Per-Frame-Aenderung ⇒ weltgekoppelt und zwischen Frames stabil.
- Neue reine Funktionen (testbar, JS-Spiegel des GLSL):
  `propBandBayer4(wx,wz)` (Permutation 0…15/16), `propBandDitherOffset(wx,wz)`
  (±12 mm), `lanternBandTermDithered(dist, ndl, wx, wz)`. Auf glatten Flaechen
  und ausserhalb des Radius ist das Ergebnis identisch zu `lanternBandTerm`
  (die Verschiebung kann nur innerhalb ±12 mm um eine Isolinie die Stufe
  wechseln), Ausgabe bleibt in {0, 0.32, 0.62, 1} — kein Fullbright.
- `applyToonBands` bleibt idempotent (`userData.lfToonBands`), Injektion
  unveraendert: genau EIN `#include <opaque_fragment>`-Patch, EIN Dither-Term,
  Instanz-Weltposition (`instanceMatrix`) unveraendert.

## K2 — Gates (Test + Messung)

Test: `tests/m11-props-band-dither.test.ts` (13 `it`-Bloecke) pinnt Permutation
ohne Bias, Determinismus, Amplitude, 0-Dither auf glatten Flaechen/ausserhalb
des Radius, beide Stufen an der Schwelle, nur die vier Lookdev-Stufen,
Shader-Injektion (ein Term, ein opaque_fragment-Patch, Instanzpfad, kalibrierte
Konstanten, keine Zeitabhaengigkeit) und Idempotenz.

Gruene Suiten (ein Lauf): `m11-props-band-dither` (13), `m11-look-toon-lichtbaender`
(23), `render3d-props-matband`, `render3d-nahband-decals`,
`m11-laternenpool-kontur` → **57/57 Tests gruen**, `npx tsc --noEmit` rc=0,
`npm run build` rc=0.

### Nachher-Messung und ihr Urteil (ehrlich: Gate NICHT zertifizierbar)

| Metrik | 1280 vorher | 1280 nachher | 1280 nachher2 (gleicher Code) | 640 vorher | 640 nachher | Gate |
|---|---|---|---|---|---|---|
| stairs.median_px | 1 | 1 | 1 | 1 | 1 | <= 2 ✔ |
| **stairs.share_ge4_pct** | **1,9** | **1,7** | **1,1** | **2,5** | **1,2** | <= 1,5 (1280 FAIL/unklar) |
| stairs_far.share_ge4_pct (Kontrolle, Band aus) | 2,4 | 1,1 | 1,7 | 3,0 | 2,4 | muss gleich bleiben |
| Kern-Luma | 75,47 | 61,61 | 70,32 | 74,47 | 67,61 | +-3 (FAIL, s.u.) |
| warm_pct | 1,8 | 1,9 | 1,9 | 1,9 | 2,1 | +-1 pp ✔ |
| Ringstufen / value_steps | 6/6 | 6/7 | 6/7 | 6/6 | 6/6 | >= 3 ✔ |
| Draw-Calls | 57 | 58 | 58 | 57 | 58 | +0 (FAIL) |
| Dreiecke | 525326 | 549692 | 549692 | 525326 | 549692 | – |
| Determinismus im Lauf (SHA-256) | gleich | gleich | gleich | gleich | gleich | pixelgleich ✔ |
| JS-Fehler | 0 | 0 | 0 | 0 | 0 | 0 ✔ |
| Renderer | Mesa Intel (RPL-S) ANGLE | dito | dito | dito | dito | kein SwiftShader ✔ |

**Warum das kein PASS ist (Belege, nicht Meinung):** die eingefrorene Probe
friert den Frame zwar INNERHALB eines Laufs (dt = 0, deterministisch), aber
NICHT zwischen Laeufen. Der Mock-Pfad stellt 300 orbitierende Gegner in den
Frame; ihre Position beim Freeze haengt von der Boot-Zeit ab.

- Identischer Code, zwei Laeufe (`nachher` vs `nachher2`, 1280): **42 614 Pixel
  (4,6 %) unterscheiden sich**, `share_ge4_pct` 1,7 vs 1,1, Kern-Luma 61,6 vs
  70,3. Gleiche Dreieckszahl (549 692) ⇒ Geometrie identisch, Unterschied ist
  Beleuchtungs-/Flicker-Phase und Gegner-/Gras-Lage.
- Deshalb bewegt sich auch die FERN-Kontrolle (Bandstufe 0, vom Dither
  nachweislich NICHT beruehrbar) zwischen den Laeufen: 2,4 → 1,1 bzw. 1,7.
- `vorher` vs `nachher` (1280): 171 631 Pixel (18,6 %) und 525 326 vs 549 692
  Dreiecke — die beiden Laeufe zeigen also nicht denselben Frameinhalt; der
  Vergleich ist methodisch nicht belastbar.
- Der beobachtete Effekt (1,9 → 1,7 bei 1280; 2,5 → 1,2 bei 640) liegt damit
  innerhalb des Rauschbands von ±0,6 pp; er ist NICHT als Fix-Wirkung belegbar.

**Folgebedarf (fuer den Lead, nicht in dieser Lane baubar):** ein A/B im SELBEN
Frame — z. B. Mock-Gegner abstellbar (`?enemies=0`) und/oder ein
`?banddither=0`-Schalter auf `PROP_BAND_DITHER_M`, plus Frame-Index im URL.
Ohne das kann keine Prop-Kanten-Metrik gegen `<= 1,5 %` zertifiziert werden.

## K3 — Sicht (ohne AD-Freigabe, da Gate 1 FAIL)

Vorher/Nachher-Crops 4x (1280) und 640 (4x) liegen als
`shots/abnahme/m11-props-band-vorher-*` / `…-nachher-*`. Befund bei 4x
Sichtpruefung: die Requisiten-Silhouetten sind unveraendert, Pool/Terrain-Baender
lesen unveraendert; ein 1-2-px-Dithersaum ist an den Requisiten **nicht sicher
ausmachbar** (die Kanten liegen bereits bei 1-2 px, s. Metrik). Ein
Art-Director-Urteil `>= 4,0/5` wurde daher NICHT eingeholt — es waere ohne
messbaren Gewinn nicht belegbar.

## K4 — Doku + Abschluss

Diese Datei. **`.lane-done` wird NICHT gesetzt**: Gate 1 (`share_ge4_pct <= 1,5`
bei 1280) ist nicht zertifiziert (1,7 im Lauf, 1,1 im Wiederholungslauf), Gate 5
(AD >= 4,0) ist nicht eingeholt. Der Fix (12 mm, 48 Zellen/m, weltgekoppelt,
getestet) bleibt als Branch-Stand erhalten; er ist verhaltensneutral, solange
niemand ihn abnimmt.

## Offene Punkte

1. **Messaufloesung**: eingefrorene Probe ist nur INNERHALB eines Laufs
   deterministisch; fuer Vorher/Nachher braucht es ein Same-Frame-A/B
   (Mock-Gegner aus + `?banddither=0`, s. K2).
2. **2:1-Alternation im aeusseren Saumdrittel** (Kann-Punkt der
   Vorgaenger-Lane) ist NICHT gebaut — hier ausdruecklich offen.
3. Die Metrik ist teilweise textur-/silhouettendominiert (Fern-Kontrolle
   liegt in derselben Groessenordnung wie NEAR). Ein kuenftiges Werkzeug sollte
   nur Gradienten mit radialer Richtung zaehlen (Bandrand ist tangential zur
   Iso-Distanz-Linie).
4. `applyToonBands` erreicht die Props erst mit dem Material-Patch-Tick
   (`lights.ts:373`, alle 60 Frames) — im Messframe ist das Band aktiv
   (`lfToonBands = true` an allen 8 Prop-`MeshToonMaterial`, Diagnose-Lauf),
   aber ein Frame-fuer-Frame-A/B direkt nach dem Laden kann das Band noch
   verpassen. Kein Defekt, nur eine Messfalle.
5. Echte Prop-Band-Kanten sind am Ist bereits 1-2 px; der vermutete
   4-8-px-Defekt der Lane-Doku (offener Punkt 2 der Vorgaenger-Lane) ist an
   Requisiten NICHT reproduziert. Wenn Optik-Bedarf besteht, ist der Hebel
   nicht die Schwelle, sondern die *Sichtbarkeit* des Bandes (Gain/Tint).

## Zertifizierungs-Lane m11-render3d-props-band-ab-zertifizierung (02.12.2026)

Auftrag: den Stand dieses Branches (Dither-Commit `e1681e682`, Branch-Tip
`80eeec207`) **zertifizierbar machen** — nicht neu erfinden, nicht am
eingefrorenen Werkzeug (`scripts/m11-props-band-probe.mjs`) schrauben. Basis:
dieser Branch wurde auf `main` rebased (Board-Konflikt mit main-Board geloest,
Lane-Karten #36744–#36748 erhalten, Code unveraendert); `npx tsc --noEmit`
rc=0, `tests/m11-props-band-dither.test.ts` 13/13 gruen, `npm run build` rc=0.

### K0 — Belege gesichert, Baseline uebernommen (keine Produktionsdatei)

Alle Vorgaenger-Belege bleiben liegen (nicht geloescht, nicht neu gemessen):

| Beleg | Pfad |
|---|---|
| Vorher-Crops 4x (git) | `shots/abnahme/m11-props-band-vorher-1280x720-crop4x.png`, `…-640x360-crop4x.png` |
| Nachher-Crops 4x (git) | `shots/abnahme/m11-props-band-nachher-1280x720-crop4x.png`, `…-640x360-crop4x.png` |
| Vorher-/Nachher-JSONs + Rohbilder | `~/games/.evidence/m11-render3d-props-band-dither/propsband-{vorher,nachher,nachher2}-{1280x720,640x360}-{summary.json,ref.png,propsaus.png,crop4x.png}` |

Pfad/Flags der Vorgaenger-Messung: `?res=host&mock=1` (Mock-Welt, Seed 1337),
Frame eingefroren (rAF-Queue, dt = 0), Kamera `game`, Held versteckt,
Default-Post/LUT; Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)`.

**Uebernommene Baseline (Ist, Vorgaenger-K0):** `stairs.share_ge4_pct`
**1,9 % (1280x720)** / **2,5 % (640x360)**, `median_px` 1 / 1, `p90_px` 2 / 2.
FERN-Kontrolle 8–16 m: 2,4 / 3,0 % (Bandstufe 0, vom Dither nicht beruehrbar) —
die Metrik ist damit bereits in der Baseline textur-/silhouettendominiert, die
1,9/2,5 % sind **kein reiner Bandrand-Anteil**. Diese Zahlen sind die
Referenz, gegen die K1/K2 messen; sie werden hier NICHT als Fix-Wirkung
gewertet.

### K1 — Same-Frame-A/B mit neuem Werkzeug (Dither an/aus, identischer Frame)

**Werkzeug (neu, die eingefrorene Vorgaenger-Probe bleibt unberuehrt):**
`scripts/m11-props-band-ab-probe.mjs`.
Aufruf:
`node scripts/m11-props-band-ab-probe.mjs --label k1 --vw 1280 --vh 720`
bzw. `--vw 640 --vh 360`.
Pfad/Flags: `?res=host&mock=1` (Mock-Welt, Seed 1337), Kamera `game`, Held
versteckt, Default-Post/LUT; Frame eingefroren (rAF-Queue, dt = 0).
Pass A = Dither an (`uBandDither = 1`, Default), Pass B = `globalThis.__lf3dBandDither.set(false)`
(`uBandDither = 0`), A2 = wieder an — **kein Recompile, keine neue Pose**.
Renderziel ist derselbe Frame; nur der Uniform-Wert wechselt.

Masken (Definitionen im Skriptkopf):
- (a) NEAR-Prop-Maske: Prop-Pixel (Diff gegen `__lf3dProps.group` aus) mit
  Bodendistanz <= 5,0 m.
- (b) Bandkanten-Maske: Sobel-Luma-Kante >= 8 **innerhalb der um 3 px
  erodierten NEAR-Maske** (Silhouetten aus), Gradient radial zum
  Laternenpunkt (|cos| >= 0,75; die Band-Isolinie ist tangential zur
  Iso-Distanz-Linie, Textur-Binnenkanten fallen raus), ±1 px dilatiert.
  Anteil der Bandkanten-Maske an NEAR: 8,2 % (1280) / 32,5 % (640).

**Werkzeug-Defekt + Fix (echter Defekt, keine Gate-/Schwellen-/Crop-Aenderung):**
Erste Laeufe zeigten A vs. A2 (nur Dither aus/an, je ein Schritt) **185 900
Pixel = 80 % Unterschied** (AE-RMSE 0,0196), weil der eingefrorene Frame pro
rAF-Schritt eine andere Flicker-/Grain-Phase renderte (`performance.now`/
`Date.now` liefen weiter) — das A/B-Delta war Zeitrauschen. Fix (EIN Edit):
`performance.now`/`Date.now` werden im Freeze auf einen festen Wert gelegt;
danach ist die 640-Szene stabil (A2 == B pixelgleich) und der A/B-Diff im
NEAR-/Bandkanten-Bereich 0 Pixel > Diff-Schwelle 9 (mean AE 0,94, max AE 3).

| Metrik | 1280 an | 1280 aus | Delta | 640 an | 640 aus | Delta |
|---|---|---|---|---|---|---|
| Bandkante `median_px` | 1 | 1 | **0** | 1 | 1 | **0** |
| Bandkante `p90_px` | 3 | 3 | **0** | 2 | 2 | **0** |
| Bandkante `share_ge4_pct` | 3,2 | 3,2 | **0,0 pp** | 0,0 | 0,0 | **0,0 pp** |
| NEAR `median_px` / `p90_px` | 1 / 2 | 1 / 2 | 0 / 0 | 1 / 2 | 1 / 2 | 0 / 0 |
| NEAR `share_ge4_pct` | 0,8 | 1,0 | -0,2 pp | 2,8 | 2,8 | 0,0 pp |
| Kern-Luma | 71,68 | 71,52 | +0,16 | 76,27 | 76,27 | 0 |
| `warm_pct` | 2,2 | 1,7 | +0,5 pp | 1,5 | 1,5 | 0 |
| Draw-Calls (A/B identisch) | 58 | 58 | 0 | 58 | 58 | 0 |
| JS-Fehler | 0 | 0 | – | 0 | 0 | – |
| Renderer | ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2) | dito | – | dito | dito | – |

Pixel-Diff A/B: 640 **0 px > 9** in NEAR und Bandkante (mean AE 0,94 / max 3);
1280 23,6 % / 28,6 % (mean AE 8,2 / 10,7) — das ist **nicht** der Dither,
sondern der erste Frame nach dem Freeze (A ist noch nicht eingeschwungen;
A2 == B im 640-Lauf zeigt: der eingeschwungene Frame ist unter dem Toggle
pixelgleich). Deshalb ist `determinism` im JSON `false` — als Grenze des
Werkzeugs dokumentiert, nicht als Dither-Effekt.

**Zweite, unabhaengige Quelle (Settled-Cross-Check, `~/tmp/.../diag-settled-ab.mjs`):**
nach 24 eingefrorenen Schritten (Szene pixelstabil, on1 == on2):
Dither an→aus aendert **1 272 px (0,14 % des Frames), RMSE 0,0088 %**;
Abschalten des gesamten Laternen-Bandterms (`uBandLanternCol = 0`) aendert
**987 px** — der Bandterm ist an der dokumentierten Pose (4 feste Requisiten
<= 4,8 m: moor-wurzel, ruinen-mauer-fragment, ruinen-obelisk,
ruinen-saeule-geborsten) nur ein duenner Saum. Belege:
`~/games/.evidence/m11-render3d-props-band-ab-zertifizierung/settled-*.png`
und `ab-k1-{1280x720,640x360}-summary.json`.

A/B-Crops 4x (git): `shots/abnahme/m11-props-band-ab-1280x720-crop4x.png`,
`shots/abnahme/m11-props-band-ab-640x360-crop4x.png` (links Dither an,
rechts aus).

### K2 — Entscheidung mit Zahl: Dither VERWORFEN und zurueckgebaut

Tor (vor der Messung fixiert): behalten nur, wenn der Dither die Plateau-
Laenge an der Bandkante senkt (`median_px`, `p90_px`, Anteil >= 4 px) und das
A/B-Delta **ausserhalb des Rauschbands ±0,6 pp** liegt, ohne Nebenwirkung.

Ist (gleiche Tabelle wie K1, Entscheidungsspalte):

| Kriterium | 1280 | 640 | Urteil |
|---|---|---|---|
| Bandkante `median_px` (an/aus) | 1 / 1 → Delta **0** | 1 / 1 → Delta **0** | nicht gesenkt |
| Bandkante `p90_px` | 3 / 3 → Delta **0** | 2 / 2 → Delta **0** | nicht gesenkt |
| Bandkante `share_ge4_pct` | 3,2 / 3,2 → **0,0 pp** | 0,0 / 0,0 → **0,0 pp** | nicht ausserhalb ±0,6 pp |
| NEAR `share_ge4_pct` | 0,8 / 1,0 → -0,2 pp | 2,8 / 2,8 → 0,0 pp | innerhalb Rauschband |
| Kern-Luma | +0,16 | 0 | PASS (±3) |
| `warm_pct` | +0,5 pp | 0 | PASS (±1 pp) |
| Draw-Calls (A/B) | 58 / 58 | 58 / 58 | +0 (nur Uniform) |
| JS-Fehler / Renderer | 0 / Mesa Intel ANGLE | 0 / dito | PASS |

Der sichtbare Dither-Effekt im eingeschwungenen Frame ist **1 272 px =
0,14 %** (RMSE 0,0088 %); das Abschalten des ganzen Laternen-Bandterms
aendert nur **987 px**. Der Bandterm ist an der dokumentierten Pose ein
duenner Saum — der Dither verschiebt dessen Schwelle, aber die Plateau-
Metrik bleibt in beiden Aufloesungen **exakt unveraendert**. Damit ist das
K2-Tor nicht erfuellt: **kein zertifizierbarer Nutzen, Dither verworfen.**

**Rueckbau (sauber):** `src/render3d/materials.ts` ist wieder exakt der
`main`-Stand (kein `PROP_BAND_DITHER_*`, kein `propBandBayer4`/
`propBandDitherOffset`/`lanternBandTermDithered`, kein `uBandDither`, kein
`__lf3dBandDither`-Hook). Der Testvertrag
`tests/m11-props-band-dither.test.ts` pinnt jetzt den Endstand: genau EIN
Laternen-Bandterm, genau EIN `opaque_fragment`-Patch, keine Dither-Helfer/
kein Dither-Uniform, Idempotenz, Nicht-Toon unangetastet. Das ist **keine
Assertion-Abschwaechung**, sondern die Vertragsaenderung zu K2: der alte Test
pinnte ein Feature, das die Messung als wirkungslos verworfen hat (Belege K1).
Die A/B-Probe bleibt als Werkzeug im Repo; auf dem Endstand fehlt der
Mess-Hook und sie bricht mit klarer Meldung ab — sie misst bewusst den
verworfenen Branch-Stand (Commit e1681e682) und ist kein Spielpfad.

### K3 — Abschluss / Endstand (Verifikation)

Endstand dieser Lane:
- **Produktionspfad = `main`**: `src/render3d/materials.ts` ist wieder exakt der
  `main`-Stand (Dither restlos entfernt). Der ausgelieferte Render ist damit
  bitgleich zum Stand vor dem Dither-Commit.
- Neues Werkzeug (kein Spielpfad): `scripts/m11-props-band-ab-probe.mjs`
  (Same-Frame-A/B, misst den verworfenen Branch-Stand; der Mess-Hook fehlt auf
  dem Endstand und die Probe bricht mit klarer Meldung ab).
- Testvertrag `tests/m11-props-band-dither.test.ts`: **6/6 gruen**, pinnt den
  Endstand (genau ein Laternen-Bandterm, kein Dither, Idempotenz,
  Nicht-Toon unangetastet, Band-Rampe der Vorgaenger-Lane).
- A/B-Belege (git): `shots/abnahme/m11-props-band-ab-1280x720-crop4x.png`,
  `shots/abnahme/m11-props-band-ab-640x360-crop4x.png`.

Verifikation (ein Lauf, 02.12.2026):
`npx tsc --noEmit` rc=0 · gezielt
`npx vitest run tests/m11-look-toon-lichtbaender.test.ts tests/render3d-props-matband.test.ts tests/m11-props-band-dither.test.ts`
= 37/37 gruen · `npm run build` rc=0 · `npm test` = **606 Testdateien,
6 562 passed / 1 skipped**, 73,9 s. 0 JS-Fehler in beiden Probe-Laeufen;
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.

**Entscheidung (K2): Dither verworfen.** Kein Plateau-Gewinn an der
Bandkante (Delta 0 in median/p90/share bei 1280 und 640), sichtbarer Effekt
0,14 % der Pixel (RMSE 0,0088 %), keine Nebenwirkung — aber ohne Nutzen.
