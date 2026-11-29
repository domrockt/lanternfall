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

## K3 (#15874) — Tore: Determinismus-Harness + Golden-Frame

| Tor | Ergebnis | Beleg |
|---|---|---|
| Determinismus-Harness `node scripts/m11-sim-parity.mjs --tag=movement-bind` (3 Seeds × 2 Reps × 700 s sim-time, kein flock — sim-exakt, 0 JS-Fehler) | **DETERMINISTISCH (0 Abweichung)**; **Marken bitgleich zur Baseline** (`~/games/.evidence/m11-sim-parity-guard/m11-sim-parity.json`): `marksPerRep`, Spawn-Buckets, `spawnCallsAtLimitPerRep`, `bossDurationsPerRep` je Seed identisch. Einzige Differenz: der volatile NACH-Fenster-Zähler `spawnCallsPerRep` (1373→1366/1345 u. a.) — bekanntes Timing-Artefakt des Seitenauslesens (Aufrufe nach dem 700-s-Fenster, wanduhrabhängig; siehe Anmerkung K1 in docs/lanes/m11-sim-parity-guard.md; Vergleichsbasis sind die Fenster-Marken + Buckets, die bitgleich sind) | `~/games/.evidence/m11-sim-parity-guard/m11-sim-parity-movement-bind.json`, Log `~/tmp/m11-sim-movement-bind-k3-parity.log` |
| Golden-Frame `node scripts/m10-golden-frame.mjs` | **PASS — deterministic=true, matchesBaseline=true, jsErrors=0**, Renderer `Mesa Intel(R) Graphics (RPL-S)` (kein SwiftShader) | `shots/m10-golden-frame-verdict.json` (getracktes Guard-Deliverable, mit diesem Lauf aktualisiert), Rohe Marken `~/games/.evidence/m10-golden-frame-guard/`, Log `~/tmp/m11-sim-movement-bind-k3-golden.log` |
| tsc / Suite / Build | **tsc rc=0 · npm test 264 Dateien/2818 Tests 0 fail · build rc=0** | Logs `~/tmp/m11-sim-movement-bind-k3-{build,test}.log` |

Jegliche Abweichung wäre STOPP gewesen (Befund + Bedarfsmeldung) — eingetreten: keine.

## K4 (#15875) — Zusammenfassung + Merge-Hinweis

**Befund:** Der Anschluss-Bedarf aus m11-split-systems-1 ist erledigt. `Run.updateEnemies` bindet
GENAU EINE Implementierung (`src/sim/systems-movement.ts`, der S3-Kern); das S1-Duplikat
(`src/sim/systems/enemyMovement.ts`) ist entfernt. Kein Verhaltens-/Balance-Change — belegt durch
v1-Referenz-Parität (20/20, bitgleich `toBe`), Parity-Guard-Suite-Fixture (exit 0),
Determinismus-Harness (3 Seeds × 2 Reps bitgleich zur Baseline) und Golden-Frame
(matchesBaseline=true). Der 20-Hz-Live-Takt (`SIM_MAX_STEP`) ist unangetastet; die Tick-Umstellung
bleibt beim System-Migrations-Tor S3–S5.

**Merge-Hinweis für den Disponent (Run.ts-Konfliktfläche wie bei S1/S2-Adapter-Merges):**
- `src/scenes/Run.ts`: 3 Zeilen — Import (Zeile 14) + 2 Pfad-Kommentare im updateEnemies-Block
  (S1-Merge-Zeilen 1145/1189). Bei Konflikt: Import und Kommentare auf
  `src/sim/systems-movement.ts` behalten.
- `src/sim/systems/enemyMovement.ts`: GELÖSCHT. Falls eine parallel laufende Lane die Datei
  anfasst/neu anlegt: Konflikt zugunsten der Löschung auflösen (Implementierung lebt in
  `src/sim/systems-movement.ts` weiter); Importe auf `../sim/systems-movement` repointen.
- `tests/sim-enemy-movement.test.ts`: 1 Import-Zeile + Header-Absatz — Repoint auf den
  gemeinsamen Kern.
- Board-Karten dieser Lane: #15872–#15875.

**Belegpfade:** `~/tmp/m11-sim-movement-bind-k{1,2,3}-*.log`, Evidenz
`~/games/.evidence/m11-sim-parity-guard/m11-sim-parity-movement-bind.json` +
`~/games/.evidence/m10-golden-frame-guard/`. Kein Abnahme-Screenshot nötig (kein sichtbares
Verhalten geändert; Render-Pfad unberührt, Golden-Frame + 0 JS-Fehler decken die Sichtprüfung ab).

**Offene Punkte:** keine aus dieser Lane. Bereits notiert (außerhalb des Scopes): Tick-Umstellung
S3–S5, `Run.movePlayer` bindet weiterhin den v1-Inline-Pfad (S3-Spieler-Schritt-Anschluss folgt
in der Migrations-Kette).
