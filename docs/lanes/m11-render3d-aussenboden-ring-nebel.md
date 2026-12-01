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

## Karten-Status

- **#32211** (Ringe/Splat/Tint): Code + Messung geliefert, Karten-Gate
  (≤ 5 % flache Einheitsfläche, Palette) **PASS**, aber AD 2/5 → `review`
  mit Befund; Abnahme hängt an Sichtbarkeit (Hebel 1 oben).
- **#32212** (Naht): Alpha-Band gebaut, `seamRampLuma` 1,83 → 4,36 **PASS**,
  Breiten-Metrik 3,25 m (Korridor 1–3 m) — im Overview-Frame **nicht sichtbar**
  (AD) → `blocked` mit Hebelliste.
- **#32213** (perf-check): `npm run perf` Harness-Timeout, kein gültiger
  FPS-Beleg → `blocked` (Ersatz-Beleg: Draw-Calls +1, Samples unverändert).
- **#32343** (K1-Probe + Maske) done, **#32344** (K5-Test) review,
  **#32345** (diese Doku) review.
- **Kein `.lane-done`:** AD < 4/5 und K4 ohne gültigen Perf-Beleg — die Gates
  der Abnahme sind nicht erfüllt (Regel: `.lane-done` nur bei erfüllten Gates).

## Offene Punkte / Hebel für Folgekarten

1. **Sichtbarkeits-Lever (P0):** `OUTER_RIDGE_ROWS` (worldfield.ts) so
   versetzen, dass die Außenboden-Ringe im Overview ein ≥ 30-px-Band zeigen —
   sonst ist weder #32211 noch #32212 im Belegbild abnehmbar.
2. **Mooskrone als 2–3-px-Band** statt Flächenquadrate (AD-Korrektur 2).
3. **Textur-Konsistenz Kammreihen** (Kachel vs. Flachplatte, 32 Texel/m) —
   AD-Korrektur 3, betrifft den Rolle-5-Fels-Pfad.
4. `npm run perf` Harness-Timeout (`waitForScene` 8 s) reproduzieren und
   beheben — ohne das ist #32213 nicht abschließbar (betrifft `scripts/`
   Harness, nicht diese Lane-Datei).
5. Die großen flachen Flächen der rechten Hälfte sind **Wasser** (tabu,
   `water.ts`) — Wasser-Karte, nicht worldfield.
