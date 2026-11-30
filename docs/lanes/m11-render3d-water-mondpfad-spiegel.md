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
