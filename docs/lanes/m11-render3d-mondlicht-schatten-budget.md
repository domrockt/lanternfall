# Lane m11-render3d-mondlicht-schatten-budget (Karten #23639-#23642)

Fix-Empfehlung 2 der Lane m11-v2-endurance-guard (K4 Befund B): Mond-DirectionalLight-
Schattenpass kostet ~16 % der Dreiecke + 3 Draw-Calls (Minute-25-Fenster). Hebel in
`src/render3d/lights.ts`: Update-Takt/Cull/Auflösung — messen UND umsetzen.

Erhalt-Pflicht: Laterne am Spieler, Reaktions-Wraps, vWorld-Grenz-Regex, bestehende
lights.ts-Test-Pins; Kernlicht-Optik bytegleich außerhalb der Schatten-Parameter.

## Fixierte Akzeptanzgrenzen (K1, VOR der Messung — stehen auch im Probe-JSON)

- G1 Renderer: echte iGPU, kein SwiftShader/llvmpipe/software (`Mesa Intel RPL-S`).
- G2 Vorher: Schatten-Anteil 8–25 % der Dreiecke (Guard-Referenz 16 %), Calls 2–4 (Ref 3).
- G3 Nachher (K4): amortisierte Schatten-Dreiecke je Frame ≥ 40 % unter Vorher;
  amortisierte Schatten-Calls je Frame ≤ 1,5 (aus 3).
- G4 0 JS-Fehler. G5 Kontakt-Shots (Full + Nah-Clip) vorhanden.

## K1 — Vorher (#23639, PASS)

Probe: `scripts/m11-schatten-budget-probe.mjs` (Guard-Muster: Entry
`/src/render3d/index.html?sim=bind&res=host`, TIME_SCALE 30, Messung ab Sim-Minute 26,
Dichte Minute-25-äquivalent, native 1280×720). Lauf unter `flock /home/ai/games/.lf-perf.lock`.

Beleg: `~/games/.evidence/m11-render3d-mondlicht-schatten-budget/schatten-budget-before.json`
(+ `schatten-before-full.png`, `schatten-before-nah.png`):

- Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — G1 PASS.
- Schatten-Toggle (Mond-Licht castShadow aus): **Δ 3 Calls / 57 176 Dreiecke / 15,7 %**
  — reproduziert die Guard-Attribution (3 / 57 176 / 16 %) exakt. G2 PASS.
- Per-Frame-Stichprobe (96 Frames): alle 96 Frames tragen den Schatten-Pass →
  amortisiert 3 Calls + 57 176 Tris je Frame (Gesamt 363 896, ohne Schatten 306 720).
- 0 JS-Fehler.

Zwischenfazit: Vorher-Baseline steht; Fix = Shadow-Map-Update-Takt (K2).
