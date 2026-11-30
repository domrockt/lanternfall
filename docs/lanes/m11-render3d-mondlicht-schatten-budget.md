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

## K2 — Fix (#23640, Commit 1b480959)

Hebel: **Shadow-Map-Update-Takt 2** in `src/render3d/lights.ts` (Mond-DirectionalLight):

- `this.moon.shadow.autoUpdate = false` (Konstruktor), erste Map sofort (`needsUpdate = true`).
- Pro Frame zählt `moonShadowFrame`; im Takt (rein, 1-basiert, deterministisch:
  `moonShadowNeedsUpdate(frame, takt)`) wird `shadow.needsUpdate = true` gesetzt —
  der Schatten-Pass rendert nur in jedem 2. Frame, die Map ist max. 1 Frame alt.
- Bewusst NICHT angefasst (Kernlicht-Optik bytegleich): Mond-Farbe PAL[9]/0.9,
  mapSize 1024², Ortho ±28 (MOON_BOUNDS), bias/normalBias; Laterne und ALLE
  Punktlichter weiter `castShadow = false` (Budget §10).
- Verworfen: Auflösungsabsenkung (schneidet Schattenqualität, bringt keinen
  Tris-Gewinn — Dreieckszahl im Shadow-Pass ist auflösungsunabhängig) und
  Cull-Radius (MOON_BOUNDS 28 m ist bereits player-nah). Update-Takt halbiert
  Calls UND Tris ohne Optikverlust — der belegte Hebel.

## K3 — Tests (#23641, Commit 6bbea78c)

`tests/render3d-schatten-budget.test.ts` (5 Pins, grün): Takt-Entscheidung rein +
deterministisch (auch negative Zähler), Amortisierungs-Ziel (96 Frames → 48
Shadow-Frames → 1,5 Calls / 28 588 Tris = Gate G3), Rig-Pins (autoUpdate=false,
needsUpdate-Fenster nur im Takt, Punktlichter castShadow=false, Mond-Kern
PAL[9]/1024²/±28 unverändert). Bestehende lights-Tests (lighting-mood,
player-light, glow/pilz/billboard-licht) alle grün; Full-Suite 4495 grün.

## K4 — Abnahme (#23642)

Nachher-Messung (`schatten-budget-after.json`, gleiche Probe, `--baseline` gegen
Vorher, unter flock, Renderer `Mesa Intel(R) Graphics (RPL-S)`):

| Metrik (Minute-25-äquiv., 1280×720) | Vorher | Nachher | Gate (fixiert, K1) |
|---|---|---|---|
| Schatten-Calls je Frame (amortisiert) | 3 | **1,5** | ≤ 1,5 PASS |
| Schatten-Dreiecke je Frame (amortisiert) | 57 176 (15,7 %) | **28 588 (8,5 %)** | ≥ 40 % Reduktion → **50 %** PASS |
| Schatten-Frames in 96-Frame-Stichprobe | 96/96 | 48/96 | — |
| JS-Fehler | 0 | 0 | PASS |
| Renderer | Mesa Intel RPL-S | Mesa Intel RPL-S | G1 PASS |

Visueller Kontaktbeleg (`shots/abnahme/`, Belege auch in
`~/games/.evidence/m11-render3d-mondlicht-schatten-budget/`):
`m11-schatten-budget-vorher-nah-x4.png` / `m11-schatten-budget-nachher-nah-x4.png`
(Nah-Clip 4x nearest) + `m11-schatten-budget-nachher-full.png`. Boden-Schatten
der Gegner/Props in beiden Nah-Shots sichtbar; „Flackern" ist aus Stillss nicht
prüfbar — der Mechanismus ist deterministischer Takt, die Map-Identität zwischen
Frames ist gleich (kein Zerriss möglich).

**art-director-Stichprobe: PASS 5/5** (K1 Schatten sichtbar/lesbar, K2 Nachher
nicht weggefallen, K3 keine Takt-Artefakte/doppelten Konturen, K4 Kernlicht-Optik
unverändert, K5 Vollbild stimmig). AD-Randnotiz „Ground wirkt hell-grün“ betrifft
die allgemeine Szenen-Abnahme, Vorher/Nachher darin identisch → kein Schaden
durch diesen Fix. Flacker-Nachweis über den deterministischen Takt abgesichert
(Map-Identität zwischen Updates, max. 1 Frame Versatz).

## Lane-Ergebnis

Schatten-Pass des Mond-DirectionalLight: von JEDEM Frame (3 Calls / 57 176 Tris /
15,7 %) auf Update-Takt 2 → amortisiert 1,5 Calls / 28 588 Tris / 8,5 % (−50 %,
Gates G1–G5 PASS). Kernlicht-Optik bytegleich, Suite 4495 grün, Build rc=0,
Renderer Mesa Intel RPL-S, 0 JS-Fehler. Offene Punkte: keine aus dieser Lane.

