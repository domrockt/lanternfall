# Lane m11-render3d-simsource-runsource (K4 Befund A — Struktur, nicht Balance)

Fix-Job aus der Fix-Empfehlung der Lane m11-v2-endurance-guard: Die Bind-Quelle
`src/render3d/simSource.ts` hatte keinen Run-Sinn — sie bindet Wellen/Bewegung/
Boss-Spawns, aber keinen Kampf, kein ChestSystem und keinen Sieg-Mirror. Die
drei strukturellen Gates des v2-Guards (`bosses-defeated`, `chests-6`,
`victory-dawn`) waren dadurch unprüfbar.

## K1 — Root-Cause + Verdrahtungspunkte (diese Karte)

Vorher-Beleg (Versuch 1, 2026-11-30T04:38Z):
`~/games/.evidence/m11-render3d-simsource-runsource/v2-guard-before-fix.json`
- Guard-Lauf `flock /home/ai/games/.lf-perf.lock node scripts/m11-v2-fullrun-guard.mjs` (30× Zeit­skala, Entry `?sim=bind&res=host`)
- `bossesDefeated = null`, `chestsDropped = null`, `resultReason = null`
- Gates: `bosses-6-timing`/`js-errors-0`/`heap-growth`/`renderer-igpu` ok;
  `bosses-defeated`/`chests-6`/`victory-dawn` **nicht anwendbar** (`applicable: false`, strukturell)
- Renderer `Mesa Intel(R) Graphics (RPL-S)` (echte iGPU), 0 JS-Fehler, 29,1× Speedup

### Befund (Root-Cause, Datei+Zeile am Stand d0271787)

1. **Kein Kampf:** `src/render3d/simSource.ts` importiert `systems-combat` nicht
   (Importblock Z. 26–61). `stepBossDirector(this.bossFlags, elapsed, false, due)`
   (Z. 413) spawnt Bosse, aber nichts senkt `BindBoss.hp` im Sim-Step — nur der
   Test-/Probe-Hook `hurtBoss()` (Z. 593) kann. → `bosses-defeated` immer 0.
2. **Kein ChestSystem:** `src/sim/systems-chest.ts` existiert (`spawnBossChest`,
   `ChestDirectorSoA`, `gemSizesForDeath`) und ist nicht importiert. Kein
   Boss-Tod → kein Truhen-Event. → `chests-6` unprüfbar.
3. **Kein Sieg-Mirror:** `dawn=false` hart am Director-Aufruf (Z. 413); es gibt
   kein Dawn-Timer-Feld und kein `result()` auf der Quelle — `resultReason`
   erreicht keinen Beleg. → `victory-dawn` unprüfbar.

### Verdrahtungspunkte (K2/K3-Plan, simSource.ts bleibt three/phaser-frei)

| Punkt | Hebel | Vertrag (nur konsumiert, `src/sim/**` wird nie geändert) |
|---|---|---|
| Kampf | neuer Sim-Step 3c nach der Bewegung (Z. 443), **opt-in** (`{ combat: true }` bzw. Harness-Flag `enableBindCombat()`) | `stepProjectileKinematics`, `projectileOverlapsEnemy`, `damageFor`, `bossNearbyInRadius`, `projectileKnockback` (systems-combat) |
| Waffen | Waffen-Auto-Bot wie der v1-Guard (m10-fullrun-guard Z. 94–96): 6 Evos (L8-Basis-Waffe je `EVOLUTIONS`) + 6 Passives (L5, `PASSIVES`-Mods nur konsumiert) | `WEAPONS`/`EVOLUTIONS`/`PASSIVES` (Datenbasis) |
| RNG | **eigener Combat-RNG-Strom** (aus Seed abgeleitet) — der Wellen-RNG-Strom bleibt unberührt | `SeededRng` |
| Tod/Gems | Gegner-Tod (`hp<=0`) → `gemSizesForDeath` → `GemDirectorSoA.drop`; Sammlung → bestehender `grantXp`-Pfad (LEVEL_UP-Ring unverändert) | systems-chest (Gem-Director), systems-waves (`applyXp`) |
| Truhe | Boss-Tod → `spawnBossChest(chestDirector, …)` an die Todesposition; Zähler `chestsDropped`/`chestSpawnEvents` | systems-chest |
| Dawn/Sieg | Endboss-Tod (Index 5) → `dawn=true` (v1: `Run.startDawn`), Director ruft `stepBossDirector(flags, elapsed, dawn, due)`; `dawnFinished` → `result()` | `dawnFinished` (logic/scaling, phaser-frei) |
| Mirror | `result(): { finished, victory, resultReason }` + Zähler als Beleg-Felder; Guard liest sie über den Instanz-Capture im Harness-Patch (main.ts ist fremd geclaimt — dort kein Edit) | m11-v2-fullrun-guard.mjs (Claim dieser Lane) |

### Bestands-Pins (ERHALT-Pflicht)

`tests/render3d-simsource-elite.test.ts` pinnt `perMinuteAlive` über 30 Minuten +
uid/defIndex/Endpositionen bitgleich; `sim-humanoid-spawn`, `clamp`, `levelup`
folgen dem Muster. Deshalb: **Kampf ist opt-in** — alle Bestands-Tests
konstruieren die Quelle ohne Combat und bleiben bitgleich (gleicher Wellen-RNG,
keine Tode). Der Guard/Probe-Pfad schaltet den Waffen-Auto-Bot über den
Harness-Patch (`enableBindCombat()`, Muster GUARD_PATCH) frei.

## K2 — Combat + ChestSystem anbinden

(folgt)

## K3 — Dawn/Sieg + result()-Spiegel

(folgt)

## K4 — Probe + Tests

(folgt)

## K5 — Abnahme

(folgt)
