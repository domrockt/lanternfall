# Lane m11-worldgen-schilf-ramp-bind — In-Game-Schilf-Farben an die gepinnte Rampe

Datum: 2026-11-29 · Branch: `m11-worldgen-schilf-ramp-bind` · Karten #22005–#22008 ·
Owner: env-artist (Theo). Folge-Lane zu m11-worldgen-schilf-farbe (Rampe gepinnt,
lane-done 15:25Z) und m11-worldgen-schilf-preview (Preview-Atlas an Rampe, Merge
c1b0994d in main 16:03Z).

## K1 — Verbraucher-Klärung (#22005)

Woher bekommt die In-Game-Welt ihre Schilf-/Grasbüschel-Farben? **Belegt mit Datei+Zeile:**

1. **In-Game-Verbraucher = `DetailLayer`, `src/render3d/details.ts`:**
   - Import Z. 13: `import { makeSpriteAtlas, … } from "../worldgen/preview/textures";`
   - Z. 921: `const atlas = makeSpriteAtlas();` → DataTexture → `buildDetailMesh(…)`.
2. **Die Farbe entsteht im Atlas-Maler `src/worldgen/preview/textures.ts`:**
   - `makeSpriteAtlas()` Z. 217, malt `paintTuft` (Z. 254) und `paintReed` (Z. 304).
   - `paintTuft` Z. 261: Halmfarbe je Halm via `schilfTintFor("detail_tuft", …, SCHILF_ATLAS_SEED)`.
   - `paintReed` Z. 312: Halmfarbe je Halm via `schilfTintFor("detail_reed", …, SCHILF_ATLAS_SEED)`.
3. **Rampe = gepinnt in `assets/world/detail-set.ts`:** `SCHILF_RAMP` Z. 113,
   `schilfTintFor` Z. 158, `SCHILF_TINT_RECIPES = ["detail_tuft","detail_reed"]` Z. 121.
4. **Kein gebackenes Rezept:** `assets/recipes/props/moor-schilf.json` existiert, aber kein
   `moor-schilf.glb` in `public/v2/props/`, keine Referenz in `src/render3d` (grep 0 Treffer
   außer der Rezept-JSON) → Rezept bleibt ungebacken/unplatziert, kein Verbraucher.
5. **Kein Instanz-Tint im Shader:** `src/render3d/details.ts` hat keinen per-Instanz-Farb-
   Attribut-Pfad für Details (grep instanceColor/vertexColors/aTint → 0 Treffer); der Atlas
   ist die einzige Farbquelle. Preview und Spiel teilen denselben Atlas.

**Befund:** Es gibt genau EINEN Schilf-/Büschel-Farbverbraucher (den gemeinsamen Spiel-Atlas).
Die Verdrahtung der Rampe in `paintTuft`/`paintReed` ist bereits mit Merge 9fbeb561
(`M6-m11-worldgen-schilf-preview: #21532 paintTuft/paintReed auf SCHILF_RAMP (schilfTintFor)
umgestellt`) im Base dieser Lane — die "offene Verdrahtung" aus dem Teamchat (bd4afe, 15:25Z)
war vor dem Preview-Merge (16:03Z) gemeint. Diese Lane prüft die 1:1-Verdrahtung und liefert
den In-Game-Vorher/Nachher-Beleg.

## K2 — 1:1-Verdrahtung geprüft (#22006)

- `textures.ts` importiert `schilfTintFor` (Z. 11) — **keine Duplikat-Rampe, keine neuen
  Farben**; alle Pixelfarben ⊆ `SCHILF_RAMP` (+ Kolben `PAL[16]`/`PAL[17]`, Basis `PAL[28]`
  mossNight, die Bestandteil der Rampe ist) — gepinnt durch
  `tests/schilf-preview-farbe.test.ts` (5 Tests) und `tests/worldgen-schilf-farbe.test.ts`
  (8 Tests): **13/13 grün** (Lauf in dieser Lane, 17:11Z).
- `SCHILF_ATLAS_SEED = 0x5eed1` (Z. 245) fest → deterministisch; Determinismus-Tests grün.
- Kein Rezept-Bake nötig (K1 Punkt 4) — kein Werkzeug-Bitten, 0 von 2 Bake-Anläufen verbraucht.

## K3 — Vorher/Nachher-Beleg (#22007)

Methode: `scripts/m11-schilf-preview-probe.mjs` (identische Metrik wie
`docs/lanes/m11-worldgen-schilf-farbe.md`: hellgrün = hue ∈ [80°,160°), sat ≥ 0.25,
val ≥ 0.50; oliv/braun = hue ∈ [15°,120°], val ≤ 0.45, sat ≥ 0.15), echte Szene
(WorldField + DetailLayer). **Vorher-Stand = Parent von 9fbeb561** (die pre-Wiring-Version
von `src/worldgen/preview/textures.ts` wurde temporär aus `9fbeb561^` eingesetzt, gemessen,
wiederhergestellt — Arbeitsbaum danach byte-identisch zum Base, kein Branch-Checkout).

| Sprite | hellgrün vorher | hellgrün nachher | oliv/braun nachher |
|---|---|---|---|
| Büschel (Sprite 0) | **55,17 %** | **0 %** | 42,17 % |
| Schilf (Sprite 3) | 0 % | **0 %** | 55,95 % |

Ziel "Nachher 0 % hellgrün" erreicht (Büschel 55,17 % → 0 %). Belege:

- JSON: `~/games/.evidence/m11-worldgen-schilf-ramp-bind/schilf-preview-{before,after}.json`
  (Renderer-Beleg beide Läufe: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  — gültig, kein SwiftShader).
- In-Game-Shots (git, Abnahme-Bilder):
  - `shots/abnahme/m11-schilf-ramp-bind-before-uebersicht.png` — hellgelbgrüne Büschel
    sichtbar über die ganze Fläche (Mittelton RGB 96,112,65 / hue 90,9° val 0,49).
  - `shots/abnahme/m11-schilf-ramp-bind-after-uebersicht.png` — Büschel lesen sich als
    dunkel-olive Halme (Mittelton RGB 38,60,41 / val 0,235), kein Hellgrün mehr.
  - Zusätzlich Kontaktbilder 4× nearest: `m11-schilf-ramp-bind-{before,after}-kontakt.png`.

## K4 — art-director-Sicht (#22008)

art-director-Abnahme 2026-11-29 (Session ses_dd7b495e, Bilder 4× nearest): **PASS, Note 4**
gegen die Preview-Rampe. Belege:

- Kontakt (Atlas): vorher sattes Hellgrün (hue 81,9° / val 0,54), nachher ausschließlich
  dunkle Moss-/Olivtöne (hue 111,2° / val 0,35), **hellgrün 0,00 %**; Schilfhalme mit
  ember-braunem Kolben erhalten, Halmton hue 121,5° → 104,0° gedämpft. Silhouetten
  unverändert (nur Farbe gebunden, kein Form-Drift).
- Übersicht (In-Game, Nacht): Büschel lesen sich als dunkle oliv/moosgrüne Horste, keine
  Frühlingsgrün-Akzente; helle Bildanteile sind Pilzlichter/Glows, nicht Vegetation.
- Nicht-blockierender Hinweis: After-Mittelton etwas grüner/heller als Rampen-Sollton
  (hue 111°/val 0,35 vs. RGB(61,65,42)) — val < 0,5, gedeckt → nachts Moor-Grün/Oliv, nicht
  Grasgrün. Optional (nur falls Dom mehr Trocken-Braun im Büschel will): emberBrown-Gewicht
  0.22 → ~0.28 zu Lasten mossDark oder Brauntöne in die Mittelton-Stufen des Büschel-Sprites.

## Abnahme-Kriterium

Büschel/Schilf im Spiel nutzen exakt die gepinnte `SCHILF_RAMP` (Import, 0 % hellgrün,
Messung oben); Preview und Spiel zeigen dieselbe Palette (gemeinsamer Atlas).

## Commits

- `9fbeb561` ist das Base (Merge der Preview-Lane: Verdrahtung im Atlas-Maler).
- WIP: `M6-…: #22005-#22007 K1-K3` — Verbraucher-Beleg, Verdrahtungs-Prüfung, Vorher/Nachher.
- `2ef778ec` `#22008` — art-director-Abnahme PASS Note 4 + Lane-Doku vervollständigt.
- Karte #22006 (1:1-Verdrahtung) wird mit diesem Commit dokumentiert: 13/13 Schilf-Tests
  grün, `npm run build` + `npm test` (393 Dateien / 4146 Tests) grün, Import-Beleg K1 Punkt 3.

## Offene Punkte

1. Rezept `moor-schilf` ist weiter ungebacken/unplatziert (Beschreibung „bright saturated
   yellow-green" widerspricht der Moor-Palette) — beim künftigen Backen/Import prüfen, dass
   die Rampe nicht konterkarriert wird (fremder Claim, Hinweis aus m11-worldgen-schilf-farbe
   übernommen). Kein Blocker für diese Lane.
