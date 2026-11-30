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

## K2 — Combat + ChestSystem anbinden (Commits b18ccddc, 5a1a6c63)

Verdrahtung in `src/render3d/simSource.ts` — in **zwei verifizierten Schritten**
(Supervisor-Steuerung 2026-11-30):

**Schritt 1 (Combat):** `systems-combat` am Sim-Step (neuer Schritt 3c nach der
Bewegung, opt-in `combatActive`):
- Waffen-Auto-Bot wie der v1-Guard (m10-fullrun-guard Z. 94–96): 6 Evos
  (`EVOLUTIONS` → Basis-Waffe L8) + 6 Passives (L5-Mods nur konsumiert:
  Tome-Cooldown ×0,6, Wetzstein-Schaden ×1,5, Sanduhr-Fläche ×1,5, Charm-Aufsammlradius ×2,25).
  Heart/Boots wirken nicht (Gottheit-Bot, wie v1-Guard `god(true)`).
- EIGENER Combat-RNG-Strom (`seed ^ 0x6d2b79f5`) — Crit-Rolls/Gem-Würfe
  berühren den Wellen-Strom NICHT (ERHALT-Pflicht: Elite-Pins bitgleich).
- Projektil-Pfad über die Sim-Verträge: `stepProjectileKinematics` (Homing,
  phoenix-Turn-Rate), `projectileOverlapsEnemy` (Treffer via SpatialHash-Query,
  out-Array statt Allokat), `damageFor` (Crit = genau EIN RNG-Konsum,
  Boss-Enrage über neues `BindBoss.age`), `projectileKnockback`.
- Frost-Slow/Freeze über den bestehenden MoveParams-Vertrag (`statusMul`),
  Zerfall der Timer im Bewegungs-Loop — ohne Combat bleiben die Timer 0 →
  statusMul 1 → bitgleich.
- Bind-Interims (dokumentiert, kein Balance-Anspruch): Projektil-Life 2 s,
  Treffer-Radius 8 px (Waffen ohne radius-Feld), Salven-Fächer 0,18 rad,
  Boss-Treffer-Radius 16 px, Pool-Kapazität 512.
- Verifikation: `tsc --noEmit` rc=0 (1. Versuch) + 33 Bestands-Pins grün
  (elite-GOLDEN 30-Minuten-Bitgleich inklusive).

**Schritt 2 (Chest):** `systems-chest` an die Boss-Truhen-Events:
- Boss-Tod (hp <= 0 im Sim-Step) → `spawnBossChest` an der Todesposition
  (fairChestSpawn, `isBlocked: () => false` — die Bind-Welt hat keine
  Wasser-Maske, Terrain ist Render-Sicht), Zähler `chestsDroppedCount` /
  `chestSpawnEvents` (bossIndex/at/x/y/reason).
- Gegner-Tod → `gemSizesForDeath` → `GemDirectorSoA.drop`; Sammlung →
  `grantXp` (echte applyXp-SSOT → LEVEL_UP-Ring unverändert).
- Fabrik-Fix: `createSimBindSource(seed, opts)` reicht `opts.combat` durch
  (im ersten Smoke war Combat inaktiv — Alive-Kurve exakt GOLDEN).
- Verifikation (tsx-Smoke, 31 Sim-Minuten): 6/6 Bosse besiegt
  (317,9/628,8/926,7/1230,9/1514,1/1811,7 s), 6/6 Truhen (reason "free"),
  56 Level-Ups, result = { victory, resultReason "dawn" }.

## K3 — Dawn/Sieg + result()-Spiegel (Commit ccccceb4)

- Dawn wie v1 (Run.ts Z. 895/1365/1391): Endboss-Tod (Index 5) →
  `dawnQueued` → `dawn=true` → `dawnTimer`; `dawnFinished` (3,2 s) beendet
  den Run als Sieg. Director-Aufruf `stepBossDirector(flags, elapsed, this.dawn, due)`
  — das harte `false` ist weg.
- Beleg-Spiegel `result(): BindRunResult { finished, victory, resultReason }`
  + Zähler als öffentliche Felder. main.ts ist fremd geclaimt
  (m11-render3d-main-probe-nan) — der Guard liest die Felder über den
  Instanz-Capture `window.__lfSimSource` im GUARD_PATCH (route-interception),
  kein main.ts-Edit.
- Guard minimal erweitert (Messlogik unverändert): `V2_STRUCTURAL_GATES = []`
  (die drei Gates sind echte Tore), GUARD_PATCH ruft `enableBindCombat()` und
  capturiert die Instanz, Summary konsumiert bossesDefeated/chestsDropped/resultReason.
- Fremder Pin `tests/v2-fullrun-guard.test.ts` aktualisiert (Begründung in
  requests.md, 2026-11-30): der alte Pin behauptete die strukturelle Lücke —
  genau der Fehler dieser Lane. Fixture jetzt mit Run-Sinn; 13/13 grün.

## K4 — Probe + Tests (Commit 62ab3ea2)

- `scripts/m11-simsource-runsource-probe.mjs` (NEU, Muster clamp-probe,
  **kein flock** — reine Sim-Determinismus-Messung): 31-Minuten-Bind-Lauf,
  Lauf A (stepTick) vs. Lauf B (advance(0,5 s) — TimeScale-Form des Guards).
  Beleg: `~/games/.evidence/m11-render3d-simsource-runsource/runsource-probe.json`
  — **pass:true**: 6/6 Bosse, 6/6 Truhen, result dawn, **deterministic: true**
  (A ≡ B bitgleich: Zähler, Level, Chest-Events, result), 62 Level-Ups, 0 JS-Fehler.
  Lehre: SimClock-Spiral-Kappe (5) frisst 30-Tick-advance-Calls → Patch auf 40
  wie im Guard; Vite re-optimiert bei neuem Import mitten im ersten Evaluate →
  Warmup-Retry (Muster #20726).
- `tests/render3d-simsource-runsource.test.ts` (NEU, 4/4): Combat-/Chest-Importe
  + `enableBindCombat`-Pin, Opt-in-Vertrag (Default-Quelle kämpft nicht →
  Bestands-Pins bitgleich), result-Vertrag + Endboss→Dawn→Sieg (Truhen-Event-Shape),
  Dawn-Zeitpunkt: Endboss spawnt nie vor FINAL_BOSS_AT (1800 s).
  Beobachtung (nicht blockierend): die Chest-`at`-Zeiten unterscheiden
  tsx/Node vs. Browser in den Nachkommastellen (Float-Math-ULP) — das
  Determinismus-Tor gilt innerhalb der Laufumgebung (Browser vs. Browser bitgleich).

## K5 — Abnahme

Guard-Lauf nach dem Fix (flock, Entry `?sim=bind&res=host`, 30×):
`~/games/.evidence/m11-render3d-simsource-runsource/v2-guard-after-fix.json`
- **rc=0, alle 7 Gates grün** — die drei vormals strukturellen Gates sind
  bestanden: `bosses-defeated` 6/6, `chests-6` 6/6, `victory-dawn` "dawn"
  (runFinished true). `structuralGaps: []`, `failuresApplicable: []`.
- 0 JS-Fehler, Renderer `Mesa Intel(R) Graphics (RPL-S)` (echte iGPU),
  Heap-Delta −5,2 %, 29,6× Speedup, 36,7 Sim-Minuten.
- Volle Suite: 435/435 Test-Files grün (2 Läufe; der erste Lauf hatte einen
  flaky Einzelfail in tests/render3d-groundtex-chunkvariant.test.ts, der
  einzeln und im dritten Gesamtlauf grün ist — kein Zusammenhang zur Lane).
- `npm run build` rc=0.

### Reviewer-Check (Kontrolleur, 2026-11-30) — PASS mit 2 sollte-Funden, beide behoben

`git diff d0271787..HEAD -- src/sim/` leer (Vertragsquelle unberührt), kein
three/phaser-Import in simSource.ts, Opt-in-Vertrag + Combat-RNG-Trennung
bestätigt, 4495/4495 grün. Sollte-Funde (nur Combat-Pfad) — behoben, nachfixiert
gemessen:
1. **Geist-Render 1 Tick nach Compaction:** `stepCombat` 3a kompaktpakt
   `entities`, aber die SoA-Slots trugen die Vor-Kompaktions-Reihenfolge →
   Leiche 1 Tick an Todesposition + Nachfolger-Sprung. Fix: nach der Compaction
   `soa.refreshFrom` über die kompakte Liste (Slots 0..w-1 == Entities).
2. **Leichen-Treffer im selben Tick:** Hash hält den getöteten Kandidaten bis
   zum nächsten rebuild; ein folgendes Projektil desselben Ticks traf die
   Leiche (Pierce/hit-Set-Verbrauch). Fix: `e.alive = false` sofort beim
   Kill + `e.hp <= 0` in der Trefferbedingung.
3. Nits: `BOSS_FOCUS_RADIUS_PX` aus dem Sim-Export statt Magic 320 (der
   unbenutzte `bossNearbyInRadius`-Import ist raus), Komma-Operator aufgelöst.
   Pool-Find bleibt linear (nit, dokumentiert — 512er Kapazität, Salventakt rar).
- Neuer Pin: Mirror-Konsistenz nach Compaction (SoA-Slots == kompakte Entities,
  kein Alive-Flag dahinter).
- Nachmessung mit den Fixes: Probe pass:true (deterministic true), Guard
  erneut rc=0/alle 7 Gates grün, Suite 4496/4496.

