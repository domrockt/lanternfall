# Lane m11-render3d-sim-bind — Echte SimView als Quelle des HD-2D-Renderers

Lane-Ziel: Der HD-2D-Renderer (src/render3d, M11-proto-Sichtstand) läuft bisher auf
`src/render3d/mockSim.ts` (Mock-Seed 1337, Mock-Gegner). Diese Lane bindet die ECHTE
Sim-Kette (`src/sim/view.ts` SimView, `src/sim/clock.ts` 60 Hz, systems-movement/-waves
u. a.) als Quelle an — Startpunkt des eigentlichen M11-port.

## Karten

| # | Karte | Status |
|---|---|---|
| #16764 | K1 Vertrag klären + Lückenliste | doing |
| #16765 | K2 createRenderer mit injizierbarer Quelle | todo |
| #16766 | K3 Echte Sim-Kette als Quelle | todo |
| #16767 | K4 tests/render3d-sim-bind.test.ts | todo |
| #16768 | K5 Probe + Belege + Abschluss | todo |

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
4. **Welt-Ausdehnung:** v1-Welt = WORLD_SIZE 4096 px = 128 m; render3d-Weltfeld
   (worldfield.ts) = [0, 96) m. → Sim-Spieler startet im Weltzentrum
   (WORLD_SIZE/2 = 2048 px = 64 m), Rand-Clamp der Sim hält die Horde im 96-m-Feld
   um den Anker; kein Weltfeld-Umbau.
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
