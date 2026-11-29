# Lane m11-sim-boss-chest-port (M11 S3/S5-Fortsetzung) — Boss-Timing + Truhe/XP als Sim-Module

Ziel (Lane-Briefing, Versuch 2): Boss-Timing und Truhe/XP-Sequenz als deterministische Sim-Module
nach `src/sim/` portieren (Muster m11-split-systems-1..3). Phaser-frei, 60-Hz-Takt, px<->meter nur
über `src/sim/units.ts`. Karten: #16146 K1 systems-boss · #16147 K2 systems-chest · #16148 K3 Tore ·
#16149 K4 Parität+Doku. Kontrolleure: test-auditor/reviewer.

**Vorbemerkung zum Abgrenzungs-Befund:** `m11-split-systems-3` (bereits gemerged) hat die
Boss-Primitive (`stepBossDirector`, `accrueBossCatchup`, `stepBossAttackTimer`), Fair-Chest-Spawn
und `ChestDirectorSoA` bereits nach `src/sim/systems-waves.ts` gezogen. Diese Lane duplicateert
keine Kerne: sie re-exportiert die SSOT-Primitive und ergänzt die fehlenden Schnitte (komponiertes
Agent-Timing, Welt-Öffnungs-Sequenz, XP-Gem-Vergabe) als eigene Module.

## K1 (#16146) — `src/sim/systems-boss.ts` (NEU, phaser-frei, Commit 627d290e)

- `bossSpawnSchedule()`: Bosse 0–4 ab `(i+1)·300 s` (alle 5 min), Endboss ab `FINAL_BOSS_AT`
  (1800 s) — exakt die v1-Referenzsekunden; `stepBossDirector` (SSOT systems-waves) re-exportiert.
- `stepBossAgentTiming()`: komponierter reiner Schritt op-für-op zum Timing-Block von
  `BossSystem.update` (age += dt → Phase via `bossPhase` (nur Endboss) → Catch-up-Akkumulation
  (unabhängig vom View) → Angriffs-Timer hinter View-Gate). `src/systems/BossSystem.ts` nur
  gelesen, nicht geändert (Briefing).
- `bossSpeedFor()` (Catch-up-Konsum, Phase-3-Aufschlag 1.25), `stepPendingTimers()`
  (`PendingAction`-Decay op-für-op: feuert bei ≤ 0, Reihenfolge der Übrigen erhalten).
- `BOSS_AGENT_FIRST_ATTACK_S = 1.2` (v1 `BossSystem.spawn`).

## K2 (#16147) — `src/sim/systems-chest.ts` (NEU, phaser-frei)

- **Öffnungs-Sequenz:** `chestOpenTimeline`/`chestBurstSpec` + alle CHEST_*-Zeiten bleiben SSOT in
  `src/logic/chest-reveal.ts` (Briefing: lesen, nicht ändern) und werden re-exportiert; die
  WELT-Sequenz läuft als reiner SoA-Schritt `stepChestOpenings` op-für-op zu
  `ChestSystem.updateOpenings` (Glow-Phase, Lid 280 ms, Burst 420 ms, TTL 1600 ms,
  Reverse-Loop-Reihenfolge der Übergänge, Entfernen nach TTL) + `chestGlowPhase`.
- **Truhe-Spawn:** `spawnBossChest()` komponiert `fairChestSpawn` +
  `ChestDirectorSoA.recordSpawn` (op-für-op `ChestSystem.spawn`, v1-Rundungen); `CHESTS_PER_BOSS_DEATH = 1`
  (`Run.collectKills` Boss-Zweig — Baseline: chestsDropped 6 = bossesDefeated 6).
- **XP-Gem-Vergabe:** `GemDirectorSoA` (drop/applyCap/step) op-für-op zu `PickupSystem`
  (drop: Merge-oldest-Semantik, kein XP-Verlust; applyCap: paarweise älteste zuerst;
  step: pendingXp-Flush → Ablauf-Nearest-Merge (age > 90 s) → Magnet-/Dämpfungs-Kinematik
  (0.96^(dt·60), Magnet radius/0.4 s, Schritt auf dist geklemmt) → Sammlung dist < 10 mit
  v1-Reihenfolge Distanz VOR Bewegung); `rollGemSize`, `mergeGemValues`, `magnetRadiusFor`,
  `gemSizesForDeath` (1 Wurf je Tod, Elite zusätzlich 2× large).

## K3 (#16148) — `tests/sim-boss-chest-port.test.ts` (NEU, 11 Tests)

- **Import-Guard:** systems-boss.ts/systems-chest.ts importieren nie phaser/three (Regex +
  Import-/Export-Zeilen-Scan).
- **Baseline-Tor** gegen `docs/baselines/m11-v1-fullrun-guard.json`: `bossSpawnSchedule()` ===
  `bossesSpawned.at` = [300/600/900/1200/1500/1800]; chestsDropped 6 === bossesDefeated 6.
- **Determinismus:** reine 60-Hz-Loop (Director → Agent-Timing → Tod → Truhe+Gems → Gem-Schritt →
  Öffnungs-Sequenz), 3 Seeds × 2 Reps → Ereignisströme + Gem-Stats bitgleich; Spawn-Marken exakt
  [300, 600] s; anderer Seed → anderer Strom.
- Welt-Sequenz-Marken 283/433/1600 ms (60-Hz-Schritte), Angriffsmarken bitgleich zur
  Inline-v1-Decay-Arithmetik, `stepPendingTimers`-Decay wie v1.

## K4 (#16149) — Parität je Schnitt + Belege

Paritätsmethodik wie m11-split-systems-2/3: v1-Arithmetik als Inline-Referenzkopie im Test,
Sim-Ergebnisse müssen bitgleich sein. **Alle Schnitte bitgleich** (17/17 Tests):

| Schnitt | Vergleich | Fälle | Ergebnis |
|---|---|---|---|
| Boss-Timing | `stepBossAgentTiming` ↔ Inline `BossSystem.update`-Block | 2000 | bitgleich |
| Boss-Tempo | `bossSpeedFor` ↔ `bossCatchupSpeed`-Konsumstelle | 500 | bitgleich |
| Pending-Timer | `stepPendingTimers` ↔ v1-Splice-Schleife | 500 | bitgleich |
| Öffnungs-Sequenz | `stepChestOpenings` ↔ Inline `updateOpenings` | 300 | bitgleich |
| XP-Gems | `GemDirectorSoA` drop/applyCap/step ↔ Inline `PickupSystem` | 40 Runden | bitgleich (gems/stats/pendingXp) |
| Merge/Roll | `mergeGemValues` + `rollGemSize` ↔ Inline | je 1500 | bitgleich |

Belege (außerhalb des Repos): `~/games/.evidence/m11-sim-boss-chest-port/parity-verdict.json`
(maschinell aus `vitest --reporter=json`, Baseline-Tor Erwartung=Ist: GLEICH).
Logs: `~/tmp/m11-sim-boss-chest-port-k{1,2,3}-{build,test}*.log`.

**Tore:**

| Tor | Ergebnis |
|---|---|
| `npx tsc --noEmit` | rc=0 (je Karte) |
| `npm run build` | rc=0 (je Karte) |
| `npm test` | 269 Dateien / 2875 Tests, 0 fail (K3-Stand; K4: 17/17 in der Datei) |
| Import-Guard phaser/three | grün (Test + grep: 0 Imports) |
| Baseline-Tor | Boss-Sekunden + Truhenzahl GLEICH |
| Commit je Karte | #16146 627d290e, #16147, #16148, #16149 |

## Entscheidungen / Hinweise

1. **Keine Doppel-Kerne:** bereits portierte Primitive bleiben in `systems-waves.ts` (SSOT),
   systems-boss.ts/systems-chest.ts re-exportieren und komponieren.
2. **RNG-Verträge** op-für-op dokumentiert und getestet: Angriffs-Timer (kein Konsum),
   `rollGemSize`/Gem-Velocities (je 1 bzw. 2 Ziehungen, Reihenfolge vx→vy wie v1).
3. **Parität auf Funktionsebene** statt E2E: die Module sind (wie S3-1/3-Präzedenz) noch nicht an
   `Run.ts` gebunden (nicht im Claim) — ein Browser-E2E würde sie nicht ausführen; die
   Inline-Referenzkopien sind das deckungsgleiche Äquivalent (Methodik systems-2/3 K3). Die
   bestehenden Determinismus-Guards (tests/sim-parity-guard.test.ts) laufen weiter grün.
4. **Bindungsbedarf (P1/Adapter):** `Run.trySpawnScheduledBosses`/`BossSystem`/`ChestSystem`/
   `PickupSystem` können die neuen Schritte je Adapter übernehmen — Bedarf über Disponent
   klären (Run.ts nicht im Claim dieser Lane).
5. Test-Datei-Lernkurve: 2 Fehlschläge waren Test-Seitig (geteilter RNG-Stream im
   Roll-Vergleich; Szenario ohne Cap-Overflow berührte `pendingXp` nie) — Paritäts-Code in
   `src/sim/**` war zu keinem Zeitpunkt abweichend.
6. **Flake-Vorkommnis** (Review-Note): `npm test` mit 269 parallelen Workern zeigte 1 Fail in
   `tests/sim-parity-guard.test.ts` (Browser-E2E, `waitForFunction` 30 s unter Worker-Last);
   isoliert und per `scripts/m11-sim-parity.mjs` direkt grün („DETERMINISTISCH, 0 Abweichung“).
   Ressourcen-Flake, nicht lane-bedingt — 2 von 3 Gesamtsuite-Läufen dieser Lane 0 fail.
7. Reviewer-Notes umgesetzt (Kommentar-Genauigkeit): v1-Pending-Decay-Reihenfolge im
   `stepBossAgentTiming`-Docstring ergänzt, Allokat-Claim bei `stepChestOpenings` präzisiert,
   XP-Verlust-Einzelfall in `applyCap` kommentiert (v1-paritätisch).
