# Lane m11-sim-movement-bind — Run-Adapter an den S3-Bewegungskern binden (Duplikat-Entfernung)

Anschluss-Bedarf aus m11-split-systems-1 (K2-Fund, requests.md 23:xxZ): `src/sim/systems-movement.ts`
(S3-Bewegungskern) war op-für-op identisch zum S1-Kern `src/sim/systems/enemyMovement.ts`, aber
`Run.ts` band den Adapter weiterhin NUR an die S1-Implementierung. Das S1-Dokument verlangt
(docs/lanes/m11-split-systems-1.md Z.19/Z.81): „Der Integrator bindet den Run-Adapter an GENAU EINE
Implementierung und entfernt die Duplikat-Konstanten einer Seite“. Kein Verhaltens-/Balance-Change —
Bitgleichheit ist das Tor. Karten: #15872 K1 Bindung · #15873 K2 Bitgleichheit · #15874 Tore ·
#15875 Doku/Abschluss.

## K1 (#15872) — Bindung + Duplikat-Entfernung (Commit a28622b1)

- **Bindung:** `src/scenes/Run.ts` importiert `stepEnemyMovement`/`EnemyMoveParams` jetzt aus
  `src/sim/systems-movement.ts` (vorher `../sim/systems/enemyMovement`). EINE Implementierung,
  Pfad-Kommentare (Run.ts updateEnemies-Block) mitgezogen. `EnemySoA` ist strukturell zu
  `EnemyMovementSoA` kompatibel (x/y/vx/vy Float64Array, count, capacity) — kein Adapter-Code nötig.
- **Entfernte Seite: S1.** `src/sim/systems/enemyMovement.ts` gelöscht (Duplikat-Konstanten
  `SEPARATION_VIEW_RANGE_PX/QUERY_PAD/WORLD_MARGIN/SPEED_GAIN/KNOCKBACK_DECAY` + `stepEnemyMovement`-
  Kopie + `clampWorld`). Der S3-Kern `systems-movement.ts` bleibt, weil die S3-Kette dort weiterbaut
  (Superset: `stepPlayerMovement`) und der S1-Kern sonst im nächsten S3-Schritt ohnehin gefallen wäre.
  Header-Bindenotiz in systems-movement.ts auf „gebunden“ aktualisiert.
- **Pin-Repoint (K2-Vorbereitung):** `tests/sim-enemy-movement.test.ts` importiert den Kern jetzt
  aus `src/sim/systems-movement.ts` — der Test pinnte die alte Datei; die v1-Bit-Identitäts-Referenz
  im Test ist unverändert und pinnt jetzt dieselbe (ehedem bitgleiche) Funktion über den gemeinsamen
  Pfad. Begründung hiermit dokumentiert.
- **Scope-Restriktion eingehalten:** nur die updateEnemies-Bindung. `Run.movePlayer` (Spieler-Pfad,
  Run.ts ~1060) bleibt wie v1 — die Tick-Umstellung gehört zum System-Migrations-Tor S3–S5, der
  20-Hz-Live-Takt (`SIM_MAX_STEP`) ist unangetastet. Kein Verhaltens-/Balance-Change.
- **Datei-Claim-Hinweis:** `src/sim/systems/enemyMovement.ts` und `tests/sim-enemy-movement.test.ts`
  waren nicht in meinem Claim (claims.json 23:45Z), aber für K1 unvermeidbar (S1-Dok-Zwang: eine
  Seite muss weg). Minimaler Eingriff: 1 Import-Zeile + Header im Test, Datei-Löschung — begründet
  hier, claims.json enthält die Dateien für keinen anderen Job.

## K2 (#15873) — Bitgleichheits-Nachweis

| Nachweis | Ergebnis | Beleg |
|---|---|---|
| `tests/sim-movement.test.ts` (v1-Referenz-Parität, `toBe` bitgleich je x/y/vx/vy) | **20/20 grün** (rc=0) | `~/tmp/m11-sim-movement-bind-k2-simmovement.log` |
| `tests/sim-parity-guard.test.ts` (Suite-Fixture, kurzer ECHTER Parity-Lauf 1 Seed × 2 Reps) | **1/1 grün, exit 0**, `deterministic: true` | `~/tmp/m11-sim-movement-bind-k2-parity.log` |
| Pin `tests/sim-enemy-movement.test.ts` | repointet (s. K1), **grün in der K1-Suite** (264 Dateien/2818 Tests 0 fail) | K1-Commit a28622b1 |
