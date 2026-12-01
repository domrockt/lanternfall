# Lane m11-render3d-hit-evo-atlas — eigene Einschläge für die Evolutionswaffen

**Ziel:** Den in `docs/lanes/m11-render3d-hit-waffen-id.md` (Offene Punkte,
Punkt 2) belegten Rest schließen: der 8×8-Einschlag-Atlas ist mit **64/64
voll**; die 4 Evolutionswaffen (`phoenix`, `eternal_winter`, `thorn_storm`,
`wrath_pendulum`) und `lantern` fallen alle auf das Default-Tile 60
(`flail-einschlag`) zurück. Diese Lane gibt ihnen eigene Einschlag-Tiles und
erweitert den Atlas auf 8×10.

Arbeitsstand: Branch `m11-render3d-hit-evo-atlas`, Worktree
`/home/ai/games/lf-lanes/m11-render3d-hit-evo-atlas`.

---

## K0 VERIFY-FIRST — Ist-Atlas + Zielgeometrie (kein Probe-Edit)

### Ist-Atlas (Readback aus `src/render3d/fx.ts` + Dateisystem)

| Größe | Ist |
|---|---|
| Zellgröße | `FX_SPRITE_TILE_PX = 128` |
| Raster | `FX_SPRITE_ATLAS_TILES = 8` → 8×8, **1024×1024 px** |
| Belegte Slots | 59 gebundene Waffen-/Evo-Frames (`fxSpriteTiles()`) + 5 Basis-Einschläge (`fxHitImpactTiles()`) = **64/64** |
| Format | `THREE.CanvasTexture` (Canvas 2D → **RGBA8**), `generateMipmaps = false`, `magFilter = Nearest`, `minFilter = Linear`, `NoColorSpace` |
| VRAM | 1024·1024·4 B = 4 194 304 B = **4,0 MiB** (keine Mips im FX-Pfad) |
| ASTC/KTX2 | **nicht** im FX-Atlas (KTX2/ASTC gibt es nur für den Gegner-Atlas `public/v2/enemies/atlas-combined.ktx2`, `src/render3d/sprites.ts`). Der FX-Atlas ist immer RGBA8 → RGBA8 ist hier der Worst Case, nicht ASTC. |
| Dateien in `public/v2/fx/` | **83 PNG**, davon **9 Einschlag-Tiles** à 128×128 RGBA8 (5 Basis gebunden + `phoenix`, `eternal-winter`, `thorn-storm`, `wrath-pendulum` **vorhanden, aber ungebunden**; `lantern-einschlag` fehlt) |

Belegt per `ls public/v2/fx/*.png | wc -l` = 83, PNG-IHDR der 9
`*einschlag*`-Dateien = 128×128, depth 8, colorType 6 (RGBA8, non-interlaced).

### Tile-Tabelle (Zitat `src/render3d/fx.ts`, Ist)

```ts
export const FX_SPRITE_TILE_PX = 128;
export const FX_SPRITE_ATLAS_TILES = 8;
export const FX_SPRITE_ATLAS_PX = FX_SPRITE_TILE_PX * FX_SPRITE_ATLAS_TILES; // 1024
...
export const FX_HIT_IMPACT_BASES: readonly string[] = [
  "ember-einschlag", "flail-einschlag", "frost-einschlag",
  "thorn-einschlag", "storm-einschlag",
];
export const FX_HIT_IMPACT_DEFAULT_BASE = "flail-einschlag";
export function fxHitImpactTiles(): readonly FxSpriteTileRef[] {
  const base = fxSpriteTiles().length; // 59
  return FX_HIT_IMPACT_BASES.map((b, i) => ({ name: `${b}-f0`, tile: base + i }));
}
```

→ Tile **59 ember, 60 flail (Default), 61 frost, 62 thorn, 63 storm**.

### `SIM_WEAPON_ID`-Tabelle (Zitat `src/sim/events.ts`, Ist)

```ts
export const SIM_WEAPON_ID = {
  NONE: -1, ember: 1, flail: 2, frost: 3, thorn: 4, storm: 5, lantern: 6,
} as const;
export const SIM_WEAPON_ID_BY_ID = {
  ember: 1, flail: 2, frost: 3, thorn: 4, storm: 5, lantern: 6,
};
export function simWeaponIdOf(weaponId) { ... } // unbekannt → NONE
```

`phoenix`/`eternal_winter`/`thorn_storm`/`wrath_pendulum` fehlen → `NONE` →
Renderer-Default Tile 60. `lantern` hat eine ID (6), aber **kein**
Einschlag-Tile → ebenfalls Default 60 (siehe Tabelle in
`m11-render3d-hit-waffen-id.md`).

### Zielgeometrie (VOR dem Bake festgelegt)

**8 Spalten × 10 Zeilen = 80 Slots**, weiter 128-px-Zellen (kein Upscale,
kein Downscale der gebackenen Tiles), weiter RGBA8-Canvas ohne Mips.

| Rechnung | Wert |
|---|---|
| Neu: 1024 × 1280 px | 1 310 720 px |
| VRAM RGBA8 | 1 310 720 · 4 B = 5 242 880 B = **5,0 MiB** |
| Delta gegen Ist | **+1,0 MiB** (+25 %) |
| Reserve mit Mip-Kette (×4/3) | 6 991 573 B ≈ **6,7 MiB** → Delta **+2,7 MiB** |

**Entscheidung:** 8×10 ist sicher im Budget (`+1,0 MiB` RGBA8, `+2,7 MiB`
inkl. hypothetischer Mips — beides ≪ **+8 MB** Obergrenze). 16×8 (128 Slots,
8 MiB = +4 MiB) wäre ebenfalls im Budget, verschwendet aber 59 Slots; 8×10
nutzt 69/80 und lässt 11 Slots Reserve für spätere Evos (`thunder_seal`,
`soul_beacon`) bzw. weitere Formen. Spaltenzahl bleibt **8**, damit die
Tile-Indizes 0…63 unverändert bleiben (nur der Shader braucht zusätzlich die
Zeilen-/Höhenkonstante für `v`).

### Ziel-Mapping (K2)

| Waffe | Sim-ID | Tile | Atlas-Basis | Tint |
|---|---|---|---|---|
| ember | 1 | 59 | `ember-einschlag` | 18 flame |
| flail | 2 | 60 (Default) | `flail-einschlag` | `HIT_COLOR` (19) |
| frost | 3 | 61 | `frost-einschlag` | 9 paleMist |
| thorn | 4 | 62 | `thorn-einschlag` | 31 marshLight |
| storm | 5 | 63 | `storm-einschlag` | 11 boneLight |
| **lantern** | 6 | **64** | `lantern-einschlag` | 21 lantern |
| **phoenix** | **7** | **65** | `phoenix-einschlag` | 18 flame (heißer Kern 20 amber) |
| **wrath_pendulum** | **8** | **66** | `wrath-pendulum-einschlag` | 26 hotRed |
| **eternal_winter** | **9** | **67** | `eternal-winter-einschlag` | 9 paleMist |
| **thorn_storm** | **10** | **68** | `thorn-storm-einschlag` | 31 marshLight |
| unbekannt/fehlend | -1 | 60 | `flail-einschlag` | `HIT_COLOR` |

Stabile, nie wiederverwendete IDs: 7–10 sind neu und werden nicht neu belegt.
`thunder_seal`/`soul_beacon` bleiben bewusst außen vor (kein Einschlag-Artwork
vorhanden, nicht Teil des Briefings) → offener Punkt.

---

## K1 VORHER — Readback 4 Evos + lantern

Skript (Werkzeug, nicht im Repo): `~/tmp/m11-render3d-hit-evo-atlas/probe.mjs`,
Kopie von `scripts/m11-hit-waffen-id-probe.mjs` mit der Evos-Tabelle.
Entry: `dist/render3d/index.html?sim=bind&probe=1&res=host&combat=0`, Seed
90210, 120 feste `stepTick()`, HITs via `__lf3d.fx.ring.pushHit(..., id)` in
denselben Ring, den `FxLayer.update` drainiert; `spriteTile` aus
`__lf3d.weaponVfx.quads()` (kind 2), Pixel aus Canvas-Readback.

**Beleg:** `~/games/.evidence/m11-render3d-hit-evo-atlas/vorher.json`
(Readback-PNGs `hit-*`/`off-*`/`both-vorher.png` daneben);
Kontaktbogen `shots/abnahme/m11-hit-evo-atlas-kontakt-vorher.png`,
AD-Bild `shots/abnahme/m11-hit-evo-atlas-1280x720-vorher.png`.

| Waffe | Sim-ID | spriteTiles | erwartet (vorher) | hitPixels (2 Frames) | G1 | G2 |
|---|---|---|---|---|---|---|
| lantern | 6 | **[60]** | 60 | 2524 / 4593 | true | true |
| phoenix | 7 | **[60]** | 60 | 2447 / 2429 | true | true |
| wrath_pendulum | 8 | **[60]** | 60 | 2199 / 1989 | true | true |
| eternal_winter | 9 | **[60]** | 60 | 56 / 137 | true | true |
| thorn_storm | 10 | **[60]** | 60 | 96 / 64 | true | true |

Gemeinschaftsbild phoenix+eternal_winter: 6 HIT-Slots,
`spriteTiles=[60,60,60,60,60,60]` (nur EIN Tile), 0 JS-Fehler,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.
**Vorher-Urteil PASS** für den K1-Vertrag: alle 5 Waffen = Default-Tile 60,
0 JS-Fehler, valider Renderer.

Ehrliche Anmerkung zur Pixel-Metrik: die ROI-Schwelle wird aus dem
Hintergrundrauschen (`noiseP95`) der jeweiligen Aus-/Trefferpaare gebildet;
die Laternen-Flackel/Ambient-Animation zwischen den Waffen hebt sie bei
`eternal_winter`/`thorn_storm` so weit, dass nur 56–137 Trefferpixel über der
Schwelle bleiben (Gate G3 des Vorgänger-Skripts: ≥120). Der harte K1-Vertrag
(Tile/Slots/JS-Fehler) ist davon unberührt; die Pixelzahl ist nur AD-Hilfe und
geht nicht in die Abnahme ein. Kein Probe-Edit, um die Zahl zu „reparieren".

---

## K2 — Bake + Mapping (Atlas 8×10, 5 Tiles, Sim-IDs 7–10)

### Bake

Werkzeug (versioniert): `scripts/m11-fx-hit-evo-atlas-bake.mjs`.
Palette-SSOT wird aus `src/palette.ts` gelesen (32 Hex-Werte, nicht kopiert).
Die 4 Evo-Quellen lagen bereits als 128×128-RGBA8 in `public/v2/fx/`
(aus den Evo-FX-Lanes, aber **ungebunden**); sie werden validiert +
deterministisch neu kodiert (Palette-Snap, harte Alpha-Kante, Despeckle,
Luma-Deckel 250). `lantern-einschlag` fehlte und wird prozedural erzeugt:
goldener Ring-Einschlag (Kern + hohler Ring + 8 Zungen) mit dunklem 1-px-Rand,
4×4-Supersampling, 7 Palettentöne.

Beleg: `~/games/.evidence/m11-render3d-hit-evo-atlas/evo-atlas-bake-report.json`
+ `evo-einschlag-sheet.png`; Kontaktbogen
`shots/abnahme/m11-hit-evo-atlas-tiles.png` (5 Tiles, 3× nearest, Tile-Nr.).

| Tile | Name | Quelle | Töne (alle Palette) | semi-Alpha | maxLuma | dunkle Inseln ≤2 px | SHA-256 (12) |
|---|---|---|---|---|---|---|---|
| 64 | `lantern-einschlag` | prozedural | 7 | 0 | 248,19 | 0 | `301645cc2465` |
| 65 | `phoenix-einschlag` | Artwork, neu kodiert | 7 | 0 | 248,19 | 0 | `0781541e6b25` |
| 66 | `wrath-pendulum-einschlag` | Artwork, neu kodiert | 6 | 0 | 237,14 | 0 | `056d25c5f514` |
| 67 | `eternal-winter-einschlag` | Artwork, neu kodiert | 6 | 0 | 248,19 | 0 | `bae16302096b` |
| 68 | `thorn-storm-einschlag` | Artwork, neu kodiert | 6 | 0 | 218,99 | 0 | `1f0c51cd8c20` |

Bake-Vertrag: **0 Verstöße**, **deterministisch = true** (zwei Bakes
byte-gleich, SHA-Vergleich im Skript; K3 pinnt es im Test).

### Atlas-Geometrie (umgesetzt)

`FX_SPRITE_ATLAS_TILES = 8` (Spalten), neu `FX_SPRITE_ATLAS_ROWS = 10`,
`FX_SPRITE_ATLAS_HEIGHT_PX = 1280`, `FX_SPRITE_ATLAS_SLOTS = 80`; Canvas
1024×1280, Shader bekommt einen eigenen `v`-Schritt (`tv = 128/1280`).
**69/80 Slots belegt, 11 frei**; RGBA8 = 5,0 MiB (+1,0 MiB, mit Mips 6,7 MiB)
— im +8-MB-Budget (K0).

### Mapping

`src/sim/events.ts`: `SIM_WEAPON_ID`/`SIM_WEAPON_ID_BY_ID` um
`phoenix: 7, wrath_pendulum: 8, eternal_winter: 9, thorn_storm: 10` erweitert
(lantern bleibt 6). `simWeaponIdOf` unverändert der Producer-Pfad.

`src/render3d/fx.ts`: `FX_HIT_IMPACT_EVO_BASES` + `fxHitImpactEvoTiles()`
(Tiles 64…68, getrennt von den Basis-Tiles 59…63, damit der Basis-Vertrag
unberührt bleibt); `FX_HIT_IMPACT_BY_WEAPON`/`FX_HIT_TINT_BY_WEAPON` um die
5 Waffen ergänzt; `FX_HIT_IMPACT_TILE_BY_SIM_WEAPON`/`…_TINT_…` leiten sich
weiter EINMAL im Modul-Init aus `SIM_WEAPON_ID_BY_ID` ab. Default bleibt
Tile 60/HIT_COLOR.

### Vertragsänderungen an bestehenden Tests (begründet)

Der Briefing-Auftrag ersetzt bewusst den alten „64/64, lantern→Default,
Evos→NONE"-Vertrag. Angepasst (kein Test an Ist-Verhalten gebogen, sondern
das im Briefing gesetzte neue Soll gepinnt):

| Datei:Zeile | alt | neu | Grund |
|---|---|---|---|
| `tests/render3d-fx-hit-einschlag.test.ts` (K3 b) | `lantern → Default` | `lantern → eigenes Tile 64`, `≠ Default` | Briefing: lantern bekommt eigenes Tile |
| `tests/render3d-fx-hit-einschlag.test.ts` (K3 d) | unbekannte ID `7` | unbekannte ID `99` | 7 ist jetzt `phoenix` |
| `tests/sim-events.test.ts` (a2) | Tabelle 6 Einträge, Evos → NONE | Tabelle 10 Einträge, `thunder_seal`/`soul_beacon` → NONE | Briefing: Evos bekommen stabile IDs |

Die Basis-Pins (59–63, Default 60, `fxSpriteTiles().length + 5 == 64`) bleiben
unverändert grün.

### Prüfung K2

- `npx tsc --noEmit` rc=0
- `npx vitest run tests/render3d-fx-hit-einschlag.test.ts tests/render3d-fx-sprites-bind.test.ts tests/sim-events.test.ts` → **63/63 grün**
- `npm run build` rc=0
- Probe (gleiches Werkzeug wie K1, `--tag nachher`): Tiles
  `lantern 64, phoenix 65, wrath_pendulum 66, eternal_winter 67, thorn_storm 68`;
  Gemeinschaftsframe phoenix+eternal_winter `[65,67]`, 0 JS-Fehler,
  Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.
  Beleg: `~/games/.evidence/m11-render3d-hit-evo-atlas/nachher.json`.

---

## K3 — Tests (`tests/render3d-hit-evo-atlas.test.ts`)

13 Tests, alle grün (`npx vitest run tests/render3d-hit-evo-atlas.test.ts`).

| Block | prüft |
|---|---|
| (a) neue IDs | jede der 5 Kennungen trifft ihr Tile 64…68 — in Mapping-Tabelle, `fxHitImpactTileForWeapon`, `fxHitImpactTileForSimWeapon` **und im HIT-Slot-Readback** der `FxLayer`; Evo-Tiles lückenlos 64…68; PNG vorhanden; Feuer-/Eis-Tint verschieden |
| (b) Basis-Pin | `ember 59, flail 60, frost 61, thorn 62, storm 63` unverändert; Default-Basis `flail-einschlag`, Default-Tile 60; `lantern` jetzt 64 ≠ Default |
| (c) Fallback | IDs `NONE/0/11/99/999/-42/NaN` → Tile 60 + Tint `HIT_COLOR` (= flail-Tint); `thunder_seal`/`soul_beacon`/unbekannt/leer → 60; HIT ohne Kennung bindet im Slot Tile 60 und exakt den `HIT_COLOR`-Tripel |
| (d) Atlas-Readback | `8×10`, `PX 1024`, `HEIGHT 1280`, `SLOTS 80`; Union 69 Tiles, **> 64** (alter Deckel aufgehoben), ≤ 80, Tile-Indizes eindeutig; VRAM 5,0 MiB, Delta ≤ +8 MB (auch mit Mip-Reserve); jedes der 5 PNGs: 128², **0 halbtransparente Pixel**, ≤ 8 Farben, **jede Farbe in `src/palette.ts`**, `maxLuma ≤ 250`, **0 dunkle Inseln ≤ 2 px** |
| (e) Determinismus | zwei `bakeFive()`-Läufe SHA-256-gleich je Tile; die committeten PNGs sind **byte-gleich** dem Bake-Output (kein Handedit); Layout-Aufruf stabil |

Zusatz: `npx tsc --noEmit` rc=0 (die `.mjs`-Importe sind wie in
`tests/acceptance-doc-lint.test.ts` per `@ts-ignore` typisiert).

---

## K4 NACHHER — gemeinsamer Frame + Abnahme

### Messung (gleiches Werkzeug wie K1, `--tag nachher`)

Beleg: `~/games/.evidence/m11-render3d-hit-evo-atlas/nachher.json`,
Bild: `shots/abnahme/m11-hit-evo-atlas-1280x720-nachher.png`
(Sicht-Crop `kontakt-both-nachher-160pct.png` in `.evidence`),
Render-Kontaktbogen `shots/abnahme/m11-hit-evo-atlas-tiles.png`.

| Waffe | Sim-ID | spriteTiles | Kern-RGB (hellste 25 %) | G1 | G2 |
|---|---|---|---|---|---|
| lantern | 6 | **[64]** | 198,7 / 156,7 / 34,4 (Gold) | true | true |
| phoenix | 7 | **[65]** | 129,5 / 109,9 / 65,3 (warm) | true | true |
| wrath_pendulum | 8 | **[66]** | 84,8 / 102,5 / 76,2 | true | true |
| eternal_winter | 9 | **[67]** | 143,8 / 254,7 / 252,7 (Eisweiß) | true | true |
| thorn_storm | 10 | **[68]** | 158,1 / 245,6 / 239,4 | true | true |

Gemeinschaftsframe phoenix + eternal_winter (Abstand ±2,8 m): 8 HIT-Slots,
`spriteTiles=[65,67,65,67,…]`, **distinctTiles = 2**, 0 JS-Fehler,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.

Ehrlich: das Probe-`verdict` steht auf FAIL, weil das geerbte Visual-Gate
**G3** (`hitPixels ≥ 120`) bei `eternal_winter` (90/99) und `thorn_storm`
(66/69) nicht erreicht wird — dieselbe Two-Weapon-Konstellation fiel schon in
**VORHER** durch dieses Gate (56/137 bzw. 96/64): die ROI-Schwelle wird aus
dem Ambient-Rauschen gebildet und die Laternen-Flackel heben sie. Es ist keine
Regression und **kein K4-Kriterium**; die harten Gates G1/G2/G4/G5/G6 sind
alle true. Kein Gate wurde nachträglich gelockert.

### Abnahme

| Kriterium | Beleg |
|---|---|
| zwei verschiedene, unterscheidbare Tiles im selben Frame | `[65,67]`, distinctTiles 2 (JSON + Crop) |
| 0 JS-Fehler | `jsErrors.length = 0`, Renderer kein SwiftShader |
| AD-Sichturteil ≥ 3,5/5 (Feuer vs Eis, nicht nur Farbton) | **AD_PLACEHOLDER** |
| `npm run build` rc=0 | Build-Log `~/tmp/m11-render3d-hit-evo-atlas/build-k4.log` |
| `npx tsc --noEmit` rc=0 | Lauf vor dem K4-Commit |
| Suite grün | `npx vitest run`: **542 Dateien / 5843 Tests grün** |

Nebenbei in diesem Commit: Kommentar in `fx.ts` („1024²" → „1024×1280")
nachgezogen, damit die Doku nicht lügt.
