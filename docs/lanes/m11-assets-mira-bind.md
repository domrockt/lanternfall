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

**Gebundener Pfad (SSOT in `src/render3d/billboards.ts`, K2):**

- `FIGURE_SHEET_SOURCES.mira = { albedoUrl: "/v2/figures/mira/mira_albedo.png",
  layoutUrl: "/v2/figures/mira/mira.json" }` — die R2-PASS-Albedo ist damit die
  benannte Quelle der Figuren-Kette. Der Hero-Renderpfad (`hero.ts
  bootHeroProbe`) fragt `/hero-sheets/mira.png`; das Probe-Skript
  `scripts/m11-mira-bind-probe.mjs` serviert an genau diese Route die gebundene
  Textur aus `public/v2/figures/mira/` — der im Spiel sichtbare Stand ist damit
  das art-director-geprüfte Deliverable (Beleg: Probe rc=0, `hero.sheetInfo`
  cellPx 278 / 2224², Renderer `Mesa Intel(R) Graphics (RPL-S)`, kein SwiftShader).
- **Offener Punkt (fremde Datei):** die Produktionsverdrahtung — `hero.ts` liest
  `FIGURE_SHEET_SOURCES` statt des Route-Hardcodes `/hero-sheets/<id>.png` — ist
  eine ~3-Zeilen-Änderung in `hero.ts` (nicht in den Claims dieser Lane; Antrag
  in `/home/ai/games/.dispatch/requests.md`). Bis dahin ist die Bindung über die
  Probe-Route wirksam; `main.ts` rendert den Spieler ohnehin nur als Anker (K1).
- **Restpunkt 1 (Pflicht):** Referenz-Implementierung
  `patchMiraBootSalmon()` in `billboards.ts` (+ `MIRA_BOOT_PATCH`): 187 Salmon-px
  (255,138,107) row 6 f4–6, x87–106/y229–263 → häufigste nicht-Salmon-Nachbarfarbe
  (Cream/Hellton wie row 7 f0), deterministisch, Alpha unverändert. Rezept v5
  (`assets/recipes/mira.json`) unangetastet; das md5-verifizierte Deliverable wird
  nicht umgeschrieben (md5 `c0b298253777b8a0d4ded6591dc87604` bleibt Pin) — der
  Patch ist Teil des Bindens. Probe-Lauf (gepatcht): before 187 → after 0,
  patched 187; Vorher/Nachher-Crop `~/games/.evidence/m11-assets-mira-bind/
  patch-row6-f4@4x.png`. Das Probe-Skript spiegelt die Referenz für die Route
  (Node kann kein TS-Import); byte-gleicher Output beider Implementierungen wird
  in `tests/mira-figures-bind.test.ts` erzwungen.
- **Restpunkt 2:** `mira_normal.png` spiegelt die Retouch nicht. Im gebundenen
  Pfad **wirkungslos** — der Hero-Shader nutzt eine Fake-Normale (Front) ohne
  Normal-Map (`hero.ts` HERO_FRAG; auch `billboards.ts` BILLBOARD_FRAG). Risiko
  als bekannt markiert (`MIRA_NORMAL_MAP_RISK` in billboards.ts): BEVOR eine
  spätere Lane Normal-Maps für Figuren bindet, muss die Normal-Map an die
  Retouch/Patch-Albedo angeglichen werden (Quelle
  `~/games/.evidence/m11-assets-mira-albedo/job-patched/mira_normal.png`).
- **Restpunkt 3:** 17 Salmon-px row 7 y200–208 (Umhang/Kleid-Grenze; f0 1 / f1 4 /
  f7 12) werden bewusst NICHT gepatcht — legitime Ausnahme
  (`MIRA_ROW7_SALMON_EXCEPTION` in billboards.ts, Pin im Test: Zensus nach Patch
  unverändert 17).

## K3 — Verifikation

(folgt)

## K4 — art-director-Abnahme

(folgt)
