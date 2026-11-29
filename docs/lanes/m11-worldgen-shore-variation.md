# Lane m11-worldgen-shore-variation

Scope: `src/worldgen/water.ts` (Wasser-/begehbar-Maske + Ufer-Distanz) — organischer,
variierte Uferlinien. Renderer-seitige Feinschrift (`src/render3d/water.ts`) gehört
zur Lane m11-render3d-water-glint und wird hier NICHT angefasst.

Hintergrund: Restlücke 2+3 aus `docs/lanes/m11-render3d-water-zielbild.md` —
Uferband im Nahbild flächig breit (~9–13 % Bildhöhe) statt schmaler, organischer
Rim (ZIELBILD 0,6–1,5 %); Rechteck-Notches aus achsen-orientierten Landkanten der
Terrain-/Wasser-Maske.

## K1 Befund + Baseline

**Wo die Achsen-Orientierung entsteht (Code-Beleg, `src/worldgen/water.ts`):**

1. **Zellen-Quantisierung der Uferlinie** (`computeWaterMask`, Schritt 1): die
   Wasser-Klassifikation ist ein harter Schwellwert am Zellmittelpunkt —
   `h < WATER_LEVEL_M` pro 1-m-Zelle. Jede Kante des so entstehenden Boundary ist
   damit achsen-orientiert (Treppen-Quantisierung auf das Zellraster); wo die
   Kontour des Höhenfelds nahezu achsen-parallel verläuft, entstehen lange gerade
   Segmente.
2. **Konstantes Uferband** (`SHORE_BAND_M = 0.5`, konstant): `waterBlend` glättet
   überall über dasselbe Band → keine niederfrequente Breiten-Variation des Ufers.
3. **Chamfer-Distanz auf demselben Raster** (`shoreDistanceField`): die
   Ufer-Distanz ist eine 3×3-Chamfer-Distanz auf dem quantisierten Boundary →
   Distanz-Bänder verlaufen als achsen-orientierte Oktagon-Ringe (liest sich im
   Nahbild als flächige, geradkantige Bänder).
4. **Rechteck-Notches**: 1 Zelle breite, achsen-orientierte Einschnitte des
   Boundary (Zelle mit gegenüberliegenden 4-Nachbarn der Gegenklasse) — im
   Nah-Render lesen sich diese als Rechteck-Notches im Uferband.

**Baseline (Vorher, 3 feste Seeds, 128×128-Zellen-Fenster, Uferband-Proxy
|shoreDistance| ≤ 1,5 m):** `~/games/.evidence/m11-worldgen-shore-variation/before-probe.json`
+ `before-seed<seed>.png` (außerhalb des Repos, Vera-Regel Belege nach ~/games/.evidence/).

| Seed | axisLongFrac (>8 Zellen) | maxRun (Zellen) | Notch-Zahl | Uferband-Frac |
|---|---|---|---|---|
| 11 | 0.1684 | 23 | 1 | 0.0828 |
| 2345 | 0.2716 | 29 | 0 | 0.0526 |
| 90210 | 0.2508 | 20 | 0 | 0.0680 |

Metrik-Skript: `scripts/m11-shore-var-probe.mjs` (headless via vite ssrLoadModule,
KEIN FPS-Skript → ohne flock; PNG 3× nearest + JSON je Seed).

**AK-Grenzen (vor der Nachher-Messung festgelegt):** axisLongFrac nachher ≤ 40 % je Seed;
Notch-Zahl nachher ≤ 20 % je Seed; Begehbarkeits-Diff ausschließlich |shoreDistance(alt)| ≤ 2,5 m;
Determinismus 2 Läufe bitgleich.
