# Lane m11-render3d-sim-bind — Echte SimView als Quelle des HD-2D-Renderers

Lane-Ziel: Der HD-2D-Renderer (src/render3d, M11-proto-Sichtstand) läuft bisher auf
`src/render3d/mockSim.ts` (Mock-Seed 1337, Mock-Gegner). Diese Lane bindet die ECHTE
Sim-Kette (`src/sim/view.ts` SimView, `src/sim/clock.ts` 60 Hz, systems-movement/-waves
u. a.) als Quelle an — Startpunkt des eigentlichen M11-port.

## Karten

| # | Karte | Status |
|---|---|---|
| #16764 | K1 Vertrag klären + Lückenliste | done (ee5188b7) |
| #16765 | K2 createRenderer mit injizierbarer Quelle | done (6b17562a) |
| #16766 | K3 Echte Sim-Kette als Quelle | done (e6f37797) |
| #16767 | K4 tests/render3d-sim-bind.test.ts | done (6203a028) |
| #16768 | K5 Probe + Belege + Abschluss | doing |

## K2 — Quellen-Injektion (Commit 6b17562a)

- `mockSim.ts` neues Interface `SimSource` (`kind`/`label`/`view`/`advance`/`animTime`
  + optional `tickNow`) und Fabrik `createMockSource()` — der Mock bleibt Default-Fallback.
- `main.ts`: `boot()` → exportiertes `createRenderer(options: { simSource?: SimSource })`.
  Ohne Injektion: Mock-Fallback mit DEUTLICHEM Status-Flag — lf3d-status zeigt
  `sim MOCK (fallback) seed=1337`, `__lf3d.simSource = { kind, label, injected: false, … }`.
  Bei Injektion gehört der Spieler der Quelle (Sicht-Hooks walk/pose greifen nicht).
- Animationszeit läuft ab K2 über `source.animTime()` (Mock: Sim-Zeit; sim: tick-gebunden).

## K3 — Echte Sim-Kette als Quelle (Commit e6f37797)

Neu `src/render3d/simSource.ts` (three/phaser-frei, src/sim/** nur importiert):

- `SimBindSource`: SoA-Kern `EnemySoA`/`PlayerSoA`, echter `SimView` (view.ts) mit
  `beginFrame(tick, alpha, scrollX, scrollY, GAME_WIDTH, GAME_HEIGHT)` je Tick,
  `SimClock` 60 Hz (rAF-dt → feste Ticks), Wellen-Director wie die Sim allein
  (`waveForMinute` + `advanceSpawnBudget` + `pickEnemy`, Spezialwellen/Elite-Pakete
  am Minutenrand wie `simulateEnemyCoverage`), Bewegung op-für-op über
  `stepEnemyMovement`/`stepPlayerMovement` mit SpatialHash-Separation.
- Fixer Seed `SIM_BIND_SEED = 90210`; Spieler-Bot (deterministische Kreise,
  64 px/s) startet im Weltzentrum (64 m — render3d-Feld [0,96), Lücke 4).
- Lücken-Antworten: Meter via `pxToM` (1), simY→z (2), Spieler aus PlayerSoA (3),
  type→Atlas-Zeile nach def.radius (5), Interims-Frame aus Tick (6), Interims-facing
  aus Bewegungsrichtung (7), `enemyCount` dynamisch (8), Animzeit tick-gebunden (9),
  beginFrame (10), alive-Filter (11).
- Eingebauter Schalter (K5): `?sim=bind` in main.ts bindet `createSimBindSource()`.

## K4 — Test (Commit 6203a028)

`tests/render3d-sim-bind.test.ts`, 11 Tests grün (Gesamt: 283 Dateien / 3051):

- Quellen-Injektion: Mock- UND Sim-Quelle erfüllen `SimSource`; main.ts-Guard
  (Quell-Grep wie sim-render-guard) für `simSource?: SimSource` + Fallback-Flag.
- TAINT-Guard: simSource.ts importiert nie three/phaser/Szenen.
- Echte SimView-Bindung: tick/alpha/Anker (Spieler-zentriert), enemyCount ==
  Render-Sicht, Bewegung Richtung Spieler (Meter via pxToM).
- Determinismus bitgleich: `advance()` über SimClock (60×) vs. `stepTick()`-Kette —
  Gegnerzahl PRO TICK identisch + SoA (x/y/vx/vy/hp/type) bitgleich; unregelmäßige
  rAF-Scheiben (30/60/144 Hz + Spikes) ergeben denselben Verlauf; zwei Läufe mit
  gleichem Seed bitgleich; Minute-0-Spawnrate ~0,38/s im Korridor.

## K5 — Probe + Belege (dieser Commit)

`scripts/m11-render3d-simbind-probe.mjs` (dist-Ausgabe, Playwright headless,
`?sim=bind&probe=1`), Lauf unter `flock /home/ai/games/.lf-perf.lock`:

| Messwert | Wert |
|---|---|
| Dauer | 60 s Echtzeit (rAF-Zählfenster), 60,0 FPS |
| Frame-Zeit | Ø 16,67 ms, max ~20 ms |
| JS-Fehler | 0 (4 bekannte v2/props-*.glb-404s der Asset-Pipeline separat erfasst, propsGltf-Fallback sichtbar) |
| WebGL-Renderer-String | ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2) — iGPU, kein SwiftShader |
| Sim-Bindung | injected=true, kind=sim, „REAL (bound, seed=90210)“ |
| Sim-Konsistenz | Tick ≈ 60 Hz, Gegnerzahl = Wellenrate 0,38/s (Korridor OK), Spieler/Gegner bewegt |
| Render-Nachweis | Pixel-Diff am projizierten Gegner: MIT vs. OHNE Billboard-Layer, maxDiff 164 (Schwelle 12) — Gegner-Pixel direkt im Buffer belegt |

Belege: `~/games/.evidence/m11-render3d-sim-bind/` (probe.json, Abnahme-Shot,
mid-20s/mid-40s.png). Abnahme-Shot in git:
`shots/abnahme/m11-render3d-sim-bind-1280x720.png` (40 Gegner-Billboards um den
Spieler — Mock-Atlas-Sprites; Sprite-Qualität ist Claim der Billboard-Atlas-Lane).

## Review (Reviewer-FAIL 2026-11-29 → Fixes; Re-Review PASS)

Re-Review: **PASS** (K1/K2 als behoben bestätigt, 12/12 Bind-Tests, tsc rc=0,
billboards.ts unverändert, requests.md-Meldungen vorhanden). Nits aus dem
Re-Review:

1. Probe-Drift-Baseline (Pixel-Diff: withBb zweimal samplen, PASS erst ab
   `pixelMaxDiff > driftMax + 12`) — als Regression-Wächter wertvoll, aber
   Agent-Steuerung stoppte weitere Probe-Edits → **Folgepunkt** für die
   Billboard-Atlas-Lane (die eh den mesh.count-Fix übernimmt).
2. Alpha-Vertrag-Test NACHGETRAGEN (13. Test: advance(3 Ticks) → Carry nur am
   letzten Tick, stepTick(0) → alpha 0).
3. **Merge-Checkliste (zwingend):** Der Merge muss `~/tmp/m11-render3d-sim-bind/
   main-ts-review-fixes.patch` auf src/render3d/main.ts einspielen (oder hud-bind
   liefert die Hooks) — sonst zeigt die Statuszeile am gemergten Stand „1024
   enemies“ (Kapazität statt echte Zahl) und die Probe scheitert an fehlenden
   `__lf3d`-Hooks. Belege (probe.json, Abnahme-Shot) sind am Worktree MIT Patch
   entstanden. Zweitens: billboards.ts-Fix aus requests.md (Atlas-Lane).

**FAIL-Befund K1 (kritisch, bestätigt):** BillboardLayer friert die Instanz-
Kapazität zum Konstruktionszeitpunkt auf `sim.count` ein — mit `?sim=bind` startet
die Quelle bei 0 → Puffer/mesh.count = 0 → es wurden NIE Gegner gerendert (tris
konstant 29288 bei 7→40 Gegnern; die „Figuren“ in den ersten Shots waren Prozedural-
Prop-Fallbacks der fehlenden .glb). Der Abnahme-Shot hatte damit nicht das Geprüfte
gezeigt.

**Fixes (Commit nach Review):**
1. `simSource.ts` — Kapazitäts-Contract (Lücke 8 jetzt WIRKLICH umgesetzt): die
   Render-Sicht führt IMMER alle `ENEMY_SOA_CAPACITY`-Slots (`view.count` =
   Kapazität, schon im Konstruktor gespiegelt); ungenutzte/tote Slots sind geparkt
   (`PARK_M = -1000` m, unter Terrain-Horizont außerhalb des Frustums) — kein
   Geister-Render am Weltpunkt 0/0. Echte Gegnerzahl über `enemyCount()`; Status/
   `__lf3d` zeigen die echte Zahl.
2. `billboards.ts` ist vom Claim der Lane m11-render3d-billboard-atlas belegt →
   der saubere Fix (Instanz-Puffer in Kapazität + `mesh.count = enemyCount` im
   Update, spart ~1000 geclippte Instanzen) ist in `/home/ai/games/.dispatch/
   requests.md` gemeldet. Workaround liegt komplett in meinen Dateien.
3. Probe prüft jetzt GERENDETE Gegner (Befund K2): Pixel-Diff am projizierten
   on-screen-Gegner mit/ohne Billboard-Layer (`?probe=1`, preserveDrawingBuffer).
   Δtris taugt mit dem Kapazitäts-Design nicht (geparkte Slots werden mitgezeichnet
   aber geclippt — info.render zählt issuing).
4. Review-Nits: `mirrorRenderView` alive-Skip kompakt/parkt jetzt statt Geister-
   Slots; `beginFrame`-Alpha im advance()-Multi-Tick-Frame: nur der letzte Frame-
   Tick trägt den Carry-Rest, abgeschlossene Ticks alpha 0 (Vertrag „alpha =
   Fortschritt zum nächsten Tick“); Spieler-Params wiederverwendet (keine 60
   Allokationen/s); doppelte Type-Importe zusammengezogen; Test-Nit mToPx statt
   roher `*32`-Arithmetik; Probe schreibt `lowRes` in das JSON, totes enemy0-Feld
   entfernt.

**Re-Beleg nach Fix:** Probe-Lauf PASS (Tabelle oben), Abnahme-Shot zeigt die
gerenderte Horde; 12/12 Bind-Tests grün.

**Claim-Hinweis (Disponent):** `src/render3d/main.ts` wurde nach Lane-Start von
`m11-render3d-hud-bind` belegt — die main.ts-Anteile der Review-Fixes (Status/count
über `enemyCount()`, `__lf3d`-Hooks `enemyWorld/project/billboards` für den
Render-Nachweis) konnten NICHT committet werden. Patch:
`~/tmp/m11-render3d-sim-bind/main-ts-review-fixes.patch` (44 Zeilen), Bedarf in
`/home/ai/games/.dispatch/requests.md` gemeldet. Kritisch ist das NICHT: der
Kapazitäts-Fix liegt in simSource.ts (committet, 0328976c) — der Renderer rendert
die Horde auch mit dem HEAD-Stand von main.ts; die main.ts-Delta liefern nur das
korrekte Status-Flag (echte Gegnerzahl statt Kapazität) und die Probe-Hooks.
Bis der Merge-Job den Patch zulässt, gilt der Probe-PASS vom Worktree-Stand
(mit Patch, Belege probe.json + Abnahme-Shot).

## Offene Punkte / Folgebedarf

1. Spawn/Death-Sicht über SimEventRing (three-seitiger `GameRenderer`-Konsum, siehe
   K1-Bedarfsmeldung) — Horde wächst/schrumpft aktuell nur über Wellen, nicht über Combat.
2. Frame/facing werden renderer-seitig interims-adaptiert (Lücken 6/7), bis die
   Frame-Logik im Sim migriert (S2/S3-Plan).
3. `?sim=bind` ist Probe-/Port-Pfad; das Szenen-Schalten (?r=three) bleibt der
   Anbindungs-Karte nach m11-split/port-Handbuch vorbehalten.

## Lane-Abschluss

Alle 5 Karten (#16764–#16768) erledigt, je ein Commit (Präfix M6-m11-render3d-sim-bind),
build + 283 Testdateien / 3051 Tests grün, Probe PASS. `.lane-done` gesetzt.


---

## K1 — Vertrag: SimView (src/sim/view.ts) vs. mockSim-SimView (src/render3d/mockSim.ts)

### was der Renderer heute konsumiert (mockSim-SimView, §5.2-Form)

Nur-lesend, Welt-Einheit 1 = 1 Meter, SoA:

| Feld | Typ (mock) | Bedeutung im Renderer |
|---|---|---|
| `playerX/playerZ` | `number` (Meter) | Kamera-/Laternenanker |
| `playerDirX/playerDirZ` | `number` | Billboard-/Laternenrichtung |
| `count` | `number` (fest 300) | Slot-Zahl |
| `x/z`, `vx/vz` | `Float32Array` (Meter) | Position/Tempo |
| `type` | `Uint8Array` 0..2 | Atlas-Zeile (3 Mock-Typen) |
| `frame` | `Uint8Array` 0..3 | Atlas-Spalte |
| `facing` | `Uint8Array` 0..7 | 8 Richtungen (4..7 gespiegelt) |
| `time` | `number` (Sekunden) | Animationszeit |

### was die echte Kette liefert (src/sim/view.ts + state.ts + clock.ts)

- `SimView` (view.ts): `enemies: EnemyCoreArrays = Pick<EnemySoA, capacity|x|y|vx|vy|hp|type|frame|facing|flags|count>`,
  `tick`, `alpha`, `beginFrame(tick, alpha, scrollX, scrollY, camW, camH)`,
  `view` (Sim-Anker, logischer Screen), `enemyCount`, `enemyVisible(i, margin)`.
- Einheiten: **v1-Pixel** (Float64Array; Meter nur via `src/sim/units.ts` pxToM/mToPx).
- Spieler: **kein Feld in SimView** — `PlayerSoA` (state.ts) ist ein eigener Spiegel
  (`mx()/my()`), v1 führt keine Spieler-Velocity (vx/vy bleiben 0).
- `frame` ist S1 noch **nicht befüllt** (`ENEMY_FRAME_NONE = -1`), `facing` bleibt 0 —
  „keine erfundenen Werte“ (state.ts, setFrom).
- Takt: `SimClock` 60 Hz, Akkumulator + `alpha`; laut Header bewusst NICHT live
  gedrahtet (v1 läuft mit SIM_MAX_STEP 1/20 in Run.ts) — Verdrahtung hier ist der
  Renderer-Pfad, nicht die v1-Logik.
- Events (Spawn/Tod/HIT) laufen NICHT über SimView, sondern über den SimEventRing
  (src/sim/events.ts → sim-event-adapter.ts).

### Lückenliste (nummeriert; jede Lücke bekommt eine Adapter-Antwort in K2/K3)

1. **Einheiten:** Mock Meter (Float32), echte Sim v1-Pixel (Float64). → Konversion
   ausschließlich über `pxToM` (units.ts) im Adapter; Float64→Float32 nur in der
   Render-Sicht (Instanz-Attribute sind eh Float32).
2. **Achsen:** Mock (x, z) auf der Ebene; echte Sim (x, y) in v1-Pixeln. → Mapping
   simX → Welt-x, simY → Welt-z (Meter). Kamera im Renderer schaut von -z; Prüfpunkt
   in K3 (Gegner müssen VOR dem Spieler erscheinen, nicht hinter der Kamera).
3. **Spieler fehlt in SimView:** Mock hat playerX/playerZ/playerDir. → Adapter
   kombiniert SimView + PlayerSoA (mx()/my()) zu einer Renderer-Quelle; Richtung wird
   renderer-seitig aus der Spielerbewegung abgeleitet (Sim liefert sie nicht —
   bewusst nicht erfinden, Fallback = +z).
4. **Welt-Ausdehnung:** v1-Welt = WORLD_SIZE 4096 px = 128 m; Sim-Grenze =
   [10, 4086] px (WORLD_CLAMP_MIN_PX/WORLD_CLAMP_MAX_PX, systems-movement.ts).
   Seit m11-render3d-kartenrand-kulisse ist das Renderfeld 128 m = Sim-Fläche
   (Alt-Stand „[0, 96) m" ist überholt); Spawns und Boss-Bewegung der Bind-
   Quelle klemmen an derselben SSOT-Grenze (m11-render3d-simsource-clamp-spawns,
   clampSpawnPoint/clampWorld) — kein zweites Feld, kein zweiter Margin.
5. **type-Mapping:** Mock 0..2 (Atlas-Zeile), echte Sim Def-Index (-1 = ohne Mapping,
   30 v1-Typen). → Adapter mappt Def-Index deterministisch auf die 3 Atlas-Zeilen
   (Größe/Klassenheuristik, Tabelle im Code); -1 → Zeile 0.
6. **frame:** echte Sim liefert ENEMY_FRAME_NONE (-1) bis die Frame-Logik migriert
   (S2/S3). → Adapter leitet den Frame deterministisch aus dem **Tick** ab
   (Lauf-Zyklus aus Tick + Position), -1 darf nicht als Index landen. Dokumentiert
   als render-seitige Interimslösung, kein erfundener Sim-Zustand.
7. **facing:** echte Sim liefert 0 (Mirror fehlt noch). → Adapter leitet 8-Richtungen
   aus (vx, vy) bzw. Bewegungsrichtung ab (wie advanceMockSim es vorrechnet).
8. **count:** Mock fest 300; echte `enemyCount = min(count, capacity)` dynamisch je
   Stage-Durchlauf. → BillboardLayer bekommt `enemyCount` statt fester Zahl; Instanz-
   Kapazität = SoA-Kapazität (1024), ungenutzte Slots auf Scale 0.
9. **tick/alpha statt time:** Mock akkumuliert Wanduhr-Sekunden. → Renderer-Anim-Zeit
   = `tick / SIM_TICK_HZ + alpha * SIM_TICK_STEP` (Takt-gebunden, deterministisch);
   SimClock (60 Hz) steuert, wie viele Ticks pro rAF-Frame gespielt werden.
10. **beginFrame/Anker:** Mock kennt keinen Anker. → Adapter ruft je Tick
    `beginFrame(tick, alpha, scrollX, scrollY, GAME_WIDTH, GAME_HEIGHT)` mit dem aus
    der Spielerposition abgeleiteten Anker (mToPx) — die echte SimView-Vertragsform
    wird verbindlich durchlaufen (auch im Test).
11. **hp/flags/von Tod betroffene Sichtbarkeit:** Mock-Gegner sterben nie; echte Sim
    kennt ENEMY_FLAGS.alive. → Adapter rendert nur Slots mit alive-Bit; Tode kommen
    später über den SimEventRing (Out of Scope hier, Bedarfsmeldung siehe unten).
12. **Status-Flag:** lf3d-status/`__lf3d` muss deklarieren, welche Quelle lebt
    (`sim MOCK (fallback)` vs. `sim REAL bound seed=…`) — K2.

### Bedarfsmeldung (nur gelesen, keine Änderung)

- `src/scenes/sim-event-adapter.ts`: Der `SimEventAdapter`/Ring dreht Spawn/Death/HIT/
  CHEST/BOSS/LEVEL_UP in einen `GameRenderer`. Für die Renderer-Anbindung (K3+) wäre
  ein **three-seitiger Konsum der Spawn/DEATH-Ereignisse** (horde wächst/schrumpft
  aus echten Events statt Polling) der nächste Schritt — die Adapterform
  (`GameRenderer`-Interface, phaser-frei) passt dazu unverändert; Bedarf: eine
  three-seitige `GameRenderer`-Implementierung in src/render3d (keine Änderung an
  sim-event-adapter.ts nötig).
- `src/sim/view.ts`: Vertrag passt wie dokumentiert; keine Änderung nötig. Lücken
  3/6/7 entstehen bewusst im Sim (keine erfundenen Werte) und werden renderer-seitig
  adaptiert.

### Area-Vermerk (Disponent)

Neue Datei `src/render3d/simSource.ts` (K3) liegt im Lane-Bereich src/render3d;
sie importiert src/sim/* (nur lesen) und three nicht. Keine fremde Datei geschrieben.
