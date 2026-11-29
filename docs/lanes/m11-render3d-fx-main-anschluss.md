# Lane m11-render3d-fx-main-anschluss — FxLayer am Game-Entry verdrahten

Stand: 2026-11-29 (Lane abgeschlossen)

## Ziel

Anschluss-Karte der Lane m11-render3d-fx-layer (deren Doku,
docs/lanes/m11-render3d-fx-layer.md, Abschnitt „Anschluss-Punkt“, definiert
diese Karte): `src/render3d/main.ts` importiert und instantiiert die
FxLayer, hängt sie an die SimEventRing-Quelle der Sim-Bindung (Produzent
SimEventsBridge, c9983fbb) und ersetzt den dokumentierten
LEVEL_UP-Ursprung-Fallback durch den echten Spieler-Anker. fx.ts wurde NICHT
angefasst (Vertrag unverändert).

## Karten

| Karte | Inhalt | Ergebnis |
|---|---|---|
| #17743 K1 | FxLayer-Import + Boot + Dispose-Pfad | Commit 66ec10a6 |
| #17744 K2 | Ring-Quelle: SimEventsBridge an der Bind-Quelle | Commit 68d2c83a |
| #17745 K3 | levelUpAnchor je Frame auf dem Spieler | Commit ab28f89d |
| #17746 K4 | Probe über den echten Game-Entry + Belege | Commit c4495c90 |
| #17747 K5 | Anschluss-Wächter + Doku + .lane-done | Commit siehe git log |

## Verdrahtung (main.ts)

1. **K1 Boot:** `const fxRing = new SimEventRing(); const fx = new FxLayer(scene, fxRing, { levelUpAnchor });`
   direkt nach der BillboardLayer-Konstruktion. `fx.update(dt, camera)` läuft
   im Frame-Loop nach der Kamera, VOR `world.update` (Kamera-Uniforms stimmen
   — Anschluss-Punkt der fx-layer-Doku Punkt 3). Dispose-Pfad `disposeFx()`
   (Gruppe aus der Szene, Geo/Material disposen — Muster fx.ts-Kommentar),
   exponiert als `__lf3d.fx.dispose`.
2. **K2 Ring-Quelle:** bei gebundener Sim (`?sim=bind`) hängt
   `new SimEventsBridge(bindSource.simView.enemies, fxRing)` an der SoA-Sicht
   der Quelle (`markBaseline()` gegen Spawn-Unterhaltung beim Anschluss);
   je Frame NACH dem Sim-Schritt `fxProducer.observeTick(source.tickNow())`,
   der Drain geschieht in `fx.update` (EIN drain je Frame, Vertrag
   src/sim/events.ts). Ohne Bindung (Mock-Fallback) bleibt der Ring leer
   (FxLayer unsichtbar, 0 Draw-Calls).
3. **K3 Anker:** `levelUpAnchor` = veränderliches `{x,z}`, je Frame auf
   `sim.playerX/playerZ` gehalten — der dokumentierte Fallback „Ring am
   Ursprung“ (offene Punkte der fx-layer-Doku) ist damit ersetzt.

## Messwerte (K4, scripts/m11-render3d-fxmain-probe.mjs)

Belege: `~/games/.evidence/m11-render3d-fx-main-anschluss/`
(fxmain-probe.json + fxmain-game-entry-peak.png / -late.png); Abnahme-Shot
in git: `shots/abnahme/m11-render3d-fx-main-game-entry.png`.
Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
gültig (kein SwiftShader). Entry: dist/render3d/index.html?sim=bind&probe=1
&res=host — der ECHTE Game-Entry (main.ts), nicht der Probe-Harness der
fx-layer-Lane. Szenario an den Vertragsrand gepusht (`__lf3d.fx.ring`):
10 HIT + CHEST + BOSS + LEVEL_UP um den Spieler.

| Tor (Budget §10) | Vorher (leerer Ring) | Nachher (Peak) | Urteil |
|---|---|---|---|
| Draw-Calls fx-Delta | 18 | +2 (20) | PASS (≤ 2) |
| fx-JS je Frame | ~0.03 ms avg | max 0.3 ms | PASS (< 0.5 ms) |
| Effektarten lebendig | 0 | 4 (HIT/CHEST/BOSS/LEVEL_UP) | PASS (≥ 2) |
| JS-Fehler | — | 0 | PASS |

Sichtprüfung Shots (3x vergrößert): HIT-Funken, CHEST-Glow, karmesiner
BOSS-Ring und warmer LEVEL_UP-Ring am Spieler-Anker sind über dem echten
v2-Moor-Terrain klar trennbar — damit ist auch der Vorbehalt der
fx-layer-Abnahme (Trennbarkeit über dem echten Terrain statt Probe-Boden)
erledigt. Der late-Shot (~0.45 s) zeigt den expandierten Boss-Ring
(4 m) und den Level-Up-Ring am Spieler.

## Tests (K5)

`npx vitest run tests/render3d-fx-layer.test.ts` — 19/19 grün (14
bestehende + 5 Anschluss-Wächter im Raw-Source-Muster der Sim-Bind-Tests:
Import/Instanziierung, Bridge-Verdrahtung inkl. observeTick-nach-Schritt,
Anker-Frame-Update, Dispose-Pfad, `__lf3d.fx.ring`-Vertragsrand).
Full-Suite `npm test`: 3226/3226 grün. `npm run build` rc=0, `npx tsc
--noEmit` rc=0.

## Code-Review (reviewer)

**PASS** (2026-11-29, Diff 7c2e1368..HEAD): fx.ts diff-leer; Drain-Vertrag
eingehalten (einziger Konsument `fx.update`, Push nur in `observeTick` vor
dem Drain, Probe pusht zwischen Frames); Import-Guard ok; dispose-Sicherheit
(fx.group = exakt 2 Meshes) belegt; tsc rc=0. Befunde:
1. [sollte, VORHANDEN, nicht von dieser Lane] Heap-Test in
   tests/render3d-fx-layer.test.ts (bereits in 7c2e1368) flaked in EINEM
   Full-File-Lauf (GC-Rauschen, delta 5.5 MB > 4 MB-Toleranz), 3/3 isoliert
   grün — an Lead gemeldet, in Stolperfallen notiert.
2. [nit, dokumentiert] Batched-Tick-Interim: Spawn+Tod desselben Slots in
   einem Frame liefern kein Ereignis (Kommentar main.ts).
3. [nit] Mock-Quelle ohne `tickNow` stapelt Events auf Tick 0 — kosmetisch.
4. [nit, akzeptiert] Wächter per Raw-Source-Matching, im Testkommentar
   begründet (Muster render3d-sim-bind.test.ts).

## Grenzen / Interim (ehrlich berichtet)

- **Die SimEventsBridge emittiert heute nur SPAWN/DEATH** (Delta-Detektor
  über die SoA-Sicht; simEventsBridge.ts-Vertrag). HIT/CHEST/BOSS/LEVEL_UP
  entstehen in den Sim-Systemen (Kampf/Boss/Level), die in der Bind-Quelle
  (Bot ohne Kampf) noch nicht laufen. Der Anschluss ist trotzdem vollständig:
  diese Ereignisse fließen durch DENSELBEN Ring in denselben Frame-Loop,
  sobald ihre Produzenten pusht — K4 belegt sie über den Vertragsrand
  (`__lf3d.fx.ring`) im echten Rendepfad. Kein fx.ts-Änderungsbedarf.
- `observeTick` wird je FRAME (nach `advance()`) aufgerufen, nicht je Tick —
  advance() spielt mehrere Ticks je Frame, das Delta wird also gebatcht
  (Tick-Stempel bleibt der Sim-Tick). Ein pro-Tick-Callback in SimBindSource
  gehört in den Claim der simSource-Lane (m11-render3d-boss-sim-bind), nicht
  in diese Karte.
- Probe-Shot nutzt `?res=host` (dokumentierte Host-Aufnahme-Stufe).
