# Lane m11-split-systems-1 (M11 S3-1, Plan v2.md Karten 4–6, erster Schnitt) — Bewegung/Separation nach src/sim/

Ziel (Lane-Briefing): Bewegung/Separation nach `src/sim/` migrieren. Tor je Schnitt: Determinismus = v1-Referenz,
Suite grün, kein Verhaltens-/Balance-Change. Karten: #15434 K1 systems-movement · #15435 K2 Spawner-Taktvertrag ·
#15436 K3 Test bitgleich + Guard · #15437 K4 Determinismus/Perf/Doku. Owner Dora (gameplay-dev), Kontrolleure
test-auditor/reviewer.

## S1/S2-Abhängigkeits-Notiz (wichtig für den Merge — S2-Präzedenz)

Die Lane startete, bevor S1 (`m11-split-units`: `src/sim/state.ts`, `clock.ts`, `src/sim/systems/enemyMovement.ts`)
und S2 (`m11-split-events`) in main gemergt waren (Merge-Kette S0→S1→S2 lief noch; mein Worktree enthält `src/sim/`
nicht). Wie S2 bewusst ohne S1-Compile-Abhängigkeit baute (docs/lanes/m11-split-events.md), gilt:

- **`src/sim/systems-movement.ts` ist strukturell exakt S1-kompatibel:** `EnemyMovementSoA`/`PlayerMovementSoA`
  bilden die Feldform von S1 `EnemySoA`/`PlayerSoA` (x/y/vx/vy Float64Array, `count`, `capacity`) strukturell nach —
  TypeScript akzeptiert S1-Instanzen direkt, kein Import nötig.
- **Kern-Arithmetik op-für-op identisch zu S1 `stepEnemyMovement`** (beide sind unabhängige Op-für-Op-Kopien der
  v1-Logik aus `Run.updateEnemies`, m10-Stand; Nachweis Bitgleichheit zur v1-Referenz:
  tests/sim-movement.test.ts). Der Integrator bindet den Run-Adapter an GENAU EINE Implementierung und entfernt
  die Duplikat-Konstanten (`SEPARATION_VIEW_RANGE_PX` u. a., Werte identisch) der anderen Seite.
- **Spieler-Schritt (`stepPlayerMovement`)** ist die S3-Migration des v1-Spieler-Movements (`Run.movePlayer`-Kern:
  Analogvektor, Stop-Schwelle 0.001, Klemme auf 1, Terrain-Faktor, ternärer Welt-Clamp, walkDir). S1 hatte ihn
  bewusst ausgespart (state.ts: „Spieler-Movement migriert in S3“). `PlayerSoA.vx/vy` bleibt 0 (v1 hat keine
  Spieler-Velocity) — keine erfundenen Werte.
- **`src/logic/separation.ts` wird nur importiert** (Funktionen bleiben dort; Muster requests.md-Präzedenzfälle).
  SpatialHash nur als Typreferenz (phaser-frei).

## K1 (#15434) — `src/sim/systems-movement.ts` (NEU, phaser-frei)

Bewegungs-Update Spieler + Gegner auf SoA-Feldform inkl. Separations-Aufruf (SpatialHash-Query +
`separationPush`), Knockback-Decay/-Clamp (`clampKnockbackSpeed`), Integration, Welt-Clamp (`clampWorld`, ternär —
Phaser.Math.Clamp-Semantik). OOB-Schutz je Slot (S1-Review-Stand). Commit 39da6303, tsc rc=0.

## K2 (#15435) — Spawner.ts: Sim-Takt-Vertrag (Befund!)

**Befund: `Spawner.ts` enthält keine Bewegungsanteile.** Bewegung läuft vollständig in `Run.updateEnemies`; der
Spawner-Aufruf-Zyklus ist bereits Sim-Takt (je Sim-Substep aus `Run.simulate`, dt = SIM_MAX_STEP). K2 wurde daher
als **Vertrag-Dokumentation** umgesetzt (Commit 4547d2c1, kein Verhaltens-Change): JSDoc an `update()` — Aufruf je
Sim-Substep, alle zeitlichen Anteile simzeitbestimmt (M10: dt-Akkumulatoren), einziger Echtzeit-Leser
(frameBudget-Regler) frameId-gegate und damit aufrufzyklus-unabhängig. **Der eigentliche Anschluss
(systems-movement.ts → Run.updateEnemies-Adapter) braucht `src/scenes/Run.ts` — Datei war zum Lane-Zeitpunkt
durch merge-m11-split-events belegt und ist nicht im Claim.** Bedarf ist in `/home/ai/games/.dispatch/requests.md`
(23:xxZ, m11-split-systems-1) notiert; Nachweistest zum simzeitbestimmten Spawn-Zyklus in K3.

## K3 (#15436) — `tests/sim-movement.test.ts` (NEU, 20 Tests, Commit 12cc1a9f)

- **Separations-/Bewegungswerte bitgleich zum Vorher-Stand:** unveränderte Kopie der v1-Arithmetik
  (Run.updateEnemies/Run.movePlayer, m10-Stand) als Referenz; beide Pfade bekommen dieselben mulberry32-gewürfelten
  Eingaben (PRNG-Muster wie tests/separation-crowd.test.ts) — `toBe` (bitgleich, keine Toleranz) je x/y/vx/vy.
  Cases: solo, dichter Klumpen (30), Freeze (statusMul 0), Knockback-Clamp, Weltrand-Clamp, LOD-Schranke (>460 px
  → keine Nachbarsuche) + Spieler-Parität (6 Fälle inkl. Analog-Klemme, Terrain, Weltrand, Stop-Schwelle, walkDir).
- **Konstanten-Drift-Schutz** (460/10/1.2/7) und **Spawn-Zyklus simzeitbestimmt** (debugRingPosition, 
  accrueSpawnAllowance inkl. Kap/NaN/negativ-dt, drainSpawnQueue — Phaser-Mock wie spawn-budget-dt.test.ts).
- **Phaser-Import-Guard für src/sim/**:** Regex-Guard über alle `src/sim/*.ts` (phaser/three/`../scenes`) +
  Existenz-Check systems-movement.ts. (Der globale Import-Graph-Guard läuft zusätzlich in
  tests/sim-render-guard.test.ts, das src/sim/** abdeckt.)
- **Tore:** 20/20 grün, Suite 256 Dateien / 2750 Tests 0 fail, `npx tsc --noEmit` rc=0, `npm run build` rc=0
  (Log: ~/tmp/m11-split-systems-1-k3-build.log).

## K4 (#15437) — Determinismus + FPS-Probe + Abnahme

| Tor | Ergebnis | Beleg |
|---|---|---|
| Determinismus 3 Seeds × 2 Reps (101/202/404, 120 s @30x, keine flock — sim-exakt) | **DETERMINISTISCH — alle Marken bitgleich**; Finals 57/6 · 67/7 · 73/8 | `~/games/.evidence/m11-split-systems-1/m10-run-det-verdict-m11-split-systems-1.json` + Marken je Seed/Rep (dito) |
| Bitgleichheit zur v1-Baseline | **JA — Verdict-JSON (normalisiert, ohne volatiles `generatedAt`) BITGLEICH** zur Baseline `.evidence/m11-split/m10-run-det-verdict-baseline.json` | Vergleich im Commit-Bericht, Skriptausgabe in `.evidence/m11-split-systems-1/` |
| FPS-Short-Probe (`flock games/.lf-perf.lock npm run perf -- --viewport=780x360`, iGPU Mesa Intel RPL-S, rendererValid=true, 0 JS-Fehler) | **burst 59.5 FPS** (Baseline m10-renderer-guard 17:33Z: 59.3 → **+0.3 %**), **Minute 25: 60.7 FPS** (60.6 → **+0.2 %**), worstFrame 16.8 ms beide — **keine Regression > 2 %**. Hinweis: `minEnemies`-Kriterien (145/166 < 500/300) sind ein Kill-Rate-Artefakt des Bots (god-mode-Bot räumt bog_rats schneller ab als der 50-ms-Top-up), kein FPS-Kriterium; runtime-Pfad dieser Lane ist unverändert (neue Datei wird im Produktionspfad noch nicht importiert) | `~/games/.evidence/m11-split-systems-1/perf-m3-780x360.json`, Baseline `~/games/.evidence/m10-renderer-guard/m10-renderer-guard-perf.json` |
| Abnahme-Sichtprüfung | Lauffendes Spiel, 0 JS-Fehler | `shots/abnahme/m11-split-systems-1-abnahme.png` (git) + `~/games/.evidence/m11-split-systems-1/capture-latest.*` |
| `npm test` / build | 256 Dateien / 2750 Tests 0 fail, tsc+build rc=0 | Logs `~/tmp/m11-split-systems-1-k4-*.log` |

## Entscheidungen/Annahmen (nicht-interaktiver Lauf)

1. **S2-Präzedenz statt Warten/Blocken** (oben): Lane bleibt selbstständig committbar; Bindenotiz für den
   Integrator im File-Header und hier.
2. **K2 als Vertrag-Doku**, da Spawner keine Bewegungsanteile hat und Run.ts nicht im Claim liegt.
3. Abnahme-Shot via Standard-capture.sh gegen den Worktree-Slug `lf-lanes/m11-split-systems-1`. Erster
   Capture-Versuch lief versehentlich gegen das Haupt-Repo (`~/games/lanternfall/shots/latest.*` überschrieben —
   gitignorierte Transient-Artefakte des Capture-Tools, kein Repo-Dateiinhalt geändert; notiert zur Transparenz).

## Ausblick (S3-2/S3-3, eigene Karten nach diesem Merge)

- Kampf/Projektile bzw. Wellen/Boss/Truhe/XP migrieren; danach Run-Adapter an `systems-movement.ts` binden
  (requests.md-Bedarf) und den Duplikat-Kern gegenüber S1 `systems/enemyMovement.ts` zusammenziehen.
- Kette: S0 (m11-split) → S1 (m11-split-units) → S2 (m11-split-events) → **S3-1 (diese Lane)** → S3-2 → S3-3.
