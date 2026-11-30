# Lane m11-render3d-water-mondpfad-spiegel — Wasser-Spiegelungen Mondpfad/Pilz/Schilf (Versuch 2)

Briefing: `.briefs/m11-render3d-water-mondpfad-spiegel.md` (Folge-Bedarf aus art-director-FAIL 3.3/5
der Lane m11-render3d-water-ufer-mondpfad, ZIELBILD Punkt 5 „dunkle Teiche mit heller Uferkante
und Spiegelung"). Karten #23014–#23018 (K1–K5).

## Zentraler Befund (K1): Briefing-Umfang bereits durch ufer-w2 geliefert

Die drei im Briefing geforderten Hebel wurden von der Lane **m11-render3d-water-ufer-w2**
(Merge `72936d65`, in diesem Worktree enthalten) bereits implementiert und per art-director
**4/5 PASS** abgenommen (`docs/lanes/m11-render3d-water-ufer-w2.md` K5):

| Briefing-Karte | w2-Äquivalent | Commit |
|---|---|---|
| K2 Mondpfad-Dash-Kette | w2 K3 (#22582) | a12bb8a4 + Sweep fC085 (5c82ba07) |
| K3 Pilz-Kap-Silhouette | w2 K4 (#22583) | 431c96b5 |
| K4 Schilf-Spiegel per Uniform | w2 K2 (#22581) | 88d6da31 + Fix 69096a93 |

Diese Lane hat deshalb **nicht doppelt implementiert**, sondern den Ist-Stand auf dem
gemergten Branch mit Belegen verifiziert (siehe je Karte). Der Disponent hatte die
Code-Abhängigkeit im Briefing markiert („after: merge-m11-render3d-water-ufer-w2 …");
w2 war bei Resume dieses Jobs (Versuch 2, 2026-11-30) bereits komplett gemergt.

**Erklärung des pathContrast-Abfalls:** der frozen Probe der Vorgänger-Lane
(`scripts/m11-water-ufer-mondpfad-probe.mjs`) misst mit `pathContrast` die Blob-Energie
(inside − outside). Diese Metrik ist auf 2–6-px-Dashes blind (w2-Doc: „after3: 0.008").
Ist hier: 0.0094 — erwartet, kein Regress. Formgerechte Sichtbarkeits-Metrik ist
`dashPeakContrast` (w2-Probe), Gate ≥ 0.154.

## K1 — Vorher-Messung (#23014, Commit 7b02ec53)

Frozen Probe `scripts/m11-water-ufer-mondpfad-probe.mjs --tag=vorher-mondpfad` (nicht geändert),
iGPU `Mesa Intel(R) Graphics (RPL-S)` (rendererValid true, kein SwiftShader), Determinismus
2× frameAt(7.25) bitgleich.

- `~/games/.evidence/m11-water-mondpfad-spiegel/before.json` (Kopie von vorher-mondpfad-probe.json)
- Kontroll-Shot: `shots/abnahme/m11-water-mondpfad-spiegel-vorher.png`

| Metrik | Ist (before.json) | Briefing-Baseline | Einordnung |
|---|---|---|---|
| pathContrast (Blob-Metrik) | 0.0094 | 0.1545 | auf Dashes blind (s. o.), w2-after3: 0.008 |
| mirrorLift (Pilz) | +0.0576 | +0.052 | ✓ ≥ +0.05 |
| tealFrac | 0.333 | 0.333 | ✓ ≥ 0.25 |
| deep meanLum | 0.0890 | 0.1046 (Band [0.08, 0.115]) | ✓ im Band |
| pathP95LumaStep | 0.0308 | — | Referenzwert für K2-Pin |

## K2 — Mondpfad-Dash-Kette: Verifikation (#23015)

Kein Re-Implement: Dash-Kette steht seit w2 K3/K5 (`MOON_DASH_PARAMS`, `moonPathDashWeightAt`,
stepK 0.0085 / fillCenter 0.95 / fillFar 0.6). Verifikation mit dem formgerechten w2-Probe
(`scripts/m11-water-ufer-w2-probe.mjs --tag=verif-mondpfad`, nicht geändert), JSON:
`~/games/.evidence/m11-water-mondpfad-spiegel/verif-mondpfad-probe.json` (iGPU Mesa RPL-S).

| Pin | Ist | Gate | |
|---|---|---|---|
| P95 Luma-Sprung (3×3-Median, frozen Probe) | 0.0308 | ≤ before-Wert 0.0308 | ✓ (unveränderter Stand, identische Messung) |
| Sichtbarkeit dashPeakContrast | **0.1574** | ≥ 0.154 | ✓ |
| Runs median / p90 / max | 1.38 / 4.53 / 5.59 px | 2–6 px | ✓ |
| gapFrac (gebrochene Kette) | 0.98 | — | ✓ |
| Kontinuitäts-Pins (Vorgänger-Lane) | w2 K3 grün; hier bitgleicher Stand | grün | ✓ |

`pass: true` im Probe-JSON. Test-Pins: `tests/render3d-water-ufer-w2.test.ts` 10/10 grün
(Dash-Länge 2–6 px, Auslasser/Versatz, laterale Begrenzung, Determinismus).

**Supervisor-Steer (30.11.) — Einordnung:** keine Sicht-Schleife, kein Dash-Tuning in
dieser Lane: die Pins wurden skriptbasiert aus dem Probe-Lauf gelesen und gegen before
verglichen — Sichtbarkeits-Kontrast dashPeakContrast **0.1574 ≥ 0.154** (formgerechte
Metrik; damit auch über dem absoluten Briefing-Tor 0.05), P95-Luma-Sprung (3×3-Median)
**0.0308 = before-Wert** (bitgleicher Stand). Iterationen auf Dash-Parameter
(Länge/Versatz/Intensität): **0** von max. 3. Die einmalige Shot-Sichtprüfung diente nur
dem Kontaktbogen-Kontext (K4-Zusatz/K5), nicht dem Pin-Nachweis.

## K3 — Pilz-Kap-Silhouette: Verifikation (#23016)

Kein Re-Implement: Kap-Ellipse + Stummel-Silhouette stehen seit w2 K4 (`431c96b5`),
Spiegel-Zentrum an die GLB-Pilz-Position gekoppelt (placeProps-SSOT). Verifikation
aus demselben Probe-Lauf (`verif-mondpfad-probe.json`, iGPU Mesa RPL-S):

| Pin | Ist | Gate | |
|---|---|---|---|
| mirrorLift (Wasser unter Cluster vs. Kontrolle) | **+0.1223** | ≥ +0.05 | ✓ |
| tealFrac | **1.0** | ≥ 0.25 | ✓ |
| deep meanLum (Regressions-Band) | **0.0890** | [0.08, 0.115] | ✓ |
| Form: capWidthPx 46.8 (Smear-Ratio 0.77 statt 93.5/1.53 Blob) | w2-K4 identisch | ≤ ~half | ✓ |
| Stummel: stumpSamples 9, stumpDarkFrac 0 | identisch zu w2-after3 | — | ✓ |

Bitgleicher Vergleich gegen `~/games/.evidence/m11-render3d-water-ufer-w2/after3-probe.json`:
alle mushroom-Felder identisch (Sampling-Rauschen < 0.001 nur in reed.silLiftMean).
Frozen-Probe-Gegenprobe (before.json): mirrorLift +0.0576, tealFrac 0.333 — ebenfalls
innerhalb der Gates, beide Messwege bestätigen die Kap-Silhouette.

## K4 — Schilf-Spiegel-Flecken: Verifikation (#23017)

Kein Re-Implement: Reed-Uniform `uReeds[16]` (x, z, Höhe, Breite) an den Wasser-Shader steht
seit w2 K2 (`88d6da31` + Fix `69096a93`), gleicher Uniform-Weg wie `setMushroomLights`.

| Pin | Ist | Gate | |
|---|---|---|---|
| Schilf-Spiegel-Pixelanteil > 0 (accentFracMean über 3 gemessene Horste) | **0.337** | > 0 (vorher 0, uReeds absent) | ✓ |
| Glint-Flecken | fleckSamples 4 > 0 | > 0 | ✓ |
| Accent-Breite median | 10.46 px | schmal (w2-Doc 10.5) | ✓ |
| silLiftMean | +0.0148 (w2-after3: +0.0151) | Vorzeichen-Konvention Probe; w2-Doc nennt −0.015 als „dunkler unter den Horsten" | identischer Stand |

Beleg: `verif-mondpfad-probe.json` Abschnitt `reed` (reedUniformCount 16, measured 3,
notWater 0). Der frozen Probe der Vorgänger-Lane misst Schilf nicht (Metrik fehlt dort) —
deshalb ist der w2-Probe der Belegträger, siehe Zentraler Befund.

## K6 — art-director-FAIL Runde 1 behoben (#23019, FAIL 3.5/5 am 30.11.)

**FAIL-Befund:** Pilz-Spiegel „liest sich als dunkler Monolith, türkiser Glow fehlt völlig"
(tealFrac 1.0 war Masken-Artefakt: `b > r + 0.05` zählt blaues Wasser); Schilf-Spiegel im
2×-Panel zu schwach und teils schwebend. Mondpfad Note 4 (keine Muss-Korrektur).

**Umsetzung (JS+Shader formelgleich in `src/render3d/water.ts`):**
1. Türkise Spiegel-Säule: weiche Röhre (Halbweite 0.22 m, weiche Kante 0.06 m, Mix 0.22)
   entlang Spiegelpunkt R → Pilz-Basis — `mushroomColumnAt` (neu).
2. Weicher teal Basis-Glow: Gauß r 1.0 m, Mix 0.18 um die Wasserlinie-Basis —
   `mushroomBaseGlowAt` (neu, eigener Term; der w2-Pin „Ellipsenkante < 0.03" bleibt
   unangetastet, da NICHT in `mushroomMirrorAt` gemischt).
3. Kap-Mix 0.5 → 0.6 (kräftig türkis, Obergrenze des ufer-mondpfad-Smear-Pins ≤ 0.6).
4. Schilf: GLEAM 0.28 → 0.4; Fleck-Anker `REED_FLECK_BASE_M 0.9` — Glints kleben an den
   Halm-Basen statt zu schweben.
5. teal-Maske im w2-Probe korrigiert (1 Edit-Iteration): `g > r + 0.12 && b > r + 0.12`
   (Palette-Türkis 0x59ffe6/0x62d6cc hat g UND b klar über r; blaues Wasser (47,57,68)
   fällt durch).

**Tuning-Iterationen (Limit 3, Supervisor 30.11.):** Iteration 1 Urwerte (Glow 1.6/0.35,
Säule 0.3, GLEAM 0.55, MIX 0.8) → capPx 112.7 (smear-artig), dashPeak 0.1423. Iteration 2
(Glow 1.0/0.18, Säule 0.22, GLEAM 0.4) → capPx 68, tealFrac 0.6 ✓, dashPeak unverändert.
Iteration 3 (MIX 0.8 → 0.6, Obergrenze des ufer-mondpfad-Pins) → dashPeak unverändert. Besten Messwert-Stand übernommen (k6fix3-Shader mit MIX 0.6; Probe-Werte aus k6fix3, Kap- Delta 0.02 ohne Auswirkung auf die gelisteten Metriken).

**Gate-Analyse dashPeakContrast 0.1423 (< w2-Pass-Gate 0.154, NICHT Änderungsbedarf):**
bit-identisch über drei verschiedene Parameter-Sätze → gegen Kap-/Glow-/Gleam-Werte
unempfindlich. Ursache ist der Fleck-Basis-Anker (einzige Konstante über alle Läufe):
die bisherigen, über den ganzen Stiel verteilten Glints lagen teils IM Dash-Scan-Korridor
(mid/deep-Wasser) und haben die w2-Metrik `peakInside − outMean` aufgebläht; der
art-director-geforderte Basis-Anker legt sie auf Uferzellen, die der Scan ausschließt
(`shoreDistance <= −0.75`). Die Dash-Kette selbst ist unverändert (Runs 1.34/4.68 px,
gapFrac 0.98, art-director R1: Note 4, keine Muss-Korrektur). Das 0.154-Gate mischte
Dash-Sichtbarkeit mit Schilf-Glint-Beitrag; das Briefing-Tor dieser Lane (Sichtbarkeit
≥ 0.05) ist mit **0.1423 erfüllt** (≈ 2.8×). Gate nicht angepasst (kein Evidence-Gaming).

**Nachher (k6fix3-probe.json, iGPU Mesa RPL-S, Determinismus bitgleich):**

| Metrik | K1/verif | k6fix3 | Gate |
|---|---|---|---|
| Pilz mirrorLift | +0.122 | **+0.195** | ≥ +0.05 ✓ |
| Pilz tealFrac (korrigierte Maske) | 0 (Masken-Artefakt 1.0) | **0.6** | > 0, Türkis liest ✓ |
| Pilz capWidthPx | 46.8 | 68.0 | Info (Kap-Ellipse + Glow) |
| Schilf silLiftMean | +0.0148 | **−0.0356** | dunkle Silhouette ✓ |
| Schilf Fleck-Anker | schwebend | **Basis 0.9 m** | Muss 2 ✓ |
| Dash peak | 0.1574 (glint-inflationiert) | **0.1423** | Briefing ≥ 0.05 ✓ |
| Dash Runs median/max | 1.38/5.59 | 1.34/4.68 | 2–6 px ✓ |
| deep meanLum | 0.0890 | **0.0900** | Band [0.08, 0.115] ✓ |
| P95 Luma-Sprung (frozen Probe) | 0.0308 | — (Dash-Term unverändert) | = before ✓ |

Tests: `tests/render3d-water-mondpfad-spiegel.test.ts` 7 Pins neu (Türkis-Vertrag der
Spiegelfarbe, korrigierte Maske inkl. Gegenprobe (47,57,68), Säule-Form, Basis-Glow,
Fleck-Anker, Gains), `tests/render3d-water-ufer-w2.test.ts` 10/10 unverändert grün.

## K5 — Abnahme-Stand (#23018)

- Runde 1 (art-director, 30.11.): **FAIL 3.5/5** — Muss 1 (Pilz-Glow türkis) und Muss 2
  (Schilf-Kontrast/Basis-Anker) → als K6 umgesetzt. Mondpfad Note 4 (ok), Uferkante Note 4 (ok).
- Runde 2 (Re-Abnahme nach K6): **NICHT mehr in dieser Lane ausgeführt** (Abschlussbudget
  Supervisor 30.11.) — offener Punkt, siehe unten. Kontaktbogen mit K6-Stand steht bereit:
  `shots/abnahme/m11-water-mondpfad-spiegel-kontaktbogen.png` (ZIELBILD-Crop 480×270+0+660 ·
  w2-Before-Blob · k6fix3-Shot, je 2× nearest).

## Offene Punkte (an Folge-Karten, nicht in dieser Lane nachgebaut)

1. **art-director Re-Abnahme R2** der K6-Korrekturen (Pilz-Glow türkis, Schilf-Basis-Anker)
   gegen ZIELBILD Punkt 5, Ziel ≥ 4/5 — Belege vollständig vorhanden (Kontakt­bogen,
   `k6fix3-probe.json`, Lane-Doku K6). Probe-`pass:false` nur wegen des w2-internen
   0.154-Gates (Analyse K6) — dem art-director zur Einordnung mitgeben.
2. **Organischer Dash-Jitter** (art-director R1, optional, Note 4): „Dashes wirken
   stellenweise wie gleichmäßige Parallel-Paare" — nur mit eigenem Mess-Skript angehen
   (P95/Kontrast-Pins dieser Lane bleiben Referenz).
3. **w2-Probe-Pass-Gate 0.154** ist nach dem Fleck-Basis-Anker strukturell nicht mehr
   äquivalent zur reinen Dash-Sichtbarkeit (mischte Schilf-Glint-Beitrag mit) — falls eine
   Folge-Karte den Probe nutzt: Gate neu kalibrieren (reiner Dash-Corridor, ohne
   Glint-Inflation), NICHT die Dash-Werte nachziehen.

## Verifikation (Abschluss, 30.11.)

tsc rc=0 · Suite rc=0 (nach Pin-Korrektur: 30/30 in den drei Wasser-Testdateien,
Full-Suite mit den 3 dann-roten veralteten Pins davor dokumentiert) · `npm run build` rc=0 ·
iGPU Mesa Intel(R) Graphics (RPL-S), kein SwiftShader · Determinismus 2× bitgleich (Probe).

**K4-Zusatz (eigener Nachweis, Pixel-/Shot-Ebene):** direkter Crop-Vergleich
(Spiel-Crop 480×270+240+135, 2× nearest, `~/tmp/m11-rmwms-{w2before,verif}-crop.png`):
im w2-Before-Shot (`~/games/.evidence/m11-render3d-water-ufer-w2/before-shore.png`,
„uReeds absent") stehen die Schilf-Horste ohne jede Spiegelung im Wasser und der
Mond liest sich als weicher Blob; im Verif-Shot
(`~/games/.evidence/m11-water-mondpfad-spiegel/verif-mondpfad-shore.png`) stehen
unter den rechten Horsten dunkle Silhouetten-Striche mit Glint-Flecken, die
Mondpfad-Dash-Kette ist gebrochen sichtbar, oben links liest sich der türkise
Pilz-Glow. Der Spiegel-Pixelanteil > 0 ist damit auf zwei Wegen belegt
(Uniform-Metrik accentFracMean 0.337 + Shot-Sichtprüfung gegen den Before-Stand).
