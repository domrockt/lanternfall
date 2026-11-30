# Lane m11-render3d-wasser-w4-fein — Wasser-Fein-Nachbesserung (w3-Offene Punkte 1–3)

Folgelane von m11-render3d-wasser-w3-nachbesser (art-director 4/5 PASS, drei optionale
offene Punkte). Ziel: die drei dokumentierten offenen Punkte angehen, OHNE einen der
Erhalt-Pins zu verletzen und OHNE Evidence-Gaming:

1. Schilf-Spiegel-Silhouette vertrüge 1–2 organische Stufen mehr — NUR mit eigenem
   Mess-Skript/Shot-Beleg.
2. Oberste Dashes haarfein weicher als die hellste Reihe — Schärfe NUR über
   Kanten-Härte, NICHT über Kontrast.
3. Flacker-Beleg misst 12-fps-GIF; 60-fps-Spiel-Flicker nicht gemessen — beim
   Bewegungs-Gate mit höherer Framerate messen (Probe-Modus, kein
   Spielverhaltens-Edit ohne Befund).

## Abnahme-Grenzen (VOR der Messung fixiert, 30.11.)

Messwerkzeug: `scripts/m11-wasser-w4-fein-probe.mjs` (Kopie/Erweiterung des frozen
w2-Probe `scripts/m11-water-ufer-w2-probe.mjs`, gleiche Messwege plus: Schilf-
Stufenprofil [Pixel-Bisektion lateral, Stufe = Plateau-Stufe-Plateau ≥ 0.02 m],
Dash-Kanten-Anstieg [20–80 %-Kreuzungsbreite je starker Run, px], 60-fps-Flicker-
Fenster [90 Frames @ 1/60 s, feste Korridor-Samples, Frame-Deltas]). KEIN
FPS-Skript → OHNE flock; T=7.25, Determinismus 2× frameAt bitgleich; iGPU-Pflicht
`rendererValid` true, kein SwiftShader.

**Evidence-Gaming-Sperre (unverändert):** das w3-Briefing-Tor 0.05 mit Referenz
0.1423 und der Probe-`pass:false` des w2-internen 0.154-Gates bleiben UNANGETASTET.
Keine Anpassung von Dash-Werten/Referenzen, um Gates grün zu rechnen. Alle Pins und
Bänder der Vorgänger-Lanes (w2/w3 Tests) sind Erhalt-Pflicht.

**Erhalt-Bänder (Probe-Gates, wie w3-K5):** mirrorLift ≥ 0.05 · tealFrac ≥ 0.25 ·
deep meanLum [0.08, 0.115] · accentFracMean > 0 · silLiftMean < 0 · maxHalfW < 0.1 m ·
maxRunPx ≤ 6.5 · gapFrac ≥ 0.9 · dashPeakContrast ≥ 0.05 (Briefing-Tor) ·
Determinismus 2× bitgleich.

**Fix-Metriken (nur berichtet — Baseline zuerst, Vergleich in K3):**
- ① reedStepsMean / reedsWithStepFrac (Stufen im Spiegel-Strich)
- ② dashEdgeRisePx mean/median (Kanten-Anstieg; kleiner = härter)
- ③ flicker deltaP95/deltaMax/fracDeltaGt015 (60 fps Fenster, Dokumentation)

## K1 — Vorher-Probe (#23561, Commit <sha>)

Probe 1× gebaut und gelaufen (0 Edit-Iterationen nach dem ersten Lauf, Supervisor-
Steer befolgt: komplettes Muster in einem Skript statt inkrementell):
`~/games/.evidence/m11-render3d-wasser-w4-fein/vorher-w4-probe.json` (tag=vorher-w4,
iGPU `Mesa Intel(R) Graphics (RPL-S)`, rendererValid, Determinismus 2× bitgleich,
0 JS-Fehler, pass:true — alle Erhalt-Bänder grün).

| Metrik | Ist (vorher-w4) | Erhalt-Gate |
|---|---|---|
| deep meanLum | 0.0909 | [0.08, 0.115] ✓ |
| Pilz mirrorLift / tealFrac | +0.257 / 0.6 | ≥ 0.05 / ≥ 0.25 ✓ |
| Schilf silLift / accentFrac | −0.0369 / 0.143 | < 0 / > 0 ✓ |
| Schilf maxHalfW | 0.0875 m | < 0.1 m ✓ |
| Dash maxRun / median | 4.80 / 1.34 px | ≤ 6.5 ✓ |
| dashPeakContrast | **0.1435** | ≥ 0.05 ✓ (Referenz 0.1423 gehalten) |

**Fix-Baselines:** ① Stufen stepsMean **0.5** (counts je Horst [0, 0, 0, 2],
withStepFrac 0.25) — die w3-Wellenkante liest sich im Pixelprofil als glatte
Slope, kaum Stufen. ② Kanten-Anstieg mean/median/p90 **1.64 / 1.36 / 2.67 px**.
③ Flicker (36 Korridor-Samples × 89 Frame-Paare @ 60 fps): deltaP95 **0.0**,
deltaMax **0.164**, fracDelta>0.15 **0.03 %** — das 60-fps-Spiel zeigt am
Mondpfad-Korridor kein messbares Stroboskop-Fenster (Doku-Metrik, kein Gate;
Limit-Frames 90 @ 1/60 s ab T=7.25, deterministisch).

Shots: `~/games/.evidence/m11-render3d-wasser-w4-fein/vorher-w4-{shore,overview}.png`.

## K2 — Wasser-Shader-Fix (#23562)

(geplant, siehe Commit)

## K3 — Nachher-Probe + Beleg (#23563)

(offen)

## Offene Punkte

- (w3-Punkt 4: Probe-`pass:false` des w2-internen 0.154-Gates bleibt strukturell —
  diese Lane nutzt ein eigenes Probe-Skript mit Briefing-Tor 0.05.)
