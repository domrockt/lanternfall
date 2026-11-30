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

### Befund

(Nach dem Lauf — Frequenz/Verteilung der Divergenz.)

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
