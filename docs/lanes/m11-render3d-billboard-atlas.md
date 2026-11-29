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

## K2 — Loader/Verdrahtung (Commit 38fa082d)

- `src/render3d/sprites.ts`: `buildBillboardAtlas(inputs, typeClassIds)` — Runtime-Bake in einem
  temporären Offscreen-WebGLRenderer (disposed + forceContextLoss nach dem Bake):
  - Parts → THREE-Meshes (Box/Kegel/Zylinder; Kegel/Zylinder mit Basis auf `offsetM`), Farben aus
    Palettenrolle (`C`/`PAL`), Glow-Parts (`glow …, emissive`) unbeleuchtet (MeshBasicMaterial).
  - Toon 3 Stufen via `MeshToonMaterial` + 3-Stufen-`gradientMap`, Ambient 0.55 + Directional 1.0.
  - Anim-Transforms je `animation.kind` (Muster der Probe-Skripte): `procWalkQuadruped`
    (Beine `legAnglesDeg` um Pivot-X, Schweif Rest-Tilt −`tailRestTiltDeg` + Yaw `tailYawDeg`,
    Reihenfolge YXZ), `procSquashStretch` (`scalePulse` x/y/z um Bodenbasis + `bodyBobM`),
    `procFlyFlap` (Flügel `rotation.z = −wingAnglesDeg`, „Renderer negiert“).
  - Ortho-Zelle 128²: `worldHeight = max(1, heightM·1.08 + 0.1)`; Richtungen aus Azimut
    (0 = +z vorne, 1 = +x Seite, 2 = −z hinten); Reihe 3 = horizontal gespiegelte Reihe 1.
  - `readPixels` mit ROHEN GL-Konstanten (`gl.RGBA/gl.UNSIGNED_BYTE`) — three r187-Konstanten
    (RGBAFormat=1023) sind keine GL-Enums mehr (Stolperfalle, Costs: 1 Debug-Runde).
- Kombinierter Atlas: `planAtlasBlocks(classCount, fallbackTypeCount)` — Blöcke pro Kante =
  ceil(sqrt(Klassen + Mock-Blöcke)); je Mock-Typ ein eigener Block mit dessen Frames in ALLEN
  4 Richtungs-Reihen (Shader liest Reihen als Richtungen). 3 Klassen + 1 Fallback → 1024².
- `BillboardLayer` (billboards.ts): baut den Atlas im Konstruktor, Signaturen unverändert
  (main.ts unberührt). Bei Bake-Fehlschlag (kein WebGL2 o. ä.) → `makeEnemyAtlas()` als
  1-Block-Fallback, `status.baked=false`, **kein Crash**. Status-Flag `atlasStatus`
  `{ real, fallback, blocks, baked }` + Debug-Hook `window.__lf3dBillboardAtlas`
  (+ `__lf3dBillboardAtlasCanvas` = kombinierter Atlas als Canvas für Beleg-Dumps).
- Shader `BILLBOARD_FRAG`: `block = aData.x`, `dir = facing mod 4`, `blockXY = (mod(block,uBlocks),
  floor(block/uBlocks))`, `cellPx = blockXY·4 + (frame, dir)`, `edge = uBlocks·4`; Flip ab
  `facing ≥ 4` wie Mock. `TYPE_HEIGHT` → `worldHeightForType` (echte Klassen: Rezept-`worldHeight`,
  Fallback: Mock-Höhen); Schweb-Lift nur noch für Mock-Fallback-Typ 1.

## K3 — Wolf/Slime/Crow real angeschlossen (Commit 07a6fe97)

- `TYPE_CLASS_IDS = ["wolf","slime","crow"]` (Index = Sim-Typ); Rezepte per Vite-`?raw`-Import +
  `JSON.parse` (`@ts-expect-error`, da `resolveJsonModule` bewusst nicht an — Rezepte liegen
  außerhalb `src/`, keine Duplikate angelegt).
- Unterwegs gefixt (je 1 Debug-Runde, belegt über Atlas-Dump + Isolationstest):
  1. `atlasCellOrigin` musste das 2D-Block-Gitter spiegeln (Block → blockX/blockY), sonst landen
     Klassen-Blöcke außerhalb des Canvas (leere Zellen).
  2. Type→Klasse-Mapping war invertiert (Mock-IDs statt Klassen-Ids) → alle Typen zeigten Block 0.
  3. Isolationstest (~/tmp, InstancedBufferAttribute + Block-Sampling mit three r187): aData-
     Instancing korrekt (rot/grün/blau) — Instancing selbst ist unschuldig.
- **Renderer-Beleg:** `scripts/m11-render3d-billboard-probe.mjs` (Muster build-entry-Probe,
  KEIN flock — keine rAF/FPS-Zählung). PASS: `renderer = ANGLE (Intel, Mesa Intel(R) Graphics
  (RPL-S), OpenGL ES 3.2)` — iGPU, kein SwiftShader; 0 JS-Fehler (4 bekannte 404-Ressourcen-
  Meldungen der propsGltf-`/v2/props`-Fetches, vorbestehend).
  - Evidence: `~/games/.evidence/m11-render3d-billboard-atlas/probe-k3.json`, `probe-akzeptanz.json`,
    `probe.json` (Verlauf), `zoom-wolf.png`, `zoom-slime.png`, `atlas-dump.png`,
    `atlas-block-{wolf,slime,crow,mock}.png`.
  - Abnahme (im Commit): `shots/abnahme/m11-render3d-billboard-atlas-szene-{a,b}.png` — Wolfe
    (Vierbein, Ohren, Schweif, Lauf-Frames) + Slimes (Blob-Stufen, Glow-Augen) sichtbar; Crow
    als Block-Beleg im Atlas-Dump (ferner Ring 16 m im Nebel klein).

## K4 — Test (Commit cc73599c)

- `tests/render3d-billboard-atlas.test.ts`, 14 Tests, alle grün; Full-Suite 283 Dateien /
  3054 Tests grün; `tsc --noEmit` grün.
- Rein testbar ohne WebGL: `planAtlasBlocks` (Dims: 3+1 → 1024², 13+1 → 2048²), `atlasCellOrigin`
  (2D-Gitter-Regression), `billboardCellUv` (SPIEGEL von `BILLBOARD_FRAG` — synchron halten!),
  `createAtlasLookup` (Fallback-Pfad: eigener Mock-Block je Fallback-Typ; 0 Mock-Rest bei voller
  Abdeckung: `fallback: []`, alle Typen echte Blöcke).

## K5 — Abnahme

- art-director-Urteil: siehe unten (Nachtrag nach Review).
- Offene Punkte für Folgelanes:
  - Verdrahtung der restlichen Klassen (bog_rat/toad/mudling/bat = gleiche Anim-Kinds; bomber/
    treant = sonder; wisp/horror/spider/centipede-Rezepte liegen auf main, nicht im Lane-Worktree).
  - Humanoide 16 bewusst NICHT (Rezepte belegt, m11-enemies-humanoid-16).
  - Facings/Directions-Finalisierung + Gutter bei Bedarf (siehe K1/K2).

## K5 — Abschlussstand (Supervisor-Budget, 2026-11-29)

**Erreicht und commitiert:**
- Shader-Fix aus art-director Runde 1 (FAIL 3/5, Punkt 1): `colorSpace = NoColorSpace`
  (SRGB8-Upload + `pow(c,2.2)` im Shader = Doppelkonvertierung → Billboard schwarz)
  + Mond-Basis 0.45 → 0.55. Sichtcheck Szene-A/B: Figuren lesbar, Navy-Töne erhalten.
- Probe iGPU PASS (`probe-k5-final.json` in `~/games/.evidence/m11-render3d-billboard-atlas/`),
  Renderer `Mesa Intel(R) Graphics (RPL-S)` (kein SwiftShader). Wolfe (Front/Side) korrekt.
- 14 Atlas-Tests grün.

**Offener Bug (Folge-Karte nötig): nur Block-0-Inhalte sichtbar im Spiel.**
Slime/Crow werden gebacken und sind im Atlas-Dump + GPU-Truth-Beleg korrekt
(`gpu-tex.png`, `blk0..3.png` in Evidence), erscheinen aber im Spiel nicht:
- Ein Draw mit `aData.block` als Instanz-Attribut → nur Block 0.
- Umbau auf Ein-Draw-je-Klasse mit `uBlock`-Uniform (Gruppen, Muster details.ts,
  `defines`, `customProgramCacheKey` getestet) → Gruppen 1/2 zeichnen nichts
  sichtbares; Gruppe 0 ausgeblendet = leere Szene (`group12.png`), counts aber
  [100,100,100] und aData korrekt. Verdacht: Instanz-Attribut-Upload bzw.
  Block-Y-Flip zwischen Atlas-Komposition und Shader-Sampling — Debug-Reihe
  (dbg-iso2/dbg-status, Abgleich Kachel-Flops) im Evidence-Ordner dokumentiert.
- Bis zur Klärung: `src/render3d/billboards.ts` auf K3-Stand (07a6fe97) + Mond-0.55
  zurückgesetzt; Experiment-Umbau in Stash/Snapshots 9643629f/acc29e2b nachlesbar.
- Wolf-Sichtbarkeit + Shading sind damit korrekt; Slime/Crow-Bake-Inhalte liegen
  korrekt im kombinierten Atlas vor und warten nur auf die Sampling-Klärung.

**Bedarf (fremde Dateien, siehe `/home/ai/games/.dispatch/requests.md`):**
- Rezept-Silhouetten (art-director Runde 1, Punkte 2/3/4/6): Wolf-Front/Back-Beine,
  Slime-Form (grüne gerahmte Paneele statt Blob-Pyramide), Crow-Seitenreihen —
  Dateien `assets/recipes/enemies/*-prop.json` gehören m11-wolf-proc-pilot bzw.
  den proc-anim-Lanes.
