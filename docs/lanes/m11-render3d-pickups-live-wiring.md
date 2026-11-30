# Lane m11-render3d-pickups-live-wiring

Ziel: Der PickupsLayer (src/render3d/pickups.ts, gemergt 87a6c71f) renderte bisher nur im
Probe-Entry (grep main.ts = 0 Treffer für PickupsLayer/__lf3dPickups). Diese Lane bindet den
Layer an den Live-Frame — Gem-Glint/XP-Sparkle kommt im echten Spiel an (Offener Punkt 1 der
Lane-Doku m11-render3d-gem-glint-optik; AD-Bilanz-Fund „weiße/amber Strichel“-Quellanalyse,
requests.md 2026-11-30T14:0xZ).

## K1 Recon (Karte #26059)

**PickupsLayer-API (src/render3d/pickups.ts):**
- `new PickupsLayer(scene, opts?)` — opts: `seed` (Default PICKUP_BIND_SEED 0x67e11),
  `texture` (Node-Test injiziert neutrale Textur), `heightAt` (Default heightNearest).
  Konstruktor setzt den Probe-/Verify-Hook `window.__lf3dPickups = { mesh, layer }`
  (typeof-window-Guard) — der Hook kommt also automatisch mit der Verdrahtung, gleiche
  Konvention wie die __lf3d-Beleg-Hooks (Konsolen-Beleg über Probe, K4).
- `drainEvents(ring: PickupEventSource)` — DEATH → Gem-Drops (aux===1 → Elite), CHEST/BOSS →
  Herz; strukturell erfüllt von `SimEventRing` (src/sim/events.ts). NUR LESEN.
- `stepSim(dt, playerXM, playerZM)` — Herz-Alter/Sog + echter `GemDirectorSoA.step`
  (Spielerposition Meter → v1-Pixel, PLAYER_BASE_PICKUP_RADIUS).
- `render(lantern: THREE.Vector3, time)` — Mirror in EIN InstancedMesh, mesh.count = aktiv.
- Rezept-Muss (Erhalt): Sparkle GENAU 1 px (`P(8, 5, sparkle)`), candleWhite, ~30 % Duty
  (`step(0.94, c.r)·step(0.8, c.b)`, Blink `step(0.7, fract(uTime*1.5 + …))`), Shader-Duty
  unangetastet. pickups.ts wird von dieser Lane NICHT geändert.

**Bind-Muster der Geschwister-Layer (src/render3d/main.ts):**
- fxRing-Muster (Zeile ~778): `const fxRing = new SimEventRing(); const fxProducer =
  bindSource?.simView ? new SimEventsBridge(bindSource.simView.enemies, fxRing) : null;
  fxProducer?.markBaseline();` — im Frame-Loop `fxProducer.observeTick(source.tickNow() ?? 0)`
  NACH dem Sim-Schritt, Drain im Consumer (fx.update).
- Zwei Brücken auf derselben SoA-Sicht sind vertraglich ok: jede Brücke hält eigene
  Delta-Snapshots (prevActive/prevX/prevY/prevElite, Vorallokation, simEventsBridge.ts);
  ein Ring pro Consumer (drain leert) → PickupsLayer bekommt einen EIGENEN Ring + eigene
  Brücke, damit sich FxLayer und PickupsLayer keine DEATH-Ereignisse abjagen.
- Spielerposition in Metern: `pxToM(sim.playerX), pxToM(sim.playerZ)` (Muster
  powerupsLayer.render); Laterne: `lights.lantern.position` (dieselbe Warm-Quelle wie
  Gegner/Held); Zeit: `tSec = source.animTime()`.
- Mock-Pfad (bindSource null): keine Brücke → Ring bleibt leer → mesh.count 0 → kein Draw
  (Praxis mocksim-Gate, wie Boss-Layer ohne Bindung).

**Kein Edit** (K1-Regel): Recon nur, Code-Änderung in K2.
