# Lane m11-worldgen-water-mask (Plan v2 W3-Vorbereitung, ohne src/render3d)

Ziel: Wasser-Maske als eigene deterministische Ausgabe der Weltgenerierung.
`src/worldgen/water.ts` (NEU) leitet aus dem Höhenfeld eine Wasser-/begehbar-Maske
plus Ufer-Distanz ab — Anbindungspunkt für W2/W3 (Wasser-Splat, Nebel-Farben).
**Claim-Respekt:** `src/render3d/**` wird NICHT angefasst (Claim m11-proto-sight);
Höhenfeld-/Biome-Module (`src/worldgen/terrain.ts`, `noise.ts`, `props.ts`) nur LESEN.

## Karten

| Karte | Inhalt | Status |
|---|---|---|
| K1 (#16227) | Worldgen-Ist-Verhalten lesen + dokumentieren | doing → review |
| K2 (#16228) | `src/worldgen/water.ts` — `computeWaterMask(...)` | todo |
| K3 (#16229) | `tests/worldgen-water.test.ts` — Determinismus, Chunk-Grenzen, Ufer-Monotonie | todo |

---

## K1: Ist-Verhalten der Worldgen-Module (nur gelesen, nichts geändert)

### Höhenfeld (`src/worldgen/terrain.ts`)

- `CHUNK_SIZE = 32` m, Höhenraster `GRID = 33` (1 Höhenpunkt je Meter, geschlossenes
  Raster — Nachbar-Chunks teilen ihre Randpunkte → nahtlos über Chunkgrenzen).
- `terrainHeight(x, y, seed)` ist eine **reine Funktion** in Weltmetern:
  `h = (groundWave·(1−w) − 1.6·w)·(1−r) + 2.6·r` mit
  - `groundWave`: fbm (3 Oktaven, Skala 24 m, Seed `seed ^ 0x5f3a7c`) · `WAVE_AMPLITUDE_M = 0.5`
    → sanfte Wellen, begehbarer Boden in [0, 0.5] m.
  - `w = waterCarve`: fbm (2 Oktaven, Skala 96 m, `seed ^ 0x11d2b4`); Schwelle
    `WATER_LAKE_LEVEL = 0.3`, Breite `WATER_SHORE_WIDTH = 0.12`, smoothstep-01-Glättung.
    Moor-Wasser-Senken bis −1,6 m unter der Wasserlinie.
  - `r = rockCarve`: fbm (2 Oktaven, Skala 48 m, `seed ^ 0x7c4e19`); Schwelle
    `ROCK_NOISE_START = 0.64`, Breite `ROCK_NOISE_WIDTH = 0.04`, steile Kanten durch s².
    Fels-Plateau gewinnt über Wasser (Klippenblock auf `CLIFF_TOP_M = 2.6` m).
- `WATER_LEVEL_M = 0` (Wasserlinie): Zellen mit Eckhöhen-Mittel < 0 sind Wasser.

### Zellmaske (`generateChunk` → `classifyCell`)

32×32 Zellklassen je Chunk, abgeleitet aus den 4 Eckhöhen + Grundwelle an den Ecken:

1. Mittelhöhe < `WATER_LEVEL_M` → `CELL_WATER = 2`
2. Spread (max−min) > `CLIFF_CELL_DROP_M = 0.75` → `CELL_CLIFF = 3`
3. Eckhöhe − Grundwelle > `ROCK_LIFT_M = 1.2` (irgendwelche 4 Ecken) → `CELL_ROCK = 1`
4. sonst `CELL_WALKABLE = 0`

`cellIsBlocked(cell)` = alles außer `CELL_WALKABLE` (Wasser/Klippe/Fels blockiert).
Soll-Verteilung laut Doku: ~10 % Wasser, ~10 % Fels/Klippe (Carve-Schwellen per Sweep gewählt).

### Noise (`src/worldgen/noise.ts`)

- `hash2(ix, iy, seed)`: 32-Bit-Hash (Math.imul, xorshift-Finish) → [0, 1).
- `valueNoise` (bilineare smoothstep-Interpolation) + `fbm` (Oktaven ×2 Frequenz,
  ×0.5 Amplitude, Seed-Per-Oktave via `Math.imul(s, 0x85ebca6b) | 1`).
- Alles reine Funktionen von (x, y, seed) — kein Zustand → gleicher Seed + Weltposition
  ⇒ bitidentisch, auch über Chunkgrenzen (Sampling in Weltkoordinaten).

### Requisiten (`src/worldgen/props.ts`)

- `placePropsForChunk(chunk, seed, set)` → PropInstance-Liste; jittertes Gitter,
  Mindestabstand konstruktiv, Dichte-Caps (`PROP_DENSITY_CAP_FAKTOR = 1.5`,
  `MAX_PROPS_PER_CHUNK = 128`), Ausgabe stabil sortiert nach totaler Ordnung
  (`comparePropInstances`) ⇒ byte-identisch bei gleichem Seed.
- Wasser/Fels/Klippen-Zellen werden ausgeschlossen (`walkableAt`).

### Relevanz für K2 (Wasser-Maske)

- Bestehende Maske ist **pro Chunk** (32×32) und klassifiziert Zellen, kennt aber
  **keine Ufer-Distanz** — W2 (Wasser-Splat) und W3 (Nebel-Farben) brauchen aber
  einen glatten Übergang am Ufer.
- K2 leitet daher aus demselben Höhenfeld (`terrainHeight`, gleiche Schwellen
  `WATER_LEVEL_M`/`WATER_LAKE_LEVEL`) eine eigene deterministische Wasser-Maske
  plus Ufer-Distanz ab — kompatibel zur Zellmaske, aber kontinuierlich am Rand.
- Determinismus-Muster der Lane übernehmen: reine Funktionen, Sampling in Weltkoordinaten
  (kein Chunk-lokales Rauschen), Byte-Vergleich im Test (wie `terrain.test.ts`).
