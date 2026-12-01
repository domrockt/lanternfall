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
