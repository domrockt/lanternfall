# Lane m11-split-events (M11 S2, Plan v2.md Karte 3) — events.ts-Ringpuffer + SimView final, Phaser-Adapter dran

Ziel (Plan v2.md #3): Sim→Render-Ereignisse als tick-stempelte Ringpuffer-Ereignisse, SimView final
(logischer Screen + Sim-Anker), Phaser-Adapter konsumiert statt pollt. Tor: Determinismus (3 Seeds bitgleich
zur Baseline) + Adapter-Doppeltest gegen beide Renderer-Interfaces. Kein Verhaltens-/Balance-Change, kein
Three.js (Leitfaden §5.1/§13). Vorrat-Job nach m11-split-units (S1).

Arbeitsbranch: `m11-split-events` (Worktree `/home/ai/games/lf-lanes/m11-split-events`).
Karten: #15325 K1 Ringpuffer · #15326 K2 SimView · #15327 K3 Adapter · #15328 K4 Tests · #15329 K5 Tor.

## ⚠️ Abhängigkeits-Notiz (S1 noch nicht gemergt)

Bei Lane-Start war S1 (`m11-split-units`: `src/sim/units.ts`, `state.ts`, `clock.ts`, `systems/enemyMovement.ts`)
**lane-done, aber noch NICHT in main gemergt** (`git merge-base --is-ancestor b6dc90c7 origin/main` → nein).
Regel „kein merge/kein rebase/keine fremden Dateien“ ⇒ diese Lane baut **ohne S1-Compile-Abhängigkeit**:

- `events.ts` steht der 60-Hz-Vertragstakt als `SIM_EVENTS_TICK_HZ = 60` (werteidentisch zu S1
  `SIM_TICK_HZ`); der Live-Codepfad tickt weiter mit v1 (`SIM_MAX_STEP` = 1/20, Run.ts) — die
  Tick-Umstellung wäre eine Verhaltensänderung gegen das Determinismus-Tor und passiert mit dem
  System-Migrations-Tor (S3–S5). Der Ring selbst ist tickraten-agnostisch (er nummeriert nur).
- `view.ts` typisiert die SoA-Sicht **strukturell** (`EnemyCoreArrays` = Feldform von S1 `EnemySoA`:
  capacity/x/y/vx/vy/hp/type/frame/facing/flags/count) — zur Merge-Zeit ist der S1-Kern direkt
  bindbar (gleiche Feldnamen/-typen, kein Umbau nötig).
- Integrationshinweis an den Merge-Job: Kette S0 → S1 → S2 (diese Lane) in dieser Reihenfolge mergen;
  danach kann S3 `view.ts` an `EnemySoA` binden und den Tick-Vertrag an `clock.ts`.

## K1 (#15325): `src/sim/events.ts` — Ringpuffer (Commit 5efd72aa)

Sim→Render-Ereignisse: SPAWN / DEATH / HIT / CHEST / BOSS / LEVEL_UP (`SIM_EVENT`, numerisch stabil).
Jeder Eintrag: `{ kind, tick, index (uid/Boss-Index/−1), x, y, aux }`. **Keine Allokation im Hot Path**:
alle Slots im Konstruktor angelegt, `push*` schreibt in vorhandene Slot-Objekte, `drain(handler)`
(Objekt-Methode statt Closure) dreht oldest→newest und leert. Überlauf überschreibt die ältesten Einträge
und zählt `dropped` (Messsignal, kein Stillstand); `pushed`/`count` für Telemetrie; `reset()`.

## K2 (#15326): `src/sim/view.ts` — SimView final

- `simAnchorView(scrollX, scrollY, camW, camH, out?)` — reine Anker-Funktion, **werteidentisch** zum
  Muster `simAnchorView` in `src/systems/ProjectilePool.ts` (m10-worldview-anchor-pools): Mitte =
  Kameramitte (SIM-Position), Fläche = logischer Screen (`GAME_WIDTH × GAME_HEIGHT` aus src/config.ts,
  phaser-frei). Parität ist Test belegt (K4).
- `SimView`: nur-lesende SoA-Sicht (`EnemyCoreArrays`, s. o.) + `beginFrame(tick, alpha, scroll, cam)`
  (allokationsfrei, in-place) + `enemyVisible(i, margin)` AABB. `tick`/`alpha` sind Platzhalter im
  Vertrag für die Interpolation, sobald der 60-Hz-Takt live geht (S3+).
- **worldView-Verbot** bleibt: render-seitige `camera.worldView`-Lesungen im Sim-Pfad sind tabu —
  Quelltext-Guard in K4 (kommentar-strippend, damit der erläuternde Header nicht fälschlich trifft).

## K3 (#15327): Phaser-Adapter — Konsum statt Polling

`src/scenes/sim-event-adapter.ts` (NEU):

- `GameRenderer` (phaser-frei): onEnemySpawn/onEnemyDeath/onEnemyHit/onChestOpened/onBossSpawned/onLevelUp.
- `SimEventAdapter implements SimEventHandler`: dreht den Ring je Frame (1 Ereignis = genau 1
  Renderer-Aufruf, switch, kein Allok).
- `SimEventTelemetry` (produktiver S2-Consumer): Zähler je Art + `lastTick`/`total` — Konsum-Nachweis
  und Determinismus-Beleg, bis S3–S5 das Feedback migrieren.

`src/scenes/Run.ts` (minimal): Ring/Adapter/Telemetrie-Felder, Reset je Run, `simTick`-Getter
(floor(elapsed/SIM_MAX_STEP)), **Producer** an 5 Sim-Aufrufstellen (Spawn-Loop in `simulate`, `onHit`
(HIT/DEATH), `spawnBossAt`, `openChest`, `maybeOpenLevelUp`), **Consumer**: `simEventAdapter.drain()`
je Frame nach den Sim-Schritten.

**Bewusst NICHT umgezogen:** der bestehende Feedback-Pfad (Audio/FX/`scene.events` in Run.ts, UI-Listener)
blieb unangetastet — eine Verlagerung hätte Feedback-Zeitpunkte verschoben und das
Determinismus-/Golden-Frame-Tor riskiert. `UI.ts` ist unverändert (sein diskreter Konsum läuft bereits
ereignisbasiert über `scene.events`-Listener; kontinuierliche HUD-Werte bleiben legitim gepollt). Die
Migration des Feedbacks auf Renderer-Konsum gehört zu S3–S5: dann ziehen die gemischten Systeme nach
`src/sim` und erreichen `scene.events` strukturell nicht mehr — der Ring ist der einzige Weg (dafür ist
die Adapter-/Producer-Infrastruktur dieser Lane die Basis).

## K4 (#15328): `tests/sim-events.test.ts` — 27 Tests

1. **Ring-Vertrag**: FIFO + Tick-Stempel + Nutzdaten exakt; drain leert; Überlauf überschreibt älteste
   (Vertragsreihenfolge belegt); Slot-Objekt-Identität über Zyklen (= keine Hot-Path-Allokation);
   peek/reset/RangeError; `SIM_EVENTS_TICK_HZ === 60`.
2. **SimView**: Anker-Parität gegen `ProjectilePool.simAnchorView` (4 Szenarien, Phaser gestubbt wie in
   tests/worldview-anchor.test.ts); `beginFrame` in-place; AABB + Kapazitäts-Klemme.
3. **Guards über den echten src-Baum**: `findSimRenderViolations(ganzer src)` = `[]` (Analyzer aus
   tests/sim-render-guard.test.ts, src/sim jetzt belegt — Guard prüft nicht ins Leere) +
   **worldView-Quelltext-Guard** für `src/sim/**` (Kommentare werden gestrippt).
4. **Adapter-Doppeltest** (Tor „Adapter testet gegen beide Renderer-Interfaces“): derselbe Event-Strom →
   **identische Aufruffolgen** gegen zwei Mock-Renderer-Interfaces (Text-Recorder vs. Struct-Datensatz);
   Stabilität auch nach Ring-Überlauf; Telemetry-Zählung exakt; 1 Ereignis = 1 Aufruf.

## K5 (#15329): Determinismus-Nachweis + Abschluss

| Tor | Ergebnis | Beleg |
|---|---|---|
| Determinismus 3 Seeds × 2 Reps, 120 s @30x (`scripts/m10-run-determinism.mjs --tag=m11-split-events`, OHNE flock — sim-exakte Marken, kein FPS-Ziel) | **DETERMINISTISCH — alle Marken bitgleich**, Finals exakt wie Baseline (101: kills 57/level 6 · 202: 67/7 · 404: 73/8) | `~/tmp/m11-split-events-k5-det.log`, Verdict `shots/m10-run-det-verdict-m11-split-events.json` → `/home/ai/games/.evidence/m11-split-events/` |
| **Bitgleichheit zur Baseline** (m11-split-K1-Baseline) | **Ja** — Verdict-JSONs ohne volatiles `generatedAt` **identisch** (python-Vergleich rc=True) | Baseline `/home/ai/games/.evidence/m11-split/m10-run-det-verdict-baseline.json` |
| `npm test` | **255 Dateien / 2749 Tests, 0 fail** (rc=0) | `~/tmp/m11-split-events-k5-test.log` |
| `npx tsc --noEmit` / `npm run build` | rc=0 / rc=0 (395 ms) | `~/tmp/m11-split-events-k5-build.log` |
| Sichtprüfung (GESEHEN) | Run aktiv, Welt/Player/HUD korrekt, **Ereignispfad live konsumiert: 9 Events (3 Spawn/2 Tod/4 Treffer), dropped=0**, 0 JS-Fehler, Renderer Mesa Intel RPL-S (iGPU, kein SwiftShader) | `shots/abnahme/m11-split-events-abnahme.png` (im Repo) + `/home/ai/games/.evidence/m11-split-events/live-probe.json` |

## Belegpfade

- In-Repo: `shots/abnahme/m11-split-events-abnahme.png` (Abnahme-Bild).
- Außerhalb des Repos (`~/games/.evidence/m11-split-events/`): Determinismus-Verdict + Marken-JSONs
  (6 Läufe), `live-probe.json` (Konsum-Zahlen des Abnahme-Laufs).
- Logs: `~/tmp/m11-split-events-k5-{det,test,build}.log`.

## Offene Punkte / Ausblick

1. **Merge-Reihenfolge** S0 → S1 → S2 (oben); danach in S3: `view.ts` an `EnemySoA` binden,
   Tick-Vertrag an `clock.ts` (`SIM_EVENTS_TICK_HZ` entfernen bzw. importieren).
2. **Feedback-Migration (S3–S5):** Audio/FX/Banner/Dialoge von den direkten Aufrufen auf
   `GameRenderer`-Konsum umstellen — erst wenn die Produzenten in `src/sim` liegen (R3-Guard erzwingt
   es strukturell). Bis dahin ist der Ring zusätzlich, nicht ersatzweise.
3. **LevelUp-Kette:** `pickLevelUp` spielt Folge-LevelUps direkt (Audio) ohne Ring-Push — bei der
   S3-Migration mit abdecken (Producer-Vervollständigung).
