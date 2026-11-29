# Lane m11-render3d-hero-figures-bind — Hero-Lade-Pfad auf FIGURE_SHEET_SOURCES (SSOT)

Stand: 2026-11-29. Worktree `/home/ai/games/lf-lanes/m11-render3d-hero-figures-bind`
(Branch `m11-render3d-hero-figures-bind`). Karten #21019–#21022 (reservierter Block).
Owner: gameplay-dev, Kontrolleure: reviewer (K1), test-auditor (K2), playtester (K3).

Quelle: Bedarfsmeldung der Lane m11-assets-mira-bind (`/home/ai/games/.dispatch/requests.md`,
Beleg docs/lanes/m11-assets-mira-bind.md K2 „Offener Punkt"): `bootHeroProbe`
(src/render3d/hero.ts) lud das Hero-Sheet über den Route-Hardcode
`/hero-sheets/<id>.png`; die SSOT `FIGURE_SHEET_SOURCES` liegt in
src/render3d/billboards.ts. Ziel: Helden laden ihre Figure-Sheets über die SSOT;
der Mira-Umweg (Probe serviert die gebundene Textur an die Hardcode-Route) wird
überflüssig.

## K1 — hero.ts: SSOT statt Route-Hardcode (Commit 7897ecb9)

- `src/render3d/hero.ts`: Import um `FIGURE_SHEET_SOURCES` erweitert (Z. 33,
  `./billboards` — Datei NUR konsumiert, nicht editiert); Lade-Zeile in
  `bootHeroProbe` auf `FIGURE_SHEET_SOURCES[id].albedoUrl` umgestellt.
- **Kein Vorkommen von `/hero-sheets/` mehr in hero.ts** (`grep -rn "hero-sheets"
  src/render3d/hero.ts` → 0 Treffer), `npx tsc --noEmit` rc=0.
- Reviewer: **PASS** (Belege: `git show 7897ecb9` minimal, billboards.ts
  unangetastet, kein Zirkelimport billboards→hero, Nachbar-Tests 27/27 grün).
- Hinweis des Reviewers (Folgekarten, billboards.ts ist fremd-claimed):
  `FIGURE_SHEET_SOURCES` ist `Record<string,…>` statt `Record<HeroId,…>` — ein
  künftiger dritter Held in HERO_IDS würde zur Laufzeit `undefined.albedoUrl`
  liefern, ohne TS-Fehler. Ebenso bleibt kaels `albedoUrl` auf der Probe-Route
  `/hero-sheets/kael.png` (kein /v2-Deliverable, Stand K2 der Mira-Lane) — ohne
  Route-Interception schlägt der kael-Load fehl und wird sauber abgefangen
  (try/catch, `failed`-Liste).

## K2 — Test (Commit 448a4640)

`tests/hero-figures-bind.test.ts` (4 Tests, grün):

1. **String-Scan:** `/hero-sheets/` kommt in src/render3d/hero.ts **0×** vor
   (absichtlich streng: Lade-Pfad UND Kommentare).
2. **Verdrahtung:** hero.ts importiert `FIGURE_SHEET_SOURCES` aus `./billboards`
   und lädt über `FIGURE_SHEET_SOURCES[id].albedoUrl`; alter Template-String-
   Ladepfad weg.
3. **SSOT-Deckung:** für jede `HERO_IDS`-id existiert ein Eintrag mit nicht-
   leerer `albedoUrl`.
4. **Mira-Pin:** `FIGURE_SHEET_SOURCES.mira` = `/v2/figures/mira/mira_albedo.png`
   + `mira.json` (konsistent mit tests/mira-figures-bind.test.ts), Dateien
   existieren in `public/`.

`npx vitest run tests/render3d-hero-bind.test.ts tests/mira-figures-bind.test.ts
tests/hero-figures-bind.test.ts` → 31/31 grün; tsc rc=0.

## K3 — Probe + Doku (Commit <K3-SHA>)

`scripts/m11-hero-figures-bind-probe.mjs` (Muster m11-mira-bind-probe.mjs): lädt
`?hero=mira` über den echten Hero-Renderpfad **ohne jegliche Sheet-Route-
Interception** — die Albedo kommt direkt aus `public/` über die SSOT-URL.

Probe-Lauf (rc=0, Belege `~/games/.evidence/m11-render3d-hero-figures-bind/`,
probe.json + sim-front.png):

- Quelle verzeichnet: `http://…/v2/figures/mira/mira_albedo.png` (einziger
  Sheet-Request), **hardcodeRequests: []** — kein Request auf die alte Route.
- `hero.loaded = ["mira"]`, failed leer; gebundenes Sheet cellPx 278, 2224²
  (8 dirs × 8 frames) — 278-px-Vertrag unverändert.
- Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein
  SwiftShader (Regel Mess-Sperre/Beleg gültig).
- **0 JS-Fehler** (pageerror/console.error leer).

**Freigabe für die Mira-Lane:** `scripts/m11-mira-bind-probe.mjs` kann den
Umweg abbauen — die Route `**/hero-sheets/mira.png` (Z. 340–341) wird nach
diesem Merge nie mehr angefragt (der Lade-Pfad fragt die SSOT-URL). Der
In-Memory-Patch im Mira-Probe (Restpunkt 1) wirkt nur dort, wo die Route
greift; siehe offene Punkte.

## K4 — Abschluss

Alle 4 Karten (#21019–#21022) committet; `git status` sauber (eigene Reste
gelöscht, Belege liegen außerhalb des Repos). `.lane-done` im Worktree-Wurzel-
verzeichnis committet.

## Offene Punkte (ehrlich)

1. **Restpunkt-1-Patch (187 Salmon-px Stiefelspitze) ist NICHT Teil des SSOT-
   Lade-Pfads:** vorher hat `m11-mira-bind-probe.mjs` die GEPATCHTE Textur an
   die Hardcode-Route serviert; jetzt lädt hero.ts die Roher Albedo direkt aus
   `public/v2/figures/mira/` (md5-Pin `c0b2…c04` unverändert). Der
   Referenz-Patch `patchMiraBootSalmon()` liegt in billboards.ts (fremd-
   claimed), wird aber im Bind-Pfad nicht aufgerufen — der Mira-Probe sah den
   Stiefel-Patch, der Spiel-Pfad (front-Row) nicht. Empfehlung: eine Folgelane
   bindet den Patch in den Lade-Pfad (z. B. Patch-Feld in der SSOT oder Aufruf
   in `loadHeroSheetFromUrl` für Quellen mit Patch) — Bedarf ist in der
   requests.md nachzutragen, sobald billboards.ts wieder claim-frei ist.
2. **kael bleibt auf der Probe-Route** `/hero-sheets/kael.png` (kein /v2-
   Deliverable); ohne Route-Interception wird er nicht geladen (sauber
   abgefangen). Sobald ein Kael-Figure-Sheet gebunden ist, SSOT-Eintrag
   erweitern — dann auch den Typ `Record<HeroId,…>` prüfen.
3. `main.ts` (three-Spiel) rendert den Spieler weiterhin nur als Anker — echte
   In-Game-Figuren-Darstellung bleibt eigene Hero-Bind-Lane (wie in der
   Mira-Lane-Doku vermerkt).
4. Bekannter VFX-Hinweis aus der Mira-Abnahme (Laterne-Glow überstrahlt das
   Gesicht) ist hier nicht Gegenstand — unberührt.
