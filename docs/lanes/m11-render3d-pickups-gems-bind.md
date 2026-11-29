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

## K2 — Pickup-Layer (#17604)

`src/render3d/pickups.ts` (NEU, nur eigene Dateien):

- **Bindung:** `PickupsLayer` besitzt eine `GemDirectorSoA`-Instanz (echter
  Sim-Kern), konsumiert DEATH-Ereignisse aus einem `SimEventRing` (Vertrag
  src/sim/events.ts; Produzent in der App: SimEventsBridge) und spielt je
  Sim-Tick `director.step(dt, mToPx(playerX), mToPx(playerZ),
  PLAYER_BASE_PICKUP_RADIUS)` — Magnet-/Sammel-Semantik ist damit
  bitgleich zur Sim-Referenz (Test, siehe K5).
- **Rezepte:** gem-xp.json / lantern-heart.json per `?raw` (Muster
  billboards.ts): scaleM-Stufen 0.78/1.0/1.45 → Welthöhen 0.429/0.55/0.7975 m,
  Herz 0.6 m; Bob aus dem Rezept (8 Frames à 8 fps, hoverBase 0.18 m).
- **Atlas:** prozedural, 1 Reihe × 4 Zellen à 32² (32 Texel/m): klein
  bone/boneLight + candleWhite-Sparkle, medium amber/lantern +
  lanternWhite-Sparkle, large crimson/hotRed + candleWhite-Sparkle, Herz
  crimson + glow-Glasring + flameBright Deckel/Bodenring. Nur Palette
  (src/palette.ts), Nearest, alpha-test, Toon-Licht 3 Stufen + Laterne
  (Muster billboards.ts), helle Pixel (Sparkle/Glasring) bleiben emissiv.
- **Keine Leichen:** alle Kapazitäts-Slots werden bei Konstruktion auf
  `PARK_M` geparkt (Muster simSource.ts), `mesh.count = aktive Pickups`
  je Frame; Kapazität `MAX_VISIBLE_GEMS` = 120 (Sim-Cap).
- **billboards.ts, sprites.ts, hud.ts, bosses.ts, simSource.ts, main.ts,
  props.ts:** UNBERÜHRT (git-diff-geprüft).
- Interim (dokumentiert im Header): 8-Richtungs-Spin der Rezepte noch nicht
  gebacken — Octahedron/Herz-Silhouette ist richtungsstabil, eine Zelle je
  Stufe + Bob; Spin-UVs folgen mit dem gebackenen Pickup-Sheet.

## K3 — Sammel-/Magnet-Verhalten (#17605)

Kommt aus dem echten Sim-Kern (`GemDirectorSoA.step`): Magnetradius
2.2 × Pickup-Radius (+50 % bei vollem Feld), Zielfahrt radius/0.4 s,
Dämpfung 0.96^(dt·60), Sammlung bei dist < 10 px. Test-Tor 2
(tests/render3d-pickups-bind.test.ts):
- Gem im Magnetradius bewegt sich Richtung Spieler und verschwindet beim
  Collect (`stats.collected` = 1, `gems.length` = 0).
- `mesh.count === activeCount` nach `render()`; Slot ≥ count steht auf
  `PARK_M` (kein Geister-Render).
- 200 Drops → Cap/Merge: nie mehr Instanzen als Kapazität, `mesh.count` ≤ 120.

## K4 — Determinismus (#17606)

- Fixer Seed `PICKUP_BIND_SEED = 0x67e11` (eigene RNG-Instanz der Ebene,
  Konsum-Reihenfolge wie Sim-Referenz: `gemSizesForDeath` zuerst, dann
  `drop` je Größe — vx vor vy).
- Test-Tor 1/3: Layer vs. manuelle Replikation über die Export-API über
  60 Ticks **bitgleich** (alle Gem-Felder je Tick verglichen); zwei Läufe
  mit gleichem Seed → bitgleiche Gem-Arrays + Statistik.

## K5 — Probe + Belege (#17607)

- `scripts/m11-render3d-pickups-probe.mjs` (Muster m11-render3d-fx-probe.mjs):
  eigener Probe-Entry per rolldown (Mini-Plugin löst die Rezept-`?raw`-Imports
  inline — rolldown kann die Query nicht laden), statisch serviert, headless
  Chrome, feste 60-Hz-Substeps (KEINE Echtzeit/FPS → ohne flock).
- Szenario: 120 DEATH-Ereignisse längs des Spielerpfads + 1 Herz; Bot läuft
  durchs Gem-Feld. Tore: 0 JS-Fehler, kein SwiftShader, `mesh.count ==
  activeCount` an jedem Shot, Collect > 0.
- **Ergebnis (PASS, probe.json):** Renderer `ANGLE (Intel, Mesa Intel(R)
  Graphics (RPL-S), OpenGL ES 3.2)` — gültig; 0 Fehler; Gem-Feld 119 Gems
  (mesh=119=active); Ende: collected 86 / 348 XP, 34 Gems übrig
  (mesh=34=active, keine Leichen). Belege:
  `~/games/.evidence/m11-render3d-pickups-gems-bind/` (probe.json +
  pickups-probe-gemfield.png + pickups-probe-collect-1/2/3.png);
  Abnahme-Bilder in git: `shots/abnahme/m11-render3d-pickups-gemfield.png`,
  `shots/abnahme/m11-render3d-pickups-collect-1.png`.
- Build + Suite grün: `npm run build` rc=0; `npx vitest run` 300 Dateien /
  3213 Tests, 0 FAIL.

### art-director-Sichtnotizen

**Runde 1 — URTEIL 3/5 (Interim akzeptiert, Korrekturen Pflicht):** Stufen-Ramp
Silber→Gold→Karmesin sauber, Oktaeder-Silhouetten jaggie-frei, Palette ok.
Muss: Herz vom karmesinen Gem trennbar (Größe + Glow-Halo), Herz-Silhouette
schärfen (volle Fassung, größere Flamme), dritte Stufe für kleine Silber-Gems,
Sparkle-Disziplin (1 px, blinkend), Collect-Beleg mit Spieler neu.

**Umsetzung (Commit #17604 Korrektur-Runde):** Herz renderseitig 0.9 m
(Rezept 0.6, Abweichung dokumentiert) + glow-Halo + volle glow-Fassung +
größere flameBright-Flamme; kleine Gems dreistufig; Sparkle 1 px mit
phase-versetztem ~30 %-Blink (uTime im Shader); Probe liefert Collect-Beleg
mit Spieler-Laterne + Puls-Ring und Magnet-Zug neu.

**Runde 2 — URTEIL 4/5 (Ziel erreicht):** Gems auslieferungsreif (kleine
Silber-Gems ok, Gold/Orange ok, Sparkles ok, Collect-Beleg mit Puls +
Magnet-Zug ok). Herz „nachbessern“: Achse, 3. Schattierungsstufe,
gleichmäßiges Halo — **umgesetzt** (Commit „Herz-R3“: Mittelstufe
emberOrange zwischen crimson und blood, Achse/Schattenkeil zentriert,
glow-Ring lückenlos um die Silhouette; Sichtprüfung 6x-Zoom
`~/tmp/m11-pickups-heart3-6x.png`, Beleg im Evidence-Ordner). Offen und
AUSSERHALB des Lane-Scops: Spieler-Laterne im Probe ist reiner
Marker-Mesh (Platzhalter-Optik) und der Puls-Ring hat ungleichmäßige
Dicke — beides Probe-Deko, kein Spielcode; Hinweis an die Player-Lantern-
Karte bzw. fx-layer.

Belege: `~/games/.evidence/m11-render3d-pickups-gems-bind/` (probe.json,
Gem-Feld-, Collect-1/2/3-Shots nach R2/R3); Abnahme in git:
`shots/abnahme/m11-render3d-pickups-gemfield.png`,
`shots/abnahme/m11-render3d-pickups-collect-1.png`.
