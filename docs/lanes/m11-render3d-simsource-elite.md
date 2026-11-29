# Lane m11-render3d-simsource-elite (2026-11-29)

Nachhol-Karte aus merge-m11-render3d-boss-sim-bind.md (Merge-Karte 6) — wurde vom
Fast-Path-Merge (05:42Z, 8d8f13e0) nicht ausgeführt (Queue-Datei vor Ausführung
entfernt; git-Befund 06:0xZ: main @ 71bdfe38, `elite:false` hart, kein `elite:true`
im elitePack-Pfad).

## Befund (Anlass, requests.md m11-render3d-elite-rim-3d Zeile ~489)

`src/render3d/simSource.ts` setzte in `spawnAt()` `elite: false` hart (Z. ~437);
die `wave.elitePack`-Spawns (Z. ~320, über `spawnOnRing`) markierten die Gegner
NICHT als Elite. Konsequenz: Elites sind im 3D-Proto unmarkiert — die laufende
Lane m11-render3d-elite-rim-3d (A10-Restpunkt „Chaos-Rim-Light für Elites“) bekam
das SoA-Flag (`ENEMY_FLAGS.elite`, src/sim/state.ts Z. 26) als Datenquelle nicht.

## Fix (#17963)

`spawnAt`/`spawnOnRing` führen einen `elite`-Parameter durch (Default `false`):
exakt die elitePack-Spawns am Minutengrenzpunkt spawnen mit `elite: true`
(Semantik wie der Run-Adapter, `Spawner.spawnElitePack`, src/systems/Spawner.ts
Z. 340–347). Normal-Budget-Spawns und Special-Wellen (ring/stream) bleiben
`elite: false` — bewusst KEIN `eliteChance`-RNG (wie der Run-Adapter für
Normalspawns, aber ohne neue Zufallsentscheidung): der RNG-Strom und damit der
Determinismus bleiben unverändert, es wird nur ein Feld gesetzt. Das Flag landet
über `EnemySoA.refreshFrom` (src/sim/state.ts Z. 141) im SoA-Flag-Bitfeld und ist
damit für die Rim-Light-Lane lesbar über den echten SimView
(`src.simView.enemies.flags[i] & ENEMY_FLAGS.elite`).

## Belege (außerhalb des Repos: ~/games/.evidence/m11-render3d-simsource-elite/)

Probe: `scripts/m11-render3d-simelite-probe.mjs` (vite ssrLoadModule, kein
Browser, kein flock — reine Sim-Logik, 60 Hz × 30 min, Seed 90210).

| Stand | Datei | eliteTotal | Elite-Kanten (Minute 4/10/16/22/28) |
|---|---|---|---|
| Vorher (#17962) | `before.json` | 0 | 0 / 0 / 0 / 0 / 0 |
| Nachher (#17965) | `after.json` | 9 | 2 / 3 / 4 / 0 / 0 |

- **Vorher:** elite = 0 über alle 30 Minuten — Befund bestätigt. Hinweis zur
  Provenienz: `before.json` wurde nach der Label-Korrektur des Probe-Skripts
  gegen den Pre-Fix-Commit `794453a6` (simSource.ts vor dem Fix) neu erzeugt;
  das Golden im Guard-Test stammt unverändert aus der ursprünglichen K1-Messung.
- **Nachher:** Elite-Kanten exakt `elitePackCount(minute)` (2/3/4) an den
  Minuten 4, 10 und 16; Minuten 22/28 haben Kante 0, weil der Pool der
  Bind-Quelle ab Minute 18 voll ist (`poolCappedAtMinute: 18`, Kapazität 1024):
  die Bind-Quelle führt keine Kampf-/Recycle-Simulation, Slots werden nie frei.
  Grenze ehrlich dokumentiert, kein Skinner-Setup.
- **Sonst-Zeiten:** Elite-Kante 0 an allen Nicht-Elite-Minuten
  (`nonEliteEdgesZero: true` in beiden JSONs).
- **enemyCount() unverändert** (#17965): Probe prüft je Minute
  `aliveSoA === enemyCount()` (`countConsistent: true` in beiden JSONs);
  Zusätzlich assertiert der Guard-Test `src.enemyCount() === alive` nach der
  Minute-4-Grenze.
- **Kein Verhaltens-Drift** (#17964, tests/render3d-simsource-elite.test.ts,
  Test 3): 30-min-Lebenden-Folge je Minute, uid/defIndex-Folge und Endpositionen
  (Tick 108000) sind bitgleich zur Vorher-Messung (Golden aus `before.json`).

## Abnahmekriterien — Erfüllung

- tsc rc=0, `npm test` grün, neuer Guard-Test grün (3/3) — siehe Karten-Notizen.
- **Elite-Kante belegt:** elitePack-Minuten erzeugen elite:true-Spawns in
  exakter Paketgröße (Minute 4/10/16 belegt; 22/28 pool-gekappt, siehe oben),
  sonst-Zeiten 0.
- Nicht-Elite-Spawnfolge bitgleich gegen Vorher (K3-Test 3).

## Offene Punkte

1. **PARK_M-Workaround NICHT zurückgebaut** (absichtlich): der Instanz-Puffer-
   Fix (`mesh.count = enemyCount` statt Kapazität, geparkte Slots) gehört in den
   Claim m11-render3d-atlas-humanoid-classes (billboards.ts); die scene-Abnahme
   wartet dort mit main.ts/billboards.ts/sprites.ts/props.ts. Diese Lane hat
   billboards.ts/sprites.ts/main.ts/bosses.ts NICHT angefasst (Disponent-Grenze).
2. **Bind-Quelle ohne Combat/Recycle:** Pool läuft ab Minute 18 voll; Elite-Minuten
   22/28 können deshalb keine Elite-Kante zeigen. Wenn die Rim-Light-Lane eine
   Elite-Sichtprüfung in späten Minuten braucht: Arena-Szenario mit kleiner
   Kapazität oder debugSpawn-Pfad (vgl. `debugSpawnBoss`) — eigener Bedarf, keine
   Anfrage dieser Lane.
3. **eliteChance für Normalspawns nicht übernommen:** die Bind-Quelle kennt keine
   Elites aus dem Normal-Budget (RNG-Strom-Konservierung). Falls das 3D-Proto
   irgendwann run-adäquate Elite-Streuung braucht, ist das eine eigene Karte mit
   RNG-Rebaseline (Vorher-Messung neu).
4. **Befund (Fremd-Datei, nur notiert):** `tests/render3d-fx-layer.test.ts`
   (heapUsed-Delta-Guard) ist unter voller Parallellast flaky — im ersten
   Full-Lauf dieser Lane Delta 5,81 MB > 4 MB-Grenze, Einzellauf 14/14 grün,
   zweiter Full-Lauf 3285/3285 grün. Kein Zusammenhang mit dieser Lane (Fix
   setzt nur ein Bool-Feld am Spawn, keine Allokation). Beleg-Logs:
   `~/tmp/m11-render3d-simsource-elite-test.log` / `-test2.log`.
