# Lane m11-render3d-pickups-gems-bind — Pickups (Gem-XP + Herz) an die echte Sim binden

## K1 — Befund: Was exponiert die echte Sim für Pickups? (#17603)

Untersucht: `src/sim/view.ts`, `src/sim/state.ts`, `src/sim/systems-chest.ts`,
`src/sim/events.ts`, `src/render3d/simSource.ts`, `src/render3d/simEventsBridge.ts`,
`src/render3d/mockSim.ts`, `src/render3d/billboards.ts`.

### 1. SimView exponiert KEINE Pickups

`SimView` (src/sim/view.ts) kennt nur den Gegner-Kern (`EnemyCoreArrays`,
typstark an `EnemySoA` gebunden), Anker + Tick/Alpha. Es gibt **keine**
Gem-Positionen, kein gesammelt-Flag, keine Magnet-Sicht im Vertrag.

### 2. Der komplette Gem-Kern existiert aber bereits als Sim-Export

`src/sim/systems-chest.ts` exportiert (op-für-op zum v1 `PickupSystem`):

| Export | Bedeutung |
|---|---|
| `GemDirectorSoA` | Drop-/Merge-/Sammlungs-Kern als SoA-Liste (`gems: GemSim[]`), `.step(dt, playerX, playerY, pickupRadius, collects)`, `.drop(x, y, size, rng)`, `.applyCap`, `stats` |
| `GemSim` | `size / value / x / y / vx / vy / age / active` (v1-Pixel) |
| `gemSizesForDeath(rng, elite)` | Death-Awards: 1 gewürfelter Kristall (`rollGemSize`, EIN RNG-Konsum), Elite zusätzlich 2 große |
| `magnetRadiusFor`, `mergeGemValues`, `rollGemSize`, `GEM_*`-Konstanten | Magnet-/Merge-Semantik, `MAX_VISIBLE_GEMS = 120` |
| `GEMS`, `gemStageForValue` | Stufen klein/medium/large (70/24/6, Werte 2/6/18) aus src/data/waves |

→ Der Mirror wird wie `SimBindSource` (BossMirror-Muster) **renderer-seitig**
aufgebaut: die Pickup-Ebene besitzt eine eigene `GemDirectorSoA`-Instanz und
spielt damit DEN echten Sim-Kern — keine Duplizierung der Semantik, kein
Claim-Zugriff auf `src/sim/**` nötig.

### 3. Todes-Feed über den bestehenden Ereignisvertrag

`SimEventsBridge` (src/render3d/simEventsBridge.ts) leitet DEATH-Ereignisse
tick-genau aus dem Flag-Delta der `EnemyCoreArrays` ab → `SimEventRing`
(`SIM_EVENT.DEATH`, Position in v1-Pixel; `aux` ist bei DEATH immer 0 —
Elite-Markierung trägt der Ring NICHT, daher startet die Bindung mit
`elite = false`; Bedarf für ein Elite-aux steht in „Offene Punkte“).

### 4. Bindungsform der Lane (dokumentiertes Mirror-Muster)

```
SimBindSource (echte Sim, Seed 90210)
  └─ EnemyCoreArrays ── SimEventsBridge ── SimEventRing ── DEATH(x,y)
                                                            │
PickupsLayer (src/render3d/pickups.ts, NEU, diese Lane)      ▼
  ├─ eigene GemDirectorSoA ← drop(x, y, gemSizesForDeath(rng))
  ├─ step(dt, playerX/→px, PLAYER_BASE_PICKUP_RADIUS)  ← Magnet/Collect = SIM-Kern
  └─ Mirror → InstancedMesh (Meter), PARK-Slots für ungenutzte Kapazität
```

- Spielerposition: `source.view.playerX/playerZ` (Meter) → `mToPx` für den
  Sim-Kern, wie die Rest-Pipeline (SimBindSource spiegelt Meter).
- Pickup-Radius: `PLAYER_BASE_PICKUP_RADIUS = 22` px (src/config.ts) — gleiche
  Konstante wie Run.ts (Aggro-Passives sind im Bind-Bot nicht aktiv).
- Keine Leichen: ungenutzte Slots werden auf `PARK_M` (Muster simSource.ts)
  geparkt und `mesh.count` = aktive Pickups.

### 5. Bekannte Grenze (ehrlich)

`SimBindSource` hat KEINE Kampf-Systeme: Gegner sterben in der Bind-Welt nie
(hp wird nie reduziert) → natürliche Gem-Drops kommen dort nicht vor. Die
Ebene ist deshalb über den `SimEventRing` (Vertrag src/sim/events.ts) an
Todesereignisse gekoppelt — Probe/Test füttern den Ring mit Szenario (gleiche
Methode wie die fx-layer-Probe). Sobald Kampf an den Bind-Pfad geht, liefert
die Brücke die Drops automatisch.

### Offene Punkte (Bedarf, nicht blockierend)

- Elite-Bonus (2 große Kristalle) braucht ein `aux`-Bit am DEATH-Event —
  Anpassung wäre in src/sim/events.ts / simEventsBridge.ts (fremder Claim).
  Bis dahin: `elite = false` dokumentiert.
- Herz-Pickups (lantern-heart.json) haben in der Sim KEINEN Producer
  (v1: Herz-Spawn über Truhe/Boss, hier nicht gebunden). Die Ebene exponiert
  `dropHeart(x, y)`; Anbindung an CHEST-/BOSS-Events folgt in einer eigenen
  Karte, wenn die Ereignisquelle steht.
