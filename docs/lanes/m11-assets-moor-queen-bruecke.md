# Lane m11-assets-moor-queen-bruecke — moor_queen: v1-Brücke (×2 nearest) → Forge-Atlas

Stand: 2026-12-02. Branch `m11-assets-moor-queen-bruecke`, Worktree
`/home/ai/games/lf-lanes/m11-assets-moor-queen-bruecke`.
Belege: `~/games/.evidence/m11-assets-moor-queen-bruecke/`. Board: #36298–#36301.

## Auftrag (belegt)

`src/render3d/bosses.ts:11-13` führt moor_queen als **v1-Silhouette, ganzzahlig ×2
nearest** (`V1_UPSCALE = 2`, `V1_SRC_SIZE.moor_queen = 56`) gegen die 3 Forge-Bosse
mit Zelle 128 px. Bei der Geräte-/Native-Stufe 2560×1600 entsteht dadurch ein
nicht-ganzzahliger Anzeige-Faktor (2,55–3,19× laut `bosses.ts:63-67`). Der Austausch
ist ausdrücklich nur über `bridge.json` + Atlas-Datei vorgesehen (kein Code-Edit).

Neuer Hebel seit 2026-12-01: die Schmiede kennt `move: "hop"` (rig-freier Körper +
Hop/Squash-Loop für Bodentiere wie Kröte/Slime — `assetforge.py --help`). Damit ist
die frühere B1-Blockade (Biped-Rig stellt die Kröte auf; Vierbeiner `NOT_ANIMATED`)
umgehbar, ohne neues Asset-System/Shader.

## K0 — Ist-Beleg (Karte #36298) — DONE

Probe: `scripts/m11-moor-queen-bruecke-probe.mjs --label before`
(echter Game-Entry `src/render3d/index.html?sim=bind&probe=1`, Boss-Slot 0 via
`__lf3d.bosses.spawn(0)`, Bildhöhe aus `__lf3d.kamera.figures()`).

| Viewport | Pfad/Flags | quadHpx | Faktor vs. Zelle 112 | Faktor vs. Quelltexel 56 | heightM | dist |
|---|---|---|---|---|---|---|
| 1280×720 | `?sim=bind&res=host&probe=1` (Default-Auslieferung 720p) | 114,3 px | 1,021× | **2,041×** | 2,5 | 25,53 m |
| 2560×1600 | `?sim=bind&res=native&probe=1` (Geräte-Stufe) | 253,8 px | 2,266× | **4,532×** | 2,5 | 25,43 m |

- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — iGPU,
  kein SwiftShader. 0 JS-Fehler (beide Läufe + Visual-Pass).
- **Der Faktor vs. Zelle ist bei der Brücke irreführend** (112 = 2×56): erst der
  Quelltexel (56 px) zeigt die ×2-Brücke — 2,04× bei 720p, 4,53× bei 1600p, beides
  nicht-ganzzahlig. Ziel-Forge (128er-Zelle): Faktor vs. Zelle 0,89× bzw. 1,98×.
- Belege: `before.json`, `before-1280x720.png`, `before-2560x1600.png`,
  `before-visual-moor_queen-1280x720.png`, `before-visual-moor_queen-2560x1600.png`,
  Vergleichsbasis `before-kontakt.png` (Crop 4×/2× nearest).
- Hinweis: `pixelBBox` im JSON ist nur eine grobe Gegenprobe (Scan um den
  Fußpunkt; helle Boden-/Lichtpixel können die Box aufblähen) — Gate ist die
  NDC-Projektion aus `figures()`.

## Offene Punkte

1. `FORGE_JOBS` in `src/render3d/bosses.ts` (fremd-claimed: m11-render3d-boss-kopf-r2)
   enthält den neuen moor_queen-Job noch nicht → `validateManifest` meldet für das
   forge-Manifest das Registry-Feld; Laufzeit (`loadBossTextures`) liest boss.json und
   ist davon unabhängig. Folge: Job-ID nach dem Merge der kopf-Lane in FORGE_JOBS
   registrieren (Zeile in `.dispatch/requests.md`).
2. Fremd-Pins, die den alten Ist-Stand pinnen (`tests/boss-bridge.test.ts` Byte-Summe,
   `tests/render3d-boss-atlas-cell.test.ts` moor_queen cellPx 112), werden in K2
   minimal auf den neuen Vertrag gezogen und im Commit begründet.
