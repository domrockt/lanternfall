# Lane m11-assets-fels-wandtextur — Kachelbare Fels-WANDtextur

Briefing: Dom 2026-11-30T00:00Z ("Felsoberfläche statt grauer Quader"). Ziel: kachelbare
Fels-WANDtextur als Forge-Asset — **nicht** die Integration (src/render3d/worldfield.ts
bleibt bei fels-wiring bzw. kulisse-fix-sued). Karten: #23830 (K1 Rezept), #23831 (K2 Bake),
#23832 (K3 Abnahme), #23833 (K4 Übergabe).

## K1 — Rezept (#23830, commit 768650ae)

- `assets/recipes/props/fels-wandtextur.json`: kind `picture`, px 512, variants 4,
  seamless-tileable-Beschreibung (horizontale Schichten, Risse, Moosflecken, kein
  Lichtgradient/Vignette/Objekte).
- `pin_colors` aus ZIELBILD-Pixel-Sampling (2026-11-30): Kapellenwand `#3e4850`,
  Grabstein `#434746`, Felsplatten `#2b363c`, moosige Mauer `#2f453d`.
- Belege: `~/games/.evidence/m11-assets-fels-wandtextur/zielbild-{mauer-links,kapelle,fels-rechts}.png`.
- Dup-Check done/ 05:36Z: kein kachelbarer Fels vorhanden (nur `ruinen-kapellenwand`, Prop).

## K2 — Forge-Bake (#23831)

- Anlauf 1: Job **20261130-053648-fels-wandtextur-ec41** (self-submit via assetforge.py,
  requests.md-Eintrag 05:36Z), done nach 37 s, 4 Varianten.
- AD-Runde 1 (ec41): **FAIL 3/5** — Airbrush statt Texel-Raster, zu hell/neutral
  (Mittel-L 78–82 vs ZIELBILD 57–62), Brick-Courses zu gleichförmig, Naht 4–6× Innen-Baseline.
- Rezept daraufhin geschärft (commit c34f8b28): Pixel-Art-Texel-Stil, dunkler/kühler
  (#24323b neu), unregelmäßige organische Schichten.
- Anlauf 2: Job **20261130-060115-fels-wandtextur-aa5b**, done, 4 Varianten. Farben treffen
  ZIELBILD jetzt (Mittel ≈ [55,66,73] vs Ziel [55,66,73], siehe `aa5b-postfix-report.json`).
- Naht-Fix-Pass (AD-Hebel): Roll-Patch statt Spiegel-Fade (Spiegel-Fade erzeugte
  Schmetterlings-Artefakte, verworfen). Ergebnis 06:2xZ: Kanten-Diff col ≈ 2× Basis, row
  ≈ 6–9× Basis (Pixel-Art hat harte Texelkanten als Basis-Rauschen — Messgrenze erreicht,
  weiteres Tuning per Supervisor-Steer gestoppt).
- **Bremse erschöpft: 2 von 2 Bake-Anläufen.** Kein dritter Anlauf.

## K3 — art-director-Abnahme (#23832)

- AD-Runde 1 (ec41): FAIL, alle 4 Varianten „Muss neu" (Noten 2,5–3/5), Korrekturen oben
  eingearbeitet.
- Runde 2 (aa5b + Naht-Fix): Belege `v*-aa5b-fix.png`, `v*-aa5b-fix-tile3x3.png` (ungepiegelt,
  AD-Forderung aus Runde 1), `v*-aa5b-fix-wand-klippe.png` (Graskrone/AO/Klippenstreifen
  sichtbar), `aa5b-postfix-report.json`. Ergebnis: siehe unten.

### AD-Urteil (Runde 2, 2026-11-30 ~06:4xZ) — **PASS**

- **v3 = 4/5 PASS** (beste Variante, übernommen): irregularste Courses, Fugen/Risse/Moos stimmig,
  3×3-Mock ohne störende Naht, Wand-Mock: Schichten horizontal, Graskrone + AO-Band,
  Klippenstreifen gleiche Texeldichte. „Tatsächliches Texel-Niveau, kommerziell auslieferbar."
- v1/v2 3,5/5 (Schmierflecken auf Einzelblöcken), v4 3/5 (Klonband hat Texelstruktur zerstört).
- R1-Defekte behoben: kein Airbrush-Flächeneinerlei mehr, Mittel-Farbe ≈ ZIELBILD [54,66,73] vs
  [55,66,73], unregelmäßige Courses.
- **Restbedarf (kein Re-Bake zwingend, Nachfass-Karte im backlog #23834):** weiche Grau-Schmierflecken
  auf ~5 % der Blöcke (Punkt-Ersatz per Texel-Blöcken), Row-Naht ~20 → Ziel < 12 (Geometrie-Shift,
  kein Fade); Re-Bake-Hebel „unregelmäßige Courses mit randomisiertem Row-Offset".

## K4 — Übergabe an kulisse-fix-sued (#23833)

## K4 — Übergabe an kulisse-fix-sued (#23833)

### Handover

- **Asset (final, AD-PASS 4/5):** `v3-aa5b-fix` — 512×512, kachelbar, hartes 256er-Texel-Raster,
  32-Farb-Palette. Quellen:
  - Rohbake: `/home/ai/games/.assetforge/done/20261130-060115-fels-wandtextur-aa5b/fels-wandtextur_v3.png`
  - Final (Farbkalibrierung + Naht-Fix + Texel-Raster + Palette):
    `~/games/.evidence/m11-assets-fels-wandtextur/v3-aa5b-fix.png`
  - Abnahme-Bilder (git): `shots/abnahme/m11-fels-wandtextur-v3-{textur,kachel3x3,wand-klippe}.png`
  - Für den Build kopiert die kulisse-fix-sued-Lane die Datei ins Asset-Verzeichnis
    (z. B. `public/v2/textures/fels-wandtextur.png`) — hier nicht getan (Datei-Claim).
- **Projektion:** triplanar-Shader auf Mauer-/Klippen-Meshes; **V-Achse = Welthöhe** (nicht
  Oberflächennormale), damit die Schichten horizontal bleiben; U-/W-Achse folgt horizontaler
  Distanz mit derselben Texeldichte wie die Wandfläche → kein Strecken an Flanken (siehe Mock,
  Klippenstreifen rechts).
- **Krone:** oberste ~15 % Wandhöhe als Moos-/Gras-Tint (dunkles Moorgrün ~#26382, Mock-Band
  #263824) über der Textur; Texture-Moss sitzt in Fugen, Krone als Tint/Overlay, nicht Teil des Tiles.
- **AO-Band am Fuß:** unterste ~5 % der Wandhöhe zweistufig abdunkeln (α≈0,47/0,55 Schwarz,
  Mock `m11-fels-wandtextur-v3-wand-klippe.png`), verankert die Klippe im Boden.
- **Toon:** Textur ist reines Albedo (keine Baked-Shadows) — render3d-Toon-Ramp (mid/low wie
  `TERRAIN_RAMP` in worldfield.ts) unverändert darüberlegen. Nearest-Filtering, ganzzahlige
  Skalierung (32 Texel/m: Tile deckt 16 m Wandhöhe ab).
- **Rezept:** `assets/recipes/props/fels-wandtextur.json` (Reproduzierbar: assetforge.py submit).

## Nachlauf

- **#23834 (backlog):** v3-Restpolitur — Schmierflecken (2–3 Blöcke, Texel-Block-Ersatz) +
  Row-Naht 20 → <12 (Geometrie-Shift). Re-Bake-Hebel für eine spätere Karte: „unregelmäßige
  Courses mit randomisiertem Row-Offset".
- Integration (worldfield.ts / kulisse-fix-sued) explizit NICHT diese Lane.
