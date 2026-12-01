# Lane m11-render3d-fx-atlas-pixel

**Ziel (Briefing):** Die 83 Waffen-/Evo-Effekt-Sprites in `public/v2/fx/*.png`
sind 512-px-Malkunst (bis 50 815 RGBA-Farben) und werden von `fx.ts` beim
Atlas-Bau auf 128-px-Tiles resampelt; im Spiel erscheinen sie weich/Mixel und
Treffer als weiße Kapseln (AD-Runde 1 der Vorgänger-Lane: FAIL 2/5). Diese
Lane backt sie am 128er-Raster **neu**: ≤ 8 Töne je Sprite aus der eigenen
Palette, harte Alpha-Kante, Luma-Deckel 250, nearest-resampled — **ohne neues
Artwork** (Form/Silhouette bleibt).

**Harte Grenze:** `src/render3d/fx.ts` ist fremder Claim (m11-perf-endgame-
burst-budget) → **keine** Änderung an Tile-/Texel-Konstanten oder Filtern.
`FX_SPRITE_TILE_PX = 128` bleibt; die Sprites werden exakt 128×128 gebacken,
damit `drawImage(img, x, y, 128, 128)` 1:1 ist.

## K1 — Vorher-Messung (1 Lauf, festgeschrieben VOR dem Rebake)

Werkzeug: `scripts/m11-fx-atlas-pixel-rebake.mjs --measure --tag=vorher`
(siehe K2). Gemessen wird das **effektive 128er-Raster** (Alpha-gewichteter
4×4-Area-Downsample der 512er Quelle, exakt das Raster, das der Renderer
sieht) plus die 512er Quelle. Luma = Rec.709 (`0.2126r+0.7152g+0.0722b`).

- Belege: `~/games/.evidence/m11-render3d-fx-atlas-pixel/fx-atlas-vorher.json`
  (83 Einträge: Farbanzahl, Halbtransparenz-Anteil, 128<luma<255-Anteil,
  >250-Pixel, Alpha-BBox, Alpha-Deckung, Dateibytes),
  `sheet-83-vorher.png` (alle 83 auf einem Bogen, effektives 128er-Raster),
  `crop4x-vorher-<waffe>.png` (6 Waffen f0, 4× nearest).
- Originale 512er gesichert: `~/games/.evidence/m11-render3d-fx-atlas-pixel/source-512/`
  (+ `manifest.json` mit sha256) — Rebake-Quelle, damit nichts verloren geht.

| Kennzahl (83 Sprites) | Vorher |
|---|---|
| Bildmaße effektiv | 83/83 = 128×128 (aus 512er) |
| max. sichtbare Farben je Sprite (128er) | **3 011** (`eternal-winter-eisspitzen-f0`) |
| max. Farben 512er Quelle (RGBA) | **50 815** (`frost-nova-ring-f3`) |
| max. Halbtransparenz-Anteil | **50,3 %** (`thunder-seal-bodensiegel-f2`) |
| Ø Halbtransparenz-Anteil | 30,9 % |
| max. Pixel mit luma > 250 | **3 286** (`flail-einschlag-f0`) |
| Pixel mit luma > 250 gesamt (83 Sprites) | 13 890 |
| Sprites ohne Pixel > 250 | 60/83 |
| max. luma | 255,0 |
| max. 128 < luma < 255 (weicher Mittelton) | 50,9 % der Fläche (`thunder-seal-bodensiegel-f2`) |

Top-Befunde: Frost-Ringe (2 138–2 298 sichtbare Farben), Thunder-Seal-Siegel
(49–50 % Halbtransparenz), Flail-Einschlag (3 286 Near-White-Pixel),
Eternal-Winter-Aura (bis 47 % Halbtransparenz). Das ist die Ursache der
weichen Kanten/weißen Kapseln.

### In-Game-Vorher-Beleg (echter Renderpfad, Minute 25, 1280×720)

`node scripts/m11-fx-zielbild-ad-probe.mjs --tag=vorher` (bestehende Probe,
nur gelesen): Zielszene m25, 300 Gegner, 30 echte Gegner-Sheets,
Sprite-Atlas ready 59/59, **0 JS-Fehler**, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (iGPU, kein
SwiftShader).

- `~/games/.evidence/m11-render3d-fx-zielbild-abnahme/gruppe-vorher-waffen.png`
  (6 Waffen im Spielgeschehen) und `gruppe-vorher-evo.png`,
  `sheet-vorher-{waffen,evo}.png`, `still-vorher-<id>.png`,
  `m11-fx-zielbild-ad-vorher.json` (Tore: alle PASS, 0 Fehler).
- Sicht: Frost-Ring rechts und der weiße Blitz-/Aura-Saum unten sind breite
  weiche Leuchtflächen; Ember-Kern ein weißer Punkt — genau der AD-Befund.

## K1-Fix-Korridor (vor der Nachher-Messung festgelegt)

Für alle 83 Dateien (nach Rebake) — identisch in K3-Nachweis und K4-Test:

1. 128×128, RGBA8, Dateiname/Raster (`-fN`) unverändert, keine Datei fehlt.
2. sichtbare Farben ≤ 8 (Palette aus dem Sprite selbst, kein Dithering).
3. halbtransparente Pixel (0 < a < 255) == 0.
4. kein Pixel mit Rec.709-Luma > 250.
5. Alpha-BBox (a ≥ 128) je Achse innerhalb ±15 % der Vorher-BBox.

Damit vergleichbar bleibt, wird die Vorher-BBox auf demselben 128er-Raster mit
derselben Schwelle (a ≥ 128) gemessen. Tritt ein Sprite aus dem Korridor, wird
es NICHT per Hand nachgebessert; der Ausreißer wandert mit Zahl in diese Doku
(Test-Vertrag bleibt).

## K2/K3 — Rebake

`scripts/m11-fx-atlas-pixel-rebake.mjs --bake --src=…/source-512 --dst=public/v2/fx`:

1. Area-Downsample 512 → 128 (alpha-gewichtet, 4×4-Box, exakt).
2. Palette ≤ 8 Töne: Seeds = Kern-Ton (hellste 3 %), Akzent-Ton (gesättigtste
   5 %), dominantester Ton; Rest per Median-Cut (größte Farb-Range,
   gewichteter Median). Keine Interpolation zwischen Tönen — jeder Pixel wird
   dem nächsten Palettenton zugeordnet (kein Dithering).
3. Luma-Deckel 250: jeder Palettenton wird kanalweise abgedunkelt, bis
   Rec.709-Luma ≤ 250 (Near-White-Korridor; Kern bleibt als hellster Ton).
4. Harte Alpha-Kante: a ≥ 128 → 255, sonst 0; transparente Pixel RGB = 0.
5. PNG RGBA8 128×128 (eigener Encoder, zlib level 9).

(Temporärer Probelauf vor dem echten Bake: 83/83 Verstöße 0, danach echte
Dateien geschrieben und nachgemessen — siehe K3.)

**Determinismus-Beleg (K2):** zwei unabhängige Bake-Läufe (Temp-Ziel
`~/tmp/…/dst` und echt `public/v2/fx`, gleiche Quelle `source-512/`, gleiche
Skriptversion) ergeben **byte-identische** 83 Dateien:
`diff <(sha256sum …/dst/*.png|sort) <(sha256sum public/v2/fx/*.png|sort)` = 0
Zeilen. Kein RNG, stabile Sortier-Tiebreaker (r,g,b), Median-Cut deterministisch.

## K3-Nachweis (nach Bake)

Siehe `## K3-Ergebnis` unten (nach dem Lauf ergänzt).

## K4 — Test-Pin

`tests/render3d-fx-atlas-pixel.test.ts` (Byte-Read/zlib, kein WebGL) pinnt
Korridor 1–5 für alle 83 Dateien und die Vorher-BBox-Tabelle (±15 %). Der Test
läuft ohne Renderer (`npx vitest run tests/render3d-fx-atlas-pixel.test.ts`).

## Offener Hebel (fremder Claim, NICHT hier editiert)

Der Rebake macht die Datei 128er-Pixel-Art; die letzte Weichheit kommt aus dem
**Textur-Filter** in `src/render3d/fx.ts` (`loadFxSpriteAtlas`):
`tex.magFilter = THREE.LinearFilter` interpoliert zwischen Texeln, obwohl im
Spiel ~2,7–3,6 Bild-px auf einen Texel fallen. Konkreter Hebel (eine Zeile,
fremde Lane `m11-perf-endgame-burst-budget`): `tex.magFilter =
THREE.NearestFilter` (minFilter Linear lassen, sonst Shimmer bei Verkleinerung)
→ harte Texel-Blöcke statt interpolierter Kanten, erwartet: Mixel-freie Kante
auch bei > 1 Bild-px/Texel, ohne Tile-/UV-Änderung. Zusätzlich wäre
`ctx.imageSmoothingEnabled = false` beim Blit nach dem Rebake wirkungslos
(128 → 128 ist 1:1), kann also mit demselben Edit entfernt werden. Als Zeile
in `~/games/.dispatch/requests.md` gemeldet (K5).

## Belege/Dateien

- Werkzeug: `scripts/m11-fx-atlas-pixel-rebake.mjs`
- Test: `tests/render3d-fx-atlas-pixel.test.ts`
- Sprites: `public/v2/fx/*.png` (83, 128×128)
- Belege (nicht in git): `~/games/.evidence/m11-render3d-fx-atlas-pixel/`,
  In-Game-Shots: `~/games/.evidence/m11-render3d-fx-zielbild-abnahme/`
- Abnahme-Bilder in git: `shots/abnahme/m11-fx-atlas-pixel-*.png`
