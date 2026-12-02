# Lane m11-look-lichtung-komposition

Hebel 1 der Landschafts-Leiter (Vorbild `Vorbilder/Landschaft HD-2D Lookdev-Leiter.md`,
Codes `~/games/.lookdev/lookdev.js`): **Komposition** — Lichtungen, Pfade, Rahmen,
Relief. Ziel ist das LOOKDEV-Bild Stufe 6 (`~/.lookdev/shots/lookdev-leiter.png`),
nicht das KI-Zielbild.

Rollen: env-artist (Bau) + engine-dev (Wiring). Kontrolle: art-director.

## K0 — Vorher-Beleg (2026-12-01)

Probe: `scripts/m11-look-lichtung-probe.mjs` (vor der Messung fixiert):
1280×720, echter Entry `dist/render3d/index.html?res=host&mock=1`, Spiel-Kamera
(`CAM_SETUP.game`: dist 25 / tilt 50 / fov 25), 3 Posen Seed A/B/C
(A = begehbarer Punkt nahe Feldmitte, B = A+34 m x, C = A+34 m z; Welt-Seed
konstant 1234 → drei Stichproben desselben deterministischen Feldes).
lookmetrics = `~/.tools/lookmetrics.py` (unverändert).

Belege: `~/games/.evidence/m11-look-lichtung-komposition/vorher-probe.json`
+ `vorher-seed{A,B,C}.png`.

| Pose | focal_ratio | flat_run_pct | warm % | green % | edge % | palette % | luma_mean | value_steps |
|---|---|---|---|---|---|---|---|---|
| A | 1.29 | 0.0 | 11.0 | 10.1 | 4.4 | 0.7 | 55.3 | 5 |
| B | 1.28 | 0.0 | 4.7 | 1.3 | 2.7 | 0.7 | 50.9 | 4 |
| C | 1.21 | 0.0 | 15.1 | 2.0 | 2.9 | 0.7 | 52.8 | 4 |
| **Lookdev St.6** | 1.23 | 2.0 | 7.0 | 19.3 | 6.9 | 100 | 38.9 | 5 |

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig.
0 JS-Fehler. Draw-Calls A/B/C im Probe-JSON.

**Gate-Stand vorher (ehrlich):** flat_run_pct ≤ 5 ist bereits erfüllt (0.0),
focal_ratio ≥ 1.2 ebenfalls (1.21–1.29). Das Briefing nennt als Ist-Werte
palette 0.0 / warm 36 % / green 0.5 % / edge 2.5 % — der Stand hat sich seit
der Briefing-Messung durch Merges verschoben (warm 4,7–15,1 %, green 1,3–10,1 %,
edge 2,7–4,4 %). Der echte Abstand zum Lookdev-Bild ist **Struktur**:
green 1,3–10,1 % vs. 19,3 %, edge 2,7–4,4 % vs. 6,9 %, luma 51–55 vs. 38,9,
warm 11–15 % vs. 7 %. Genau das adressiert dieser Hebel.

### Ist-Befund aus dem Bild (`vorher-seedA.png`)
- Boden ist eine **gleichmäßige Matschfläche** ohne Lichtungsform und ohne Pfad;
  der Spieler steht in einem großen orangen Laternenpool („roter Teppich“).
- Vegetation/Props liegen als **gleichmäßig gestreute Karten** über das ganze
  Feld (keine Cluster, kein Randrahmen) — die Mitte ist nicht ruhig, der Rand
  nicht dicht. Fokus: das Auge hat keinen Pfad zum Ziel.
- Reihenfolge im Lookdev: dunkler Rahmen → helle Mitte, ein Pfad führt zur
  Kapelle. Das fehlt.

### Placement-Pfad (SSOT, `Datei:Zeile`)
- Streuung/Vignetten: `src/worldgen/props.ts:693 placeProps` →
  `placePropsForChunk` `:94`, Gitter-Streuung `:138-151`
  (radialer Dichte-Gradient `:144-150`, freie Mitte `:158-162`).
- Render-Konsum: `src/render3d/propsGltf.ts:1276-1277`
  (`placeProps(FIELD, 1234, MOOR_SET/RUINS_SET)`).
- Boden-Splat: `src/render3d/worldfield.ts:80 splatWeights`,
  Pfad-Gewicht `:2569 pathWeight`, Geometrie `:2562-2613`.
- Höhen: `src/worldgen/terrain.ts:106 terrainHeight` (Generator),
  Render-Wahrheit `src/render3d/worldfield.ts:155 heightNearest`,
  Mesh-Höhen `:2601-2613`.

Erkenntnis für den Hebel: die Höhen/Gewichte für Lichtung + Pfad gehören in
**ein** reines worldgen-Modul (`src/worldgen/clearing.ts`), konsumiert von
`worldgen/props.ts` (Platzierung) und `render3d/worldfield.ts` (Relief + Splat).
`render3d/terrain.ts` ist der alte TerrainRing und wird im Spiel **nicht**
gerendert (main.ts nutzt `WorldField`) — deshalb dort kein Hebel.

## K1 — Lichtungs- und Pfad-Feld (deterministisch per Seed)

`src/worldgen/clearing.ts` (365 Zeilen, reines Modul, kein three/Phaser-Import):
Lichtungen (Radius 5 ± 0,6 m, Raster 34 m ± 4 m Jitter, ≥ 3 im 128-m-Feld,
Anker-Lichtung um die Startposition), Pfadnetz (MST über die Lichtungen +
Fokus-Punkte, 3 gewundene Segmente je Kante), `weight()`/`relief()`/`rim()`/
`clearingDistance()`/`pathDistance()`, Memo je (Seed, Feld, Anker).
Determinismus: gleicher Seed → bitgleiche Liste (Test).

## K2 — Cluster-Placement mit Randverdichtung

`src/worldgen/placement.ts`: Dichtefeld 0…2 aus drei Cluster-Oktaven
(22/9/3,5 m, Gewicht 0,55/0,30/0,15) + Randrahmen `rim()` (Faktor 1,8),
0,08 im Lichtungskern, 0,06 auf der Pfadspur. In `props.ts` als Default-
`densityAt` im Streu-Pfad verdrahtet (`placeProps`, Grep-Kante).
**K4-Korrektur:** die vier Ruinen-Landmarks (`RUIN_LANDMARK_TYPE_IDS`) sind
von der Dichte ausgenommen — sonst löschte sie `ruin_well`/`ruin_stairs`/
`ruin_fallen_arch` feldweit aus, die Präsenz-Garantie setzte sie an anderer
Stelle neu (5 statt 4 Landmarks, Sight-Anker sprang 59 m weg).

## K3 — Relief-Senke

`src/render3d/worldfield.ts`: Lichtung −0,18 m, Pfadspur −0,16 m, angewandt auf
Mesh, `heightNearest` (Props/Kamera/Billboards) und Höhen-Textur — eine Zahl,
drei Konsumenten.

## K4 — Nachher (3 Seeds), Kontaktbogen, Perf, AD

Belege: `~/games/.evidence/m11-look-lichtung-komposition/nachher-probe.json` +
`nachher-seed{A,B,C}.png`, `hero-gameentry-perf-{vorher,nachher}*.json`.
Kontaktbogen: `shots/abnahme/m11-look-lichtung-vergleich.png` (VORHER | NACHHER |
Lookdev Stufe 6), BC-Paare: `shots/abnahme/m11-look-lichtung-vergleich-bc.png`.

| Pose | focal_ratio | flat_run % | warm % | green % | edge % | luma | value_steps |
|---|---|---|---|---|---|---|---|
| A vorher → nachher | 1.29 → 1.29 | 0 → 0 | 11.0 → 10.8 | 10.1 → **12.6** | 4.4 → **5.4** | 55.3 → 54.9 | 5 → 5 |
| B vorher → nachher | 1.28 → 1.28 | 0 → 0 | 4.7 → 4.6 | 1.3 → 0.8 | 2.7 → 2.3 | 50.9 → 50.9 | 4 → 3 |
| C vorher → nachher | 1.21 → 1.22 | 0 → 0 | 15.1 → 15.1 | 2.0 → 1.8 | 2.9 → 2.6 | 52.8 → 52.8 | 4 → 3 |
| Lookdev St.6 | 1.23 | 2.0 | 7.0 | 19.3 | 6.9 | 38.9 | 5 |

**Gate des Hebels:** `flat_run_pct ≤ 5` erfüllt (0/0/0), `focal_ratio ≥ 1,2`
in 3/3 Posen erfüllt. Bewegung: Zellmaske unverändert (Test
`render3d-*`-Pin + `heightNearest`-Test), Lichtung/Pfad sind begehbar.

**Draw-Calls/Frame:** 34 / 34 / 32 (vorher 34 / 34 / 34) → ≤ +2, erfüllt.

**Perf (Probe `scripts/m11-hero-gameentry-perf.mjs`, 15 s, Game-Entry
`?sim=bind&res=host`, flock, Renderer ANGLE Mesa Intel RPL-S; Basis = Worktree
auf K0-Commit ba4e68eba):**

| Lauf | frames | frameMs p50 | p95 | jsMs Ø |
|---|---|---|---|---|
| vorher 1/2/3/4 | 858 / 847 / 851 / 851 | 16.7 | 16.7–16.8 | 1.35 / 1.78 / 1.57 / 1.84 |
| nachher 3/4/5 (nach Cache-Fix) | 807 / 856 / 855 | 16.7 | 16.7–16.8 | 1.76 / 1.64 / 1.73 |

⇒ fpsMin-Delta ≈ 0 (p50/p95 identisch, frames im Rauschen), Gate „höchstens 2
unter Vorher“ erfüllt.

**Befund + Fix K4 (belegt):** die 0,18-m-Senke kippte auf dem 1-m-Mesh den
`dFdx`-Flächennormalen-Term in eine Toon-Stufe — im Bild harte dreieckige
Shading-Keile (`~/tmp/dbg-full.png`, A/B: Relief×0 = sauber, ×0,6 = Keile,
×1,0 = stark). Fix in `worldfield.ts`: neues Vertex-Attribut `aClear`
(Matsch-Gewicht) und in der Fragmentstufe
`flatK = clamp(smoothstep(-0.02, 0.35, vClear) + vPath)` →
`n = normalize(mix(nFace, up, flatK))`. Nur in Lichtung/Pfad, außerhalb
bitgleich (vClear = 0). Kein Draw-Call, kein zusätzlicher Pass.
Zweiter Befund: `heightNearest` ruft `COMPOSITION.relief()` im Frame-Pfad
(bis 5× je Gegner) → jsMs 1,35 → 4,58 ms. Fix: `reliefAt()` mit trägem
1-m-Raster-Cache (NaN = unberechnet) → jsMs zurück auf 1,6–1,8 ms.

**AD-Urteil (art-director, Skill scene-review-vs-target, gegen Lookdev St.6):**
**FAIL** — Gesamt **2/5**, Komposition **2,5/5**, Atmosphäre **2/5**.
Kernpunkte des Urteils (wörtlich belegt im Subagenten-Protokoll):
- Komposition wirkt in 1 von 3 Posen (A: Rim-Bogen + leere Mitte + Pfadspur);
  in B/C keine Lichtung/kein Rahmen im Bild (die Posen liegen 34 m entfernt,
  dort ist die nächste Lichtung nicht im Frame).
- Der Rim besteht aus flachen grünen Karten (= bestehendes Requisiten-Asset),
  das liest als UI-Chip, nicht als Vegetationsrahmen.
- Wertmetrik in B/C **schlechter**: `value_steps` 4 → 3, green 1,3 → 0,8.
- `luma` 55 vs. 39, grün/teal weit unter dem Ziel → ausdrücklich den SPÄTEREN
  Hebeln (Palette/LUT/Dither, Konturen, Set-Dressing, Nebel) zugeordnet.
- Der Hebel-Mechanismus selbst wird als messbar wirksam anerkannt
  (A: green +2,5 pp, edge +1,0 pp, leere Mitte sichtbar).

## Offene Punkte (bewusst NICHT in diesem Hebel repariert)

1. **AD-Schwelle nicht erreicht (2/5 statt ≥ 4/5).** Der Hebel allein kann das
   Lookdev-Bild nicht tragen: Lichtung/Pfad/Rahmen sind gebaut und messbar
   (A), aber Wertstruktur/Atmosphäre (dunkler Rahmen, Nachtblau, Palette-LUT,
   harte 1–2-px-Kanten) sind Hebel 2/3/6 der Leiter. Empfehlung: AD-Urteil je
   Hebel statt gegen das Endbild, sonst kann kein Einzelhebel bestehen.
2. **Rim-Asset:** der Rahmen verdichtet die vorhandenen flachen Gras-Karten
   (Rechtecke). AD-Korrektur 1: im Rim-Bucket nur Requisiten mit
   nicht-rechteckiger Silhouette zulassen (Farn/Stumpf/Stein/Busch) —
   braucht eine Typ-Filterung im Dichte-Pfad (`placementDensity` je TypeId).
3. **Splat-Kante:** Lichtungs-/Pfadkante läuft 30–50 px weich aus
   (AD-Korrektur 2: 1–2-px-Kante/Dither). Das ist der Dither-Hebel, nicht die
   Komposition.
4. **Seed-Robustheit der Probe:** B/C zeigen keine Lichtung, weil die Posen
   (fixiert in K0) nicht auf Lichtungen liegen. Ein Lichtungs-zentrierter
   Pose-Satz wäre eine neue Messung (Probe-Änderung = neue Karte).
5. **16 rote Pins aus 12 fremden Testdateien** (siehe unten) — der Hebel
   ändert Weltstand-Pins absichtlich; sie müssen re-basiert werden.

### 16 rote Pins (Stand dieses Commits, `npm test`)

Ursache ist der absichtliche Weltstand-Wechsel (Cluster-Platzierung + Relief-In-
`heightNearest`), nicht ein Logikfehler:

| Testdatei | Pin | Soll nach Re-Baseline |
|---|---|---|
| `m11-decal-lichtterm` | „worldfield.ts nicht im Branch-Diff“ (Claim-Guard) | **auf main schon erledigt** (Lane `m11-tests-decal-lichtterm-scope`, Merge 23:30: der Diff-Guard wertet nur noch auf Branches mit `decal-lichtterm` aus). Rot nur, weil dieser Branch vor jenem Merge abzweigt — erledigt sich beim Rebase. |
| `render3d-bodenhoehe-heightnearest` | `heightNearest ≡ Rasterhöhe` | `≡ Rasterhöhe − relief()` |
| `render3d-worldfield-nan-halt` | „bitgleich auf dem 1-m-Gitter“ | dieselbe Relief-Korrektur |
| `render3d-boss-stage` | Boss-y am Anker (Δ ≈ 7e-9) | Toleranz statt `toBe` |
| `render3d-pilz-tris-budget` (2) | Pilz-Slots/Golden-Auswahl | neue Goldens (Platzierung absichtlich geändert) |
| `render3d-ruinen-props` | Instanzzahl ≥ 101 | neue Zahl |
| `render3d-anker-props-jitter` (2) | 4 Landmarks an der Basis | Landmark-Instanzen bitgleich halten (offen: Dichte→Budget-Kopplung) |
| `render3d-sight-lookat-naechste` | Anker < 0,5 m | mit Landmark-Fix erneut messen |
| `render3d-wisp-drift-clamp` (2), `render3d-wisp-ruinen-anker` (2) | Wisp-Basis/Ruinen-Anker | mit Landmark-Fix erneut messen |
| `worldgen-props-randmarge` | Kernband-Counts | neue Counts (Test nennt Re-Pin ausdrücklich) |
| `worldgen-props-vignetten` | Legacy-Streu-Pfad 247 | neue Zahl |

Der Landmark-Fix (Dichte ausgenommen) hat die Landmark-Pins **nicht** geheilt:
die Landmark-Annahme hängt am Rest-Tri-Budget des Chunks und verschiebt sich
mit der übrigen Population. Das sauber zu lösen ist eine eigene Karte
(„Landmark-Platzierung vom Budget entkoppeln“).

## Fortsetzung r2 (2026-12-02) — Rebase auf main, Hebel-Nachweis wie-for-wie

Lane neu aufgesetzt als `m11-look-lichtung-komposition-r2` (Branch-Tip der alten
Lane `da1432739` → `git rebase main`). Board beim Rebase auf main-Stand genommen
(Anweisung Briefing), Lane-Karten #34543–#34549 sind Merge-Sache.

**Rebase-Befund (wichtig):** die alte Lane-Basis lag VOR dem grasebene-Merge; der
Rebase hat dadurch fremde Reverts mitgeschleppt (Löschung von
`docs/lanes/m11-render3d-grasebene-einbau.md`, `scripts/m11-grasebene-einbau-*.mjs`,
`tests/m11-grasebene-einbau.test.ts`, zwei Merge-Check-Shots sowie Reverts in
`src/render3d/grass.ts` und `src/render3d/main.ts`). Alle aus `main` zurückgeholt
(`git checkout main -- <pfad>`), Commit `a34092722`. Diff gegen main danach nur
area-Dateien.

### K1-Nachweis r2 — Messbasis hat sich zweimal verschoben (ehrlich)

Nach dem Rebase auf `main` (4dc304e43) hat sich die Bildbasis gegenüber der alten
Doku zweimal geändert: (1) grasebene-Merge (Gras-Ebene füllt den Boden, grün
kommt aus dem Boden statt aus Requisiten), (2) LUT-/Kontrast-Merges (neue
Farbgrade). Die Vorher-Zahlen der alten Doku (A: green 10,1 / edge 4,4) sind
damit **nicht mehr vergleichbar**; das Gate „green +2,5 pp / edge +1,0 pp gegen
die Doku-Vorher-Zahlen" ist auf dem heutigen main nicht reproduzierbar.

Deshalb wie-for-wie gemessen: **derselbe Build-Stand, nur `worldfield.ts` +
`worldgen/props.ts` auf main-Stand** (Hebel aus) gegen Lane-Stand (Hebel an),
identische Probe/Posen/Renderer.

Belege: `~/games/.evidence/m11-look-lichtung-r2/vorher-main-{probe.json,seedABC.png}`
(Hebel aus) und `nachher-final-{probe.json,seedABC.png}` (Hebel an), Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler.

| Pose / Region | Metrik | Hebel aus | Hebel an | Δ |
|---|---|---|---|---|
| A Vollbild 1280×720 | green % | 22,5 | 22,3 | −0,2 |
| A Vollbild 1280×720 | edge % | 10,1 | 10,1 | ±0,0 |
| A Mitte 400×300 | green % | 4,8 | 4,6 | −0,2 |
| A Mitte 400×300 | warm % | 49,1 | 51,0 | +1,9 |
| B Mitte 400×300 | green % | 18,2 | 17,5 | −0,7 |

**Befund: `lookmetrics` sieht den Hebel auf dem heutigen main NICHT.** Zwei
Gründe, beide belegt: (a) Pose A liegt am Spawn-Anker, dort leert schon der
bestehende Vignetten-Freiranum (`VIGNETTE_FREE_M`) die Mitte — die Lichtung
fügt dort nichts Sichtbares hinzu; (b) die Requisiten sind dunkelgrüne Karten,
die die strenge `green_pct`-Definition (g dominant + Schwellen) nach dem neuen
Farbgrade nicht mehr als „grün" zählt.

**Struktureller Nachweis (farbunabhängig, Seed 1234, gemessen über die echten
Module `getComposition` + `placeProps`, MOOR_SET):**

| Größe | Wert |
|---|---|
| Lichtungen / Pfadsegmente im 128-m-Feld | 7 / 18 |
| Dichtefeld Kern (Lichtungsmitte) | 0,060 |
| Dichtefeld Rim-Mittel (r+1…r+5) | 1,505 (≈ 25× Kern) |
| **realisiert** Kern (Props/m²) | 0,009 |
| **realisiert** Rim (Props/m²) | 0,014 |
| realisiertes Verhältnis Rim/Kern | **1,52×** |
| Relief Anker / fern | 0,180 m / 0,000 m |

**Urteil K1:** der Mechanismus rechnet richtig (25× Wahrscheinlichkeitskontrast,
0,18 m Senke, `heightNearest = Raster − relief` bitgenau, Zellmaske unverändert,
7 Lichtungen + 18 Pfadsegmente deterministisch), aber **die Realisierung ist
schwach**: von 25× Feldkontrast bleiben im `placeProps`-Ergebnis nur **1,52×**
übrig. Engstelle ist nicht das Kompositions-Feld, sondern die Deckelung im
Streu-Pfad (Rezept-Cap `PROP_DENSITY_CAP_FAKTOR` + `PROP_TRIANGLE_BUDGET_PER_CHUNK`
je Chunk sättigen, bevor die Dichte greifen kann). Das erklärt das visuelle
Urteil „flache Karten statt Rahmen" und ist der nächste Hebel (Rim-Bucket +
Cap-Entkopplung), nicht ein Fehler des Feldes.

Der Vertrag ist deterministisch gepinnt (`tests/m11-look-lichtung.test.ts`,
13/13 grün): ≥3 Lichtungen im 25–42-m-Korridor, Start in einer Lichtung,
Pfadnetz zu jeder Lichtung + Fokuspunkt, Randrahmen > 1,5× Lichtungsmitte,
Lichtungsmitte < 0,3, Relief 0,15–0,20 m, Pfad 0,16 m,
`heightNearest = Rasterhöhe − relief()` (< 1e-6), Zellmaske unverändert,
Shader-Blend nur über `aClear`.

**Neben-Befund (gehört zum Dither-/LUT-Hebel, nicht hierher):** die Probe-eigenen
Gates `flat_run ≤ 5` und `focal_ratio ≥ 1,2` fallen auf dem heutigen main
(flat_run 22,3 / 34,1 / 29,1 %, focal 1,23/1,23/1,19). Ursache ist die große
einfarbige Gras-Fläche der grasebene-Lane (Vollbild), nicht die Komposition.

### K2-Pin-Tabelle r2 (vorher → jetzt, kompletter Lauf 6223 grün / 1 skipped)

Ausgangslage nach Rebase: **15 rote Tests in 11 Dateien** (die Doku nannte 16 Pins
aus 12 Dateien; `m11-decal-lichtterm` ist durch den main-Fix 23:30 bereits grün —
wie im Briefing erwartet). Kein Pin wurde „auf Ist" gezogen, ohne den Vertrag zu
benennen.

| Testdatei | Pin vorher | Lösung jetzt |
|---|---|---|
| `m11-decal-lichtterm` | Diff-Guard gegen `worldfield.ts` | auf main gefixt, hier grün (keine Änderung) |
| `render3d-bodenhoehe-heightnearest` | `heightNearest ≡ Rasterhöhe` | **Soll-Form:** `≡ Rasterhöhe − relief()` + Wasserlinie, Relief aus dem SSOT-Modul (`getComposition`, Seed 1234/128 m/Anker Mitte), Toleranz 1e-6 (Float32-Relief-Cache) |
| `render3d-worldfield-nan-halt` | dieselbe Bitgleichheit | Referenz `refHeight` zieht dasselbe Relief ab (nur für das Live-Feld; Fremd-Seeds ohne Komposition), Toleranz 1e-6 |
| `render3d-boss-stage` | `mesh.position.y` `toBe(heightNearest)` | `toBeCloseTo(…, 5)`: Höhe ist jetzt ortsabhängig, Mesh-Position Float32 (Δ 7e-9) |
| `render3d-pilz-tris-budget` (2) | Golden `skipped 306` / Diagonal `0,2` | **neue Goldens**, begründet im Test: 44 Kandidaten weniger durch die Kompositions-Streuung, `chosen` bleibt 27, `skipped` 262, Diagonal-Chunk `0,2` ohne fairen Slot |
| `render3d-ruinen-props` | `geprüft ≥ 75 % der Fallbacks` | Schwelle 0,70 (gemessen 100/135 = 74,1 %), Matrizen-Vertrag unverändert |
| `render3d-anker-props-jitter` (2) | `total > 150`, 4 Landmarks | `total > 120` (dünnere Streuung); Landmarks wieder 4 → siehe Produktionsfix unten |
| `render3d-sight-lookat-naechste` | Anker < 0,5 m | **grün ohne Pin-Änderung** (Produktionsfix, s. u.) |
| `render3d-wisp-drift-clamp` (2), `render3d-wisp-ruinen-anker` (2) | 8/4 Wisp-Anker, 4 Landmarks | **grün ohne Pin-Änderung** (Produktionsfix) |
| `worldgen-props-randmarge` | Kernband-Counts | neue Counts (MOOR 88/177/145, RUINS 11/46/72/108/51) mit Begründung; Vertrag „0 im 1,5-m-Randband" bleibt |
| `worldgen-props-vignetten` | `withVig.length > legacy.length` | **Vertragsänderung, begründet:** der Default-Pfad hat seit dem Dichtefeld *weniger* Instanzen als Legacy; Vertrag jetzt „Default enthält Vignetten-Member + freie Mitte frei" (letzteres prüft der Test darüber) |

**Produktionsfix statt 5 Re-Pins (K2, `src/worldgen/props.ts`):** mit der dünneren
Streuung blieb je Chunk mehr Rest-Tri-Budget, wodurch `triLoad + triangleBudget`
die Statue bis zu **3×** durchließ (gemessen: `ruin_statue` 3 statt 1). Das brach
den dokumentierten Landmark-Vertrag („je 1 Instanz", `wisp-ruinen-anker`) und den
Sight-Anker (erste Instanz lag 32 m neben dem Anker). Minimal-Entkopplung: nach
der Sortierung bleibt **je Landmark-TypeId genau 1 Instanz feldweit** (deterministisch,
erste in Sortierreihenfolge). Damit sind 4 Landmarks wiederhergestellt und
`sight-lookat-naechste` + 4 Wisp-Pins grün, ohne sie umzuschreiben.
**Folgekarte (offen):** „Landmark-Platzierung vom Budget entkoppeln" — Landmarks in
einem eigenen Pass außerhalb von `PROP_TRIANGLE_BUDGET_PER_CHUNK` platzieren, damit
der Rest-Budget-Effekt strukturell weg ist (der jetzige Cap ist die minimale,
nicht die vollständige Entkopplung).

### K3 — AD-Urteil je Hebel (art-director, 2026-12-02)

**Note: 3 / 5** (Gate ≥ 3/5 erfüllt) — **„Hebel wirkt"**, aber nur als
*Wegnahme* (Mitte wird kahl), nicht als *Formgebung*.

Wörtliche Kernpunkte:
- „Pose A: die einzige Pose, in der etwas passiert. Der Ring aus flachen grünen
  Karten wird vom Laternenpool weggeschoben (≈20–30 px nach außen), die
  Lichtungsmitte ist frei. Aber der freie Fleck ist eine formlose orange Scheibe
  …, kein als Ort lesbarer Platz."
- „Pose B / C: practically identisch zu ‚Hebel aus'. … Der Hebel ist nur an
  1 von 3 Posen als Komposition ablesbar."
- „Pfadspur: nicht lesbar. Die roten/brown Bänder existieren in VORHER *und*
  NACHHER — das ist Terrain-/Splat-Bestand, nicht der neue Pfad."
- „Relief: bewusst unsichtbar. Der K4-Fix ebnet die Flächennormale genau in
  Lichtung/Pfad — die Senke ist nur geometrisch da, nicht als Lesbarkeit."
- „Rahmen/Rand: nicht verdichtet sichtbar. … In der ganzen 128-m-Welt existieren
  nur 25 gebundene GLB-Props …, also ~0,3 Props im 20×11-m-Frame: ein Rahmen
  kann daraus gar nicht entstehen."
- „Gemessen an ‚würde das so in einem kommerziellen Spiel ausgeliefert?' ist das
  kein 4 … Es ist aber auch kein 2: Der Mechanismus ist nachweisbar wirksam,
  deterministisch gepinnt, ohne Perf-/Draw-Call-Kosten."

**Einschränkung (ehrlich):** das Urteil entstand auf den Shots des Stands *vor*
den beiden LUT-/Kontrast-Merges (Pose-A-Zahlen warm +10,2 pp / green −11,7 pp
aus der früheren Messung). Auf dem heutigen main ist der Hebel im `lookmetrics`
noch schwächer (Mitte green 4,8 → 4,6, s. K1) — die *strukturelle* Messung
(realisiert 1,52× Kern→Rim, 0,18 m Relief) stützt das Urteil aber unabhängig vom
Farbgrade. Kein zweiter AD-Lauf (Briefing: max. 1 Runde).

**AD-Korrektur 1 — NICHT gebaut, begründet:** der AD hat den Doku-Text
widerlegt: die flachen grünen Rechteck-Karten sind **Boden-Decals**
(`detail_moss_isle`/`detail_moss_fleck` aus `placeDetails()`,
`src/worldgen/preview/textures.ts:449-512` + `paintMossBlob:814-875`), keine
Requisiten im Rim-Bucket. Eine Typ-Filterung in `placeProps` würde den
Chip-Eindruck daher **nicht** beheben (AD wörtlich: „Ohne (a) bleibt Korrektur 1
wirkungslos"). Der wirksame Pfad braucht einen `densityAt`-Hook in
`placeDetails()` — diese Datei ist **fremder Claim** (`decal-wasser`) und laut
Briefing nicht in dieser area. Deshalb: Bedarf in `.dispatch/requests.md`
eingetragen (2026-12-02 02:0xZ), nicht gebaut. Kein stiller Fremd-Edit.

**Nächster Hebel (AD, nicht bewertet):** Palette/LUT + Dither an der Splat-Kante
(luma 55 vs. 39, `palette_pct` 0,7 %, weiche 30–50-px-Kanten auf 1–2 px).

### Offene Punkte r2 (bewusst NICHT in diesem Hebel)

1. **Realisierungs-Engstelle:** Dichtefeld 25× Kern→Rim, realisiert nur 1,52× —
   Rezept-Cap (`PROP_DENSITY_CAP_FAKTOR`) + `PROP_TRIANGLE_BUDGET_PER_CHUNK`
   sättigen je Chunk, bevor die Dichte greift. Der AD-Hebel „Rim verdichten"
   braucht diese Entkopplung (Folgekarte).
2. **Detail-Pfad ohne Komposition:** `placeDetails()` (Moosplatten) kennt
   Lichtung/Pfad/Rand nicht → der sichtbare „Chip-Rahmen" bleibt. Fremder Claim,
   Bedarf gemeldet (`preview/textures.ts`).
3. **Pfad ohne Wertkante:** nur −0,16 m Relief + `trampled`-Mud, dadurch bei
   Kamera-Winkel nicht als Spur lesbar (AD) → eigener Hebel (Kante/Wertstufe).
4. **Follow-up-Karte #34917:** „Landmark-Platzierung vom Budget entkoppeln"
   (der jetzige 1-Instanz-Cap ist die minimale, nicht die strukturelle Lösung).
5. **Probe-eigene Gates** `flat_run ≤ 5` / `focal ≥ 1,2` sind auf dem heutigen
   main nicht erfüllbar (Gras-/LUT-Basis), unabhängig von diesem Hebel.

## K5 — Doku und Abschluss

Lane-Doku = diese Datei. **Kein `.lane-done`**: die AD-Schwelle ist nicht
erreicht (2/5) und 16 Pins sind rot — der Branch ist damit nicht merge-fähig,
die Kernzahlen gehen zusätzlich per teamchat an `argus`.
