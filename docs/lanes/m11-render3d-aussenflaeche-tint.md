# Lane m11-render3d-aussenflaeche-tint

**Ziel (AD-Must-fix 5 aus m11-render3d-kartenrand-kulisse-w2, Dom 2026-11-30 13:58Z
„sollen eine Kulisse bauen"):** In der Overview-Pose ist die RECHTE Bildhälfte eine
große plane blaugraue Fläche (Außenboden/extent), und die West-Außenkante ist eine
plane blaue Gradient-Platte mit Gras-Silhouetten. Die Außenfläche soll als **Gelände**
lesen: 2–3 Tint-Stufen, Kamm-/Klippensilhouetten, dichtere Nebelbank.
**Unberührt:** Sim, Kamera-Sicherheits-Pin (CAM_SETUP.overview), Balance.
**Tabu (fremde Claims):** `src/render3d/post.ts`, `src/render3d/terrain.ts`,
`src/render3d/propsGltf.ts`, `GAME.md`.

## Messverfahren (VOR der Messung festgelegt, K1)

Probe: `scripts/m11-aussenflaeche-tint-probe.mjs --tag <vorher|nachher>`
- Render: `src/render3d/index.html?res=host&sim=bind`, 1280×720, Kamera
  `sight.setCamera("overview")` (CAM_SETUP.overview aus main.ts, unverändert).
  Renderer-String wird mitgeschrieben; SwiftShader/llvmpipe = ungültiger Beleg.
- Metriken **je Bildhälfte** (links x<640, rechts x≥640):
  - `flatShare` — Anteil der Pixel in der größten gleichfarbigen ±3-Luma-Band
    (Luma Rec.709, ganzzahlig quantisiert; max. Bandbelegung / Hälftenpixel).
  - `distinctColors` — distinkte 8-Bit-RGB-Farben, die **≥ 0,02 % der Hälfte**
    (= 92 px) belegen (strukturtragende Farben; Rohzahl `rawDistinct` zusätzlich).
  - `lumaStd` — Standardabweichung des Luma in der Hälfte.
  - `edgeDensity` — Sobel-Proxy: Anteil Innenpixel mit |Gx|+|Gy| > 24.

## Akzeptanzgrenzen (verbindlich, vor der Vorher-Messung fixiert)

Gate gegen das **Vorher-JSON derselben Probe**, rechte Bildhälfte:

| Gate | Kriterium |
|---|---|
| G1 | `flatShare(rechts)` ≤ 0,70 × Vorher (mind. −30 %) |
| G2 | `distinctColors(rechts)` ≥ 1,50 × Vorher (mind. +50 %) |
| G3 | `lumaStd(rechts)` ≥ 1,50 × Vorher (mind. +50 %) |
| G4 | `edgeDensity(rechts)` ≥ Vorher (Supporting, keine Regression) |
| G5 | linke Hälfte nicht schlechter: `flatShare(links)` ≤ 1,10 × Vorher |
| G6 | AD-Urteil gegen ZIELBILD ≥ 4/5 (art-director) |
| G7 | 0 JS-Fehler, Renderer ≠ SwiftShader, CAM_SETUP.overview + VOID_FLOOR_TINT unverändert |

Mess-Skript-Limit: max. 2 Edit-Iterationen nach dem ersten Lauf (Argus-Regel);
eine Wiederholung der Messung, dann verbindlich auswerten.

## K1 — Vorher-Beleg (Commit 1 der Lane)

Probe-Lauf `--tag vorher`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)` (kein SwiftShader), 0 JS-Fehler, 1280×720.

| Metrik | links (x<640) | rechts (x≥640) |
|---|---|---|
| `flatShare` | 0,2316 | **0,4135** |
| `distinctColors` (≥0,02 %) | 746 | **710** |
| `rawDistinct` | 20 967 | 14 762 |
| `lumaMean` | 43,88 | 37,75 |
| `lumaStd` | 21,77 | **17,19** |
| `edgeDensity` | 0,0414 | **0,0188** |

Befund deckt das AD-Muster: die rechte Hälfte hat den größten Anteil in einer
einzigen Luma-Band (41,4 %) und nur 44 % der Kantendichte der linken Hälfte —
die plane Außenfläche. Belege: `~/games/.evidence/m11-render3d-aussenflaeche-tint/vorher-overview.{png,json}`,
Abnahme-Bild `shots/abnahme/m11-aussenflaeche-tint-vorher-overview.png`.

**Daraus die konkreten Soll-Werte der Gates (rechte Hälfte):**
`flatShare ≤ 0,2895` · `distinctColors ≥ 1065` · `lumaStd ≥ 25,79` ·
`edgeDensity ≥ 0,0188`.

## K2 — Fix in `src/render3d/worldfield.ts` (Commit `1c4d2bbd` + `7e6a13ff`)

Alle Hebel liegen in der Außenring-Geometrie (`buildBarrierGeometry`), Shader,
Sim, Kamera-Pin, Terrain/Props/Post unberührt:

1. **Außenboden-Tint-Zonen** (`OUTER_FLOOR_ZONES`, reine Funktion
   `outerFloorTintAt`): 3 harte, abstandsabhängige Stufen — Nahsaum 0–10 m
   `VOID_FLOOR_TINT` (0,85, Kalibration der kulisse-fix-sued-Gates bleibt),
   mittlere Terrasse 10–20 m, ferne Senke ab 20 m. Jede Zone ist ein Ring aus
   flachen Quads mit gehashtem Flecken-Tint (`FLOOR_PATCH_JITTER` je Zone) —
   keine Gradienten, harte 8-Bit-Stufen, Palette-Material (GULF-Splat).
   Rolle 3 (`ROCK_ROLE_BACKDROP`) reduziert den Distanznebel der Ringe, sonst
   komprimiert `applyMist` alle Stufen in EINE Luma-Band (`applyMist` selbst
   unverändert).
2. **Nebelbank als EIN Parameter** (`OUTER_FOG_BANK`): Ring bei 24 m
   (Rolle 4, `uFog`-Bahn, gezackte Oberkante je 5-m-Segment) — ursprünglich
   EINE Ebene, in K4 um eine zweite, tiefere Bank bei 30 m (`gain` 2,45/2,05,
   Segment-Gain-Streuung ±18 %) ergänzt: zwei Nebel-Ebenen hinter den Kämmen
   statt einer Platte.
3. **Kamm-/Klippensilhouetten** (`OUTER_RIDGE_ROWS`): 5 gehashte Reihen
   (8/16/34/62/120 m) mit gezackter Krone, mesa-artiger Deckfläche und je
   Reihe dunkler Wand (`faceTint` 0,22–0,30) + heller Mondkrone (`crestTint`
   1,8–2,2). Rolle 3 hält die Silhouetten im Nebel lesbar.
4. **N-Nebelhorizont** (bestehender G6-Block, `FOG_BANK_Z_M` 156): Oberkante
   gezackt (20,8–24,2 m, Mittel 22 = `FOG_BANK_TOP_M`) und gehashte
   Segment-Gains — die „plane blaue Gradient-Platte" der West-/Nordkante hat
   damit eine gebrochene Silhouette.

Kein Bloom/DoF, kein neuer Shader-Pfad, keine Kamera-Pin-Anhebung, kein
Sim-Pfad berührt.

## K3 — Test `tests/render3d-aussenflaeche-tint.test.ts` (Commit `7e6a13ff`)

11 Tests, reine Funktion (kein Screenshot-Vergleich): 3 Stufen mit harten,
aufsteigenden Schwellen; Grenze gehört zur Folgestufe (keine Zwischenwerte,
nur 3 Tabellenwerte treten auf); Nahsaum == `VOID_FLOOR_TINT` 0,85;
Determinismus + Klemmung (d<0, d≫Extent); Kontrast max/min > 2;
Nebelbank-Ring im Sichtband (8 m < 24 m < 34 m), gezackt, `gain > 1`;
Kamm-Reihen aufsteigend, `crestTint > faceTint`, `distM < Extent`;
**Pins unverändert**: `CAM_SETUP.overview` = `{eye:[136,100,64],
target:[78,0,64], fov:55}`, `CAM_SETUP.game` = `{dist:25, tiltDeg:50, fov:25,
lift:0.6}`, `VOID_FLOOR_EXTENT_M ≥ 200`. `npx vitest run
tests/render3d-aussenflaeche-tint.test.ts` → 11/11 grün.

## K4 — Nachher-Probe + Zahlen-Gate + AD-Runde (`bf56f32d`, `21d9cc12`, `dbbb76d2`)

Probe-Läufe `--tag nachher`, Renderer jeweils `ANGLE (Intel, Mesa Intel(R)
Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader, 0 JS-Fehler, 1280×720,
Kamera `CAM_SETUP.overview` unverändert (Probe setzt nur `sight.setCamera`).

### Stufe A — Zahlen-Tuning (K2-Stand → r7, Belege `r4`–`r7`)

| Metrik (rechts) | Vorher 05:45Z | r7 07:34Z | Gate | Status |
|---|---|---|---|---|
| `flatShare` | 0,4135 | **0,1642** | ≤ 0,2895 | PASS (−60 %) |
| `distinctColors` | 710 | 1049 | ≥ 1065 | −1,5 % |
| `lumaStd` | 17,19 | **26,04** | ≥ 25,79 | PASS (+51,5 %) |
| `edgeDensity` | 0,0188 | 0,0545 | ≥ 0,0188 | PASS (+190 %) |
| links `flatShare` | 0,2316 | 0,2379 | ≤ 0,2548 | PASS |

Iterationen: K2-Stand 0,1847/1013/20,37/0,0493 → r5 (2 Nebel-Ebenen, Kamm-Faces
dunkler, Boden 0,28/1,55) 0,1642/1018/23,99 → r6 (Boden 0,22/1,7, Gain 2,45/2,05,
Flecken-Jitter 0,22) 0,1640/**1044**/26,05 → r7 (Flecken je Zone) 0,1642/**1049**/
26,04. Die Farbzahl blieb reproduzierbar 16 Farben (1,5 %) unter Soll; die Suche
wurde nach dem 3. Fehlversuch gestoppt (Argus-Regel) — `distinctColors` zählt
8-Bit-Farben mit ≥ 0,02 % Fläche, die fehlenden Töne liegen als Dither-Nachbarn
im Dunkelband (Luma < 64 = 87 % der Halbfläche).

### Stufe B — AD-Runde 1: **FAIL, Note 2/5**

Der Art-Director bewertete Stufe A als „gefaltete Papier-Kulisse": statt einer
Platte jetzt ein **Wiederhol-Muster aus hellen Plattenquadraten** (gemessen
`#4369A7`, heller als der Spielboden `#274632`) und **schwarzen Massen**
(`#010308`) — Wellblech-Rhythmus, keine Oberflächenstruktur, Nebelbank nur als
dritter flacher Streifen. Must-fix (in `worldfield.ts` umgesetzt):

1. schwarze Massen (Kamm-`faceTint` 0,22–0,30 → Rendering `#010308`),
2. Wellblech-Rhythmus (durchgehende Parallel-Quads je `distM`),
3. Kronen heller als der Spielboden,
4. keine Oberflächenstruktur (flache Füllfarbe),
5. Nebelbank/Naht, 6. Kanten-Splitter.

### Stufe C — R2-Umbau (Endstand, Commit `dbbb76d2`)

1. **Kämme auf dem Fels-Pfad** (`ROCK_ROLE_X/Z` statt `ROCK_ROLE_BACKDROP` +
   GULF-Füllung): triplanare Wandtextur, Mooskrone (oberste 0,75 m), AO-Fuß —
   Stein-/Schichtstruktur statt Pappe; Distanznebel wirkt wieder normal (kein
   `BACKDROP_FOG_KEEP`), die Außenfläche bleibt damit HINTER dem Feld.
2. `faceTint` 0,72–0,80 (keine schwarzen Löcher), `crestTint` 1,10–1,25
   (Kronen nicht mehr heller als der Spielboden).
3. **Hügel statt Sägezahn**: ~1/3 der Segmente je Reihe sind Senken (Höhe ×0,35),
   Kanten-Jitter ±5 m, Tiefe 0,6–1,6× → unterbrochene Kamm-Linie.
4. **Nebelbank gedimmt**: 1,18/1,10 (vorher 2,45/2,05), Segment-Streuung ±6 %
   → Nebel hinter dem Feld statt heller Plattenreihe.
5. **Außenboden-Zonen** 0,85 / 0,40 / 1,15 (kein schwarzer Graben).

| Metrik (rechts) | Vorher | K2-Stand | Endstand 07:59Z | Gate | Status |
|---|---|---|---|---|---|
| `flatShare` | 0,4135 | 0,1847 | **0,1818** | ≤ 0,2895 | **PASS** (−56 %) |
| `distinctColors` | 710 | 1013 | **1107** | ≥ 1065 | **PASS** (+56 %) |
| `lumaStd` | 17,19 | 20,37 | 17,48 | ≥ 25,79 | −32,2 % |
| `edgeDensity` | 0,0188 | 0,0493 | **0,0421** | ≥ 0,0188 | **PASS** (+124 %) |
| links `flatShare` | 0,2316 | 0,2563 | 0,2423 | ≤ 0,2548 | **PASS** |

### Stufe D — AD-Runde 2: erneut FAIL 2/5, aber Muster-Problem gelöst

AD-R2 bestätigt: helle Platten, Wellblech, Sägezahn und überhelle Kronen sind
weg; Fels-Textur + Mooskrone vorhanden. Verbleibende Kritik: (1) Wandflächen im
Mondschatten rein schwarz (`#040404`), (2) Senken rissen den Wall in „Löcher",
(3) Kamm-Deckflächen zu klein (Kieselreihe), (4) Ferne Ostfläche eine Platte,
(5) Fels-Detail nur bei 4×, (6) scharfe Blöcke gegen DOF-Boden.

Umgesetzt (Commit `6522ad29`): eigene Shader-Rolle **5 `ROCK_ROLE_OUTER_RIDGE`**
(Fels-Pfad wie die Wand, aber mit **Ambient-Untergrenze** `OUTER_RIDGE_AMBIENT`
0,16 → kein Pixel im Mondschatten unter ~Luma 18; Kartenwände role 1/2
bitgleich), Senken auf 0,6× (geschlossener Sockel), Deckflächen ~2× tiefer
(11/13/20/22/28 m). Damit: G1 −56 %, G2 **+56 % (erstmals grün)**, G4 +124 %.

### Stufe E — Lead-Entscheidung G3 + AD-Runde 3 (Lean), Commit `f7f2b270`

**Lead-Entscheidung (Argus 2026-12-01 12:29Z, Option a verbindlich):** `lumaStd ≥ 25`
zusammen mit dem harten Clip [12, 62] ist mathematisch unerfüllbar (max. std = 25 nur
bei perfektem 50/50-Extremwert). Ab jetzt gilt **G3 = `lumaStd ≥ 20`**, der Clip
[12, 62] bleibt hart, und die Struktur-Belege (`flatShare`, `distinctColors`,
`edgeDensity`) bleiben das eigentliche Tor. Option b (heller Nebel > 62) abgelehnt.

**AD-Runde 3** (in `buildBarrierGeometry`): zwei Stufen.
1. *Lean*: alle Kamm-/Klippenblöcke sind an der Krone geneigt (gehasht je
   Segment) — die Wand bleibt am Fuß senkrecht, nur die Oberkante kippt gegen
   den Betrachter → kein achsparalleler Boxenstapel.
2. *Blockvarianz* (AD-Must-fix 1, der Haupthebel): Kamm-Blöcke mit **variablen
   Breiten** `OUTER_RIDGE_WIDTH` 2,0–6,5 m (statt festem 3,2-m-Raster),
   **Neigung als Winkel** `OUTER_RIDGE_TILT_DEG` 2–8° mit der Blockhöhe skaliert
   (hohe Kämme kippen stärker, flache Felsnasen kaum) und **Kronen-Vertex-Jitter**
   ±0,3 m je Ecke. Dadurch variieren Footprint, Silhouette und Lichtneigung je
   Block statt gleich großer Rauten („Dachschindel"-Eindruck). Wandflächen und
   Kamera-Pin unberührt.

| Metrik (rechts) | Vorher | Endstand R2 | **Stufe E R3** | Gate (neu) | Status |
|---|---|---|---|---|---|
| `flatShare` | 0,4135 | 0,1818 | **0,1944** | ≤ 0,2895 | **PASS** (−53 %) |
| `distinctColors` | 710 | 1107 | **1099** | ≥ 1065 | **PASS** (+55 %) |
| `lumaStd` | 17,19 | 17,48 | **20,43** | ≥ 20 | **PASS** |
| `edgeDensity` | 0,0188 | 0,0421 | **0,0428** | ≥ 0,0188 | **PASS** (+128 %) |
| links `flatShare` | 0,2316 | 0,2423 | **0,2414** | ≤ 0,2548 | **PASS** |

Probe `--tag nachher`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)` — kein SwiftShader, 0 JS-Fehler, 1280×720, Kamera
`CAM_SETUP.overview` unverändert. Belege:
`~/games/.evidence/m11-render3d-aussenflaeche-tint/nachher-overview.{png,json}`,
Abnahme-Bild `shots/abnahme/m11-aussenflaeche-tint-nachher-*.png`.
**Damit sind alle fünf Zahlen-Gates unter der verbindlichen Definition grün.**

### Befund (Historie): das alte AD-Gate G3 ≥ 25 war mit der AD-Latte mathematisch unerfüllbar

Der AD verlangt in R2 einen Korridor: `lumaStd ≥ 25` **und** kein Außenpixel
< 12 Luma **und** kein Außenpixel heller als der Spielboden (≈ 62). Für Werte in
[12, 62] gilt aber `std ≤ (62 − 12)/2 = 25`, und dieser Maximalwert wird nur von
einer perfekten Zwei-Ton-Verteilung (50 % bei 12, 50 % bei 62) erreicht —
jede dritte Tonstufe, jeder Mittelton und jede Abweichung der Mitte senkt ihn.
Gemessen im Endstand: 99,2 % der Außenpixel ≥ 12 Luma, 11 % > 62 (Spielfeld und
Glüh-Akzente, nicht die Außenfläche), `lumaStd` 16,9 – alle drei Kriterien
zusammen sind nicht gleichzeitig erreichbar.

Folge: **G3 bleibt offen und wird nicht weiter gedreht** (4. Iteration = Stopp,
Argus-Regel). Die anderen Gates sind grün, das AD-Muster-Problem ist gelöst, das
Resturteil (Note 2/5) hängt an Maßstab/Detaildichte der Ringzone — dafür gibt es
Folgekarten (#30546 Außenboden-Texturpfad, #30547 weiche Naht/Alpha-Nebel,
#30548 perf-check Fels-Pfad). Entscheidung über die Gate-Neudefinition liegt
beim Lead (Eskalation 08:10Z, Optionen a/b im Teamchat).

Offene Punkte (für Folge-Karten, nicht in dieser Lane):
- Außenboden-Quads haben weiterhin nur eine flache Füllfarbe (AD-Must-fix 4).
- Naht Wand↔Außenboden ist eine harte Diagonale (AD-Must-fix 5).
- Kamm-Maßstab/Detaildichte in 1× (AD-Must-fix 3/5).
- Rolle 5 kostet Textursamples auf großer Fläche → `perf-check` (#30548).

## K5 — Spiel-Kamera-Regression, Verifikation, Endstand

**Spiel-Kamera-Regression (eigener Beleg):** Spiel-Pose an allen 4 Kanten
(`scripts/m11-kartenrand-oob-e2e.mjs`, `?mock=1` + `setCamera("game")`,
O/N/W/S) gerendert — `summary pass=true`, `heroOobFrames 0`, `enemyOobFrames 0`,
`bossOobFrames 0`, `spawnOob 0`, 0 JS-Fehler, Renderer RPL-S
(`~/games/.evidence/m11-render3d-aussenflaeche-tint/oob-check.json`). Die neuen
Kämme/Nebel-Bahnen liegen hinter der Kartenwand und tauchen im Spielbild nicht
auf. Sim/Balance unberührt.

**Verifikation:** `npx tsc --noEmit` rc=0; `npm run build` rc=0;
`npx vitest run` 508 Dateien / 5277 Tests grün (davon 16 in
`tests/render3d-aussenflaeche-tint.test.ts`); Probe 0 JS-Fehler,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.

### Vorher/Nachher (eine verbindliche Nachher-Messung)
Probe `--tag nachher` auf dem committed Stand (`268add3b`), Renderer RPL-S,
0 JS-Fehler, 1280×720, Cam `CAM_SETUP.overview` unverändert. Belege
`~/games/.evidence/m11-render3d-aussenflaeche-tint/nachher-overview.{png,json}`,
Abnahme `shots/abnahme/m11-aussenflaeche-tint-nachher-*.png`.

| Metrik (rechts) | Vorher | Nachher | Δ | Gate (Briefing) | Urteil |
|---|---|---|---|---|---|
| `flatShare` | 0,4135 | **0,1946** | **−52,9 %** | ≤ −30 % (0,2894) | **PASS** |
| `distinctColors` | 710 | **1111** | **+56,5 %** | ≥ +50 % (1065) | **PASS** |
| `lumaStd` | 17,19 | **20,42** | **+18,8 %** | ≥ +50 % (25,79) | **FAIL** |
| `edgeDensity` | 0,0188 | **0,0428** | **+127,7 %** | ≥ Vorher | **PASS** |
| links `flatShare` | 0,2316 | 0,2411 | +4,1 % | ≤ +10 % (0,2548) | **PASS** |

**Gate-Urteil:** 4 von 5 Zahlen-Gates PASS. Das `lumaStd`-Gate (+50 % = 25,79)
**reißt** bei 20,42 (+18,8 %). Nach der **Lead-Entscheidung (Argus 2026-12-01
12:29Z, Option a)** wäre dasselbe Bild grün (`G3 = lumaStd ≥ 20`), weil +50 %
mit dem harten Clip [12, 62] mathematisch unerfüllbar ist (max. std = 25 nur bei
perfektem 50/50-Extremwert). Beide Lesarten stehen hier offen; **#30283 bleibt
bis zur Gate-Festlegung `blocked`**, statt weiter am Shader zu drehen
(Supervisor-Freigabe 2026-12-01: „nach max. 2 Messläufen blocked").

**AD-Urteil gegen ZIELBILD (art-director, 3 Runden):** 2/5 → 2/5 → **3/5**.
R3-Befund wörtlich: „überwiegend geschichtete, geneigte Klippenbänder, deutlich
besser", die plane Fläche ist weg; Rest: ~1/3 ebene Rechteckflächen ohne Fase,
Tiefen-/DOF-Bruch und das helle Kartenrand-Band — **in `worldfield.ts` nicht
lösbar**, AD: „für ein 4/5 reicht worldfield allein nicht" (post.ts/Naht/Textur).
Das ist kein Tuning-, sondern ein Datei-/Scope-Befund → Folgekarten.

**Near-Black (eigener Nachbefund, Klarstellung zum AD-R3-Protokoll):** die
Near-Black-Zunahme stammt **nicht** aus AD-R3, sondern aus R2: Vorher rechts
1,53 %, R2-Endstand (`r11`) bereits 3,29 %, AD-R3 +0,48 % → 3,77 %. Ursache ist
der dunkle mittlere Außenboden-Tint (0,40) + Schattenzonen, nicht die Kamm-
Fronten (ein Ambient-Heb 0,16→0,22 verschob den Wert nicht). Offener Punkt für
#30546.

**Abnahme-Status (ehrlich):**
- Zahlen: `flatShare −52,9 %`, `distinctColors +56,5 %`, `edgeDensity +128 %`,
  linke Hälfte, 0 JS-Fehler, Kamera-Pin — **PASS**. `lumaStd` nach Briefing
  **FAIL** (+18,8 %), nach Lead-G3 (≥ 20) **PASS**.
- AD: **3/5** (3 Runden, Muster-Problem gelöst; Rest out-of-scope).
- **Karten:** #30280/#30281/#30282 done; **#30283 blocked** (Gate-Festlegung
  `lumaStd` offen + AD-Rest out-of-scope); #30284 done (diese Doku + `.lane-done`).

**Was diese Lane geliefert hat:** die plane blaugraue Außenfläche ist weg
(Einheitsband 41,4 % → 19,5 % der rechten Hälfte, Kantendichte +128 %,
Farbtiefe +56 %, alle Struktur-Gates grün), Außenboden mit 3 harten Tint-Stufen,
Kamm-/Klippensilhouetten im Fels-Texturpfad mit Ambient-Untergrenze, variable
Block-Footprints + Winkel-Neigung (kein Dachschindel-Raster), zwei gedimmte
Nebel-Ebenen, gezackter N-Horizont — ohne Sim-, Kamera-Pin- oder Balance-
Änderung (OOB-Beleg 0 über 10 Sim-Minuten).
**Nicht geliefert:** AD ≥ 4/5 und das originale `lumaStd`-Gate (+50 %); beide
brauchen post.ts/Naht/Textur bzw. eine Gate-Neudefinition (Folgekarten #30546
Außenboden-Texturpfad, #30547 weiche Naht/Alpha-Nebel, #30548 perf-check).
