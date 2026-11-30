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

(datengetrieben aus K1.)

## K3 — Tests (#25873)

## K4 — Nachher + AD (#25874)

## Erhalt-Pflichten

- src/render3d/propsGltf.ts und src/render3d/post.ts UNANGETASTET (fremd;
  pilzSourceGate bitgleich lassen), uPilzLights-Kontrakt.
- Worldfield/Fels-Änderungen von fels-wiring-rest und kulisse-fix-sued nicht zurückdrehen.
- Flaky: hazard-tex-cap / worldgen-terrain-Tests unter Volllast isoliert laufen lassen.

## Offene Punkte

- (keine bisher)
