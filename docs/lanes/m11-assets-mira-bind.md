# Lane m11-assets-mira-bind — Mira-Albedo (R2-PASS 4/5) an den v2-Renderpfad binden

Stand: 2026-11-29. Worktree `/home/ai/games/lf-lanes/m11-assets-mira-bind` (Branch
`m11-assets-mira-bind`). Karten #18622–#18625 (reservierter Block). Owner: asset-smith,
Kontrolleure: test-auditor/reviewer (K2/K3), art-director (K4).
Grundlage: `docs/lanes/m11-assets-mira-albedo.md` (Runde 2 PASS 4/5, md5-verifiziertes
Deliverable `public/v2/figures/mira/mira_albedo.png` + `mira.json`, Bind-Pfad dort als
offen benannt) und `~/games/coding-brain/Wissen/V2-HD2D-Leitfaden.md`.

## K1 — Bestandsaufnahme Bind-Pfad (Belege)

**Befund: Die Spieler-Figur wird im v2-Renderpfad heute NICHT über `billboards.ts`
gezeichnet** (dort laufen nur die Gegner: kombiniertes `BillboardAtlas` über
`ENEMY_LIST`/`TYPE_CLASS_IDS`, `src/render3d/billboards.ts`). Der tatsächliche
Figuren-Pfad ist:

- `src/render3d/main.ts` (three-Spiel, `?r=three`): der Spieler ist **nur Anker**
  (`sim.playerX/playerZ`, Z. 169–178, 282–299); es gibt KEINEN Hero-Billboard im
  Spiel-Pfad. `BillboardLayer(sim, scene)` (Z. 178) zeichnet ausschließlich Gegner.
- Die Spieler-Figur wird **einzig im Hero-Probe-Entry** gezeichnet:
  `bootHeroProbe()` in `src/render3d/hero.ts` (Kamera/Sim/Renderer wie main.ts
  „game“, echte Sim-Kette `SimBindSource`, Gegner-Horde als Kontext), geladen über
  `loadHeroSheetFromUrl(id, "/hero-sheets/<id>.png")` (hero.ts Z. 464). Diese URL
  ist ein **Probe-Route-Hardcode**: das Probe-Skript
  `scripts/m11-render3d-hero-probe.mjs` (Z. 39–44) serviert sie aus Belegen
  außerhalb des Repos — für Mira aktuell
  `~/games/.assetforge/done/20261129-050212-mira-cd18/mira_albedo.png`
  (**v5-Stand, VOR der Retouch-Lane**).
- `public/v2/figures/mira/**` (das R2-PASS-Deliverable) wird von **keinem**
  Renderpfad geladen (Beleg: `grep -rn "figures/mira" src/ scripts/` → nur Treffer
  in dieser Lane-Doku/diesem Probe; `hero.ts`/`billboards.ts` referenzieren es
  nicht). Damit war der art-director-geprüfte Stand **noch nie im Spiel sichtbar** —
  genau die Lücke, die diese Lane schließt.
- v1-Phaser-Pfad: 32-px-Sprite (`src/gfx/`), unberührt — nicht Gegenstand dieser Lane.

**Textur-/Ketten-Details des Figuren-Pfads (hero.ts, unangetastet fremd):**
einzelnes `DataTexture` aus dem Sheet (Nearest mag, Mipmaps min, `NoColorSpace`,
eine `pow(2.2)`-Stufe im Shader), Toon-3-Stufen + Laterne-Distanz (Fake-Normale
Front — **keine Normal-Map im Pfad**), Alpha-Test 0.5, Zellgröße wird aus dem
tatsächlichen Sheet gemessen (`heroSheetFromRecipe`: bekannter Schmiede-px-Drift,
Rezept px 512 → geliefert 278; sheet-intern konsistent).

**Baseline der 3 dokumentierten Restpunkte (vor K2, gemessen an
`public/v2/figures/mira/mira_albedo.png`, md5 `c0b298253777b8a0d4ded6591dc87604`):**
1. Stiefelspitze row 6 f4–6: **187 Salmon-px** exakt (255,138,107) in x87–106,
   y229–263 (f4 54 / f5 68 / f6 65) — wird in K2 im Bind-Kontext zu Cream/Hellton
   wie row 7 f0 ersetzt (Rezept v5 unangetastet).
2. `mira_normal.png` spiegelt die Retouch nicht — im aktuellen Bind-Pfad **wirkungslos**
   (Shader nutzt Fake-Normale Front, keine Normal-Map); Risiko als bekannt markiert
   (K2), Angleichung ist Pflicht, BEVOR eine spätere Lane Normal-Maps bindet
   (Quellen: `~/games/.evidence/m11-assets-mira-albedo/job-patched/mira_normal.png`).
3. 17 Salmon-px row 7 y200–208 (Umhang/Kleid-Grenze; f0 1 / f1 4 / f7 12) — **legitime
   Ausnahme, bewusst belassen** (Pin in `tests/mira-figures-bind.test.ts`).

## K2 — Bindung

(folgt)

## K3 — Verifikation

(folgt)

## K4 — art-director-Abnahme

(folgt)
