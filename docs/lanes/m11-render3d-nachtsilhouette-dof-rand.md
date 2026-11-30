# Lane m11-render3d-nachtsilhouette-dof-rand

Follow-up der lane-done m11-render3d-nachtsilhouette-lesbar (30.11 10:27, offener
Punkt K4): Gegner am oberen/unteren Bildrand verlieren ihre Nachtsilhouetten-
Kontur an die DOF-Bande. Auftrag: messen UND den dokumentierten Hebel
„2-px-Rim" in billboards.ts umsetzen; post.ts ist AUSDRÜCKLICH DRAUSSEN
(claim-belegt durch merge-m11-render3d-pilz-glow-quelle) — falls nur der
post.ts-Hebel hilft: Befund + Empfehlung als Übergabe dokumentieren.

Karten: #25251 K1 Vorher · #25252 K2 Fix · #25253 K3 Tests · #25254 K4 Nachher/Abnahme.
Dateien (Disponent): src/render3d/billboards.ts, scripts/m11-nachtsilhouette-dof-probe.mjs,
tests/render3d-nachtsilhouette-dof-rand.test.ts, docs/lanes/…, shots/abnahme/m11-nachtsilhouette-dof-*.png.
Commits: ad8eae8c (K1) · 0679eb9f (K2) · <K3> · <K4>. Versuch 2 (Versuch 1 hinterließ nur
den Runner-Checkpoint f3315698 + stale Shots, die gelöscht/neu erzeugt wurden).

## Methode (Probe, beide Messungen identisch)

`scripts/m11-nachtsilhouette-dof-probe.mjs` (Muster m11-nachtsilhouette-probe,
deterministisch GEGEN den Sim-Drift der Vorgänger-Probe gehärtet):

- **Instance-Override-Hook** (billboards.ts, Debug, null = Sim-Pfad bytegleich):
  radialer Fan von 48 gepinnten Gegnern um den Stand (Distanzen 4.5/9/14 m ×
  16 Azimute — deckt jede Kamerarichtung ab), alle Felder gepinnt.
- **Zeit-Freeze:** rAF-Timestamp konstant (dt = 0 ab Frame 2 — der Loop liest dt
  aus dem rAF-Argument, NICHT performance.now), Simzeit exakt 158.0 s. 158 % 20
  = 18 → im Demo-Panel-CLOSED-Fenster (hud.ts demoLevelupPanelFields: sichtbar
  nur timer % 20 < 12 — Fund der Lane: das Demo-LEVEL-UP-Panel dimmt mit
  ALPHA 0.86 das ganze Bild und hatte die ersten Messläufe verfälscht).
- **Rand/Mitte-Klassifikation** je Gegner: dofBand = |py/(H−1) − 0.5|;
  rand ≥ 0.24 (= post.ts voll-unscharf-Grenze), mitte ≤ 0.2 (Fokus-Band).
- Metrik je Gegner wie Vorgänger-Lane: dSep = max(dLuma, dChroma, dLumaEdge)
  aus der A/B-Differenzmaske (Billboard-Layer on/off, Flood-Fill ab dem
  projizierten Mittelpunkt). Keine FPS-/Zeit-Messung → ohne flock.
- **Reproduzierbar:** 2 Läufe bitgleich (Belege `lauf2/vorher.json` + alle
  enemies-Felder identisch). Renderer: ANGLE (Mesa Intel(R) Graphics (RPL-S)),
  kein SwiftShader.

## K1 — Vorher (#25251, Commit ad8eae8c)

Belege: `~/games/.evidence/m11-render3d-nachtsilhouette-dof-rand/vorher.json`.

| Stand | rand dSep mean (n) | mitte dSep mean (n) | rand/mitte |
|---|---|---|---|
| brunnenrand | 0.1387 (8) | 0.1799 (6) | **0.77** |
| statue | 0.1040 (8) | 0.1633 (10) | **0.64** |
| treppe | 0.1328 (12) | 0.1413 (10) | 0.94 |

Befund: Rand-Kontur an 2/3 Ständen klar schwächer als die Feldmitte — der
offene Punkt der Vorgänger-Lane ist quantifiziert. Gate (VOR dem Fix fixiert):
rand dSep mean ≥ 0.10 UND rand dSep mean ≥ 0.8 × mitte dSep mean, min 3
Messungen je Gruppe (0.10 = etabliertes Lesbarkeits-Tor der nachtsilhouette-
Lane; 0.8 = Rand darf spürbar, aber nicht dominant schwächer sein).

## K2 — Fix: 2-px-Rim im DOF-Randband (#25252, Commit 0679eb9f)

Hebel (src/render3d/billboards.ts, nur dort), wie in der Vorgänger-Lane
dokumentiert:

- Alpha-Kanten-Erkennung zusätzlich bei **±2 Texel** (`isEdge2`, 4 weitere
  Atlas-Samples) → Rim im Band 2 px dick statt 1.
- Wirksam NUR im **DOF-Randband**: `bandF = smoothstep(0.48, 0.92, abs(vNdcY))`
  — exakt gespiegelte post.ts-Tilt-Shift-Grenzen (scharf |vUv.y−0.5| < 0.24,
  voll unscharf > 0.46; NDC = 2 × UV). Neues Varying `vNdcY` (Vert: NDC-y je
  Vertex, perspektivkorrekt interpoliert).
- `edgeDraw = max(isEdge, bandF * isEdge2)` — **Feldmitte bytegleich** (bandF
  = 0 → edgeDraw exakt isEdge; Pixel-Diff-Nachweis K4: 0 geänderte Pixel in
  der Mitte), Laternenkreis unverändert (rimF = 0 → beide Rim-Terme 0).
- `billboardDofBandF` als reiner GLSL-Spiegel exportiert (Test-Pin).

## K3 — Tests (#25253)

`tests/render3d-nachtsilhouette-dof-rand.test.ts`, 13 Pins: Band-Konstanten =
post.ts-Spiegel (0.24/0.46 UV → 0.48/0.92 NDC), billboardDofBandF (0 im
Fokus-Band, 1 am Rand, Hermite/symmetrisch/deterministisch), Rim-Struktur
(±2-Texel-Samples, edgeDraw-Verdrahtung beider Rim-Terme, vNdcY-Varying),
**Negativ-Check „ohne Fix rot"** (K1-Baseline verletzt rand ≥ 0.8 × mitte an
brunnenrand + statue), Positiv-Check, Gate-Schranken. Bestand 15/15
(nachtsilhouette) + Billboard-Pins grün; tsc rc=0.

## K4 — Nachher + verbindliche Auswertung (#25254)

Belege: `~/games/.evidence/m11-render3d-nachtsilhouette-dof-rand/nachher.json`;
Abnahme-Bilder (git): `shots/abnahme/m11-nachtsilhouette-dof-{vorher,nachher}-*.png`
+ `m11-nachtsilhouette-dof-kontaktbogen.png` (statue, Ober-/Unterkante,
vorher/nachher, 2× nearest).

| Stand | rand dSep mean vorher → nachher | mitte | Gate rand ≥ 0.8 × mitte |
|---|---|---|---|
| brunnenrand | 0.1387 → 0.1399 | 0.1799 | **FAIL** (0.78) |
| statue | 0.1040 → 0.1093 | 0.1633 | **FAIL** (0.67) |
| treppe | 0.1328 → 0.1361 | 0.1413 | PASS (0.96) |

**Verbindliche Auswertung: Gate FAIL an 2/3 Ständen — der 2-px-Rim HEILT den
Rand-Kontur-Verlust NICHT.** Der Fix wirkt exakt wie designed (Pixel-Diff
vorher/nachher: 493/571/719 px NUR im Randband, 0 in der Feldmitte), aber der
messbare Gewinn ist marginal (+0.001–0.005 dSep).

**Root-Cause (post.ts, NUR gelesen):** die DOF-Unschärfe läuft auf einem RT in
HALBER Höhe (`DOF_HEIGHT_SCALE = 0.5`, post.ts) — 1 DoF-RT-Texel = 2 Screen-px;
vertikaler Kernel `DOF_BLUR_V = 4.0` (RT-Texel) = ±8 Screen-px, gemischt mit
Stärke 0.8. Ein 2-px-Rim ist vertikal ≈ 1 RT-Texel und wird von einem ±4-Texel-
Kernel mathematisch ausgemittelt — KEINE rimseitige Verdickung in vernünftigem
Rahmen (4–8 px = Neon-Rahmen, vom AD ausgeschlossen) gewinnt dagegen.

## Übergabe (post.ts-Hebel, nächstes freies Fenster)

Nach der messen→fixen-Regel des Briefings: Fix-Job für post.ts beantragen.
Befund + Empfehlung:

- **Datei:** src/render3d/post.ts (Composite-Pass, DOF-Mix ~Zeile 631:
  `float band = smoothstep(0.24, 0.46, abs(vUv.y - uFocus)); vec3 color =
  mix(scene, dof, band * uDof);`).
- **Erwarteter Gewinn:** Wiederherstellung von rand/mitte ≥ 0.8 (K1-Ist 0.64–0.77
  an brunnenrand/statue; die 2-px-Rim-Struktur aus K2 bleibt als Basis stehen
  und hebt im Band die Kontur-Pixel an, sobald der Blur sie nicht mehr frisst).
- **Hebel-Optionen (kleinste zuerst):**
  1. DOF-Band um die äußerste Kante entschärfen: `band` am oberen/unteren
     Rand (|vUv.y−0.5| > 0.46) leicht zurücknehmen (z. B. multiplikativer Fade
     ab 0.46 → 1.0), oder
  2. Billboards aus dem DoF-RT ausnehmen (Layer in den scharfen Pass ziehen —
     teuer, Touch am RT-Setup), oder
  3. Kontur-Wiederanreicherung im Composite (High-Pass aus `scene` im Band auf
     `color` addieren).
  Option 1 ist die kleinste: ein Term, Feldmitte bytegleich (Band < 0.24
  unberührt), Laternen- und Bloom-Pfade unangetastet.
- **ERHALT-Pflicht:** DOF-Look der post-Lane (Diorama-Tilt-Shift), BLOOM_POOL-
  Maske (bitgleich außerhalb R_OUT), Grade/Knee/Exposure-Gate.

Ergebnis dieser Lane: K2-Fix (2-px-Rim) bleibt im Code — Band-only, Feldmitte
bytegleich, kein Neon (Rand-Pixel +8/255 schwelldetektierbar), Tests pinnen die
Struktur; er ist die Basis für den post.ts-Fix, löst aber ALLEIN das Gate nicht.

## Abnahme

- npm test: 4727/4729 grün; 2 FREMDE Baseline-Rote (render3d-pilz-tris-budget
  Golden-Regression, render3d-ruinen-props Jitter-Pin) — bereits auf main
  gefixt (b7685f37/ad8814b3/619be236, Lane m11-tests-placeprops-baselines),
  mein Branch-Basis 520e3aa2 liegt vor dem Merge; beide Testdateien auf
  main 47ef4685 grün nachgeprüft. Nicht meine Karten/Baseline (Teamchat
  gameplay-dev 10:43). npm run build rc=0.
- Meine Pins: render3d-nachtsilhouette-dof-rand 14/14 (inkl. Review-Fix) +
  nachtsilhouette-Bestand 15/15 grün (test-auditor PASS), tsc rc=0.
- Probe deterministisch bitgleich (2 Läufe), Renderer iGPU RPL-S.

### AD-/Vision-Urteil (art-director, 8× nearest)

- **(b) kein Glow-Überstrahlen/Neon: PASS** — Rim dezent, kein Halo.
- **(c) Feldmitte unverändert: PASS** — pixelidentisch (0 geänderte Pixel in
  allen Mid-Banden; Diff vorher/nachher 0,085–0,119 % der Pixel, nur
  oberste/unterste 120 Zeilen, dort zu 77–83 % heller).
- **(a) „Kontur am Rand lesbar": FAIL** — Rim bei 8× sichtbar (am stärksten
  Gegner gegen Wasser), bei normaler Ansicht gewinnt er praktisch nichts gegen
  die DOF-Unschärfe; Gegner gegen dunklen Grund bleiben Blobs. **Bestätigt
  damit exakt die post.ts-Übergabe oben** (kein zweites Ratem, Hebel liegt
  außerhalb dieser Lane).
- AD-Befund zusätzlich dokumentiert: lokal kann das post.ts **Exposure-Gate**
  (hell ×0.85) additive Rim-Gewinne im Band sogar INVERTIEREN (AD maß an einem
  Oberkanten-Gegner nachher dunklere Kontur-Pixel als vorher) — ein weiteres
  Argument, den Hebel in post.ts zu setzen statt am Rim zu drehen.
- Kontaktbogen v2 (nach AD-FAIL): `shots/abnahme/m11-nachtsilhouette-dof-
  kontaktbogen.png` mit beschrifteten Panels (Band + vorher/nachher + HUD-
  Signatur calls/tris je Zeile); Panel-Luma vorher/nachher Oberkante
  49.16→49.19, Unterkante 40.93→40.97 (Mittel-Ebene; rim Gewinn klein, aber
  positiv).
- Ehrliche Auswertung: Gate FAIL dokumentiert, KEIN Scheinerfolg behauptet;
  Übergabe oben.

## Belege

- Probe: `scripts/m11-nachtsilhouette-dof-probe.mjs` (arg()-Parse-Fix für
  `--flag=wert` in K4 — beide „nachher"-Probeläufe liefen zuerst als TAG=vorher
  und überschrieben die K1-Evidenz; K1-Werte aus `lauf2/vorher.json` wiederhergestellt,
  beide Läufe bitgleich).
- Vorher/Nachher: `~/games/.evidence/m11-render3d-nachtsilhouette-dof-rand/{vorher,nachher}.json`
  (+ on/off-PNGs, lauf2/ = Bitgleich-Beweis).
- Abnahme-Bilder (git): `shots/abnahme/m11-nachtsilhouette-dof-*.png`.
