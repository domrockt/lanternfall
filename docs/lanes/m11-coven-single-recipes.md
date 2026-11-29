# Lane m11-coven-single-recipes — B2 = a: Coven als 3 Einzel-Rezepte + Kompositions-Config

Stand: 2026-11-29. Auftrag: Dom-Entscheid 02:45Z (Fragen an Dom.md, vorläufig) — B2 coven → a:
3 Einzel-Rezepte (große Priesterin + 2 kleine Akolythen) schmieden, Zusammensetzung im Renderer
als 3 Billboards (Priorität: das große). after: m11-enemies-humanoid-16 (Asset-Schmiede-
EIN-Job-Regel). Board: #17118 (K1), #17119 (K2), #17120 (K3), #17121 (K4).
Belege: `~/games/.evidence/m11-coven-single-recipes/`. Temp: `~/tmp/m11-coven-single-recipes/`.

## K1 — 3 Einzel-Rezepte (A1-Stil, px 96, Humanoid-Biped-Rig) ✅

Rezepte: `assets/recipes/bosses/coven_priesterin.json` (groß/dominant),
`coven_akolyth1.json` (klein, Hut-Spitze links gekippt + Zickzack-Saum),
`coven_akolyth2.json` (klein, Hut-Spitze gerade + senkrechte Falten) — Commit 2e84bb2e.

- Muss-Merkmale je Subjekt: ① rote Robengestalt (je 1 Subjekt — Schmiede-Regel
  "one subject", B2-Befund der Boss-Lane beachtet), ② spitzer Hut, ③ Feuer-Orbs
  **bewusst NICHT im Rezept** (separate-objects-Versagensmuster, belegt).
- **Orb-Weg (dokumentiert):** Orbs werden beim Atlas-Bau als Emissive-Feld ans EIGENE
  Billboard gebacket — in exakten Glut-Palette-Farben PAL 16/17/18 (122,51,26 /
  168,74,33 / 207,107,38). Der Boss-Shader hebt genau diese Farben über die farb-
  basierte Glow-Maske hervor (kein Extra-Sampler, §6.3). Kein zweites Objekt-Feld
  nötig, keine separaten Objekte.
- Stil-Lehren A1 übernommen: chibi, großer Kopf, A-Pose 45°-Arme, offene Hände,
  Gesicht unbeschattet, explizite Farbwörter, "three distinct shading tones, no
  speckles", einheitlich hellgrauer Hintergrund, Trigger-Wort "witch" gemieden,
  Roben bis mid-shin (Schmiede-Lehre: lange Roben + Walk = verzerrter Rock).

## K2 — Produktion über die Schmiede (gestaffelt, EIN Job aktiv)

Worker war aktiv (knight done 03:55Z), Queue leer → Submits erlaubt. Gestaffelt:
Priesterin zuerst, dann Akolythen; je Job nach done geprüft (contact/preview/glb).

| Subjekt | Job-ID | Status | Sekunden |
|---|---|---|---|
| coven_priesterin | `20261129-040442-boss-coven-priestess-5a25` | done | 218 |
| coven_akolyth1 | `20261129-041519-boss-coven-akolyth1-32e2` | done | — |
| coven_akolyth2 | `20261129-042137-boss-coven-akolyth2-f667` | done (result.json: done) | — |

Sichtprüfung (albedo-Sheet, 4× nearest): Priesterin — crimson Robe mit Ember-Saum,
spitzer Hut mit gebogener Spitze, Amber-Kragen, chibi, 8/8 Richtungen konsistent,
Gesicht unbeschattet. Akolyth1 — brick-red Robe mit Zickzack-Saum, Rust-Sash,
Hut-Spitze links gekippt, klar kleiner als die Priesterin. Keine separaten Fremdobjekte im Rezept-Render; die Orbs im Atlas sind ausschließlich der
Emissive-Bake (PAL 16/17/18, dokumentiert) — art-director-Beleg: Orb-Region zu 100 % nur
diese 3 Palettenfarben, 0 off-Palette-Pixel je Sheet.

Ergebnis-Ordner: `public/v2/bosses/coven/<name>/` (je atlas.png 768² = 8 Richtungen ×
8 Frames à 96px, atlas_normal.png 384², boss.json). Build über
`scripts/m11-coven-recipes-probe.mjs build` (Box-Downsample 273/277px-Quellzellen → 96,
Palette-Snap via `snapPalette`, Orb-Bake NACH Snap in exakten Glut-Farben + Re-Snap
als Hygiene — deterministisch, gleiche K2-Stufe wie die Integrate-Lane).

## K3 — Kompositions-Config

`public/v2/bosses/coven/composition.json`:

- `parts` (Schema der Integrate-Lane, `parseCovenComposition`): **Übergang** — 1 Part =
  volles v1-Frame `rect [0,0,192,192]` → für den AKTUELLEN Renderer identisch zum
  Brücken-Pfad (kein Sicht-Regression, Integrate-Pin-Tests bleiben grün).
- `forgeParts` (Ziel, B2 = a): 3 Billboards mit `atlas` (Subjekt-Sheet), `rect`
  [0,0,768,768], `offset` (m, Priesterin [0,0], Akolythen [±0.9, 0.3]), `heightM`
  (3.0 / 1.8 / 1.8 — Priesterin dominant) und `orbs` (Emissive-Orb-Felder:
  u/v Zell-Fraktion, rM Radius in Metern — deckungsgleich mit dem Bake).
- Schema im Test `tests/coven-recipes.test.ts` gepinnt (Parser-Kompatibilität,
  forgeParts-Invarianten, Orb-Bake als Glut-Palette-Pixelprobe, Root-Brücke unangetastet).

### Befund B-C1 (an m11-bosses-v2-integrate / Renderer-Owner)

Der aktuelle `place()` in `src/render3d/bosses.ts` überschreibt `uUvBase` JEDES Parts
mit dem globalen Zellursprung `(col/cols, row/rows)` — die rect-URSPRÜNGE der Parts
gehen verloren; Parts können im animierten Pfad nur aus EINEM Ursprung sampeln
(nur Größe `uUvCell` unterscheidet sie). Der Integrate-Probe lief deshalb korrekt,
weil er nie `place()` für die Test-Komposition fehlte. Konsequenzen:

1. `composition.json` trägt deshalb `parts = [volles v1-Frame]` (identischer Look zum
   Brücken-Pfad) und das Ziel in `forgeParts`; die Aktivierung braucht:
2. Fix (Vorschlag, 1-Zeile-Kern): `uUvBase = rect.xy + (col·rect.w/m.cols, row·rect.h/m.rows)`
   bzw. je Part `rect-Ursprung + Zelloffset`, `uUvCell = Zellgröße` — plus Atlas-/Manifest-Tausch
   auf die Subjekt-Sheets. Ein Root-Swap ist VOR dem Fix nicht sinnvoll: `validateManifest`
   verlangt für `forge` 8×8-Zellen (Root wäre 8×24) und ≤ 1024² — die drei 768²-Sheets
   passen nicht in einen 1024²-Root-Atlas; auch die Integrate-Pins (Atlas ≤ 1024²,
   Texturen ≤ 10 MB) sind für 3 Forge-Sheets (≈ 8,85 MB zusätzlich) nicht ausgelegt.
3. Bedarf ist in `~/games/.dispatch/requests.md` eingetragen (Test-Pins + uvBase-Fix
   beim Aktivieren von forgeParts).

Textur-Budget (§10, 192 MB Geräte-Budget): 3 Subjekte je ~2,95 MB (Albedo 768²×4 +
Normal 384²×4) ≈ **8,85 MB** — als drittes/Package neben den 4 Forge-Bossen (~8,9 MB).
Billboard-Kosten: 3 statt 1 Quad für coven — vernachlässigbar.

## K4 — Abnahme

- Suite/tsc/build (2026-11-29, Stand 09abf424): `npx tsc --noEmit` rc=0, `npm run build` rc=0
  (454 ms), `npm test` 291 Dateien / 3128 Tests grün (inkl. `tests/coven-recipes.test.ts`, 8 Tests).
- Probe-Shots (iGPU-Pflicht erfüllt, Renderer-String im Beleg): `~/games/.evidence/m11-coven-single-recipes/
  probe-coven-{dir0,dir2f3}-640x360.png` + `probe-coven.json` — `"rendererString": "ANGLE (Intel, Mesa
  Intel(R) Graphics (RPL-S), OpenGL ES 3.2)"` (kein SwiftShader).
- Abnahme-Sheets in git: `shots/abnahme/m11-coven-coven_{priesterin,akolyth1,akolyth2}-sheet4x.png` (4× nearest).
- art-director-Urteil je Subjekt (2026-11-29, PASS gesamt): **coven_priesterin 4,5** (auslieferungsreif),
  **coven_akolyth1 4** (Hut-Flecken in Profilreihen stellenweise klecksig — optional, kein Blocker),
  **coven_akolyth2 4** (sauberster der drei). Pixelfakten: 0 off-Palette-Pixel je Sheet
  (±2-Toleranz gegen alle 32 PAL-Farben), Orb-Region nur PAL 16/17/18, Muss-Merkmale ①②③ je Subjekt
  erfüllt, Akolythen auf einen Blick unterscheidbar (Zickzack-Saum + gekippte Spitze vs. Kegel + Falten).
  Optional (nicht blockierend): Akolyth1-Hut in Profilreihen um 1–2 px beruhigen — als Backlog-Idee notiert,
  kein Re-Render in dieser Lane.

## Lane-Bilanz

- B2 = a umgesetzt: 3 Einzel-Rezepte (A1-Stil, px 96, Biped), Komposition als Config für 3 Billboards
  (Priesterin dominant, heightM 3.0 vs. 1.8/1.8), Orbs als Emissive-Bake am eigenen Billboard
  (kein separate-objects-Muster, art-director verifiziert via Palettenfarb-Probe).
- Texturen: 8,85 MB (3 × 2,95 MB) als drittes Forge-Package; Billboard-Kosten 3 statt 1 Quad.
- Offener Punkt (an m11-bosses-v2-integrate): Befund B-C1 — `place()` überschreibt `uUvBase` mit
  dem globalen Zellursprung; forgeParts-Aktivierung braucht den uvBase-Fix + Atlas-/Manifest-Tausch
  (Details oben, Bedarf in `~/games/.dispatch/requests.md`).
