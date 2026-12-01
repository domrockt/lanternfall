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

