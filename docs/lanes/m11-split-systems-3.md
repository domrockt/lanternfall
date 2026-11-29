# Lane m11-split-systems-3 (M11 S5, Plan v2.md Karte 6) — Wellen/Boss/Truhe/XP nach src/sim/

Ziel (Lane-Briefing): letzter System-Schnitt nach m11-split-systems-2 — Wellen-/Spawn- und XP-Logik nach
`src/sim/` migrieren. KEIN Verhaltens-/Balance-Change, kein Three.js. Determinismus-Tor wie systems-1/2
(gleicher Seed → identische Lauf-Statistik, Baseline aus m11-split K1). Karten: #15764 K1 systems-waves ·
#15765 K2 Boss/Chest-Adapter · #15766 K3 Tore · #15767 K4 Doku. Owner Dora (gameplay-dev), Kontrolleure
test-auditor/reviewer.

## K1 (#15764) — `src/sim/systems-waves.ts` (NEU, phaser-frei, SSOT)

Wellen-/Spawn- und XP-Logik op-für-op aus `src/logic/waves.ts` + `src/logic/xp.ts` in die Sim gezogen
(`pickEnemy`, `advanceSpawnBudget`, `SPAWN_FRAME_BUDGET`, `splitSpawnBurst`, Ring-/Strom-Offsets,
`elitePackCount`, `simulateEnemyCoverage`, `directorPlan`; XP-Kurve inkl. Endgame-Aufschläge,
`applyXp`/`xpProgress`, `GEMS`/`GEM_VALUE_RAMP`). **`src/logic/waves.ts`/`xp.ts` re-exportieren 1:1** —
`Spawner`, `Run`, `PickupSystem` und Abnahme-Skripte bleiben import-stabil, ohne dass `src/scenes/Run.ts`
(nicht im Claim) angefasst wird (S3-1-Präzedenz). Commit 29e3a086; tsc rc=0, build rc=0, Suite 0 fail.

## K2 (#15765) — BossSystem/ChestSystem als Sim-Adapter (Commit da9ec1db)

- **ChestSystem:** reine Fair-Spawn-Regel `fairChestSpawn` + 5 Konstanten nach `src/sim/systems-waves.ts`
  verschoben (SSOT); ChestSystem re-exportiert (chest-spawn-fair/-cell-Tests laufen unverändert gegen die
  Re-Exports). Neu: `ChestDirectorSoA` (SoA-Spiegel, `recordSpawn` mit exakt den v1-Rundungen
  `Math.round(x)` / `Math.round(at*1000)/1000`); `ChestSystem.spawn()` recordet simultan in den Spiegel,
  `clear()` resettet. Truhen-Zählung/-Timing bitgleich (`spawns[]` ↔ `director` ↔ `Run.chestsDropped`).
- **BossSystem:** zeitliche Agent-Anteile als Sim-Funktionen — `accrueBossCatchup` (Schwelle
  `BOSS_CATCHUP_DIST` 360 px, Reset darunter) und `stepBossAttackTimer` (Timer-Decay, View-Gate bleibt
  beim Aufrufer, m10-boss-lure-fair). Op-für-op, kein Verhaltens-Change.
- **Boss-Director:** `stepBossDirector(flags, elapsed, dawn, out)` — op-für-op zu
  `Run.trySpawnScheduledBosses` (Bosse 0–4 ab `bossSpawnSecond(i)`, Endboss ab `FINAL_BOSS_AT`=1800 s,
  dawn-Gate). Flags setzt weiterhin `spawnBossAt` (debugSpawnBoss/bossIntro flaggen mit).
- **Events:** SIM_EVENT.BOSS/CHEST/LEVEL_UP (S2-Ring) werden weiterhin vom Run-Adapter getickt gepusht
  (m11-split-events K3); BossSystem/ChestSystem bleiben die Phaser-seitigen Quellen — keine Doppel-Events.

## K3 (#15766) — Tore

| Tor | Ergebnis | Beleg |
|---|---|---|
| `npm test` | **264 Dateien / 2830 Tests, 0 fail** (K2-Stand, danach keine Code-Änderung) | `~/tmp/m11-split-systems-3-k2-test.log`, `~/tmp/m11-split-systems-3-k1-test.log` |
| Determinismus 3 Seeds × 2 Reps (101/202/404, 120 s @30x, keine flock — sim-exakt) | **DETERMINISTISCH — alle Marken bitgleich**; Finals **57/6 · 67/7 · 73/8** (identisch zu S3-1) | `~/games/.evidence/m11-split-systems-3/m10-run-det-verdict-m11-split-systems-3.json` + Marken je Seed/Rep (dito) |
| Bitgleichheit zur v1-Baseline | **JA — Verdict-JSON (normalisiert, ohne volatiles `generatedAt`) BITGLEICH** zur Baseline `.evidence/m11-split/m10-run-det-verdict-baseline.json` | Python-Vergleich im K3-Bericht, rc=True |
| Golden Frames | **unverändert — 4/4 grün** (tests/golden-frame.test.ts) | vitest run, 00:04Z |
| acceptance-count | **30/6/6/6/6/2 unverändert** (tests/data-ssot.test.ts, A3-Vertrag) | vitest run, 71/71 über ssot+guards+sim-tests |
| Import-Guards | **grün**: tests/sim-render-guard.test.ts (R1/R2/R3 über src/logic+src/sim) + Regex-Guard in tests/sim-waves.test.ts | suite + gezielt |
| `npx tsc --noEmit` / `npm run build` | rc=0 / rc=0 | Logs `~/tmp/m11-split-systems-3-k{1,2}-*.log` |

Hinweis: der Det-Lauf überschreibt transient die getrackten `shots/m10-run-det-*`-Artefakte alter Lanes —
im Worktree restored (`git restore shots/`), Belege ausschließlich nach `~/games/.evidence/m11-split-systems-3/`
(Evidence-Regel Dom/Vera 28.11.).

## tests/sim-waves.test.ts (NEU, 23 Tests)

- **Bitgleichheit zur v1-Referenz** (Inline-Kopie des alten Stands, op-für-op): pickEnemy-Ziehungsfolge
  (4 Mixes × 3 Seeds × 200 Züge), advanceSpawnBudget-Folge, splitSpawnBurst (inkl. NaN/∞/negativ —
  Müllwerte verhalten sich exakt wie v1: nicht-finites allowance → komplett `deferred`), Ring-/Strom-Offsets,
  elitePackCount-Tabelle, XP-Tabelle Level 1–60, applyXp-Ströme, levelForXp/totalXpForLevel-Roundtrip,
  gemStageForValue/xpProgress, `simulateEnemyCoverage` (2 Seeds × 600 s).
- **SSOT-Nachweis:** logic/waves + logic/xp re-exportieren dieselben Funktionsreferenzen (`toBe`).
- **Konstanten-Drift-Schutz:** SPAWN_FRAME_BUDGET=8, XP_ENDGAME_START_N=26, XP_ENDGAME_MULT=40, GEMS/Ramp.
- **K2-Regeln:** stepBossDirector (Flags × Sekunden × dawn, Grenzen 300/1800/dawn, Flags unangetastet),
  accrueBossCatchup/stepBossAttackTimer (Schwelle 360, Timer ≤ 0), ChestDirectorSoA-Rundungen/Kapazität.
- **Phaser-Import-Guard** für systems-waves.ts.

## src/sim/-Inventar nach S5 (komplett über S0–S5)

| Modul | Inhalt | Lane |
|---|---|---|
| `state.ts` | EnemySoA/PlayerSoA (Kern-Arrays, Flags) | S1 m11-split-units |
| `clock.ts` | SIM_TICK_HZ/Vertragstakt | S1 |
| `units.ts` | pxToM/mToPx (einzige Umrechnungsstelle) | S1 |
| `events.ts` | SimEventRing (SPAWN/DEATH/HIT/CHEST/BOSS/LEVEL_UP) | S2 m11-split-events |
| `view.ts` | SimView (Guard-getestet) | S2 |
| `systems/enemyMovement.ts` | S1-Kern (Duplikat zu systems-movement, Zusammenzug offen) | S1 |
| `systems-movement.ts` | Bewegung/Separation Spieler+Gegner | S3-1 m11-split-systems-1 |
| `systems-waves.ts` | **NEU (S5):** Wellen/Spawn, XP, Boss-Director/Agent-Timing, Truhen-Fair-Spawn/Records | **diese Lane** |
| (S4) Kampf/Projektile | eigene Lane m11-split-systems-2 (parallel, keine Compile-Abhängigkeit dieser Lane) | S4 |

## Befund/Bindungsbedarf (P1-Anbindung / Adapter-Endstand)

1. **Run.ts-Bindung fehlt (bewusst):** `Run.trySpawnScheduledBosses` nutzt die Inline-Regel weiter;
   `stepBossDirector` ist bitgleich getestet, aber noch nicht gebunden — Run.ts ist nicht im Claim
   (S3-1-Präzedenz). Bedarf in `/home/ai/games/.dispatch/requests.md` notiert; Adapter-Änderung wäre ~5 Zeilen
   (scratch-Array + Schleifenkörper ersetzen).
2. **Spawner.ts weiter v1-Pfad:** `logic/waves`-Re-Exports zeigen auf die Sim — funktionell bereits SSOT;
   der SoA-State (budget/allowance) liegt weiter im Spawner (nicht im Claim), Zug wie bei Movement (P1).
3. **S4 (systems-2) war bei Lane-Start nicht im Branch** (Kampf/Projektile fehlen in src/sim hier) — wie S2/S3-1
   ohne Compile-Abhängigkeit gebaut; kein Konflikt: disjunkte Dateien.
4. `xpProgress`/`applyXp` verhalten sich bitgleich; `pendingLevelUps`-Semantik unangetastet.

## Offene Punkte / next

- P1-Anbindung: Run-Adapter bindet `stepBossDirector` (+ systems-movement) und zieht die Duplikat-Kerne
  (systems/enemyMovement vs. systems-movement) zusammen.
- Chest/Boss-Events: optionaler Sim-Ring-Push aus den Systemen, sobald die Systeme einen Ring injiziert
  bekommen (Vertrag: Run pusht, keine Doppel-Events — siehe K2-Doku im Code).
- Merge: Lane-Doku-Zeilen nach GAME.md übernehmen (Standard-Muster).
