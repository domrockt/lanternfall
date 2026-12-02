# Lane m11-merge-strand-triage — Merge-Strand-Triage (2026-12-02)

Auftrag (Argus-Sweep 2026-12-02 ~02:40Z): 18 Lane-Branches tragen eine committete `.lane-done`,
sind aber kein Vorfahr von main. Diese Lane erhebt den Ist-Stand (K0), schreibt Merge-Briefings
fuer die MERGE-Kandidaten (K1) und schliesst ab (K2).

**Harte Regeln dieser Lane:** keine Merges, kein Branch loeschen, keine Produktdateien aendern.
Nur lesende git-Befehle auf Refs. Zeitbox 60 min; lane-Branch `m11-merge-strand-triage`.

Ausgangsstand: my worktree = `main` @ `ef37a601c` (2026-12-02).

## Methode (reproduzierbar, alles lesend)

```bash
# Existenz/Stand je Branch
git merge-base --is-ancestor <branch> main            # rc=1 = nicht Vorfahr
git log -1 --format='%h %ad %s' --date=iso-strict <branch>
git rev-list --count main..<branch>                   # Commits ausserhalb mains
git diff --numstat main...<branch> -- . ':(exclude).opencode/board.json' ':(exclude).lane-done'
# .lane-done-Inhalt
git show <branch>:.lane-done | head -3
git show <branch>:.lane-done | grep -inE 'FAIL|REDUNDANT|verworfen|verzicht'
# Test-Merge OHNE Worktree (git 2.43): merge-tree schreibt einen Baum mit Konfliktmarkern
git merge-tree --write-tree --name-only main <branch>          # rc=0 = konfliktfrei
# Konflikt-Hunks je Datei zaehlen (aus dem merge-tree-Baum)
T=$(git merge-tree --write-tree main <branch> | head -1)
git show "$T:<pfad>" | grep -c '^<<<<<<<'
# "schon auf main?"-Stichprobe
git show main:<pfad> | grep -n '<kernsymbol>'
git log --oneline -3 main -- <pfad>
```

Hinweis zur Methode: statt eines temporaeren Worktrees wurde `git merge-tree --write-tree`
benutzt — gleiches Ergebnis (Konfliktliste + Konfliktmarker je Datei), aber ohne Checkout und
ohne Index-Eingriff; damit ist "nur lesend" maschinell eingehalten. Konflikte in
`.opencode/board.json` und `.lane-done` sind per Merge-Prozedur erwartet (board.json wird
verworfen, `.lane-done` geloescht) und zaehlen NICHT als Produktkonflikt.

## Ergebnis-Zaehler

| Klasse | Anzahl | Branches |
|---|---|---|
| **MERGE** | **3** | m11-render3d-entry-hud, m10-gfxinfo-parser-lib, m10-fx-overdraw-cap |
| **PRUEFEN** | **1** | m11-render3d-levelup-wahl-echt |
| **UEBERHOLT** | **14** | fx-nearest-und-review-fix, fx-licht-ssot, billboard-kanten, pickups-recipes, world-biome, simsource-debug-spawn, balance-damp-test, evo-fx-form-polish, quality-stacked-smoke, run-cpu-budget, chest-panel-ui, menu-art-crisp, palette-guard-evo, assets-zellframing-top6 |

Summe 18 = 3 + 1 + 14. Alle 18 sind weiterhin `rc=1` gegen main (Stand `ef37a601c`).

Kurzfassung des Befunds: **14 der 18 "Strände" sind Reste, kein verlorener Fortschritt.**
Bei 10 Branches liegt die Wirkung nachweislich schon auf main (Datei/Zeile bzw.
`main..branch` enthaelt nur noch Doku/Belege/Board). Bei 4 Branches existiert nur noch ein
Board-Rest-Commit. Echter, noch nicht auf main liegender Produktfortschritt: **4 Branches**
(3 MERGE, 1 PRUEFEN).

## K0 — Ist-Tabelle (18 Branches)

Produktdateien = `git diff --numstat main...<branch>` ohne `.opencode/board.json` und `.lane-done`.
"Test-Merge" = `git merge-tree --write-tree --name-only main <branch>`; Produktkonflikt = Konflikt
in einer Datei ausser board.json/.lane-done (Hunks aus dem merge-tree-Baum gezaehlt).

| # | Branch | letzter Commit | Produktdateien (n) | `.lane-done` (erste Zeilen) | FAIL/REDUNDANT? | Test-Merge | Klasse |
|---|---|---|---|---|---|---|---|
| 1 | `m11-render3d-entry-hud` | `face7649b` 2026-12-01 21:48 | 10: docs/lanes + 4×shots/abnahme PNG + nachher.json, `src/render3d/hud.ts` (+24), `src/render3d/main.ts` (+14/−2), 2 Tests | "Lane m11-render3d-entry-hud — HUD-Kern im 3D-Bind-Entry sichtbar" / "=====" / "Problem: ?sim=bind&combatMode=player zeigte Herzen/HP, XP, Level und Timer NICHT" | ja, aber geschlossen: "AD R1 3/5 FAIL ... → AD R2 4/5 PASS" | **konfliktfrei** (nur board.json/.lane-done) | **MERGE** |
| 2 | `m11-render3d-fx-nearest-und-review-fix` | `830773958` 2026-12-01 20:08 | 10: docs, `scripts/m11-fx-nearest-probe.mjs`, 4 PNG, `src/render3d/fx.ts` (−1), 3 Tests | "m11-render3d-fx-nearest-und-review-fix — fertig (K0-K4 + Review-Nachzuege; Commits ...)" | nein (nennt selbst "MagFilter-Hebel lag bereits auf main") | Konflikt `tests/render3d-fx-hit-einschlag.test.ts` (1 Hunk) | **UEBERHOLT** |
| 3 | `m11-render3d-levelup-wahl-echt` | `cfd002e87` 2026-12-01 18:17 | 9: docs, probe.mjs, 4 PNG, `src/render3d/hud.ts` (+42), `src/render3d/main.ts` (+9/−13), 1 Test | "Lane m11-render3d-levelup-wahl-echt — FERTIG" / "" / "Ist (vorher): Level-up-Wahl war Kosmetik." | nur historisch: "Reviewer-FAIL ... mit Commit 71c5ee522 behoben" | Konflikt `src/render3d/main.ts` (1 Hunk, nur Import-Liste) | **PRUEFEN** |
| 4 | `m11-render3d-fx-licht-ssot` | `822f535bf` 2026-12-01 19:41 | 4: docs, probe.mjs, `src/render3d/fxLights.ts` (+18/−13 = nur Kommentare), 1 Test | "m11-render3d-fx-licht-ssot — fertig (K0-K5, 6 Commits ...)" / "" / "Ergebnis: EIN v2-FX-Licht-SSOT `src/render3d/fxLights.ts`" | nein (FAIL nur als "0x123456 → FAIL, danach entfernt") | Konflikt `tests/m11-fx-licht-ssot.test.ts` (2 Hunks) | **UEBERHOLT** |
| 5 | `m11-render3d-billboard-kanten` | `b03f89e04` 2026-11-30 19:03 | 1: `tests/render3d-billboard-kanten.test.ts` (+19/−12) | "Lane m11-render3d-billboard-kanten — ABGESCHLOSSEN (2026-11-29)" / "" / "Ziel: art-director-Nebenfund post-dim-glow R1 Fund 6 ..." | nein | **konfliktfrei** (rc=0) | **UEBERHOLT** |
| 6 | `m11-pickups-recipes` | `759a393e4` 2026-11-29 01:43 | 1: `docs/lanes/m11-pickups-recipes.md` (+34/−12) | "# Lane m11-pickups-recipes — DONE (2026-11-29, Abschluss Versuch 2)" / "" / "Plan v2 A2/A3-Restposten: die 3 Pickups als v2-Parts-/Billboard-Rezepte" | nein | nur `.lane-done` (modify/delete) | **UEBERHOLT** |
| 7 | `m11-world-biome` | `97a42f84c` 2026-11-29 09:41 | 1: `src/render3d/terrain.ts` (+2) | "# Lane m11-world-biome — done 2026-11-28" / "" / "Biome + Licht-Stimmung im 3D-Proto ... (kein Vollumbau)" | nein | **konfliktfrei** (rc=0) | **UEBERHOLT** |
| 8 | `m11-render3d-simsource-debug-spawn` | `64c07f9b6` 2026-12-01 16:00 | 1: `docs/lanes/m11-render3d-simsource-debug-spawn.md` (+4/−4) | "m11-render3d-simsource-debug-spawn — Lane fertig (#32689-#32694)" / "" / "API: SimBindSource.debugSpawnEnemyNearPlayer(typ, n, seed)" | nein | nur `.lane-done`/board.json | **UEBERHOLT** |
| 9 | `m10-balance-damp-test` | `c59542b38` 2026-11-28 20:36 | 2: `shots/m10-passive-math-caps.json`, `…-matrix.json` (je 1 Zeile: `generatedAt`) | "Lane m10-balance-damp-test — abgeschlossen, Versuch 3 (2026-11-28)" / "" / "Ergebnis: Lane REDUNDANT geschlossen." | **REDUNDANT** (Zeile 3) | Konflikt beide shots-JSON (nur Zeitstempel) | **UEBERHOLT** |
| 10 | `m10-evo-fx-form-polish` | `e39fb1c9d` 2026-11-28 20:36 | 3: `src/gfx/gen-fx.ts` (+1/−2), `tests/evo-fx-form-polish.test.ts`, `tests/fixtures/palette-fx-guard.json` | "# Lane m10-evo-fx-form-polish — DONE (2026-11-28)" / "" / "Querschnitts-Fix über 5 von 6 Evo-Effekten ..." | nein | Konflikt `tests/fixtures/palette-fx-guard.json` (4 Hunks) | **UEBERHOLT** |
| 11 | `m10-fx-overdraw-cap` | `12a7b42c7` 2026-11-28 20:55 | 1: `scripts/m10-fx-overdraw.mjs` (+16/−2) | "# Lane m10-fx-overdraw-cap — fertig (2026-11-27)" / "" / "Overdraw-Deckel für additive FX: Attribution, Fix, Nachmessung, Lesbarkeit." | nein ("reviewer PASS nach anfänglichem FAIL" = geschlossen) | **konfliktfrei** (rc=0) | **MERGE** |
| 12 | `m10-gfxinfo-parser-lib` | `8760cd417` 2026-11-28 20:36 | 5: docs, `scripts/lf-device-gfxinfo.mjs` (neu, 104), `…d.mts` (neu, 52), `scripts/m10-janky-remeasure.mjs`, `tests/device-gfxinfo-lib.test.ts` (neu, 153) | "# Lane m10-gfxinfo-parser-lib — ABGESCHLOSSEN (2026-11-28)" / "" / "Das gfxinfo-Parsing der janky-remeasure-Lane ... ist in die wiederverwendbare Bibliothek ... gezogen" | nein | **konfliktfrei** (nur board.json) | **MERGE** |
| 13 | `m10-quality-stacked-smoke` | `5d994a1de` 2026-11-28 20:36 | 2: dieselben `shots/m10-passive-math-*.json` (je 1 Zeile `generatedAt`) | "Lane m10-quality-stacked-smoke — Integrativer Qualitätsstufen-Smoke (NUR-MESS-Lane), abgeschlossen." / "" / "Ergebnis: Die gestapelte Qualitätsstufen-Kette schaltet ZUSAMMEN stabil." | nein | Konflikt beide shots-JSON (nur Zeitstempel) | **UEBERHOLT** |
| 14 | `m10-run-cpu-budget` | `9671c0bfe` 2026-11-28 20:36 | 2: dieselben `shots/m10-passive-math-*.json` (je 1 Zeile `generatedAt`) | "# Lane m10-run-cpu-budget — done (2026-11-28)" / "" / "Ziel: Android-/Tablet-Blocker auf dem CPU-Anteil ..." | nein | Konflikt beide shots-JSON (nur Zeitstempel) | **UEBERHOLT** |
| 15 | `m10-chest-panel-ui` | `b91a5ff86` 2026-11-28 20:36 | 0 | "# Lane m10-chest-panel-ui — fertig (2026-11-27)" / "" / "Fix: Untertitel im Truhen-Panel hängt jetzt an der Titel-Unterkante als Anker" | nein | nur board.json | **UEBERHOLT** |
| 16 | `m10-menu-art-crisp` | `5da3da4f7` 2026-11-28 20:36 | 0 | "Lane m10-menu-art-crisp — Menü-/HUD-Art-Qualität (A10: 4/5 → 5/5), 2026-11-27" / "" / "Ergebnis:" | nein (FAIL-Zeile 6 nennt behobene Icon-Kontrast-Fails 8→0) | nur board.json | **UEBERHOLT** |
| 17 | `m10-palette-guard-evo` | `09e582f19` 2026-11-28 20:36 | 0 | "Lane m10-palette-guard-evo — Palette-Compliance auf Evo-FX-/Boss-/Truhen-Texturen erweitert. FERTIG, Reviewer PASS." / "" / "Was:" | nein | nur board.json | **UEBERHOLT** |
| 18 | `m11-assets-zellframing-top6` | `f7bb53d20` 2026-12-01 03:09 | 0 | "Lane m11-assets-zellframing-top6 — fertig (K1–K5, 4 Commits + Abschluss)." / "" / "Ziel: Zell-Framing der 96er-Gegner-Atlanten ..." | nein | nur board.json | **UEBERHOLT** |

## Begruendungen je Klasse

### MERGE (3) — Briefings in `.dispatch/requests.md`

**1. `m11-render3d-entry-hud` — MERGE.**
Produkt-Diff echt und nicht auf main: `hudOverlaySize()` fehlt auf main
(`git show main:src/render3d/hud.ts | grep hudOverlaySize` → leer); der Branch legt es an und
verdrahtet es in `main.ts` (HUD-Backing in Anzeige-Geraetepixeln). Die K2-Haelfte
(`hudShownScale`-Klemmung) ist bereits auf main, die K4-Nachbesserung (AD R2) nicht.
`.lane-done` enthaelt kein offenes FAIL (AD R1 3/5 FAIL → R2 4/5 PASS), kein REDUNDANT.
Test-Merge konfliktfrei in allen Produktdateien (nur board.json/.lane-done).
Restrisiko, im Briefing als Karte: Fremddatei-Ausnahme `tests/main-bossmirror-live.test.ts`
(Rohtext-Pin) — laut `.lane-done` im Lane-Commit begruendet, muss beim Merge mit-reviewed werden.

**2. `m10-gfxinfo-parser-lib` — MERGE.**
Neue Bibliothek + Test existieren auf main nicht (`git cat-file -e main:scripts/lf-device-gfxinfo.mjs`
→ NO, ebenso `…d.mts`, `tests/device-gfxinfo-lib.test.ts`). Übernahme in
`scripts/m10-janky-remeasure.mjs` ist ein reiner Import-Refactor (inline `num()`-Regexe →
`parseGfxinfo`), Gegenprobe gegen archivierte Geräte-Dumps steht in der `.lane-done`.
Kein FAIL/REDUNDANT, Test-Merge konfliktfrei (nur board.json). Reine Werkzeug-/Mess-Lib,
kein Spielverhalten.

**3. `m10-fx-overdraw-cap` — MERGE (kleiner Rest).**
Der eigentliche K2-Fix (Glow-Budget) ist laengst auf main (`git merge-base --is-ancestor d381bad main`
→ rc=0, ebenso Review-Fix `fdede49`). Uebrig bleibt genau eine Produktdatei:
`scripts/m10-fx-overdraw.mjs` +16/−2 = Renderer-String (`readRenderer`) in beiden Messpfaden
(`interleaved` + `runOnce`) und im Ergebnis-JSON. Damit erfuellt die Probe die Pflicht
"jeder Perf-Beleg nennt den WebGL-Renderer" (AGENTS.md, SwiftShader = ungueltig).
Test-Merge konfliktfrei, kein offenes FAIL ("reviewer PASS nach anfänglichem FAIL" = geschlossen).

### PRUEFEN (1)

**`m11-render3d-levelup-wahl-echt` — PRUEFEN (Konflikt, sonst merge-reif).**
Produkt-Diff echt: `levelupCardIndexAtClient()` (Client→Backing→Content-Raum, K3c),
`begin()` oeffnet bei leerem `generateOffers` kein Panel mehr, `main.ts`-Verdrahtung.
Auf main fehlen beide Symbole (`git show main:src/render3d/hud.ts | grep -E 'levelupCardIndexAtClient'`
→ leer). Es gibt genau EINEN Konflikt-Hunk, und der ist trivial: die Import-Liste in
`src/render3d/main.ts` — main hat `hudDisplayScale` dazubekommen, der Branch kennt das Symbol
nicht. **Naechster Schritt:** erst `merge-m11-render3d-entry-hud-r2` landen (gleiche Dateien
`hud.ts`/`main.ts`, sonst zwei parallele main.ts-Merges), dann neu abrechnen; Erwartung:
Konflikt loest sich durch "beide Importe behalten", danach normaler Merge-Pfad
(`merge-m11-render3d-levelup-wahl-echt-r2`). Wenn der Merge-Job den Hunk nicht in 10 min loest:
Karte `blocked` mit Zitat dieses Absatzes.

### UEBERHOLT (14)

- **`fx-nearest-und-review-fix`**: Wirkung liegt auf main — MagFilter-Nearest `src/render3d/fx.ts:468/469`,
  own-key-Guards `fx.ts:382` (`hasOwnProperty` auf `FX_HIT_IMPACT_BY_WEAPON`) und `fx.ts:571`
  (`FX_HIT_TINT_BY_WEAPON`), Test-Pins `tests/sim-events.test.ts:278` (`simWeaponIdOf("toString")`).
  Der Branch-Rest ist `- if (!base) return …` (tote Defensiv-Zeile, main hat sie noch) plus
  Test-Text-Konflikt. Die eigene `.lane-done` nennt Abnahme 2 offen (+12,4 % < 15 %) — das ist
  eine Zielverfehlung, kein Merge-Grund. **Nicht nachziehen.**
- **`fx-licht-ssot`**: `src/render3d/fxLights.ts` existiert auf main; der Branch-Diff darauf ist
  ausschliesslich Kommentar-/Doku-Text (`FX_LIGHT_V2_HUE_DEG`-Begruendung, "kein Rechen-Eingang").
  Rest = 2 Kommentarzeilen + Test-Haertung (`tsFiles()` rekursiv statt flach) mit Konflikt.
  Wenn die Test-Haertung gewuenscht ist: Ein-Datei-Nachzug, kein Lane-Merge. **Nicht nachziehen.**
- **`billboard-kanten`**: `tests/render3d-billboard-kanten.test.ts` liegt auf main; der Branch
  schreibt nur die Pin-Referenz um (lobe → shard, "Rebase-Konfliktloesung" nach
  `m11-render3d-fx-kern-sat` K3). Beide Tests laufen auf main gruen
  (`npx vitest run tests/render3d-billboard-kanten.test.ts` → PASS, 25 Tests mit levelup-Test).
  Kein Mehrwert. **Nicht nachziehen.**
- **`pickups-recipes`**: alle drei Rezepte auf main (`assets/recipes/pickups/{gem-xp,chest,lantern-heart}.json`,
  Commits `84002fc31`/`5acf3acd7`/`2fa7349aa`). Rest ist die Lane-Doku. **Nicht nachziehen.**
- **`world-biome`**: `terrainHeight(x,z)` liegt auf main (`src/render3d/terrain.ts:102`,
  eingefuehrt mit `a8f487749` = derselbe Lane-K1-Commit). Der Branch-Commit "Pause-Snapshot WIP"
  wuerde die Funktion nur ein zweites Mal anlegen. **Nicht nachziehen.**
- **`simsource-debug-spawn`**: API auf main (`src/render3d/simSource.ts:929` und `:1405`,
  `debugSpawnEnemyNearPlayer`). Rest ist die Lane-Doku. **Nicht nachziehen.**
- **`balance-damp-test`**: eigene `.lane-done` Zeile 3: "Lane REDUNDANT geschlossen." Diff =
  zwei Beleg-JSONs mit neuerem `generatedAt`. **Nicht nachziehen.**
- **`evo-fx-form-polish`**: Wirkung vollstaendig auf main — `src/gfx/gen-fx.ts:1026`
  `thorn_storm palette: [30, 31, 20]`, `thunder_seal` ohne `drawScale` (Z. 1033-1038), inklusive
  der Lane-Kommentare "m10-evo-fx-form-polish: in Zielgröße 96x96 gebacken". Rest ist der
  Fixture-Konflikt in `tests/fixtures/palette-fx-guard.json` (veralteter Stand). **Nicht nachziehen.**
- **`quality-stacked-smoke`, `run-cpu-budget`**: Diff je zwei `shots/m10-passive-math-*.json`,
  Aenderung = nur `generatedAt`. Konflikt ebenfalls nur Zeitstempel. Mess-Lanes ohne
  Produktcode; Belege sind in `~/games/.evidence/`, nicht im Repo zu pflegen. **Nicht nachziehen.**
- **`chest-panel-ui`, `menu-art-crisp`, `palette-guard-evo`, `assets-zellframing-top6`**:
  Produkt-Diff 0. `main..<branch>` enthaelt genau einen Commit ("Pause-Snapshot WIP"), und der
  beruehrt ausschliesslich `.opencode/board.json` (z. B. `m10-chest-panel-ui`: `1 file changed`,
  nur board.json). Die Arbeit ist also bereits in main-Historie. **Nicht nachziehen.**

## K1 — Merge-Briefings

Geschrieben in `/home/ai/games/.dispatch/requests.md`, Abschnitt
"Merge-Briefings aus m11-merge-strand-triage" (3 Bloecke, `mode: main`, `priority: 7`,
kein `fastpath:`):

| id | Branch | area (Anzahl) |
|---|---|---|
| `merge-m11-render3d-entry-hud-r2` | m11-render3d-entry-hud | 11 Dateien + board.json |
| `merge-m10-gfxinfo-parser-lib-r2` | m10-gfxinfo-parser-lib | 5 Dateien + board.json |
| `merge-m10-fx-overdraw-cap-r2` | m10-fx-overdraw-cap | 1 Datei |

Reihenfolge: `entry-hud` zuerst (haelt `main.ts`/`hud.ts`), danach optional
`levelup-wahl-echt` (PRUEFEN-Nachzug, siehe oben). `gfxinfo-parser-lib` und `fx-overdraw-cap`
sind unabhaengig (Scripts/Tests ohne Beruehrung von `src/render3d/*`).

## Offene Punkte / Empfehlung an den Lead

1. **Nicht mergen, sondern schliessen (14):** Die Branches koennen stehen bleiben; sie tragen
   keinen verwertbaren Produktfortschritt mehr. Empfehlung: nach dem Merge der 3 Kandidaten
   die 14 Branches als "Rest" verwerfen (kein Loeschen durch diese Lane).
2. **`levelup-wahl-echt`** ist inhaltlich fertig und nur durch einen Import-Konflikt blockiert —
   nach `entry-hud` ein Nachzug-Briefing wert (1 Hunk, `src/render3d/main.ts` Import-Liste).
3. **Board-Hygiene:** Die 18 Branches haben alle eine committete `.lane-done`, aber offene
   Karten sind nicht Teil dieser Triage (fremde/verwaiste Karten werden nicht angefasst).
4. `m11-render3d-fx-nearest-und-review-fix` nennt selbst eine offene Abnahme (Effekt +12,4 %
   statt ≥ 15 %). Falls das Ziel weiter gilt: eigene Karte, nicht dieser Merge-Strand.

## Anhang A — Rohbelege (K0-Rerun moeglich)

Alle Zahlen sind mit den Kommandos aus "Methode" gegen `main` = `ef37a601c` erzeugt. Die
Test-Merge-Baeume (erste Zeile der `git merge-tree --write-tree`-Ausgabe, nur zur Nachpruefung;
die Baeume enthalten die Konfliktmarker und sind nicht gemergt):

| Branch | merge-tree rc | Baum |
|---|---|---|
| m11-render3d-entry-hud | 1 (nur board.json/.lane-done) | `8907c730c1e45f8507240a5c5aa01de7e9e931c6` |
| m11-render3d-fx-nearest-und-review-fix | 1 (Test-Konflikt) | `edab0190665da0d97b5f56e6103befe572657989` |
| m11-render3d-levelup-wahl-echt | 1 (main.ts-Konflikt) | `6761911ce283381c70a330b902680cf4b23ced0c` |
| m11-render3d-fx-licht-ssot | 1 (Test-Konflikt) | `ae53a6d2b370b2da3d57b2b44555ca924fb04c1b` |
| m11-render3d-billboard-kanten | 0 | `6ace878717a3629f3bb0e4241f5e3dcdc9c797dc` |
| m11-pickups-recipes | 1 (nur .lane-done) | `551c9b68ce0a4a77b20554d349f4a2ee72eebace` |
| m11-world-biome | 0 | `6ace878717a3629f3bb0e4241f5e3dcdc9c797dc` |
| m11-render3d-simsource-debug-spawn | 1 (nur board.json/.lane-done) | `4215c48569f96ad7cda381a3166acb6b90ae4d00` |
| m10-balance-damp-test | 1 (shots-JSON) | `c1fef22f1e5d742a2d0f298496e8c519ad95de69` |
| m10-evo-fx-form-polish | 1 (Fixture-Konflikt) | `baedd8454e68f1d889aa81d992c267579565f0d8` |
| m10-fx-overdraw-cap | 0 | `d56a8b26d8a9d5c1a175dd31db0e5094b5514346` |
| m10-gfxinfo-parser-lib | 1 (nur board.json) | `15ffb4f2af7d182602d0db54e90c4e169f817444` |
| m10-quality-stacked-smoke | 1 (shots-JSON) | `730deed82bcb342016655ca3653e1c83e67a31e3` |
| m10-run-cpu-budget | 1 (shots-JSON) | `1b4f22877bf86d8aacc87c36b3df16bc157c7502` |
| m10-chest-panel-ui | 1 (nur board.json) | `f8ad122fdd474ca4c32fc2fd8f5c3400365701fe` |
| m10-menu-art-crisp | 1 (nur board.json) | `6d27662e248df9d931b0a89f7911e3f40eb92d85` |
| m10-palette-guard-evo | 1 (nur board.json) | `673fdb45a6458c14c5972986e2c6cea0da1c4751` |
| m11-assets-zellframing-top6 | 1 (nur board.json) | `9a0098bff245a41a0811065079211b2107a7a295` |

**Re-Check nach main-Fortschritt:** Waehrend der Lane sind auf main zwei weitere Merges
gelandet (`72dd85bd7`/`9ebf7c51a`, m11-look-toon-lichtbaender-rest; beruehrt `src/render3d/lights.ts`,
`materials.ts`, `post.ts`, nicht `hud.ts`/`main.ts`). Gegen `main = 9ebf7c51a` erneut geprueft:
entry-hud und gfxinfo-parser-lib nur board.json-Konflikt, fx-overdraw-cap rc=0, levelup-wahl-echt
weiter genau 1 Hunk in `src/render3d/main.ts` — alle vier Klassifikationen unveraendert.

Zusatzpruefungen (jeweils ein Befehl, Ergebnis im Text der Begruendungen):
`git merge-base --is-ancestor d381bad main` rc=0 · `git merge-base --is-ancestor fdede49 main`
rc=0 (fx-overdraw-Fix auf main) · `git ls-tree -r --name-only main -- assets/recipes/pickups`
→ 3 Rezepte · `git log --oneline -2 main -S "export function terrainHeight" -- src/render3d/terrain.ts`
→ `a8f487749` · `npx vitest run tests/render3d-billboard-kanten.test.ts tests/render3d-levelup-wahl-echt.test.ts`
→ 2 Dateien / 25 Tests PASS (main-Stand).

## Anhang B — Merge-Briefings (Kopie des Dispatcher-Blocks, K1)

Der lebende Block steht in `/home/ai/games/.dispatch/requests.md` (Abschnitt
"Merge-Briefings aus m11-merge-strand-triage"). Hier die Kopie fuer main.
(18 Branches: 3 MERGE, 1 PRUEFEN, 14 UEBERHOLT). Hier nur die 3 MERGE-Kandidaten.
Alle drei sind per `git merge-tree --write-tree` gegen main `ef37a601c` konfliktfrei in
Produktdateien geprueft (Konflikt nur in `.opencode/board.json` bzw. `.lane-done`).
Jeder Block ist vollstaendig kopierbar; **kein `fastpath:`-Header** (normaler Pfad).

---

### 1) id: merge-m11-render3d-entry-hud-r2

```
id: merge-m11-render3d-entry-hud-r2
mode: main
priority: 7
branch: m11-render3d-entry-hud
owner: engine-dev (Mika)
source: Lane m11-merge-strand-triage (docs/lanes/m11-merge-strand-triage.md, K0 #1)
area:
  docs/lanes/m11-render3d-entry-hud.md
  shots/abnahme/m11-entry-hud-1280x720-host.png
  shots/abnahme/m11-entry-hud-1280x720.png
  shots/abnahme/m11-entry-hud-640x360-host.png
  shots/abnahme/m11-entry-hud-640x360.png
  shots/abnahme/m11-entry-hud-nachher.json
  src/render3d/hud.ts
  src/render3d/main.ts
  tests/main-bossmirror-live.test.ts
  tests/render3d-entry-hud.test.ts
  .opencode/board.json   (Konflikt: verwerfen, main-Board behalten)
```

Inhalt: `hudOverlaySize()` (HUD-Canvas in Anzeige-Geraetepixeln, AD-R2-Nachbesserung) in
`src/render3d/hud.ts` + Verdrahtung in `src/render3d/main.ts`. Auf main nachweislich NICHT
vorhanden (`git show main:src/render3d/hud.ts | grep hudOverlaySize` → leer); die
K2-Klemmung (`hudShownScale`) ist schon auf main, dieser Merge bringt nur die K4-Nachbesserung
plus Belege. AD R2 4/5 PASS, kein offenes FAIL/REDUNDANT.

Standard-Merge-Prozedur:
1. main-Worktree sauber ziehen; `git checkout -- .opencode/board.json` (dirty Board verwerfen).
2. Lane-Branch auf main rebasen. Konflikte: `.lane-done` → `git rm .lane-done` (gehoert nicht
   nach main); `.opencode/board.json` → main-Stand behalten, Lane-Karten spaeter per `board_add`.
3. `git merge --no-ff m11-render3d-entry-hud` (Merge-Commit "Merge branch '…'").
4. Karten: die Lane-Karten per `board_add` mit Notiz `lane #<alt>` anlegen; nach gruenem
   Merge auf `board_move … done` (nur eigene Karten).
5. Kontroll-Shots (`shots/merge-m11-render3d-entry-hud-check-*.png`, 640x360 + 1280x720) mit
   `--wait 4000`; HUD-Kern (Herzen/HP, XP, Level, Timer) muss sichtbar sein.
6. `npx tsc --noEmit` rc=0, `npm run build` rc=0, Tests (`npx vitest run`) gruen.
7. **Besonders pruefen:** `tests/main-bossmirror-live.test.ts` ist eine Fremddatei-Ausnahme
   (Rohtext-Pin auf `lowRes|hudRes`) — laut Lane-`.lane-done` im Lane-Commit begruendet; wenn
   der Pin auf main bricht, Fix im Merge-Commit begruenden, nicht Test loeschen.
8. Fertig ist der Job nur mit Beleg: `git merge-base --is-ancestor m11-render3d-entry-hud main`
   rc=0 UND `git log -2 --oneline` zeigt den Merge-Commit.

---

### 2) id: merge-m10-gfxinfo-parser-lib-r2

```
id: merge-m10-gfxinfo-parser-lib-r2
mode: main
priority: 7
branch: m10-gfxinfo-parser-lib
owner: engine-dev (Mika)
source: Lane m11-merge-strand-triage (docs/lanes/m11-merge-strand-triage.md, K0 #12)
area:
  docs/lanes/m10-gfxinfo-parser-lib.md
  scripts/lf-device-gfxinfo.d.mts
  scripts/lf-device-gfxinfo.mjs
  scripts/m10-janky-remeasure.mjs
  tests/device-gfxinfo-lib.test.ts
  .opencode/board.json   (Konflikt: verwerfen, main-Board behalten)
```

Inhalt: extrahierte gfxinfo-Bibliothek (`parseGfxinfo`, `diffGfxinfo`, `jankyDeadlineMs`,
`parseDumpsysRefreshRate`) + 153-Zeilen-Test; `scripts/m10-janky-remeasure.mjs` nutzt sie statt
der inline-Regexe. Alle drei Dateien fehlen auf main (belegt). Reine Mess-/Werkzeug-Lib, kein
Spielverhalten. Kein offenes FAIL/REDUNDANT.

Standard-Merge-Prozedur:
1. main-Worktree sauber ziehen; `git checkout -- .opencode/board.json` (dirty Board verwerfen).
2. Lane-Branch auf main rebasen; `.lane-done` → `git rm`; board.json-Konflikt → main-Stand.
3. `git merge --no-ff m10-gfxinfo-parser-lib`.
4. Karten per `board_add` mit Notiz `lane #<alt>`, nach gruenem Merge `board_move … done`.
5. Kontroll-Shot (`shots/merge-m10-gfxinfo-parser-lib-check.png`) mit `--wait 4000` nur als
   Rauchtest (kein UI-Change) — Pflicht ist der Testlauf.
6. `npx tsc --noEmit` rc=0, `npm run build` rc=0, `npx vitest run tests/device-gfxinfo-lib.test.ts`
   plus Gesamt-Suite gruen.
7. Fertig ist der Job nur mit Beleg: `git merge-base --is-ancestor m10-gfxinfo-parser-lib main`
   rc=0 UND `git log -2 --oneline` zeigt den Merge-Commit.

---

### 3) id: merge-m10-fx-overdraw-cap-r2

```
id: merge-m10-fx-overdraw-cap-r2
mode: main
priority: 7
branch: m10-fx-overdraw-cap
owner: engine-dev (Mika)
source: Lane m11-merge-strand-triage (docs/lanes/m11-merge-strand-triage.md, K0 #11)
area:
  scripts/m10-fx-overdraw.mjs
```

Inhalt (kleiner Rest): Renderer-String (`readRenderer`, `WEBGL_debug_renderer_info`) in beiden
Messpfaden (`runInterleaved`, `runOnce`) und im Ergebnis-JSON der Overdraw-Probe. Der eigentliche
K2-Glow-Budget-Fix ist bereits auf main (`d381bad`, `fdede49` sind Vorfahren). Damit erfuellt die
Probe die Pflicht "jeder Perf-Beleg nennt den WebGL-Renderer" (SwiftShader = ungueltig).
Kein Konflikt, kein offenes FAIL ("reviewer PASS nach anfänglichem FAIL").

Standard-Merge-Prozedur:
1. main-Worktree sauber ziehen; `git checkout -- .opencode/board.json` (dirty Board verwerfen).
2. Lane-Branch auf main rebasen; `.lane-done` → `git rm`.
3. `git merge --no-ff m10-fx-overdraw-cap`.
4. Karten per `board_add` mit Notiz `lane #<alt>`, nach gruenem Merge `board_move … done`.
5. Kein Sicht-Change (nur Probe) → Kontroll-Shot entfaellt; stattdessen Syntax-/Start-Rauchtest:
   `node --check scripts/m10-fx-overdraw.mjs` rc=0.
6. `npx tsc --noEmit` rc=0, `npm run build` rc=0, Tests grün. KEIN Perf-Lauf in diesem Job
   (Messung nur mit `flock /home/ai/games/.lf-perf.lock`).
7. Fertig ist der Job nur mit Beleg: `git merge-base --is-ancestor m10-fx-overdraw-cap main`
   rc=0 UND `git log -2 --oneline` zeigt den Merge-Commit.

---

### Nachzug-Hinweis (kein eigener MERGE-Kandidat): m11-render3d-levelup-wahl-echt

PRUEFEN, nicht MERGE: einziger Produktkonflikt ist die Import-Liste in `src/render3d/main.ts`
(main hat `hudDisplayScale` dazubekommen). Inhaltlich fertig (`levelupCardIndexAtClient`,
kein Panel bei leerem `generateOffers`). **Reihenfolge:** erst
`merge-m11-render3d-entry-hud-r2` landen (gleiche Dateien `hud.ts`/`main.ts`), danach
`merge-m11-render3d-levelup-wahl-echt-r2` mit derselben Prozedur anlegen; Konfliktloesung =
beide Importe behalten. Wenn der Hunk nicht in 10 min loest: Karte `blocked` mit Zitat aus
`docs/lanes/m11-merge-strand-triage.md` (Abschnitt PRUEFEN).
