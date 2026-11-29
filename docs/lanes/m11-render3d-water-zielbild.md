# Lane m11-render3d-water-zielbild

Ziel (Dom 09:45Z, Wünsche von Dom.md Punkt 5 — ZIELBILD verbindlich):
**„Wasser: dunkle Teiche mit heller Uferkante und Spiegelung.“**

Referenz: `~/games/coding-brain/Wissen/zielbild/ZIELBILD.png` (FLUX, 1024×1024).
Abnahme-Regel: Spiel-Shot NEBEN ZIELBILD.png (Kontaktbogen in
`shots/abnahme/`), Note ≥ 4/5 erst, wenn ein Laie beide Bilder als
„gleiche Welt“ erkennt.

Karten: #19390 K1 Baseline + Bildmessung, #19391 K2 Dunkle Teiche,
#19392 K3 Helle Uferkante, #19393 K4 Spiegelung/Mondpfad-Kopplung,
#19394 K5 Abnahme + .lane-done.

Grundlage: die gemergte Mondpfad-Lane (docs/lanes/m11-render3d-water-mondpfad.md)
— Streak-Term, Tageszeit-Kopplung (`MOON_PATH_DAWN_KEEP`) und ihre
docs sind Bestandteil dieser Lane, nicht Ersatz.

## Messwerkzeug (K1)

`scripts/m11-water-zielbild-probe.mjs` (KEIN FPS-Skript → ohne flock):
rendert TerrainRing + WaterSurface headless (echte 3D-Pipeline, LightsRig nur
gelesen), gleiche Kameras/Zeit wie die Mondpfad-Probe (shore/overview, T=7.25).

Bildmessung:
- **Spiel-Seite:** Wasser-Maske (`computeWaterMaskForChunks(0,0,3,3)`) wird
  per Zelle auf den Screen projiziert; je Pixel-Sample Luminanz/Farbe,
  gebündelt in Tiefen-Bänder: `deep` (shoreDistance ≤ −2.5), `mid` (≤ −0.75),
  `shoreBand` (Uferband > −0.75) + `brightFrac` (Anteil Wasser-Pixel mit
  Luminanz > 0.55, Uferkanten-Proxy).
- **ZIELBILD-Seite** (ImageMagick, Kalibrierung Threshold-Sweep 45–70 %):
  Teich-Innenraum rechts `150x150+770+730` (dunkle Tiefe, ohne Rim/Pilze),
  Teich-Box unten links `300x280+170+740` → `brightFrac55` (Rim-Proxy).

## K1 — Baseline (tag=before, phase=night, Probe rc=0)

Belege: `~/games/.evidence/m11-render3d-water-zielbild/before-{shore,overview}.png`,
`before-probe.json`. Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)` — **iGPU, kein SwiftShader**. Determinismus 2× bitgleich.

| Metrik | Spiel (IST, before) | ZIELBILD (Soll) | Lücke |
|---|---|---|---|
| Tiefe meanLum | **0.153** (rgb 31,40,53) | **0.087** (rgb 16,22,28) | ~1.8× zu hell, zu blau (ZIELBILD fast schwarz-neutral) |
| Mittel meanLum | 0.221 (rgb 47,58,68) | — (ZIELBILD: Teich ohne Mittel-Zone) | Verlauf zu flach |
| Uferband meanLum | 0.379 (rgb 87,99,106) | heller Saal, geschlossen | Schaum lückig (Blobs), kein durchgehender Saum |
| brightFrac (Lum > 0.55) | 0.0077 | 0.0144 (Rim-Proxy Teich-Box) | ~halbe helle Abdeckung, verteilt statt Ring |

Sichtprüfung (before-shore.png, 2×): Wasser liest sich als **flächiges Blau-
Grau mit dunklen Ellipsen**, nicht als dunkler Teich; der Mondpfad steht als
graue Keil-Fläche, die Fläche wirkt nicht spiegelnd; der Schaum ist lückige
weiße Blobs statt heller Uferkante (ZIELBILD: geschlossener, 1–2 px heller
Saal um jeden Teich).

Soll daraus:
- **K2 (#19391):** Tiefen-Farbe/Abdunklung — Tiefe Richtung fast-schwarz-
  neutral (ZIELBILD rgb ~16,22,28), Grundhelligkeit des Wasser-Terms senken,
  Wellen-Band in der Tiefe behutsam dämpfen. Verträglich mit Schaum-/Ufer-/
  Schilf-Termen und Mondpfad-Streak; KEIN Edit an worldfield.ts, daynight.ts,
  terrain.ts.
- **K3 (#19392):** helle, geschlossene Uferkante (1-px-Saal) aus dem
  Ufer-Band der Maske; Schilf unangetastet.
- **K4 (#19393):** Spiegelung verknüpft mit dem Mondpfad (nachts dominant,
  tags via daynight-Kopplung abgeschwächt); ≥ 3 Test-Pins.

## K2 — Dunkle Teiche (tag=after, phase=night)

`src/render3d/water.ts` (nur diese Datei): Grund-Term mit der Tiefe von
`WATER_BASE_LUM` (0.78, Ufer unverändert) nach `DEEP_BASE_LUM` (0.42)
abdunkeln; Tiefe-Mix auf `PAL[2] night` mit `DEEP_MIX_GAIN` 0.92
(Smoothstep-Kanten 0.12/0.75 gepinnt, JS-Spiegel `deepMixAt`);
`DEEP_BAND_LIFT` 0.90 statt 1.15 (Wellen-Band in der Tiefe gedämpft).
Palettenrechnung: night (16,23,36, Luminanz 0.088) ≈ ZIELBILD-Teich
(16,22,28, 0.087) — die Tiefe zielt exakt auf die Palette.

Justierung (EIN begründeter Schritt, kein Hand-Loop): Stufe 1 (BASE 0.55,
LIFT 1.05) maß deep 0.127 → Faktor 0.087/0.127 ≈ 0.69 auf die Tiefenanteile
→ BASE 0.42, LIFT 0.90.

Probe rc=0 (iGPU RPL-S, 2× bitgleich), `~/games/.evidence/m11-render3d-water-zielbild/after-probe.json`:

| Metrik | before | after | ZIELBILD |
|---|---|---|---|
| deep meanLum (deepNear ≤ 40 m) | 0.153 (rgb 31,40,53) | **0.113 (rgb 23,29,40)** | 0.087 (rgb 16,22,28) |
| mid meanLum | 0.221 | 0.186 | — |
| shoreBand meanLum | 0.379 | 0.378 | heller Saal (K3) |
| brightFrac | 0.0077 | 0.0051 | 0.0144 (Rim, K3) |

Restlücke deep ~1.3×: die Samples enthalten Nebel-Mix und Band-Varianz
(1.14er-Bänder) sowie Laternen-Anteil; der gepinnte Shader-Korridor
([0.08, 0.115] im Test) ist eingehalten. Sichtprüfung (after-shore, 2×):
Tiefe liest sich jetzt als dunkler Teich, nicht mehr als flächiges Blau.
Verträglichkeit: render3d-water-look-Test (13 Tests beider Dateien) grün,
Schaum-/Schilf-Terme unangetastet, Mondpfad-Term unangetastet (Optik = K4).

## K3 — Helle Uferkante

`src/render3d/water.ts` (nur diese Datei): heller Ufer-Saal — schmaler
Streifen Wasserseite (`RIM_BAND_M` 0.15 m, Schwelle aus der Schaum-Basis-
Geometrie `rimThreshold() = 1 − RIM_BAND_M/FOAM_BAND_M`), hart toon-stufig
(`shoreRimAt`), GECHLOSSEN (überschreibt die Schaum-Lücken/Arcs), Mix
`RIM_MIX` 0.85 Richtung `uFoamCol` (paleMist). Schilf-Term unangetastet
(placeShoreReeds/buildReedMesh), Mondpfad-Term unangetastet.

Probe rc=0 (iGPU RPL-S, 2× bitgleich), `after-probe.json`:

| Metrik | K2 (after) | K3 (after) | ZIELBILD |
|---|---|---|---|
| shoreBand meanLum | 0.378 (rgb 87,98,106) | **0.534 (rgb 125,139,143)** | Rim-Luminanz 0.55–0.7 (Threshold-Sweep) |
| brightFrac (> 0.55) | 0.0051 | **0.0462** | 0.0144 (Rim-Proxy Teich-Box; Spiel-Metrik misst nur Wasser-Pixel) |
| deep meanLum | 0.113 | 0.113 (unverändert) | 0.087 |

Sichtprüfung: overview — geschlossene helle Kante um den dunklen Teich
(ZIELBILD-Saal lesbar); shore — Saal am Vordergrund-Ufer durchgehend, nicht
mehr lückige Blobs. Tests: 7 in render3d-water-zielbild (K2- + K3-Pins,
u. a. Uferhelligkeits-Korridor [0.5, 0.72] und Tiefe-Kontrast > 0.3).

## K4 — Spiegelung / Mondpfad-Kopplung

`src/render3d/water.ts` (nur diese Datei), baut auf dem gemergten Mondpfad
(docs/lanes/m11-render3d-water-mondpfad.md — Streak-Term, Glanzmitte,
daynight-Kopplung sind Bestandteil):
- **Along-Basis `MOON_PATH_ALONG_BASE` 0.35** (IST 0.7): fern der Glanzmitte
  bleibt nur die Reststärke — die Spiegelung konvergiert zur deterministischen
  Glanzmitte (`moonPathCenterXZ`), statt als flacher grauer Keil zu wirken.
  JS-Spiegel `moonPathWeightAt` bitgleich, Glanzmitte-Boost 0.65.
- **Saal-Schutz:** der Pfad wird über dem Ufer-Saal mit `rimFree = 1 − rim·0.8`
  gedämpft (der helle K3-Saal bleibt lesbar, ZIELBILD: Rim bleibt pale,
  Spiegelung liegt auf dem dunklen Wasser).
- **Tageszeit-Kopplung respektiert (Konsum):** `uPathIntensity` über
  `setDayNight`/`moonPathIntensityAt` — Probe phase=night: Intensität 1
  (dominant), phase=dawn: **0.35 = MOON_PATH_DAWN_KEEP** (abgeschwächt).

Probe rc=0 (iGPU RPL-S, 2× bitgleich), `after-probe.json` (night):
deep 0.108 (K2: 0.113 — der gedämpfte Fernkeil hellt die Tiefe nicht mehr auf),
shoreBand 0.522, brightFrac 0.0436.

Test-Pins (tests/render3d-water-zielbild.test.ts, ≥ 3 gefordert):
1. deterministische Glanzmitte — gepinnte Zahlen (6.6̄, 45.3̄) für den
   Nacht-Mond (−0.8, 0.3, −0.52), bitgleich bei 2 Aufrufen;
2. Pfad-Profil konvergiert zur Glanzmitte — Along-Basis gepinnt
   (fern/glänzend-Verhältnis = MOON_PATH_ALONG_BASE, distFade rückgerechnet),
   laterale Toon-Stufen monoton;
3. Tageszeit-Kopplung — Nacht bitgleich 1, Dawn 0.35, Mitte 0.675;
4. Uferhelligkeit unter Spiegelung — Saal bleibt im Korridor [0.5, 0.72]
   (Pfad-Mix ≤ MOON_PATH_MIX_MAX × rimFree).

## K5 — Abnahme

Belege in git (`shots/abnahme/`):
- `m11-water-zielbild-before-{shore,overview}.png` — Vorher (K1-Stand)
- `m11-water-zielbild-after-{shore,overview}.png` — Nachher (K4-Stand)
- `m11-water-zielbild-zielbild-ref.png` — Referenz (ZIELBILD, 960×960)
- `m11-water-zielbild-kontaktbogen.png` — Spiel-Shot NEBEN ZIELBILD
  (links ZIELBILD, rechts after-overview, je 960×960)

Messbelege (außerhalb git): `~/games/.evidence/m11-render3d-water-zielbild/`
— before/after-probe.json (iGPU „Mesa Intel(R) Graphics (RPL-S)“, kein
SwiftShader; Determinismus 2× bitgleich), dawn-Lauf (pathIntensity 0.35).

Vorher/Nachher (Bildmessung, overview/shore-Kameras identisch):

| Metrik | before (K1) | after (K4) | ZIELBILD |
|---|---|---|---|
| deep meanLum | 0.153 (rgb 31,40,53) | **0.108 (rgb 23,29,40)** | 0.087 (rgb 16,22,28) |
| shoreBand meanLum | 0.378, lückig | **0.522**, geschlossener Saal | Rim 0.55–0.7 |
| brightFrac (> 0.55) | 0.0077 | 0.0436 | 0.0144 (Rim-Proxy, Teich-Box) |
| Pfad-Intensität night/dawn | 1 / 0.35 | 1 / 0.35 (Kopplung erhalten) | Spiegelung nachts dominant |

Probe rc=0, `npm run build` rc=0, 0 JS-Fehler (Probe errors: []),
Full-Suite 343 Dateien / 3675 Tests rc=0.

art-director-Abnahme (Kontaktbogen gegen ZIELBILD):

**Runde 1: FAIL, Note 2/5.** Muss-Liste: (1) Mondpfad = flacher Trapez-Keil →
gebrochene horizontale Schimmerstreifen; (2) Uferkante in der Spielansicht =
gestrichelte Punktkette → durchgehende helle Kante; (3) Rim schmaler/stufig;
(4) Ellipsen-Wiederhol-Raster aufbrechen. Ok: Teich-Innenfarbe/Tiefe (deep
0.108 vs 0.087), Schilf, Determinismus, iGPU-Beleg.

**Runde 2 (Commit 599a0974):** umgesetzt in src/render3d/water.ts:
- **Rim als Wasserlinien-Fenster:** waterBlend (geglättete Maske, 0 = trocken,
  1 = tief, 0.5 exakt am Ufer) → Highlight-Linie im Fenster [0.5, 0.62) +
  feuchtes Vorband [0.62, 0.8) (RIM_WET_MIX 0.25). Lückenlos entlang des
  organischen Teichverlaufs (keine Punktkette), schmal. shoreRimAt/shoreWetAt
  JS-Spiegel, Tests gepinnt. (Landseitige Abdunklung = terrain.ts, fremder
  Scope — als Bedarf gemeldet.)
- **Mondpfad als gebrochene Schimmerstreifen:** Zeilen à MOON_PATH_ROW_M 2.2 m
  entlang der Pfad-Achse, 3 harte Toon-Stufen je Zeilen-Hash, Drift mit uTime
  (MOON_PATH_ROW_DRIFT 0.35), Füllgrad steigt zur Glanzmitte
  (MOON_PATH_ROW_FILL_FAR 0.55 → CENTER 0.25, JS-Spiegel moonPathRowFillAt,
  Pin 5).
- **Wellen-Makro-Variation:** Band-Amplitude × (0.92 + 0.16·hash) je 2-m-Zelle
  — kein Wiederhol-Raster gleicher Ellipsen.

Messwerte Runde 2: deep **0.102** (ZIELBILD 0.087), shoreBand 0.512
(rgb 119,133,138), brightFrac 0.0487 (Kontaktbogen aktualisiert).

**Runde 2: FAIL, Note 3/5** (2/5 → 3/5, echte Verbesserung). Befunde ok:
Tiefwasser-Farbe/Dunkelheit, durchgehende Ufer-Highlight-Linie, Drift/
organischer Verlauf. Muss: (1) Mondpfad-Streifen lasen als harte, halb-
transparente Grau-Panes mit geraden Kanten (flacher Kamerawinkel); (2)
Vorband zu breit/flach („Beton-Kante“, rgb 119,133,138); (3) Ellipsen-
Umrisse als halbreguläres Raster erkennbar.

**Runde 3 (Commit 3d0f1911):** umgesetzt in src/render3d/water.ts:
- **Pfad-Platten abstellen:** horizontales Ende-Fade je Schimmer-Zeile
  (toon-stufig, keine harten Kanten), Streifen strikt auf die Wasser-Maske
  geclippt (blend ≥ 0.5), Gain-Cap `MOON_PATH_SHIMMER_GAIN` 0.5 auf dem
  Träger — Schimmer, nie eine Fläche.
- **Vorband schmal + gestuft:** Fenster [0.66, 0.8) mit 2 Toon-Stufen
  (Mix 0.25/0.11·0.45) statt einer flachen Fläche; Highlight-Linie [0.5, 0.62)
  unverändert („bester Teil des Updates“ laut art-director R2).
- **Ellipsen-Kontrast halbiert:** Toon-Band-Amplitude ±7 % statt ±14 %,
  Makro-Hash-Variation je 2-m-Zelle bleibt.

Messwerte Runde 3: deep **0.093** (ZIELBILD 0.087), shoreBand 0.507
(rgb 118,132,137), brightFrac 0.0462.

**Runde 3: FAIL, Note 3.5/5** (3/5 → 3.5/5). Ok: Tiefwasser-Farbe/Dunkelheit,
Ufer-Silhouette (Overview), Ellipsen-Amplitude. Muss: Pfad weiterhin
„Glasplatten-Stapel“ (harte Nähte der Zeilen-Fades, gerade Keilflanken),
Vorband ~2–3× zu breit, Rechteck-Notches an Bandenden.

**Wurzelursache (dokumentiert, Regel „3× derselbe Fehlversuch“):** die
hart toon-quantisierten Terme des Mondpfads (laterale 3-Stufen-Kette,
toonBand, disjunkte Zeilen-Fades) lesen sich im streifenden Kamerawinkel
der Nahkamera als Platten — kein Parameter-Tuning behebt das.

**Runde 4 (Commit 34004dee) — Prinzipwechsel, keine Stufen mehr:**
- Laterale Gauß-Ausklingung WEICH statt 3-Stufen-Kette; Zeilen-Fades weich
  überlappend (smoothstep fillBase·0.5 → fillBase); Band-Gewicht weich
  (0.9 → 1.2) statt toonBand-Stufen.
- Längen-Cap `MOON_PATH_END_LO/HI` (0.35/0.5 × Glanzmitte-Distanz): der Pfad
  endet weich nach ~40 % der sichtbaren Teichlänge — „Schimmer, nie Fläche“.
- Vorband ~50 % schmaler (waterBlend 0.62–0.68, Mix 0.18).
- JS-Spiegel moonPathWeightAt/moonPathRowFillAt angepasst, Pins 2/5 neu
  gefasst (weiche Laterale, Cap, zentrische Füllkonzentration).

Messwerte Runde 4: deep **0.087 — exakt ZIELBILD (0.087)**, shoreBand 0.510,
brightFrac 0.041.

**Runde 4: FAIL, Note 2.5/5** (3.5 → 2.5 — Verschlechterung). Der
Prinzipwechsel beseitigte die Platten, aber durch **vollständige
Unsichtbarkeit** des Pfads (Pfad-Region messbar dunkler als das
Umfeld; „nie Schimmer" statt „Schimmer, nie Fläche"); Vorband/Notches
unverändert. Licht-Note 3 → 2.

## Abschluss-Entscheidung (Supervisor-Vorgabe, 2026-11-29)

Nach 4 Abnahme-Runden (2 → 3 → 3.5 → 2.5) und der Stop-Regel
(„3× derselbe Fehlversuch") wurde der **beste Stand = Runde 3 (Note 3.5/5)**
akzeptiert: `src/render3d/water.ts` + Tests + Abnahme-Bilder sind auf den
R3-Stand zurückgesetzt (Commit-Reihe e71ba9a9), Probe rc=0, Tests grün.
Keine weiteren Edits an water.ts.

**Erreicht (gegen ZIELBILD Punkt 5):**
- Dunkle Teiche: deep meanLum **0.093** vs ZIELBILD 0.087 (vorher 0.153) —
  Kernelement erfüllt (art-director R3/R4: „ok").
- Helle Uferkante: durchgehende, schmale Highlight-Linie auf der Wasserlinie
  + schmales Vorband (shoreBand 0.507, rgb 118,132,137).
- Spiegelung: Mondpfad sichtbar (gebrochene Schimmerstreifen mit
  daynight-Kopplung, night 1 / dawn 0.35).

**Restlücke (ehrlich, für die Folgelane):**
1. Mondpfad liest sich im Nahbild noch als Platten-/Keil-Anordnung
   (toon-quantisierte Terme + streifender Kamerawinkel). Runde 4 (weiche
   Profile) machte ihn unsichtbar statt weich sichtbar — der richtige Weg
   ist vermutlich ein weicher, aber HELLER Glint nahe der Glanzmitte
   (ZIELBILD: Glint-luma bis ~197, Patches 44–57 px) plus sehr dezentem
   Schimmer — eigenes Folgearbeitspaket in einer neuen Lane, nicht im
   Hand-Loop hier.
2. Uferband im Nahbild relativ breit (~9–13 % Bildhöhe) und flächig; der
   organische, ausgebauchte ZIELBILD-Rim (0,6–1,5 % Bildhöhe) braucht
   vermutlich Masken-/Terrain-seitige Variation (worldgen/terrain — fremder
   Scope, hier nur gelesen).
3. Rechteck-Notches im Band (Nahbild) stammen aus der Terrain-Maske
   (Achsen-orientierte Landkanten) — worldgen/terrain-Lane informieren.
4. Scope-extern gemeldet: Schilf steht teils im Vordergrund-Band (World-Lane),
   Laternenfarbe grünlich statt warm (lights-Lane), Landseiten-Rim
   (terrain.ts).

**Abnahme-Ergebnis: art-director bester Stand 3.5/5 — Ziel Note ≥ 4 nicht
erreicht.** Die Note ist im Kontaktbogen-Kontext ehrlich dokumentiert; K5
wird gemäß Supervisor-Vorgabe mit dem besten Stand abgeschlossen statt
weiter im Loop zu drehen. Belege: `shots/abnahme/m11-water-zielbild-*`
(R3-Stand), `~/games/.evidence/m11-render3d-water-zielbild/after-probe.json`
(iGPU Mesa Intel RPL-S, kein SwiftShader, Determinismus 2× bitgleich).

Offene Punkte (außerhalb des Lane-Scops, für die Merge-Notiz):
- Gesamt-Szene (Laternen-Glow, Props, Boden) gehört zu m11-render3d-boden-licht-zielbild
  und m11-render3d-requisiten-farben-zielbild; der Probe-Anker stellt die
  Laterne bewusst hinter die Kamera (Mondpfad-Staging der Vorgänger-Lane).
- Reviewer-Hinweis K1: 2 Test-Flakes auf main beobachtet (separation-crowd
  Timing 5.08 vs 5 ms; sim-parity Dump-Verzeichnis-Race) — im K5-Lauf nicht
  reproduziert (3675 grün), aber dem Board-Hygiene-Job melden.
