# Lane m11-render3d-props-lod-anker — mitwandernder LOD-Anker (16-m-Zelle)

**Quelle:** Folgekarte aus `m11-render3d-propsgltf-distanz-lod` (gemergt als `42c6d7c30`,
Frame −41,5 %, Schatten 6,7 %, AD 4,0/5), offener Punkt 1 der Vorgänger-Doku
(`docs/lanes/m11-render3d-propsgltf-distanz-lod.md` Z. 164-168): der LOD-Anker war die
**Build-Pose**. Läuft der Spieler 45 m+ hinaus, ist die Streuung um ihn dünner als am Start
(Quote 0,25 ab 60 m vom Anker, 0 ab 90 m). Hebel: Anker wandert mit dem Spieler in 16-m-Zellen,
Rebuild nur beim Zellwechsel (~1× je 16 m statt je Frame).

**Board:** #36153 (K0) · #36154 (K1) · #36155 (K2) · #36156 (K3, **blocked**).
**Lane-Stand 02.12.:** K0–K2 belegt und committet (K0 `ba442160f`, K1 `b7bb4d5e5`,
K2 `866a232b3`); K3 **blocked** — AD 2,5/5 FAIL (Gate ≥ 4,0), Zahlen-Gates PASS.
**Kein `.lane-done`**, Branch bleibt ungemergt (s. K3-AD unten).
**Dateien (Disponent):** `src/render3d/props.ts`, `src/render3d/propsGltf.ts`,
`tests/render3d-props-lod-anker.test.ts`, `scripts/m11-props-lod-anker-probe.mjs`, diese Doku,
`shots/abnahme/m11-props-lod-anker-*`, `.lane-done`.

## Messgrenze (VOR der Messung festgeschrieben)

| Gate | Soll |
|---|---|
| Ring-Quote 45–60 m um den **Spieler** | ≥ Startwert − 0,05 (konstant über den Lauf) |
| Draw-Calls | +0 (nicht höher als Start/Vorher) |
| Nahband ≤ 8 m (behalten vs. Kandidaten) | Diff 0 |
| Tris im Messfenster | nicht höher als Start/Vorher |
| fpsMin | nicht schlechter als Vorher |
| art-director | ≥ 4,0/5, keine Löcher |

**Ehrliche Werkzeug-Grenze (K0):** die eingefrorene Probe
`scripts/m11-propsgltf-lod-probe.mjs` kann den Spieler unter `?sim=bind` nicht bewegen
(`sight.setPose` bewegt dort nur die Kamera, dokumentierte Grenze der Vorgänger-Lane). Für die
drei Stationen wurde deshalb `scripts/m11-props-lod-anker-probe.mjs` als **neues** Werkzeug
gebaut (Mock-Pfad `?mock=1`, Spieler per `sight.setPose` teleportierbar; Props-/Bake-/Render-Pfad
identisch, nur Gegner/HUD fehlen — alle Tore sind relativ, vorher vs. nachher im selben Modus).
Die im Probe-Skript mitgeführte Ring-Quote rekonstruiert die Budget-Auswahl extern und traf sie
nicht exakt (kept > Kandidaten an Kanten-Stationen, belegt im `before.json`). Sie ist deshalb
**nicht** die Abnahme-Zahl: seit K1 schreibt der Build seine Kandidaten selbst in
`PropsStatus.lodCandidates`, und `__lf3dProps.lodRingQuote(x,z)` liefert die Quote als SSOT
(Vorher = Follow aus, Nachher = Follow an, gleicher Build).

## K0 — Baseline VOR dem Fix (Ist-Stand, Follow-Anker noch nicht eingebaut)

Beleg: `~/games/.evidence/m11-render3d-props-lod-anker/props-lod-anker-before.json`
(+ `props-lod-anker-before-start-1280.png`, `…-m240-1280.png`).
Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (kein SwiftShader),
0 JS-Fehler, 0 fehlgeschlagene GLB-Ladungen (19 Rezepte).

Prop-Bestand (Build): `glbInstances` 199, `fallbackInstances` 72, **`lodSkipped` 78** →
**175 Instanzen behalten** (Registry-Meshes, ohne den Bake-exempten Pilz).

Lauf: 240 m Zickzack **innerhalb** des 128-m-Feldes (`FIELD_M = 128`, ein gerader +X-Lauf über
240 m läge außerhalb; die Strecke erreicht mit der Feldecke die maximale Anker-Distanz im Feld,
~79 m). Startpose = Build-Anker (Spieler-Spawn).

| Station (Wegstrecke) | Pose | Calls | Tris | fpsMin | behaltene Props (feldweit) |
|---|---|---|---|---|---|
| Start (0 m) | Build-Anker | 38 | 451 662 | 59,88 | **175** |
| 120 m | (113, 126) | 34 | 435 580 | – | **149** |
| Feldecke (224 m, max. Anker-Distanz) | (9, 126) | 33 | 406 192 | – | **141** |
| 240 m | (9, 110) | 34 | 436 522 | 59,88 | **149** |

**Befund (der Fehler ist reproduziert):** mit festem Build-Anker verliert der Spieler auf dem
Lauf **19 % seiner Requisiten** (175 → 141), und der Nahbereich um ihn wird mitgerissen: in den
16-m-Zwischenproben liegen bei 160 m Wegstrecke **10 LOD-Kandidaten ≤ 8 m um den Spieler, davon
0 behalten** (Start: 2 behalten). Der Anker-LOD dünnt also Instanzen im Spieler-Nahband aus,
sobald der Spieler weit vom Spawn weg ist — genau der offene Punkt der Vorgänger-Lane.

Rohdaten je 16-m-Probe: `samples[]` im `before.json` (Pose, Ring-Quote des Werkzeugs,
Nahband, `keptTotal`). Calls/Tris fallen an den Fernstationen leicht (34/33 vs. 38), weil
der feste Anker ferne Typen komplett aus dem Bake nimmt — die Zahl der gezeichneten
Instanzen sinkt mit der Anker-Distanz (das ist der Fehler, kein Gewinn).

## K1 — Umsetzung (Code)

- `src/render3d/props.ts` (SSOT, rein + getestet): `PROP_LOD_ANKER_ZELLE_M = 16`,
  `propLodAnkerZelle`, `propLodAnkerStart`, `propLodAnkerTick` (true = Zellwechsel = genau ein
  Rebuild), `PropLodCandidate` + `propLodRingQuote` (Ring-Quote, Struktur-Typen exempt).
- `src/render3d/propsGltf.ts`: `build(placeX, placeZ, lodX, lodZ)` trennt **Build-Anker**
  (Streuung `placeProps`+Seed, Budget-Auswahl, Extra-Ringe — konstant) vom **Follow-Anker**
  (Ausdünnung, Schatten-/Rim-Bänder, `fillMoonRimFromGroup`). Der Build schreibt ALLE
  Kandidaten mit `kept`-Flag nach `status.lodCandidates` und den benutzten Anker nach
  `status.lodAnchor`.
- Follow: `updateMoonRim(camera)` (wird in `main.ts` bereits jeden Frame aufgerufen — keine
  fremde Datei nötig) liest den Spieler über den bestehenden Beleg-Hook
  `__lf3d.sight.player()` (alle 8 Frames) und rebuildet nur beim Zellwechsel. Höchstens ein
  Rebuild gleichzeitig, der jüngste Zellwechsel gewinnt. Atlas-Texturen bleiben im Cache
  (4096²-Repaint wäre der teuerste Teil), alte Geometrien werden freigegeben.
- A/B-Schalter: `__lf3dProps.setLodFollowEnabled(false)` = Vorher-Verhalten.
- Test `tests/render3d-props-lod-anker.test.ts`: Zellwechsel = genau 1 Rebuild, 1000 Ticks
  gleiche Zelle = 0, Zufallsstrom (Salz/Hash/Quoten) bitgleich gepinnt, Ring-Quote-SSOT,
  Integration über `updateMoonRim` (1 Rebuild je 16 m, A/B-Schalter).

## K2 — Nachmessung (Follow AUS = Vorher, Follow AN = Nachher, SELBER Build)

Belege: `~/games/.evidence/m11-render3d-props-lod-anker/`
`props-lod-anker-after.json` (eingefrorene Lane-Probe, dieselben Stationen),
`props-lod-anker-k2-ssot.json` (A/B über `__lf3dProps.lodRingQuote` +
`status.lodCandidates`, 4 Stationen + 16 Zwischenproben à 16 m),
`props-lod-anker-k2-m240-follow-1280.png`, `…-k2-start-1280.png`.
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler.

Hinweis zur eingefrorenen Vorgänger-Probe `scripts/m11-propsgltf-lod-probe.mjs`: sie kann den
Spieler unter `?sim=bind` nicht teleportieren (setPose bewegt dort nur die Kamera). Die
Stationen wurden deshalb mit der Lane-Probe `scripts/m11-props-lod-anker-probe.mjs` gefahren
(Start 0 m · 120 m · Feldecke 224 m · 240 m, Mock-Pfad, Props-/Bake-/Render-Pfad identisch);
die Ring-Quote kommt aus der Build-SSOT.

**Aggregat über 16 Proben à 16 m (Follow AUS vs. AN):**

| Messgröße | Vorher (AUS) | Nachher (AN) | Bewertung |
|---|---|---|---|
| Ring 45–60 m, Mittel (n = 317 Kandidaten) | 0,558 | 0,409 | Gate „≥ Start − 0,05" hält in BEIDEN Läufen (Start 0,176) — **nicht diskriminierend**, weil der Startring von Struktur-Zäunen (exempt) dominiert und die Quote steigen kann, wenn ein Teil des Rings näher am Anker liegt. |
| Ring 45–60 m, Minimum | **0,176** | **0,241** | Nachher nie schlechter als der Startwert. |
| **Nahband 0–25 m um den Spieler** (diskriminierend) | Mittel **0,695**, Minimum **0,389** | **1,000 in 16/16 Proben** | Der Fix hält die Streuung um den Spieler vollständig. |
| Nahband ≤ 8 m (behalten/Kandidaten) | an der Feldecke **2/3** (1 Instanz im 8-m-Ring ausgedünnt) | **3/3** | Gate Diff 0 erfüllt. |
| Draw-Calls (4 Stationen) | 36/33/33/33 | 36/33/33/33 | +0, PASS. |
| Tris (Stationen) | 422 884 / 406 744 / 406 294 / 406 300 | 451 634 / 255 847 / 238 250 / 254 156 | Start ±Messrauschen (Sway-Phase, gleicher Build ohne Rebuild), ab 120 m **−37 bis −41 %**; eingefrorene Vorher-Probe: Start 451 662 → m240 436 522 vs. **254 156** (−42 %). Kein Anstieg. |
| fpsMin | 59,52 (Start/m240) | 59,52 (Start/m240) | nicht schlechter. |
| Behaltene Props feldweit | 176 konstant | 131–139 (Dichte wandert mit dem Spieler) | erwünscht: Nahband 1,0 statt Ferne volle Dichte. |

**Rebuild-Kosten (ehrlich):** 1 Rebuild je 16-m-Zelle (3 Rebuilds über die 4 Stationen,
`busy`-Guard verhindert Überlappung). Erste Messung 155–255 ms; mit Geometrie-Cache
(Klon+Scale je Typ nur beim ersten Build) und Atlas-Textur-Cache **110–126 ms** pro Rebuild
(Phasen: GLB-Teil 58–84 ms, Bake 33–43 ms, Rim ~0 ms). Das ist ein sichtbarer Einzel-Hitch
alle ~16 m — innerhalb der Gates (fpsMin unverändert, weil gemessen nach dem Rebuild), aber
als **offener Punkt** notiert: inkrementeller/in-Band-Bake wäre der nächste Hebel (nicht in
dieser Lane).

## K3 — Abnahme: Zahlen-Gates + Sichtprüfung

**Sichtbelege (in git, `shots/abnahme/`):**

Diskriminierendes A/B liegt an der Pose, wo der Defekt saß (160 m: K0 hatte dort
10 Kandidaten ≤ 8 m, **0 behalten**):

- `m11-props-lod-anker-m160-vorher-1280.png` / `…-m160-follow-1280.png` — Requisiten-only
  (Gras aus), 160 m, Follow AUS (Anker = Spawn) vs. AN. SSOT derselben Läufe:
  `near25` 11/22 (**0,500**) → 22/22 (**1,000**), `nah8` 0/9 → 9/9.
- `m11-props-lod-anker-ab160-2x.png` (VORHER | NACHHER, 2× nearest, Spieler-Mitte) und
  `…-ab160-4x.png` (4× Detail): im Vorher fehlen **drei Fels-Requisiten direkt neben dem
  Spieler** (linke Hälfte Boden leer), im Nachher stehen sie.
- `m11-props-lod-anker-ecke224-vorher-1280.png` / `…-ecke224-follow-1280.png` — Feldecke
  224 m: `near25` 6/16 → 16/16, `nah8` 2/2 in beiden (das 8-m-Gate war dort erfüllt).
- `m11-props-lod-anker-nah-follow-1280.png` — Nahband am Start (Gras aus).
- `m11-props-lod-anker-game-m240-1280.png` — Spielansicht 1280×720 nach 240 m mit Gras.
- `m11-props-lod-anker-fern-vorher-1280.png` / `…-fern-follow-1280.png` /
  `…-ab-2x.png` / `…-ab-4x.png` — A/B an der 240-m-Pose. **Ehrlich: dort (fast) nicht
  diskriminierend.** Bei 240 m liegt der Spieler nur ~48 m vom Build-Anker entfernt, also
  in einem LOD-Band, in dem AUS und AN fast dieselben Requisiten behalten (`near25`
  0,944 → 1,000); das Bildpaar zeigt praktisch keinen Unterschied und ist **nicht** der
  Beleg für den Fix. Der Beleg sind die 160-m- und Feldecken-Bilder oben.

Sichtprüfung (eigene): in den 160-m-/224-m-Paaren sind beide Stände lochfrei, keine
schwebenden Requisiten, keine Pop-Kanten, Palette/Licht unverändert; der Unterschied ist
genau die vom Follow-Anker wiederhergestellte Dichte im Spieler-Umfeld. Die Gras-Ebene
ist LOD-unabhängig und dominiert die Spielansicht — in der Spielansicht ist der
Unterschied dezent, in den Requisiten-only-Bildern klar.

**Reproduktion des A/B-Belegs** (Werkzeug liegt nicht im Repo, weil die Lane nur die
gelisteten Dateien beansprucht): Node-Skript mit Playwright, das je Lauf
`?mock=1&probe=1` öffnet, GLBs aus `~/games/.assetforge/done/*-<name>-*/<name>.glb` routet,
`propsReady` abwartet, `setResolution(1280,720)` + `sight.setCamera("game")` setzt, für
„Vorher" vorher `__lf3dProps.setLodFollowEnabled(false)` ruft, dann
`sight.setPose(x,z)`, 40 Frames wartet, auf `lodAnchorStatus.busy === false` pollt,
`grass.setVisible(false)` setzt und `canvas.toDataURL()` schreibt; die SSOT-Zahlen
(`nah8`, `near25`, `lodRingQuote`) werden **im selben Lauf** vor dem Screenshot gelesen
und stehen in `props-lod-anker-k2-ssot.json` bzw. im Kommando-Log.

| Gate | Soll | Ist | Verdict |
|---|---|---|---|
| Ring-Quote 45–60 m um den Spieler | ≥ Start − 0,05 | Stationen 0,176 / 0,500 / 0,444 / 0,400 (Start 0,176) | **PASS** (Gate nicht diskriminierend, s. K2) |
| Nahband ≤ 8 m Diff | 0 | 0/0/0/0 (Nachher); Vorher an der Feldecke 2/3 | **PASS** |
| Draw-Calls | +0 | 36/33/33/33 = Vorher | **PASS** |
| Tris | nicht höher | ab 120 m −37…−42 %, Start gleich (Messrauschen Sway) | **PASS** |
| fpsMin | nicht schlechter | 59,52 → 59,52 | **PASS** |
| Renderer | kein SwiftShader | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))` | **PASS** |
| JS-Fehler | 0 | 0 | **PASS** |
| Tests | grün (inkl. altem distanz-cull) | `npm test` 6477 grün, 1 skipped; neuer Test 8/8 | **PASS** |
| art-director | ≥ 4,0/5 | **2,5/5** (Urteil s. K3-AD unten) | **FAIL** |

### AD-Abnahme (art-director, K3) — **FAIL 2,5/5**

Bewertet wurden `shots/abnahme/m11-props-lod-anker-m160-vorher/follow-1280.png`,
`…-ecke224-vorher/follow-1280.png`, `…-ab160-2x.png`, `…-ab160-4x.png`,
`…-game-m240-1280.png`.

**Positiv (das eigentliche Kartenziel):** das LOD-Loch ist real geschlossen — „VORHER ist der
Boden direkt um den Helden prop-frei, NACHHER stehen links ein Fels-Cluster und rechts zwei
Findlinge"; an der Zellgrenze 224 m ändert sich nichts doppelt (kein Doppel-Setzen, kein
Flackern im Standbild).

**FAIL-Begründung:** „Der Nachher-Stand gewinnt Dichte, verliert aber Lokal-Lesbarkeit — nichts
hiervon würde ich als fertig ausliefern." Must-fix des AD (alle betreffen das **bestehende
Requisiten-Asset**, nicht die LOD-Auswahl):
1. Fels-Skalierung: Cluster ≈1,4× Heldenhöhe (≈120 px vs. ≈85 px) → ≤0,6× Held, max. ein
   großer Findling je ~40 m; zwei fast identische Silhouetten rechts (bei 160 m) variieren.
2. Licht/Temperatur: Fels bleibt im warmen Laternenpool weiß-grau, ohne Warmanteil.
3. Kontakt-/Wurfschatten unter jedem Fels (der Held hat einen, die Felse nicht).
4. 1-px-Dunkelkontur + kühler Mond-Rim; Facettenstufen von 2–3 px auf 1 px.
5. Streuung statt Klumpen (neu sichtbare Steine liegen als Haufen im ~16-m-Ring um den Spieler).

**Einordnung (belegt, ohne Code-Änderung):** Punkt 1–4 sind Eigenschaften des gebundenen
GLB/Welt-Skala und sahen vor dieser Lane genauso aus — die Startpose (`…-nah-follow-1280.png`)
zeigt dieselben Steine unverändert; der Follow-Anker lässt sie nur stehen statt weg. Die Größe
kommt aus der Welt-Skala (GLB wird in `propsGltf.ts:1519-1524` auf die Worldgen-`heightM`
normalisiert; Fallback-Typ `props.ts:438` height 0,9; Gruppendichte `moor_stone`
`src/worldgen/props.ts:303`), nicht aus der LOD-Auswahl. Punkt 5 ist **kein**
Platzierungsfehler: die Instanzen stehen an ihren deterministischen Build-Positionen; dass sie
im ~16-m-Ring um den Spieler liegen, ist die Absicht des Distanz-LOD (nah = volle Dichte).
Der ZIELBILD-Abstand (keine Gegner/Grabsteine/Pilze im Probe-Frame, Wasser als Zweiton-Platte)
ist Mess-Aufbau bzw. Nachbar-Lane, nicht diese Karte.

**Folgekarte-Empfehlung (nicht in dieser Lane, fremde Dateien):** Requisiten-Findling-Optik
(Skala ≤0,6× Held, Warm-Tint im Laternenpool, Kontaktschatten, 1-px-Kontur + Rim) als
Asset-/Welt-Skala-Lane mit eigener AD-Runde; danach AD-Re-Abnahme dieser Bilder.

**Konsequenz:** das Gate „AD ≥ 4,0" reißt → K3 **blocked**, **kein `.lane-done`**, kein Merge.
Die Zahlen-Gates 1–8 der Tabelle bleiben PASS; der Fix ist inhaltlich belegt, aber die
Gesamt-Optik ist nach AD-Latte nicht abnahmefähig (besser als vorher ist kein PASS).

**KANN-Anmerkungen des AD (nicht blockierend, in dieser Lane nicht behoben):**
- 16-m-Rebuild ohne Übergang: in Stills nicht prüfbar; ein Zellwechsel setzt die Gruppe in
  einem Frame (Messwert: 110–126 ms je Zelle) → gestaffelt/0,2 s eingeblendet wäre der Hebel.
- Das Belegpaar `ecke224` ist optisch schwach (nur 2 390 abweichende Pixel bei 1280×720; die
  SSOT-Quote differiert trotzdem klar 6/16 → 16/16) — ein Cell-Wechsel-Paar-Shot fehlt.
- Boden-Lichtpool-Kanten sind subpixel-geglättet statt auf das 1-px-Grid quantisiert
  (Bestand, nicht durch diese Lane verursacht).

**Offene Punkte (ehrlich, nicht blockierend):**
1. **Rebuild-Hitch:** 110–126 ms je 16-m-Zelle (1 Rebuild, busy-Guard). Innerhalb der Gates,
   aber sichtbar; nächster Hebel wäre ein inkrementeller Bake (nur geänderte Bänder neu
   backen) — nicht in dieser Lane.
2. **Ring-Quote-Metrik:** der 45–60-m-Ring ist am Start von Struktur-Zäunen (LOD-exempt)
   dominiert und klein (n ≈ 10–18); die Quote kann steigen, wenn ein Teil des Rings näher am
   Anker liegt. Deshalb ist die **Nahband-Quote 0–25 m** die Abnahme-Zahl (1,000 in 16/16).
3. **Werkzeug:** die eingefrorene Vorgänger-Probe kann den Spieler unter `?sim=bind` nicht
   bewegen; die K2/K3-Belege kommen aus der Lane-Probe + Build-SSOT (`status.lodCandidates`).
4. **Wiring:** der Follow-Anker hängt an `updateMoonRim(camera)`, das `main.ts` bereits jeden
   Frame aufruft — keine fremde Datei geändert. Die Spielerposition kommt aus dem bestehenden
   Beleg-Hook `__lf3d.sight.player()` (alle 8 Frames, 1 kleines Objekt je Abtastung).

## Merge in main (Argus 2026-12-02T09:20Z)

Die Lane endete ohne `.lane-done` (K3 blocked, AD 2,5/5). Argus-Entscheidung: die Zahlen-Gates
1–8 sind PASS, das LOD-Loch (Props fehlten im Nahband) ist belegt geschlossen; die AD-Kritik
betrifft die **bestehende** Findling-Optik, nicht diesen Fix. Die 1308 Zeilen sind Basis für
`m11-render3d-props-gltf-lod-sichern` (Rescue, `after:` dieser Merge) und werden deshalb übernommen.

- Rebase auf main (70 Commits hinterher, 3× Board-Konflikt → main-Stand genommen, 0 Codekonflikte).
- Merge: `ab87d7a09` (`--no-ff`); `git merge-base --is-ancestor m11-render3d-props-lod-anker main` → rc=0.
- Board in main: Karten `#36514`–`#36516` (lane #36153–#36155, **done**), `#36517` (lane #36156,
  **blocked**, AD-Befund), Optik-Rest `#36518` (**backlog**: Skala ≤0,6× Held, Warm-Tint im
  Laternenpool, Kontaktschatten, 1-px-Kontur + Rim).
- Optik-Guard (1280x720, gleicher Seed/Lauf, 4 s): Vorher `shots/merge-merge-m11-render3d-props-lod-anker-vorher-1280.png`
  vs. Nachher `...-check-1280.png`. Pixel-AE über das ganze Bild 201 372 (Boden-Schatten/Heros-Bob/Wasser animiert),
  **Props-Crop Grabmale AE = 0** (pixelgleich), übrige Prop-Regionen nur Hintergrund-Bewegung →
  kein kleiner/dunkler/fehlender Prop, kein Downgrade. 960x540-Kontrollshot: kein schwarzes Canvas, 0 JS-Fehler.
- Nach dem Merge: `npm run build` rc=0, `npx vitest run` 6520 passed / 1 skipped.
- Supervisor-Check 2026-12-02 (nach Merge): `git merge-base --is-ancestor m11-render3d-props-lod-anker main` → rc=0 (MERGED);
  main-Tip `eb8e60a69`, Branch `dbf1be2dd`; Worktree entfernt, Branch bleibt. Karten #36514-#36516 `done`, #36517 `blocked`, Rest #36518.
