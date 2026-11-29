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

**Tests:** `tests/mira-figures-bind.test.ts` (9 Tests) mit festen Pins gegen die
GEBUNDENE (gepatchte) Textur:

1. Gebundener Pfad: `FIGURE_SHEET_SOURCES.mira` = `/v2/figures/mira/mira_albedo.png`
   + `mira.json`; md5 des Deliverables = `c0b298253777b8a0d4ded6591dc87604`
   (byte-identisch zum art-director-verifizierten R2-PASS-Stand).
2. **Textur-Pixelgröße unverändert:** 278-px-Sheet (2224², 8 dirs × 8 frames) —
   der Sheet-px-Drift (angefragt 512) bleibt separater Lead-/Infra-Hebel.
3. Restpunkt 1: Fenster-Pin (row 6, f4–6, x87–106/y229–263) = 187 Salmon-px
   (54/68/65 je Frame); `patchMiraBootSalmon` → 187 ersetzt, 0 Salmon restlich,
   alle ersetzten Farben aus der gemessenen Stiefel-Familie (Kontur 6,7,12 /
   Leder 77,34,20 + 122,51,26 / Cream 242,237,216 + 217,221,205 / Grautöne;
   davon 1 px f5/x93/y240 → 255,238,176 — warmer Schacht-Hellton, 4× direkt
   daneben im Original, als legitime Nachbarn-Majorität dokumentiert),
   Alpha im Fenster byte-identisch, idempotent (2. Lauf 0), außerhalb des
   Fensters byte-identisch (Stichproben-Raster rows 0–7).
4. Restpunkt 3: row 7 y200–208 = 17 Salmon-px vor UND nach dem Patch (Ausnahme
   unangetastet).
5. Lippen-/Brauen-Familie + Augen: Mund-Box row 0 (x102–120/y98–106) enthält
   (122,31,46); Brauen-Box (x104–142/y72–80) enthält (122,51,26) — Sheet-Ebene
   UND im 56-px-Downsample; Augen row 0 dunkel + Glanzpunkt, Seitenauge row 2
   und row 6 im 56-px-Downsample lesbar (Dunkelpixel in den Boxen). Der Mund
   selbst ist im 56-px-Downsample dokumentiert 0 px („dünn/v5-treu“, Retouch-
   Lane R2) — Familien-Pin deshalb auf Sheet-Ebene.
6. Kein Salmon auf Wangen/Hand: 0 Salmon-px innerhalb von Haut-Inseln (alle
   8 Nachbarn Hautfamilie 255,248,230 / 255,238,176 / 242,237,216) in rows
   0/2/6 × alle 8 Frames (24 Frames geprüft).

**Shots (git, `shots/abnahme/m11-assets-mira-bind-*`, kopiert aus
`~/games/.evidence/m11-assets-mira-bind/`):**
- `56px-sim@3x.png` — front/diag/side/back @56 px, 3× nearest (gebundene Textur).
- `view-front@3x.png` / `view-side@3x.png` — 278-px-Zellen @3× nearest.
- `sim-front.png` / `sim-side.png` — **aus dem Spiel** (Hero-Renderpfad, echte
  Sim-Kette, gebundene gepatchte Textur via Probe-Route; Renderer
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein
  SwiftShader).
- `patch-row6-f4@4x.png` — Restpunkt-1-Fenster nach dem Patch (Stiefelspitze
  in Cream/Hellton, kein Salmon).
Rohdaten/alle Belege: `~/games/.evidence/m11-assets-mira-bind/` (probe.json mit
md5, Salmon-Zensus, sheetInfo cellPx 278/2224², rowsSeen 0–6, 0 JS-Fehler).

## K4 — art-director-Abnahme

**Runde 1 (2026-11-29): FAIL — aber rein verifikatorisch, visuell 4/5.**
art-director prüfte (eigenständig, inkl. Test-Lauf): Bindung/Patch/56-px-Fenster
grafisch auslieferungsreif („Grafik/Bindung selbst braucht keine Änderung");
Note-Tabelle: Pixelgröße 4/5, Lesbarkeit im Spiel 3,5/5, Stiefel-Patch 3/5
(nur wegen des dann roten Test-Zwischenstands), keine neuen Defekte 4,5/5,
Restpunkt 3 5/5. Das FAIL begründete sich allein daraus, dass die Test-Datei
beim Prüfzeitpunkt uncommitted und rot war (Zwischenstand der Fix-Runde).

**Fix (exakt die art-director-Empfehlung, keine Pixel-Arbeit):**
- Assertion auf nur die tatsächlich ERSETZTEN Pixel (Diff gegen Rohstand,
  `changedChecked = 187`) statt aller Fenster-px; der eine Ersatz-px
  (f5, x93, y240 → 255,238,176, Schacht-Kontext-Hellton, 4× direkt daneben im
  Original) ist im Test und hier dokumentiert — bewusst NICHT gepatcht
  (Empfehlung „dokumentieren, nicht patchen" gefolgt).
- Test committed (`8d003e5f`), `npx vitest run tests/mira-figures-bind.test.ts`
  → 11/11 grün; Gesamtsuite 3520/3520 grün.

**Runde 2 (2026-11-29): PASS — Note 4/5.** Belege des art-directors:
1. `npx vitest run tests/mira-figures-bind.test.ts` → 11/11 grün, Datei
   revisionsfest in Commit `8d003e5f`.
2. Assertion auf nur ersetzte Pixel (`changedChecked` = 187) + Ausnahme-px
   dokumentiert (Test + Commit-Message) — entspricht der Empfehlung
   (dokumentiert, nicht gepatcht).
3. Keine Pixel-Änderungen seit Runde 1 (`git diff 8d003e5f -- public/v2/figures/mira/`
   leer, md5-Pin grün) — Grafik-Urteil unverändert 4/5, „gebundene Darstellung
   auslieferungsreif".

**Statistik:** 4 Karten (#18622–#18625), 4 Commits (4522fa0a, a27358f6, 8d003e5f,
K4-Abschluss), Probe 3× rc=0 (Baseline --no-patch, 2× gepatcht), art-director
Runde 1 FAIL (nur Test-Zwischenstand) → Runde 2 PASS 4/5, Suite 3520/3520,
build rc=0.

**Offene Punkte (ehrlich):**
- Produktionsverdrahtung: `hero.ts` liest weiterhin den Route-Hardcode
  `/hero-sheets/<id>.png`; die Bindung dieser Lane ist über die Probe-Route
  wirksam (`FIGURE_SHEET_SOURCES` als SSOT). ~3-Zeilen-Änderung in hero.ts
  beantragt (`/home/ai/games/.dispatch/requests.md`); hero.ts ist fremd geclaimed.
- `main.ts` (three-Spiel) rendert den Spieler nur als Anker — eine echte
  In-Game-Figuren-Darstellung im Spiel-Pfad ist eine eigene Hero-Bind-Lane.
- Laterne-Glow überstrahlt Gesicht im Sim-Shot (side fast vollständig) —
  VFX/Probe-Hinweis (siehe oben), kein Bindungsdefekt.
- Sheet-px-Drift (278 statt 512) bleibt Lead-/Infra-Hebel (unangetastet).
- `mira_normal.png` ungleich Retouch — Pfad nutzt Fake-Normale; Angleichung
  PFLICHT vor Normal-Map-Bindung (Restpunkt 2, dokumentiert).

**Nicht-blockierender Hinweis des art-directors (VFX/Probe-Thema, Folge-Karte):**
Im Sim-Shot überstrahlt der Laterne-Glow Kopf/Gesicht (side fast vollständig) —
Glow-Offset/-Radius der Hero-Probe/ main.ts-Laterne prüfen, sonst ist das Gesicht
der Hero-Figur im Spiel nie lesbar. Betrifft NICHT die Bindung (Textur/Shader
unangetastet); der Hinweis ist an die Hero-/VFX-Lane weiterzugeben.
