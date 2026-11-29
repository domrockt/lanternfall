# Lane m11-render3d-billboard-atlas — Reale Billboard-Texturen im HD-2D-Renderer

**Auftrag:** BillboardLayer (`src/render3d/billboards.ts`) zeigt bisher Mock-Sprite-Texturen
(`src/render3d/sprites.ts`, `makeEnemyAtlas`). Die Schmiede-/Proc-Anim-Welle liefert für die
Nicht-Humanoide Rezepte + Gemälde — diese Lane verdrahtet die REALen Atlanten, damit im
Proto echte Figuren statt Mock-Streifen laufen. Humanoide 16 Typen bewusst NICHT
(Rezepte belegt durch m11-enemies-humanoid-16).

**Board-Karten:** #16744 K1 (Ist-Analyse) · #16745 K2 (Loader/Fallback) · #16746 K3 (3 Klassen real) ·
#16747 K4 (Test) · #16748 K5 (Probe + Abnahme + Doku + .lane-done).

## K1 — Ist-Analyse (Commit: siehe git log)

### Wo der Mock-Atlas erzeugt und eingespeist wird

| Schritt | Datei | Details |
|---|---|---|
| Erzeugung | `src/render3d/sprites.ts` → `makeEnemyAtlas()` | Prozedurale Canvas-Zeichnung: 3 Test-Gegner (Moorratte/Irrlicht/Moorleiche) in 32²-Quellzellen, nearest ×4 in 128²-Zellen, 512²-Atlas (`ATLAS_COLS=4` Frames × `ATLAS_ROWS=4` Reihen: 3 Typen + 1 Reserve). Sampler: `magFilter=Nearest`, `minFilter=LinearMipmapLinear` (trilinear, Dom „512px Look“ 21:45Z), `flipY=false`. |
| Einspeisung | `src/render3d/billboards.ts` → `BillboardLayer.constructor` (Zeile ~79) | `const atlas = makeEnemyAtlas()` → Uniform `uAtlas` am ShaderMaterial. |
| Sampling | `billboards.ts` → `BILLBOARD_FRAG` | `cell = vec2(frame, type) / vec2(4, 4)` — Reihe = Typ, Spalte = Frame; `facing >= 4` → horizontal gespiegelt (8 Richtungen aus 4 Halbierungen). |
| Typ-Metadaten | `billboards.ts` → `TYPE_HEIGHT = [0.75, 1.1, 1.7]` | Feste Mock-Höhen (Meter), `TYPE_ASPECT = 1.0`. |
| Verbraucher | `src/render3d/main.ts` (Zeile 131/181) | `new BillboardLayer(sim, scene)`; `sim` = `mockSim.createMockEnemies()` — 300 Gegner, 3 Typen, facings 0..7. **main.ts ist NICHT Teil dieser Lane** → BillboardLayer-Signatur bleibt kompatibel. |

### Vertrag der realen Gegner-Atlanten (Grundlage dieser Lane)

**Quelle (Rezepte, in main):** `assets/recipes/enemies/<class>-prop.json` — Parts als
`shape/sizeM/offsetM/colorRole` (Box/Kegel/Zylinder), Farben als Palettenrollen aus
`src/palette.ts` (`C.<name>` → `PAL[i]`), Animationsspec je `animation.kind`
(`procWalkQuadruped`, `procSquashStretch`, `procFlyFlap`, …), `frames: 4`, `heightM`,
`texelDensity: 32`.

Im Lane-Worktree (Basis ac37039e) liegen Rezepte für: **wolf, bog_rat, toad, slime, mudling,
crow, bat, bomber, treant** (9 der 13). `wisp/horror` (m11-proc-anim-schweber) und
`spider/centipede` (m11-proc-anim-quadrupede-w2) sind auf main NICHT in diesem Worktree —
für sie greift der Mock-Fallback (K2), kein Crash.

**Gemälde (bereits gerenderte Belege der Proc-Anim-Lanes):**
- Im Repo (Abnahme-PNGs, 640×480-Vollframes mit Boden/Hintergrund — NICHT direkt atlasfähig,
  nur Sichtbeleg): `shots/abnahme/m11-wolf-proc-frame-{0..3}.png`,
  `shots/abnahme/m11-proc-anim-blobs-{slime,mudling}-frame-*.png`,
  `m11-proc-anim-flieger-{crow,bat}-frame-*.png`, `m11-proc-anim-sonder-{bomber,treant}-frame-*.png`,
  `m11-proc-anim-quadruped-{bog_rat,toad}-frame-*.png`.
- Außerhalb (Evidence, alle 13 Klassen + Renderer-String): `~/games/.evidence/m11-proc-anim-*/`,
  `~/games/.evidence/m11-wolf-proc-pilot/`.

**Entscheidung (K1):** Atlas-Basis = **Rezepte**, nicht die 640×480-Gemälde-PNGs
(Hintergrund/Boden müsste out-gekeyt werden; Rezepte sind die saubere Quelle).
Bake zur Laufzeit im Renderer: Parts als THREE-Meshes, Anim-Transforms aus der Rezept-Spec
(Muster der Probe-Skripte `scripts/m11-proc-anim-*-probe.mjs`), gerendert in einen kombinierten
Atlas (DataTexture).

### Atlas-Layout-Vertrag (K2-Umsetzung)

- **Zelle 128²**, wie Mock. **Klassen-Block 512²** = 4 Spalten (Frames 0..3) × 4 Reihen
  (Richtungen: 0 = vorne/S, 1 = Seite/W, 2 = hinten/N, 3 = Seite gespiegelt/E).
- **Kombinierter Atlas:** `ceil(sqrt(N + 1))` Blöcke pro Kante (N echte Klassen + 1 Mock-Block);
  3 Klassen + Mock → 1024². `flipY=false`, `magFilter=Nearest`, `minFilter=LinearMipmapLinear`
  (Dom 21:45Z), `colorSpace=SRGBColorSpace`.
- **Sampling (Shader):** Block = Typ-Index → `cell = (blockXY * 4 + vec2(frame, dir)) / (blocks * 4)`;
  `facing >= 4` gespiegelt wie Mock, Reihe 3 ist bereits gespiegelt gebacken → Flip invertiert.
  Richtungs-Mapping ist bis m11-render3d-sim-bind eine Näherung (Doku K2).
- **Fallback:** Klasse ohne Rezept/Bake → Mock-Zellen-Block; Status-Flag
  `BillboardAtlasStatus { real: string[]; fallback: string[] }` (kein Crash).

### Offene Punkte
- Mipmap-Bleeding zwischen 128²-Zellen bei tiefen Mip-Stufen (bekanntes Atlas-Gutter-Thema,
  vgl. m11-gfx-atlas-gutter) — für den Proto akzeptiert, Gutter erst bei Bedarf.
- Facings-Semantik (8 Richtungen → 4 gebackene Reihen) final von m11-render3d-sim-bind klären.
- Frame-Spalten = `recipe.animation.frames` (alle Rezepte: 4) — Contract „4 Frames“.
