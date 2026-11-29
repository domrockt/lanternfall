# Lane m11-assets-bell-golem-prop

**Auftrag:** bell_golem als Prop OHNE Rig neu bauen aus Konzept 53f7 (Dom 16:35Z: geriggtes Modell
liest sich als „Kleid" — nicht abnahmefähig). Die Glocke muss als massive, starre Glocke lesbar sein.
Prozedurale Boss-Animation ist eine separate Bindungs-Karte in einer Render-Lane (bosses.ts, after-Kette) — hier nicht.
**Branch:** `m11-assets-bell-golem-prop` · **Karten:** #21784–#21787

## Karte 1 — Rezept umstellen (#21784) ✅
- `assets/recipes/bosses/bell_golem.json`: `kind: "prop"`, `image` = Konzept-Quelle
  `/home/ai/games/.assetforge/done/20261129-160348-boss-bell-golem-53f7/concept.png`,
  `finish: 20000`, `px: 512`, `advanced: {surface_maps: false, height_m: 2.8}`.
- Rig-Felder (`move`/`dirs`/`frames`, `cleanup`/`arms_away`) entfernt — kein Rig mehr nötig,
  der Prop ist ein starres Objekt (Cloth-/Skinning-Fehlerklasse ausgeschlossen, forge-results-review).
- Anti-Kleid-Regeln im Prompt: „widens evenly and steadily … solid metal bell shape, no clothing/
  fabric/hem/skirt/drape, nothing that reads as a garment"; matte Gold-Palette #ffd77a/#ef9130,
  3 warme Goldtöne, keine Weiß-Streaks, `pin_colors` gehalten.
- Commit: `59162513` (`M6-m11-assets-bell-golem-prop: #21784 …`).

## Karte 2 — Schmiede-Bake px 512 (#21785)
- Job: `20261129-165302-boss-bell-golem-9406` (Rezept-Kopie `.assetforge/recipes/bell_golem-prop.json`).
- Ergebnis: **done in 210 s**, 1 Bake, keine Fehlversuche. `finish 20000` greift (result.json `clean.tris: 19566`),
  Tilt 0.0°, 0 Platten-Faces (Auto-Clean sauber).
- Deliverables: `boss-bell-golem.glb` (3,6 MB, <= 8 MB-Hygiene erfüllt) + `boss-bell-golem_contact.png`
  (4 Ansichten, FARBE/LICHT-Zeilen) unter `.assetforge/done/20261129-165302-boss-bell-golem-9406/`.
- Belege: `~/games/.evidence/m11-assets-bell-golem-prop/` (GLB, Kontaktbogen, `result-9406.json`, Konzept-Referenz).
- Sichtprüfung asset-smith (Vorab, vor art-director): massives Gold-Glocken-Torso mit breitem flared Mundsaum,
  Profil verbreitert sich gleichmäßig nach unten, Steinarme/-kopf/-beine, Moos-Akzente — KEINE Kleid-/Textil-Lesung,
  keine wabbelige Form. Gold matt, keine Weiß-Streaks (FARBE-Zeile).
- BRAMSE-Regel: nach 2 fehlgeschlagenen Bakes Stopp + Fehlerbild hier dokumentiert, kein dritter
  Anlauf ohne Nora-Rückmeldung (Team-Kanal an asset-smith/claude).

## Karte 3 — art-director-Prüfung K1 (#21786) ✅
- **PASS, Note 4/5** (art-director-Subagent, 2026-11-29). Belege im Subagent-Bericht; zusammengefasst:
  - K1-Kern erfüllt: Glockenprofil verbreitert sich in allen Seitenansichten gleichmäßig nach unten,
    Mundsaum als dickes abgerundetes Gusshaut-Band (kein Stoffsaum), harte Highlight-/Schattenkanten
    = massives Gussvolumen. **Keine Textil-/Kleid-/Rock-Lesung.**
  - FARBE-Zeile: warmes Gold durchgehend (Cluster #b09050/#a08040/#c0a060/#c0a050), Weiß-Pixel
    (r>230,g>230, 181 px) ausschließlich auf Steinkopf/Augen/Stein-Highlights — **keine Weiß-Streaks auf der Glocke**.
  - Silhouette klar, keine Shards/dünnen Teile, Amber-Augen sichtbar (Ansicht 1).
  - Optionale Nachbesserung (nicht blockend, falls GLB je erneut gebacken wird): Beinstärke ~1,3×
    + breitere Füße für das 2,8-m-Boss-Band. Nicht nachgebacken — 1 Bake, PASS reicht.
- Kein Rezept-Nachbesserungszyklus nötig.

## Karte 4 — GLB + Abnahme (#21787)
- _offen_ — Ziel: `public/v2/bosses/bell_golem/` (Claim dieser Lane), ZIP/Größe <= 8 MB,
  Abnahme-Shots `shots/abnahme/m11-bell-golem-prop-*.png` (Vorder+Rück, nativer Maßstab).
- Spielverhalten unberührt: v1-Sprite bleibt bis zur Bindungs-Karte.

## Belege
- `~/games/.evidence/m11-assets-bell-golem-prop/` (Kontakt­bögen, Mess-JSONs)

## Team-Kanal
- 16:29Z von claude → asset-smith `[4dd96b]`: Bestätigung Dom-Weg (Prop ohne Rig aus 53f7) —
  entspricht Lane-Briefing, wird umgesetzt. Antwort vor `.lane-done`.
