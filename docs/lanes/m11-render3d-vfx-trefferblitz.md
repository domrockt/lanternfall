# Lane m11-render3d-vfx-trefferblitz-rest (engine-dev)

Auftrag: den letzten offenen Treffer-Feedback-Hebel der Lane
`m11-render3d-vfx-bind-frost-flegel` render-seitig schließen — für ALLE 6
Basiswaffen gleichzeitig. Der Blitz existierte bisher nur als F1-Einzelframe
im Rezept (`candleWhite`-Flash der Frostnova, `boneLight`-Führkante bei
flail-swing-f1); ein Laufzeit-Overlay, das den Einschlag 2–3 Frames aufhellt,
fehlte.

**Sim ist tabu:** kein Sim-Takt, keine neuen Sim-Events, `simSource.ts`
unangetastet (fremd geclaimt). Der Hebel liegt vollständig im Renderer.

Dateien (Disponent): `src/render3d/fx.ts`,
`tests/m11-render3d-vfx-trefferblitz.test.ts`,
`scripts/m11-vfx-trefferblitz-probe.mjs`,
`docs/lanes/m11-render3d-vfx-trefferblitz.md`,
`shots/abnahme/m11-vfx-trefferblitz-*`, `.lane-done`.

## K1 — Attributionsmessung (vorher)

**Werkzeug:** `scripts/m11-vfx-trefferblitz-probe.mjs` (dünner Wrapper; das
Vorwerkzeug `m11-vfx-bind-probe.mjs` liefert nur 10-s-Mittel, keinen
Frame-Takt). Echtzeit → `flock /home/ai/games/.lf-perf.lock`.

Messaufbau (deterministisch, damit der Frame-Takt sauber ist):
Entry `dist/render3d/index.html?sim=bind&probe=1&res=host&combat=player`,
40 Skelette im Nahbereich, god mode (hp 1e9), leere Waffe (kein Auto-Feuer),
dann **Sim eingefroren** (`source.advance` no-op) und EIN HIT über dieselbe
Ring-API gepusht, die die Sim-Brücke nutzt (`ring.pushHit` → `fx.onSimEvent`).
Der Hintergrund steht dadurch für alle Frames still: Frame 0 = erster Frame
nach dem Drain, Frames 1..N = Decal-/Blitz-Zerfall, Steady = derselbe Frame
ohne Decal (Frames 10..15).

Luma = `0.299R + 0.587G + 0.114B` aus dem WebGL-Framebuffer
(`preserveDrawingBuffer` via `?probe=1`, `gl.readPixels`) im Ausschnitt um den
Einschlag (Halbbreite 28 px @640, 56 px @1280).

**Renderer:** `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
— gültig (kein SwiftShader/llvmpipe).

### Vorher (Ist-Stand, ohne Overlay)

Crop-Mittel im Einschlag-Ausschnitt (56×56 @640, 112×112 @1280):

| View | Waffe | f0 | f1 | f2 | f3 | steady | Impact-Δ f0 |
|---|---|---|---|---|---|---|---|
| 640x360 | thorn | 48,73 | 47,24 | 47,13 | 47,13 | 47,11 | +37,1 |
| 640x360 | ember | 56,90 | 55,62 | 54,39 | 54,39 | 54,39 | +30,5 |
| 640x360 | flail | 59,43 | 59,44 | 59,10 | 58,63 | 56,52 | +28,7 |
| 640x360 | frost | 95,66 | 94,59 | 94,59 | 94,59 | 94,59 | +15,6 |
| 640x360 | storm | 130,62 | 130,60 | 130,57 | 130,48 | 129,76 | +23,1 |
| 640x360 | lantern | 130,53 | 130,29 | 129,56 | 129,44 | 129,44 | +36,7 |
| 1280x720 | thorn | 51,15 | 51,01 | 50,91 | 50,11 | 50,02 | +14,6 |
| 1280x720 | ember | 52,34 | 52,33 | 52,26 | 52,08 | 50,03 | +17,7 |
| 1280x720 | flail | 53,16 | 53,18 | 53,03 | 52,65 | 49,24 | +29,2 |
| 1280x720 | frost | 54,52 | 54,46 | 54,28 | 53,99 | 76,10* | +26,8 |
| 1280x720 | storm | 87,58 | 87,38 | 86,94 | 86,66 | 85,59 | +31,2 |
| 1280x720 | lantern | 85,88 | 85,86 | 85,81 | 85,72 | 84,84 | +31,2 |

`Impact-Δ` = mittlere Luma-Differenz der vom Effekt veränderten Pixel
(`|Δ| > 2`) zwischen f0 und dem decal-freien Steady-Frame desselben Laufs.
Das Crop-Mittel ist stark verdünnt (der Einschlag deckt 6–25 % des Crops),
deshalb steht die Wirkbereich-Zahl daneben.

\* Ausreißer im Lauf (810 ms Render-Stall bei Frame 8, danach hellerer
Hintergrund bei gleichem, eingefrorenem Sim-Stand) — der Steady-Wert dieses
einen Laufs ist unbrauchbar; `Impact-Δ` (f0 gegen den letzten decal-freien
Frame VOR dem Stall) bleibt gültig.

**Befund:** der heutige Einschlag hebt seinen Wirkbereich nur um +15…+37 Luma
(im Crop-Mittel +0,9…+3,9). Im 300+-Gegner-Chaos ist das kein lesbarer
Treffer-Blitz; genau der K3-Befund der Vorlane.

## K2 — Overlay (siehe Commit)

## K3 — Test + Parität (siehe Commit)

## K4 — Abnahme (siehe unten)
