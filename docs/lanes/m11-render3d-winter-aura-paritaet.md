# Lane m11-render3d-winter-aura-paritaet — Bind-Sim zurück auf v1-Semantik (Frost-Slow, Winter-Aura, Orb-State)

Anlass: drei belegte Paritäts-Lücken des Bind-Sim-Pfads gegen die v1-Semantik
(`docs/lanes/m11-render3d-waffen-dauer-mods.md`, „Offene Punkte“ 1, 3, 4).
Kein Balance-Tuning, kein neues Feature: der 3D-Bind (`?sim=bind&combat=player`) soll
sich wie v1 verhalten.

Claim-Bereich (Disponent): `src/render3d/simSource.ts`,
`tests/m11-winter-aura-paritaet.test.ts`, `scripts/m11-winter-aura-probe.mjs`,
diese Doku, `shots/abnahme/m11-winter-aura-*`, `.lane-done`.

Werkzeug: **eine** Probe `scripts/m11-winter-aura-probe.mjs` (nach der 2-Edit-Regel
vom Supervisor eingefroren — sie läuft, ist nur schreibgeschützt). Sie misst:
- Node (vite-SSR, echte Sim-Ticks, 180 s = 10 800 Ticks, Seed 90210 = `SIM_BIND_SEED`,
  Build über den dokumentierten Annahme-Seam `chestRewardTarget`):
  Frost-Slow/Freeze je Treffer, Aura-Kadenz/Schaden/Aktiv-Anteil, `playerOrbState.size`.
- Browser (`?sim=bind&combat=player&res=640`, 640×360, unter `flock`): `fpsMin`,
  JS-Fehler, Renderer-String.

Grenzen **vor** der Messung fixiert: Slow 1,4 s ± 0,05 s in ≥ 95 % der Treffer;
Aura-Tick 0,4 s ± 1 Tick, Tick-Schaden ± 10 % der v1-Tabelle, Aura aktiv ≥ 90 % der
Kampf-Ticks; `playerOrbState.size` ≤ aktive Orb-Waffen nach 3 Wechseln; `fpsMin`
≥ K0 − 1; 0 JS-Fehler; Renderer ≠ SwiftShader/llvmpipe.

---

## K0 VERIFY-FIRST — Baseline (kein Produktions-Edit)

Beleg: `~/games/.evidence/m11-render3d-winter-aura-paritaet/vorher.json`
Aufruf: `flock /home/ai/games/.lf-perf.lock node scripts/m11-winter-aura-probe.mjs --tag vorher`

| Messgröße | Build | Ist (K0) | Soll (v1) | Stelle |
|---|---|---|---|---|
| Frost-Slow je Treffer | frost L8 | **1,40 s**, 100 % (448 Treffer) | 1,4 s | `simSource.ts` `hitEnemyDirect` |
| Frost-Slow je Treffer | frost L8 + Sanduhr L5 | **2,10 s**, **0 % im 1,4-s-Band** | 1,4 s (Literal, v1 `CombatSystem.ts:605`) | dito — skaliert fälschlich mit `durationPct` |
| Frost-Freeze je Treffer | frost L8 / +Sanduhr L5 | 1,10 s / 1,65 s | 1,1 s × Faktor (v1 `:599`) | unverändert erwartet |
| `eternal_winter` Schaden je Tick | Evo L8 | **54** (Median, 119 Events) | 15 (round(54·0,28), v1 `:828`) | Puls-Pfad statt Aura |
| Tick-Kadenz | Evo L8 | **1,5167 s** (= Cooldown 1,5 s) | 0,4 s (v1 `:827`) | dito |
| Aura-Aktiv-Anteil | Evo L8 | **0 %** (kein Aura-Pfad) | ≥ 90 % | dito |
| `playerOrbState.size` | kael→mira→kael→mira | **0→1→2→2** (orphan-Einträge) | ≤ aktive Orb-Waffen | `rebuildPlayerWeapons` |
| `playerOrbState.size` | lantern-Build + 1 Wechsel | **3** (1 Orb-Waffe) | ≤ 1 | dito |
| `fpsMin` (640×360, Browser) | Start-Build (flail) | **59,84** (Median 60) | Gerüst, nicht Gate | — |
| JS-Fehler | — | **0** | 0 | — |
| Renderer | — | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | gültig (≠ SwiftShader) | — |

**Befund:** Slow skaliert mit der Sanduhr (v1 nicht) → K1. `eternal_winter` feuert
den frost-Puls im Cooldown-Takt mit vollem Schaden statt der 0,4-s-Aura → K2.
`playerOrbState` wächst monoton mit jedem Charakterwechsel (max. 6) → K3.

Hinweis zur Messgröße „Slow je Treffer“: 4 gepinnte Mess-Zellen (hp 1e9, Tempo 0)
im Puls-Radius; ein Puls trifft alle vier, dadurch 448 sichtbare Treffer. Ohne
Pinning sterben Norm-Gegner beim ersten Puls (Treffer wären nur als Kill zählbar)
bzw. driften aus dem Radius — die Zellen selbst werden je Tick auf ihre Position
gesetzt, das ist der Messaufbau, kein Spielzustand.

---

## K1 Frost-Slow-Paritaet — zurück auf das v1-Literal 1,4 s

**Ursache:** `hitEnemyDirect` setzte `e.slowTimer = max(…, effectiveDuration(FROST_SLOW_TIME_S, playerAgg))`.
v1 `fireFrost` (`src/systems/CombatSystem.ts:604-606`) setzt den Slow-Timer dagegen als
**Literal 1,4 s**; nur der Freeze läuft über `effectiveDuration` (`:599`).

**Fix (eine Zeile + Begründung, `src/render3d/simSource.ts` `hitEnemyDirect`):**
`e.slowTimer = Math.max(e.slowTimer, FROST_SLOW_TIME_S)` — kein Aggregat mehr im Slow-Pfad.

**Vertragsänderung:** `tests/m11-waffen-dauer-mods.test.ts` pinnte die bewusste
Briefing-#34741-Abweichung (Slow × durationPct). Drei Slow-Assertions auf
`FROST_SLOW_TIME_S` gedreht (+Kopfkommentar), Freeze/thorn/lantern unverändert.
Meldung in `/home/ai/games/.dispatch/requests.md` (2026-12-02T04:45Z), Begründung im Commit.

**Tests (`tests/m11-winter-aura-paritaet.test.ts`, 3):** Slow = 1,4 s in Sanduhr L0/L1/L5;
Freeze = Stufenwert × Faktor (L0/L1/L5); Evo-Slow 0,65 ändert die **Dauer** nicht
(Slow-Faktor 0,65, Timer 1,4 s, Freeze = Evo-Stufe).

**Nachmessung (Probe, `--skip-browser`, Beleg `~/games/.evidence/…/k1check.json`):**

| Build | Slow je Treffer (K0 → K1) | Band 1,4 ± 0,05 s | Freeze (K0 → K1) |
|---|---|---|---|
| frost L8 | 1,40 s → **1,40 s** | 100 % → **100 %** | 1,10 → 1,10 s |
| frost L8 + Sanduhr L5 | 2,10 s → **1,40 s** | 0 % → **100 %** (448 Treffer) | 1,65 → **1,65 s** (unverändert) |
