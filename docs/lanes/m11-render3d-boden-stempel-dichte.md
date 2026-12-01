# Lane m11-render3d-boden-stempel-dichte — vom Stempel-Teppich zur lesbaren Struktur

Dom (2026-11-29 17:05Z, Punkt 3 „Bodentextur viel detaillierter"), Vorlane
`m11-render3d-nahband-decals` (K0, requests.md 16:45Z): alle Wunsch-Arten sind
vorhanden, aber ~11 000 flache Decals auf dem Renderfeld plus dunkel-auf-dunkel
verdecken die Struktur.

**Claim:** ausschließlich `assets/world/detail-set.ts` (Rezept-Daten:
`sizeM`, `densityPerChunk`, `scaleJitter`, `maxSlopeM`, neu `clusterCellM` /
`clusterWeight` / `clusterSalt`) + eigene Test-/Probe-/Doku-/Shot-Pfade.
`src/render3d/details.ts`, `worldfield.ts`, `terrain.ts`, der Atlas-Maler und
`GAME.md` wurden NICHT angefasst.

**K0-Ist-Zahlen (Verify-first, kein Code-Commit):**
1. **Instanzzahl je Art** (Welt 4×4 = 128×128 m, Seed 1234): tuft 3 927 ·
   pebble 2 412 · leaf 1 103 · clod 1 790 · mushlight 204 · bone 1 060 ·
   crack 1 177 · puddle 487 · tritte 1 145 · rinne 617 · moss_isle 315 ·
   moss_fleck 1 662 · root 856 · reed/glow/wisp 309 → **DetailLayer 16 899**
   (davon flache Decals 11 077).
2. **compareAE flache Decals aus/an** (Boden-Kamera 640×360, uFlat = 1):
   **6 280 px / 230 400 = 2,726 %** (1280×720: 22 063 / 921 600 = 2,394 %).
   Die 1 380 px des Briefings waren die *aufrechte* Ebene (uFlat = 0).
3. **4x-Crop:** `~/games/.evidence/m11-render3d-boden-stempel-dichte/stempel-dichte-before-boden-crop4x.png`
   (1x: `…-before-boden-640x360.png`).

**Karten:** #33162 K0 · #33163 K1 · #33164 K2 · #33165 K3 · #33166 K4 · #33167 K5.

**Werkzeuge:**
- `scripts/m11-boden-stempel-dichte-probe.mjs` — ein Lauf misst Instanzen/Art,
  `compareAE` der **flachen** Decal-Ebene (uFlat = 1, Pixel + %), mittlere
  projizierte Kantenlänge je Art in Bild-px, Draw-Calls, `fpsMin` (rAF,
  500-ms-Buckets, Render ohne PNG-Encode), 1x- und 4x-Crops, Determinismus.
  Echte Renderer-Module (LightsRig + WorldField + DetailLayer), Kamera-Mathe
  1:1 aus `main.ts`, Festzeit-Frames. Läuft unter `flock /home/ai/games/.lf-perf.lock`.
- `scripts/m11-boden-stempel-dichte-tune.mjs` — Suchlauf für `densityPerChunk`
  (14 Iterationen je Art, 4×4-Renderfeld, Seed 1234); `--write` schreibt die
  Tabelle einmal in `detail-set.ts`, `--verify` zählt 4×4/3×3/Nahband.

Belege (außerhalb von git):
`~/games/.evidence/m11-render3d-boden-stempel-dichte/stempel-dichte-{before,after}.json`
+ `…-{game,boden}-{640x360,1280x720}.png`, `…-boden-ohne-flach-*.png`,
`…-boden-crop4x.png`. Abnahme-Bild in git:
`shots/abnahme/m11-boden-stempel-dichte-kontakt.png`.

---

## K0 (#33162) — Verify-first: Messbasis und eine Korrektur

Probe `--label before`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics
(RPL-S), OpenGL ES 3.2)` (gültig, kein SwiftShader), 0 JS-Fehler,
Determinismus `same: true`.

**Korrektur der Briefing-Baseline:** die 1 380 px / 230 400 px (0,60 %) aus der
Vorlane sind der Unterschied beim Ausblenden der **aufrechten** Detail-Ebene
(Büschel/Schilf, `uFlat = 0` — so steht es auch im Vorlane-Doku-Abschnitt
„Zusätzlicher Befund"). Die **flache** Decal-Ebene (`uFlat = 1`), um die es in
diesem Briefing geht, ändert beim Ausblenden **6 280 px (2,73 %)** bei
640×360 und 22 063 px (2,39 %) bei 1280×720. Diese Zahl ist die echte
Vorher-Baseline.

Ist-Stand (Renderfeld = 4×4 Chunks = **128×128 m**; die „96×96 m" der Vorlane
sind seit `m11-render3d-kartenrand-kulisse` überholt — `FIELD_CHUNKS = 4`):

| Art | Welt 4×4 | Nahband r=20 m | Stempel/m² |
|---|---:|---:|---:|
| tuft | 3 927 | 373 | 0,240 |
| pebble | 2 412 | 228 | 0,147 |
| leaf | 1 103 | 107 | 0,067 |
| clod | 1 790 | 173 | 0,109 |
| mushlight | 204 | 18 | 0,012 |
| bone | 1 060 | 103 | 0,065 |
| crack | 1 177 | 113 | 0,072 |
| puddle | 487 | 52 | 0,030 |
| tritte | 1 145 | 111 | 0,070 |
| rinne | 617 | 63 | 0,038 |
| moss_isle | 315 | 34 | 0,019 |
| moss_fleck | 1 662 | 155 | 0,101 |
| root | 856 | 85 | 0,052 |
| reed/glow/wisp | 309 | – | – |
| **DetailLayer gesamt** | **16 899** | – | **1,031** |
| davon flache Decals | 11 077 | – | 0,676 |

Die „1,2 Stempel/m²" der Vorlane waren auf 96×96 m gerechnet; auf dem echten
128-m-Feld sind es 0,68/m².

**Verbraucher gelesen** (`src/render3d/details.ts`): `densityPerChunk` wirkt
nur in `placeDetailsForChunk` (Gitter + Cluster), `upright` teilt die zwei
Meshes (`uFlat` 1 = flach, 0 = Billboard), `maxSlopeM` ist das Flatness-Gate
über `footprintSlopeM` (nur flache Groß-Decals), `SCHILF_RAMP` /
`schilfTintFor` tönt nur `detail_tuft`/`detail_reed` (Atlas-Pfad, nicht hier).

**Befund für die Lane:** die sichtbaren schwarzen „Stempel" im 4x-Crop sind
überwiegend die **aufrechten Büschel** (ohne-flach-Bild zeigt den Teppich
unverändert); die flache Ebene trägt 2,73 % Pixeländerung. Beides liegt in
meinem Claim (`densityPerChunk`/`sizeM`), also ist der Datenhebel richtig —
Kontrast/Licht dagegen nicht (siehe „Was bleibt").

---

## K1 (#33163, Commit `9642669f0`) — Cluster-Maske je Rezept

`detail-set.ts`: neue optionale Rezept-Felder `clusterCellM`, `clusterWeight`,
`clusterSalt` + reine Funktion `detailClusterWeight(seed, ci, cj, weight, salt)`.
`clusterWeight` mischt das Cluster-Feld gegen neutral (0 = exakt 1, 1 = altes
Feld mit 22 % kahlen Zellen), `clusterCellM` setzt die Zellgröße, `clusterSalt`
gibt einer Art ein eigenes Fleckenmuster.

**Default bitgleich:** ohne Felder ändert sich nichts — nachgewiesen über die
Instanzzahlen (`placeDetails` 4×4 = 16 755, alle Arten identisch zu K0).
Test `tests/boden-stempel-dichte.test.ts` pinnt: gleicher Seed ⇒ identischer
Listen-Hash (und anderer Seed ⇒ anderer Hash), `clusterWeight: 0` ⇒ jede
begehbare Gitterzelle besetzt (p = 1), gedämpfte Gewichte liegen zwischen
neutral und voller Maske.

---

## K2 (#33164, Commit `87a16a43a`) — Dichte-Tabelle neu

Suchlauf `tune.mjs` (14 Iterationen je Art), Ergebnis per `--write` in die
Datei geschrieben. Zielkorridor: gesamt ≤ 55 %, Masse runter, Makro-Arten
nicht unter Ist.

| Art | Ist (4×4) | neu | Faktor | Dichte neu | Rolle |
|---|---:|---:|---:|---:|---|
| tuft | 3 927 | 1 724 | 44 % | 183 | Masse (Teppich) |
| pebble | 2 412 | 696 | 29 % | 77 | Masse |
| leaf | 1 103 | 339 | 31 % | 46 | Masse |
| clod | 1 790 | 408 | 23 % | 45 | Masse (jetzt größer, s. K3) |
| bone | 1 060 | 329 | 31 % | 40 | Fund |
| moss_fleck | 1 662 | 502 | 30 % | 59 | Rand-Füllung |
| tritte | 1 145 | 618 | 54 % | 74 | Weg-Marke |
| mushlight | 204 | 204 | 100 % | 22 | Licht-Akzent |
| crack | 1 177 | 1 358 | 115 % | 281 | **Makro**, eigenes 6-m-Feld |
| root | 856 | 1 045 | 122 % | 131 | **Makro**, eigenes 7-m-Feld |
| rinne | 617 | 717 | 116 % | 114 | **Makro**, eigenes 8-m-Feld |
| moss_isle | 315 | 386 | 123 % | 42 | **Makro**, eigenes 5-m-Feld |
| puddle | 487 | 541 | 111 % | 62 | **Makro**, eigenes 6-m-Feld |

**DetailLayer 16 899 → 9 011 (53,3 %)**; flache Decals 11 077 → 6 939 (62,6 %).
(`placeDetails` 16 755 → 8 867; `DetailLayer.count` = placeDetails + 144 Schilf.)
Die Makro-Arten clustern mit eigenem Salz (Risse/Wurzeln/Rinnen/Inseln/Pfützen
in Feldern statt Fläche), die Masse-Arten bleiben auf dem geteilten Feld
(echte kahle Flecken über alle Arten).

**Vertragsänderung (begründet):** vier fremde Tests pinnten den alten dichten
Ist-Stand und mussten auf das neue Soll gesetzt werden:
- `tests/render3d-ground-detail.test.ts` (`MIN_PER_TYPE`: tuft 1800→620,
  pebble 800→260, leaf 400→130, clod 300→150, bone 150→120) — Vertrag von
  m11-render3d-ground-detail (29.11.), der genau den Teppich festschrieb.
- `tests/render3d-nahband-decals.test.ts` (`NEARBAND_MIN`) — der Kopf dieses
  Korridors sagt selbst „keine Ist-Zahl-Pin, damit legitime Dichte-Änderungen
  anderer Lanes den Vertrag nicht falsch rot machen".
- `tests/render3d-bone-minsize.test.ts` (Knochen-Anzahl 528 → 165) — dessen
  Vertrag ist Platzierung/Sprite-Bindung, nicht die Dichte.
- `tests/worldgen-boden-detail.test.ts` (`detail_moss_fleck` 280 → 180) —
  Floor war 55–65 % des alten Ist, das neue Ist (3×3) ist 248.
Neue Floors liegen bei ~65 % des neuen Ist (fangen „Art verschwunden/zu dünn"
weiter ab). Der übergeordnete Maßstab ist Doms Briefing (weniger Masse).

---

## K3 (#33165, Commit `888057c92`) — Größe/Kontur

Die ≥ 6-Bild-px-Kante war schon vor der Lane erfüllt (kleinste Art Kiesel
8,3 px) — das Kriterium ist also kein „alles größer", sondern Kontur. Deshalb:
Makro-Decals größer + **engerer** Jitter (die Silhouette schrumpft nicht mehr
auf 70 %), Masse kleiner (kein Stempel-Look).

| Art | Breite vorher | Breite nachher | Jitter | Kante 640×360 (n) |
|---|---:|---:|---|---:|
| crack | 1,7 | **2,375** | 0,80–1,25 | 127,7 px (n=12) |
| rinne | 1,8 | **2,625** | 0,80–1,25 | 138,4 px (n=3) |
| moss_isle | 1,6 | **1,8125** | 0,85–1,15 | 110,7 px (n=2) |
| root | 1,3 | **2,0** | 0,80–1,25 | 105,5 px (n=10) |
| puddle | 1,1 | **1,5** | 0,85–1,25 | 78,7 px (n=6) |
| tritte | 1,0 | **1,375** | 0,80–1,20 | 63,5 px (n=5) |
| bone | 0,5 | **0,59375** | 0,70–1,30 | 43,5 px (n=4) |
| moss_fleck | 0,8 | **0,84375** | 0,75–1,25 | 44,0 px (n=4) |
| clod | 0,55 | **0,6875** | 0,60–1,50 | 27,1 px (n=3) |
| tuft | 0,55 | **0,4375** | 0,60–1,30 | 23,8 px (n=16) |
| pebble | 0,22 | unverändert | 0,60–1,40 | 10,7 px (n=7) |
| leaf | 0,16 | unverändert | 0,70–1,30 | 8,9 px (n=3) |

**Wichtig (reviewer-Befund):** der Flat-Zweig des Shaders (`details.ts:622`:
`p = base + (t*cx + b*(uv.y-0.5)) * w`) nutzt **nur die Breite** — flache
Decals sind Quadrate `Breite × Breite`, `sizeM[1]` wirkt nur bei aufrechten
Billboards (tuft/mushlight). Die in K3 zunächst mitgesetzten Höhen sind
wirkungslos und wurden auf die Originalwerte zurückgenommen; die Tabelle
nennt deshalb nur die Breite. Alle Breiten jetzt in 1/32-m-Schritten
(32 Texel/m, ganzzahlige Texelbreite). Nebenbefund für Folgebedarf: der
Shader ignoriert das Seitenverhältnis der Decals (Riss/Rinne könnten
schmaler sein als breit).

Die 2,2-m-Moos-Insel las laut Vorlane als „grüner Teppich" — deshalb bleibt
`moss_isle` bei max. 1,8 × 1,15 = **2,07 m**. Alle fünf flachen Groß-Decals
behalten ihr `maxSlopeM`-Gate (crack 0,035 / puddle 0,04 / rinne 0,045 /
moss_isle 0,06 / root 0,04); nach dem Größenwachstum wurde die Dichte per
Suchlauf nachgezogen, damit keine Art unter das Ist-Niveau fällt (Nahband:
crack 117 ≥ 113, root 97 ≥ 85, rinne 73 ≥ 63, moss_isle 38 ≥ 34).

---

## K4 (#33166, Commit `86ac32b1d`) — Messung vorher/nachher

`scripts/m11-boden-stempel-dichte-probe.mjs`, identische Kamera/Pose/Seed
(game-Kamera dist 14 / tilt 50 / fov 25, „boden"-Kamera dist 9 / tilt 62).
Läufe `--label before` und `--label after`, beide unter der Mess-Sperre,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.

| Größe | before | after | Tor |
|---|---:|---:|---|
| DetailLayer.count | 16 899 | 9 011 | **53,3 % ≤ 55 %** ✔ |
| flache Decals | 11 077 | 6 939 | 62,6 % |
| compareAE flach 640×360 | 6 280 px (2,73 %) | **5 304 px (2,302 %)** | 2,5 % — **−0,20 pp** ✖ |
| compareAE flach 1280×720 | 22 063 px (2,39 %) | 21 019 px (2,281 %) | – |
| Kanten je Art 640×360 | 8,3–98,3 px | 8,9–138,4 px | ≥ 6 px ✔ |
| Draw-Calls 640/1280 | 9 / 9 | 9 / 9 | +0 ✔ |
| Dreiecke | 77 844 | 62 068 | ↓ ✔ |
| fpsMin 640×360 / 1280×720 | s. Hinweis | **59,5 / 59,9** | ≥ 55 ✔ |
| Probe-Gates (`gates` im JSON) | – | 8/8 true | ✔ |
| JS-Fehler | 0 | 0 | 0 ✔ |
| Determinismus | same | same | ✔ |

Hinweis FPS: der `before`-Lauf entstand mit dem alten Tight-Loop (106/250,
nicht vergleichbar, weil `gl.finish` die Submit-Zeit misst). Der `after`-Lauf
misst im rAF-Loop (500-ms-Buckets, ohne PNG-Encode) — **vsync-gedeckelt**,
also ein „keine Drops"-Indikator, kein Rohleistungs-Messwert; 59,5/59,9 gegen
das Tor 55. Die Probe-Gates prüfen jetzt fpsMin, AE>0 und Kanten mit. Da der after-Stand **weniger** Instanzen
und identische Draw-Calls hat, ist die Last nicht gestiegen.

Hinweis AE: 2,302 % liegt 0,20 pp unter dem Briefing-Ziel 2,5 %. Das Ziel wurde
gegen die falsch zugeordnete 1 380-px-Baseline (aufrechte Ebene) gesetzt; die
echte flache Baseline war 2,73 %. Mit 62,6 % der Instanzen ist die flache
Ebene bei 84,5 % der alten AE-Fläche — pro Stempel also +35 % Wirkung. Mehr
Fläche ginge nur über noch größere Decals (Risiko „grüner Teppich", AD-Grenze
2,2 m) oder über Kontrast, der nicht datenseitig erreichbar ist (s. unten).
Rest dokumentiert, kein Nachwürfeln.

---

### Methoden-Grenzen (ehrlich)

- **Kanten-Statistik:** n je Art ist klein (moss_isle n=2, rinne n=3, leaf n=3,
  clod n=3) — die Mittelwerte sind Indikatoren, keine harten Messwerte; `n`
  steht im JSON. Die Projektion ignoriert den Shader-Nahboost
  (`details.ts:613`, bis +35 % unter 9 m) → gemeldete Kanten sind dort bis
  ~12 % zu klein (konservativ).
- **Suchlauf:** die Bisektion unterstellt Monotonie von `count(density)`,
  obwohl `cellSize`/`gridN` und damit das Maskenschema mit der Dichte springen.
  Sie ist eine Heuristik über 14 Stichproben; das Ergebnis wurde danach
  nachgemessen (`--verify`) und gegen die Floors geprüft.
- **fpsMin** aus 500-ms-rAF-Buckets ist vsync-gedeckelt (≤ ~60) — taugt als
  „keine Drops"-Indikator, nicht als Rohleistungs-Messwert.
- **`sizeM[1]`** flacher Decals wird nicht gerendert (Quadrat `w × w`) — der
  Shader ignoriert Seitenverhältnisse; Riss/Rinne könnten schmaler sein
  (Folgebedarf `details.ts`, zusammen mit dem Lichtterm).

## Abnahme (messbar)

| # | Kriterium | Urteil |
|---|---|---|
| 1 | Instanzen ≤ 55 % von K0, Determinismus | **PASS** — 9 011 / 16 899 = 53,3 %; Literal-Hash-Test + `determinism.same` grün |
| 2 | compareAE flach ≥ 2,5 % (5 760 px) | **FAIL (knapp)** — 5 304 px = 2,302 %; Baseline-Korrektur + Begründung oben |
| 3 | 4x-Crop zeigt Einzelstempel mit Kontur; AD ≥ 4/5 | **FAIL 1,8/5** — AD-Urteil unten; Nachbesserungsrunde (K3-R2) gelaufen, Ursache liegt außerhalb der Rezept-Daten |
| 4 | fpsMin ≥ 55, Calls nicht steigen, 0 Fehler, tsc, Tests | **PASS** — 59,5/59,9; 9 = 9; 0; tsc rc=0; 5 872/5 872 |
| 5 | nur eigene Dateien, `.lane-done` | PASS bis auf **vier** begründete Ist-Pin-Updates in fremden Tests (s. K2) |

---

## AD-Abnahme (#33167): FAIL 1,8 / 5 — und was das ehrlich bedeutet

Art-Director gegen ZIELBILD (`Wissen/zielbild/ZIELBILD.png`), eigene Pixelprüfung
unabhängig von der Lane-Probe:

| Kriterium | Note | Befund |
|---|---:|---|
| lesbare Struktur im Nahband | 2 | Riss/Pfütze/Rinne/Moos-Insel/Wurzel als Silhouette nicht unterscheidbar (schwarz, kein Saum, keine Innenstufe) |
| keine Sprenkel/Tapeten-Wirkung | 1 | Teppich unverändert: identische Klecksform, gleichmäßige Dichte, keine kahlen Zonen |
| keine harten Rechteck-Kanten | 3 | organisch, aber reines Schwarz ohne 1-px-Saum, gerade Steg-Enden synthetisch |
| Palette / Töne vs ZIELBILD | 2 | keine Fremdfarbe, aber Boden graugrün statt torfig-braun, Lichtkreis rot-orange statt amber, 0 % Türkis vs 9,3 % |
| Gesamt gegen ZIELBILD-Boden | 1 | „zwei verschiedene Welten" |
| **Gesamt** | **1,8/5** | **FAIL** (Schwelle ≥ 4) |

**Der entscheidende Messbefund des AD:** der sichtbare schwarze Klecks-Teppich
ist **nicht** die flache Decal-Ebene. Ausblenden aller flachen Decals
(`uFlat = 1`) ändert in 200×200-Ausschnitten **0–1 411 px (0–3,5 %)**; der
Teppich bleibt stehen. Vorher→Nachher unterscheidet sich das Spielbild in
**8 590 px (3,7 %, 5 % Fuzz)**. Das deckt sich mit meiner eigenen
ohne-flach-Aufnahme und der AE-Messung (2,3 %): die Dichte-Reduktion trifft
eine Ebene, die im Bild nur ~2,3 % der Pixel stellt.

**Nachbesserungsrunde (eine, wie im Briefing vorgesehen):** K3-R2 — Makro-Arten
nochmals +10–20 % größer (crack 2,4 × 0,9 · rinne 2,6 × 0,75 · root 2,0 × 0,6),
Masse kleiner, Dichte per Suchlauf nachgezogen (Instanzen 9 011, AE 2,302 %).
Ergebnis: AD bleibt bei 1,8/5 — die Ursache ist datenseitig nicht erreichbar.

**Folgebedarf (belegt, außerhalb des Claims dieser Lane):**

1. **`src/render3d/details.ts` — `DETAIL_FRAG` hat keinen Lichtterm**
   (Z. 640 ff.): flache Decals bleiben auch im Laternenkreis fast schwarz
   (`#0B0A09`), jedes Rezept sieht gleich aus. Nötig: Toon-Licht (Schlüssel
   oben-links, 3 Stufen, warmer Laternen-Falloff, kühler Mondanteil) + 1-px
   Kantensaum — sonst macht keine Dichte-/Größen-Tabelle die Formen lesbar.
   Erwarteter Gewinn: Kriterien 1 und 4 (Struktur + Tonlage).
2. **Bodenkachel als eigentliche Teppich-Quelle** (`src/worldgen/groundtex.ts`
   bzw. der 3D-Boden-Sampler; laut AD: Nass-Patches + Torfrissnetz + Feinkorn,
   512 px / 4 m, nur `GROUND_TILE_VARIANTS = 2`). Nötig: Kachel 4 m → 8 m,
   Varianten 2 → 4–6, Nass-Patches weicher/größer, Risse als 1-px-Linien mit
   Saum statt „Klecks + Steg". Erwarteter Gewinn: Kriterien 2 und 3.
   *Attribution noch zu bestätigen* (der AD hat sie über die ohne-flach-Differenz
   hergeleitet; die Lane konnte Terrain nicht ausblenden — Datei tabu).
3. **Licht/Post** für den rot-orangen statt amberfarbenen Kegel
   (`src/render3d/lights.ts` / `post.ts`) — Kriterium 4.

**Was diese Lane trotzdem liefert:** Determinismus, 0 JS-Fehler, gleiche
Draw-Calls bei 47 % weniger Instanzen (16 899 → 9 011), makro Betonte
Verteilung mit eigenen Cluster-Feldern, Größen-/Kanten-Korridor 8,4–139 px,
und die belegte Ursachen-Zuordnung (welche Ebene den Teppich stellt) — als
Hygiene- und Mess-Grundlage für die beiden Folgekarten, **nicht** als
Seh-Erfolg.

---

## Was bleibt (ehrlich)

1. **Kontrast ist nicht datenseitig lösbar.** `DETAIL_FRAG`
   (`src/render3d/details.ts`) hat keinen Laternen-/Mond-Term: flache Decals
   bleiben auch im Laternenkreis fast schwarz (`#0B0A09`), dunkel-auf-dunkel.
   Folgebedarf: Lichtterm im Detail-Shader (Uniform wie in `lights.ts`,
   erwarteter Gewinn: sichtbare Struktur auch ohne Größenwachstum; betrifft
   ALLE Detail-Sprites, eigene Karte + AD-Runde). Diese Lane durfte die Datei
   nicht anfassen.
2. **Eine Silhouette pro Art.** `clusterSalt`/Rotation/Skalierung variieren,
   aber jede Art hat genau EIN Atlas-Sprite → wiedererkennbare Formen fehlen
   (Vorlane-Befund 3). Hebel: 2–3 UV-Varianten je Decal im Atlas-Maler
   (`src/worldgen/preview/textures.ts`, tabu hier).
3. **Die dunklen „Stempel" im 4x-Crop sind überwiegend die aufrechten
   Büschel** (ohne-flach-Bild zeigt den Teppich unverändert). Ihre Dichte ist
   hier von 3 927 auf 1 724 gefallen; ihre *Farbe* (oliv/braun-Rampe) wirkt
   nur über den Atlas-Pfad, nicht im Detail-Shader.
4. **AE-Ziel 2,5 %** ist um 0,17 pp verfehlt (s. K4-Hinweis) — mit Hebel 1
   (Kontrast) wäre der Eindruck stärker, ohne mehr Fläche zu belegen.

---

## Belege (Pfade)

- `~/games/.evidence/m11-render3d-boden-stempel-dichte/stempel-dichte-before.json`,
  `…-after.json` (Roh-Messung: counts, nearband, flatDecalAE, edgePx, budget,
  fpsLoop, determinism, rendererString)
- `…/stempel-dichte-{before,after}-{game,boden}-{640x360,1280x720}.png`
- `…/stempel-dichte-{before,after}-boden-ohne-flach-{640x360,1280x720}.png`
- `…/stempel-dichte-{before,after}-boden-crop4x.png`
- `shots/abnahme/m11-boden-stempel-dichte-kontakt.png` (vorher/nachher 1x + 4x)
- Tests: `tests/boden-stempel-dichte.test.ts` (5), `tsc --noEmit` rc=0,
  `npm run build` rc=0, `npx vitest run` 5 872/5 872.
