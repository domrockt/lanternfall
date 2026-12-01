# Lane m11-perf-probe-combat-flag

Reparatur der Perf-Probe `scripts/m11-perf-endgame-burst-probe.mjs`: sie lud
`src/render3d/index.html?sim=bind` **ohne** `combat=0`. Seit Commit `29295821`
(Entry-Default = Spieler-Build Kael/flail L1, v1-HP-Skalierung) bedeutet das
`combatMode = "player"` — die Probe maß also den Spieler-Build statt der
Bot-/Combat-off-Basis, obwohl sie einen Endgame-Burst-Kostenwert behauptet.

## K0 — VERIFY-FIRST: Modus-Aufloesung und Weg-Entscheidung

Gelesen (nur lesen, `src/render3d/simSource.ts` ist fremd geclaimt):

- `simSource.ts:147` `bindCombatMode: BindCombatMode | null = null` (Default aus),
  `enableBindCombat(mode = "bot")` setzt den globalen Schalter (`:150`).
- Konstruktor `simSource.ts:648-661`: `opts.combat` gewinnt; ohne Opts gilt
  `bindCombatMode`; `combatActive = combatMode !== null`. Nur bei
  `combatMode === "player"` wird `playerStartBuild()` gebaut und die
  v1-HP-Skalierung gewaehlt; sonst gilt die Bot-Basis (Pickup-Radius
  `PICKUP_RADIUS_BASE_PX`, Spawn-Ring `SPAWN_RING_RADIUS_MAX_PX`).
- `main.ts:2135`: `?sim=bind` ohne `combat` -> `enableBindCombat("player")`;
  `?combat=bot` -> Bot; `?combat=0` -> **kein** `enableBindCombat`
  (combatMode bleibt `null` = aus).

Beleg fuer die fruehere Semantik: bei Einfuehrung der Probe
(`b873029ea`) rief `main.ts` `enableBindCombat` **gar nicht** auf; Kampf war
also beim Laden aus (`combatMode === null`) und die Probe schaltete ihn erst
**nach** dem 30x-Vorspulen ueber ihren dokumentierten Harness-Hook
(`__lfEnableCombat`: `combatActive = true; buildWeapons()`) an.

**Entscheidung: `?combat=0` (nicht `?combat=bot`).**
Gruende:
1. `combat=0` reproduziert genau den Messaufbau der Probe-Einfuehrung
   (combatMode `null` beim Load, Kampf erst nach dem Vorspulen).
2. `?combat=bot` waere kein Ersatz: der Bot kaempft dann waehrend des
   30x-Vorspulens, raeumt das Feld leer und Minute 25 misst ~0 Gegner
   (genau deshalb schaltet die Probe den Kampf erst spaeter an — Kommentar
   im GUARD_PATCH).
3. Der Kampf-Modus wird damit nicht mehr per `evaluate` nachgebaut: die URL
   waehlt den Modus (combat off), der Harness-Hook nutzt den Ctor-Pfad
   `buildWeapons()` der Quelle.

Der Hook `__lfEnableCombat` bleibt noetig (combat=0 heisst: keine Waffen beim
Load) und ist der in `simSource.ts:139-143` dokumentierte Guard-/Probe-Pfad;
er baut keine eigene Waffenliste nach.

Belege: Entry ohne `enableBindCombat` = `b873029ea`; Entry-Default Spieler-Build
= `29295821`. Umsetzung K1 = `11db2ce70`, Test K2 = `c0767166b`.
Vorher-/Nachher-Zahlen: Abschnitt K3.

## K1/K2 — Fix und Vertrags-Test

- `scripts/m11-perf-endgame-burst-probe.mjs`: Entry-URL `?sim=bind&combat=0&res=host`.
  Nach dem Load wird `combatMode` der Bind-Quelle gelesen (`combatModeAtLoad`);
  ist er nicht `null`, bricht die Probe mit `Probe-Abbruch: combatMode=…` ab.
  `combatAfterEnable` belegt: Modus bleibt `null`, `combatActive` wird erst nach
  dem Vorspulen ueber `buildWeapons()` (Ctor-Pfad) aktiviert.
- `tests/m11-perf-probe-combat-flag.test.ts` pinnt: URL enthaelt `combat=0`,
  Abbruch-Guard vorhanden, kein `.combatMode =` / `enableBindCombat(` in der
  Probe, Aktivierung erst nach dem Fast-Forward. 4/4 gruen, `npx tsc --noEmit` rc=0.

## K3 — Mess-Beleg Vorher/Nachher

Aufbau: `flock /home/ai/games/.lf-perf.lock`, 640x360 (DPR 1), `--phase m25`,
Seed 90210 (Probe-Default), je Lauf `timeout 400`. Renderer in allen Laeufen
`Mesa Intel(R) Graphics (RPL-S)` (kein SwiftShader), 0 JS-Fehler.

WICHTIGER BEFUND VORHER: mit dem alten Aufbau (`?sim=bind` ohne `combat=0`,
also Player-Build) erreicht die Probe **Minute 25 gar nicht mehr**. Der
Player-Build levelt waehrend des 30x-Vorspulens auf, das Level-up-Panel pausiert
die Sim (`main.ts:1434 if (!levelupPaused) source.advance(dt)`), der Tick bleibt
bei ~12.500 stehen (150 s FF-Budget). Die Probe misst dann ~3 Gegner statt der
Endgame-Lage — ihre "Minute-25"-Zahl war also nicht nur der falsche Build,
sondern auch das falsche Szenario.

Darum drei Reihen:
- `before-*`: alter Aufbau unveraendert (3 Laeufe) — belegt den Stall.
- `before-m25-*`: alter Aufbau + Level-up-Auto-Clear im Vorspul-Loop (nur
  Messaufbau, gleiche Sim) — damit ein M25-Wert des Player-Builds existiert.
- `after-*`: Probe nach dem Fix (`combat=0`).

<!-- K3-TABELLE -->
Alle Laeufe: 640x360, Seed 90210, `--phase m25`, 0 JS-Fehler, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (kein SwiftShader).

| Reihe | Lauf | M25 erreicht | FF-Dauer | Tick | combatMode@Load | FPS avg (min 1 s) | Frame p50/p95 | Draw-Calls/Frame | JS-Ms/Frame (avg) | Gegner im Frame (avg) |
|---|---|---|---|---|---|---|---|---|---|---|
| before (alt) | 1 | **nein** | 150,4 s | 12.528 | n/a | 60,0 (59,9) | 16,7/16,8 | 37,2 | 1,48 | 3 |
| before (alt) | 2 | **nein** | 150,7 s | 12.365 | n/a | 60,0 (59,9) | 16,7/16,8 | 37,2 | 1,49 | 4 |
| before (alt) | 3 | **nein** | 150,3 s | 11.917 | n/a | 60,0 (59,9) | 16,7/16,8 | 37,2 | 1,40 | 3 |
| before-m25 | 1 | ja | 69,2 s | 89.697 | n/a (player) | 59,9 (59,0) | 16,7/16,8 | 38,6 | 1,72 | 18 |
| before-m25 | 2 | ja | 64,6 s | 89.692 | n/a (player) | 60,0 (59,9) | 16,7/16,8 | 38,5 | 1,82 | 17 |
| before-m25 | 3 | ja | 63,3 s | 90.873 | n/a (player) | 60,0 (59,9) | 16,7/16,8 | 38,5 | 1,41 | 14 |
| after (Fix) | 1 | ja | 51,2 s | 91.002 | **null** | 60,0 (59,9) | 16,7/16,7 | 38,9 | 1,61 | 45 |
| after (Fix) | 2 | ja | 51,4 s | 91.074 | **null** | 58,8 (55,4) | 16,7/16,8 | 38,9 | 4,35* | 43 |
| after (Fix) | 3 | ja | 51,1 s | 90.200 | **null** | 60,0 (59,9) | 16,7/16,8 | 40,0 | 1,55 | 39 |

\* `after-2` hat einen Ausreisser (p99 33,3 ms, JS avg 4,35 ms) — Parallel-Last
einer anderen Lane im selben Fenster; die beiden anderen After-Laeufe liegen bei
1,55-1,61 ms. `before-1` lief ebenfalls parallel zu `npx tsc`/`vitest`; die
Stall-Werte sind ueber alle drei Laeufe identisch, das Ergebnis ist davon nicht
beruehrt.

Delta (Median, `before-m25` → `after`):

| Kennzahl | vorher (Player-Build, M25) | nachher (combat=0, M25) | Delta |
|---|---|---|---|
| Fast-Forward bis M25 | 64,6 s | 51,2 s | **-20,7 %** |
| Gegner im Messfenster (avg) | 17 | 43 | **+153 %** (2,5x) |
| Draw-Calls/Frame | 38,5 | 38,9 | +1,0 % |
| JS-Ms/Frame (avg) | 1,72 | 1,61 | -6,4 % |
| FPS avg | 60,0 | 60,0 | 0 |
| Frame p95 | 16,8 ms | 16,8 ms | 0 |

Einordnung: bei 640x360 ist die Probe ohnehin vsync-gedeckelt (60 FPS), das
Delta liegt daher in der **Lage**, die gemessen wird: der alte Aufbau steht bei
Minute ~3,5 mit 3 Gegnern und ~37 Draw-Calls (Idle-Basis), der reparierte Aufbau
misst Minute 25 mit ~43 Gegnern. Draw-Calls/Frame und JS-Zeit pro Frame steigen
durch die dichtere Szene praktisch nicht (Billboard-Batching traegt); die
Endgame-Burst-Kosten dieser Probe sind damit wieder auf der dokumentierten Basis
vergleichbar. Kein Abnahme-Tor, nur Delta (wie im Briefing gefordert).

Mess-JSON (kompakt, 9 Laeufe): `shots/abnahme/m11-perf-probe-combat-messreihe.json`.
Volltext-JSONs: `~/games/.evidence/m11-perf-probe-combat-flag/m11-perf-endgame-burst-*.json`.

Reproduktion:

```
flock /home/ai/games/.lf-perf.lock timeout 400 node scripts/m11-perf-endgame-burst-probe.mjs \
  --phase m25 --w 640 --h 360 --tag after-N --out ~/games/.evidence/m11-perf-probe-combat-flag
```

## K4 — Restliste: andere Probes mit demselben Muster (Ausblick, NICHT gefixt)

Kriterium: `scripts/*.mjs` mit Entry-URL `.../index.html?...sim=bind...` und
**ohne** `combat=` in dieser URL. Stand heute: **102** Probes laden den Entry,
nur **5** waehlen den Modus explizit (`m11-fx-hit-einschlag-probe`,
`m11-hit-waffen-id-probe`, `m11-perf-endgame-burst-probe` (dieser Fix, `combat=0`);
`m11-weapon-vfx-live-probe`, `m11-v2-fullrun-guard` (`combat=bot`)) — **97**
laufen ohne Modus, also seit `29295821` im Spieler-Build.

Priorisiert (Zahlen aus diesen Probes tauchen in Abnahmen auf bzw. gleiches Muster):

| Probe | Was sie misst | Risiko |
|---|---|---|
| `scripts/m11-hero-gameentry-perf.mjs` | FPS/Frame-Zeiten des Game-Entry | hoch — Perf-Zahl ohne Modusangabe |
| `scripts/m11-schatten-budget-probe.mjs` | Schatten-Budget, `TIME_SCALE 30` (gleiches Vorspul-Muster) | hoch — M25-Stall moeglich |
| `scripts/m11-fx-cap-probe.mjs` | Draw-Calls/FX-Cap | mittel |
| `scripts/m11-sim-nan-quelle-probe.mjs` | NaN-Quelle mit Bot/Kampf | mittel |
| `scripts/m11-ladezeit-v2-probe.mjs` | Ladezeit bis Titel | niedrig (Build-Groesse, nicht Sim) |

Sauber ist z. B. `scripts/m11-entry-sicht-dichte-probe.mjs`: es baut die Quelle
selbst mit `createSimBindSource(seed, { combat })` — das ist der Weg, den die
uebrigen Probes uebernehmen sollten (Opts statt URL-Default).

Nicht in dieser Lane gefixt (Tabu: fremde `scripts/m11-*-probe.mjs`).


## Merge (2026-12-01)

- Rebase auf main (Pflicht) ohne inhaltliche Konflikte; nur `.opencode/board.json` kollidierte (je Commit) — auf main-Stand aufgeloest, Lane-Karten danach per `board_add` neu angelegt (`lane #33386`-`#33390` → `#33609`-`#33613`).
- Merge `0583f839b4a9ac0ef0b618a8edec8d1afbcdc649` (`--no-ff`). `git merge-base --is-ancestor m11-perf-probe-combat-flag main` rc=0.
- `.lane-done` nach dem Merge entfernt (`87cbae659`), damit keine neue Lane den Marker erbt.
- Build + Tests auf main gruen: `npm run build` ok, `npm test` 554 Dateien / 5977 Tests gruen.
- Kontroll-Screenshots (`--wait 4000`, 0 JS-Fehler): `shots/merge-m11-perf-probe-combat-flag-check-960.png`, `shots/merge-m11-perf-probe-combat-flag-check-1280.png` — Spielfeld vollstaendig (Terrain, Requisiten, Wasser, Held), keine schwarzen Streifen im Canvas.
