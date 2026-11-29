# Lane m11-render3d-zielgroesse-klassen

Zielgrößen-Bindung der Gegner-Billboards (Grafik-Todo P0 0.3, Beleg
`~/games/.evidence/m11-render3d-kamera-zielbild/`): Klassen-Mapping-Bug fixen,
alle 30 Gegner-Klassen + 6 Bosse gegen die Zielgrößen-Bänder messen und binden.

**Band-Regel (Dom/Wünsche 12:15Z, verbindlich):** 6–8 % Bildhöhe für die
1,1-m-Normalklasse, proportional ×heightM/1,1 (±0,3 pp); Bosse 2,4–3,0 m,
≥ 15 %; Sichtfeld 18–22 m breit. Nearest-Referenz: main-Kamera dist 25
(fov 25°, tilt 50°), Kamera-Hebel wird von dieser Lane NICHT angefasst
(Urteil Lane m11-render3d-kamera-zielbild: dist ≤ 17,7 für moor_queen 15 %
kollidiert mit dem Sichtfeld-Band).

Karten: #20775 (K1 Mapping-Bug) · #20776 (K2 > 1,3 m + moor_queen) ·
#20777 (K3 Tier-/Sonder-Klassen + Probe alle 30) · #20778 (K4 Test + Doku +
Abnahme-Shots).

## Belege

Alle Mess-JSONs/PNGs außerhalb des Repos: `~/games/.evidence/m11-render3d-zielgroesse-klassen/`.
- `before.json` / `after.json` — Probe-Belege (Renderer Mesa Intel RPL-S, kein SwiftShader)
- `before-klassenbogen-1280x720.png`, `before-bosse-1280x720.png` (+ after-…)

## Probe (`scripts/m11-zielgroesse-klassen-probe.mjs`)

Direktmessung am echten Game-Entry (`?sim=bind&res=host&probe=1`, kein
Probe-Doppelbau): die 30 Gegner-Klassen werden über die ECHTE
`BillboardLayer`-Klasse (In-Page-Import desselben Moduls → gleicher Atlas-Bake,
gleiche heightM-SSOT) in die lebende Szene gehängt — je Klasse auf EXAKT 25 m
3D-Distanz zur Spiel-Kamera gelöst (Bogen ±5,5°, Boden über `heightNearest`).
Gemessen wird die GERENDERTE Instanz-Matrix (Füße/Kopf per Kamera projiziert,
Formel wie `__lf3d.kamera.figures()`), normiert auf 25 m. Bosse über den echten
Debug-Spawn (`__lf3d.bosses.spawn`) + `figures()`; Band-Urteil an der Spieler-
Referenzebene mit der echten Kameraprojektion (Winkelmodell — Bosse wanden auf
den Spieler, camDist variiert; für große Höhen exakter als linear ∝ 1/dist).

Kreuzvalidierung gegen die Messungen der Lane m11-render3d-kamera-zielbild:
bog_rat 4,29 % @ 25,3 m (dort 4,29 %) und moor_queen 10,72 % @ 25 m (dort
10,72 %) — Werte deckungsgleich.

## K1 — Klassen-Mapping-Bug (#20775)

**Bug:** Vor dem Sheet-Bind (und im Notfall-Mock-Fallback) lief die Billboard-
Höhe über die hartkodierte Typ-Tabelle `MOCK_HEIGHT[type]` (0.75/1.1/1.7,
bzw. 1 für Typ ≥ 3) statt über die heightM der Klasse — ALLE 16 Humanoid-
Klassen renderten pre-bind mit 1,0 m, unabhängig von ihrer Klasse. Das
verdeckt die Direktmessung: jede Messung/Pin vor dem Bind misst die falsche
Größe (`before.json` → `preBindMappingFails`: 16 Klassen „Höhe 1 statt
Klassen-heightM“).

**Fix (nur `src/render3d/billboards.ts`):**
- Neue SSOT `HEIGHT_BY_CLASS` (SHEET_CLASSES + Rezept-heightM) und reine
  Funktion `billboardClassHeightM(type, fallbackH)`.
- `BillboardLayer.update()`: bei nicht-realem Typ (Fallback) wird die Höhe aus
  der Klassen-heightM genommen, nicht aus dem Atlas-Mock-Wert.
- `buildAtlasOrMock()`-Notfall-Fallback diente dasselbe Prinzip.

**Nachher (`after.json`):** pre-bind effektive Höhe = Klassen-heightM für alle
16 Humanoid-Klassen (bogzombie 1,05 / skeleton 1,1 / witchling 0,9 / …),
0 Mapping-Fails. Post-bind: alle 30 Klassen `mappingOk` (gerenderte Höhe =
Klassen-Quelle ≤ 0,005 m) und alle 30 im proportionalen Band (±0,3 pp).

**Messwerte (pct @ 25 m, direkt gemessen):** bog_rat 4,34 · wisp 5,77 ·
mudling 5,70 · crow 5,14 · bogzombie 6,39 · toad 4,46 · skeleton 6,71 ·
bat 6,08 · ghoul 6,71 · witchling 5,46 · slime 4,47 · scarecrow 7,98 ·
wolf 4,33 · banshee 7,33 · golem 9,91 · spider 3,55 · cultist 6,71 ·
bomber 4,34 · knight 7,66 · harpy 6,71 · lich 8,61 · wraith 7,34 ·
treant 13,21 · imp 5,14 · horror 8,30 · centipede 2,03 · gargoyle 7,97 ·
reaper_bat 7,02 · abom 9,27 · voidcaller 8,29. Sichtfeld 19,71 m (18–22 ✓).

**Bosse (pct @ Referenz, Winkelmodell):** bone_lord/pale_shepherd/coven
(3 m) 19,14 ✓ · bell_golem (2,5 m) 15,69 ✓ · **moor_queen (1,75 m) 10,72 ✗**
(Boss-Band 2,4–3,0 m / ≥ 15 % verletzt — Fix = K2, Band-Fenster, nicht
Kamera-Distanz).

## K2 — Klassen > 1,3 m + moor_queen (#20776)

Mit der proportionalen Band-Regel liegen ALLE > 1,3-m-Klassen (scarecrow 1,3 /
gargoyle 1,3 / voidcaller 1,35 / horror 1,35 / lich 1,4 / abom 1,5 / golem 1,6 /
treant 2,1) im Band (Nachher-Messung oben, ±0,3 pp) — die alte 0,2–1,7-pp-
Abweichung aus dem 6–8-%-Festband ist mit der Regel Wünsche 12:15Z aufgelöst.

**moor_queen-Fix:** `src/render3d/bosses.ts` ist laut claims.json nicht
beansprucht; Bedarf war vor der Änderung in `~/games/.dispatch/requests.md`
gemeldet (13:5xZ, Karte #20776, Begründung + genauer Wert). Fix = eine Zeile:
`WORLD_HEIGHT_M.moor_queen 1.75 → 2.5` (Referenz bell_golem; Kommentar mit
Band-Regel). Kamera-Distanz NICHT geändert.

**Nachher (`after-k2.json`, Probe PASS, 0 fails):**
- moor_queen 2,5 m → **15,69 %** @ Referenzebene (≥ 15 ✓), roh 15,66 % @ 25,3 m
- alle 6 Bosse: Höhe im Fenster 2,4–3,0 ✓, pct ≥ 15 ✓
- alle 30 Gegner-Klassen unverändert im proportionalen Band ✓
- Sichtfeld 19,71 m (18–22 ✓)

**Folge-Änderung (fremd, minimal, begründet):** der Regressions-Wächter in
`tests/render3d-kamera-zielbild.test.ts` pinnte moor_queen 1,75 m → 10,63 %
(„GEMELDETE Abweichung, kein stiller Fix“). Mit der Band-Entscheidung Wünsche
12:15Z ist der Wächter abgelöst: Pin jetzt `WORLD_HEIGHT_M.moor_queen === 2.5`
+ fracPct 15,2 (Dateikommentar aktualisiert). Datei laut claims.json
claim-frei; Test 9/9 grün.

## K3 — Tier-/Sonder-Klassen binden, Probe auf alle 30 Klassen (#20777)

Die 14 Tier-/Sonder-Klassen (`RECIPE_CLASS_IDS` — bog_rat, wisp, mudling, crow,
toad, bat, slime, wolf, spider, bomber, treant, horror, centipede, reaper_bat)
 waren noch nie gegen die Zielgrößen-Bänder gemessen: ihre Welthöhe kommt aus
den Schmiede-Rezepten (`assets/recipes/enemies/*-prop.json`, heightM), die
Kette defIndex → Klasse → heightM läuft über `TYPE_CLASS_IDS` +
`worldHeightForType`. Die K1-Fixes (Klassen-heightM statt Mock-Tabelle) gelten
für sie identisch; die Probe misst sie jetzt DIREKT (gleiche
Instanz-Matrix-Projektion wie die Humanoid-Klassen, je Klasse @ 25 m).

**Messwerte Tier-/Sonder-Klassen (`after-k2.json`, pct @ 25 m, Band ±0,3 pp):**

| Klasse | heightM | pct @ 25 | Band [6·h/1,1; 8·h/1,1] ± 0,3 | Urteil |
|---|---|---|---|---|
| bog_rat | 0,72 | 4,34 | 3,63–5,54 | ✓ |
| wisp | 0,95 | 5,77 | 4,88–7,21 | ✓ |
| mudling | 0,94 | 5,70 | 4,83–7,14 | ✓ |
| crow | 0,85 | 5,14 | 4,34–6,48 | ✓ |
| toad | 0,74 | 4,46 | 3,74–5,68 | ✓ |
| bat | 1,00 | 6,08 | 5,15–7,57 | ✓ |
| slime | 0,74 | 4,47 | 3,74–5,68 | ✓ |
| wolf | 0,72 | 4,33 | 3,63–5,54 | ✓ |
| spider | 0,59 | 3,55 | 2,92–4,59 | ✓ |
| bomber | 0,72 | 4,34 | 3,63–5,54 | ✓ |
| treant | 2,10 | 13,21 | 11,15–15,57 | ✓ |
| horror | 1,35 | 8,30 | 7,06–10,12 | ✓ |
| centipede | 0,34 | 2,03 | 1,55–2,77 | ✓ |
| reaper_bat | 1,15 | 7,02 | 5,97–8,66 | ✓ |

Damit sind ALLE 30 Gegner-Klassen im Beleg (`after-k2.json` → `classes`, 30
Einträge, je `mappingOk` + `inBand`), Renderer Mesa Intel RPL-S, 0 JS-Fehler.
Gerenderte Höhe = Klassen-Quelle für alle 30 (Toleranz ≤ 0,005 m) — die
Zielgrößen-Bindung über heightM ist für Humanoid-Sheets UND Tier-/Sonder-
Rezepte belegt. Der min-Screen-Floor (`BILLBOARD_MIN_SCREEN_PX`, nur
Vergrößern) ist bei 25 m für alle Klassen inaktiv (kleinste Klasse
centipede 0,34 m → ~15 px Quad >> 3 px Floor).

Keine Höhen-Änderung nötig: keine Klasse außerhalb des proportionalen Bandes.

## K4 — Test, Abnahme-Shots, Abschluss (#20778)

**Test (`tests/render3d-zielgroesse-klassen.test.ts`, 10 Tests grün):** gepinnte
Band-Assertionen — alle 30 Klassen gebunden (`TYPE_CLASS_IDS` ohne null),
`HEIGHT_BY_CLASS` = Klassen-Quelle (SHEET_CLASSES + Rezept-heightM), K1-Fix
(pre-bind Klassen-heightM statt Mock-Tabelle, 16 Humanoid-Typen gepinnt),
Nearest-Referenz Kamera (dist 25 / tilt 50° / fov 25°, Sichtfeld 19,71 m in
18–22), proportionales Band [6,8]·h/1,1 ± 0,3 pp für alle 30 Klassen (Modell
CAL 1,048 der Lane m11-render3d-kamera-zielbild) + gemessene Stichwerte als
Clamp (bog_rat 4,38/skeleton 6,69/golem 9,73/treant 12,77), min-Screen-Floor
bei 25 m inaktiv, Boss-Band (6 Bosse 2,4–3,0 m, ≥ 15 %, moor_queen-Pin 2,5).

**Abnahme-Shots (`shots/abnahme/`, nur Belege in git):**
- `m11-zielgroesse-klassen-uebersicht.png` — Übersicht, game-Kamera: alle 30
  Klassen als Größen-Rampe (heightM-sortiert), Reihe bildmittig um den
  Laternekreis verankert (echte BillboardLayer-Klasse + echte Kamera),
  kulminiert rechts in golem/treant.
- `m11-zielgroesse-klassen-nah.png` — Nahband, closeup-Kamera: 4 Stichklassen
  centipede → skeleton → golem → treant in einer Reihe @ 9 m Tiefe
  (kumulative Breiten-Offsets, kein Überlappen; wisp/wolf als Stichklassen
  gestrichen — im wandernden Sim-Verband nicht verlässlich frambar).

**art-director-Abnahme (3 Runden, Urteile in der Board-Karte #20778):**
- Runde 1: Übersicht **4/5 PASS** (Rampe klein→groß lesbar; Pixel-
  Korroborierung: skeleton 6,67 % Bildhöhe im Shot vs. 6,71 % gemessen),
  Nahband 3/5 FAIL als Inszenierung (treant abgeschnitten, centipede nicht
  identifizierbar) — „die Zielgrößen-Bindung als Technik ist damit nicht in
  Frage gestellt“.
- Runde 2: treant-completeness ✗→erledigt, aber centipede weiter unlesbar;
  die zwischenzeitlich neu gerenderte Übersicht flattete die Rampe (FAIL,
  berechtigt — Live-Szene: Sim-Bot driftet, Wanderer stehen in den Slots).
- Runde 3 (finale Fassung, oben): Anker-Reihe auf dem Kamera-Blickstrahl
  (bildmittig, driftstabil), Rampe kulminiert wieder, Nah-Reihe ohne
  Überlappung mit freiem centipede-Slot. **PASS — Übersicht 4/5, Nahband
  4,5/5** („Zielgrößen-Bindung in beiden Shots sichtbar belegt: Direktmessung
  und Sichtbefund decken sich; P0 0.3 abnahmefähig“). Optionale Hinweise
  (Rampenende entzerren, Centipede-Kontrast) als Folgedokumentation notiert,
  kein FAIL.
- Hinweise eingearbeitet/dokumentiert: Kleinklassen-Kontaktschatten ist
  Verhalten aus `contactShadowScale` (gepinnt in
  tests/render3d-billboard-licht.test.ts, fremde Lane) — nicht Teil dieser
  Lane. Centipede-Lesbarkeit im Nahband ist Silhouetten-Lesbarkeit der
  kleinsten Klasse (0,34 m, dunkle Sprite-Farbe) — die Größenbindung selbst
  ist quad-basiert durch die Direktmessung (Probe) belegt.

**Lane-Abschluss:** alle 4 Karten committet (711b7284 / c94ce2dd / c0dc20d8 /
#20778). Belege: `~/games/.evidence/m11-render3d-zielgroesse-klassen/`
(before.json · after.json · after-k2.json + Shots; Renderer Mesa Intel RPL-S,
0 JS-Fehler, Probe PASS 0 fails). Offene Punkte: keine aus dieser Lane —
Kamera-Hebel blieb unangetastet (dist 25), HERO_WORLD_HEIGHT_M (Held-Band
8–10 %) bleibt offen bis zur Hero-Bindung (Lane m11-assets-mira-bind).

Fremd-Dateien (minimal, begründet, claims.json: claim-frei, Requests vorab in
`~/games/.dispatch/requests.md`): `src/render3d/bosses.ts` (EINE Zeile,
moor_queen-Höhe, Band-Entscheidung Dom/Wünsche 12:15Z) und
`tests/render3d-kamera-zielbild.test.ts` (Regressions-Wächter auf die neue
Entscheidung umgepinnt, 9/9 grün).
