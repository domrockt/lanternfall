# Lane m11-world-prep — Vorbereitung M11-assets / M11-world

Stand: 2026-11-28 · Worktree `/home/ai/games/lf-lanes/m11-world-prep` (Branch `m11-world-prep`)
Auftrag: Prozeduraler Gelände-Generator-Prototyp + 2 Requisiten-Set-Rezepte. **Kein** Renderer-Umbau,
**keine** Szene-Integration (das ist M11-world nach Dom-Sicht). Board-Karten #14689–#14692.

## K1 — Gelände-Generator `src/worldgen/` (#14689, commit `M6-m11-world-prep: #14689`)

**EIN Generator, ZWEI Ausgaben** (Leitfaden §5.1/§7.1): Höhen-Buffer fürs Mesh + 2D-Maske als spätere Sim-Quelle.

- `src/worldgen/noise.ts` — deterministischer 2D-Value-Noise + fBm, reine Funktionen von (x, y, seed).
- `src/worldgen/terrain.ts` — Generator:
  - Chunk **32×32 m**, Höhenraster **1 m** (`GRID = 33`), `generateChunk(cx, cy, seed)` → `{ heights: Float32Array(33×33), mask: Uint8Array(32×32) }`.
  - Sanfte begehbare Wellen: `groundWave` = fBm über ~24 m × **0,5 m** (Peak-to-Peak, Boden [0, 0.5] m über Null).
  - Klippen/Senken/Wasser nur als Rand/Hindernis: Moor-Wasser-Carve (Senke bis −1,6 m) und Fels-Plateaus (+2,6 m, s²-Kante).
  - Maske wird **aus den Höhen abgeleitet** → konsistent per Konstruktion:
    `avg < 0 → CELL_WATER`; `max−min > 0.75 → CELL_CLIFF`; `Lift > 1.2 → CELL_ROCK`; sonst `CELL_WALKABLE`.
    `cellIsBlocked(cls) = cls !== CELL_WALKABLE` (Wasser/Klippe/Fels = blockiert).
  - Chunkgrenzen nahtlos (Sampling in Weltkoordinaten, getestet); kein three/phaser-Import.
- Carve-Schwellen (ein Sweep, dann festgelegt; Kein-Hand-Tuning): `WATER_LAKE_LEVEL 0.3`, `SHORE 0.12`, `ROCK_START 0.64`, `ROCK_WIDTH 0.04`.
- **Verteilung über 4 Seeds × 8×8 Chunks** (Beleg `~/tmp/m11-world-prep/dist-result.txt`):
  **71,4 % begehbar / 17,9 % Fels / 7,8 % Wasser / 2,8 % Klippe**.
- Tests `src/worldgen/terrain.test.ts` (9, grün): Seed-Roundtrip **bitidentisch** (Höhen + Maske), 3×3-Feld deterministisch,
  anderer Seed → anderes Feld, nahtlose Chunkgrenzen, Maske konsistent zur Höhe (Wasser unter Wasserlinie, Klippe = steiler Sprung,
  begehbar = über Wasserlinie, ohne Sprung, ohne Fels-Lift, Wellen ≤ 0,5 m), Verteilungssanity.

## K2 — Requisiten-Sets `assets/world/` (#14690, commit `M6-m11-world-prep: #14690`)

- `assets/world/prop-set.ts` — Rezept-Typen + Regeln als Konstanten: `MAX_PROP_TRIANGLES 1500` (Bäume 3000),
  `SHADOW_HEIGHT_M 0.7` (daraus wirft nur wer höher ist Schatten), `TEXEL_DENSITY 32` (fix, Leitfaden §6.1).
- `assets/world/moor-set.ts` — Moor: Stein (180 Δ, 0,9 m, 14/Chunk), Giftpilz (120 Δ, 0,35 m, kein Schatten, 22/Chunk), Busch (260 Δ, 1,1 m, 10/Chunk).
- `assets/world/ruins-set.ts` — Ruinen: Mauerstück (420 Δ, 1,8 m, 6/Chunk), Zaun (200 Δ, 1,0 m, 12/Chunk), Grabstein (150 Δ, 0,8 m, 9/Chunk).
- Je Typ: Dreiecksbudget, Schatten-Regel (getestet: `castsShadow === heightM > 0.7`), Dichte pro Chunk, Mindestabstand,
  Scale/Rot-Jitter, **Schmiede-Entwurf** (Primitive-Teile + Notizen) — Modellbau = spätere Karte (M11-assets).
- `src/worldgen/props.ts` — deterministische Platzierung: jittertes Gitter je Typ
  (Zellgröße = max(minSpacing, √(1024/Dichte)), Jitter ∈ [0.3, 0.7]·Zellgröße → Mindestabstand konstruktiv),
  **nur begehbare Maske-Zellen**, Instanzen auf blockierten Zellen entfallen.
- Tests `src/worldgen/props.test.ts` (8, grün): identischer Seed → identische Liste, nur begehbar, Mindestabstand,
  Dichte trifft Rezept grob (30–180 %), Chunk-Summe = Feld, anderer Seed → andere Platzierung.

## K3 — Headless-iGPU-Preview (#14691)

- `src/worldgen/preview/preview.html` + `preview.ts` — rohes **WebGL2** (keine neue Abhängigkeit, kein three):
  3×3 Chunks (Seed 1234) als Höhen-Mesh + Wasserlinie + beide Requisiten-Sets als instanzierte Platzhalter-Quader,
  Toon-Licht 3 Stufen, Distanznebel, 640×360 ganzzahlig ×2 nearest, Farben aus `src/palette.ts`.
- `src/worldgen/preview/shoot.mjs` — startet Vite-Dev-Server + Headless-Chrome mit `--use-angle=gles-egl`,
  verweigert SwiftShader/llvmpipe hart, schreibt Shots + Renderer-String.
- **Renderer-String (Pflicht): `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`** — kein SwiftShader.
- Belege: `~/games/.evidence/m11-world-prep/worldgen-{overview,close,shore}.png` + `worldgen-preview-evidence.json`
  (Renderer, Seed, 3×3 Chunks, Instanz- und Dreieckzahlen, 0 JS-Fehler).
- Abnahme-Shots (git): `shots/abnahme/worldgen-{overview,close,shore}.png`.
- **art-director-Ersteinschätzung: NOTE 3** (Prototyp-Maßstab, für Vorbereitung ok — kein finales Asset vorgelegt):
  - ok: Requisiten-Verteilung (organisch, keine Raster-Wiederholung), Wasser-Kante/Uferbogen lesbar, Chunk-/Seed-Layout,
    Palette-Grundstimmung (sumpfiges Grün-Blau), Headless-Belegführung mit gültigem Renderer-String.
  - nachbessern (für M11-world): ① Toon-Licht in 3 **harten** Stufen + Nearest/Pixel-Ästhetik (Bandringing im Grün),
    ② Höhenunterschiede lesbar machen (Schatten/AO/Kantenkontur) + Uferübergang statt hartem Farbschnitt,
    ③ erste echte Billboards aus der Schmiede (Stein, Pilz, Busch) auf genau diesem Terrain aus Spielersicht.
  - klein: Pilz-Platzhalter wirkt wie Dekal (flache Platte) statt Objekt — für Proto akzeptiert.

## K4 — Schnittstellen-Zettel: wie m11-proto-spike den Generator konsumieren wird

```ts
import { generateChunk, generateChunks, cellIsBlocked, CELL_WALKABLE } from "src/worldgen/terrain";
import { placeProps } from "src/worldgen/props";
import { MOOR_SET, RUINS_SET } from "assets/world";

// 1) Chunk erzeugen (Determinismus: Seed → identische Höhen/Maske):
const chunk = generateChunk(cx, cy, seed);          // heights: 33×33 Float32 (1-m-Raster), mask: 32×32 Uint8

// 2) Mesh-Seite (Renderer): heights als Vertex-Grid, Zellklasse → Farbe/Splat.
//    Höhen sind Welthöhen in Metern; Wasserlinie = 0 m (Konstante WATER_LEVEL_M).

// 3) Sim-Seite (Leitfaden §5.1): die Maske IST die Bewegungsquelle:
const blocked = cellIsBlocked(chunk.mask[ly * 32 + lx]);   // Wasser/Klippe/Fels → blockiert

// 4) Requisiten pro Chunk aus Seed + Maske:
const instances = placeProps([chunk], seed, MOOR_SET);     // {typeId, x, y, scale, rotDeg}, nur begehbar
```

Offene Fragen (für M11-world / Rhea):
1. Biome: Soll das Biom (Moor vs. Ruinen) per Chunk-Koordinate/Noise gemischt werden oder per Zone? Rezepte sind neutral gehalten.
2. Maske-Auflösung für die Sim: 1 Zelle = 1 m ist grob für Kollisionen (Gegner 0,5 m) — reicht das oder braucht die Sim
   eine Feinraster-Interpretation der Klippen (z. B. begehbar mit Höhenbonus)?
3. Rock-Anteil 17,9 % ist hoch (Sweep-Ziel war ~10 %) — für den Prototyp ok, M11-world sollte das nochmal mit Dom-Sicht bewerten.
4. `src/worldgen` liegt außerhalb `src/sim` (Vorbereitungs-Lane); beim M11-split-Zug ggf. nach `src/sim/worldgen` verschieben —
   Importregel „sim importiert nie three/phaser" ist jetzt schon erfüllt.
5. Preview-Tools liegen in `src/worldgen/preview/` (Datei-Claims): für M11-world zu `scripts/` migrieren oder dort belassen?
