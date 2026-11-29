# Lane m11-render3d-hud-dpr-stufen — ganzzahlige HUD-Skalierungsstufen für fraktionale DPRs

Follow-up aus docs/lanes/m11-render3d-hud-bind.md (Offene Punkt 5) und
docs/lanes/m11-render3d-hud-icons-bind.md (Offene Punkte, letzter Bullet):
„ganzzahlige HUD-Skalierungsstufen für fraktionale DPRs (Gerät-Messung)“.

**Problem:** Das 3D-HUD-Overlay (src/render3d/hud.ts, 2D-Canvas über dem
WebGL-Canvas) wird über `hudDisplaySize(viewportCSS-px, lowRes)` mit einer
**CSS-px-Stufe** skaliert. Bei fraktionalen devicePixelRatios ist
`CSS-Stufe × dpr` (device px je Backing-px) fraktional → das Browser-Nearest-
Sampling (`image-rendering: pixelated` aus src/render3d/index.html) sampelt
Backing-Spalten/Zeilen ungleichmäßig (1-px-Konturen werden im Wechsel 1/2-px
breit, Glyphenabstände schwanken). Ziel: device-Stufe konstruktiv ganzzahlig
(1/2/3), Ränder crisp. 640/780-Pfade (v1-Phaser-HUD, tests/render3d-hud-bind /
render3d-hud-boss-banner Pins) bleiben unangetastet.

Board-Karten: #20371 (K1 Befund), #20372 (K2 Fix), #20373 (K3 Test),
#20374 (K4 Nachher/Abnahme).

## K1 — Befund: Ist-Skalierung je DPR (#20371)

Probe: `scripts/m11-hud-dpr-probe.mjs` (einmal gebaut, vor/nach wiederverwendet;
Headless-Chromium auf Intel-iGPU, `--use-angle=gles-egl`).

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
gültig, kein SwiftShader. Setup: CSS-Viewport 1280×800, `?res=50`
(HUD-Backing 1280×800 — Redmi-Pad-Geometrie), Game-Kamera am Anker,
`#lf3d-status` und WebGL-Canvas ausgeblendet (Metrik nur HUD-Glyphen).

Vorher-Belege: `~/games/.evidence/m11-render3d-hud-dpr-stufen/hud-dpr-vor.json`
+ `hud-dpr-vor-dpr*.png` (Full-Shots in device px) + `*-crop4x.png`
(4x-nearest-Glyph-Crop) + `vergleich-vor-*-backing6x.png` (gleiche Backing-
Region, 6x — direkter DPR-Vergleich).

| DPR | CSS-Stufe (Ist) | device px je Backing-px | ganzzahlig? |
|----:|----------------:|------------------------:|:-----------:|
| 1   | 1               | 1,0                     | ✅ |
| 1,5 | 1               | 1,5                     | ❌ |
| 2   | 1               | 2,0                     | ✅ |
| 2,25| 1               | 2,25                    | ❌ |
| 3   | 1               | 3,0                     | ✅ |
| 0,75| 1               | 0,75                    | ❌ (Legacy, siehe unten) |

Befunde:

1. Die heutige Kette rastet die CSS-Stufe IMMER auf `floor(min-fit)` (hier 1)
   und lässt `Stufe × dpr` fraktional zu — genau die Wobble-Klasse aus dem
   Follow-up: bei DPR 1,5/2,25 sind device px je Backing-px fraktional,
   `image-rendering: pixelated` erzeugt KEINE Zwischenfarben
   (uniqueColors im Glyph-Crop = 4, identisch zu DPR 1), sondern
   **ungleichmäßiges Sampling**: Backing-Spalten werden im Wechsel 1/2-px
   (1,5) bzw. 2/3-px (2,25) breit — 1-px-Konturen und Glyphenabstände
   schwanken („Text wabbelig“).
2. Ehrlicherweise: Bei GANZZAHLigen DPRs (2/3) ist `1 × dpr` bereits
   ganzzahlig → dort ist der Ist-Stand crisp; der im Briefing genannte
   DPR-3-Wobble tritt in dieser Konfiguration (CSS-Stufe 1) nicht auf. Er
   würde erst mit CSS-Stufe > 1 an fraktionalen DPRs entstehen. Der Fix
   (K2) macht die Ganzzahligkeit der **device**-Stufe konstruktiv für alle
   Kombinationen — nicht per Zufall, sondern per Stufenfunktion.
3. Grenzfall DPR 0,75: kein ganzzahliger device-Schritt ≥ 1 passt in den
   Viewport (fit 0,75). Legacy-Verhalten bleibt: CSS-Stufe 1
   (device-Downsampling 0,75 — leicht unscharf, aber passend; keine
   Überlauf-Verschlechterung gegenüber Ist).

Metrik-Notiz: Ein Alpha-/Zwischenfarb-Maß trennt hier NICHT (pixelated →
keine Interpolation); das Primärkriterium ist die ganzzahlige device-Stufe,
Sichtbeleg über die 4x/6x-Crops (art-director-Urteil in K4).

## Akzeptanzgrenzen (VOR der Nach-Messung festgelegt, K4 verbindlich)

- DPR 1/1,5/2/2,25/3: device px je Backing-px ganzzahlig (0,75: Legacy CSS-Stufe 1).
- DPR 1 bitgleich: gleiche CSS-Stufe wie Ist (1), gleiche Backing-Größe.
- Glyph-Crop: uniqueColors ≤ 8 und Strich-Zeilenfolge an ganzzahligen DPRs
  unverändert gegenüber Ist (stemWidths dpr 2/3 identisch).
- art-director-Urteil ≥ 4/5 für die Nach-Crops (Vorher/Nachher-Vergleich).

## K2 — Fix: ganzzahlige Geräte-Stufe in src/render3d/hud.ts (#20372)

Commit a54c5601. Neu in src/render3d/hud.ts (Stufen-Logik bleibt LOkal in
hud.ts — Kepler-Pfad: src/render3d/main.ts UNVERÄNDERT, `git diff` leer):

- `hudScaleStep(deviceFit)`: Kern-Stufenfunktion — kontinuierlicher Geräte-Fit
  → `max(0, floor(deviceFit))`. **floor statt round** (Begründung): floor
  garantiert, dass die Stufe nie in den Viewport hineinragt (K3-Vertrag
  „Rest als Rand“); round hätte bei Fits wie 2,9 → Stufe 3 bis ~3 % Überlauf
  (abgeschnittene HUD-Kante). Stufe 0 wird sichtbar durchgereicht.
- `hudDprStep(viewW, viewH, resW, resH, dpr)`: Stufenfunktion DPR →
  ganzzahlige Geräte-Stufe (Fit in DEVICE-px: viewport-CSS-px × dpr / Backing).
- `hudDisplayScale(..., dpr = activeDpr())`: CSS-Stufe = Geräte-Stufe / dpr
  (fraktionale CSS-px sind ok — CSS-Größe × dpr = Stufe × Backing exakt);
  Stufe 0 (dpr < 1 oder Mini-Viewport) → Legacy CSS-Stufe 1, bitgleich zum
  Stand vor der Lane (`max(1, floor(min-fit))`).
- `activeDpr()` (privat): window.devicePixelRatio im Browser, 1 in node
  (Tests) — main.ts konsumiert die Stufe über denselben Aufruf wie bisher
  (`hudDisplaySize(window.innerWidth, ...)` in resize()), bekommt die
  device-ganzzahlige Stufe also automatisch.

Viewport-CSS-px vs. device-px sind getrennt: gemessen wird in device-px,
zurückgegeben wird CSS-px je Backing-px.

## K3 — Test: tests/render3d-hud-dpr.test.ts (#20373)

Commit 17057042. 5 Tests:

1. Stufenfunktion je DPR: 1→1, 1,5→1, 2→2, 2,25→2, 3→3, Grenzfall 0,75→0.
2. crisp-Regel für alle 5 DPRs: CSS-Stufe × dpr ganzzahlig (Toleranz 1e-9),
   Stufe ≥ 1, CSS-Größe ≤ Viewport (floor-Nachweis), device-Größe exakt.
3. Grenzfall 0,75: Legacy CSS-Stufe 1 (bitgleich).
4. Bestandsverhalten DPR 1 bitgleich (640/360, 780/360, 1920/1080, Overflow-
   Pins aus render3d-hud-bind / render3d-hud-boss-banner).
5. Befund-Beispiele: DPR 1,5 → device-Stufe 1 (CSS 2/3), DPR 2,25 → Stufe 2
   (CSS 1137,78 × 2,25 = 2560 exakt).

Suite komplett grün: 356 Dateien / 3787 Tests, tsc rc=0, build rc=0.

## K4 — Nachher-Probe + Abnahme (#20374)

Nachher-Lauf desselben Probe-Skripts gegen den K3-Build (dist enthält den Fix):
`~/games/.evidence/m11-render3d-hud-dpr-stufen/hud-dpr-nach.json` +
`hud-dpr-nach-dpr*.png` + `vergleich-nach-*-backing6x.png`. Abnahme-Kopien in
git: `shots/abnahme/m11-hud-dpr-{vor,nach}-dpr*.png` (Full-Shots) und
`shots/abnahme/m11-hud-dpr-vergleich-{vor,nach}-dpr*.png` (6x-nearest, gleiche
Backing-Region je Paar).

Skalierungskette nachher (gleiche Geometrie wie K1):

| DPR | CSS-Stufe | device px je Backing-px | ganzzahlig? |
|----:|----------:|------------------------:|:-----------:|
| 1   | 1         | 1,0                     | ✅ (bitgleich zu vor) |
| 1,5 | 0,667     | 1,0                     | ✅ |
| 2   | 1         | 2,0                     | ✅ (bitgleich zu vor) |
| 2,25| 0,889     | 2,0                     | ✅ |
| 3   | 1         | 3,0                     | ✅ (bitgleich zu vor) |
| 0,75| 1 (Legacy)| 0,75                    | (Legacy, siehe Offene Punkte) |

Schärfe-Zahlen (Einmal-Auswertung `hud-dpr-auswertung.json` — Canvas-Offset
mitgerechnet; das Probe-Skript selbst hatte zwei Messartefakte, siehe unten):
„1“-Stem-Breiten je device-Zeile (Backing-Zeilen 3..6, Fenster x 23..28):

- DPR 1,5: **vor** [3,2,2,2,2,2] (uneven 1 — fraktionales Sampling-Muster)
  → **nach** [1,1,1] (uneven 0, identisch zur DPR-1-Baseline).
- DPR 2/3: vor = nach (2/2/2 bzw. 3/3/3 — war bereits ganzzahlig, unverändert).
- DPR 1: vor = nach (bitgleich).
- uniqueColors im Glyph-Crop: 5 überall (pixelated erzeugt keine
  Zwischenfarben — Bestätigung K1-Befund; Akzeptanz ≤ 8 erfüllt).

Akzeptanzgrenzen (oben festgelegt): alle erfüllt — device-Stufe ganzzahlig für
1/1,5/2/2,25/3, DPR 1 bitgleich, Stems an ganzzahligen DPRs unverändert,
uniqueColors ≤ 8. DPR 0,75 bleibt Legacy (bewusst, siehe Offene Punkte).

Trade-off dokumentiert: Bei DPR 1,5 ist das HUD jetzt device-exakt 1:1
(≈ 67 % der Viewport-Kante statt 100 % bei fraktionaler 1,5×-Skalierung), bei
DPR 2,25 ≈ 89 % (Stufe 2). Dafür sind alle Kanten crisp — gleiche Regel wie im
DPR-1-Vertrag („kürzerer Fit, Rest als Rand“).

Probe-Skript-Befund (Messartefakte, nicht Verhalten): (1) Der Stage ist
flex-zentriert — bei CSS-Breite < Viewport liegt das HUD nicht mehr bei (0,0);
die festen Crop-Koordinaten des Probe-Skripts treffen bei DPR 1,5/2,25 (nach)
den Seitenhintergrund (uniqueColors 1). Die Werte stammen daher aus der
Einmal-Auswertung mit Canvas-Offset. (2) `clientWidth` ist auf ganze CSS-px
gerundet → devicePxPerBacking erscheint als 2,0004 statt exakt 2; die
gerenderte device-Größe (round(css×dpr) = 2560 bei Backing 1280, Stufe 2) ist
exakt. Beides für den Follow-up notiert; das Skript ist gemäß Mess-Skript-
Regel (max. 2 Edit-Iterationen) nicht weiter poliert worden.

art-director-Urteil: **PASS, 4,5 / 5** (Ziel ≥ 4 erfüllt; Belege: die obigen
vor/nach-Paare, 6–8x nearest nachvergrößert). Befunde: (1) Vor DPR 1,5
gemischte Strichbreiten am „V“ (½-px-Gemisch, abgerissene Diagonalen-Stufen),
nach DPR 1,5 visuell nicht von der DPR-1-Baseline unterscheidbar; (2) nach
DPR 2,25 auf Augenhöhe der Baselines DPR 2/3; (3) keine neuen Artefakte —
exakt 25 Farben in vor/nach/Baseline (Palette intakt, kein Color-Fringing,
keine Unschärfe); (4) Trade-off gemessen: DPR 1,5 → HUD 1270×29 device px in
1920×1200 (~67 % Breite, zentriert), DPR 2,25 → ~89 % — zumutbar.

Nachbesserung des art-directors (schwebendes HUD?) erledigt: Welt-Beleg
`shots/abnahme/m11-hud-dpr-welt-dpr1,5.png` + 
`~/games/.evidence/m11-render3d-hud-dpr-stufen/welt-hud-dpr1,5.json` —
WebGL-Canvas und HUD-Canvas haben bei DPR 1,5 EXAKT dieselbe device-Rect
[320, 200, 1280, 800] in der 1920×1200-Viewport (gleiche Stage, gleiche
Skala — Vertrag aus src/render3d/main.ts resize(): EINE Skala für beide).
Welt und HUD letterboxen gemeinsam, das HUD kann nicht „freischweben“.

reviewer-Urteil: **PASS** (Belege im Board-Notiz-Verlauf #20372–#20374).
Kernbelege: `git diff 2eecf9ce..HEAD -- src/render3d/main.ts` leer; GAME.md
0 Zeilen; `npm test` 356/3787 grün; tsc rc=0; keine Secrets/Temps im Commit;
Probe schreibt nur nach `~/games/.evidence/`. Sollte-Punkte: erledigt
(K2/K3-Abschnitte + Urteile stehen unten/oben im Dokument). Nit bewusst
nicht nachgearbeitet: `hud-dpr-{vor,nach}.json` tragen `pass: false` — nur
wegen der dokumentierten Messartefakte (clientWidth-Rundung, feste Crops vs.
zentierte Stage); die gültigen Schärfe-Zahlen stehen in
`hud-dpr-auswertung.json` (Canvas-Offset) und erfüllen die Akzeptanzgrenzen.


## Offene Punkte

- DPR-Wechsel ohne Fenster-Resize (Browser-Zoom, Android-Rotation mit
  unveränderter CSS-Größe) triggert `resize()` in src/render3d/main.ts heute
  nicht neu → Stufe wird erst beim nächsten Resize neu gerechnet. main.ts ist
  fremder Bereich (Kepler-Pfad dieser Lane); Bedarf ggf. als Follow-up-Karte.
- DPR < 1 (0,75) bleibt Legacy: CSS-Stufe 1, device-Downsampling. Ein
  ganzzahliger device-Schritt ≥ 1 passt nicht in den Viewport; Alternativen
  (Backing-Verkleinerung) wären ein eigener Umbau.
