# Lane m11-assets-waffen-fx-sprites (Dom 2026-11-30T07:50Z Punkt 2, Grafik-Todo 3.1/3.2)

Ziel: Jede der 12 Waffen-/Evo-Signaturen bekommt **gemalte Effekt-Sprites** (Projektil,
Einschlag, Aura-/Flipbook-Frames) über die Forge (`kind: picture`, 512 px, Varianten),
kombiniert mit Licht/Bloom aus dem Renderer. Vorbild `Wissen/zielbild/REF-effekt-winter.png`
(Kranz facettierter Eiskristalle — gemalte FORM statt additiver Radial-Blob, fx-shapes
K4-Abnahme Note 2/FAIL). Element-Farben sind belegt korrekt (kuehl-chroma c06067b2),
es fehlt nur die Form.

**Nicht Teil der Lane:** Bindung/Verbrauch (`src/render3d/fx.ts`, `weaponsVfx.ts`,
`palette.ts`, `post.ts` bleiben unberührt — fx.ts-Verbrauchs-Job schneidet die
Disponentin separat). Keine Spielverhaltensänderung.

## K1 — Spec-Tabelle (12 Signaturen)

Farbquellen (nur gelesen, nicht geändert): `src/palette.ts` (PAL/C), `src/gfx/gen-fx.ts`
(`WEAPON_SHOT_SIGNATURES.core`, `EVOLUTION_SIGNATURES.palette [Haupt, Sekundär, Kern]`),
`src/data/weapons.ts` / `evolutions.ts` (`iconColor`). Hex-Werte = gepinnte Palette.

### Waffen ×6 (Grafik-Todo 3.1)

| Waffe | Element | Farben (PAL-Index → Hex) | Sprite-Arten | Form-Idee (REF-effekt-winter + ZIELBILD) |
|---|---|---|---|---|
| ember (Glutfunke) | Feuer | core 17 `#a84a21`, Rampe 14→16→18→19 (`#4d2214`,`#7a331a`,`#cf6b26`,`#ef9130`), Akzent 20 `#ffb84d` | projektil, einschlag, flipbook 4 (Funkenflug) | Gemalter Glut-Komet: kernig-gezackter Tropfen mit dunkler Glut-Unterseite und hellem flameBright-Kern, losgerissene Funken-Splitter hinterher; Einschlag = sternförmiger Splitter-Burst. Warm gegen kalte Nacht (ZIELBILD-Laternenlicht). |
| flail (Kettenflegel) | Eisen/Knochen-Stahl | core 11 `#d9ddcd`, Rampe 8→10→11 (`#8fa0a6`,`#b8c4c2`,`#d9ddcd`), Kante 0 | kugel, schwung (Flipbook 6), einschlag | Gemalte Eisenkugel mit N/S-Spikes und Knochenstahl-Glanzpunkt (bestehende SSOT fortführen); Schwung = fächerförmiger Klingen-Wisch mit facettierten Kanten (wie Kristallkranz, nur stahlgrau), Tinte-Kontur. |
| frost (Frostnova) | Eis | core 5 `#2a3547` + Rim 9 `#8fa0a6`, Rampe 5→6→9→13 (`#2a3547`,`#3a4a5c`,`#8fa0a6`,`#fff8e6`) | nova-ring (Flipbook 8), einschlag | **Direktes REF-Zitat:** Kranz spitzer, facettierter Eiskristalle um ein leeres Zentrum — jeder Splitter mit hellerer Facetten-Kante und paleMist-Rim, kleine Eis-Punkte drumherum. Kein weicher Blob. |
| thorn (Dornensalve) | Dorn/Moor | core 31 `#6f9b58`, Rampe 28→29→30→31 (`#16261e`,`#22382a`,`#3d5a38`,`#6f9b58`) | projektil, einschlag | Gemalter Dorn: gebogene, spitze Splitter-Form mit dunkler Moor-Rückseite und hellem marshLight-Blattrand; Einschlag = Splitter-Kranz wie REF-Kristalle, nur moosgrün. |
| storm (Sturmrune) | Blitz | Kern 12 `#f2edd8` + 13 `#fff8e6`, Rim 9 `#8fa0a6`, Tiefe 7 `#4e5f6e` (SSOT thunder_seal-Palette [12,9,7]) | blitz (Flipbook 4), einschlag | Gemalter Blitz-Bolt: gezackte Fieder mit candleWhite-Kern, paleMist-Saum, tiefer fogBlue-Randbahn; Einschlag = Blitz-Fächer am Boden, keine Kreis-Form. |
| lantern (Geisterlaterne) | Geisterlicht | core 20 `#ffb84d`, Rampe 16→17→20→22 (`#7a331a`,`#a84a21`,`#ffb84d`,`#ffeeb0`) | orb, orbit-aura (Flipbook 6) | Gemalter Laterne-Wisp: Flammenzungen-Form (kein Kreis) mit amberem Kern und glow-Saum, kleine schwebende Lichtpunkte wie im ZIELBILD (Feenstaub um die Laterne). |

### Evolutionen ×6 (Grafik-Todo 3.2)

| Evo | Element | Farben (palette [Haupt, Sekundär, Kern]) | Sprite-Arten | Form-Idee |
|---|---|---|---|---|
| phoenix (Phönixschwarm) | Feuer-Vogel | [20 `#ffb84d`, 18 `#cf6b26`, core 19 `#ef9130`] | vogel (Flipbook 8), einschlag + brandfläche | Gemalter Feuervogel: ausgebreitete Schwingen aus Flammenzungen-Splittern, hellster Kern auf Brust/Kopf; Einschlag = Flammen-Explosion mit losgelösten Schwingen-Splittern, Brandfläche als unregelmäßige Glut-Flecken-Platte. |
| wrath_pendulum (Zornpendel) | Goldener Ring-Schlag | [21 `#ffd77a`, 20 `#ffb84d`, core 16 `#7a331a`] | ring-schlag (Flipbook 6), einschlag | Gemalter Ring-Schlag: expandierender Ring aus keilförmigen Gold-Segmenten (Kristallkranz-Anordnung, warm), dunkle emberBrown-Unterseite je Keil, kein weicher Kreis. |
| eternal_winter (Ewiger Winter) | Frost-Aura | [9 `#8fa0a6`, 6 `#3a4a5c`, core 11 `#d9ddcd`] | aura (Flipbook 8), eisspitzen-ring, einschlag | **REF-effekt-winter als Primär-Referenz:** dauerhafte Aura = bodennaher Kranz facettierter Eiskristalle (variierend, nicht rotierungssymmetrisch) + aufreibende Eisspitzen; kaltes paleMist/boneLight gegen warme ZIELBILD-Akzente. |
| thorn_storm (Dornensturm) | Dornen-Wirbel | [30 `#3d5a38`, 31 `#6f9b58`, core 20 `#ffb84d`] | wirbel (Flipbook 8), einschlag | Gemalter Wirbel: spiraliger Kranz aus gebogenen Dorn-Splittern in alle Richtungen, amberer Kernpunkt als Wirbel-Zentrum, Durchschlag ∞ = lange überlappende Splitter-Spuren. |
| thunder_seal (Gewittersiegel) | Blitz-Siegel | [12 `#f2edd8`, 9 `#8fa0a6`, core 7 `#4e5f6e`] | boden-siegel (Flipbook 4), kettenblitz-Segment | Gemaltes Boden-Siegel: runenartiges Kreis-Siegel mit Blitz-Rissen (facettierte Risse wie REF-Kristallkanten), candleWhite-Kernlinien; Kettenblitz = geknicktes Segment mit Fiedern. |
| soul_beacon (Seelenleuchtfeuer) | Seelen-Orb | [11 `#d9ddcd`, 8 `#8fa0a6`, core 5 `#2a3547`] | seele (Flipbook 6), aura | Gemalte Seelenflamme: aufrecht flackernde Geisterzungen-Form (Kerzenflamme, kein Kreis), boneLight-Kern, mist-Saum, kleine abgetrennte Seelen-Punkte wie ZIELBILD-Feenstaub. |

### Baking-Vertrag (K2/K3, Regel 21:45Z — eine Pixeldichte für alles)

- Forge `kind: picture`, `px: 512`, `variants: 4` je Sprite-Art; `pin_colors` = Hex-Werte
  aus der Tabelle (nur Farben, die die Quelle hat).
- Hintergrund rein schwarz im Prompt; Nachbearbeitung: Schwarz → Alpha, Downsample auf
  512 px, Skript einmalig (~/tmp, max 2 Iterationen).
- Flipbook-Frames: Forge liefert je EIN gemaltes Key-Sprite; Frames 4–8 werden deterministisch
  abgeleitet (Rotation/Scale/Helligkeitsrampe) — Lehre pixel-asset-gen Regel 3 (Forge produziert
  keine konsistenten Frames).
- Ablage `public/v2/fx/<waffe/evo>-<art>-<frame>.png`; Frames `...-f0.png`…`-fN.png`
  (Key-Sprite = f0). Rezepte `assets/recipes/fx/<name>.json`.
- Vorrang K2 (im Spielgeschehen auffälligst): ember, frost, flail, storm, phoenix,
  eternal_winter. K3: thorn, lantern, wrath_pendulum, thorn_storm, thunder_seal, soul_beacon.
- K4: art-director je Signatur ≥ 4/5 gegen REF-effekt-winter.png + ZIELBILD; Element auf
  einem Standbild ohne Beschriftung erkennbar (Dom-Regel 02:00Z). Kontaktbögen nach
  `shots/abnahme/`.

## Status

- K1 Spec-Tabelle: fertig (Commit edaa433e).
- K2 Forge-Bake Hälfte 1: **fertig** — 6/6 Signaturen (ember ce823ada, frost eea6eed0,
  flail 8e95064d, storm 1f70cc2e, phoenix cc76f2b7, eternal_winter a06cdd58).
  26 PNGs in `public/v2/fx/`, 512 px RGBA, Namensschema `<sig>-<art>-f<N>.png`
  (Key-Sprite = f0). Varianten-Wahl je Kontaktbogen (montage.py), Befunde:
  alle 14 Jobs brauchbar (kein Re-Bake nötig), Auswahl je bestes Key-Sprite
  (Details in den Commit-Messages). Forge-Job-IDs 20261130-085434-fx-*.
- K3 Forge-Bake Hälfte 2: **fertig** — thorn 7f7468cb, lantern 5489b2a5,
  wrath_pendulum 72563fd0, thorn_storm 39ffa3f1, thunder_seal 93384888,
  soul_beacon f0ddf357. 83 PNGs gesamt in `public/v2/fx/` (512 px RGBA,
  13,5 MB lossless optimiert). 2 Duplikat-Jobs (Glob-Doppelmatch beb8/4b63)
  ignoriert — Lehre: Rezepte-Globs künftig einzeln listen.
- K4 art-director-Abnahme: **PASS 12/12** (ø 4,1/5). Waffen ø 4,2 (ember 4,
  frost 5 = Referenzniveau, flail 4, storm 4, lantern 4, thorn 4); Evolutionen
  ø 4,0 (phoenix 4, eternal_winter 4 = stärkster Bogen/direktes REF-Zitat,
  wrath_pendulum 4, thorn_storm 4, thunder_seal 4, soul_beacon 4). "Muss neu:
  nichts." Kriterium 1 (gemalte facettierte Form statt additiver Radial-Blob)
  für alle 12 erfüllt — der fx-shapes-K4-FAIL (Note 2) ist damit behoben.
  Kontaktbögen: `shots/abnahme/m11-assets-waffen-fx-sprites-<sig>.png` (12),
  Kopien in `~/games/.evidence/m11-assets-waffen-fx-sprites/abnahme/`.

## Optionale Nachbesserungen (AD-Minors, nicht blockierend — Polier-Karte)

storm-einschlag-Kern facetieren; lantern-orb kühlerer Rim (liest sich als
Fackel); thorn dunkle Stufe satter; ember-projektil Kern-Facetten schärfen;
flail-einschlag Glutkern mit Spec abgleichen; phoenix-einschlag Braunflecken +
Mini-Vogel beruhigen; wrath-pendulum wärmeres Amber + Segment-Variation;
thunder-seal Kernkante beruhigen + Runen definieren; eternal-winter-aura
Krater-Innenfläche beruhigen; soul-beacon-aura Verbindungskreis aufhellen;
thorn-storm Schatten entsättigen Richtung marsh.

## Offene Punkte / Übergaben

- **Bindung nicht Teil dieser Lane** (Absprache): die 83 Sprites liegen
  ungebunden in `public/v2/fx/`; der fx.ts-Verbrauchs-Job (Disponentin) bindet
  sie (additiv + Bloom). Keine Edits an `src/render3d/fx.ts`, `weaponsVfx.ts`,
  `palette.ts`, `post.ts` — bestätigt, keine dieser Dateien angefasst, keine
  Spielverhaltensänderung, `npx tsc --noEmit` grün, keine src-Änderungen.
- Flipbook-Frames deterministisch aus dem Key-Sprite abgeleitet
  (Rotation/Puls/Fade, `~/tmp/m11-assets-waffen-fx-sprites/fxfx.py`) — Forge
  liefert keine konsistenten Frames (Lehre pixel-asset-gen R3).
