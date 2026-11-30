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
- Belege: `~/games/.evidence/m11-assets-fels-wandtextur/fels-wandtextur_v1..v4.png`,
  je `v*-tile2x2.png` (2×2-Kachelung) und `v*-naht-4x-gespiegelt.png` (Naht-Nachweis).
- Bremse unverbraucht: 1 von 2 Anläufen.

## K3 — art-director-Abnahme (#23832)

- Zusätzlich `v2-wand-klippe-mock.png`: simulierte Wand-/Klippen-Ansicht (Wand 2 Tiles breit,
  Klippenstreifen gleicher Texeldichte → kein Strecken; Graskrone oben, AO-Band am Fuß,
  Toon-Stufen wie render3d).
- Urteil: siehe unten (AD-Subagent, Latte ≥ 4/5).

### AD-Urteil (Runde 1)

_(folgt)_

## K4 — Übergabe an kulisse-fix-sued (#23833)

### Handover

- **Asset:** `assets/recipes/props/fels-wandtextur.json` (Rezept) → Bake
  `/home/ai/games/.assetforge/done/20261130-053648-fels-wandtextur-ec41/fels-wandtextur_v*.png`
  (512×512, kachelbar; finale Variante siehe AD-Urteil). Für den Build ins Spiel-Asset-Verzeichnis
  kopieren (z. B. `public/v2/textures/fels-wandtextur.png`) — durch die kulisse-fix-sued-Lane,
  nicht diese Lane (Datei-Claim).
- **Projektion:** triplanar-Shader auf Mauer-/Klippen-Meshes; Weltraum-Skalierung so, dass
  **Schichten horizontal bleiben** (V-Achse = Welthöhe, nicht Oberflächennormale) — kein
  Strecken an Flanken (U-/W-Achse folgt horizontaler Distanz, gleiche Texeldichte wie Wand).
- **Krone:** oberste ~15 % der Wand in Welt-Y: Moos-/Gras-Tint dunkelgrün (#2f453d-Band) wie im
  Mock `v2-wand-klippe-mock.png`; Texture-Moss sitzt in Fugen, Krone als Tint/Overlay.
- **AO-Band am Fuß:** unterste ~30 px Weltbogen dunkel abdunkeln (Mock: α≈0,18 Schwarz),
  verankert die Klippe im Boden (ZIELBILD-Fuß-Färbung #253e3b).
- **Toon:** Textur ist Albedo ohne Lichtinformation — render3d-Toon-Ramp (mid/low wie
  worldfield.ts TERRAIN_RAMP) unverändert darüberlegen; keine Baked-Shadows in der Textur.

## Offene Punkte / Nachlauf

- Integration (worldfield.ts / kulisse-fix-sued) explizit NICHT diese Lane.
