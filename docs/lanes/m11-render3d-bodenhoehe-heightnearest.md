# Lane m11-render3d-bodenhoehe-heightnearest (2026-11-30)

Fix-Job zu K6 der Lane m11-render3d-propsgltf-anker-jitter (Befund e13c02/e7e07c):
heightNearest (Boden-Höhen-Sampling, worldfield.ts) und die gerenderte Terrain-/Wasser-
Oberfläche weichen am moor_mushroom-Anker (7.222, 18.175) um ≥ 2,5 m auseinander —
gebundene Props (Leuchtpilz 0,35 m) sinken unter die sichtbare Fläche → „Glow ohne
Quelle“ (#24528-Rest, AD-FAIL in 2 Runden pilz-emissive-const/glow-quelle).

**Karten:** #25871 K1 Messung · #25872 K2 Fix · #25873 K3 Tests · #25874 K4 Nachher + AD.

## K1 — Messung (#25871)

Probe `scripts/m11-bodenhoehe-probe.mjs` (Vite-Dev-Server + Playwright, Route-Interception
statt main.ts — Muster m11-boden-naht-probe.mjs). Misst PRO Punkt (x, z):

- `heightNearest(x, z)` — Sampling-SSOT für Props/Billboards (worldfield.ts).
- Raycast von oben (y=60, Richtung −Y) gegen die ECHTE WorldField-Gruppe:
  Terrain-Mesh (children[0]), Kartenrand-Barriere (children[1]), Wasser-Plane
  (children[2], opak, y=0.02) → `meshY` (Terrain), `visY` (sichtbare Oberfläche von oben),
  `waterY`, Objekt-Kennung.
- `cellAt(x, z)` (WALKABLE/ROCK/WATER/CLIFF) zur Kontextualisierung.
- Horizontale Okkluder-Sonden am Anker: 8 Azimute auf Prop-Mittelhöhe
  (hNear + 0,3 m), 15 m Reichweite → was steht VOR dem Prop (Kamera-Sicht).

Stichproben: ALLE detail_mushlight-Anker + ALLE Details-Anker (placeDetails, Seed 1234),
alle gerenderten moor_mushroom-Positionen (placeProps MOOR_SET/RUINS_SET Seed 1234,
Basis UND bindingOffsetPosition-gebunden), Stichpunkt-Raster 8 m (16×16), plus der
K6-Anker (7.222, 18.175) explizit.

Belege: `~/games/.evidence/m11-render3d-bodenhoehe-heightnearest/` (JSON mit
Renderer-String; ungültig bei SwiftShader).

### Befund (Vorher-Lauf, `bodenhoehe-probe-vorher.json`, Renderer Mesa Intel RPL-S — gültig)

**1. K6-Hypothese „≥ 2,5 m Divergenz am Anker" ist WIDERLEGT:**

| Punkt | heightNearest | Terrain-Mesh (Raycast) | sichtbare Oberfläche | Divergenz |
|---|---|---|---|---|
| K6-Anker (7.222, 18.175) | 0.282 m | 0.2822 m | 0.2822 m (terrain) | **0.0002 m** |

- Raster 16×16: **divMeshNear = 0.000** an allen 256 Punkten — Terrain-Mesh und
  heightNearest sind konstruktiv dieselbe Datenquelle (dieselben `heights`-Buffer).
- Über ALLE 16 755 Details/Pilz-Anker: max |div| 0.215 m, p50 0.002 m.

**2. Die EINZIGE systematische Divergenz feldweit ist die Wasserlinie** (Raster:
6.3 % der Punkte |div| > 0.5 m, max 1.524 m — ausnahmslos `cell=2` (WATER),
`visObj=water`): die opake Wasser-Plane (y=0.02) liegt über dem ausgesenkten
Seegrund (heightNearest bis −1.52 m). **Kein einziger Pilz ist betroffen:** alle
279 moor_mushroom-Positionen (Basis UND bindingOffsetPosition-gebunden) und alle
204 detail_mushlight-Anker liegen auf Land (cell=0, max |div| 0.046 m) —
„gebundene Props sinken unter die sichtbare Fläche" ist datenbegründet WIDERLEGT.

**3. Okkluder-Sonden am K6-Anker** (8 Azimute auf Pilz-Mittelhöhe 0.58 m): kein
Okkluder in N/O/S-Richtung; einzige Treffer: **Kartenrand-Barriere westlich in
7.22–10.21 m** (hitY 0.58 m). Der Anker liegt nur 7.2 m vor der West-Kante.

**4. K6-Closeup-Rätsel Auflösungshinweis:** das nächste GERENDERTE Pilz-Prop am
Anker ist (7.222, **17.062**) — 1.11 m SÜDLICH des K6-Blickpunkts (7.222, 18.175).
Beide stehen korrekt auf dem Terrain. Der K6-Closeup (diag10/diag12, „Material
rot → 0 rote Pixel") muss damit eine andere Sicht-/Ziel-Frage gehabt haben als
„Höhe unter Oberfläche" — Kandidaten: look-at-Ziel-Auflösung (Slot-0-Instanz
(13.19, 35.07), ~23 m entfernt — anker-jitter K6 selbst notiert die
Slot-Kompressions-Reihenfolge) statt Anker-Instanz. **Der Fix-Hebel liegt damit
NICHT im Höhen-Sampling (worldfield/terrain), sondern im Look-at-/Prop-Pfad
(main.ts/propsGltf.ts — beide fremd-claimt).**

**K2-Konsequenz (datenbegründet, vor dem Fix fixiert):** ein
„heightNearest-an-Mesh"-Fix wäre toter Code (bereits bitgleich); die
Wasserlinien-Korrektur hätte aktuell keinen betroffenen Consumer (0 Props/Details
im Wasser). Der kleinste wirksame Hebel für das K6-Symptom liegt außerhalb des
Lane-Claims → Closeup-Sicht-Diagnose am echten Entry (lookAt-Hook) als
K2-Befundung, dann Entscheidung: fremder Bedarf ODER minimaler Hebel in
worldfield.ts, falls die Sichtung doch ein Höhen-Problem zeigt.

Belege: `~/games/.evidence/m11-render3d-bodenhoehe-heightnearest/bodenhoehe-probe-vorher.json`
(Vollständige Punkttabellen inkl. raster/mushrooms/k6; Renderer-String gültig —
kein SwiftShader).

## K2 — Fix (#25872)

**Hebel (datengetrieben aus K1): Wasserlinien-Korrektur im Sampling-SSOT.**
`heightNearest` (worldfield.ts) gibt unterhalb der sichtbaren Oberfläche jetzt die
Wasserlinie zurück: `h < WATER_PLANE_Y (0.02) → WATER_PLANE_Y`. Die opake Wasser-Plane
(y=0.02, jetzt über die SSOT-Konstante `WATER_PLANE_Y` positioniert — bitgleich zum
vorher inline gesetzten Wert) verdeckt den Seegrund; das Sampling bindet damit an die
GERENDERTE Oberfläche. Das ist dasselbe Muster, das details.ts consumer-seitig schon
zweimal nutzt (Schilf −0.06 „Wasserlinie", Wisps/Glühwürmchen `max(0.02, …)`) — als
SSOT-Zug means die consumer-seitigen Clamps werden no-ops (bitgleich).

**Konsumenten-Audit (alle bitgleich oder ≤ 2 cm Fix-Klasse):**
- Wisps/Glühwürmchen (details.ts `max(0.02, heightNearest)`): bitgleich (Clamp no-op).
- Schilf (Konstante −0.06): bitgleich.
- Nebel-Band (nebel-senken, lights.ts): samples NUR Spielerposition (nie Wasser) → bitgleich.
- Hero/Kamera/Bosse/Truhen/Props/Detail-Sprites: placeProps/Anker-Garantie begehbar →
  nur Ufer-Senkenzellen (h ∈ [0, 0.02)) stehen ≤ 2 cm höher — AUF der sichtbaren
  Fläche statt darunter (gleiche Bug-Klasse, fix).
- Kartenrand-Barriere groundContact (worldfield, eigene Datei): an Kanten-Wasser
  wandert der Wandfuß an die Wasserlinie; der versenkte Anteil war von der opaken
  Plane verdeckt — visuell neutral, Fuß-AO-Band wandert dort leicht.
- buildHeightTexture (Wasser-Tiefe im Shader) und Terrain-Mesh lesen `c.heights`
  direkt → bitgleich.

**Erhalt-Nachweis:** propsGltf.ts/post.ts UNANGETASTET (git diff leer), uPilzLights-
Kontrakt unberührt (lights.ts nicht angefasst), pilzSourceGate bitgleich.

**Nachher-Messung (ein Lauf, `bodenhoehe-probe-nachher.json`, Renderer Mesa Intel
RPL-S — gültig):**
- Raster 16×16: **absDivMax = 0.000** (vorher 1.524) — heightNearest ≡ gerenderte
  Oberfläche feldweit; alle 46 Wasser-Rasterpunkte exakt an der Wasserlinie.
- K6-Anker (7.222, 18.175): div 0.0002 m (bitgleich, Land-Punkt) — < 2,5 m Tor.
- 279 Pilz-Positionen (Basis + gebunden): max |div| 0.043 m (vorher 0.043 — bitgleich).
- Verdict: systematischeDivergenz = false.

**Closeup-Diagnose am echten Entry (K4-Vorarbeit, same run):** `setLookAt
("moor-leuchtpilz")` + Closeup zeigt die Pilz-Quelle sichtbar — **9222 Türkis-Pixel
im 480×480-Zentrum (4.0 %)**, Gegenprobe zu k6-pilz-anker-diag10 (0 Szene-Pixel).
Der gebundene/budget-gewählte Leuchtpilz rendert hell und lesbar (pilzSourceGate +
Quelle). Achtung Befund für die Doku: die Look-at-Auflösung läuft über
`sim.playerX/playerZ` (main.ts, fremd) — `sight.setPose` ändert das Ziel NICHT; das
K6-Anker-Exemplar (7.2221, 18.1748) ist gerendert (17 Instanzen, nearest dist 0),
wurde vom AD-Closeup der Vorgänger-Lane aber nie angezielt (Resolver-Detour).

Gates: tsc rc=0, Suite 4905/4905 (481 Dateien) grün, `npm run build` rc=0.

## K3 — Tests (#25873)

`tests/render3d-bodenhoehe-heightnearest.test.ts` (Commit `9ff61657`, 7 Tests grün,
tsc rc=0). Keine Drehregler — der K2-Vertrag wird fest gepinnt:

1. **Wasserlinien-Vertrag:** `heightNearest` fällt nie unter `WATER_PLANE_Y`
   (Raster 129×129 über die ganze Feldfläche); Wasser-Punkte aus dem K1-Vorher-Beleg
   (Seegrund bis −1.5235) liegen jetzt exakt auf der Wasserlinie; der Seegrund im
   Höhenraster selbst bleibt unverändert (nur das SAMPLING clamped).
2. **heightNearest ≡ Raycast-Höhe des Terrain-Meshes** (echte WorldField-Geometrie):
   Grid-Punkte exakt, fraktionale Punkte im Nearest-Rundungs-Band (K1: max 0.215 m,
   Test-Toleranz 0.25 m); Wasser-Punkte: erster Raycast-Treffer von oben
   (inkl. Wasser-Plane) == Wasserlinie == heightNearest.
3. **Regressions-Pin K6-Anker** (7.222, 18.175) = 0.282 m, bitgleich zum Raster
   (Land-Punkt — K6-„≥ 2,5 m" war widerlegt, div 0.0002 m).
4. **Consumer-Bitgleichheit:** details.ts-Clamps (`max(0.02, ·)` Wisps/Glühwürmchen)
   werden No-ops; Wasser-Mesh-Position = `WATER_PLANE_Y` (SSOT-Verkabelung).

## K4 — Nachher + AD (#25874)

**Nachher-Belege** (bereits aus dem K2-Lauf, `~/games/.evidence/
m11-render3d-bodenhoehe-heightnearest/`):
- `bodenhoehe-probe-nachher.json` — Renderer `ANGLE (Intel, Mesa Intel(R) Graphics
  (RPL-S), OpenGL ES 3.2)` (gültig, nicht SwiftShader): Raster-Divergenz feldweit
  0.000, K6-Anker 0.0002 m, Verdict `systematischeDivergenz = false`.
- `closeup-k6-nachher.png` / `game-k6-nachher.png` — Closeup am echten Entry:
  9222 Türkis-Pixel im 480×480-Zentrum (4.0 %).
- Kopien für die Review: `shots/abnahme/m11-bodenhoehe-closeup-k6-anker.png`,
  `shots/abnahme/m11-bodenhoehe-game-k6-anker.png` (+ `_vs_target.png` Side-by-sides).

**Messzahlen vs ZIELBILD (scene-vs-target.mjs):** game-Nahaufnahme warm 3.8 %
(Ziel 4.6 %) — Laternenpool korrekt; closeup-Weit-Topdown Luma 102 vs 65 (zu hell,
Mood-Lane-Sache, nicht Boden-Höhe); teal im Weit-Shot überwiegend Teichflächen.

**AD-Abnahme (art-director-Kontrolleur): PASS.** Lane-Kriterium „Leuchtpilze als
Effekt-Lichter erkennbar" im Game-Shot erfüllt (Note 4): klar lesbarer Glühpilz
(Cluster p1, cyan-Hut + türkiser Boden-Falloff = Glow MIT Quelle), warmer
Laternenpool mit sichtbarer Quelle. Gegenprobe zur Vorgänger-Lane
(k6-pilz-closeup, Note 1: „Glow ohne Quelle", uniforme dunkle Fläche): im
Game-Shot behoben. Gesamtbild-Stimmung (Closeup-Weit-Topdown Note 2, taghell)
ist bewusst nicht Gegenstand dieser Lane (Boden-Höhe).

**AD-Must-fixes (nicht blockierend, FREMDE Claims — als Bedarf gemeldet):**
1. Closeup-Beleg neu rendern: Look-at-Resolver läuft über `sim.playerX`
   (main.ts, fremd) — Kamera-Distanz reduzieren, damit der gebundene Pilz am
   Glow-Kern ≥ 10 % Bildhöhe erreicht. Belegqualität, kein Code-Hebel dieser Lane.
2. Distanz-Glow: Fern-Glints (2-px-Cyan ohne erkennbare Basis, Cluster p3)
   brauchen Minimum-Billboard-Größe/Bodenscheibe ab Distanz — Glow-/Pilz-Licht-
   Logik der Vorgänger-Lane (propsGltf.ts/post.ts bleiben unangetastet, Erhalt
   respektiert). Eingetragen in `.dispatch/requests.md`.

**Ehrliche Einschränkung (Sichtprüfung 2× nearest):** im Weit-Topdown-Closeup
ist eine einzelne Pilz-Quelle auf dieser Kamerahöhe nicht eindeutig dem Glow
zuordenbar (Türkis-Pixel stammen teils aus Teichflächen); der Game-Nah-Shot zeigt
die Pilz-Glows als erkennbare kleine Effekt-Lichter am rechten Rand. Die
Source-Erkennbarkeit im Closeup war Gegenstand der diag10/diag12-Klärung der
Vorgänger-Lane (Ziel-Mismatch des Look-at-Resolvers, siehe K2-Befund).

## Erhalt-Pflichten

- src/render3d/propsGltf.ts und src/render3d/post.ts UNANGETASTET (fremd;
  pilzSourceGate bitgleich lassen), uPilzLights-Kontrakt.
- Worldfield/Fels-Änderungen von fels-wiring-rest und kulisse-fix-sued nicht zurückdrehen.
- Flaky: hazard-tex-cap / worldgen-terrain-Tests unter Volllast isoliert laufen lassen.

## Offene Punkte

- Closeup-Belegqualität: Look-at-Resolver (`sim.playerX`, main.ts, fremd) — ein
  echter Nah-Closeup am gebundenen Pilz wäre der stärkere AD-Beleg; Shot-Kamera
  dort anpassen (kein Code-Hebel dieser Lane).
- Fern-Glints ohne erkennbare Pilz-Basis (AD-Befund, 2-px-Cyan): Minimum-Sprite/
  Bodenscheibe ab Distanz — Glow-/Pilz-Licht-Logik der Vorgänger-Lane, Bedarf in
  `.dispatch/requests.md` gemeldet. propsGltf.ts/post.ts bleiben unangetastet.
- K6-„≥ 2,5 m"-Ursprung: war keine echte Höhen-Divergenz (K1: 0.0002 m), sondern
  das Anhebe-Experiment der Vorgänger-Diagnose ohne unabhängige Oberflächenmessung
  (+ Look-at-Ziel-Mismatch). In der K6-Kette (pilz-glow-quelle / propsgltf-anker-
  jitter) zur Kenntnis gegeben (Teamchat).
