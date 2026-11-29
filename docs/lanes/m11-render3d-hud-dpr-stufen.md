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

(folgt)

## K3 — Test: tests/render3d-hud-dpr.test.ts (#20373)

(folgt)

## K4 — Nachher-Probe + Abnahme (#20374)

(folgt)

## Offene Punkte

- DPR-Wechsel ohne Fenster-Resize (Browser-Zoom, Android-Rotation mit
  unveränderter CSS-Größe) triggert `resize()` in src/render3d/main.ts heute
  nicht neu → Stufe wird erst beim nächsten Resize neu gerechnet. main.ts ist
  fremder Bereich (Kepler-Pfad dieser Lane); Bedarf ggf. als Follow-up-Karte.
- DPR < 1 (0,75) bleibt Legacy: CSS-Stufe 1, device-Downsampling. Ein
  ganzzahliger device-Schritt ≥ 1 passt nicht in den Viewport; Alternativen
  (Backing-Verkleinerung) wären ein eigener Umbau.
