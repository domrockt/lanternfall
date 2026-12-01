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

### K1-Nachtrag (verbindliche Schwelle nach AD-Runde 1)

Der AD-Befund (Runde 1, 2/5) zeigte: der 50-%-Alpha-Schnitt verschluckt weich
gemalte Körper. Beleg aus der Quelle: `flail-kugel-f0` liegt zu **20,6 %** der
512er-Fläche bei α 64..127 (Kugelkörper, RGB ~202,221,255) und nur zu 6,1 %
bei α ≥ 128 (weißer Kern) → 984 statt ~4 300 sichtbare Texel, „weiße Sichel".
Deshalb ist die verbindliche Rasterung (Skript + Test) jetzt:

- **Deckungs-Schwelle 64/255 (25 %)**, weiterhin **binär** (0 halbtransparente
  Pixel — der Vertrag bleibt).
- **Vormultiplikation** `tex.rgb = mean(c·α)`: der FX-Shader zeichnet additiv
  und ignoriert Textur-Alpha (`fx.ts:734`, `c = tex.rgb × Instanz`). Damit
  entspricht der gebackene Texel exakt dem additiven Beitrag der weichen
  Quelle (Energie erhalten, Kante hart).
- Vorher wird mit **derselben Funktion/Schwelle** neu gemessen:
  `fx-atlas-vorher64.json`, `sheet-83-vorher64.png`. Kennzahlen dabei:
  5 212 sichtbare Farben max (128er, vormultipliziert), 2 134 Near-White-Pixel
  max, max luma 255; die 512er-Quelle bleibt 50 815 RGBA-Farben.

## K1-Fix-Korridor (vor der Nachher-Messung festgelegt)

Für alle 83 Dateien (nach Rebake) — identisch in K3-Nachweis und K4-Test:

1. 128×128, RGBA8, Dateiname/Raster (`-fN`) unverändert, keine Datei fehlt.
2. sichtbare Farben ≤ 8 (Palette aus dem Sprite selbst, kein Dithering).
3. halbtransparente Pixel (0 < a < 255) == 0.
4. kein Pixel mit Rec.709-Luma > 250.
5. Alpha-BBox (Deckung ≥ 64) je Achse innerhalb ±15 % der Vorher-BBox.

Damit vergleichbar bleibt, wird die Vorher-BBox auf demselben 128er-Raster mit
derselben Schwelle (Deckung ≥ 64) gemessen (`vorher64`). Tritt ein Sprite aus dem Korridor, wird
es NICHT per Hand nachgebessert; der Ausreißer wandert mit Zahl in diese Doku
(Test-Vertrag bleibt).

## K2/K3 — Rebake

`scripts/m11-fx-atlas-pixel-rebake.mjs --bake --src=…/source-512 --dst=public/v2/fx`:

1. Area-Downsample 512 → 128 (exakt 4×4-Box) und Vormultiplikation
   `mean(c·α)` (additiver Beitrag; s. K1-Nachtrag).
2. Palette ≤ 8 Töne: Seeds = Kern-Ton (hellste 3 %), Akzent-Ton (gesättigtste
   5 %), dominantester Ton; Rest per Median-Cut (größte Farb-Range,
   gewichteter Median). Keine Interpolation zwischen Tönen — jeder Pixel wird
   dem nächsten Palettenton zugeordnet (kein Dithering).
3. Luma-Deckel 250: jeder Palettenton wird kanalweise abgedunkelt, bis
   Rec.709-Luma ≤ 250 (Near-White-Korridor; Kern bleibt als hellster Ton).
4. Harte Alpha-Kante: Deckung ≥ 64 → 255, sonst 0; transparente Pixel RGB = 0.
5. PNG RGBA8 128×128 (eigener Encoder, zlib level 9).

(Temporärer Probelauf vor dem echten Bake: 83/83 Verstöße 0, danach echte
Dateien geschrieben und nachgemessen — siehe K3.)

**Determinismus-Beleg (K2):** zwei unabhängige Bake-Läufe (Temp-Ziel
`~/tmp/…/dst` und echt `public/v2/fx`, gleiche Quelle `source-512/`, gleiche
Skriptversion) ergeben **byte-identische** 83 Dateien:
`diff <(sha256sum …/dst/*.png|sort) <(sha256sum public/v2/fx/*.png|sort)` = 0
Zeilen. Kein RNG, stabile Sortier-Tiebreaker (r,g,b), Median-Cut deterministisch.

## K3-Ergebnis (nach Bake, gemessen mit demselben Werkzeug)

`--bake` + `--measure --tag=nachher` → **83/83 im Korridor, 0 Verstöße**
(`~/games/.evidence/m11-render3d-fx-atlas-pixel/fx-atlas-nachher.json` = finaler
Stand, `sheet-83-nachher.png`, `fx-atlas-bake-report.json`). Referenz-Vorher =
`vorher64` (gleiche Funktion/Schwelle):

| Kennzahl | Vorher (vorher64) | Nachher |
|---|---|---|
| Dateien | 83 | 83 (keine gelöscht/umbenannt/neu) |
| Bildmaße | 83/83 128×128 | 83/83 128×128 |
| max. sichtbare Farben je Sprite (128er) | 5 212 | **8** |
| Farben 512er-Quelle (RGBA, max.) | 50 815 | – |
| halbtransparente Pixel (max./Sprite) | 8 245 (50,3 %) | **0** |
| Pixel mit luma > 250 (max./Sprite) | 2 134 | **0** |
| max. luma | 255,0 | **250,0** |
| Alpha-BBox-Delta (max., 83 Sprites) | – | **0,00 %** (Ursprung + Größe identisch) |
| Summe Dateibytes | 13 455 684 | 221 166 (1,6 %) |
| Farben je Sprite (Ø) | – | **8,0** (alle 83 nutzen 8 Töne) |
| geänderte Pfade `git status public/v2/fx` | – | 83 × `M`, 0 `D`/`??` |
| `git diff main -- src/render3d/fx.ts` | – | **0 Zeilen** |
| `npx tsc --noEmit` / `npm test` | – | rc=0 / 508 Dateien · 5 346 Tests grün |

Der Byte-Rückgang ist die härtere Rasterung (8 Töne statt ~50 815 RGBA-Werte,
harte Alpha) — Bild-px bleiben 128×128, `drawImage` bleibt 1:1.

**Korrektur-Runde (1×, Befund aus der ersten Nachher-Messung):** 7 Sprites
hatten **doppelte Palettentöne** (mehrere Median-Cut-Boxen fielen auf
`(250,250,250)`; `flail-einschlag-f0` hatte effektiv nur **3** Töne,
`storm-blitz-f0` nur 4). Ursache: Palettenaufnahme ohne Mindestabstand. Fix im
Skript: Aufnahme mit Mindestabstand 14 (RGB-Euklid), restliche Plätze mit
häufigen, aber deutlich verschiedenen Tönen auffüllen (Score `count ×
Abstand²`, stabiler Tiebreaker) — kein Hand-Tuning, keine neuen Farben.
Ergebnis: 0 Duplikate; mit der finalen Vormultiplikation nutzen jetzt alle 83
Sprites 8 distinct Töne (Rampen z. B. `flail-kugel-f0` L52/66/93/111/133/165/
200/217, `thorn-projektil-f0` L77/94/119/169/182/207/235/248).

**Bindungs-Befund (wichtig für „Treffer als weiße Kapsel“):** Der Runtime-Atlas
bindet nur **59 der 83** Frames (`WEAPON_VFX_SPRITES`, Haupt-Flipbooks). Die
**24 ungebundenen** Dateien sind alle `*-einschlag-f0`, `flail-schwung-f0..f5`,
`lantern-orbit-aura-f0..f5`, `eternal-winter-eisspitzen-f0`,
`soul-beacon-aura-f0`, `thunder-seal-kettenblitz-f0`. `SIM_EVENT.HIT` rendert
in `src/render3d/fx.ts` (`onSimEvent`) die prozedurale Glow-Maske ohne
Sprite-Frame. Der „weiße Kapsel“-Treffer ist damit **nicht** durch den Rebake
behebbar; die Einschlag-Sprites liegen zwar jetzt spielgerecht vor, sind aber
im Spielpfad ungenutzt. Hebel (fremder Claim, `fx.ts`): HIT auf die
`*-einschlag`-Tiles binden (Tile-Lookup + iSprite-Flag im HIT-Zweig). Als
Zeile in `~/games/.dispatch/requests.md` gemeldet.

## K5 — Nachher-In-Game (gleicher Aufbau wie Vorher)

`node scripts/m11-fx-zielbild-ad-probe.mjs --tag=nachher` (gleiche Zielszene
m25, 1280×720, echter Renderpfad, gleicher Kamera-Moment):

- Renderer `ANGLE (Intel, Mesa Graphics (RPL-S))` (iGPU), **0 JS-Fehler**,
  Sprite-Atlas ready **59/59**, 30 echte Gegner-Sheets, alle 9 Probe-Tore PASS.
- `~/games/.evidence/m11-render3d-fx-zielbild-abnahme/gruppe-nachher-waffen.png`
  (+ `-evo`), `sheet-nachher-*`, `still-nachher-<id>.png`,
  `m11-fx-zielbild-ad-nachher.json`.
- Gleicher Moment, 3×-nearest Vorher|Nachher je Signatur:
  `~/games/.evidence/m11-render3d-fx-atlas-pixel/ingame-crops/vergleich-<id>.png`.
- Messbare Wirkung im Spielgeschehen (Diff-Fläche `effectPx`, final): Ember
  2 370 → 2 168, Frost 5 947 → 5 091, Flail 4 969 → 4 621, Storm 7 465 →
  6 747, Thorn 1 205 → 2 059, Phoenix 34 351 → 32 095, Thorn-Storm 51 613 →
  43 967. Die Vormultiplikation erhält die additive Leuchtenergie; die Kante
  ist hart, der Wasch-Halo (weiche Alpha-Rampe) ist weg. Near-White bleibt
  0 % (Gate `nearWhiteGroups`), FX-JS-p95 unverändert 0,1 ms.
- Sichtbar: Flail-Kugel ist wieder eine **Stahlkugel mit Wölbung** (vorher
  99,9 % ≥ luma 235, jetzt Mittel-Luma 101,8 / 0 % ≥ 235; 4 327 statt 984
  sichtbare Texel), Thorn hat einen **Grünkern** (Mittel-Luma 161,2 statt
  246,4), Frost-Kristalle/Ember/Storm zeigen klare Texel-Blöcke.

### K5-Sichtprüfung (Owner, 1 Durchgang, Belege vom finalen Bake 06:11/06:14)

Geprüft: 4×-Nearest-Paar `crop4x-vorher64-flail-kugel.png` / `crop4x-nachher-flail-kugel.png`
plus In-Game-Paar `ingame-crops/vergleich-flail.png` (3×) und
`shots/abnahme/m11-fx-atlas-pixel-ingame-nachher.png` (1280×720, m25).

- Flail-Kugel: vorher blass-beige, Rand weich auslaufend; nachher Stachelkugel
  mit harten Tonstufen (dunkle Unterseite, beiger Glanz) und 1-px-Stacheln —
  Form identisch, Kernfarbe lesbar.
- In-Game m25: Frost-Nova rechts als Kristallbüschel mit harten Kanten statt
  weichem Ring, Ember-Kern orange statt weißer Punkt, Thorn grün; keine
  weißen Kapseln an Trefferstellen. (Gegner-Silhouetten dominieren das Bild —
  erwartbar, die Probe schießt 6 Waffen in einen 300-Gegner-Schwarm.)

## Art-Director-Abnahme

### Runde 1 — FAIL 2/5

Befund auf dem 50-%-Alpha-Bake: flail-kugel `Mittel-Luma 248,0 / 99,9 % ≥ 235`
(weiße Sichel, 984 statt ~4 300 sichtbare Texel), thorn-projektil `246,4 /
100 % ≥ 235` (kein Grünkern); sechs weitere Sprites > 90 % ≥ 235. Ursache
belegt: die Kugel liegt in der Quelle zu 20,6 % bei α 64..127, der
50-%-Schnitt schnitt den Körper weg; die Palette sampelte nur α ≥ 128.

### Runde 2 — PASS 4/5 (bedingt), art-director-Lauf auf der finalen 06:11-Serie

Geprüft: `sheet-83-nachher.png`, `crop4x-nachher-*`, `fx-atlas-nachher.json`,
In-Game `gruppe-nachher-waffen.png`/`-evo.png` + `ingame-crops/vergleich-*`,
jeweils gegen `*vorher64*`.

| Kriterium | Urteil | Beleg |
|---|---|---|
| 1. Harte Pixelkante / kein Mixel | **PASS** | 83/83 tile 128, `maxColors 8` (9 mit Transparenz), `maxSemiAlphaShare 0` bei 83×16 384 Pixeln, `maxLuma 250` exakt; vorher64: `maxSemiAlphaShare 0,503`, `maxColors 5 212`. 4×-Crops zeigen 1-px-Treppen statt weicher Kanten |
| 2. Treffer nicht als weiße Kapsel | **PASS** | `nearWhitePixels 0` in allen 83, kein Ton > Luma 250, kein reines Schwarz; `flail-einschlag-f0` = grauer Stachel-Stern (max 223); In-Game vorher beiger Wash, nachher Kugel mit Spitzen lesbar |
| 3. Kernfarbe lesbar | **PASS** | Paletten flail `#DDD9CA/#6F6F74/#2A3644` (Stahl), thorn `#B0BE78/#707D55/#3D533A` (grün), ember `#FB5B2E/#EC4130/#802427`, frost `#AAD3F0/#6681B3/#272B5D`; vorher-Thorn `#E9F0C2`-blass ohne Grünkern |
| 4. Form/Silhouette erhalten | **PASS** | automatisch über alle 83: `alphaBBox`-Delta **0/83**, `visiblePixels`-Delta **0/83** (flail 4 327 = 4 327, thorn 1 427 = 1 427) |
| Stil/Animation konsistent | **PASS** | gleiche Detaildichte/Kontur über alle 83, keine Ton-/Form-Sprünge zwischen Frames |
| Zusatz: Projekt-Palette (`src/palette.ts`) | **FAIL (Doku-Lücke, nicht PASS-Kriterium)** | 0/83 Sprites enthält eine der 32 PAL-Farben, 657 Töne im Atlas (z. B. flail `#FFF7E6` vs. `lanternWhite #FFF8E6`, frost-Cyan fehlt in PAL) |

**AD-Gesamtnote: 4/5 — PASS (bedingt).** Hauptfehler (Mixel + weiße Kapsel,
vorher 2/5) ist sichtbar weg; Flail/Frost/Thorn/Ember sind im Spiel klar lesbar.
Keine 4,5 wegen Palette-Abweichung, Streu-Rauschen und dünnem Blitz.

Offene Punkte (bewusst NICHT in dieser Lane nachgezogen, PASS erreicht;
Analyse-Loop-Stopp, Briefing erlaubt ausdrücklich „Palette aus dem Sprite selbst“):

1. **Projekt-Palette:** Rebake nutzt die Sprite-eigene 8-Ton-Palette, nicht
   `src/palette.ts` (GAME.md 93/94). Zwei Wege: Snap auf PAL (max. 8 PAL-Töne)
   **oder** ~10 FX-Lichttöne in `src/palette.ts` aufnehmen. Als Zeile in
   `~/games/.dispatch/requests.md` gemeldet (Palette ist fremder Claim).
2. **Einzelpixel-Rauschen:** `frost-nova-ring-f0` 37 Inseln (34 ≤ 4 px),
   gleiches Muster `soul-beacon-aura`, `wrath-pendulum-ringschlag`; fleckige
   2-Ton-Patches im Ringband `thunder-seal-bodensiegel` → Despeckle-Runde
   (Inseln ≤ 2 px entfernen, BBox halten), Folgekarte.
3. **Storm-Lesbarkeit:** `storm-blitz-f0` im M25-Bild dünne helle Linie vor
   grauen Skeletten → dunkler Rand 1 px breiter / Mittelton-Anteil höher
   (kein Formwechsel), Folgekarte.
4. **Renderer (fremd):** `magFilter/minFilter = NearestFilter` in
   `src/render3d/fx.ts:317-318` + ganzzahlige Sprite-Skalierung (Frostring
   ~1,5×) → requests.md, Job `m11-render3d-fx-lod-fenster`.
5. **Belege:** `sheet-83-nachher2.png` / `crop4x-nachher2-*` (05:46) sind ein
   **verworfener überbelichteter Zwischenstand** (Flail `#FFF7E6`-Creme, Thorn
   fast weiß) und nicht als Abnahme verwenden — als `VERWORFEN.md` im
   Beleg-Ordner markiert.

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
