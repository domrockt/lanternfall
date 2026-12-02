# Lane m11-render3d-waffen-dauer-mods — Dauer-Mods (`effectiveDuration`) + Evo-Level-Kurve im Bind-Pfad

Anlass: Board **#34612** (Reviewer-Befund der gemergten Lane `m11-render3d-waffenparitaet-v1`).
Der Bind-Rebuild wendet `effectiveDuration` (Sanduhr/`durationPct`) nicht an; die drei v1-Dauerstellen
tragen im Bind-Pfad feste Zahlen. Teil 2: die Evolutionen laufen über `EVOLUTIONS.baseWeapon` (Basis-Level),
die eigene v1-Tabelle `src/data/evolution-weapons.ts` (`EVOLUTION_WEAPONS`) wird nicht gelesen.

Nach Vorbild `docs/lanes/m11-render3d-waffenparitaet-v1.md`: jede Zahl aus `src/data/**`, Tests pinnen die
Formel, offene Punkte werden benannt statt erfunden.

Claim-Bereich (Disponent): `src/render3d/simSource.ts`, `src/logic/stats.ts`,
`tests/m11-waffen-dauer-mods.test.ts`, `scripts/m11-waffen-dauer-probe.mjs`, diese Doku.
`src/render3d/{weaponsVfx,fx,groundFx,main,pickups,post,billboards}.ts` sind tabu.

---

## K0 VERIFY-FIRST — Ist-Messung der 3 Dauern (Probe vor dem Fix)

**Werkzeug:** `scripts/m11-waffen-dauer-probe.mjs --tag vorher|nachher`. Reine Node-Sim-Ticks
(`createSimBindSource`, `combat:"player"`, Seed 101, Sicht 640×360) — kein WebGL, keine flock-Sperre.
Der Build wird über den dokumentierten Annahme-Seam `chestRewardTarget` gesetzt (derselbe Seam, den der
Entry mit `powerupsLayer.build` nutzt). Je Waffe drei Builds: ohne Sanduhr, Sanduhr L1, Sanduhr L5;
die Mods kommen ausschließlich aus `PASSIVES.hourglass` (`perLevel({durationPct:10})`, also +10 %/Stufe).

Beleg: `~/games/.evidence/m11-render3d-waffen-dauer-mods/vorher.json`.

### Ist-Werte (vor dem Fix) — Faktor über alle Sanduhr-Stufen 1,0 (= Bug)

| Waffe | Messgröße | ohne Sanduhr | L1 (+10 %) | L5 (+50 %) | Soll (Faktor 1,1 / 1,5) | Stelle |
|---|---|---|---|---|---|---|
| frost | `slowTimer` | 1,4 s | 1,4 s | 1,4 s | 1,54 / 2,10 | `simSource.ts` `hitEnemyDirect` (`FROST_SLOW_TIME_S`) |
| frost | `freezeTimer` (L8 = 1,1) | 1,1 s | 1,1 s | 1,1 s | 1,21 / 1,65 | dito, `w.freeze` aus der Stufe |
| lantern | `orbTimeLeft` (L8 duration 5,2) | 5,2 s | 5,2 s | 5,2 s | 5,72 / 7,80 | `fireLanternOrbs` |
| thorn | Projektil-`life` (1,2 s ± 1 Tick) | 1,1833 s | 1,1833 s | 1,1833 s | 1,32 / 1,80 | `spawnProjectile` (`THORN_SPEC`) |
| thorn_storm | Projektil-`life` (1,5 s ± 1 Tick) | 1,4833 s | 1,4833 s | 1,4833 s | 1,65 / 2,25 | dito (`THORN_STORM_SPEC`) |

Hinweis zur Messgröße thorn: die Probe liest den **ersten aktiven Pool-Slot**. Der Tick-Schritt feuert
selbst schon einmal (Timer 0), dieser Schuss ist um genau einen Sim-Tick (= 1/60 s) gealtert —
deshalb 1,2 − 0,0167 = 1,1833 bzw. 1,5 − 0,0167 = 1,4833. Der Vergleich zwischen den Sanduhr-Stufen
ist davon unberührt; der Test (K1) pinnt die exakten Formelwerte.

**Befund:** alle drei Dauern sind über L0/L1/L5 **bitgleich** → `durationPct` kommt im Bind-Rebuild
nirgends an. Genau der Reviewer-Befund aus #34612.

v1-Referenzstellen (SSOT, gelesen, nicht geändert):
- `src/systems/CombatSystem.ts:599` — `const freeze = effectiveDuration(stats.freeze ?? 0.3, ctx.agg)`
- `src/systems/CombatSystem.ts:606` — `e.slowTimer = Math.max(e.slowTimer, 1.4)` (literal, **nicht** skaliert)
- `src/systems/CombatSystem.ts:661` — `life: effectiveDuration(1.2, ctx.agg)` (thorn-Fächer)
- `src/systems/CombatSystem.ts:990` — `state.orbTimeLeft = effectiveDuration(stats.duration ?? 2.4, ctx.agg)`

Die Sanduhr skaliert in v1 also Freeze, thorn-Leben und die Laternen-Standzeit; der Frost-Slow-Timer
ist dort ein Literal. Das Briefing (#34741) verlangt für den Test ausdrücklich
„frost 1,4 s → 1,4 · (1 + durationPct/100 je Stufe)" — dieser Punkt wird in K1 umgesetzt und als
bewusste Abweichung von v1 (zugunsten des Briefings) hier festgehalten.
