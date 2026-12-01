# Lane m11-render3d-hit-waffen-id — Waffen-Kennung im HIT-Event

**Ziel:** Die Sim liefert im `HIT`-Ereignis eine numerisch stabile Waffen-Kennung
mit; der Renderer wählt daraus das vorbereitete Einschlag-Tile + den Tint
(`FX_HIT_IMPACT_BY_WEAPON` / `FX_HIT_TINT_BY_WEAPON`, Lane
`m11-render3d-fx-hit-einschlag`, main `f79110ca7`). Unbekannt/fehlend → bitgleich
heute (Tile 60 `flail-einschlag`, `HIT_COLOR`). Kein Atlas-Umbau, kein Rebake.

Arbeitsstand vor dieser Lane: `SimEvent` = `kind/tick/index/x/y/aux`; die
Tile-/Tint-Tabellen in `src/render3d/fx.ts` sind toter Code, weil das Event
keine Waffe trägt.

---

## K0 VERIFY-FIRST — Belege (kein Probe-Bau)

### Producer-Zeile

- `src/scenes/Run.ts:351` (im `onHit`-Closure des Combat-Kontexts):
  `else this.simEvents.pushHit(this.simTick, enemy.uid, enemy.x, enemy.y, damage);`
  Der Closure-Kopf (`src/scenes/Run.ts:346`) hat `weaponId: string` bereits als
  Parameter: `onHit: (enemy, damage, weaponId, killed) => {…}`.
- `weaponId`-Quelle im Trefferpfad: `src/sim/systems-combat.ts:72`
  (`ProjectileStepParams.weaponId`, v1 `p.weaponId`) — der Wert kommt aus dem
  Projektil-/Direkttreffer-Pfad bis in `onHit`; die Sim hat die Waffe also zur Hand.

### Alle `pushHit`-Aufrufer (grep, Stand Branch-Basis)

| Ort | Art |
|---|---|
| `src/scenes/Run.ts:351` | **einziger Produzent** (v1-Kampf, Ring der Run-Szene) |
| `tests/sim-events.test.ts:50,300` | Vertragstests |
| `tests/render3d-fx-layer.test.ts` (71,87,97,180,192,208,211,216,228,271,306) | FX-Layer-Tests |
| `tests/render3d-fx-cap.test.ts` (62,140,156,157,219) | Cap-Tests |
| `tests/sim-feedback-adapter.test.ts` (53,73) | Adapter-Doppeltest |
| `scripts/m11-render3d-fx-probe.mjs:105`, `m11-fx-strichel-probe.mjs:287`, `m11-fx-cap-probe.mjs:148`, `m11-render3d-fxmain-probe.mjs:158`, `m11-fx-hit-einschlag-probe.mjs:377` | Probe-Skripte (pushen direkt in `__lf3d.fx.ring`) |
| `scripts/m11-sim-nan-quelle-probe.mjs:145` | nur String-Inventar (`"pushHit"`) |

### Bezieht der `?sim=bind`-Pfad HIT aus derselben Quelle?

**Nein — heute gar nicht.** Belege:

- `src/render3d/main.ts:1114-1118`: der FX-Ring der Bind-Quelle hängt an
  `SimEventsBridge`; Kommentar: „Die Brücke emittiert heute nur SPAWN/DEATH —
  HIT/CHEST/BOSS/LEVEL_UP entstehen erst mit den Sim-Systemen".
- `src/render3d/simEventsBridge.ts:149,158`: nur `pushSpawn`/`pushDeath`.
- `src/render3d/simSource.ts`: kein `pushHit` (grep leer) — die Bind-Sim
  (`hitEnemyDirect`, ~Z. 1486) pusht keine HIT-Events.
- `src/scenes/sim-event-adapter.ts:163`: der Run-Ring (mit den echten HITs aus
  `Run.ts:351`) geht in `SimFeedbackRenderer` → `onEnemyHit` spielt nur `"hit"`
  Audio (Z. 92); er erreicht die `FxLayer` des v2-Entry **nicht**.

**Folge für diese Lane:** Der Fix liefert Feld + Producer + Renderer-Auswahl;
der HIT-Zweig der `FxLayer` wird im echten Rendepfad weiterhin über
`__lf3d.fx.ring` (Debug-Hook, dieselbe Ring-Instanz, die `fx.update` drainiert)
belegt. Ein **Live-HIT-Produzent im `?sim=bind`-Pfad** (SimKampf →
`fxRing`) ist ein eigener Anschluss in `simSource.ts`/`simEventsBridge.ts` —
fremde Dateien, hier nur als offener Punkt notiert. Die Karten-Zusage dieser
Lane (Event trägt Waffe, Renderer wählt Tile/Tint, Default bitgleich) ist davon
unabhängig und wird per Ring-Push in der echten Instanz gemessen.

### Probe-Edit-Limit

K0 = 0 Probe-Edits (nur grep/read). Probe-Skript entsteht in K1.

---

## K1 VORHER — Canvas-Readback, 2 Waffen

Skript: `scripts/m11-hit-waffen-id-probe.mjs` (ein Skript für vorher UND nachher,
gleiche Gates). Beleg: `~/games/.evidence/m11-render3d-hit-waffen-id/vorher.json`
(+ Readback-PNGs `off-*`/`hit-*`/`both-vorher.png` daneben),
AD-Bild: `shots/abnahme/m11-hit-waffen-id-1280x720-vorher.png`.

Aufbau: `dist/render3d/index.html?sim=bind&probe=1&res=host&combat=0`, fester Seed
(90210) + 120 feste `stepTick()`-Schritte, Spieler steht (`combat=0`), HITs
werden über `__lf3d.fx.ring.pushHit(..., weaponId)` in DENSELBEN Ring gepusht,
den `FxLayer.update` drainiert; `spriteTile` aus `__lf3d.weaponVfx.quads()`
(kind 2), Pixel aus Canvas-Readback (`?probe=1`, kein Playwright-Screenshot).

| Waffe | Kennung | spriteTiles | erwartet (vorher) | hitPixels (2 Frames) | meanRGB ROI | G1/G2/G3 |
|---|---|---|---|---|---|---|
| flail | 2 | [60] | 60 | 3144 / 4692 | 111.0, 91.7, 47.0 | true/true/true |
| frost | 3 | [60] | 60 | 2393 / 2414 | 135.5, 110.9, 55.2 | true/true/true |

Gemeinschaftsbild (beide gleichzeitig): 4 HIT-Slots, `spriteTiles=[60,60,60,60]`,
0 JS-Fehler, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.
**Vorher-Urteil PASS** (Gate-Definition: beide Waffen dasselbe Default-Tile 60).

Anmerkung Messmethodik: die mittlere ROI-Farbe schwankt zwischen den Läufen
(Post-Exposure reagiert auf die additive Fläche, mehrere Treffer je Frame
überlappen) — **das Tile/der Slot ist die harte Zahl**, die Pixel dienen der
AD-Sicht. Gate für nachher: flail 60, frost 61, beide im Gemeinschaftsframe
verschieden.
