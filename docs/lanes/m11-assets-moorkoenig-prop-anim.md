# Lane m11-assets-moorkoenig-prop-anim — Moorkönigin als Forge-Prop (ohne Rig) + proc-Anim-Vorbereitung

**Auftrag:** Moorkönigin als Forge-Figur ersetzen. Ist-Befund: Konzept v1 (Kröte) gut, aber das
3D/Biped-Rig las als „Krumm-Klotz" — AD FAIL ~2/5 (Belege
`~/games/.evidence/m11-assets-enemies-forge-rest/moor-queen/`). Verbindlicher Weg wie bell_golem
(Dom 16:35Z, 2026-11-29): **Prop ohne Rig aus dem guten Konzept + prozedurale Animation.**
Die proc-Anim-BINDUNG an den Boss-Render-Pfad (`bosses.ts`) ist **nicht** Teil dieser Lane
(separater Vorrat-Job `m11-render3d-moorkoenig-procanim-bind`, after: dieser Job).
**Branch:** `m11-assets-moorkoenig-prop-anim` · **Karten:** #25376–#25379 (Reserve-Block #25376–#25395)

## Karte 1 — Konzept v2 (#25376)

- Rezept: `assets/recipes/enemies/moor-queen-prop-konzept.json` (kind picture, 4 Varianten,
  SHORT-Basisform ~370 Zeichen, px 512).
- Job: `20261130-115233-moor-queen-prop-konzept-bc29` (done in 38 s, 1 Anlauf — Bremse nicht berührt).
- **Hebel gegen die Klotz-Lesung:** hohe schlanke, aufrechte Silhouette (statt kugelig-breite Kröte),
  Krone + dunkler Umhang als klare Akzente, türkis-Leuchtspots wie ZIELBILD
  (`~/games/coding-brain/Wissen/zielbild/REF-boss-moorkoenigin.png` — türkis-Leuchtpilze),
  Nacht-Moor-Palette (Moos-Grün, dunkler Boden).
- **Wahl: v1** (frontal, symmetrisch, Krone zentriert, Bernstein-Augen, Umhang, türkis-Spots,
  Moos-Sockel). Begründung wie bei der alten Varianten-Wahl: Front-Bild = beste Basis für den
  3D-Bake. v2 seitlich, v3 fast identisch zu v1, v4 3/4-Ansicht.
- Belege: `~/games/.evidence/m11-assets-moorkoenig-prop-anim/k1-konzept/` (4 Varianten,
  `result.json`, `varianten-wahl.json`).
- Lane-Doku-Deliverable (Rezept bleibt auch committed): Rezept-JSON im Repo
  `assets/recipes/enemies/moor-queen-prop-konzept.json` (Reproduzierbarkeit, wie bei den
  anderen Konzept-Rezepten).
