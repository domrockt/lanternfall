# Lane m11-render3d-hit-live-bind — SimKampf → HIT im FX-Ring

**Ziel:** Das in `docs/lanes/m11-render3d-hit-waffen-id.md` („Offene Punkte",
Punkt 1) belegte Funktionsloch schließen: der `?sim=bind`-Pfad emittiert
**keine HIT-Events**, dadurch ist der gemergte Waffen-Tile-/Tint-Pfad
(`9c0097fab`, `src/render3d/fx.ts` HIT-Zweig) im echten v2-Entry unsichtbar.
Diese Lane verbindet SimKampf → FX-Ring, **ohne Sim-Logik, Event-Vertrag
(`src/sim/events.ts`) oder `main.ts` zu ändern**.

Karten: #33242 (K0), #33243 (K1), #33244 (K2), #33245 (K3), #33246 (K4),
#33247 (K5).
Claim-Grenze: `src/render3d/simSource.ts`, `src/render3d/simEventsBridge.ts`,
`tests/render3d-hit-live-bind.test.ts`, `scripts/m11-hit-live-bind-probe.mjs`,
diese Doku. `src/render3d/main.ts` ist TABU, `src/sim/**` ebenso.

---

## K0 VERIFY-FIRST — Ist-Belege (kein Probe-Edit)

### 1. main.ts: FX-Ring hängt an `SimEventsBridge`, Drain in `FxLayer.update`

| Stelle | Beleg |
|---|---|
| `src/render3d/main.ts:1057` | `const fxRing = new SimEventRing();` — der Ring, den `__lf3d.fx.ring` zeigt (`main.ts:1980-1981`) |
| `src/render3d/main.ts:1105-1108` | `const fxProducer = bindSource?.simView ? new SimEventsBridge(bindSource.simView.enemies, fxRing) : null;` + `fxProducer?.markBaseline();` |
| `src/render3d/main.ts:1388` | `if (fxProducer) fxProducer.observeTick(source.tickNow?.() ?? 0);` — **einzige** Produzenten-Zeile je Frame |
| `src/render3d/main.ts:1512` | `fx.update(dt, camera);` → `src/render3d/fx.ts:1488` `this.ring.drain(this);` (EIN Drain je Frame) |

### 2. `simEventsBridge.ts` emittiert nur SPAWN/DEATH

- `src/render3d/simEventsBridge.ts:149` `ring.pushSpawn(tick, i, x[i], y[i], elite);`
- `src/render3d/simEventsBridge.ts:158` `ring.pushDeath(tick, i, prevX[i], prevY[i], prevElite[i] === 1);`
- Kein `pushHit` in der Datei (grep leer). Der Detektor liest je Tick nur
  `active`-Flags/Positionen der SoA — Schaden/Waffe sieht er nicht.

### 3. `simSource.ts` hat keinen `pushHit`

- grep `pushHit` in `src/render3d/simSource.ts`: **0 Treffer**.
- Eigener Quellen-Ring `events` (`simSource.ts:511`) trägt nur LEVEL_UP
  (`simSource.ts:1661`) und CHEST (`simSource.ts:1746`) und wird in main.ts
  ausschließlich in den Levelup-Panel-Feed gedraint (nicht in `fxRing`).

### 4. `sim-event-adapter.ts` spielt nur Audio

- `src/services`… genauer `src/scenes/sim-event-adapter.ts:92`:
  `onEnemyHit(_event) { this.host.playSound("hit"); }` — kein FX-, kein
  Tile-Konsum. Der Run-Ring (mit echten HITs aus `src/scenes/Run.ts:351`)
  erreicht die `FxLayer` des v2-Entry nicht.

### 5. Welche Waffe liegt im SimKampf-Trefferpfad vor?

- `src/render3d/simSource.ts:255` — `BindProjectile.weaponId: string` (v1-Id).
- `src/render3d/simSource.ts:1445/1455` — Direkt-Pfad ruft
  `this.hitEnemyDirect(e, w)` mit `BindWeapon w`; `w.weaponId` (`simSource.ts:229`)
  ist die Basis-Waffen-Id.
- Analogon zur v1-Referenz `src/sim/systems-combat.ts:72`
  (`ProjectileStepParams.weaponId`) → `src/scenes/Run.ts:346` `onHit(..., weaponId, …)`
  → `Run.ts:351` `pushHit(..., simWeaponIdOf(weaponId))`.

### 6. `SIM_WEAPON_ID_BY_ID` / `simWeaponIdOf` importierbar?

- `src/sim/events.ts:81-100` `SIM_WEAPON_ID` + `SIM_WEAPON_ID_BY_ID`,
  `src/sim/events.ts:107-110` `simWeaponIdOf(weaponId: string | null | undefined)`
  → beide `export`. `src/sim/events.ts` wird **nur gelesen**, nicht geändert
  (Vertrag der Vorlane `m11-render3d-hit-waffen-id`).
- Konsument existiert bereits: `src/render3d/fx.ts:518-532` mappt die
  numerische Kennung auf Einschlag-Tile und Tint (flail 60, frost 61).

### 7. Anschluss-Entscheidung (K2-Vorwegnahme, Beleg)

Die HIT-Produktion muss im **Render-/Bridge-Anschluss** liegen, nicht in
`src/sim/**` (Verbot) und nicht in `main.ts` (Claim
`m11-render3d-levelup-wahl-echt` + `m11-render3d-entry-spielerinput`, TABU).
Damit bleiben nur `simSource.ts` (Trefferstellen kennen Waffe + Schaden) und
`simEventsBridge.ts` (hält den `fxRing` der Quelle). K2 löst das über einen
registrierbaren HIT-Sink an der SoA-Sicht (Details in K2).

---

## K1 VORHER — Probe, HIT-Count 0

Skript: `scripts/m11-hit-live-bind-probe.mjs` (ein Skript für vorher UND
nachher, Gates VOR der Messung im Kopf fixiert). Beleg:
`~/games/.evidence/m11-render3d-hit-live-bind/vorher.json` + PNGs daneben
(`off-a-vorher.png`, `near-hit-vorher.png`), AD-Bild-Kandidat
`shots/abnahme/m11-hit-live-bind-1280x720-vorher.png`.

Aufbau: `dist/render3d/index.html?sim=bind&probe=1&res=host` (Spielermodus,
echter SimKampf, Startwaffe Kael = flail), Seed 90210, feste virtuelle Uhr über
`__lf3dSimBind.source.stepTick()`: 600 Ticks Vorlauf (30 s, Wellen am Spieler),
dann **180 feste Ticks in EINEM Evaluate** (während der Schleife läuft kein
rAF-Frame → der Ring sammelt das ganze Fenster) und direkt danach
`__lf3d.fx.ring.count` + `peek(i)` (kind/weaponId/aux).

Messung VORHER (`rc=0`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)`):

| Größe | Wert |
|---|---|
| pre (tick / enemies / ringPushed) | 788 / 3 / 3 |
| Messfenster 180 Ticks: `ring.count` | **0** |
| HIT-Count | **0** (kinds `{}`) |
| Waffen-Ids im Fenster | `{}` |
| HIT-Quads (`weaponVfx.quads()` kind 2) | 0, Tiles `[]` |
| Zwei-Waffen-Frame (flail+frost im Build) | **0 HITs**, Tiles `[]` |
| Naht-Kampf (12 toads, 1,6 m) | **0 HITs** |
| Sim-Digest (SoA nach Fenster) | `1bd7ca1e` |
| jsErrors | 0 |

Das ist der belegte Funktionsloch-Zustand: der echte SimKampf läuft (Gegner
werden getötet — deshalb nur 3 lebende), aber **kein einziges HIT-Ereignis**
erreicht den FX-Ring. Der gemergte Tile-/Tint-Pfad (fx.ts HIT-Zweig) ist im
echten Entry unsichtbar.

Probe-Edits bis hierher: 1 (Erstfassung bereinigt, ein Lauf) — Limit 2.

## K2 Fix (offen)

## K3 Tests (offen)

## K4 NACHHER (offen)

## K5 Abschluss (offen)
