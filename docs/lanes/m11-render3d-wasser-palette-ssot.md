# Lane m11-render3d-wasser-palette-ssot (K0–K3)

Branch `m11-render3d-wasser-palette-ssot` · Worktree `/home/ai/games/lf-lanes/m11-render3d-wasser-palette-ssot`
Karten #33758–#33761 · Anlass: `docs/lanes/m11-render3d-fx-licht-ssot.md` §6 Punkt 4 —
`src/render3d/water.ts` trug die Palette-Töne `0x3a4a5c` (= `PAL[C.fogBlue]`) und
`0x101724` (= `PAL[C.night]`) als eigene Literale (letzte bekannte Paletten-Duplikat-Stelle im
Wasserpfad; die SSOT-Lane ließ sie aus, weil `water.ts` damals fremder Claim war).

## K0 — Ist-Inventar (verify-first)

### Inventar: alle `0x`-Literale in `src/render3d/water.ts` (Code, ohne Kommentare)

| Zeile (Ist-Stand) | Literal | Stellen | PAL-Name | bytegleich? | Entscheidung |
|---|---|---|---|---|---|
| 44, 46, 48 | `0x27d4eb2d`, `0x165667b1`, `0x9e3779b1`, `0x2c1b3c6d`, `0x297a2d39` | 5 | — (8 Hex-Stellen) | nein (keine Farbe) | **bleibt**: Zell-Hash-Konstanten (`Math.imul`-Kette der Reed-/Ripple-Deterministik), keine RGB-Farbe |
| 693–695 | `0x3a4a5c` | 3 | `PAL[C.fogBlue]` (Index 6) | **ja** | **umgestellt** auf `PAL[C.fogBlue]` (K1) |
| 698–700 | `0x101724` | 3 | `PAL[C.night]` (Index 2) | **ja** | **umgestellt** auf `PAL[C.night]` (K1) |

Restliste (begründete Ausnahmen, bleiben stehen): **keine** — nach K1 trägt `water.ts` im Code
kein 6-stelliges `0x`-RGB-Literal mehr. Die fünf 8-stelligen Hash-Konstanten sind keine Farben
und werden vom Guard (`HEX6` = genau 6 Hex-Stellen) nicht erfasst.

Abgleich mit `WATER_LOOK_COLORS` (SSOT der Lane): `water: 6` = fogBlue, `deep: 2` = night, `foam: 9`,
`glint: 12`. Die beiden Shader-Konstanten `PAL_RGB_WATER`/`PAL_RGB_DEEP` waren die einzige
Stelle, die diese Indizes noch als Hex-Literal statt über `PAL[...]` führte.

### Guard-Test (rot auf Ist-Stand)

`tests/m11-wasser-palette-ssot.test.ts` liest `src/render3d/water.ts` als Quelle (Kommentare
entfernt) und fordert:
(a) `0x3a4a5c`/`0x101724` kommen im Code nicht mehr vor,
(b) jedes 6-stellige `0x`-Literal steht in der Allowlist (mit Grund) **und** in dieser Tabelle,
(c) (K1) die Float-Ableitung ist byte-exakt `PAL[C.fogBlue]`/`PAL[C.night]`.

Rotlauf auf Ist-Stand (K0, vor dem Umbau):

```
$ npx vitest run tests/m11-wasser-palette-ssot.test.ts
 ❯ m11-wasser-palette-ssot (a) … 0x3a4a5c (= PAL[C.fogBlue]) steht nicht mehr als Literal in water.ts
 ❯ m11-wasser-palette-ssot (a) … 0x101724 (= PAL[C.night]) steht nicht mehr als Literal in water.ts
 ❯ m11-wasser-palette-ssot (b) … Ist-Inventar von water.ts entspricht exakt der Allowlist
   - []
   + [ "0x101724", "0x3a4a5c" ]
 Test Files  1 failed (1) · Tests  3 failed | 2 passed (5)
```

### Vorher-Beleg (echter Dev-Page-Shot)

Probe: `scripts/m11-wasser-palette-probe.mjs` (kein FPS → ohne flock), statischer Server auf
`dist/` (nach `npm run build`), `dist/render3d/index.html?res=host&sim=bind`, Kamera-Preset
`shore` aus `CAM_SETUP`, Pose am Anker eingefroren, 1280×720, 90 Frames Settle.

| Messwert (VORHER) | Wert |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` |
| JS-Fehler | 0 |
| Wasser-ROI (kühle dunkle Wasser-Familie) | 35,8 % des Bildes |
| Luma Wasser (Mittel / Median) | **31,51 / 28,07** |
| Luma Vollbild (Mittel / Median) | 46,00 / 51,81 |
| Draw-Calls / Dreiecke | 28 / 609 642 |

Belege (außerhalb git): `~/games/.evidence/m11-wasser-palette-ssot/before.{png,json}`;
Abnahme-Kopie `shots/abnahme/m11-wasser-palette-before.png`.
