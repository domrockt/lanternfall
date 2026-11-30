# Lane m11-render3d-fx-sprites-bind — Bindung der 83 gebackenen Waffen-/Evo-FX-Sprites

**Ziel:** Die Sprites aus der Lane m11-assets-waffen-fx-sprites (alle auf main,
`public/v2/fx/`, 83 PNGs, 512 px, art-director PASS 12/12 ø 4.1/5) in die FX-Pipeline
des 3D-Pfads binden. Heute rendert `src/render3d/fx.ts` prozedurale Radial-Quads
(`writeQuad`-Pfad, `glowMask`); die gebackenen gemalten Sprites liegen ungebunden
(belegt: docs/lanes/m11-assets-waffen-fx-sprites.md, "Offene Punkte / Übergaben").

**Bereich (Disponent):** `src/render3d/fx.ts`, `src/render3d/weaponsVfx.ts`,
`tests/render3d-fx-sprites-bind.test.ts`, `docs/lanes/m11-render3d-fx-sprites-bind.md`,
`shots/abnahme/m11-fx-sprites-bind-*.png`. HARD-GRENZEN: KEINE Edits an post.ts,
main.ts, lights.ts, details.ts, worldfield.ts (fremd geclaimed).

## K1 — Zuordnungstabelle (12 Signaturen → Sprite-Sets)

Namenskonvention `<waffe/evo>-<art>-f<N>.png` (Key-Sprite = f0). Gebunden wird
das HAUPt-Sprite je Signatur (main-Quad); Satelliten-Quads bleiben prozedurale
Form-Bausteine (fx-shapes-Pins bleiben grün, siehe K2-Entscheidungen).

| # | Signatur | Ebene | Sprite-Set (base) | Frames | Dateien | Form-Idee (AD-PASS-Sprite) |
|---|---|---|---|---|---|---|
| 1 | ember | shot | `ember-projektil` | 4 | f0–f3 | Glut-Komet mit Funken-Splittern |
| 2 | flail | shot | `flail-kugel` | 1 | f0 | Eisenkugel mit Spikes |
| 3 | frost | shot | `frost-nova-ring` | 8 | f0–f7 | Kristallkranz (direktes REF-Zitat) |
| 4 | thorn | shot | `thorn-projektil` | 1 | f0 | Moor-Dorn |
| 5 | storm | shot | `storm-blitz` | 4 | f0–f3 | Blitz-Bolt, gezackte Fieder |
| 6 | lantern | shot | `lantern-orb` | 1 | f0 | Laternen-Wisp |
| 7 | phoenix | signature | `phoenix-vogel` | 8 | f0–f7 | Feuervogel, Schwingen-Splitter |
| 8 | wrath_pendulum | signature | `wrath-pendulum-ringschlag` | 6 | f0–f5 | Gold-Ring aus Keilen |
| 9 | eternal_winter | signature | `eternal-winter-aura` | 8 | f0–f7 | Eiskristall-Kranz (REF effekt-winter) |
| 10 | thorn_storm | signature | `thorn-storm-wirbel` | 8 | f0–f7 | Dornen-Wirbel |
| 11 | thunder_seal | signature | `thunder-seal-bodensiegel` | 4 | f0–f3 | Runen-Bodensiegel |
| 12 | soul_beacon | signature | `soul-beacon-seele` | 6 | f0–f5 | Seelenflamme |

- Gebunden: **59 Frames** von 83. Ungebunden bleiben die `einschlag`-Arten
  (12×), Satelliten-/Zweit-Arten (`ember-einschlag`, `flail-schwung`,
  `eternal-winter-eisspitzen`, `soul-beacon-aura`, `thunder-seal-kettenblitz`,
  `flail-einschlag` …) — Sim-Events (HIT/DEATH/CHEST) nutzen weiterhin den
  prozeduralen Pfad (Ein-Quad-Vertrag, fx-layer-Pins unverändert).
- Mapping = 1:1 die Sprite-Arten-Tabelle der Vorgänger-Lane (K1-Spec,
  docs/lanes/m11-assets-waffen-fx-sprites.md): Waffen-Schüsse bekommen ihr
  Projektil-/Orb-/Kugel-/Blitz-Art, Evolutionen ihre Haupt-Flipbook-Art.

## K2/K3 — Design der Bindung (Entscheidungen)

1. **Runtime-Atlas, ein zusätzlicher Draw-Call.** 83 Einzel-Texturen wären 83
   Bindewechsel (§10-Budget: EIN Draw-Call je Attribut-Gruppe); 59 gebundene
   Frames kommen in einen Runtime-Atlas **1024² px, 128-px-Tiles** (8×8 = 64
   Slots ≥ 59, 4 MB VRAM statt ~83 MB bei 512-px-Einzeltexturen — Android-
   Budget). Quellen (512 px) werden beim Blit auf 128 px RUNTERSKALIERT.
2. **Kein Upscale (Pin):** Quad-Kantenlänge × 32 Texel/m ≤ 128 Tile-px.
   Größte Signatur: 3 m → 96 Texel ≤ 128 ✓ (alle 12 erfüllt, Test K4).
3. **Flipbook deterministisch:** Frame-Index = `floor(age01 × frames)`, geklemmt
   auf `frames−1` — aus dem Key-Sprite abgeleitete Frames laufen über die TTL.
   TTL-Rampen (shot `1−age01²`, signature `sqrt(1−age01)`) UNVERÄNDERT.
4. **Additiv + Bloom wie übergeben:** derselbe Quad-Pfad (AdditiveBlending,
   renderOrder 10). Sprite-Farbe = `sprite.rgb × Instanz-Farbe (tint) ×
   Intensität × flicker` — der Kern-Tint/Kuehl-Chroma-Pfad wirkt weiter auf der
   Instanz-Farbe (Pins render3d-fx-kern-sat / palette-kuehl / ew-scherben-tint
   bleiben grün, sie prüfen die Tint-Funktionen), der `glowChroma`-Boost wird im
   Sprite-Pfad NICHT nochmal angewandt (Sprite-Chroma ist gebacken).
5. **Prozeduraler Fallback bleibt:** Sim-Events + alle Satelliten-Quads +
   Waffen-Signaturen BIS der Atlas geladen ist (`atlasReady`-Flag, Instanz-
   Attribut `iSprite.w`) sowie bei Lade-/Canvas-Fehlern (`failed` → dauerhaft
   prozedural, kein Crash — Muster billboards.ts Mock-Fallback).
6. **Konstruktor bleibt synchron/allokationsfrei:** Atlas-Laden ist lazy
   (`loadFxSpriteAtlas()` erst im Browser-Kontext, node-Tests ohne DOM laden
   nicht — FxLayer-Konstruktor unverändert node-fähig für fx-layer-Tests).

## Status

- K1 Zuordnungstabelle: fertig (Commit 62a21dd4).
- K2 fx.ts Sprite-Pfad: **fertig** (Commit 14594417) — Runtime-Atlas 1024² px /
  128-px-Tiles (59/64 Slots), Instanz-Attribut `iSprite` (tile0, frames, 0,
  flag), Flipbook `floor(age01 × frames)` im Shader, prozeduraler Fallback
  (Sim-Events, Satelliten, bis Atlas bereit, bei Lade-/Canvas-Fehlern). Die
  gepinnte Shader-Zeile `vec3 c = glowChroma(vCol.rgb) * vCol.a * m * flick`
  bleibt UNVERÄNDERT (Pin fx-shapes Z. 174); der Sprite-Pfad ÜBERSCHREIBT
  ihren Beitrag bei `iSprite.w == 1` (sprite.rgb × Instanz-Farbe × Intensität
  × flicker, kein zweiter glowChroma).
- K3 weaponsVfx Sprite-Bindung: **fertig** (Commit 56b8561e) —
  `WEAPON_VFX_SPRITES` (12 Sets, 59 Frames), `plan.sprite`; TTL-Rampe,
  Plan-Farben/Größen/Mixe bitgleich (Pins render3d-weapon-vfx unberührt).
- K4 Unit-Pins: **fertig** (Commit 2489121c) — tests/render3d-fx-sprites-bind.
  test.ts 9/9: 12/12 Bindung + Dateiexistenz, Tile-Tabelle deterministisch
  row-major, kein Upscale (size × 32 Texel/m ≤ 128 px, größte Signatur 96),
  Kern-Chroma ≥ 0.05 (frost/ew/soul über dem palette-kuehl-Gate, Warm-Guard
  ember bitgleich), Fallback-Vertrag (node: spriteFlag 0; nur quads[0]
  gebunden, Satelliten/Sim-Events sprite-frei).
- K5 Kontaktbögen + AD-Abnahme: Lauf **PASS** — beide Proben rc=0, Renderer
  `Mesa Intel(R) Graphics (RPL-S)` (kein SwiftShader), 0 JS-Fehler, fx-JS p95
  0.10 ms (≤ 0.5), Near-White Gruppen 0 % (≤ 4.16), Caps unverändert
  (quads 64 / rings 12). Alle 12 Stills vorher/nachher paarweise
  unterschiedlich (Sprite-Pfad aktiv, Beleg-JSONs
  ~/games/.evidence/m11-render3d-fx-sprites-bind/{vorher,nachher}/
  weapon-fx-zielbild-probe.json). Kontaktbögen:
  shots/abnahme/m11-fx-sprites-bind-{vorher,nachher}-{waffen,evos}[-crop].png.
  art-director-Urteil: (folgt).

## Probe-Weg (frozen, K5)

`scripts/m11-weapon-fx-zielbild-probe.mjs` unverändert konsumiert; für die
zwei Stände als Kopien nach `~/tmp/m11-fx-sprites-bind/probe-{vorher,nachher}.
mjs` mit alleinig gepatchtem REPO/OUT (Mechanik 1:1). Vorher-Stand =
Lane-Basis d8a9af32 in einem temporären git-Worktree
`~/tmp/m11-fx-bind-vorher` (detached, kein Branch-Checkout im Lane-Worktree;
Worktree nach Abschluss entfernt). KEIN flock (feste Substeps, keine
FPS-Messung).

## Belege

- Mess-JSONs/Stills: `~/games/.evidence/m11-render3d-fx-sprites-bind/
  {vorher,nachher}/weapon-fx-zielbild-probe.json` (+ still-*.png, gruppe-*,
  sheet-*).
- Kontaktbögen (git): `shots/abnahme/m11-fx-sprites-bind-{vorher,nachher}-*.png`.
- Tore K5: iGPU-Renderer ✓ · 0 JS-Fehler ✓ · fx-JS p95 0.10 ms ✓ ·
  Near-White 0 % ✓ · FX-Caps 64/12 unverändert ✓.

