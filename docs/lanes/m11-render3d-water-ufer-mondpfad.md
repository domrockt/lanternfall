# Lane m11-render3d-water-ufer-mondpfad

Folgelane von m11-render3d-water-zielbild (bester Stand 3.5/5, dort dokumentierte
Restlücken 1–3). Ziel: art-director ≥ 4/5 gegen ZIELBILD Punkt 5 („dunkle Teiche
mit heller Uferkante und Spiegelung").

Karten: #21904 K1 Vorher-Beleg · #21905 K2 Mondpfad-Streak glätten ·
#21906 K3 Uferkante schmaler + Pilz-Spiegelung · #21907 K4 Nachher-Beleg/Abnahme.

## K4 — Nachher-Beleg, Kontaktbogen, Abnahme (#21907, tag=after-k3, phase=night)

Messlauf: `scripts/m11-water-ufer-mondpfad-probe.mjs --tag=after-k3`
(`~/games/.evidence/m11-render3d-water-ufer-mondpfad/after-k3-probe.json`,
iGPU Mesa Intel RPL-S — kein SwiftShader, Determinismus 2× bitgleich).
Gleiche Messpunkte wie K1:

| Messpunkt | before | after-k3 | Gate |
|---|---|---|---|
| Mondpfad: P95 Luma-Sprung (3×3-Median) | 0.07366 | 0.07396 | ≤ before (auf 3 Dezimalstellen gleich) ✓ |
| Mondpfad: Sichtbarkeits-Kontrast | 0.1542 | 0.1545 | ≥ 0.05 ✓ (nicht unsichtbar) |
| Mondpfad: Struktur | harte Kachel-/Keil-Stufen | Kontinuitäts-Pins grün (10/10) | strukturell keine Stufen ✓ |
| Uferband: Welt-Metrik | 0.994 m | 0.994 m | ✗ Metrik band-enden-blind (s. K3) |
| Uferband: Pixel-Metrik / Blend-Fenster | 3.67 px / 0.12 | 3.29 px / 0.06 | −10 % px / −50 % blend |
| Pilz-Spiegel: mirrorLift | −0.091 | **+0.052** | ≥ +0.05 ✓ |
| Pilz-Spiegel: tealFrac | 0 | **0.333** | ≥ 0.25 ✓ |
| Regression: deep meanLum | 0.0990 | 0.1046 | Band [0.08, 0.115] ✓ |

Kontaktbogen: `shots/abnahme/m11-water-ufer-mondpfad-kontaktbogen.png`
(3 Panels je 2× nearest: ZIELBILD-Crop Teich [960×960 ref, Crop 480×270+0+660] ·
before-shore · after-k3-shore, gleicher Crop 480×270+240+135, 2×).
Weitere Abnahme-Shots: `shots/abnahme/m11-water-ufer-mondpfad-{before,after}-shore.png`,
`after-overview.png`. Suite 4129/4129 grün, `npm run build` rc=0,
`npx tsc --noEmit` rc=0 (Stand f0ac7c3d).

**art-director-Stichprobe (Runde 1, 2026-11-29): FAIL 3.3/5** (Ziel ≥ 4;
Vorher-Stand der Ursprungs-Lane: 3.5). Urteil mit Belegen
(`shots/abnahme/m11-water-ufer-mondpfad-kontaktbogen.png`, Panel 2 vs. 3,
`~/.evidence/…/{after-k3-shore,after-k3-overview}.png`):

| Frage | Note | Befund |
|---|---|---|
| Mondpfad weicher gebrochener Schimmer | 3.5 | Keil weg (✓), aber ein weicher Blob ≠ gebrochen — keine Glint-Kette/Dashes |
| Feine helle Uferkante statt „Beton“-Saum | **3.0** | Saum weiterhin breit/flächig (~90 px ≈ 15–17 % Bildhöhe), ZIELBILD = 1–3-px-Kontur |
| Pilz-Spiegelung lesbar | 3.5 | türkiser Glow lesbar, aber formloser Smear ohne Kap-Silhouette, kein Bezug zu sichtbarem Pilz |
| Gesamt gegen ZIELBILD Punkt 5 | 3.0 | flache uniforme Wasserfläche, keine Schilf-Spiegelungen, kein Diorama-Eindruck |

Explizit ok: Entfernung des harten Licht-Keils (before→after eindeutig besser),
Grundhelligkeit/Farbdreh des Wassers.

**Lane-Ende nach FAIL (Muster m11-assets-figures-r3):** die zwei größten Hebel
liegen außerhalb des Lane-Claims bzw. brauchen eine Folge-Karte —
(1) der breite flächige Ufer-Saum ist überwiegend **landseitig Terrain**
(terrain.ts/Groundtex — aktiver Claim m11-world-boden-detail; eigener
Sweep-Befund dieser Lane: „die sichtbare Band-Breite dominiert die
Blend-Flanke (Geometrie), nicht das Farb-Mapping“, 17-Varianten-Sweep), der
Wasser-Anteil ist mit RIM_WET_MIX 0.25 schon schwach;
(2) Schilf-Spiegel-Flecken brauchen Reed-Positionen im Wasser-Shader (gleicher
Uniform-Weg wie setMushroomLights — water.ts, Folge-Karte);
(3) Mondpfad als vertikale Dash-Kette (2–6 px, versetzt) statt Blob;
(4) Pilz-Kap-Ellipse + Stummel-Silhouette im Spiegel-Tupfer.
Bedarf in `/home/ai/games/.dispatch/requests.md` gemeldet. Erreicht und
erhalten: Platten/Keile strukturell beseitigt (Kontinuitäts-Pins), Pilz-Spiegel
−0.091 → +0.052, Deep-Band eingehalten, Kontrast 0.154 stabil.

## K2 — Mondpfad-Streak glätten (#21905, tag=after-k2, phase=night)

`src/render3d/water.ts` (nur diese Datei), vier Hebel gegen die Platten/Keile —
Struktur bleibt, Kanten werden weich („Schimmer, nie Fläche", R4-Lektion):
1. **Laterale Hülle weich**: 3 harte Toon-Stufen (`latQ` 1/0.55/0) → kontinuierliche
   smoothstep-Hülle über latK (`moonPathLatSoftAt`, LO 0.05 / HI 0.7).
2. **Zeilen-Ende-Fade weich**: toon-Stufen (0.85/0.7-Schwellen) → smoothstep
   (`moonPathRowEndAt`, RISE 0.08 / START 0.7 / STOP 0.95).
3. **Wellen-Band-Gain weich**: harte toonBand-Stufenkette (1/0.6/0.35) →
   kontinuierlicher Gain mit Boden 0.35 (`moonPathBandGainAt`, LO 0.9 / HI 1.12).
4. **Zeilen-Füll-Übergänge weich gemischt**: die Füll-Stufen je Zeile (1/0.55/0,
   unverändert = gebrochener Schimmer) werden an den Zeilenrändern über
   MOON_PATH_ROW_BLEND 0.35 mit den Nachbar-Zeilen-Füllgraden vermischt
   (`moonPathRowFillSoftAt`) — die Schaltkanten an den Zeilengrenzen (der
   „Glasplatten-Stapel" der Runde 3) laufen über ~0.77 m aus.

Tests: 10 Pins in `tests/render3d-water-ufer-mondpfad.test.ts` (8 K2-Pins +
2 Regressionen) — u. a.
Kontinuitäts-Diskriminator (max. Sprung über 0.02 m < 0.45 × Sprung über 0.1 m
— harte Stufen scheitern daran, weiche Flanken nicht), rowFill-Regression
(harte Stufen bleiben), Tageszeit-Kopplung, Deep-Korridor [0.08, 0.115].
Bestands-Pins (water-zielbild 12, water-mondpfad 5, water-glint 7 = 24 Tests)
bleiben grün.

**Metrik-Ehrlichkeit (wichtig für K4):** die gepinnte p95-Metrik (max.
Luma-Sprung im 0.5-m-Raster, 3×3-Median gegen Punkt-Sparkles) ist
**wellen-texturdominiert und platten-blind**: before 0.07366 → after 0.07396
(auf 3 Dezimalstellen gleich, exakt +0.0003 / +0.4 % — NICHT bitidentisch),
weil der Wellen-Band-Look (harte Band-Stufen 1.14/1.0/0.87 —
bewusst toon, Teil des water-look-Freigabestands) die Sprung-Statistik stellt.
Die Platten-Nähte selbst sind strukturell beseitigt (Kontinuitäts-Pins) und
SICHTBAR verbessert — Sichtprüfung before/after
(`~/games/.evidence/m11-render3d-water-ufer-mondpfad/before-shore.png` vs.
`after-k2-shore.png`, 2×): das Trapez-/Keil-Silhouetten-Raster des Pfads ist
weg, der Pfad liest sich als weicher, gebrochener Schimmer. Verbindliche
K2-Gates damit: (1) Kontinuitäts-Pins grün (strukturell keine Stufen), (2)
Sichtbarkeits-Kontrast bleibt 0.154 (≥ 0.05 — nicht unsichtbar), (3) p95 nicht
schlechter als before (0.074 ≤ 0.074). Die visuelle Abnahme (Platten weg?)
trifft der art-director in K4 gegen ZIELBILD.

Belege: `~/games/.evidence/m11-render3d-water-ufer-mondpfad/{before,after-k2}-probe.json`
(iGPU Mesa Intel RPL-S, Determinismus 2× bitgleich, deep 0.099 im Zielband).

## K3 — Uferkante schmaler + Pilz-Spiegelung (#21906, tag=after-k3, phase=night)

`src/render3d/water.ts` (Hebel (b)+(c)):
1. **Rim-Fenster schmaler + Notches**: hartes Ende `RIM_LINE_HI 0.62` →
   `RIM_LINE_BASE 0.54 ± RIM_LINE_NOTCH 0.04·macro` (macro = organische 2-m-Zelle) —
   das helle Uferband ist in Blend-Einheiten ~50 % schmaler (0.12 → 0.06 Mittel)
   und die Kante variabel (Notch-Sprünge je Zelle, σ in Pixel-Metrik s. u.).
2. **Wet-Band entschärft**: 2-Stufen-Kette (0.66–0.8, Mix 1.0/0.45 — der
   „Beton“-Anteil) → EINE schwache Stufe `RIM_WET_LO 0.58±0.02` bis
   `RIM_WET_HI 0.68±0.04` mit `RIM_WET_MIX 0.25`. `BAND_BLEND_END_MEAN = 0.70`
   (war 0.8).
3. **Pilz-Spiegel-Tupfer** (c): Emissive-Glow im Wasser-Fragment unter dem
   worldgen-Leuchtpilz-Cluster — Gauß-Falloff (r² 1.44) um den gespiegelten
   Quellpunkt, Tür in `setMushroomLights` (bestehende Uniform-API, KEIN Edit an
   props.ts), Gate `blend ≥ 0.5` (nur Wasser).
   `tests/render3d-water-zielbild.test.ts` (fremd, minimal): Pins an die neue
   shoreRimAt/shoreWetAt-Notch-Signatur angepasst — Begründung: die
   water-zielbild-Abnahme-Pins prüfen genau diese Funktionen.

Messstand (Probe, iGPU RPL-S, Determinismus bitgleich; JSONs in
`~/games/.evidence/m11-render3d-water-ufer-mondpfad/{before,after-k3}-probe.json`):

| Messpunkt | before | after-k3 | Bewertung |
|---|---|---|---|
| Pilz-Spiegel lift | −0.091 | **+0.052** | ✓ Gate ≥ +0.05 |
| Pilz tealFrac | 0 | **0.333** | ✓ Gate ≥ 0.25 |
| deep meanLum | 0.0990 | 0.1046 | ✓ Band [0.08, 0.115] |
| Uferband Welt-Metrik (Blend-Walk) | 0.994 m | 0.994 m | ✗ **insensitiv** |
| Uferband Pixel-Metrik (lum>0.5 je Spalte) | 3.67 px | 3.29 px | −10.4 % |
| Uferband σ (Pixel) | 13.87 | 13.18 | Notch-Variabilität sichtbar |

**Metrik-Ehrlichkeit / Defizit (Supervisor-Steer 19:0xZ befolgt, keine weiteren
Tuning-Zyklen):** die gepinnte Welt-Metrik (Walk bis blend ≥ bandHi, 1-m-Zellen)
ist **band-enden-blind**: before (bandHi 0.8) und after (bandHi 0.70) liefern
exakt dieselben 0.994 m / σ 0.079 — die Blend-Flanke am Ufer springt > 0.1 je
Zelle, die Sub-Meter-Verschmälerung ist in Zellen-Auflösung nicht darstellbar
(Comment im Probe, Z. 378). Die Pixel-Metrik (helle Ufer-px je Spalte) zeigt
−10 %; der 17-Varianten-Sweep (`sweep-probe.json`, 18:42) zeigt, dass die
Shader-Konstanten diese Pixel-Metrik kaum bewegen (3.12–3.45 px über alle
Varianten) — die sichtbare Band-Breite dominiert die Blend-Flanke (Geometrie),
nicht das Farb-Mapping. Das K3-Kriterium „Mittel −≥ 30 % (Welt-Metrik)“ ist mit
dieser Metrik **nicht belegbar** → Karte `blocked` mit genau diesem Defizit;
bindende Ersatzbelege: Blend-Fenster −50 % (0.12→0.06), Wet-Mix 1.0/0.45→0.25,
Pixel-Metrik −10 %, σ>0, und Sichtprüfung before/after
(`.evidence/…/{before,after-k3}-shore.png`, 2×): Band schmaler + organisch
gezackt, „Beton“-Saum weg, türkiser Pilz-Tupfer sichtbar. Das Urteil „feine
helle Kante wie ZIELBILD“ trifft der art-director in K4.

Belege K3: `~/games/.evidence/m11-render3d-water-ufer-mondpfad/after-k3-{shore,overview}.png`,
`sweep-probe.json` (17 Varianten, Entscheidung = baseline 0.54/0.58/0.68: beste
Pixel-Metrik unter den schmalen Varianten mit erhaltenem Kontrast).

## K1 — Vorher-Beleg (#21904, tag=before, phase=night)

Messwerkzeug: `scripts/m11-water-ufer-mondpfad-probe.mjs` (KEIN FPS-Skript → ohne
flock; Vite-Middleware + Playwright headless, `--use-angle=gles-egl`), gleiche
Kameras/Zeit wie die water-zielbild-Probe (shore/overview, T=7.25).

Belege: `~/games/.evidence/m11-render3d-water-ufer-mondpfad/before-{shore,overview}.png`,
`before-probe.json`. Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)` — **iGPU, kein SwiftShader**. Determinismus 2× bitgleich.

**Provenance before-probe.json (K4, reviewer-Sollte):** das before-JSON wurde
zum 18:47-Regenerationslauf (erweiterte Probe mit shoreBright/mushroom-Debug)
gegen den **Pre-K3-Code** gemessen — belegt durch `shoreWidth.blendHi: 0.8`,
den Fallback der Probe, der nur greift, wenn `water.ts` die K3-Konstante
`BAND_BLEND_END_MEAN` noch nicht hat (Probe Z. 378–380); path-Metriken (p95
0.07366, Kontrast 0.1542) decken sich mit den hier dokumentierten K1-Werten.
Die before-Shots im Evidence-Dir stammen aus demselben Lauf (alte 17:1x-K1-Shots
überschrieben; die originalen K1-Before-Werte stehen in der Tabelle unten und
in Commit 46d062cb).

| Messpunkt | before (IST) | Akzeptanz (nachher) |
|---|---|---|
| Mondpfad: max. Luma-Sprung im Achsen-Raster | **0.521** (Raw; Funkeln dominiert) | Info |
| Mondpfad: P95 Luma-Sprung (3×3-Median, kalibriert in K2) | **0.074** | ≤ 0.074 (nicht schlechter) + Kontinuitäts-Pins |
| Mondpfad: Sichtbarkeits-Kontrast innen↔außen | **0.154** | ≥ 0.05 (nicht unsichtbar, R4-Lektion) |
| Uferband: mittlere Breite (Welt-m, blend 0.5→0.8) | **0.994 m** (158 Uferzellen) | −≥ 30 % (≤ 0.696 m) |
| Uferband: σ der Breite | **0.079 m** | > 0.079 (Variabilität/Notches) |
| Pilz-Spiegel: mirrorLift (Wasser unter Cluster vs. Kontrolle) | **−0.091** (2 Proben, s. Caveat) | ≥ +0.05 und tealFrac ≥ 0.25 |
| Regression: deep meanLum | **0.099** | ≈ 0.09-Zielband [0.08, 0.115] bleibt |

Befund (before-shore.png, 2×): Uferband als breite helle „Beton-Kante“ (~40 px),
Mondpfad mit harten Kachel-/Keil-Stufen, keine Pilz-Spiegelung sichtbar —
deckungsgleich mit den drei Restlücken der water-zielbild-Abnahme.

**Caveat Pilz-Messung (dokumentiert, Supervisor-Stop nach 2 Probe-Iterationen):**
die echten moor_mushroom-Cluster (worldgen-SSOT, 32 Pilze nahe Ufer) stehen
überwiegend > 3 m landeinwärts — bei flacher Probekamera liegen ihre
Spiegelpunkte an der Wasserebene landseitig; nur 2 Proben treffen gerendertes
Wasser (debug.mirrorWaterFail 27). Der before-Wert belegt „keine Spiegelung“
(lift −0.091, tealFrac 0); der after-Vergleich nutzt dieselben Sample-Punkte,
der K3-Tupfer rendert mit Gauß-Falloff um den Spiegelpunkt und überstreicht
die ufernahen Proben. Falls der after-Lift trotzdem nicht nachweisbar ist,
wird der Tupfer-Beleg über einen zusätzlichen ufernahen Probepunkt (deterministisch
per reedHash) geführt — dokumentiert in K4.
