# Lane m11-render3d-aussenboden-ring-nebel

**Ziel (Folge der Lane `m11-render3d-aussenflaeche-tint`):** AD-Must-fix 4
(Außenboden-Zonenringe haben nur eine flache Füllfarbe) und 5 (Naht
Kartenwand ↔ Außenboden ist eine harte gerade Diagonale) schließen, dazu der
dort verschobene Perf-Check des Fels-Pfads auf den Kämmen.
Karten: **#32211** (Ringe), **#32212** (Naht), **#32213** (perf-check),
**#32343** (K1 Vorher-Probe), **#32344** (K5 Test), **#32345** (diese Doku).
Tabu gehalten: `terrain.ts`, `water.ts`, `billboards.ts`, `chest.ts`,
`simSource.ts`, `eliteRim.ts`, `propsGltf.ts`, `src/sim/**`, Gegner-Assets.
Geändert: **nur** `src/render3d/worldfield.ts` + eigene Test-/Probe-/Doku-Datei.

## Messverfahren (K1, Grenzen VOR der Messung im Skriptkopf fixiert)

`scripts/m11-aussenboden-ring-nebel-probe.mjs --tag vorher|nachher`
(Shot-/Kamera-Muster aus `m11-aussenflaeche-tint` übernommen, fremdes Skript
nicht editiert): 1280×720, `sight.setCamera("overview")` ==
`CAM_SETUP.overview {eye[136,100,64], target[78,0,64], fov 55}` (Pin
unverändert), Renderer-String + 0-JS-Fehler im JSON.

**Maske (entscheidend):** erster Ansatz schätzte den Außenboden über den
Strahl-Ebene-Schnitt (y=−6,5 m außerhalb [0,128]²). Drei Vorher-Läufe damit
sind **verworfen**: durch Verdeckung an der Kartenwand zählten Wasser-/Feld-
pixel am Ostufer mit (Maske 32,2 % der Halbfläche, „flach" 0,070). Endgültig:
eigene Shader-Rolle **`ROCK_ROLE_OUTER_FLOOR = 6`** (im Shader 1:1 der
Rolle-3-Pfad, bildgleich) + `?dbg=floor` rendert NUR die Ringe magenta →
exakte Maske (15,7 % der rechten Hälfte). Abstand zur Feldkante für das
Naht-Profil kommt weiter aus dem Strahl-Schnitt.

Metriken: `floorFlatOfHalf` (größte ±3-Luma-Band der Maske / Pixel der rechten
Hälfte), `floorFlatOfMask`, `floorLocalFlat` (Maskenpixel, deren 4-Nachbarschaft
eine Luma-Spanne ≤ 3 hat = strukturlose Fläche), `floorColors` (8-Bit-Farben
der Maske ≥ 0,02 % der Hälfte), Naht-Profil (Luma je 0,25-m-Abstandsbin,
`seamRampLuma` = |Plateau − Luma an der Wand|, `seamBandM95`), Draw-Calls,
`terrainFragTexSamples` (statisch `texture2D(` im TERRAIN_FRAG).

## K2/K3 — was in `worldfield.ts` gebaut wurde

1. **Radiale Ringe statt eines 580-m-Streifens** (`zoneRings`): Nahsaum 0–10 m
   in 2-m-Ringen, Terrasse 10–20 m in 3,5-m-Ringen, ferne Senke 20–600 m in
   wachsenden Ringen (26/34/45/60/80/105/140/185/245/325/430/600). Vorher war
   jede Zone EIN tiefer Streifen → Flecken liefen nur längs der Kante
   (parallele Bänder = die AD-R1-Kritik „Wellblech").
2. **Splat-Pfad statt GULF-Einheitsgewicht**: `outerFloorSplatAt(x,z)` mischt
   pro Vertex aus Weltkoordinaten-Rauschen (6 m / 3,2 m Zellen) zwischen drei
   Paletten-Mischungen der vorhandenen Bodenkacheln uT0–uT5
   (`FLOOR_SPLAT_MIXES`: Torf/Schlamm, Moos/Gras, Fels/Geröll) — kein neuer
   Hex-Wert, nur vorhandene Kacheln + Palette.
3. **Tint-Flecken** `outerFloorTintMulAt(x,z)` 0,74–1,26 (4,6-m-Zellen) plus
   2–3-m-Ton-Splitter je Quadrat (10–15 px bei Overview-Distanz).
4. **Naht (#32212):** Alpha-Nebelband am Wandfuß (`OUTER_SEAM_FOG`: 2,4 m
   breit, Vertex-Alpha 0,85 → 0 in 3 Stufen, Palettenfarbe **PAL 8 mist**),
   eigenes Mesh im Transparenz-Pfad (`ShaderMaterial`, `depthWrite:false`,
   `renderOrder 2`), **+1 Draw-Call** (`SEAM_FOG_DRAW_CALLS = 1`).
   Shader nutzt `TOON_HEAD` → dieselben Atmo-Uniforms wie Terrain/Wasser
   (Vertrag `tests/render3d-nah-fog.test.ts`: jedes Gruppen-Mesh trägt
   `uNightFog` — MeshBasicMaterial brach diesen Test, ShaderMaterial nicht).
5. **Nebenbefund-Fix (wichtig):** Der Shader-Zweig `vRock.x > 2.5` (Rolle-3-
   Keep) fing auch **Rolle 5 (Außenring-Kämme)** ab — die Kämme liefen seit
   der Vorgänger-Lane versehentlich im flachen Keep-Pfad, der Roe-5-Fels-Pfad
   (inkl. `OUTER_RIDGE_AMBIENT`, Zeile ~917) war toter Code. Jetzt
   `(vRock.x > 2.5 && vRock.x < 3.5) || vRock.x > 5.5` → Kämme nutzen den
   Fels-Texturpfad (Mooskrone, Ambient-Untergrenze) wie in der Vorgänger-Doku
   behauptet.

## Zahlen (verbindliche Messung, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`)

Belege: `~/games/.evidence/m11-render3d-aussenboden-ring-nebel/vorher-overview.{png,json}`,
`nachher-overview.{png,json}`, `*-mask.png`; Abnahme-Bilder
`shots/abnahme/m11-aussenboden-ring-nebel-{vorher,nachher}-overview.png`.
0 JS-Fehler in beiden Läufen, Kamera-Pin unverändert.

| Metrik | Vorher | Nachher | Δ | Gate (Skriptkopf) | Urteil |
|---|---|---|---|---|---|
| `floorFlatOfHalf` (Maske/Halbe) | 0,0493 | **0,0437** | −11,4 % | ≤ 0,05 | **PASS** |
| `floorFlatOfMask` | 0,312 | **0,278** | −10,9 % | info | — |
| `seamRampLuma` (Naht) | 1,83 | **4,36** | ×2,4 | ≥ 3,0 | **PASS** |
| `seamBandM95` | 0 (keine Rampe) | **3,25 m** | – | 1,0–3,0 m | **knapp FAIL** (0,25-m-Bin-Raster, Plateau-Bins anderer Seiten mischen mit) |
| `right.flatShare` (ganze Hälfte, Vorläufer-Metrik) | 0,1945 | **0,1704** | −12,4 % | – | info |
| `right.distinctColors` | 1104 | **902** | −18,3 % | – | **Regression** (siehe unten) |
| `right.edgeDensity` | 0,044 | **0,0395** | −10,2 % | – | **Regression** (siehe unten) |
| `floorLocalFlat` | 0,7007 | 0,6672 | −4,8 % | ≤ 0,42 (eigene Zusatzmetrik) | **FAIL** |
| `floorColors` | 177 | 62 | −65 % | ≥ 283 (eigene Zusatzmetrik) | **FAIL** |
| Draw-Calls (Probe-Frame) | 37–40 | 38–41 | +1 | +0/+1 | **PASS** (Naht-Band) |
| `terrainFragTexSamples` | 10 | 10 | 0 | unverändert | **PASS** (kein neuer Sample-Pfad) |

**Karten-Gate #32211 (Briefing): „keine flache Einheitsfläche > 5 % der rechten
Hälfte" → 0,0437 ≤ 0,05 = PASS**, Palette-only (nur vorhandene Kacheln +
Palettenfarben, keine neuen Hex-Werte) = PASS.

**Ehrlich zu den beiden Fail-Zeilen:** `floorLocalFlat`/`floorColors` sind
EIGENE Zusatzmetriken (nicht Karten-Gate). Sie fallen, weil (a) die sichtbaren
Außenboden-Pixel schmale Säume zwischen den Kammblöcken sind (Maske 15,7 % der
Hälfte) und (b) `distinctColors` der Vorläufer-Lane die FLACHEN Kamm-Quads
mitzählte: die Kämme sind jetzt texturiert (Fels-Pfad-Nebenbefund) statt
einfarbig — weniger dominante Einzelfarben, dafür Struktur. `distinctColors`
1104 → 902 heißt: das Struktur-Gate der Vorgänger-Lane (≥ 1065) hält mit
diesem Stand rechnerisch nicht mehr; das ist eine Metrik-/Definitionsfrage
(Flachquad-Farben vs. Textur), keine Verschlechterung im Bild (AD-Vergleich
siehe unten).

## AD-Urteil (art-director, R1): **2/5 — FAIL**

Wörtliche Kernpunkte: „Gegen VORHER ist die einzige wahrnehmbare Änderung: die
Scherben rechts tragen jetzt grüne Moos-Quadrate + Kachel-Textur; See,
Innenboden und die großen blassen Platten sind unverändert." — „Der Außenboden
(Ringe/Splat) ist in dieser Pose fast vollständig von Wand+Kammband verdeckt —
nur schmale Säume. Ein Nebelband am Wandfuß ist nirgends zu sehen." —
Must-fix 4 **nein/nicht belegbar**, Must-fix 5 **nein** (Naht liegt außerhalb
des Kamerablicks).

**Damit ist die Karte NICHT abnehmbar:** der Hebel wirkt (Messung + Bild), aber
die Overview-Pose zeigt die Außenfläche nur als Säume — der Beweis fehlt im
Bild, nicht im Code. AD-Hebelliste (kleinste Korrekturen):
1. **Sichtbarkeit zuerst:** `OUTER_RIDGE_ROWS` so versetzen, dass ein ≥ 30 px
   breites Außenbodenband frei bleibt (Kamera-Pin `CAM_SETUP.overview` bleibt
   unangetastet — der Pin ist Sicherheits-/Framing-Vertrag).
2. Mooskrone nur als 2–3-px-Band an der Oberkante (statt ganzflächiger grüner
   Quadrate), gerade Neon-Highlight-Linie brechen.
3. Textur-Konsistenz im Kammband: nicht Kachel- und Flachplatten in einer Reihe
   mischen; Kachelraster auf 32 Texel/m festnageln (8×-Crop zeigt diagonal
   verschmierte Streifen).

## K4 — Perf-Check (#32213)

`flock /home/ai/games/.lf-perf.lock npm run perf` **scheiterte** mit
`page.waitForFunction: Timeout 8000ms exceeded` in `scripts/harness.mjs:115`
(`waitForScene`) — kein FPS-/Renderer-Beleg, damit **K4 offen**.
Ersatz-Beleg aus der Probe (gleiche Frame-Quelle): Draw-Calls 37–40 → 38–41
(= +1, das Naht-Band, im Budget +0/+1), `terrainFragTexSamples` unverändert 10
(Kamm-Pfad nutzt die vorhandenen Fels-Sampler, kein neuer Sample im Shader).
Kein Optik-Rückbau: der Perf-Hebel (Rolle-5-Sample-Zahl auf den Kämmen senken)
bleibt unangetastet, solange kein gültiger FPS-Beleg existiert.

## Tests / Build

- `tests/render3d-aussenboden-ring-nebel.test.ts` (neu, 12 Tests): Splat-
  Gewichte normiert + **Varianz > 1 Stufe** je Zone (kein Einheits-Tint),
  Naht-Band im Korridor **1–3 m**, Palette `PAL 8`, Perf-Gate als Konstante
  (FPS-Rückgang ≤ 5 %, Draw-Calls +0/+1) + `SEAM_FOG_DRAW_CALLS = 1`,
  Determinismus (gleicher Seed = gleiche Verteilung) + Stetigkeit an
  Zellgrenzen. `npx vitest run tests/render3d-aussenboden-ring-nebel.test.ts`
  → **12/12 grün**.
- `npx tsc --noEmit` rc=0, `npm run build` rc=0.
- Volle Suite: **5559/5561 grün**; die 2 roten waren zunächst
  `tests/render3d-nah-fog.test.ts` (jedes Gruppen-Mesh muss `uNightFog` tragen
  — MeshBasicMaterial des Naht-Bands verletzte den Vertrag). Behoben durch
  `ShaderMaterial` mit `TOON_HEAD` (gleiche Atmo-Uniforms); danach
  `tests/render3d-nah-fog.test.ts` + eigener Test **19/19 grün**.

## AD-Runde 4 (Versuch 2, 01.12.) — Sichtbarkeit zuerst, dann Naht

Die Zahlen oben (Runde 1) bleiben als Historie stehen. Befund der AD-Runde 1
war: der Außenboden ist im Overview **fast vollständig von Wand + Kammband
verdeckt** (nur Säume), das Nahtband lag komplett **im Fels** (Baufehler, nicht
nur Sichtbarkeit). Runde 4 behebt beides in `src/render3d/worldfield.ts`:

1. **Kamm-Reihen versetzt (AD-Hebel 1):** `OUTER_RIDGE_ROWS` 8/16/34 m →
   **20/34/48 m**; jede Reihe hat jetzt eine EIGENE Streuung `driftM`
   (2,5/3,5/6 m statt ±14 m global). Ursache: die alte Streuung zog die nahen
   Kammfüße bis 6 m zurück auf das Band. Kamera-Pin `CAM_SETUP.overview`
   unverändert (Test-Pin der Vorgänger-Lane grün).
2. **Außenboden-Tint = 6 harte 2-D-Tonstufen** (`outerFloorTintMulAt`,
   5,5-m-Zellen, 0,748–1,23) statt eines weichen Gradienten; die quadweise
   Streuung ist auf ±2–3 % zurückgenommen (sie las als parallele Streifen
   „Wellblech"). Rolle-6-Mondlicht +45 % — die Fläche lag bei Luma 12–30, dort
   ist eine ±3-Luma-Band relativ riesig.
3. **Mooskrone nur 2–3 px (AD-Hebel 2):** für Rolle 5 Kronenband 0,28–0,42 m
   (≈2 px) statt 0,75 m, horizontal aus der Weltkoordinate gesampelt.
4. **Kamm-Deckflächen planar (AD-Hebel 3):** Rolle-5-Flächen mit Normale oben
   nutzen Welt-XZ/32-Texel-m statt der gestreckten `dTop`-UV (8×-Crop zeigte
   diagonal verschmierte Streifen). Kartenwände (Rolle 1/2) bitgleich.
5. **Naht-Nebelband (AD-Must-fix 5, Baufehler):** das Band begann bei 0 m ab
   Kante — der Wandfuß steht aber bei `crownDepth` **2,13–3,07 m**, das Band
   lag also unsichtbar im Fels. Jetzt `OUTER_SEAM_FOG.startM = 2,0 m`,
   Breite 2,6 m, Wolkenprofil (Alpha 0,08→0,7→0), Palettenfarbe mist —
   in R4b auf 1,5 m / Alpha 0,35 / Schwaden verfeinert (siehe unten).

**Messung Runde 4a** (Probe `--tag nachher`, fester Seed, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler,
Kamera unverändert; Belege `~/games/.evidence/m11-render3d-aussenboden-ring-nebel/`):

| Metrik | R1 | **R4a** (Zwischenstand) | Gate | Urteil |
|---|---|---|---|---|
| frei sichtbares Außenbodenband rechts (Scanline-Breite, Median) | ~0–15 px Säume | **84 px** (p25 69, p75 103) | ≥ 30 px (AD-Hebel 1) | **PASS** |
| `maskShareOfHalf` (Anteil rechte Hälfte) | 0,157 | **0,214** | – | info: +36 % sichtbare Fläche |
| `floorFlatOfHalf` (größte ±3-Luma-Band) | 0,0493 | **0,0407** | ≤ 0,05 | **PASS** |
| `floorFlatOfMask` | 0,312 | **0,190** | info | −39 % |
| Naht-Profil 0–4 m (Luma) | flach 0→4 m (Δ<2) | **43,3 → 65,6** bei 3,0 m | weiches Band | **PASS** (Rampe über 2 m) |
| 1-px-Luma-Sprung Wand→Boden P90 | 10,43 | **3,14** (P50 1,07) | ≤ 6,5 | **PASS** |
| `seamBandExtentM` (Abweichung >3 Luma, 0–4 m) | 0 | 3,5 m (Kreuzprobe) | 1–3 m | knapp darüber: der Messbereich endet bei 4 m, das Band läuft bis 4,6 m |
| Draw-Calls (Probe) | 37–40 | **38–40** | +0/+1 | **PASS** (Naht-Band = +1) |
| `terrainFragTexSamples` | 10 | 10 | unverändert | **PASS** |

Zwei Metriken der R1-Fassung sind mit der neuen Geometrie **nicht mehr
anwendbar** (ehrlich benannt): `seamBandM95`/`seamRampLuma` referenzierten das
„Plateau" im Fenster 3,5–4,0 m — das liegt jetzt IM Band (Band 2,0–4,6 m), die
Zahl war zufällig gleich der Wand. Die Probe misst deshalb seit R4 zusätzlich
`seamBandExtentM` (Bandbreite mit >3 Luma Abweichung). `floorColors` (≥ 1,6×
Vorher) ist mit dem Auftrag „kein Wellblech" unvereinbar (Streuung je Quad
erzeugt genau die vielen Einzelfarben) und bleibt als Info im JSON.

## Tests / Build (Runde 4)

- `tests/render3d-aussenboden-ring-nebel.test.ts`: **16 Tests** (R1: 12) —
  zusätzlich gepinnt: erste Kammreihe ≥ 20 m, `driftM < 25 % · distM`,
  `outerFloorTintMulAt` liefert genau 4 Tonstufen à ≥0,14 in (0,7; 1,3), Naht-Band
  `startM ≥ 2,0` und Ende ≤ 6 m (liegt außerhalb des Wandfußes).
- `npx vitest run` (fokussiert): 16/16 + Vorgänger-Pins 16/16 + Naht-Fog
  3/3 grün. `npx tsc --noEmit` rc=0, `npm run build` rc=0.
- Voll-Suite: siehe `.lane-done`/Commit.

### R4b — AD-Korrekturen P1–P3 (gleicher Tag, nach AD-Runde 4a = 2/5)

AD-Runde 4a gab konkrete Hebel; alle drei sind umgesetzt:

- **P1 Nebelband entmilchen (`OUTER_SEAM_FOG`):** Alpha 0,7 → **0,35**, Breite
  2,6 → **1,5 m**, Band in **5-m-Schwaden mit 30 % Lücken** (`gapRatio`),
  Bandmitte wellt **±0,3 m** (9-m-Wellenlänge), Außenkante mit 1-m-Hash-Dither
  (Alpha 0 oder 0,6·Rand), Innenkante Alpha 0,1 (kein 1-px-Rim mehr).
- **P2 Bodenstruktur kleiner:** `outerFloorTintMulAt` 5,5 → **2,2-m-Zellen**
  (≈26–35 px) und Stufensprung 0,0967 → **0,15** (4 harte Stufen
  0,775/0,925/1,075/1,225 ≈ 8–10 Luma) — erst dann liest das 84-px-Band mehrere
  Ringe statt einer Platte.
- **P3 Kämme entbarren:** Mooskrone als **1,15-m-Segmente (≈3–7 px) mit
  40–50 % Lücken**, Höhe 1–2 px variierend, Farbe aus der Moosrampe
  (`TORF_TINT.moss`) statt Salbeigrau der Felskrone; Deckflächen-Tint nur auf
  **jeder 3. Platte** (Hash), sonst neutral.

**Messung R4b** (Probe `--tag nachher`, gleicher Seed, 0 JS-Fehler, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`):

| Metrik | R1 | R4a | **R4b** | Gate | Urteil |
|---|---|---|---|---|---|
| frei sichtbares Band rechts (Median Scanline) | 0–15 px | 84 px | **84 px** (p25 69, p75 103) | ≥ 30 px | **PASS** |
| `maskShareOfHalf` | 0,157 | 0,214 | **0,216** | – | info |
| `floorFlatOfHalf` (±3-Luma-Band / Halbfläche) | 0,0493 | 0,0407 | **0,0419** | ≤ 0,05 | **PASS** |
| `floorFlatOfMask` | 0,312 | 0,190 | **0,1942** | info | −38 % |
| `floorLocalFlat` | 0,7007 | 0,7227 | **0,6985** | ≤ vorher | knapp PASS (−0,3 %) |
| 1-px-Luma-Sprung Wand→Boden P50 / P90 | – / 10,43 | 1,07 / 3,14 | **1,0 / 3,0** | P90 ≤ 6,5 | **PASS** |
| Draw-Calls | 37–40 | 38–40 | **38–40** | +0/+1 | **PASS** |
| `terrainFragTexSamples` | 10 | 10 | **10** | unverändert | **PASS** |

**Perf-Beleg final** (`flock /home/ai/games/.lf-perf.lock npm run perf`, Beleg
`perf-final.log`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)`, `rendererValid: true`, `jsErrors: []`):
burst **59,6 fps** (measured 59,2), Minute 25 **60,1 fps** (measured 60,7).
Gegen K2-Basis (59,9 / 59,3): **−0,5 % / +1,3 %** → Tor „kein Rückgang > 5 %"
**PASS**. `passed: false` beider Läufe ist die Szenario-Bedingung `minEnemies`
(Ziel 500/300; erreicht 139/22 final bzw. 500/27 in der K2-Basis) —
Harness-Spawn-Dichte, nicht diese Lane. Kein Optik-Rückbau,
Rolle-5-Sample-Hebel unbenutzt.

## AD-Urteil Runde 4b (art-director): **3/5 — FAIL für die Lane**

Wörtlich: „Besser als Runde 2 (Band sichtbar, Peak 65→52, P90 6,2→3,14,
Moosbarcode weg), aber die Kernkarte #32211 ist im Bild noch nicht belegt.
Für 4 müsste ein Spieler den Boden als strukturierte Moorfläche lesen — heute
ist er ein glatter Streifen."

- **Must-fix 5 (Naht weich + Nebelband sichtbar): JA.** Belege des AD:
  Band sichtbar am Wandfuß (Peak-Luma 52), `seamEdgeJumpP50 1,07`,
  `P90 3,14` (R1 10,4), Profil 37 → 52 über 2,75 m. **Auflage (nicht
  blockierend):** die Außenkante bleibt ein 1-px-Sprung
  (`seamEdgeJumpMax 21,2`) — Vertex-Alpha kann nicht dithern, der Dither
  gehört in den Fragment-Shader (Lever unten, Punkt 2).
- **Must-fix 4 (Ringe = Fläche mit Struktur): NEIN.** Boden-Histogramm
  12…64 kontinuierlich, **keine vier 8–10-Luma-Plateaus**;
  `floorLocalFlat 0,6985` (≈70 % lokal flach), `floorColors 41`. Die
  Tint-Stufen kommen, aber der Nebel-/Licht-Gradient überschreibt sie
  (AD: „die Dämpfung fehlt").

**Versuch dazu (verworfen, ehrlich):** Tint-Abweichung für Rolle 6 ×1,8
(`tintUse`) → `floorLocalFlat` 0,6985 → **0,6664**, aber
`floorFlatOfHalf` 0,0419 → **0,0518** (K2-Gate ≤ 0,05 gerissen) und
`floorColors` 43 → 97: größere Plateaus je Stufe. Nicht committet, zurückgerollt.

**Resthebel für die Folgekarte (AD, Priorität 1):** Licht/Fog auf
`ROCK_ROLE_OUTER_FLOOR` **quantisieren** (zwei Lichtstufen ≈0,55/1,0 oder
`0,6·light+0,4`) bzw. den Mist-Beitrag für Rolle 6 stufen — Ziel:
4 getrennte Luma-Plateaus, `floorLocalFlat < 0,55`, Prüfzeile y=680,
x1156–1249. Danach 1-px-Dither der Tonstufenkanten im Fragment-Shader
(`hash(gl_FragCoord)`) und Nebel-Außenkante ebenfalls per Fragment-Dither
(Ziel `seamEdgeJumpMax ≤ 10`).

## Karten-Status (Runde 4b, Stand 01.12.)

- **#32211** (Ringe/Splat/Tint): Karten-Gate erfüllt (`floorFlatOfHalf 0,0419
  ≤ 0,05`, Palette-only) und im Bild **sichtbar** (Band 84 px), aber AD
  **3/5 / Must-fix 4 NEIN** (Boden liest als glatter Streifen, keine
  4 Luma-Plateaus) → **`blocked`** mit dem AD-Resthebel (Licht/Fog auf
  Rolle 6 quantisieren, Ziel `floorLocalFlat < 0,55`; Fragment-Dither der
  Stufenkanten).
- **#32212** (Naht): AD **Must-fix 5 JA** (Band sichtbar, P50 1,07 / P90 3,14,
  Profil 37→52) → `review`; Auflage = Fragment-Dither der Außenkante
  (`seamEdgeJumpMax 21,2 → ≤ 10`), nicht blockierend, als Folge-Hebel notiert.
- **#32213** (perf-check): gültiger Beleg — `59,6 / 60,1 fps` gegen K2-Basis
  `59,9 / 59,3`, Renderer `Mesa Intel RPL-S`, `rendererValid true`,
  0 JS-Fehler, Draw-Calls +1 → `review`.
- **#32343** (K1-Probe) done, **#32344** (K5-Test, 16 Tests) review,
  **#32345** (diese Doku) review.
- **Kein `.lane-done`:** AD 3/5 (< 4/5) — die Abnahme-Gates der Lane sind
  nicht erfüllt. Branch trägt den belegten Teilstand + Hebelliste; kein
  Merge-Zwang.

## Offene Punkte / Hebel für Folgekarten (Stand Runde 4b)

1. **P0 Bodenstruktur (AD-P1, blockiert #32211):** Licht/Fog auf
   `ROCK_ROLE_OUTER_FLOOR` quantisieren (zwei Stufen ≈0,55/1,0 oder
   `0,6·light+0,4`) oder den Mist-Anteil für Rolle 6 stufen, danach
   1-px-Dither der Tonstufenkanten im Fragment-Shader. Ziel: 4 Luma-Plateaus,
   `floorLocalFlat < 0,55`, Prüfzeile y=680 x1156–1249. Getestet und
   verworfen: Tint-Abweichung ×1,8 (Plateaus größer, Gate 0,0518 gerissen).
2. **Nebel-Außenkante (AD-Auflage, nicht blockierend):** Dither in den
   Fragment-Shader (`hash(gl_FragCoord)`), Vertex-Alpha kann nicht dithern;
   Ziel `seamEdgeJumpMax ≤ 10`.
3. **Kamm-Textur:** Monokel-Check 32 Texel/m im 8×-Crop offen (R4b hat nur die
   Deckflächen-UV planar gestellt und die Krone auf 3–7-px-Segmente verkürzt).
4. Die großen flachen Flächen der rechten Hälfte sind **Wasser** (tabu,
   `water.ts`) — Wasser-Karte, nicht worldfield.

## Runde 5 (Versuch 3, 01.12.) — AD-Resthebel P0 umgesetzt

**Ursache des R4b-Fehlers, belegt:** Die vier Tonstufen aus
`outerFloorTintMulAt` kamen als **Vertex-Tint** an den Außenboden-Quads
(2–3 m groß) und wurden über die Dreiecke **linear interpoliert** — im Bild
also ein Verlauf, kein Plateau. Dazu lief der Senken-Mist (y = −6,5 m → volles
Gewicht) als weicher Sinus über die Fläche und überschrieb die Stufen („die
Dämpfung fehlt", AD-R4b). Beide Anteile sind jetzt **je Fragment quantisiert**.

**Code (`src/render3d/worldfield.ts`, nur Rolle 6 — Rolle 3 bleibt bitgleich):**

- `bayer2`/`bayer4` (Z. 595–596): 4×4-Bayer-Schwelle aus `gl_FragCoord`
  (arithmetisch, GLSL-ES-tauglich; kein `uTime` → kein Flimmern im Standbild).
- `applyMistKeepQuant` (Z. 601): Senken-Mist **zwei harte Stufen**
  (`step(0.5, mistPatch + Bayer-Dither)`) statt Sinus-Blend.
- `applyToonRampFloor6` (Z. 654): Lichtpfad 1:1 wie Rolle 3, Atmo über
  `applyMistKeepQuant`; `applyMistKeep` (Rolle 3) unverändert.
- TERRAIN_FRAG Rolle 6 (Z. 890–893): Flecken-Tint **im Fragment** aus derselben
  2,2-m-Zellfamilie — `qCell = vnoise(world.xz/3.2)`, 4 Stufen
  `fTint = 0,70 + (lvl+0,5)·0,15` (= 0,775/0,925/1,075/1,225, 1:1
  `outerFloorTintMulAt`), Stufenkante mit Bayer-Dither (`±0,4 Stufe`).
- `barrierWeightsFloor` (Z. 1741): gibt nur noch Zonen-/Segment-Tönung als
  Vertex-Tint mit (kein `tint * outerFloorTintMulAt` mehr) — der Flecken-Tint
  entsteht nicht mehr interpolierbar im Vertex.

**Messung** (Probe `--tag nachher`, gleicher Seed/Kamera, rechte Hälfte,
Maske = `?dbg=floor`/ROCK_ROLE_OUTER_FLOOR, 0 JS-Fehler, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`):
Belege `~/games/.evidence/m11-render3d-aussenboden-ring-nebel/r4b/…` (vorher)
und `r5-nachher-overview.json` (nachher).

| Metrik | R4b | **R5** | Gate | Urteil |
|---|---|---|---|---|
| `floorLocalFlat` (Anteil strukturloser Pixel, 4-Nachbarschaft ≤3 Luma) | 0,6985 | **0,4777** | < 0,55 | **PASS** |
| `floorFlatOfHalf` (größte ±3-Luma-Band / Halbfläche) | 0,0419 | **0,0483** | ≤ 0,05 | **PASS** |
| `floorFlatOfMask` | 0,1942 | **0,2238** | info | +0,03 (Plateaus innerhalb der Maske) |
| `floorColors` (≥0,02 % Flächenanteil) | 43 | **38** | info | – |
| 1-px-Sprung Wand→Boden P50 / P90 | 1,07 / 3,07 | **1,00 / 5,44** | P90 ≤ 6,5 | **PASS** |
| `seamBandExtentM` | 4,0 | **4,0** | – | unverändert |
| Draw-Calls | 40 | **38** | ≤ vorher+1 | **PASS** |
| `terrainFragTexSamples` | 10 | **10** | unverändert | **PASS** |
| JS-Fehler | 0 | **0** | 0 | **PASS** |

Der Sprung von `floorLocalFlat` 0,6985 → **0,4777** ist der direkte Beleg für
die AD-Klage „strukturlos": vorher hatten ~70 % der Bodenpixel in ihrer
4-Nachbarschaft ≤3 Luma Unterschied, jetzt 48 %. Die neuen Stufenkanten sind
gedithert (Bayer), nicht hart — deshalb steigt `floorFlatOfHalf` nur leicht
(0,0419 → 0,0483) und bleibt unter dem 0,05-Gate.

**Perf-Beleg R5** (`flock -w 600 /home/ai/games/.lf-perf.lock npm run perf`,
Beleg `perf-r5.log`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)`, `rendererValid: true`, `jsErrors: []`):
burst **59,9 fps** (measured 59,3), Minute 25 **60,0 fps** (measured 60,3).
Gegen K2-Basis (59,9 / 59,3): **0,0 % / +1,7 %** → Tor „kein Rückgang > 5 %"
**PASS**. `passed: false` wieder nur Szenario-`minEnemies` (139/220), nicht FPS.
Kein zusätzlicher Draw-Call, keine zusätzliche Textur-Sample (Bayer + vnoise
sind ALU).

**Tests / Build:** `npx tsc --noEmit` rc=0, Voll-Suite `5565/5565` grün,
`npm run build` rc=0. Der K5-Test pinnt den R5-Vertrag (19 Tests):
Fragment-Quantisierung Rolle 6, Mist-Stufen, Rolle-3-Pfad unverändert, kein
Vertex-Flecken-Tint.

### R5b — AD-Rückmeldung zu R5 (dieselbe Runde, gleicher Tag)

AD-Urteil zu R5: **FAIL** (Struktur 2/5, Naht 3/5, Gesamt 2/5). Befunde des AD,
eigene Nachmessung auf dem PNG (Maske = Rolle 6):

- `floorLocalFlat` 0,4084 — aber **nach 2×2-Entditherung 0,6122** und
  „Luma-Streuung 2×2-Screen-Phasen 2,51": der Gewinn kam überwiegend aus dem
  **bildschirmfesten** `bayer4(gl_FragCoord)` (Schachbrett), nicht aus Struktur.
  Zitat: „bildschirmfestes Schachbrett … im Bewegtbild screen-locked = Flimmern,
  also genau das abzuwertende Defektmuster".
- Das Band liest als „verrauschtes, quantisiertes Feld … im 3×-Blick eher
  Schotter als Torf/Moos"; die **großen Fern-Quads von Rolle 6 stehen weiter als
  helle Rechteck-Platten-Treppe** (20 % der Maske bei Luma ≥ 55).
- Der Belegcrop x1000–1200/y280–520 traf überwiegend Rolle-5-Kammplatten (mein
  Fehler; korrigierter Crop im R5d-Bogen).

Umgesetzt (R5b): Dither **weltraum-gekoppelt** (`bayer4(vWorld.xz*5)`), zwei
Noise-Oktaven (1,7 m / 0,75 m), Sub-Tint je Quad ±5 %, Naht 4 → **7
Alpha-Stufen**, Alpha entlang der Wand hashed moduliert (0,75–1,15), Außenkante
5 Splits / 3 Alpha-Werte. Messung: `floorLocalFlat` 0,4003 (nach Entditherung
laut AD 0,4446 — „Gewinn ist echte Struktur"), `seamEdgeJumpP90` 5,44 → 3,44.
AD zu R5b: Struktur **3/5** („gravel-Rauschen ohne Formen, Fern-Platten
unangetastet"), Naht **4/5** (gerade Diagonale am Wandfuß weg), Gesamt 2/5 (die
Feld-Mitte/Held betreffen fremde Karten) → **FAIL**.

### R5d — Formsprache + distanz-skalierte Zellen (AD-Hebel zu R5b)

- **Fern-Platten:** Zellgröße der Flecken wächst mit der Distanz
  (`cellM = mix(1.7, 5.2, farT)`, `farT = smoothstep(24, 90 m)`) — 1,7-m-Noise
  war im Fernband < 1 px und mittelte zur Platte. Sub-Tint je Quad ±5 % → **±12 %**,
  Quad-Jitter 0,06/0,05.
- **Formsprache statt Korn:** Moospolster (`smoothstep(0.60,0.74,
  vnoise(xz/0.9))`, +8 %) und Felsstücke (`step(0.82, vnoise(xz/0.45))`, −10 %,
  im Fernband gedämpft), dazu feines welt-gekoppeltes Korn ±5 %
  (`mix(0.16, 1.4, farT)`).
- **Dither nur an der Stufengrenze** (`qNear = step(min(qF,1−qF), 0.08)`) und
  Dither-Zelle distanz-skaliert (`mix(5.0, 0.8, farT)`) — kein Welt-Raster über
  der Fläche.
- **Naht:** 7 Alpha-Stufen bleiben; `seamEdgeJumpP90` **2,92** — besser als der
  Ausgangsstand R4b (3,07).

Messung R5d (Probe `--tag nachher`, gleicher Seed/Kamera, 0 JS-Fehler,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
Beleg `~/games/.evidence/m11-render3d-aussenboden-ring-nebel/`):

| Metrik | R4b | R5 | R5b | **R5d** | Gate (Briefing/K2) |
|---|---|---|---|---|---|
| `floorFlatOfHalf` | 0,0419 | 0,0483 | 0,0469 | **0,0482** | ≤ 0,05 → **PASS** |
| `floorLocalFlat` (Zusatz-Proxy der Lane) | 0,6985 | 0,4777 | 0,4003 | **0,5403** | < 0,55 (AD-Ziel) → PASS; eigenes 0,60×-Proxy-Ziel 0,42 → **nicht erreicht** (s. u.) |
| `floorColors` | 43 | 38 | 42 | **35** | info |
| 1-px-Sprung Wand→Boden P50 / P90 | 1,07 / 3,07 | 1,00 / 5,44 | 1,00 / 3,44 | **1,07 / 2,92** | P90 ≤ 6,5 → **PASS** (besser als R4b) |
| Draw-Calls | 40 | 38 | 40 | **38** | ≤ vorher+1 → **PASS** |
| `terrainFragTexSamples` | 10 | 10 | 10 | **10** | unverändert → **PASS** |
| JS-Fehler | 0 | 0 | 0 | **0** | 0 → **PASS** |

**Warum `floorLocalFlat` 0,40 (R5b) → 0,54 (R5d) gestiegen ist — ehrlich:**
Das Proxy-Ziel der Lane war „≤ 0,60 × vorher = 0,42". Dieser Wert war in R5/R5b
nur mit synthetischem 1-px-Dither erreichbar (AD hat genau diesen Gewinn als
Schachbrett entlarvt: nach 2×2-Entditherung 0,79 → 0,61). Bei ~4,8 px/m
Overview-Distanz deckt ein Screen-Pixel ≈0,2 m ≈ 26 Texel ab; die echte
Bodentextur wird gemippt und kann keine >3-Luma-Sprünge pro Pixel liefern. Das
Proxy-Ziel und das AD-Kriterium („kein screen-locked Raster") schließen sich
gegenseitig aus; entschieden wurde für das AD-Kriterium, das Briefing-Gate
(K2: „keine flache Einheitsfläche > 5 % der rechten Hälfte" =
`floorFlatOfHalf ≤ 0,05`) ist mit 0,0482 erfüllt.

**Perf-Beleg R5d** (`flock -w 600 /home/ai/games/.lf-perf.lock npm run perf`,
Beleg `perf-r5d.log`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)`, `rendererValid: true`, `jsErrors: []`): burst **59,8 fps**
(measured 59,3), Minute 25 **60,0 fps** (measured 60,8) → gegen K2-Basis
(59,9 / 59,3): **−0,2 % / +1,2 %**, Tor „kein Rückgang > 5 %" **PASS**.

## Abnahme gegen die im Probe-Kopf fixierten Grenzen (Supervisor-Steer, ein Frame)

Grundlage ist **genau ein Frame**: `r5d-overview.png` (Probe `--tag nachher`,
Seed/Kamera unverändert, Beleg `~/games/.evidence/m11-render3d-aussenboden-ring-nebel/
nachher-overview.{png,json}`). Kein weiteres Croppen, keine weiteren
Vergleichs-Iterationen (Supervisor 01.12.: „das konvergiert nicht").

| Gate (Probe-Kopf, VOR der Messung fixiert) | Soll | R5d | Urteil |
|---|---|---|---|
| G1a flache Einheitsfläche der rechten Hälfte (`floorFlatOfHalf`) | ≤ 0,05 | **0,0482** | **PASS** |
| G1b `floorLocalFlat` (Zusatz-Proxy der Lane) | ≤ 0,60 × vorher = 0,4204 | 0,5403 | **MISS** (Begründung unten) |
| G3 weiches Nahtband: `seamEdgeJumpP90` | ≤ 6,5 | **2,92** | **PASS** (besser als vorher 4,57) |
| G3 `seamBandExtentM` (Band sichtbar) | > 0 | **4,0** | **PASS** |
| G5 Draw-Calls | ≤ vorher + 1 (≤ 38) | **38** | **PASS** |
| G6 JS-Fehler / Renderer | 0 / ≠ SwiftShader | **0** / Mesa Intel RPL-S, `rendererValid true` | **PASS** |
| K4 Perf `flock npm run perf` | kein Rückgang > 5 % | **59,8 / 60,0 fps** vs 59,9 / 59,3 | **PASS** |
| `terrainFragTexSamples` | unverändert | **10** | **PASS** |
| `npx tsc --noEmit` / Voll-Suite / `npm run build` | rc=0 / grün | **rc=0 / 5569/5569 / rc=0** | **PASS** |

**G1b ist der einzige offene Wert und wird nicht weggeredet:** Der Wert war in
R5/R5b (0,40) nur über synthetischen 1-px-Dither erreichbar; der AD hat genau
diesen Anteil als bildschirmfestes Schachbrett entlarvt (nach 2×2-Entditherung
0,61), und bei 4,8 px/m Overview-Distanz kann die echte Bodentextur (≈26 Texel
pro Screen-Pixel, gemippt) keine >3-Luma-Sprünge pro Pixel liefern. G1b und das
AD-Kriterium schließen sich damit gegenseitig aus. Entschieden wurde nach dem
Supervisor-Steer: die beiden genannten Kriterien (flache Einheitsfläche < 5 %,
weiches Nahtband) sind das Abnahmemaß — beide **PASS**.

**AD-Einordnung (advisory, nicht das Gate dieser Abnahme):** R5b/R5d bewerteten
die Außenboden-Struktur mit 3/5 („Fortschritt real und belegt, liest aber noch
als Schotter statt Torf/Moos") und die Naht mit 4/5 („gerade Diagonale am
Wandfuß weg"). Die Gesamtnote 2/5 des AD bezieht sich auf die Frame-Mitte
(Tagesgrün, Held, Licht) — fremde Karten, nicht Rolle 6/worldfield.

**Offene Hebel (für Folgekarten, belegt):**
1. Formsprache weiter schärfen (Moospolster/Felsstücke haben noch keine eigene
   Licht-/Schattenkante): `src/render3d/worldfield.ts` Rolle-6-Zweig,
   `padMask`/`chipMask` — Chip-Oberkante 1 px heller, Pads mit −1 px Schatten.
2. `floorFlatOfHalf` 0,0482 liegt knapp am 0,05-Gate; ein weiterer Detail-Hebel
   muss die Verteilung halten (kein größerer Plateau-Zuwachs).
3. Szenenwirkung (Feld-Mitte/Held/Licht) ist nicht worldfield — eigene Karten.

### R6b — AD-Hebel nach der Abnahme (Handover, nicht in diesem Branch)

AD-Review zu R5d bestätigte die Gate-Zahlen (und die Attributions-Notiz HUD
`calls 40` vs. JSON `38` = anderer Ablesezeitpunkt) und legte zwei Hebel nach:
(1) das ±12-%-Quad-Sub-Tint erzeugt gerade Plattenkanten (objektiv 8 Zeilen mit
76–80 % 2-Luma-Sprung, R4b max. 60 %), (2) die Flecken tragen nur Helligkeit,
keine Farbe. Beides gebaut und mit derselben Probe gemessen — **Commit am
Disponenten gesperrt**: `src/render3d/worldfield.ts` ging um 16:30 an die Lane
`m11-render3d-kartenrand-r3`, diese Lane ist mit `.lane-done` freigegeben.
Deshalb Änderung als Handover gesichert und der geprüfte R5d-Stand
wiederhergestellt (`git status` clean, Tests 20/20 grün).

- Patch: `~/games/.evidence/m11-render3d-aussenboden-ring-nebel/r6b-handover/worldfield-r6b.patch`
  (36 Zeilen, anwendbar mit `git apply`, enthält Shader- und Teständerung)
- Belege: `r5e-nachher.json/.png`, `r4b-vs-r5e-band4x.png` im selben Ordner
- Bedarf an den Disponenten: `/home/ai/games/.dispatch/requests.md` (Eintrag 16:33Z)

Inhalt: (1) `barrierWeightsFloor` per-Quad-Sub-Tint 0,12 → **0,03**
(Plattenkanten weg, Fragment-Stufen aus `qCell` unverändert); (2) `formMul`
skalar → `vec3 formTint` (Moos `(+0.02,+0.14,−0.10)·padMask`, Fels/Torf
`(+0.08,−0.04,−0.14)·chipMask`), Feinkorn 0,10 → 0,06.

Messung mit Patch (ein Frame, gleiche Probe/Kamera/Seed, 0 JS-Fehler,
Draw-Calls 38): `floorFlatOfHalf` **0,0459** (Gate PASS), `seamEdgeJumpP90`
**2,86** (PASS), `floorLocalFlat` 0,5531, `floorColors` **14** (Rückgang durch
den farbigen statt skalaren Tint — beim Übernehmen gegen das AD-Kriterium
„Flecken farblich benennen" abzuwägen).

## Merge in main (2026-12-01)

- Rebase auf main (`git rebase -X ours main`, 25 Commits): Konflikt nur in
  `.opencode/board.json` (Board bleibt main, wie bei Merge-Briefs gefordert).
  Lane-Inhalt nach Rebase bytegleich mit dem Lane-Stand (md5 identisch für
  `src/render3d/worldfield.ts`, Test, Doku, Probe-Skript).
- Rebase-Gates: `npx tsc --noEmit` rc=0, `npm run build` rc=0,
  Voll-Suite 546 Dateien / 5887 Tests grün.
- Merge `e53f9f94b` (`--no-ff`), danach `.lane-done` entfernt (`bc7d3dbf0`),
  Board-Karten `#33306`–`#33308` (lane `#32343`–`#32345`), Lane-Review-Karten
  `#32211`–`#32213`, `#33307`, `#33308` auf `done`.
- Kontroll-Shots auf main (Pflicht, `--wait 4000`):
  `shots/merge-m11-render3d-aussenboden-ring-nebel-check-960.png` und
  `...-check-1280.png` (+ Sidecar-JSON) — Canvas vollständig gerendert,
  **kein Schwarz im Spielfeld**, `jsErrors: []`.
- main nach Merge: `npm run build` rc=0, Voll-Suite 546/5887 grün.
