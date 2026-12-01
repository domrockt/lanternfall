# Lane m11-render3d-aussenflaeche-tint

**Ziel (AD-Must-fix 5 aus m11-render3d-kartenrand-kulisse-w2, Dom 2026-11-30 13:58Z
„sollen eine Kulisse bauen"):** In der Overview-Pose ist die RECHTE Bildhälfte eine
große plane blaugraue Fläche (Außenboden/extent), und die West-Außenkante ist eine
plane blaue Gradient-Platte mit Gras-Silhouetten. Die Außenfläche soll als **Gelände**
lesen: 2–3 Tint-Stufen, Kamm-/Klippensilhouetten, dichtere Nebelbank.
**Unberührt:** Sim, Kamera-Sicherheits-Pin (CAM_SETUP.overview), Balance.
**Tabu (fremde Claims):** `src/render3d/post.ts`, `src/render3d/terrain.ts`,
`src/render3d/propsGltf.ts`, `GAME.md`.

## Messverfahren (VOR der Messung festgelegt, K1)

Probe: `scripts/m11-aussenflaeche-tint-probe.mjs --tag <vorher|nachher>`
- Render: `src/render3d/index.html?res=host&sim=bind`, 1280×720, Kamera
  `sight.setCamera("overview")` (CAM_SETUP.overview aus main.ts, unverändert).
  Renderer-String wird mitgeschrieben; SwiftShader/llvmpipe = ungültiger Beleg.
- Metriken **je Bildhälfte** (links x<640, rechts x≥640):
  - `flatShare` — Anteil der Pixel in der größten gleichfarbigen ±3-Luma-Band
    (Luma Rec.709, ganzzahlig quantisiert; max. Bandbelegung / Hälftenpixel).
  - `distinctColors` — distinkte 8-Bit-RGB-Farben, die **≥ 0,02 % der Hälfte**
    (= 92 px) belegen (strukturtragende Farben; Rohzahl `rawDistinct` zusätzlich).
  - `lumaStd` — Standardabweichung des Luma in der Hälfte.
  - `edgeDensity` — Sobel-Proxy: Anteil Innenpixel mit |Gx|+|Gy| > 24.

## Akzeptanzgrenzen (verbindlich, vor der Vorher-Messung fixiert)

Gate gegen das **Vorher-JSON derselben Probe**, rechte Bildhälfte:

| Gate | Kriterium |
|---|---|
| G1 | `flatShare(rechts)` ≤ 0,70 × Vorher (mind. −30 %) |
| G2 | `distinctColors(rechts)` ≥ 1,50 × Vorher (mind. +50 %) |
| G3 | `lumaStd(rechts)` ≥ 1,50 × Vorher (mind. +50 %) |
| G4 | `edgeDensity(rechts)` ≥ Vorher (Supporting, keine Regression) |
| G5 | linke Hälfte nicht schlechter: `flatShare(links)` ≤ 1,10 × Vorher |
| G6 | AD-Urteil gegen ZIELBILD ≥ 4/5 (art-director) |
| G7 | 0 JS-Fehler, Renderer ≠ SwiftShader, CAM_SETUP.overview + VOID_FLOOR_TINT unverändert |

Mess-Skript-Limit: max. 2 Edit-Iterationen nach dem ersten Lauf (Argus-Regel);
eine Wiederholung der Messung, dann verbindlich auswerten.

## K1 — Vorher-Beleg (Commit 1 der Lane)

Probe-Lauf `--tag vorher`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)` (kein SwiftShader), 0 JS-Fehler, 1280×720.

| Metrik | links (x<640) | rechts (x≥640) |
|---|---|---|
| `flatShare` | 0,2316 | **0,4135** |
| `distinctColors` (≥0,02 %) | 746 | **710** |
| `rawDistinct` | 20 967 | 14 762 |
| `lumaMean` | 43,88 | 37,75 |
| `lumaStd` | 21,77 | **17,19** |
| `edgeDensity` | 0,0414 | **0,0188** |

Befund deckt das AD-Muster: die rechte Hälfte hat den größten Anteil in einer
einzigen Luma-Band (41,4 %) und nur 44 % der Kantendichte der linken Hälfte —
die plane Außenfläche. Belege: `~/games/.evidence/m11-render3d-aussenflaeche-tint/vorher-overview.{png,json}`,
Abnahme-Bild `shots/abnahme/m11-aussenflaeche-tint-vorher-overview.png`.

**Daraus die konkreten Soll-Werte der Gates (rechte Hälfte):**
`flatShare ≤ 0,2895` · `distinctColors ≥ 1065` · `lumaStd ≥ 25,79` ·
`edgeDensity ≥ 0,0188`.

## K2 — Fix

(folgt)

## K3 — Test

(folgt)

## K4 — Nachher + AD

(folgt)

## K5 — Abschluss

(folgt)
