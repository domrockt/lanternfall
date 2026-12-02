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

---

## K2 `eternal_winter` als Dauer-Aura (v1 `updateWinter`)

**Ursache:** der Bind routete den Evo-Slot über `weaponId = "frost"` in den
Direkt-Puls (`fireDirectWeapon`) und feuerte ihn im Cooldown-Takt (1,5 s) mit
vollem Stufen-Schaden (54). v1 `CombatSystem.updateWeapons` erkennt
`def.behavior === "eternal_winter"` und fährt `updateWinter` als Dauer-Aura
(`owned.timer = 0`, kein Cooldown-Schuss).

**Fix (`src/render3d/simSource.ts`, Spielerpfad):**
- neuer Dispatch in `stepCombat`: `w.id === WINTER_AURA_ID` → `stepWinterAura`, kein Puls.
- `stepWinterAura` = v1-Literale als exportierte SSOT: Tick 0,4 s
  (`WINTER_AURA_TICK_S`), Schaden `max(1, round(damage × 0,28))`
  (`WINTER_AURA_DAMAGE_MUL`), Slow-Faktor der Stufe mit 1,0 s Timer
  (`WINTER_AURA_SLOW_TIME_S`), Freeze 0,18 s (`WINTER_AURA_FREEZE_S`), Radius der
  Stufe (+ Gegner-/Boss-Radius), kein Knockback, Bosse im Radius nehmen den Tick mit.
- Beleg-Zähler `winterAuraTicks` / `winterAuraActiveTicks` (nur Mess-Hook).
- Kadenz-Detail: v1 setzt `auraTick = 0.4` und lässt den IEEE-754-Rest liegen —
  bei fixen 1/60-Schritten feuert der Tick dann erst nach 25 Ticks (0,4167 s).
  Der Bind trägt den Rest weiter (`+= 0.4`), damit die dokumentierte 0,4-s-Kadenz
  (24 Ticks) driftfrei bleibt; v1 läuft mit variabler Frame-Zeit, dort existiert
  der Artefakt-Schritt nicht.
- **Bot/`combat:false` unverändert bitgleich** (Mess-Fixture-Vertrag): die Aura
  hängt am Spielerpfad; der Bot trägt die Evo weiter über den frost-Pfad.

**Nachmessung (Probe `--skip-browser`, Beleg `~/games/.evidence/…/k2check.json`):**

| Messgröße | K0 | K2 | v1-Soll |
|---|---|---|---|
| Schadens-Events / 180 s | 119 | **450** (2,5/s) | 2,5/s (0,4 s) |
| Schaden je Tick (Median) | 54 | **15** | `round(54·0,28)` = 15 |
| Tick-Kadenz | 1,5167 s | **0,4000 s** | 0,4 s |
| Aura aktiv (Ticks mit Ziel) | 0 % | **100,0 %** | ≥ 90 % |

**Tests (`tests/m11-winter-aura-paritaet.test.ts`, +3):** Kadenz + Tick-Schaden +
Aktiv-Zähler; Slow 1,0 s/Freeze 0,18 s/Faktor 0,65 je Aura-Tick; Bot bitgleich
(keine Aura-Zähler, weiter Puls).

---

## K3 `playerOrbState`-Cleanup (reine Zustands-Hygiene)

**Ursache:** `rebuildPlayerWeapons` legte für **jede** Waffe einen Eintrag in
`playerOrbState` an (`{timer:0,…}`) und entfernte nie einen. Jeder
Charakterwechsel fügte damit einen Waisen-Eintrag hinzu (max. 6) — gelesen wird
die Map nur von `stepLanternOrbits` über die Waffe selbst, also kein Spielverhalten.

**Fix (`src/render3d/simSource.ts`):**
- neuer Helfer `isOrbWeapon(weaponId)` = `WEAPONS[weaponId].behavior === "lantern"`
  (lantern + Evo `soul_beacon`).
- Rebuild pflegt Orb-Zustand nur für Orb-Waffen; Cleanup löscht alle Einträge,
  deren Slot im neuen Build keine Orb-Waffe ist.
- Zwischen-Rebuild-Ausnahme: `setPlayerCharacter` baut zuerst den Start-Build,
  der nächste Tick zieht wieder das Truhen-Ziel. Orb-Slots der alten Waffenliste
  bleiben für genau diesen einen Rebuild erhalten, damit laufende Lichter nicht
  auslöschen (Vertrag der Vorlane); ohne sie fallen sie beim nächsten Rebuild weg.

**Nachmessung (Probe, Beleg `~/games/.evidence/…/k3check.json`):**

| Szenario | K0 | K3 | Soll |
|---|---|---|---|
| kael→mira→kael→mira (keine Orb-Waffe) | 0→1→2→2 | **0→0→0→0** | ≤ 0 |
| lantern-Build + 1 Wechsel (1 Orb-Waffe) | **3** | **1** | ≤ 1 |
| Probe-Gesamt (`frost`/`aura`/`orb`) | PASS false | **PASS true** | — |

**Tests (`tests/m11-winter-aura-paritaet.test.ts`, +3):** Map leer nach 3 Wechseln
ohne Orb-Waffe; lantern-Build behält genau 1 Eintrag und der Licht-Timer überlebt
die Wechsel; `soul_beacon` zählt als Orb-Waffe, `thorn_storm` nicht.
Paritäts-Diff (K4) bleibt leer: die Änderung berührt nur die Map, nicht den Tick.
