# Lane m11-split-systems-2 (M11 S3-2, Plan v2 S4 Karte 7) — Kampf/Projektile nach src/sim/

Ziel (Lane-Briefing): Kampf-/Projektil-Logik auf die SoA-Kern-Arrays aus m11-split-units
(`src/sim/state.ts`, `units.ts`) umstellen; zweiter System-Schnitt nach m11-split-systems-1
(Bewegung/Separation). KEIN Verhaltens-/Balance-Change, kein Three.js. Tor je Schnitt:
Determinismus = v1-Referenz (gleicher Seed → identische Lauf-Statistik wie die Baseline
aus m11-split K1). Karten: #15611 K1 systems-combat · #15612 K2 Adapter · #15613 K3 Tore ·
#15614 K4 Doku. Owner Dora (gameplay-dev), Kontrolleure test-auditor/reviewer.

## K1 (#15611) — `src/sim/systems-combat.ts` (NEU, phaser-frei, Commit 370960bb)

Deterministischer Kampf-/Projektil-Kern als reine Funktionen, Op-für-Op-Kopien der v1-Logik
aus `CombatSystem.ts` (m10-Stand):

| Funktion | v1-Vorlage |
|---|---|
| `stepProjectileKinematics` | `updateProjectiles` (life-Decay → Homing-Turn ±π-Wrap, Turn-Rate 3 phoenix / 6 sonst, hypot-Geschwindigkeit erhalten → Integration) |
| `projectileOverlapsEnemy` | Overlap-Zeile `updateProjectiles` UND `explode` (inklusive Grenze = Treffer) |
| `hitMassFor` | `Math.max(0.6, Math.min(2.5, maxHp / 60))` (updateProjectiles UND updateSwings) |
| `projectileKnockback` | knockbackFor(Masse) → knockbackVector (Impuls-Anteile; Addition auf e.vx/e.vy bleibt Adapter) |
| `damageFor` | `hitEnemy`-Kern: Boss-Enrage (ab 20 s +10 %/s, strikt `> 20`), Crit-Roll (genau EIN RNG-Konsum), critDamage |
| `bossNearbyInRadius` | `bossNearby` (erster aktiver Boss ≤ 320 px, Reihenfolgetreu) |

- Strukturelle Sichten (`CombatEnemyView` erfüllt EnemyRuntime ohne Import — der zieht
  Phaser-Typen); Feldform x/y/vx/vy/hp = S1 `EnemySoA` (S3-1-Präzedenz, State-Doku
  „Adapter hält beide Sichten zusammen“).
- Nur v1-Pixel; die EINZIGE Umrechnungsstelle bleibt `src/sim/units.ts`.
- Konstanten exportiert: `PHOENIX_TURN_RATE 3`, `DEFAULT_TURN_RATE 6`, `BOSS_FOCUS_RADIUS_PX 320`.

## K2 (#15612) — `CombatSystem.ts` → Adapter (Commit 94876151)

- `updateProjectiles`: Kinematik über `stepProjectileKinematics` (Ergebnisse zurückgeschrieben),
  Overlap über `projectileOverlapsEnemy`, Impuls über `projectileKnockback`.
- `updateSwings`: Impuls über `projectileKnockback` (Masse-Klemme wandert mit).
- `explode`: Overlap über `projectileOverlapsEnemy`.
- `hitEnemy`: Boss-Enrage + Crit über `damageFor` — RNG-Stream-Reihenfolge unverändert
  (genau ein `ctx.rng.next()` je Treffer, Konsumzeitpunkt rein arithmetisch ohne Nebeneffekt).
- `bossNearby` ist jetzt dünner Wrapper um `bossNearbyInRadius` (Signaturen an Aufrufstellen
  unverändert). Tote Imports entfernt (`knockbackFor`, `rollCrit`/`critDamage`).
- **Phaser-nah bleibt draußen:** Sprites (Position/Rotation/Textur), Trails, FX/Partikel,
  DamageNumbers, Audio, LOD/fxAlpha, `killsFx`, Pools.
- **`ProjectilePool.ts` bleibt Pool-/Cull-Eigentümer** (v1-Präzedenz: der v1-EnemyPool bleibt
  Eigentümer der Entities, S1 `state.ts`): spawn/compact/cull sind Pool-Verwaltung plus
  View-Anker (`simAnchorView`, bereits pure). Kampf-Arithmetik kam nicht aus dem Pool —
  keine Migration nötig, Datei unverändert.
- **`Run.ts` unberührt** (nicht im Claim): Der K2-Adapter sitzt IN CombatSystem, sodass der
  Produktionspfad die Sim-Funktionen bereits konsumiert — anders als S3-1 (dort wartet der
  Anschluss in Run.updateEnemies auf einen Bedarf). Kein requests.md-Eintrag nötig.

## K3 (#15613) — Tore (Commit 98b79cf5)

`tests/sim-combat.test.ts` (11 Tests, alle grün):

- **Bitgleichheit Sim-Pfad vs. UNVERÄNDERTE v1-Referenzkopie** (`toBe`, mulberry32): Kinematik
  40 gewürfelte Fälle (Homing an/aus, phoenix/ember/thorn/frost) + 30-Substep-Kette;
  Overlap inkl. exakter Grenze (Berührung = Treffer) und knapp außerhalb; Masse/Knockback 40
  Fälle; `damageFor` an den Enrage-Grenzen 19.9/20/20.0001/45 mit Crit an/aus + 40 Zufälle;
  Boss-Fokus mit Reihenfolge-Treue (dasselbe Objekt) und 320-px-Grenze.
- **E2E-Parität:** 30 Substeps, 60 Gegner (SpatialHash 64 px), 12 Projektile — v1-Loop vs.
  K2-Adapter-Loop, hp/vx/vy/alive/Positionen/pierce bitgleich. Methodik: JE Loop bekommt
  JE Substep einen frischen Crit-Stream mit demselben Seed (fortlaufend geteilter Stream
  misst Parität nicht — Lernkurve, siehe below).
- **Konstanten-Drift-Schutz** (3/6/320) und **Guards**: `src/sim/**` importiert nie
  phaser/three/Szenen; keine `/32`- bzw. `*32`-Arithmetik außerhalb `src/sim/units.ts`
  (geprüft: systems-combat.ts, systems-movement.ts, CombatSystem.ts, ProjectilePool.ts).

| Tor | Ergebnis | Beleg |
|---|---|---|
| `npm test` | **262 Dateien / 2808 Tests, 0 fail** | `~/tmp/m11-split-systems-2-k3-test.log` |
| `npx tsc --noEmit` + `npm run build` | rc=0 / rc=0 | `~/tmp/m11-split-systems-2-k3-{build}.log` |
| Determinismus 3 Seeds × 2 Reps (101/202/404, 120 s @30x, kein flock — sim-exakt) | **DETERMINISTISCH — alle Marken bitgleich**; Finals 57/6 · 67/7 · 73/8 | `~/games/.evidence/m11-split-systems-2/m10-run-det-verdict-m11-split-systems-2.json` + Marken je Seed/Rep (dito), Log `~/tmp/m11-split-systems-2-k3-det.log` |
| Bitgleichheit zur v1-Baseline (Abbruch bei Differenz, Tor nicht abgeschwächt) | **JA — Verdict-JSON (normalisiert, ohne `generatedAt`) BITGLEICH** zur Baseline `~/games/.evidence/m11-split/m10-run-det-verdict-baseline.json` UND zu systems-1 `~/games/.evidence/m11-split-systems-1/m10-run-det-verdict-m11-split-systems-1.json` | Vergleich per node-Skript, Ausgabe im Commit-Bericht |
| Golden Frames | **unverändert** — `tests/golden-frame.test.ts` in Suite grün (262/2808) | dito |
| Import-Guard | grün (Regex-Guard in tests/sim-combat.test.ts + bestehender tests/sim-render-guard.test.ts) | Suite |

Die Kampfarmetrik läuft seit K2 IM PRODUKTIONSPFAD durch `src/sim/systems-combat.ts` —
der bitgleiche Verdict belegt damit den gesamten Schnitt.

## K4 (#15614) — diese Doku + `.lane-done`

## Entscheidungen/Lernkurve (nicht-interaktiver Lauf)

1. **SoA-Form über strukturelle Sichten** wie S3-1: Der Kampf-Kern liest/schreibt die
   S1-`EnemySoA`-Feldform (x/y/vx/vy/hp) über `CombatEnemyView`; die Entities bleiben
   Live-Wahrheit (Adapter schreibt sofort zurück — identisch zur S1/S3-1-Adapter-Form,
   da der SpatialHash Entity-Referenzen hält und der hit-Set UID-basiert ist).
2. **Paritäts-Test-Methodik:** Crit-Roll-Streams je Substep frisch mit gleichem Seed für
   beide Loops (ein fortlaufend geteilter Stream verschiebt nur die Stream-Position und
   wäre kein Paritätsbeweis — 1 Debug-Iteration, dann korrekt umgebaut).
3. **ProjectilePool unverändert** (siehe K2) — bewusst, nicht vergessen.

## Ausblick (S3-3, eigene Karten nach diesem Merge)

- **m11-split-systems-3:** Wellen/Boss/Truhe/XP migrieren (Spawner/BossSystem/ChestSystem/
  PickupSystem/LevelUpSystem-Kerne).
- Danach: Run-Adapter an die Sim-Systeme binden (`Run.ts`-Bedarf über Disponent klären)
  und die Duplikat-Kerne (S1 `systems/enemyMovement.ts` ↔ `systems-movement.ts`) zusammenziehen.
- Kette: S0 (m11-split) → S1 (m11-split-units) → S2 (m11-split-events) → S3-1 (systems-1) →
  **S3-2 (diese Lane)** → S3-3.

## Merge in main (2026-11-28)
- Lane auf main rebasiert (nur board.json-Konflikte, main behalten), `--no-ff` gemergt
  (Merge-Commit `79e9ace0`), danach `.lane-done` aus main entfernt.
- Build + Tests nach Rebase grün: 264 Dateien / 2818 Tests, 0 fail; tsc+build rc=0.
- Kontroll-Screenshots sauber: `shots/merge-m11-split-systems-2-check-960.png` +
  `shots/merge-m11-split-systems-2-check-1280.png` (0 JS-Fehler, kein Schwarz im Spielfeld).
- Board-Sync: Lane-Karten #15611–#15614 auf main als #15784–#15787 neu angelegt und geschlossen (#15786).
