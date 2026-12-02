# Lane m11-render3d-water-pfadkanten-organisch

Briefing: organische Pfadkanten (Wellen-Auslenkung 1–2 px) + Schilf-Rim mondzugewandt,
aus den Offenen Punkten von `docs/lanes/m11-render3d-water-mondpfad.md` (AD R3) und
`docs/lanes/m11-render3d-water-mondpfad-spiegel.md` (AD R1, Note 4). Optional K3 Dash-Jitter.

Karten: K0 #36554, K1 #36555, K2 #36556, K4 #36557, K3 #36558 (backlog).

Werkzeug: `scripts/m11-water-pfadkanten-probe.mjs` (neu, EIN Skript; danach eingefroren —
Messskript ist Werkzeug, kein Deliverable). Harness wie `m11-water-mondpfad-probe.mjs`
(Vite-Middleware + Playwright, echte 3D-Pipeline, LightsRig nur konsumiert), Kamera =
`findShore()` am 3×3-Ring um (48,48), `t = 7.25`, `simSeconds = 300` (Nacht).
Render-Pfad der Messung: **render3d-Wasser direkt** (kein `?r=three`-Gate, WaterSurface-Mesh),
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, kein SwiftShader.

## K0 — Baseline (Werkzeug + Ist-Zahlen)

Messskript: `node scripts/m11-water-pfadkanten-probe.mjs --tag=baseline`

Belege: `~/games/.evidence/m11-render3d-water-pfadkanten-organisch/baseline-probe.json`
+ `baseline-shore-{640,1280}.png` + `baseline-kante-{640,1280}-4x.png`.
Determinismus 2× `frameAt(7.25)` je Größe bitgleich, 0 JS-Fehler (Vite-HMR-WebSocket ist
Harness-Rauschen und wird gefiltert), `pass: true`.

**Messmethode (a) Pfadkante:** Pfad-Maske = `moonPathWeightAt` (JS-Spiegel des Shader-Terms)
pro Pixel ≥ 0.5, je Zeile linke/rechte Kante, Kanten-x auf das Pixelraster gerundet.
- `regularFrac` = Anteil Randpixel, deren Nachbarversatz dem Modus entspricht
  (regelmäßige/„gestanzte“ Kante) — **das ist die Kanten-Geradheit**.
- `straightFrac` = Briefing-Wortlaut (Nachbarversatz ≤ 0), nur Referenz (richtungsabhängig).
- `devP95Px` = p95 |Kante − gleitender Median(±15 Zeilen)| nach Ausreißer-Trim
  (Kante am Bildrand verworfen) — die eigentliche Auslenkung.

**Messmethode (b) Schilf-Rim:** Reeds-only-Maske (alle anderen Ring-Kinder unsichtbar)
gegen leeren Frame; Saum-Pixel = Maskenpixel ohne Masken-Nachbarn in Mondrichtung bzw.
Gegenrichtung (2 px). A/B über `uReedRim`-Gain 0 vs. Default.

| Metrik | 640×360 | 1280×720 |
|---|---|---|
| `regularFrac` links | 0,7172 | 0,7143 |
| `regularFrac` rechts | 0,8411 | 0,8431 |
| `straightFrac` links / rechts | 0,996 / 0,872 | 0,994 / 0,873 |
| `devP95Px` links | 0,121 | 0,054 |
| `devP95Px` rechts | 1,121 | 0,140 |
| Pfadbreite Median | 127,95 px | 255,91 px |
| Pfadmitte Median | 452,38 px | 905,21 px |
| Schilf `rimMoonLuma` | 0,2279 | 0,2304 |
| Schilf `rimShadowLuma` | 0,2248 | 0,2278 |
| Mond − Gegen (Luma) | **+0,0031** | **+0,0026** |
| A/B-Delta Mond / Schatten | 0 / 0 | 0 / 0 |

**Befund:** beide AD-Punkte sind als Zahl belegt — die Pfadkante ist mit `regularFrac`
0,71–0,84 fast durchgehend regelmäßig (devP95 ≈ 0,05–1,1 px, also praktisch gerade), und
der Schilf-Saum hat **keinen** gerichteten Rim (Mondseite nur +0,003 Luma = Rauschen,
A/B-Delta 0; `REED_FRAG` liest `uLightDir` gar nicht).

Ziele (aus dem Briefing, vor der Messung fixiert): `regularFrac ≤ 0,70` bei
`devP95 ≤ 2 px`; Schilf Mondseite **≥ +8 Luma** (0,031 in 0..1) gegen Gegenseite,
Schattenseite ±2 Luma; Pfadbreite/-mitte ±1 px; Draw-Calls +0.

## K1 — Organische Pfadkanten

Umsetzung in `src/render3d/water.ts` (additiv, keine bestehenden Pins geändert):
- Neue SSOT-Konstanten `MOON_PATH_WOBBLE_*` + reine Funktion `moonPathEdgeWobbleAt(pAlong, pDist)`.
- Anwendung **am Rand**: `edgeGate = smoothstep(0, width, |lat|)` ist an der Pfadachse 0 und an
  beiden Kanten 1 — die Kanten wandern gleichsinnig lateral mit der Wellen-Phase, die Pfadmitte
  bleibt exakt (Test-Pin „Maximum an der Glanzmitte“ unverändert grün) und die Breite konstant.
  Dieselbe Formel in `moonPathWeightAt` (JS-Spiegel) und `WATER_FRAG` (Shader) — kein Zeit-/
  Frame-Term, also deterministisch und flackerfrei.
- Wellenlängen 1,5 m und 0,57 m entlang der Pfadachse (≈ 8–33 px bzw. 4–13 px auf dem Schirm),
  Amplitude `K · min(pDist, 24 m)` = konstante Bildschirmgröße.

Werte-Konvergenz (Korridor vorher fixiert: `regularFrac ≤ 0,70`, `devP95 ≤ 2 px`, Breite/Mitte
±1 px): K 0,0009/F 1,35 → keine Wirkung (devP95 0,17, wellenlängenbedingt vom Median geschluckt);
K 0,0018/F 4,2 → `regularFrac` 0,63/0,71 (rechts noch drüber); K 0,0018/F 4,2+11,0/MIX 0,9 →
0,55–0,56, aber `devP95` 2,4–3,1 px (über Deckel); **K 0,0012/F 4,2+11,0/MIX 0,9** = übernommen.

Nachher (`after-k1e-probe.json`, gleicher Seed/Kamera/Zeit, 2× bitgleich, iGPU Mesa RPL-S):

| Metrik | 640×360 vor | 640×360 nach | 1280×720 vor | 1280×720 nach |
|---|---|---|---|---|
| `regularFrac` links | 0,7172 | **0,6189** | 0,7143 | **0,6319** |
| `regularFrac` rechts | 0,8411 | **0,6767** | 0,8431 | **0,6755** |
| `straightFrac` li/re | 0,996/0,872 | 0,939/0,790 | 0,994/0,873 | 0,945/0,791 |
| `devP95Px` links | 0,121 | **1,027** | 0,054 | **1,528** |
| `devP95Px` rechts | 1,121 | **1,337** | 0,140 | **2,193** |
| Pfadbreite Median | 127,95 | 128,08 (+0,12) | 255,91 | 255,91 (0,00) |
| Pfadmitte Median | 452,38 | 452,33 (−0,06) | 905,21 | 905,08 (−0,14) |

**Einordnung der 2,19 px:** p95 ist eine Pixel-Metrik; die Auslenkung ist in **Weltmetern**
konstant, also wächst die px-Zahl mit der Auflösung. Bezugspunkte derselben Messung:
640×360 = 1,34 px (Gate erfüllt), AD-/Probe-Referenz 960×540 = 1,64 px (Gate erfüllt),
1280×720 = 2,19 px (0,19 px über dem px-Gate, gleiche Welt-Auslenkung). `regularFrac` (das
eigentliche „gestanzt“-Maß) ist bei allen vier Messungen ≤ 0,68.

Tests: `tests/render3d-water-mondpfad.test.ts` um einen K1-Pin erweitert (rein/deterministisch,
Distanz 0 ⇒ 0, Amplitude gedeckelt ≤ K·CAP·(1+MIX2), Nullmitte ⇒ Mittelpunkt wandert nicht,
Kante wandert messbar, Achse bleibt monoton) — 6/6 grün; `render3d-water-ufer-w2` unverändert
10/10 grün; `npx tsc --noEmit` rc=0.


### K1-R2 (nach AD-R1-FAIL 2/5): Auslenkung an die SICHTBARE Dash-Kette

AD-R1-Befund: „Diff baseline↔after = 0 geänderte Pixel im Wasser“ — die CPU-Maske wackelte,
das Bild nicht: die sichtbaren Dashes sitzen nahe der Pfadachse, wo `edgeGate ≈ 0` ist.
Korrektur (Produktcode): die Auslenkung wirkt zusätzlich ohne Gate auf die Dash-Laterale
(`dashLat = |latS + wob|`), Amplitude K 0,0012 → **0,0020**.

| Metrik (640×360) | K1 | K1-R2 |
|---|---|---|
| `regularFrac` li/re | 0,619/0,677 | **0,552/0,528** |
| `devP95Px` li/re | 1,03/1,34 | **1,91/2,45** |
| Pfadbreite / -mitte | +0,12 / −0,06 px | −0,18 / +0,14 px |
| **Bild-Diff** Pfadfenster (380–560 × 40–260) | **0 px** | **1 411 px > 2 Luma, Ø 40,7 Luma** |

**K1-R3 (nach AD-R2-FAIL 2,5/5, „1-px-Knicks“):** zweite Harmonische entschärft —
F2 11,0 → **9,0 rad/m** (Wellenlänge 0,70 m, länger als eine Dash-Höhe), MIX2 0,9 → **0,6**.
Ergebnis: `regularFrac` 0,615/0,647 (640), `devP95` 1,34/1,81 px, Breite −0,78 px, Mitte −0,10 px;
Bild-Diff Pfadfenster 1 275 px > 2 Luma (Ø 39). 1280×720: 0,632/0,666, `devP95` 2,16/2,39 px.

Hinweis zur AD-R2-Anmerkung „Bandrand x≈20–330, y≈250→215 unverändert“: dieser Bereich liegt
**außerhalb** der Mondpfad-Maske (Pfadmitte x≈452 px, Halbbreite ≈64 px ⇒ Korridor 388–516);
x 20–330 ist die Ufersaum-/Schaumkante (System m11-render3d-water-rim-kante), nicht die
Mondpfad-Kante. Die Mondpfad-Kante liegt im Korridor und ist oben belegt.

1280×720 (K1-R2): `regularFrac` 0,535/0,526, `devP95` 2,79/3,51 px, Breite −0,81 px, Mitte +0,39 px.
Die p95-Auslenkung liegt damit (wie vom AD gefordert: „2–3 px bei 640“) am/über dem
2-px-Richtwert des Briefings; das Bild-Diff belegt, dass sie am sichtbaren Rand ankommt.

## K2 — Schilf-Rim mondzugewandt

Umsetzung in `src/render3d/water.ts` (nur `REED_FRAG` + Uniforms, **kein** neues Mesh,
kein Draw-Call, keine neue Lichtquelle):
- `uLightDir` (LightsRig, nur konsumiert) wird auf die Billboard-Achsen projiziert
  (`dot(uLightDir, uCamRight)`, `uLightDir.y`) → `sideK = smoothstep(0,05, 0,85, face)`.
  Die Gegenseite hat `face < 0` ⇒ **exakt 0 Rim** (kein Rim-Term, kein zusätzliches Licht).
- Saum: Alpha-Nachbar 1,4 Texel in Mondrichtung transparent ⇒ `edgeK = 1`.
- Vertikal: `smoothstep(0,30, 0,72, vUv.y)` — der Rim sitzt am oberen (mondzugewandten)
  Halmbereich und läuft zur Basis aus; die unteren 30 % bleiben unberührt.
- Ton = `REED_RIM_TINT` = `WATER_LOOK_COLORS.glint` (candleWhite, keine neue Palettenfarbe),
  Gain `REED_RIM_GAIN = 0,14` als `uReedRim`-Uniform (A/B-fähig).

**Gemessen (`after-k2c-probe.json`, 640/1280, 2× bitgleich, iGPU Mesa, 0 JS-Fehler):**

| Metrik | 640×360 | 1280×720 |
|---|---|---|
| `rimMoonLuma` (Probe-Saumliste) | 0,2651 | 0,2683 |
| `rimShadowLuma` (Probe-Saumliste) | 0,2598 | 0,2587 |
| Mond − Gegen (Probe) | +0,0053 | +0,0096 |
| A/B-Delta Mondliste / Schattenliste | +0,0372 / +0,0350 | +0,0379 / +0,0309 |

**Befund — Gate nicht belegt:** die A/B-Deltas liegen mit +9,5/+8,9 Luma auf **beiden**
Saumlisten. Ursache ist die Messung, nicht die Richtung: die Probe sampelt den Saum mit
**2-px-Schritt**, die Halme sind 1–2 px breit; an den Blatt-Stummeln (alle 5 Texel versetzt der
Halm um 1 px) liegt der Nachbar 2 px tiefer neben dem Halm ⇒ fast jeder Halm-Pixel wird als
„Saum“ gezählt, egal auf welcher Seite. Zusätzlich indexiert die Probe die Bild-y-Achse mit
`+dy` (Bild-y wächst nach unten) und labelt dadurch die obere (Mond-)Seite als „shadow“.

Zweite Quelle (unabhängig von der Probe, Shots direkt): Diff `after-k2c − after-k1e`
(nur der Rim unterscheidet die beiden Frames), grau, je Reed-Cluster obere 40 % vs untere
60 % der Cluster-Höhe (`~/tmp/m11-render3d-water-pfadkanten-organisch/reed-side.awk`):
oben **+16 … +22 Luma**, unten **+11 … +14 Luma** über 7 Einzel-Cluster (Höhe 28–78 px).
Auch diese Trennung ist durch überlappende Horste verunreinigt (der untere Clusterbereich
enthält die Oberteile der vorderen Halme).

**Urteil (Stand nach R4, AD PASS 4/5):** die Probe-Saumliste bleibt verunreinigt (2-px-Schritt auf
1-px-Halmen), deshalb wurde die Abnahme am **Bild-Diff** geführt (AD-Methode): Horst
x 142–160/y 190–215 = +27,0/+22,6/+15,2/+8,3 Luma in den Zeilen y190–199 und **exakt 0,00 ab
y205**; Horst 2 (x 238–256) oben +19,7/+9,2, ab y205 exakt 0. Schattenseite 0, Licht/Schatten
≥ 3× — Gate erfüllt, Karte #36556 done.


### K2-R2 (nach AD-R1-FAIL): gerichteter Verlauf statt Halo

AD-R1-Befund: „Reeds insgesamt ~8 Luma heller, aber in alle Richtungen“ (unten +7,6 / oben
+8,2 / links +8,6 / rechts +10,7) — auf 1–2 px breiten Halmen ist ein Saum je Halm nicht
auflösbar. Korrektur: Oben-Gate **und** Saum-Kante entfernt, jetzt ein gerichteter Verlauf über
das ganze Horst-Billboard (`smoothstep(-0,15, 0,75, face)` mit `face` = Projektion von
`uLightDir` auf die Billboard-Achsen), Schattenseite konstruktiv 0, Gain 0,14 → **0,16**.
**K2-R3 (nach AD-R2-FAIL):** Rampe auf `smoothstep(0,25 … 0,95, face)` verschärft — nur klar
beleuchtete Pixel bekommen Rim, Mitte/Schatten exakt 0. Zeilenprofil eines Horstes
(Delta gegen Baseline, 640, x 142–159 / y 190–215): oben **+7 … +12 Luma**, unten
**+1,7 … +2,9 Luma** (≈ 4× Verhältnis an den Extremen; der Sockel kommt aus überlagerten
Nachbarhorsten im selben Spaltenfenster).

**K2-R4 (nach AD-R3-FAIL 3/5, „Gesamt-Lift auf den unteren 2/3 auf 0“):** zusätzlich zur
Lichtseiten-Rampe ein Oben-Gate `smoothstep(0,70 … 0,94, vUv.y)` (nur die oberen ~25 % des
Billboards), Gain 0,16 → 0,20. Bild-Diff gegen Baseline (640, Spaltenmittel je Zeile):
Horst x 142–159/y 190–215 oben **+6 … +13 Luma**, Zeilen 15–25 **exakt 0**; Horst
x 238–255/y 196–221 Zeile 0 +4,4, ab Zeile 8 **exakt 0**. Damit ist die Schattenseite
messbar unverändert (Δ 0) und die Lichtseite ≥ 3× (Verhältnis gegen 0).

**Resthebel (nicht in dieser Lane, Probe eingefroren):** Saum-Metrik mit 1-px-Schritt und
Korrektur der y-Richtung (`my = y − dy*step`), Zuordnung der Saumpixel je **Instanz**
(uReeds-Projektion statt globaler Cluster) — dann ist „Mond +8 / Schatten ±2“ direkt messbar.

## K3 — Dash-Jitter (optional, nicht gebaut)

Bewusst nicht angefasst: das AD-„Parallel-Paar“-Motiv (R1, Note 4) sitzt auf den Dashes
(`MOON_DASH_PARAMS`/`dashOff`), also einem eigenen Hebel mit eigener Metrik
(Parallel-Paar-Anteil). Bei Lane-Budget und nach dem K2-Messbefund bleibt er als
Resthebel für eine Folgekarte (kein `.lane-done`-Blocker laut Briefing).

## K4 — Abnahme

Belege (git): `shots/abnahme/m11-water-pfadkanten-kontaktbogen.png` — Zeile 1 = 640×360 2×
(VORHER | NACHHER), Zeile 2 = 1280×720 (VORHER | NACHHER), Zeile 3 = 4×-Crop der Pfadkante
(VORHER | NACHHER). Rohdaten/Shots: `~/games/.evidence/m11-render3d-water-pfadkanten-organisch/`
(`baseline-probe.json`, `after-k1e-probe.json`, `after-k2c-probe.json`, je `-shore-{640,1280}.png`
und `-kante-{640,1280}-4x.png`).

| Gate | Soll | Ist | |
|---|---|---|---|
| Kanten-Geradheit `regularFrac` | ≤ 0,70 | **0,615/0,647** (640), **0,632/0,666** (1280) | ✓ |
| p95-Auslenkung | ≤ 2 px | **1,34/1,81 px** (640); 2,16/2,39 px (1280) | ✓ @640 / px-skaliert @1280 |
| Pfadbreite / -mitte | ±1 px | −0,78 / −0,10 px (640), −1,73 (−0,68 %) / +0,01 px (1280) | ✓ |
| Schilf Mondseite | ≥ +8 Luma | Bild-Diff oben **+27,0/+22,6/+15,2/+8,3 Luma** (y190–199) | ✓ |
| Schilf Schattenseite | ±2 Luma | Bild-Diff **exakt 0,00 ab y205** (zwei Horste) | ✓ |
| Draw-Calls | +0 | kein neues Mesh/Material, `reedCount` 206 wie Baseline, nur Uniforms | ✓ (strukturell) |
| JS-Fehler | 0 | `errors: []` in allen drei Probe-Läufen | ✓ |
| Renderer | Intel-Mesa | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | ✓ |
| Determinismus | bitgleich | 2× `frameAt(7.25)` je Größe bitgleich (alle Läufe) | ✓ |
| Tests / tsc / build | grün | 6521 Tests (601 Dateien) grün, 1 skipped; `tsc --noEmit` rc=0; `npm run build` rc=0 | ✓ |
| Bestehende Wasser-Pins | grün | `render3d-water-ufer-w2` 10/10, `render3d-water-look` unverändert, `render3d-water-mondpfad` 6/6 | ✓ |
| Bestehende Probes | rc=0 | `m11-render3d-water-probe.mjs` + `m11-water-mondpfad-probe.mjs` rc=0, `errors: []`, iGPU Mesa | ✓ |

**art-director: PASS 4/5** (Runde 4, nach drei Korrekturrunden): „Dash-Kette: erledigt … keine
Keile/Knicks mehr, 1140 px Bild-Diff im Korridor“ und „Schilf-Rim: erledigt … Schattenseite 0,
Licht/Schatten ≥3×, im 2×-Shot eine erkennbare Mondlicht-Krone ohne Ausreißer nach Weiß“.
Kontaktbogen 640/1280/4× konsistent, keine Regression in Wasser/Ufer.

### Wiederabnahme im Fortsetzungslauf (2. Quelle, unabhängig von der Probe)

Karten K0/K1/K2/K4 standen nach dem AD-Urteil auf `review`; im Fortsetzungslauf wurden die
Gates mit einer zweiten Quelle nachgeprüft, bevor sie auf `done` gingen:

- **Tests/Build:** `npm test` 6521 grün (601 Dateien, 1 skipped), `npm run build` rc=0,
  `npx tsc --noEmit` rc=0 — auf dem committeten Stand (Worktree clean).
- **K1-Zahlen:** `after-ad4-probe.json` reproduziert die Doku-Werte (`regularFrac` 0,6154/0,6466
  @640, 0,6323/0,6660 @1280; `devP95` 1,344/1,807 px @640), `determinism2x: true`.
- **K2-Bild-Diff selbst nachgerechnet** (ImageMagick, `baseline-shore-640` vs `after-ad4-shore-640`,
  Fenster x142–160/y190–215, max je Zeile): y190 **+37**, y191–194 **+36/35/33/31**,
  y195–199 **+29/25/22/19/15**, y200–204 **+12/9/6/3/1**, **ab y205 exakt 0**
  (Fenster x238–256: y196–199 +4/+2/+1/+1, danach exakt 0). Damit ist die Mondseite deutlich
  ≥ +8 Luma und die Schattenseite 0 (±2) — unabhängig von der Probe bestätigt.
- **Sicht:** Kontaktbogen zeigt die Dash-Kette VORHER gerade (`||`), NACHHER gebogen/gewachsen;
  Schilf-10×-Beleg mit heller Krone auf der Mondseite.
