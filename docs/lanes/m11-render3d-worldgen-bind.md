# Lane m11-render3d-worldgen-bind — Proto-Terrain an echten Worldgen-Generator binden

Ziel: `src/render3d/terrain.ts` (TerrainRing + terrainHeight) als Höhen-/Wasser-Quelle
an die v2-Worldgen-Module (`src/worldgen/terrain.ts`, `src/worldgen/water.ts`) anbinden,
damit Proto-Welt == Spiel-Welt. Area: nur `src/render3d/terrain.ts`, Probe-Script,
Test, diese Doku. `src/worldgen/*` und `src/render3d/main.ts` werden nur GELESEN.

Board: Karten #16784–#16788 (reservierter Block).

## K1 — Differenz: internes HEIGHT_GRID (render3d/terrain.ts) vs. src/worldgen/terrain.ts

Stand vor der Änderung (Commit ac37039e, nur gelesen):

| Aspekt | render3d/terrain.ts (Ist) | src/worldgen/terrain.ts (Ziel) |
|---|---|---|
| Raster | 33×33 Höhen je Chunk, 1 m (HEIGHT_GRID = 33) | identisch: GRID = CHUNK_SIZE + 1 = 33, HEIGHT_STEP_M = 1 |
| Chunk-Schnitt | 32×32 m, Ursprung `cx*32`, Ring 3×3 um Spieler (`Math.round(center/32)`) | identisch: `chunkOriginX(cx) = cx*32`; WorldField nutzt 3×3 Chunks (worldfield.ts FIELD_CHUNKS = 3) |
| Sampling | Weltkoordinaten → nahtlose Nähte | identisch (Welthöhe `terrainHeight(x, y, seed)`), Nähte per Konstruktion |
| Höhenquelle | EIGENE Value-Noise-Kopie (`hash2`/`valueNoise`, 2 Oktaven), Seed **4242** (`TERRAIN_SEED`) | `fbm` aus src/worldgen/noise.ts (eigener Hash), Seed als **Parameter**; WorldField/Proto-Welt nutzt **1234** (worldfield.ts SEED) |
| Höhenband | ca. −0,44 … +0,44 m (Wellen um 0) | begehbar 0 … +0,5 m (`WAVE_AMPLITUDE_M`), Wasser bis **−1,6 m**, Fels-Plateau **+2,6 m** (`CLIFF_TOP_M`) |
| Wasser-Level | KEINS — Terrain hat gar kein Wasser, nur Wellen um y≈0 | `WATER_LEVEL_M = 0`, Moor-Wasser-Carve mit smoothstep-Ufer (≈10 % Wasser, Sweep-Belege in worldgen-Lane-Doku) |
| Zell-Maske | KEINE — keine Begehbarkeit | 32×32 Zellklassen je Chunk: WALKABLE/ROCK/WATER/CLIFF (`classifyCell`, aus Höhen abgeleitet) |
| Wasser-Maske/Ufer | KEINE | `computeWaterMask` (src/worldgen/water.ts): water/walkable/waterBlend (Ufer-Band 0,5 m), shoreDistance (Chamfer) |
| Material | MeshToonMaterial, PAL-Moor-Textur (128 px = 4 m) | n/a (Generator ist render-frei) |

**Befund (Kern des Problems):** Die echte 3D-Welt in main.ts rendert über `WorldField`
(worldfield.ts), das bereits `generateChunks(..., SEED=1234)` aus src/worldgen nutzt.
ABER: `render3d/terrain.ts.terrainHeight(x, z)` wird von `src/render3d/props.ts:128`
für die Requisiten-Platzierung gesampelt und `TerrainRing` baut seine Chunks daraus —
beide mit dem Fake-Noise (Seed 4242, kein Wasser, kein Fels). Requisiten stehen daher
auf Höhen, die NICHT zum sichtbaren Terrain gehören, und TerrainRing wäre als
Ring-Quelle nicht die echte Karte. Fix (K2/K3): terrainHeight delegiert an
`worldgen/terrain.ts.terrainHeight` mit Seed **1234** (= WorldField, Proto == Spiel),
TerrainRing bekommt Maske + Wasser-Maske aus demselben Generator.

Chunk-Schnitt-Fazit: Raster, Chunkgröße, Ursprungs-Konvention und Weltraum-Sampling
sind identisch — die Anbindung ist ein reiner Quelltausch, keine Geometrie-Anpassung.
API bleibt stabil: `CHUNK_SIZE`, `HEIGHT_GRID`, `terrainHeight(x, z)` (2-Arg-Signatur
bleibt, props.ts ruft so auf), `TerrainRing`.

## K2 — TerrainRing auf worldgen-Module umgebunden

- `terrainHeight(x, z)` → `worldgenTerrainHeight(x, z, WORLD_SEED=1234)` (bitgleich zur
  Spiel-Welt, gleicher Seed wie worldfield.ts).
- `TerrainRing.buildChunk` erzeugt Chunk-Daten (33×33 Höhen + 32×32 Maske) über
  `generateChunk(cx, cz, WORLD_SEED)`; Mesh-Vertices sampling weiterhin
  `terrainHeight` (analytische Normalen unverändert, Nähte identisch).
- Export-API unverändert: `CHUNK_SIZE`, `HEIGHT_GRID`, `terrainHeight`, `TerrainRing`.
- main.ts nicht angefasst (nutzt WorldField; props.ts erbt die Korrektur über
  terrainHeight).

## K3 — Wasser-Maske in TerrainRing

- Pro Ring-Update wird `computeWaterMaskForChunks(minCx, minCy, 3, 3, WORLD_SEED)`
  berechnet (Zellmittelpunkt-Sampling in Weltkoordinaten → chunkgrenzen-konsistent).
- Wasserzellen bleiben BITGLEICH zur Generator-Höhe (Carve −1,6 m kommt aus dem
  Generator selbst) — keine Doppel-Carve; eine Wasserfläche (Plane auf
  `WATER_LEVEL_M + 0,02`) liegt nur dort über dem Terrain, wo die Generator-Höhe
  unter der Wasserlinie liegt; das Ufer-Band (waterBlend, 0,5 m) bleibt in der
  Höhenfunktion unangetastet (Generator-Smoothstep).
- Begehbarkeit durchgereicht: `TerrainRing.cellAt(x, z)` (CellClass aus der
  Chunk-Maske) und `walkableAt(x, z)` (`=== CELL_WALKABLE`, d. h. Wasser/Fels/
  Klippen sind blockiert).

## K4 — Test

`tests/render3d-worldgen-bind.test.ts`:
- Bitgleichheit: TerrainRing-Vertex-Höhen == `generateChunk().heights`; exportierte
  `terrainHeight` == worldgen-Generator (gleicher Seed → bitidentisch).
- Wasser/Ufer: Maske markiert Wasserzellen korrekt (Höhe < WATER_LEVEL), walkable =
  Komplement, Ufer-Band (waterBlend ∈ (0,1)) nur am Rand.
- API: CHUNK_SIZE=32, HEIGHT_GRID=33, 2-Arg-terrainHeight vorhanden.

## K5 — Probe + Belege

- `scripts/m11-render3d-worldgen-probe.mjs`: Headless-Render 3×3 Chunks (TerrainRing),
  Screenshots + JSON (Höhen/Wasser-Statistik, Renderer-String) → `~/games/.evidence/m11-render3d-worldgen-bind/`.
- Transport: Vite-Dev-Server im Middleware-Modus + Inline-Probe-Modul (importiert
  `/src/render3d/terrain.ts` direkt) — kein eigener Build-Entry, main.ts unangetastet.
- Screenshots synchron via `renderOnce()` + `canvas.toDataURL` (page.screenshot lieferte
  einen veralteten Compositor-Frame — 2 Probe-Iterationen, dann so gelöst).
- Beleg `probe.json` (Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  — gültig, kein SwiftShader):
  - Bitgleichheit in-page: 2000 Stichproben `terrainHeight(x,z)` vs.
    `worldgen.terrainHeight(x,z,1234)` → **0 Abweichungen**.
  - Wasser (96×96 Zellen): **2652 Wasserzellen**, 6564 begehbar, 7420 Zellen im
    Ufer-Blend-Band (waterBlend ∈ (0,1)), **323 Uferzellen** (shoreDistance = 0).
  - Höhenraster 5 m (20×20) in `probe.json` → `~/games/.evidence/m11-render3d-worldgen-bind/`.
- Abnahme-Bild (git): `shots/abnahme/m11-render3d-worldgen-bind-overview.png`.
- art-director-Urteil (#16788): **4/5 PASS** — „Wasser plan, Uferkontur organisch, Land/Wasser
  lesbar, keine Renderfehler/Löcher/Chunk-Versätze". Nachbesserungen VOR Auslieferung
  (nicht Teil dieser Lane, offene Punkte): Ufer-Blend sichtbar machen (heller
  Flachwassersaum), Wasser ≥ 2 Tonstufen, rechtwinklige NW-Kante des oberen Sees
  verrauschen, Gras-Kachelraster brechen. Klärung zum „Spike" oben rechts im Overview:
  das ist das Fels-Plateau (CLIFF_TOP_M = 2,6 m) an der Feld-Ecke — Kulisse, kein Artefakt.

## Ergebnisse / offene Punkte

- K1–K4 done (Commits 2aeed434 / 0957ec8b / ece35fc9 / bef6e347): Proto-Terrain ist
  bitgleich mit dem worldgen-Generator (Test + in-page-Beleg), Wasser-/Ufer-Maske
  aus `computeWaterMaskForChunks`, Begehbarkeit über `cellAt`/`walkableAt` durchgereicht.
- Reviewer-Hinweis (nicht blockierend, für spätere Verdrahtung): `updateWater` ist
  pro `update()` gecacht (waterBuiltAt); bei Frame-Loop-Anbindung zusätzlich Hebel:
  `computeWaterMaskForChunks` berechnet shoreDistance/waterBlend mit, obwohl nur
  `water` gelesen wird.
- WORLD_SEED = 1234 ist ein zweites Literal neben worldfield.ts SEED (Kommentar-Verweis);
  eine gemeinsame Quelle wäre schöner, gehört aber in eine Fremd-Datei → nicht im Claim.
- art-director: (siehe oben, wird nach Urteil ergänzt)
