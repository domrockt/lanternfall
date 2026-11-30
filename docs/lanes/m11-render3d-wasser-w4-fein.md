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

## K1 — Vorher-Probe (#23561, Commit 5d73b017)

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

## K2 — Wasser-Shader-Fix (#23562, Commit 50d47ce2)

Beide Hebel je EIN gezielter Edit, JS+Shader formgleich, kein Werte-Hin-und-Her:

- **① Schilf-Spiegel 1–2 organische Stufen mehr:** grobes Zell-Raster entlang des
  Spiegel-Strichs (`REED_MIRROR_STEP_M 0.24`), je Zelle ein Hash-Stufenfaktor
  (einwärts `STEP_LO 0.5` / neutral / auswärts `STEP_HI 1.2`, Schwellen 0.55/0.9),
  am Zellende schmaler smoothstep-Übergang (`STEP_SOFT 0.12` der Zelle) — liest
  sich als organische Stufe (Plateau–Stufe–Plateau), keine harte Kastenkante.
  Sicherheits-Klemme `REED_MIRROR_HALF_W_MAX 0.095` — schmal bleibt (< 0.1 m,
  w2-Punkt). JS `reedStepFactor` + Shader-Term formgleich. Taper + Wellenprofil
  (w3) unverändert. Erste Wahl (STEP_M 0.42, LO 0.72) ergab im Test-Pin nur
  stepsMean 0.25 → EIN Konstanten-Schritt (feineres Raster, stärkere Amplitude),
  dann grün.
- **② Dash-Kanten-Härte (NUR Kurve, NICHT Kontrast):** die glatte smoothstep-Rampe
  der Dash-Maske wird auf das Mittelfenster [`MOON_DASH_EDGE_LO 0.2`,
  `EDGE_HI 0.8`] umgemappt — t=0 bleibt 0, t=1 bleibt 1 (w3-Plateau-Pin
  unverletzt), der 20–80-%-Kanten-Anstieg komprimiert sich auf ≤ 0.35 der
  Rampenbreite (vorher 0.6). Peak-Kontrast-relevante Parameter (lenK 0.0034,
  stepK 0.0085, fillCenter 0.95, fillFar 0.6, gain 2.5, soft 0.0012, jitter 0.35,
  drift 0.3) und `MOON_DASH_SOFT_CAP 0.25` UNVERÄNDERT — kein Evidence-Gaming
  (Briefing-Tor 0.05, Referenz 0.1423, w2-internes 0.154 bleiben unangetastet).

**Tests:** `tests/render3d-wasser-w4-fein.test.ts` 8/8 (Stufen-Anzahl/Kurvenform,
reedStepFactor deterministisch/gesät, Halbbreite < 0.1 m über 12 Horste, Rampen-
Remap, Härte-Anteil 0.6, w3-Plateau-Pin unverletzt, Peak-Parameter gepinnt,
2–6-px-Fenster, Kette). Vorgänger-Erhalt: w3 8/8 · w2 10/10 · mondpfad-spiegel
7/7 · ufer-mondpfad grün. tsc rc=0 · build rc=0 · Full-Suite 4441/4442 — der
eine Fail ist ein **Timeout in `tests/render3d-groundtex-chunkvariant.test.ts`
(fremde Lane, 5 s unter 430-Worker-Volllast; isoliert 10/10 grün = Last-Flake,
nicht water.ts-verursachbar).**

## K3 — Nachher-Probe + Beleg (#23563)

**Achtung Mess-Reihenfolge (dokumentiert):** die erste „vorher“-Neumessung mit
Zähler-v2 lief versehentlich NACH dem K2-Commit (Werte = Fix-Stand, deterministisch
bitgleich zum Nachher). Echte Baseline: water.ts auf K1-Stand (`git checkout
50d47ce2^ -- src/render3d/water.ts`), Messung, zurück (`git checkout HEAD --`).
Beide JSONs (vorher/nachher) stammen damit aus demselben Probe-Stand (v2-Zähler,
1 Probe-Edit nach dem ersten Lauf — Budget 2 eingehalten).

`~/games/.evidence/m11-render3d-wasser-w4-fein/{vorher,nachher}-w4-probe.json`
(iGPU `Mesa Intel(R) Graphics (RPL-S)`, rendererValid, Determinismus 2× bitgleich,
0 JS-Fehler, pass:true je Run):

| Metrik | vorher-w4 | nachher-w4 | Gate |
|---|---|---|---|
| deep meanLum | 0.0909 | 0.0910 | [0.08, 0.115] ✓ |
| Pilz mirrorLift / tealFrac | +0.257 / 0.6 | +0.257 / 0.6 | ≥ 0.05 / ≥ 0.25 ✓ |
| Schilf silLiftMean / accentFrac | −0.0369 / 0.143 | −0.0369 / 0.143 | < 0 / > 0 ✓ |
| Schilf maxHalfW | 0.0875 m | 0.0875 m | < 0.1 m ✓ |
| Dash maxRun / median px | 4.80 / 1.34 | 4.80 / 1.34 | ≤ 6.5 ✓ |
| gapFrac | 1.0 | 1.0 | ≥ 0.9 ✓ |
| **dashPeakContrast** | 0.14346 | **0.14370** | ≥ 0.05 ✓, Δ +0.0002 ≤ ±0.002 ✓ (Referenz 0.1423 unangetastet) |
| **① Stufen stepsMean** (Pixelprofil) | 0.5 (counts [0,0,0,2]) | **0.75** (counts [0,0,0,3]) | sichtbar ✓ (Test-Pin ≥ 0.75/12 Horste im JS-Profil, formgleich) |
| **② Kanten-Anstieg mean/median/p90 px** | 1.636 / 1.361 / 2.666 | **1.469 / 1.234 / 2.244** | härter ✓ (−10 %/−9 %/−16 %), Peak unverändert |
| **③ Flicker deltaP95 / max / frac>0.15** | 0.0 / 0.164 / 0.03 % | 0.0 / 0.162 / 0.06 % | dokumentiert ✓ |

**60-fps-Flicker-Fenster (w3-Punkt 3):** 36 Korridor-Samples × 89 Frame-Paare @
1/60 s ab T=7.25, deterministisch. deltaP95 = 0.0 in BEIDEN Läufen — das
60-fps-Spiel zeigt am Mondpfad-Korridor kein messbares Stroboskop-Fenster; die
Kanten-Härtung (②) erhöht das Flicker-Risiko nicht messbar (max 0.164 → 0.162,
frac>0.15 0.03 % → 0.06 %, beide ≪ sichtbar). Kein Spielverhaltens-Edit nötig
(Probe-Modus ohne Befund — wie im Briefing vorgesehen).

**Messgrenze (offen, kein Blocker):** der Pixel-Stufen-Zähler misst nur 4 der 16
Schilf-Horste (Maske/segN-Filter) und löst Stufen < ~1 px nicht — die
Stufen-Anzahl/Kurvenform ist deshalb primär im JS-Pin (formgleich zum Shader,
12 Horste, mean ≥ 0.75, max ≤ 3) gepinnt; der Pixel-Beleg zeigt die Richtung
(0.5 → 0.75). Visuelle Entscheidung per Kontaktbogen + art-director-Stichprobe
(Argus-Regel 1: weiche visuelle Kriterien EINMAL per Sichtprüfung).

**Kontaktbögen (in git):** `shots/abnahme/m11-wasser-w4-fein-vorher-kontaktbogen.png`
und `…-nachher-kontaktbogen.png` (je 3856×544, Panels: ZIELBILD-Teich-Crop 480×270
+0+660 · Spiel-Shore 960×540 · Schilf-Spiegel-Zoom 240×135 4× · Dash-Zoom 240×135
4×, nearest). Zoom-Paar vorher/nachher:
`~/tmp/m11-render3d-wasser-w4-fein/zoom-paar.png`.

**art-director-Stichprobe (Runde 1): Gesamtnote 4/5 — PASS** (Ziel ≥ 4/5 erreicht,
muss neu: nichts):
- ① Schilf-Spiegel-Silhouette: **Note 4** — im 5×-Zoom sichtbar 2–3 Stufen an der
  Kontur (Kerbe, beidseitige Stufen, abgetreppter Fuß) statt glatter Slope;
  Schwäche: Stufen trägt nur 1/4 der gemessenen Schilfe (stepCounts [0,0,0,3]) —
  „Stufen auf weitere Schilfe ausweiten" als optionaler Nachbesser-Punkt notiert,
  kein Blocker.
- ② Oberste Dashes: **Note 4,5** — vorher weiche 3–4-px-Rampen, nachher 1–2-px
  gestufte Kanten, vergleichbar crisp mit der unteren hellen Reihe;
  Helligkeits-Staffelung erhalten (Peak 0.1437, Δ +0.0002).
- ③ 60-fps-Flicker: **Note 4** — deltaP95 0.0, kein Stroboskop-Fenster,
  Determinismus bitgleich.
- Erhalt-Bänder mit dem Bild vereinbar, Overview ohne Regression.
- Belege: `~/games/.evidence/m11-render3d-wasser-w4-fein/m11-wasser-w4-fein-nachher-kontaktbogen.png`,
  `~/tmp/m11-render3d-wasser-w4-fein/{blob-nachher-5x,dash-nachher-3x}.png`,
  nachher-w4-probe.json (gates.erhalt alle pass).

## Verifikation (Abschluss, 30.11.)
tsc rc=0 · Tests w4-fein 8/8 + Vorgänger 46/46 · Full-Suite 4441/4442 (1
Last-Flake-Timeout groundtex-chunkvariant, isoliert 10/10 — fremde Lane) ·
`npm run build` rc=0 · iGPU `Mesa Intel(R) Graphics (RPL-S)`, kein SwiftShader ·
Determinismus 2× bitgleich (vorher UND nachher) · water.ts-Edits gesamt: 2
Konstanten-Edit + 1 Korrektur einer verdrehten Return-Zeile vor dem ersten
Testlauf · Probe-Edits nach erstem Lauf: 1 (Zähler-v2, Budget 2).

## Offene Punkte
1. Stufen auf weitere Schilf-Spiegel ausweiten (art-director, optional, kein
   Blocker): aktuell trägt 1/4 der gemessenen Schilfe alle Stufen — Hebel wäre
   z. B. reedsWithStepFrac über weitere Horste im Raster; NUR mit eigenem
   Mess-Skript/Shot-Beleg angehen.
2. (w3-Punkt 4: Probe-`pass:false` des w2-internen 0.154-Gates bleibt strukturell —
   diese Lane nutzt ein eigenes Probe-Skript mit Briefing-Tor 0.05.)
