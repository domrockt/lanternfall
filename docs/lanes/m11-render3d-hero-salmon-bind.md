# Lane m11-render3d-hero-salmon-bind — Restpunkt 1 binden (Mira-Stiefel-Patch im Lade-Pfad)

**Ziel:** Der Restpunkt-1-Patch (187 Salmon-px Stiefelspitze, `patchMiraBootSalmon`,
Export in `src/render3d/billboards.ts`) wird Teil des SSOT-Lade-Pfads. Vor dieser
Lane lud `hero.ts` (seit Commit 7897ecb9) die ROTE Mira-Albedo direkt aus
`public/v2/figures/mira/` — der Patch lief nur als Workaround im Probe-Skript
`scripts/m11-mira-bind-probe.mjs`; der Spiel-Lade-Pfad zeigte die ungepatchte
Stiefelspitze (Offene Punkte 1 in `docs/lanes/m11-render3d-hero-figures-bind.md`).

**Regeln eingehalten:** `src/render3d/billboards.ts` NICHT angeändert (an
merge-m11-render3d-zielgroesse-klassen gebunden) — nur Import. Keine FPS-Messung,
daher kein `flock`.

## K1 — Vorher-Beleg (#21231, Commit 38c49164)

`scripts/m11-hero-salmon-bind-probe.mjs`: vite dev + `bootHeroProbe` (`?hero=mira`)
OHNE Route-Interception — das Sheet kommt aus `public/` über die SSOT-URL
`/v2/figures/mira/mira_albedo.png` (`FIGURE_SHEET_SOURCES`). Salmon-Zensus wird
aus DEM TATSÄCHLICH GELADENEN Sheet gelesen (`activeHero().sheet.img`, d. h.
nach `loadHeroSheetFromUrl`), nicht aus der Datei.

Beleg: `~/games/.evidence/m11-render3d-hero-salmon-bind/probe-before.json`

- Salmon im Patch-Fenster row 6 f4–6 (x87–106, y229–263): **187** (ungepatcht,
  exakt wie der Test-Pin der Retouch-Lane), near±2 ebenfalls 187
- row-7-Ausnahme (legitim): **17** — unberührt
- Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein
  SwiftShader (Beleg gültig), 0 JS-Fehler

## K2 — Bind-Patch (#21232, Commits 796d63fe + 4f0568b9)

`src/render3d/hero.ts`:

- `HERO_SOURCE_PATCHES`: je Held ein Patch oder `null` (mira →
  `patchMiraBootSalmon`, kael → keiner).
- `applyHeroSourcePatch(id, url, img)` (rein, exportiert, testbar): wendet den
  Patch IN PLACE an, aber NUR wenn `url` auf die gebundene SSOT-Quelle endet
  (`FIGURE_SHEET_SOURCES[id].albedoUrl`, Suffix-Match → auch absolute URLs).
  Beliebige andere URLs (Probe-Routen, Test-Synthetic) bleiben byte-identisch.
- Angewendet in `loadHeroSheetFromUrl` vor `heroSheetFromRecipe` (Log-Zeile bei
  > 0 gepatchten px). Die Sheet-DATEI bleibt byte-identisch (Patch ist Bind-
  Kontext, md5-Pin `c0b2…c04` in tests/mira-figures-bind.test.ts unverändert).
- Fix-Commit 4f0568b9: Import gesplittet, damit der String-Pin der Vorgänger-
  Lane (`tests/hero-figures-bind.test.ts`: `FIGURE_SHEET_SOURCES } from
  "./billboards"`) grün bleibt — fremde Testdatei nicht angefasst.

## K3 — Test (#21233, Commit ff521486)

`tests/render3d-hero-salmon-bind.test.ts` (7 Tests, Muster
tests/mira-figures-bind.test.ts, echte Albedo):

- Lade-Pfad: `applyHeroSourcePatch("mira", SSOT-URL)` → **187 → 0** im Fenster,
  idempotent (2. Lauf 0), row-7-Ausnahme bleibt 17.
- Andere Quellen byte-identisch: `kael` (kein Patch-Eintrag) und `mira` über
  nicht-SSOT-URLs (`/hero-sheets/mira.png`, fremde Hosts) → 0 px Diff.
- Suffix-Match gepinnt: absolute URL derselben SSOT-Datei → 187.

## K4 — Nachher-Beleg (#21234)

Beleg: `~/games/.evidence/m11-render3d-hero-salmon-bind/probe-after.json`
(gleicher Probe, `--expect-rest 0`)

- Salmon im Patch-Fenster aus dem geladenen Sheet: **0** (near±2 ebenfalls 0)
- row-7-Ausnahme: **17** (unberührt — Patch greift nur im Stiefel-Fenster)
- Renderer wie oben (Mesa Intel RPL-S), 0 JS-Fehler, Quelle = SSOT-URL, keine
  `/hero-sheets/`-Anfrage

Abnahme-Bilder (in git): `shots/abnahme/m11-hero-salmon-bind-stiefel-vorher@4x.png`,
`m11-hero-salmon-bind-stiefel-nachher@4x.png` (Crop row 6 f4 aus dem GELADENEN
Sheet @4x: Salmon-Spitze → Cream/Hellton wie row 7 f0) und
`m11-hero-salmon-bind-sim-front.png` (Spiel-Sicht, bootHeroProbe).

## Gesamtergebnis

- `npm run build` grün, `npm test` 380 Dateien / **4000 Tests grün**.
- `git diff HEAD -- src/render3d/billboards.ts` → leer (0 Dateien).
- Karte = Commit: #21231 → 38c49164, #21232 → 796d63fe + Fix 4f0568b9,
  #21233 → ff521486, #21234 → (dieser Commit).

## Offene Punkte

- kael bleibt auf der Probe-Route `/hero-sheets/kael.png` (kein /v2-Deliverable,
  wie in der Vorgänger-Lane dokumentiert) — betrifft NICHT diesen Patch.
- `patchMiraBootSalmon` existiert nun an zwei Konsumorten (hero.ts Lade-Pfad,
  mira-bind-Probe-Workaround); das alte Probe-Skript bleibt unangetastet
  (fremde Datei) — bei Gelegenheit kann es auf die SSOT umstellen.
