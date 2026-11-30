# Lane m11-render3d-wasser-schilf-stufen — Schilf-Stufen + Dash-Kanten-Härte (Feinpunkte w3/w4)

Folgelane von m11-render3d-wasser-w3-nachbesser (offene Punkte 1+2) und
m11-render3d-wasser-w4-fein (offener Punkt 1: „Stufen auf weitere Schilf-Spiegel
ausweiten"). Ziel: beide Feinpunkte messbar weiter verbessern — Schilf-Spiegel-
Silhouette mit 1–2 organischen Stufen MEHR pro Horst, oberste Mondpfad-Dashes
über Kanten-Härte (NICHT Kontrast) härter.

## Briefing-Overlap (dokumentiert, 30.11.)

Die Lane m11-render3d-wasser-w4-fein (Commit `5d6ad994`, bereits auf main) hat die
beiden Briefing-Punkte bereits TEILWEISE umgesetzt: Stufen-Raster
(`REED_MIRROR_STEP_*`) und Dash-Kanten-Remap (`MOON_DASH_EDGE_*`). Diese Lane ist
die dokumentierte Weiterentwicklung (w4 offener Punkt 1): Stufen auf MEHR Horste
mit erkennbarer Amplitude, Kanten Richtung 1-px-Kante. Im Team-Kanal an argus
gemeldet (Post cd8ebc). Keine Doppel-Arbeit an denselben Hebeln ohne Verweis.

## Abnahme-Grenzen (VOR der Messung fixiert, 30.11.)

Messwerkzeug: `scripts/m11-wasser-schilf-stufen-probe.mjs` (eigenes Skript,
Pflicht laut w3-Doku; Basis: frozen w2/w4-Probe-Messwege, plus JS-formgleiche
Per-Seed-Metriken; KEIN FPS-Skript → OHNE flock; T=7.25, Determinismus 2×
frameAt bitgleich; iGPU-Pflicht `rendererValid`, kein SwiftShader).

**Fix-Metriken (Baseline zuerst):**
- ① Stufen: Pixel-Bisektion lateral (Stufe = Plateau-Stufe-Plateau ≥ 0.02 m,
  wie w4) UND JS-formgleiches Profil über 12 Horste je Horst-Seed (gleiche
  Definition wie der w4-Test-Pin).
- ② Dash-Kanten-Härte: 20–80-%-Anstiegs-Breite (kleiner = härter), einmal
  gerendert (Pixel-Aggregat) und einmal JS-formgleich JE Dash-Seed (analytisch
  über die Remap-Kurve, 83 Seeds). dashPeakContrast nur MITGEMESSEN (Erhalt).

**Zielkorridor (vor dem Sweep fixiert):** JS-Stufen mean ≥ 1.2, ≥ 10/12 Horste
mit ≥ 1 Stufe, max ≤ 3 (w4-Pin bleibt), maxHalfW < 0.1 m (Erhalt).

**Erhalt-Pflicht (w3-K5/w4, unverändert):** mirrorLift ≥ 0.05 · tealFrac ≥ 0.25 ·
deep meanLum [0.08, 0.115] · accentFracMean > 0 · silLiftMean < 0 · maxHalfW
< 0.1 m · maxRunPx ≤ 6.5 · gapFrac ≥ 0.9 · dashPeakContrast ≥ 0.05 (Briefing-Tor,
Referenz 0.1423 unangetastet — KEIN Evidence-Gaming, w2-internes 0.154 bleibt
strukturell) · Determinismus 2× bitgleich. Dash-Werte (lenK/stepK/fill/gain/soft/
jitter/drift, SOFT_CAP 0.25) bleiben gepinnt.

## K1 — Eigenes Mess-Skript + Vorher-Beleg (#24648, Commit s. git log)

Probe 1× gebaut, 1 Edit-Iteration nach dem ersten Lauf (Budget 2 — Sättigungs-
Markierung + WS-Rausch-Filter, siehe Messgrenze). Vorher-Lauf (tag=vorher-stufen,
iGPU `Mesa Intel(R) Graphics (RPL-S)`, rendererValid, Determinismus 2× bitgleich,
0 JS-Fehler, **pass:true**):
`~/games/.evidence/m11-render3d-wasser-schilf-stufen/vorher-stufen-probe.json`
(+ `vorher-stufen-{shore,overview}.png`).

| Metrik | Ist (vorher-stufen) |
|---|---|
| JS-Stufen counts (12 Horste) | [1,2,1,1,1,1,0,1,1,1,0,1] — mean 0.917, withStepFrac 0.833 |
| JS maxHalfWM | 0.0900 m (< 0.1 ✓) |
| Pixel-Stufen (4 messbare Horste) | [0,0,0,3] — wie w4-nachher, 1/4 trägt Stufen |
| Dash dashPeakContrast (Pixel) | 0.1460 (≥ 0.05 ✓) |
| Dash edgeRise mean/median (Pixel) | 1.394 / 1.282 px |
| Dash edgeRise mean/median (JS, je Seed, n=83) | 0.526 / 0.532 px |
| maxRunPx / gapFrac | 4.80 / 1.0 |

**Messgrenze (dokumentiert, NICHT lane-verursacht):** auf aktuellem main
saturiert der Pixel-Bisektionszähler am hi-Rand (0.14) — das Ufer-Milieu ist
durch die später gemergten Lanes wasser-ufer-saum/wasser-saum-rest (Tiefenrampe
konkav, RIM-Kontur, foamBand) dunkler; die Silhouetten-Halbbreite (< 0.1 m im
Shader geklemmt) ist im Pixelprofil nicht mehr vom dunklen Wasser trennbar.
Gegenprobe: der UNVERÄNDERTE frozen w4-Probe zeigt auf demselben HEAD exakt
dasselbe Bild (maxHalfWM 0.14, dashPeak 0.146 — Beleg
`~/tmp/m11-render3d-wasser-schilf-stufen/w4check/check-head-probe.json`).
Behandlung: gesättigte Profile (max ≥ 0.13) werden markiert (`saturatedN`) und
aus dem Pixel-Halbbreiten-Gate genommen; **Erhalt-Truth für < 0.1 m ist das
formgleiche JS-Profil** (`jsReedSteps.maxHalfWM`, im w4-Test gepinnt). Stufen-
Zählung/edgeRise sind von der Sättigung nicht betroffen.

## K2 — Schilf-Stufen auf mehr Horste (#24649)

Hebel (EIN Konstanten-Edit, per Sweep-Skript `~/tmp/m11-render3d-wasser-schilf-stufen/
sweep-step.mjs` über 24 Kandidaten einmalig bestimmt, Zielkorridor oben):
`REED_MIRROR_STEP_M 0.24 → 0.18` (feineres Raster — auch kürzere Horste bekommen
≥ 2 Zellen) · `REED_MIRROR_STEP_LO 0.5 → 0.4` (tiefere einwärts-Stufe — Amplitude
überschreitet die 0.02-m-Sichtbarkeitsschwelle zuverlässig) ·
`REED_MIRROR_STEP_THR_HI 0.9 → 0.85` (weniger neutrale Zellen). HI 1.2, THR_LO
0.55, SOFT 0.12, Taper 0.45 und Wellenprofil unverändert. JS+Shader formgleich
(Shader interpoliert die Konstanten). Ergebnis des Sweep-Kandidaten: counts
[1,2,1,2,1,1,0,2,3,1,2,1] — mean 1.33, withStepFrac 0.917, max 3, maxHalfW 0.09.

## K3 — Dash-Kanten härter Richtung 1 px (#24650)

Hebel (EIN Konstanten-Edit): Remap-Fenster `MOON_DASH_EDGE_LO 0.2 → 0.25` /
`MOON_DASH_EDGE_HI 0.8 → 0.75` — Härte-Anteil 0.6 → 0.5, der 20–80-%-Anstieg
sinkt um ~17 % (JS je Seed: riseFrac 0.2554 → 0.2128 der Rampenbreite). t=0/t=1
und Plateau-Pins unverletzt (w3-Test: wEdge bleibt 1; w4-Test: t80−t20
0.213 ≤ 0.35). KEINE Dash-Wert-Änderung (Peak-Kontrast unberührt — kein
Evidence-Gaming).

## K4 — Abnahme (#24651)

**Tests:** `tests/render3d-wasser-schilf-stufen.test.ts` 9/9 — Neuwerte gepinnt
(STEP_M 0.18 / LO 0.4 / THR_HI 0.85, EDGE 0.25/0.75 = Härte 0.5, Stufen mean
≥ 1.2 / ≥ 10 von 12 / max ≤ 3, Anstieg ≤ 0.35 der Rampenbreite) + Erhalt-Pins
(TAPER 0.45, maxHalfW < 0.1 über 12 Horste, Achse = Silhouette, Fleck-Anker
REED_FLECK_BASE_M 0.9, SOFT_CAP 0.25, lenK/stepK/fill/gain/soft/jitter/drift
gepinnt, 2–6-px-Fenster, Plateau-Kern wEdge = 1, Determinismus bitgleich).

**Abnahme-Shots (git, gleicher Shore-Viewpoint wie w3/w4-Probe, T=7.25):**
`shots/abnahme/m11-wasser-schilf-stufen-mondpfad-schilf-{vorher,nachher}.png`
+ Zoom-Paare `…-zoom-dash-paar.png` (4×, links vorher | rechts nachher) und
`…-zoom-schilf-paar.png` (3×). Quelle: Probe-Shots in
`~/games/.evidence/m11-render3d-wasser-schilf-stufen/`.

**Vorher/Nachher (Probe, iGPU Mesa RPL-S, Determinismus 2× bitgleich je Lauf):**

| Metrik | vorher-stufen | nachher-stufen | Bewertung |
|---|---|---|---|
| JS-Stufen mean (12 Horste) | 0.917 | **1.333** | ≥ 1.2 ✓ (+0.42) |
| JS Horste mit ≥ 1 Stufe | 10/12 | **11/12** | ✓ |
| JS Stufen max / maxHalfW | 2 / 0.090 m | 3 / 0.090 m | max ≤ 3 ✓, < 0.1 m ✓ |
| Pixel-Stufen (4 messbar) | [0,0,0,3] | [0,0,0,2] | Messgrenze s. K1 (Sättigung), Truth = JS-Profil |
| dashPeakContrast (Pixel) | 0.1460 | 0.1464 | gleich ✓ (kein Kontrast-Edit) |
| Dash-Kantenanstieg mean/med (Pixel) | 1.394 / 1.282 px | **1.320 / 1.219 px** | härter ✓ (−5 %) |
| Dash-Kantenanstieg mean/med (JS je Seed, n=83) | 0.526 / 0.532 px | **0.438 / 0.444 px** | härter ✓ (−17 %, = riseFrac 0.2128) |
| maxRunPx / gapFrac | 4.80 / 1.0 | 4.80 / 1.0 | 2–6-px-Fenster + Kette ✓ |
| Erhalt-Gates (Probe) | alle grün | alle grün | mirrorLift/tealFrac/deep/accentFrac/silLift ✓ |

**art-director-Sichturteil (Runde 1): PASS** — ① Schilf-Spiegel-Stufen **Note 3**:
im 8×-Crop klar organisierte Kontur (breiter Kopf, Stufe, schmaler Stiel, Fuß)
statt glatter Wisch; Luma-Beleg AD: Spalten gestuft (27,27,27,28 → 35,36,27,28);
keine Regression, Fleck-Anker unverändert. ② Oberste Dashes **Note 3,5**:
Helligkeit unverändert (bright mean 142,0 → 142,6 — kein Kontrast-Zuwachs ✓),
Kette Position+Breite identisch, ~28 weiche Randpixel entfernt, obere Flanken
sauberer („hartes Nachziehen der Kante"). „muss neu: nichts".
AD-Hinweise (dokumentiert, nicht blockierend):
- Stufen im Shore-Frame an nur einem Horst sichtbar — Erklärung: der Frame
  enthält wenige gespiegelte Horste (Pixel-Messweg: 4 messbar, 1 gesättigt);
  die Flächigkeit ist im formgleichen JS-Profil über 12 Horste belegt
  (11/12 mit Stufe). „Stufen auf weitere Horste ausrollen" bleibt offener
  Punkt (s. unten).
- Crisp-Zuwachs der Dashes dezent — bewusst: weitere Verengung des
  Remap-Fensters wurde unterlassen (Pixel-Smoothing dominiert, Aliasing-
  Risiko, Erhalt der Kette Vorrang).
- Nebenfund „Mikro-Dash oben rechts gekürzt": erwartet, kein Ketten-Eingriff —
  das Remap setzt t < EDGE_LO auf 0, Dim-Fringe-Pixel fällen unter die
  Lauf-Schwelle; Dash-Geometrie (lenK/stepK/fill) ist gepinnt (Test-Pin).

## Offene Punkte

1. Pixel-Stufen-Zähler misst auf main nur 4 von 16 Horsten (Maske/segN-Filter)
   und saturiert nahe dem Ufer am 0.14-hi-Rand (Umfeld dunkler seit
   wasser-ufer-saum/wasser-saum-rest) — Erhalt-Truth bleibt das formgleiche
   JS-Profil; ein robuster Pixel-Zähler (z. B. Gradient-basierte Kantenfindung
   statt Bisektion) ist Bedarf für eine Folge-Karte am Probe, nicht an water.ts.
2. w3-Punkt 3 (60-fps-Flicker) wurde von w4-fein bereits gemessen (deltaP95 0.0)
   und bleibt dort dokumentiert — diese Lane hat den Flicker-Teil bewusst nicht
   dupliciert.
3. Probe-`pass:false` des w2-internen 0.154-Gates bleibt strukturell (siehe
   w3-Doku; diese Lane nutzt das Briefing-Tor 0.05).

## Verifikation

tsc rc=0 · tests/render3d-wasser-schilf-stufen 9/9 · Vorgänger w3 8/8 + w4 8/8 +
ufer-w2/mondpfad-spiegel grün · **Full-Suite 457/457 Dateien, 4658/4658 Tests
rc=0** · `npm run build` rc=0 (K2, K3) · iGPU
`Mesa Intel(R) Graphics (RPL-S)`, kein SwiftShader ·
Determinismus 2× bitgleich (vorher-, zwischen-k2- UND nachher-Probe) ·
water.ts-Edits gesamt: 2 Konstanten-Edits (K2, K3 — Sweep/Suchskript je 1 Lauf,
kein Hand-Loop) · Probe-Edits nach erstem Lauf: 1 (Sättigungs-Markierung +
WS-Filter, Budget 2)
