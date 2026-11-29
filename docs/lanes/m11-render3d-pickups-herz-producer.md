# Lane m11-render3d-pickups-herz-producer — Herz-Pickups an CHEST-/BOSS-Ereignisse binden

Offener Punkt aus docs/lanes/m11-render3d-pickups-gems-bind.md ("Offene Punkte"):
Herz-Pickups (lantern-heart.json) haben in der Sim KEINEN Producer —
`PickupsLayer.dropHeart(x, y)` war nur manuell rufbar. Diese Lane bindet den
Herz-Spawn ereignis-getrieben (nicht abfragend) an die bestehende
Ereignis-SSOT.

## K1 — Befund: Welche CHEST-/BOSS-Ereignisse liefert die Ereignis-SSOT? (#19370)

Untersucht: `src/sim/events.ts` (Vertrag), `src/render3d/simEventsBridge.ts`
(Produzent 3D-Pfad), `src/render3d/chest.ts`, `src/scenes/Run.ts`,
`src/render3d/main.ts`, `src/render3d/pickups.ts`.

1. **CHEST-Event existiert mit Positions-SSOT.** `SIM_EVENT.CHEST` (Vertrag
   src/sim/events.ts, Wert 3): `pushChest(tick, x, y)`, `index = -1`,
   Position = **Truhen-Mitte in v1-Pixel**. Produzent im v1/Phaser-Pfad:
   `Run.openChest()` (src/scenes/Run.ts, „m11-split-events K3“) — SOFORT-Drain
   über den Adapter. Produzent im 3D-Pfad: `ChestStageLayer.step` pusht das
   CHEST-Event beim Deckel-Moment in seinen Ring (src/render3d/chest.ts, „lid“
   → `ring.pushChest(tick, mToPx(s.x), mToPx(s.z))`).
2. **BOSS-Event existiert mit Spawn-Position.** `SIM_EVENT.BOSS` (Wert 4):
   `pushBoss(tick, bossIndex, x, y)` — Position = **Boss-Spawnposition in
   v1-Pixel**. Produzent im v1-Pfad: `Run.spawnBossAt()`. Im 3D-Pfad noch
   ohne Producer (main.ts-Kommentar: „BOSS/… entstehen erst mit den
   Sim-Systemen; sie fließen durch denselben Ring, sobald deren Produzenten
   pusht“) — der Vertrag steht aber, der Consumer kann schon binden.
3. **SimEventsBridge (FREMDER Claim, nur konsumiert):** der Delta-Detektor
   (src/render3d/simEventsBridge.ts) emittiert AUSSCHLIESSLICH SPAWN/DEATH.
   Kein Eingriff nötig und keiner gemacht — die Herz-Bindung hängt an
   denselben `SimEventRing`, den die Pickup-Ebene in `drainEvents` schon
   konsumiert; wer den Ring speist (Brücke, ChestStageLayer, künftiger
   Boss-Producer in main.ts), liefert automatisch auch die Herzen.
4. **Kein BOSS-TOD-Event.** DEATH trägt keine Boss-Markierung (`aux` ist bei
   DEATH immer 0, Elite-/Boss-Bit fehlt — dokumentierter offener Punkt der
   gems-bind-Lane). „Herz am Boss“ bindet daher an den BOSS-Spawn (Position
   = Spawnposition), nicht an den Boss-Tod. Für ein Herz am Boss-TOD wäre
   ein `aux`-Bit am DEATH-Event nötig — das bleibt der gemeldete Bedarf der
   gems-bind-Lane („Elite-Bonus braucht ein aux-Bit“), kein Neuer.
5. **Fazit: kein fehlendes Event → kein Dispatch-Bedarf.** `dropHeart` wird
   an CHEST (Truhe-Öffnen → 1 Herz an der Truhe-Position) und BOSS
   (Boss-Spawn → 1 Herz an der Spawnposition) gebunden. `dropHeart`
   konsumiert KEIN RNG → die Gem-Drop-Reihenfolge (Determinismus-Tor K4 der
   gems-bind-Lane) bleibt bitgleich unverändert.

## K2 — dropHeart-Bindung in drainEvents (#19371)

`src/render3d/pickups.ts`, `drainEvents(ring)`: neben DEATH → Gem-Drops nun
auch CHEST → `dropHeart(e.x, e.y)` und BOSS → `dropHeart(e.x, e.y)`.
Positionsquelle = Ereignis-SSOT (v1-Pixel), Aufruf bitgleich zum Direktaufruf
(kein RNG, gleiche Kapazitäts-Grenze wie der Direktaufruf).

## K3 — Herz-Sog-Kompatibilität (#19372)

Pinned-Tests der gem-sog-Serie (tests/render3d-gem-sog.test.ts) UNVERÄNDERT
und grün. Neuer Test tests/render3d-pickups-herz-producer.test.ts:
produziertes Herz (über CHEST-Event) läuft über dieselbe Sog-/Sammel-Kinematik
wie ein Direkt-Drop — bitgleiche Positionen über Ticks, Sammlung erhöht
`heartsCollected`.

## K4 — Probe + Sichtbeleg (#19373)

`scripts/m11-herz-producer-probe.mjs` (Muster m11-render3d-gemsog-probe.mjs):
CHEST-Ereignis in den Ring → `drainEvents` → Herz erscheint an der
Truhe-Position, rc=0. Belege nach
`~/games/.evidence/m11-render3d-pickups-herz-producer/`, Abnahme-Shot in git
unter `shots/abnahme/` und hier verlinkt. Renderer-Pflicht: WebGL-Renderer-
String im Beleg (gültig = Mesa Intel iGPU, KEIN SwiftShader).
