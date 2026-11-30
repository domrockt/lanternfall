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

## K2 Verdrahtung (Karte #26060, Commit e67c0fdb)

src/render3d/main.ts (EINZIGE geänderte Quelldatei — pickups.ts/Rezepte unberührt):
- Import `PickupsLayer` + Boot im Spiel-Entry: `const pickups = new PickupsLayer(scene)`
  (nach fxProducer-Block), Layer-Name `pickups` (Attributions-Konvention).
- **Eigener Ring + eigene Brücke** (Muster fxRing): `pickupsRing = new SimEventRing()`,
  `pickupsProducer = bindSource?.simView ? new SimEventsBridge(bindSource.simView.enemies,
  pickupsRing) : null; pickupsProducer?.markBaseline()`. Begründung: zwei Brücken auf
  derselben SoA-Sicht halten je eigene Delta-Snapshots (simEventsBridge.ts-Vertrag);
  ein Ring pro Consumer (drain leert) — FxLayer und PickupsLayer jagen sich keine
  DEATH-Ereignisse weg. Mock-Pfad (bindSource null): keine Brücke → Ring leer →
  mesh.count 0 → kein Draw (mocksim-Gate).
- Frame-Loop: `pickupsProducer.observeTick(source.tickNow() ?? 0)` NACH dem Sim-Schritt
  (direkt nach fxProducer), dann `drainEvents(pickupsRing)` → `stepSim(dt, pxToM(playerX),
  pxToM(playerZ))` → `render(lights.lantern.position, tSec)` — genau der Layer-Vertrag,
  EIN drain je Frame (Push passiert nur in observeTick, nie während des Drains).
- `__lf3dPickups` wird vom Layer-Konstruktor gesetzt ({ mesh, layer }) — gleiche
  Konvention wie die übrigen __lf3d-Beleg-Hooks, kein separater Hook nötig.
- CHEST/BOSS (Herzen) fließen wie beim fx-Ring als Interim erst mit deren Produzenten
  (die Brücke emittiert heute SPAWN/DEATH — dokumentiert, kein Claim auf src/sim).

## K3 Tests (Karte #26061, Commit d2b47197)

tests/render3d-pickups-wiring.test.ts — 6 Tests:
- Source-Pins: Live-Entry-Konstruktion, eigener Ring/Brücke (nicht der fx-Ring),
  Frame-Pfad-Reihenfolge observeTick → drainEvents → stepSim → render, DoubleSide-Fix.
- Funktionaler Frame-Zyklus: DEATH aus dem Ring → Drop (mesh.count 1) → Sammlung am
  Spieler → Park-Slots (count 0, keine Leichen); ohne Ereignisse No-Op.
- Rezept-Muss: pickups.ts unverändert (`P(8, 5, sparkle)` 1 px, ~30 %-Duty-Schwelle).
- Hook: Konstruktor exponiert `__lf3dPickups { mesh, layer }` (window-Stub im Node-Test).

## K4 Live-Probe (Karte #26062, Commit 66106a05)

**Root-Cause-Fix (DoubleSide):** Der Layer war K2-fach korrekt verdrahtet, aber im
Live-Frame unsichtbar — Diagnose (Draw-Call-Vergleich +6 tris bei 0 Pixel, konstanter
Fragment-Shader, ?post=0, NDC-Test): die Instanz-Quads stehen via Rezept auf +Z
(q = Identität in pickups.render), die Spiel-/Sight-Kameras blicken von Süden nach
Norden (eye z = sz − cos(tilt)·dist) → FrontSide-Culling entfernte ALLE Fragmente. Im
Probe-Entry waren die Gems sichtbar, weil dessen Kamera von Norden (z = +9,5) blickt.
Fix in main.ts: `(pickups.mesh.material as THREE.ShaderMaterial).side = THREE.DoubleSide`
— Rezept-Atlas/1-px-Sparkle unberührt (Spiegelung erhält die Pixelzahl; Oktahedron
links-rechts-symmetrisch).

**Probe (scripts/m11-pickups-wiring-probe.mjs, Belege ~/games/.evidence/
m11-render3d-pickups-live-wiring/):**
- Wiring: `__lf3dPickups.defined = true`, mesh.name „pickups", DEATH-Feed → gems ≥ 1.
- Gems im ECHTEN Game-Frame SICHTBAR: zwei goldene Elite-Oktaheder + roter Gem neben
  dem Held (shots/abnahme/m11-pickups-live-wiring-game.png + -game-zoom.png, 4× nearest).
- 0 JS-Fehler; Renderer „ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))" — iGPU-Pflicht
  erfüllt (kein SwiftShader).
- Inszenierung: der echte Spieler läuft bei sim=bind kontinuierlich, deshalb werden die
  Gems je Sample an fixe Offsets vor dem Held re-verankert (director.gems = Layer-SSOT,
  reines Debug-Staging wie bosses.spawn; die Ebene läuft unverändert über den Frame-Loop).

**Offener Punkt (Sparkle-Tor der Probe):** Der rezeptkonforme 1-px-Sparkle ist
maschinell nicht EINDEUTIG vom Szenen-Weiß trennbar. Befund: im West-Band blinken
kühl-weiße 3–5-px-Cluster an den re-verankerten Gem-Positionen (nachher-0..3: z. B.
(504,197)/(539,201)/(579,203)/(618,209), danach aus — Blink-Duty), ABER die Baseline
ohne Gems enthält ebenfalls kühle Weiß-Glints (Laterne/Kerzen, 31–37 px) und der warme
Lantern-Tint drückt candleWhite auf hellgelb-weiß (berechnete Renderfarbe (255,255,188)
bei Laterne-Nähe; gemessen ist Blau überall < 168) — ein reines Farbtor (TOL 56 gegen
candleWhite) ist in der Laterne-Umgebung weder True-Positive- noch False-Positive-frei.
20 Samples × 120 ms ergaben 0 Tor-Treffer. pickups.ts wurde NICHT angefasst (Sparkle
bleibt GENAU 1 px, candleWhite, ~30 % Duty — Source-Pin im Test). Bedarf: ein
attributionsfestes Sparkle-Tor (z. B. readPixels am projizierten Gem-Anker über die
Blink-Phase Differenz gebunden, oder Quell-Bake-Vergleich) — siehe requests.md.

## Abnahme-Stand

| Kriterium | Stand |
|---|---|
| __lf3dPickups im Live-Entry definiert | ✅ probe.json wiring.defined (Konsolen-Beleg) |
| Layer rendert im echten Game-Frame | ✅ Abnahme-Shot (Elite-Gems + Gem neben dem Held) |
| Rezept-Muss: Sparkle 1 px, candleWhite, ~30 % Duty, pickups.ts unverändert | ✅ Source-Pin (K3-Test) |
| Probe-Shot zeigt 1-px-Sparkle im Game-Frame | ⚠️ offen — sichtbar als blinkende kühle Weiß-Cluster an den Gem-Offsets, maschinell nicht attributionsfest (siehe oben) |
| npm test grün | ✅ 485 Dateien / 4943 Tests |
| 0 JS-Fehler im Probe-Lauf | ✅ |
| Renderer-Pflicht iGPU (kein SwiftShader) | ✅ Mesa Intel RPL-S |
