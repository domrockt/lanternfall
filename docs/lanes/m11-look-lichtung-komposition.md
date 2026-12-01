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
