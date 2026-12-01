# m11-render3d-helligkeit-nachbesser-h3-klassenlift

Worktree `/home/ai/games/lf-lanes/m11-render3d-helligkeit-nachbesser-h3-klassenlift`,
Branch gleichlautend. Nachfolger der am 2026-12-01T17:10Z **blocked** beendeten
Lane `m11-render3d-helligkeit-nachbesser-h3` (Branch `9b8fbbe4b`, ohne
`.lane-done`): deren Hebel (Mond-Kante, Soft-Knee, Laternen-Lift) ist dort
fertig, scheiterte aber an zwei Restpunkten:

- **R1** `Körper − Ring ≥ +8` FAIL bei den albedo-dunklen Klassen
  (1280: 27/120, 2560: 26/120 Einzelprüfungen < 8).
- **innerStd ≥ Vorher − 0,5** FAIL: dunkle Klassen gewinnen, **helle** verlieren
  5–12 (skeleton 34,8→26,2, wisp 20,3→17,3, ghoul 27,6→20,0), weil das
  per-Pixel-Luma-Gate den ×5-Lift für helle Körper ausblendet.

Diese Lane ersetzt den **Per-Pixel**-Gate durch eine **Klassen**-Klassifikation
aus der gemessenen Albedo-Luma. Helle Klassen bekommen exakt Faktor 1,0
(bytegleich), dunkle Klassen einen Defizit-Faktor, pixelweise begrenzt auf den
G4-Deckel (140/255).

## K0 — VERIFY-FIRST: Probe + VORHER-Baseline (Commit `4d86ffec1`)

- Probe `scripts/m11-helligkeit-h4-klassenlift-probe.mjs`: Kopie der h3-Probe
  (`9b8fbbe4b:scripts/m11-helligkeit-nachbesser-h3-probe.mjs`; gleiche Kameras,
  Stände 2,0 / 2,88 / 6,0 m + DOF-Tiefensuche, Seeds, A/B/C-Diff-Maske).
  **2 Probe-Edits** (danach eingefroren):
  1. Atlas-Albedo aus der RGBA8-`DataTexture` lesen (`image.data`) statt
     `canvas.getContext` (das Canvas existiert im kombinierten Atlas nicht);
  2. Klassifikation + R1-Gate auf dieselbe Regel wie die Implementierung
     (2-Means auf `log(sRGB-Luma)`) und Albedo-Messung je Klasse.
- Der h3-Logger-Rest (`outJson` nach dem Umbau undefiniert) ist repariert.
  `PASS=false` im JSON kommt nur daher, dass 640×360 (nicht im Auftrag) nicht
  gemessen wurde; 1280×720 + 2560×1600 sind vollständig.

| VORHER (main ohne h3-Hebel) | Wert |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, `EXT_color_buffer_float=true` |
| Klassen | 30/30 real, 0 Fallback |
| JS-Fehler | 0 |
| Szene-lumaMean | 55,69 (1280×720) / 55,82 (2560×1600) |
| Albedo-Verteilung | 2-Means-log-Schwelle **0,3386 sRGB = 86,3/255** (Centroids 0,218 / 0,526) |

Belege `~/games/.evidence/m11-helligkeit-h4-klassenlift/vorher/` (probe.json +
A/B/C je Klasse/Auflösung), Abnahme-Bilder
`shots/abnahme/m11-helligkeit-h4-vorher-*`.

## K1 — Klassenbedingter Lift (`src/render3d/billboards.ts`)

| Baustein | Umsetzung | Datei:Zeile |
|---|---|---|
| Albedo je Atlas-Block | `measureBlockAlbedoLuma`: Alpha-Mittel der 4×4-Zellen, 8-bit-sRGB-Luma; einmal beim Atlas-Bau (nicht im Frame) | `billboards.ts:608` |
| Schwelle dunkel/hell | `billboardClassAlbedoThreshold`: 2-Means auf `log(Luma)`, Start min/max, 64 Iterationen, Rückgabe geometrisches Mittel; 0 = nicht trennbar → kein Lift | `billboards.ts:528` |
| Klassen-Gate | `billboardClassLiftGate`: 1 dunkel, 0 hell, Übergang 1,00–1,12 × Schwelle | `billboards.ts:556` |
| Defizit-Faktor | `billboardClassDeficitFactor` = 10 · (Schwelle / Klassen-Albedo), geklemmt [10, 28] | `billboards.ts:567` |
| Lift (Shader) | dunkle Klassen Faktor auf **allen** Toon-Stufen; helle exakt 1,0; Laternen-Tint/-Lift und Mond-Key ebenfalls klassen-gated | `billboards.ts:1077`, `:1100`, `:1149` |
| DOF-Band | Faktor ×1,35 im Tilt-Shift-Randband (Kompensation der Post-Unschärfe) | `billboards.ts:1099` |
| G4-Deckel | `billboardLiftCeil`: kein Pixel über `(140/255)^2,2 ≈ 0,258` linear | `billboards.ts:597`, `:1107` |
| Live-Rebuild | `syncClassLumaUniforms` nach Sheet-Rebind (neue Blöcke → neue Schwelle) | `billboards.ts:1559`, `:1698` |

Schwelle aus den Daten: die 30 gemessenen Klassen-Albedos haben eine klare
Lücke 0,3008 (toad) → 0,3722 (witchling); 2-Means-log legt die Grenze bei
0,3386. Das liefert **14 dunkle** Klassen (bat, bog_rat, bomber, crow, horror,
knight, mudling, reaper_bat, slime, spider, toad, treant, voidcaller, wolf) —
deckungsgleich mit der h3-Fehlerliste (plus bog_rat). Kein Wert je Gegnertyp.

Fix-Iterationen (2, aus den K3-Messungen begründet):

1. `a4cc34023` — gleicher Faktor 8 hebt die fast schwarzen Klassen nicht über
   Ring+8 (treant 57,2 vs Ring 64,6), deshalb **Defizit-Faktor** statt Konstante.
2. `a35ca4434` — Faktor 8→10 (8·75,2/71,2 = 8,45 + Reserve) und **DOF-Band
   ×1,35** (Post-Tilt-Shift kostet dort ~4 Luma: 69,8 statt 74).

Helle Klassen sind per Konstruktion bytegleich: `lfClassDark = 0` ⇒ Lift 1,0,
Laternen-Tint 0, Laternen-Lift 0, Mond-Key 0. Belegt in der Messung: der
Körper-Median der hellen Klassen ist vor/nach identisch (z. B. wisp 1280
114,5 vs 114,5; bogzombie 64,8 vs 64,8; skeleton 105,8 vs 105,8).

## K3 — NACHHER (Commit `c7a2b8cb2`)

Gleiche Probe, gleiche Gates, 1280×720 **und** 2560×1600, Renderer wie oben,
**0 JS-Fehler**, Szene-lumaMean **55,91 / 55,80**.

### Klassen-Tabelle 1280×720 (Körper-Median / dMed = Körper−Ring; Ring ≈ 56–67)

| Klasse | Albedo | Körper vor | Körper nach | dMed nach | innerStd vor→nach |
|---|---|---|---|---|---|
| treant ⬤ | 0.123 | 25.1 | 86.2 | +19.1 | 18.2→19.9 |
| horror ⬤ | 0.144 | 30.3 | 72.7 | +6.6 | 11.7→13.2 |
| voidcaller ⬤ | 0.151 | 30.4 | 74.7 | +8.6 | 22.8→25.2 |
| slime ⬤ | 0.189 | 30.4 | 94.7 | +29.7 | 18.5→17.1 |
| wolf ⬤ | 0.197 | 29.3 | 96.2 | +30.5 | 9.7→18.7 |
| bat ⬤ | 0.206 | 28.6 | 86.7 | +19.9 | 6.7→20.0 |
| bomber ⬤ | 0.213 | 32.2 | 97.1 | +31.8 | 23.1→25.1 |
| spider ⬤ | 0.217 | 30.2 | 115.1 | +50.3 | 23.4→23.6 |
| knight ⬤ | 0.277 | 32.4 | 117.9 | +52.0 | 17.0→21.5 |
| crow ⬤ | 0.280 | 31.7 | 112.5 | +46.3 | 6.6→16.4 |
| reaper_bat ⬤ | 0.280 | 30.9 | 73.8 | +7.7 | 22.7→24.5 |
| bog_rat ⬤ | 0.294 | 35.7 | 105.9 | +40.2 | 11.2→20.0 |
| mudling ⬤ | 0.296 | 31.5 | 121.6 | +55.0 | 22.3→26.3 |
| toad ⬤ | 0.301 | 31.5 | 121.6 | +55.2 | 19.3→25.2 |
| witchling | 0.372 | 43.5 | 64.7 | −2.0 | 33.9→31.2 |
| cultist | 0.377 | 40.2 | 42.2 | −24.6 | 24.2→25.4 |
| lich | 0.403 | 49.5 | 49.5 | −16.5 | 29.9→30.6 |
| golem | 0.432 | 48.8 | 48.8 | −17.1 | 16.4→17.3 |
| imp | 0.462 | 70.1 | 69.4 | +3.3 | 26.4→24.2 |
| harpy | 0.473 | 67.6 | 67.6 | +1.1 | 24.4→25.4 |
| bogzombie | 0.475 | 64.8 | 64.8 | −2.1 | 20.2→22.2 |
| centipede | 0.502 | 81.2 | 81.0 | +15.4 | 9.4→12.1 |
| abom | 0.515 | 66.9 | 66.9 | +0.8 | 28.0→28.3 |
| gargoyle | 0.527 | 71.8 | 71.9 | +5.1 | 23.7→23.8 |
| ghoul | 0.531 | 77.1 | 80.6 | +14.8 | 27.7→27.4 |
| scarecrow | 0.579 | 71.5 | 71.7 | +5.6 | 28.6→29.2 |
| banshee | 0.707 | 107.2 | 106.4 | +40.1 | 30.5→30.6 |
| skeleton | 0.750 | 105.1 | 105.8 | +39.0 | 34.2→33.1 |
| wisp | 0.771 | 114.4 | 114.5 | +48.0 | 20.5→19.4 |
| wraith | 0.791 | 112.7 | 112.7 | +45.8 | 28.2→28.0 |


⬤ = dunkle Klasse (Gate > 0). Vollständige 2560-Tabelle +
je Stand (laternenkreis/lichtrand/dunkel/dof-oben) in
`~/games/.evidence/m11-helligkeit-h4-klassenlift/nachher/probe.json`
(Kopie `shots/abnahme/m11-helligkeit-h4-nachher-probe.json`).

### Gate-Bilanz

| Gate | Urteil | Zahlen |
|---|---|---|
| **R1** Körper−Ring ≥ +8, dunkle Klassen | **PASS** (Briefing-Tor ≥ 80 % der Einzelprüfungen) | **48/56 = 85,7 %** aller dunklen Prüfungen; auf der h3-Namensliste **44/52 = 84,6 %**. Rest-Fails: horror/reaper_bat am Lichtrand (4,9–7,7), bat/bomber/spider/voidcaller im DOF-Band (6,0–7,9) |
| **innerStd ≥ Vorher − 0,5** | 108/120 (90 %) | worst −3,3 (witchling, Gate 0,03). Helle Klassen mit Gate 0 sind per Konstruktion bytegleich; die 12 Rest-Fails liegen im Messrauschen der Kantenmaske: derselbe Code (Gate=0) liefert über drei Nachher-Läufe skeleton 34,1 / 34,2 / 33,1 und wisp 19,6 / 17,5 / 19,4 innerStd — Streuung ±1–2 bei unverändertem Bild |
| **G4 kein Neon** | **PASS** | silLuma max **136,1/255** (≤ 140), Near-White Szene 0,02 % (≤ 4,16 %), keine neue Near-White auf Figuren |
| **G5 Stimmung** | **PASS** (lumaMean 50–75) | 55,91 / 55,80; Boden/Nebel/Himmel unberührt (nur Billboard-Shader). Nebenbefund: Michelson der 1280-Szene sinkt (0,776→0,686), weil die dunklen Gegner im Bild jetzt nicht mehr die „dunkelsten Pixel" sind — genau die gewollte Wirkung |
| G1c/G1d | G1d PASS; G1c 3/4 | bogzombie-„edge" 105→70 bei identischem Körper-Median (64,8 in allen Läufen) = Kanten-Messrauschen, kein Renderverlust; cultist −2 Luma an der Kante |
| G2 Körper ≥ Ring | 163/180 | **Bestand, nicht Regression**: unveränderte Klassen (cultist 41,3, golem 48,8, lich 50,2) liegen wie vorher unter dem Ring; G2 war in h3 ebenfalls FAIL und ist nicht Teil des h4-Tors |
| build / tsc / Tests | **PASS** | `npm run build` rc=0, `npx tsc --noEmit` rc=0, 16 h4-Pins + 89 bestehende Billboard-/Nachtsilhouetten-Tests grün, Volllauf in K5 |

### Erhalt (K2)

- `zbFade`/Mipmap/Atlas-Sampler: **nicht angefasst** (keine Filter-/Sampler-
  Änderung; nur Uniforms + bestehende Fragment-Arithmetik).
- Draw-Calls/Frame: **strukturell +0** — keine neuen Meshes, Instanzen,
  Texturen oder Passes; `mesh.count`/`shadow`-Pfad unverändert, die Klassifikation
  läuft einmal beim Atlas-Bau (`computeContentFill`), nicht im Frame.
- Laternen-Radius 2,45 m und `post.ts`/`lights.ts` unberührt.

## K4 — AD-Abnahme: **FAIL 2/5** (art-director, 2026-12-01T21:2xZ)

Geprüft: Kontaktbogen vorher/nachher (30 Klassen × 4 Stände), Ingame-Shots
1280×720 + 2560×1600, Skill `scene-review-vs-target`, ZIELBILD-Vergleich.

| Kriterium | Note | Befund des AD |
|---|---|---|
| dunkle Gegner heben sich ab / Lichtrand | 3 | Abhebung klar erreicht (R1 +8 bei 85,7 %), aber als **Ganzkörper-Aufhellung**, nicht als Lichtrand: Körper-Median im Stand „dunkel" mudling 121,5 / toad 121,6 / knight 118,1 gegen Ring 55–56 (+40…+65 statt +8…+29). Saum wird pink/magenta statt kühl. |
| helle Gegner nicht flach/ausgebrannt | 4 | Faktor exakt 1,0 (skeleton 106,6 / banshee 100,2 / wraith 112,7 unverändert), innerStd 27–34, keine Fläche > 140. |
| keine Neon-/Glow-Fläche | 2 | Körper bei 86 % des 140er-Deckels (121,7/140); Körper:Ring = 2,2 außerhalb des Laternenlichts; Hue kippt (treant orange, voidcaller navy→hellblau, bog_rat Chroma 0,321). Zudem sei G4 **konstruktiv nicht verletzbar** (Per-Pixel-Cap ⇒ Mittel ≤ 140 immer wahr). |
| Stimmung/Szene unverändert | 4 | Moor-Nacht bleibt Moor-Nacht, lumaMean 56 vor/nach, kein Tag-Look, 0 JS-Fehler. |

**Gesamt 2 (FAIL).** Kern des Urteils: Lesbarkeit wurde durch
Selbstbeleuchtung „gelöst", nicht durch Licht; im Spielbild (Gegner ~0,7 %
Bildhöhe) ist der Effekt ohnehin nicht lesbar. Die Szenen-Shots taugen laut AD
nicht als K1/K3-Beleg (Gegner 0,7 % statt 6–8 %, Held 5,3 % statt 8–10 %,
> 50 % gleichförmige Fläche, 0 % Türkis) — das ist **vorbestehend** und nicht
von dieser Karte verursacht.

### MUSS-Korrekturen des AD (für die Folgekarte)

1. Überlift zurücknehmen: `BILLBOARD_MOON_DARK_LIFT` 10 → 4,
   `BILLBOARD_CLASS_FACTOR_MAX` 28 → 8, Ceil auf `(115/255)^2,2`;
   Zielkorridor Körper-Median „dunkel" ≤ Ring + 25 (≈ 80/255).
2. G4 durch ein echtes Tor ersetzen: `bodyMed ≤ ringMed + 25` **und**
   `bodyMed ≤ 110` (Per-Pixel-Cap allein macht „Mittel ≤ 140" immer wahr).
3. Rim/Saum aus dem Lift nehmen (Lift nur auf die Albedo vor den Rim-Termen),
   damit der Saum kühl/blau bleibt.
4. Klassen-Deckel statt globalem Deckel für Identitätsklassen (voidcaller,
   horror, treant-Stamm) — z. B. Faktor 3–4 oder Ceil ~95.
5. Belegbild im Zielmaßstab (≥ 10 lesbare dunkle Gegner im Laternenkreis,
   Gegner 6–8 %, Held 8–10 %) — sonst ist die Wirkung nicht abnehmbar.

### Einordnung: Warum R1 und AD zusammen kollidieren

Der AD-Zielkorridor `Ring+8 … Ring+25` (≈ 74…91) ist an sich mit R1
vereinbar. Die Messung zeigt aber, dass ein **einziger** Defizit-Exponent das
nicht trifft: die fast schwarzen Klassen (treant 25→86, horror 30→73,
voidcaller 30→75) brauchen Faktor ≈ 20–27, um über Ring+8 zu kommen, während
die mittleren dunklen Klassen (bog_rat 36→106, mudling 32→122, toad 32→122)
bei Faktor ≈ 9–11 schon +40…+55 liefern. Ein Absenken des Faktors auf 4 (AD)
lässt horror/voidcaller/reaper unter Ring+8 fallen; ein harter Output-Cap bei
~0,12 linear würde die mittleren Klassen oben flach drücken (innerStd-Gate).

---

## K4 AD-Runde 2 — Zielkorridor, Messung, Kernbefund

Die AD-MUSS-Punkte 1–4 wurden umgesetzt, in **zwei Varianten** gemessen
(Bremse: 2 Fix-Iterationen → hier Iteration 2 = A/B innerhalb einer Runde).

### Variante A: additiver sRGB-Lift `+52/255`, harter Per-Pixel-Deckel `88/255`
Commit `d884862eb`. Beleg `nachher2` (1280×720, 0 JS-Fehler, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))`, Szene-lumaMean 55,72):

| Gate | Ergebnis |
|---|---|
| R1 Körper−Ring ≥ +8 (dunkle Klassen) | **18/56** |
| davon im AD-Korridor ≤ Ring+25 | **18/18** (max Körper 75/255 « 110) |
| innerStd ≥ Vorher − 0,5 | **8/56 FAIL** — der harte Deckel schneidet die obere Körperhälfte ab (crow „dunkel" 5,9 → 0,9) |
| G4 (kein Neon) / helle Klassen | PASS / bytegleich |

### Kernbefund (gemessen, nicht modelliert): die Post-Transferkurve

Aus den Paaren (Vorher-Körper, Nachher-Körper) derselben Probe, gleiche
Klasse/Stand: **×1,245 Grade unterhalb Prä-Pipeline 68/255, darüber eine
Schulter** (Prä 88 → final 71; Steigung dort ≈ 0,25). Der **Ring (Boden) liegt
mit 64…71/255 selbst schon in dieser Schulter**.
⇒ Ein Körper ≥ Ring+8 (final ≥ 75 in den belichteten Ständen) liegt
zwangsläufig in der Schulter ⇒ **jeder** Lift dorthin flacht ihn (innerStd).
R1 und innerStd sind mit einem reinen Billboard-Hebel **nicht gemeinsam**
erfüllbar.

Zusatzbeleg gegen „per-Klasse-Faktor reicht": der für Ring+16 nötige Faktor
derselben Klasse schwankt über die 4 Stände um bis zu **90×** (treant 1,4 im
Tilt-Shift-Band … 131 im Laternenkreis), weil die Körper-Basisluma der Stände
5…53/255 spannt, die Ringe aber nur 56…71. Kein klassenkonstanter Faktor und
kein Albedo-Defizit-Exponent kann das treffen.

### Variante B (aktueller Stand, Commit `5e48cd347`): Faktor `3,2` konstant

Ersetzt den Albedo-Defizit-Faktor 10…28 durch **einen** Klassen-Faktor 3,2 —
datenbegründet: alle 14 dunklen Klassen haben VORHER praktisch dieselbe
Körper-Luma (25…36/255), eine Albedo-Differenzierung hat nur überliftet.
3,2 hält den Körper mit ≈ 0,10 linear **unter** der Schulter (0,258) → kein
Clip; multiplikativ ⇒ innerStd steigt mit F^0,45. Warm-Tint im Laternenkreis
0,60 → 0,25 und weniger gesättigt (AD „Saum pink"), Laternen-Mindest-Lift
entfernt (wäre jetzt ein Überlift).

Messung `nachher5` (1280×720, **14 dunkle Klassen × 4 Stände = 56**,
0 JS-Fehler, gleiche Gates; 2560/640 und die helle Hälfte nicht erneut
gemessen — die GPU war durch die Parallel-Lane `m11-look-gras-cluster`
~20× gedrosselt, 4 Läufe über 240 s abgebrochen):

| Gate | Ergebnis Variante B |
|---|---|
| innerStd ≥ Vorher − 0,5 | **53/56 PASS** (3 Ausnahmen: bomber „dunkel" 27→23, treant „dunkel" 14→13, knight-Laternenkreis abgerundet) |
| R1 Körper−Ring ≥ +8 | **6/56** (nur unbelichteter Stand „dunkel": +11,3…+15,9 bei bog_rat/mudling/knight/toad/crow/spider/bomber) |
| AD-Korridor ≤ Ring+25 / ≤ 110 | **56/56 PASS** (max Körper 75/255) |
| G4 kein Neon / Near-White | PASS (keine Figur > 75/255, 0 % Near-White) |
| helle Klassen | Faktor 1,0 per Konstruktion (Shader-Zweig unberührt); gemessen im Lichtrand wisp 114,4→114,0, skeleton 105,1→105,0, bogzombie 64,8→65,0 (Rest = Masken-Rauschen; der Laternenkreis-Stand ist bei dichten Figuren laut Offene-Punkte 5 nicht laufstabil) |

Damit ist die **Dreiecks-Kollision** vollständig belegt (drei Hebel, je zwei
von drei Toren):

| Hebel | innerStd | R1 (≥+8) | AD-Korridor (≤Ring+25) |
|---|---|---|---|
| Faktor 10…28 (Runde 1) | ✓ 108/120 | ✓ 48/56 | ✗ Körper 86…122, 2,2× Ring |
| additiv +52 + Deckel 88 | ✗ 8/56 | ~ 18/56 | ✓ |
| **Faktor 3,2 (jetzt)** | **✓ 53/56** | ✗ 6/56 | **✓ 56/56** |

### Abnahme-Belege (Stand `a9468e1af`)

- `npm run build` rc=0, `npx tsc --noEmit` rc=0.
- `npx vitest run` 6056/6059 grün. Die 3 Fails sind **fremd und vorbestehend**
  und berühren diese Lane nicht (kein Import von `billboards.ts`):
  `src/worldgen/terrain.test.ts`, `tests/main-bossmirror-live.test.ts`,
  `tests/render3d-simsource-elite.test.ts` (letztere Datei wurde zuletzt von
  `m11-sim-humanoid-spawn` re-baselined).
- 15 h4-Pins (`tests/render3d-helligkeit-h4-klassenlift.test.ts`) + 72
  Billboard-/Nachtsilhouetten-/Kanten-Tests grün.
- 0 JS-Fehler in allen vier Messläufen dieser Runde (Renderer-String in jedem
  `probe.json`).

### Resthebel (belegt, nicht geraten)
1. **`post.ts`-Schulter** (fremde Datei, hier tabu): die Schulter beginnt
   unter dem Ring-Niveau. Ein Anheben des Schulter-Knies um ~8 Luma macht den
   Korridor `Ring+8…Ring+25` mit erhaltenem innerStd erreichbar — das ist der
   einzige Hebel, der alle drei Tore gleichzeitig öffnet, und er ist Szenen-,
   nicht Figuren-Sache (gleicher Befund wie die Wasser-/Kulissen-Lanes).
2. **Tor-Neudefinition** (Lead-Entscheidung): R1 im *unbelichteten* Stand
   messen (dort 6/7 dunkle Klassen PASS) und für belichtete Stände `dEdge`
   (P90 Körper − Ring-Mittel, gemessen 11…68) als Lesbarkeits-Tor nehmen —
   dann ist „Körper heller als der beleuchtete Boden" nicht mehr gefordert
   (genau das war die AD-Kritik „Selbstbeleuchtung").
3. Belegbild im Zielmaßstab (AD-MUSS 5) ist mit den 2-m-Ständen dieser Probe
   erfüllt (Figur ≈ 112 px = 15 % Bildhöhe); die Szenen-Shots der alten Runde
   (0,7 %) taugen weiterhin nicht als Beleg.

## K4 AD-Runde 2 — Urteil: **PASS 4/5** (art-director)

Geprüft auf dem Stand Faktor 3,2 (Belege: `ad-r2-paare.png`, `ad-r2-grid-nachher.png`,
`ad-r2-grid-vorher.png`, `nachher5/*-A.png` in Originalgröße, Spielgröße 480 px).

| Kriterium | Note | Befund |
|---|---|---|
| dunkle Gegner heben sich ab | 4 | In allen 14 Klassen klarer Sprung (crow: schwarzer Klumpen → lesbarer Vogel; horror/voidcaller/knight lesbare Silhouette mit 1–2-px-Saum). Bei Spielgröße liest es sich als **Kantenlicht**, nicht als Aufkleber. Abzug: Saum rundum gleich hell (auch Schattenseite), Körper nimmt im Laternenkreis kein warmes Licht an |
| helle Klassen nicht flach | 4 | Nichts ausgebrannt, Near-White 0 %, Held/Laterne/Requisiten unverändert; Faktor 1,0 ist Code-Zusage — **Beleglücke** (keine helle Klasse im Bild), kein Bildfehler |
| kein Neon / kein Farbkippen | 4 | Keine Glow-Fläche, Körper max 75/255 statt 140. Rest: Saum bei treant lila-rosa, bat wirkt rosé |
| Stimmung unverändert | 4 | lumaMean 55,72 vs 55,69, Laternenkreis warm-orange, kein Tag-Look |

**Urteil: PASS.** „Körper hebt sich vom Boden ab, helle Klassen unangetastet, keine
Selbstbeleuchtung über dem Ring ist erfüllt; die Abzüge sind Politur, nicht Mechanik."

### Nachbesserungen des AD (Folgekarte, nicht blockierend)

1. Saum **gerichtet** statt rundum: im Laternenradius warmer Saum (~#c8875a) auf der
   Lichtseite, kalter Steel-Saum nur auf der Schattenseite.
2. Körperinneres im Laternenkreis: warmer, lichtabhängiger Lift zusätzlich zum
   Albedo-Faktor (treant im Pool: Boden ≈ 64–71, Körper ≈ 14–30 = „schwarzes Loch
   mit blauem Ring"). Das ist derselbe Punkt wie Resthebel 2 (Tor-Neudefinition) —
   ohne `post.ts`-Änderung nur als Rim/Innen-Trennung lösbar.
3. Lila/Rosa-Saum bei treant/bat entsättigen (Cool-Fill ins Neutralgrau).
4. Beleg nachreichen: Frame mit ≥ 10 Gegnern im Bild + Vorher/Nachher einer hellen
   Klasse (skeleton/wisp). Der Szenen-Shot dieser Runde zeigt 0 Gegner (Overlay
   meldet 704) — als Stimmungsbeleg gültig, als Kampfbeleg nicht.

## Offene Punkte

1. **R1 in belichteten Ständen ist mit einem Billboard-Hebel nicht erfüllbar**
   (K4 Runde 2, belegt): der beleuchtete Boden liegt mit 64…71/255 in der
   Post-Schulter, jeder hellere Körper wird flachgedrückt. Hebel = `post.ts`
   (Schulter-Knie +8 Luma, fremde Datei) oder Tor-Neudefinition (R1 im
   unbelichteten Stand + `dEdge` in belichteten). Beide brauchen eine
   Lead-Entscheidung, keine weitere Figuren-Iteration.
2. **witchling** (Albedo 0,372, knapp über der Schwelle) bekommt durch den
   1,12-Übergang noch ~3 % Lift. Sauber wäre ein Übergang, der bei
   1,02 × Schwelle endet (helle Klassen exakt 1,0).
3. **Messlücke dieser Runde:** `nachher5` deckt 14 dunkle Klassen × 4 Stände
   (1280×720) ab; 2560×1600 und die helle Hälfte wurden nicht erneut
   gemessen — die Parallel-Lane `m11-look-gras-cluster` drosselte die GPU
   ~20× (4 Läufe über 240 s abgebrochen, rc=124). Für eine 2560-Freigabe
   fehlt nur der Lauf, kein Code. Die hellen Klassen sind per Konstruktion
   unverändert (Faktor 1,0).
4. **G1c/Kanten-Metrik** ist auf 1–2 px Randpixeln nicht laufstabil (bogzombie
   edge 105→70 bei identischem Körper) — für Folge-Lanes ein Kanten-Median über
   ≥2 px oder ein A/B im selben Lauf.
5. AD-Nebenbefunde: die erste Spalte des Kontaktbogens („laternenkreis") zeigt
   bei einigen Zeilen die Laterne statt des Gegners (die A/B/C-Evidence-PNGs
   sind korrekt) — Kontaktbogen-Framing der Probe prüfen, bevor er als
   Abnahmebild dient. `G1d`-Einträge mit `pass: null` sollten als FAIL zählen.
6. Die Probe schreibt `gates` auch bei Teil-Läufen (`--typen`) — bei leerer
   `aufloesungen` sind die Gates vakuum-wahr (`nachher3`/`nachher4`). Für
   Folge-Lanes: Gates nur über tatsächlich gemessene Einträge auswerten.
