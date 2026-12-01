# m11-render3d-simsource-debug-spawn (Branch `m11-render3d-simsource-debug-spawn`)

Ziel: Einen **Debug-Spawn-Hook für Nicht-Bosse** bereitstellen, damit
Belag-/Lesbarkeits-Abnahmen reproduzierbar Gegner im Laternenkreis (Nahfeld um
den Spieler) zeigen. Belegt in `requests.md` (2026-12-01 ~13:4xZ) und Board
#32282: der 1280x720-In-Game-Shot (`?sim=bind`, Kamera `game`) zeigte trotz
1024 Gegnern / KILL 54 **keinen** Gegner im Laternenkreis — ohne Hook ist ein
Bild mit ≥ 10 sichtbaren Gegnern + Boden/Schatten nicht reproduzierbar.
Betroffen: Lanes `m11-render3d-helligkeit-gegner-lesbarkeit` und
`m11-assets-gegner-bat-spider-reforge`.

Karten: #32689 (K0) · #32690 (K1) · #32691 (K2) · #32692 (K3) ·
#32693 (K4) · #32694 (K5). Bereich: `src/render3d/simSource.ts` +
eigene Test-/Probe-/Doku-/Shot-Dateien.

---

## K0 VERIFY-FIRST — was `simSource.ts` heute an Debug-API hat (2026-12-01)

Belege = Zeilen in `src/render3d/simSource.ts` (Stand `f7a7129f4`).

**Browser-Debug-Bindung `__lf3dSimBind`** (`:671-678`, nur wenn `window`
existiert): exponiert `source` (die `SimBindSource`-Instanz), `debugOpenChest()`,
`chestOpenEvents()`, `evolutionsAccepted()`.

**Vorhandene Debug-Methoden der Quelle:**

| Methode | Zeile | Zweck |
|---|---|---|
| `debugSpawnBoss(index)` | `:1044` | Boss sofort, deterministisch, **ohne** RNG-Verbrauch |
| `debugSpawnChestNearPlayer()` | `:1664` | Truhe nahe Spieler (`px + 26`) |
| `debugOpenChest()` | `:1685` | Truhe spawnen + über die reguläre Truhen-Kette öffnen |
| `grantXp(amount)` | — | XP/Level-Up über die Grant-Kette |

Erreichbar im Browser zusätzlich über `__lf3d.bosses.spawn(i)`
(`src/render3d/main.ts:1750`, ruft `debugSpawnBoss`) — **kein** Pfad für
Nicht-Boss-Gegner.

**Normaler Spawn-Pfad (nicht debug, unangetastet):**
`stepTick` (`:714`) → Wellen-Budget `advanceSpawnBudget` + Spezialwellen/
Elite-Pakete am Minutenrand (`:757-790`) → `spawnOnRing` (`:946`, Winkel +
Radius aus dem Wellen-RNG) → `spawnAt` (`:952`) mit `clampSpawnPoint`
(Weltgrenzen, `src/sim/systems-movement.ts:142`) und Pool-Deckel
`ENEMY_SOA_CAPACITY`. Boss-Director spawnt über `spawnBossAt` (`:1014`).

**Seed/RNG-Hebel:** `SIM_BIND_SEED = 90210` (`:121`); der Wellen-Strom ist
`this.rng = new SeededRng(seed)` (`:633`). `spawnOnRing` **verbraucht** diesen
Strom (Winkel + Radius) — ein Debug-Spawn über `this.rng` würde die
Wellenfolge verschieben. Deshalb bekommt der neue Hook einen **eigenen**
`SeededRng(seed)` und berührt `this.rng` nie. Combat- und Level-Up-Strom sind
bereits getrennt (`combatRng` `:649`, `levelUpRng` `:651`).

**Begehbarkeit/Wasser:** `simSource.ts` kennt heute kein Gelände-Maskenwissen;
`clampSpawnPoint` clampt nur die Weltgrenzen (kein Wasser). Das Feld-Mask
(`CELL_WALKABLE`/`CELL_WATER`) kommt aus dem three-freien Generator
`src/worldgen/terrain.ts` (`generateChunk`, `CHUNK_SIZE = 32`); das sichtbare
Feld in `src/render3d/worldfield.ts:63` nutzt `SEED = 1234`, `FIELD_M = 128 m`.
Import in `simSource.ts` ist zulässig (die Datei importiert nie three/phaser).

**Entscheidung:** Es gibt **keinen** brauchbaren Nicht-Boss-Spawn-Hook →
K1–K3 bleiben wie geplant; das Restdefizit ist genau
`debugSpawnEnemyNearPlayer(typ, n, seed)`.

---

## K1 VORHER — Probe + Wert (Commit `#32690`)

Probe: `scripts/m11-debug-spawn-near-player-probe.mjs` (final, Grenzen im
Header fixiert): `?sim=bind&res=host&probe=1`, 1280x720, Kamera `game`,
Seed 90210, Vorschub auf **festen Sim-Tick 15000** (≙ 250 s) über
`source.advance(0.1)`, Level-Up-Modals wegklicken, 5 Stichproben.

| Messgröße (Tick 15050–15103) | VORHER |
|---|---|
| lebende Gegner | 44–46 |
| gerenderte Gegner-Quads im Frame (`onScreen`) | 13–15 |
| davon im Kamera-Nahband ≤ 34 m (`nearVisible`, **Gate ≥ 10**) | **13–15** |
| lebende Slots ≤ 9,0 m um die Spielerpose (`nearWorld`, exakt) | 7–9 |
| JS-Fehler | 0 |
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` |

Belege: `~/games/.evidence/m11-render3d-simsource-debug-spawn/vorher.json` +
`vorher-1280x720.png`.

**Befund (ehrlich, gegen die Erwartung „~0“):** Bei fixiertem Tick 15000 sind
Gegner im Bild — das Gate wäre schon VOR dem Fix erfüllt. Zwei Ursachen dafür,
dass der #32282-Shot leer wirkte:

1. **Level-Up-Modal:** Im Vorschub öffnet sich bei Level 10 ein Panel
   (1 Pick nötig), das die Bildmitte vollständig verdeckt — `figures()` zählt
   die Quads trotzdem als „onScreen“, der Betrachter sieht aber nur das Menü.
   Die Probe klickt es jetzt weg (Ursache im Shot `vorher-1280x720.png`
   belegt: Held im Laternenpool, ~10 Gegner im Bild).
2. **Wortlaut „Laternenkreis“ vs. Spawn-Ring:** Der Lichtpool des Helden
   (`worldfield.ts` `LANTERN_GROUND_RADIUS_M = 1,6 m`) ist kleiner als der
   geforderte Spawn-Ring 3–8 m. Die Probe misst deshalb das **sichtbare
   Nahband** (≤ 9 m um die Pose, ≤ 34 m Kameradistanz) — im Bild ist der
   Unterschied zwischen „im hellen Pool“ (~1 Figur) und „Nahfeld um den Held“
   (~13 Figuren) deutlich.

Der Hook bleibt der Deliverable, aber mit anderer Begründung als im Briefing:
er liefert **deterministische Kontrolle** über Typ, Anzahl und Ringlage (3–8 m)
für Klassen-Lesbarkeits-Abnahmen — nicht „Gegner überhaupt sichtbar machen“.

---

## K2 Fix — `debugSpawnEnemyNearPlayer(typ, n, seed)` (Commit `#32691`)

`src/render3d/simSource.ts`, ausschließlich Debug-Pfad:

```ts
debugSpawnEnemyNearPlayer(typ: EnemyId, n: number, seed: number): number
```

- **Determinismus:** eigener `SeededRng(seed >>> 0)`; `this.rng` (Wellen-Strom),
  `spawnBudget`, `lastMinute`, Boss-Director und Truhen-Kette bleiben unberührt.
- **Ring 3–8 m** um die aktuelle Spielerpose (`DEBUG_SPAWN_RING_MIN_M/MAX_M`);
  Kandidaten außerhalb werden verworfen (max. 64 Versuche je Gegner).
- **Begehbare Zellen:** Welt-Clamp wie `spawnAt` (`clampSpawnPoint`) **plus**
  Feld-Maske aus `src/worldgen/terrain.ts` (`generateChunk`, `CELL_WALKABLE`)
  mit dem worldfield-Seed `DEBUG_SPAWN_WORLD_SEED = 1234`
  (`src/render3d/worldfield.ts:63`; dort nicht exportiert, deshalb gespiegelt —
  drei-frei, `simSource.ts` importiert weiterhin nie three/phaser).
  Wasser/Fels/Klippe und Feldrand werden verworfen.
- **Rückgabe:** tatsächlich platzierte Anzahl (≤ n, Deckel
  `ENEMY_SOA_CAPACITY`). Unbekannter Typ → `Error("Unbekannter Gegnertyp: …")`.
- **Bindung:** `window.__lf3dSimBind.debugSpawnEnemyNearPlayer(typ, n, seed)`
  (kein Edit an `main.ts`; ohne Aufruf bitgleiches Spielverhalten).
- Positionen stehen sofort im SoA; der Renderer zieht sie im nächsten Tick.

## K3 Test — `tests/render3d-simsource-debug-spawn.test.ts` (Commit `#32692`)

7/7 grün: (a) genau n Gegner des Typs (die NEUEN Slots exakt vom Typ),
(b) alle Distanzen in [3, 8] m, (c) gleicher Seed → identische Positionen
(anderer Seed → andere), (d) ohne Aufruf identischer Sim-Zustands-Hash über
600 Ticks; der Hook-Einstieg mit `n = 0` verändert den Hash nicht, ein echter
Aufruf den Tick nicht, (e) unbekannter Typ wirft klar, `n <= 0` ist No-op,
(f) **Wellen-Strom-Pin**: nach 5 Debug-Rittern ist die Spawn-Typfolge (Reihen-
folge, nicht Multimenge) der nächsten 400 Ticks identisch zu einer Quelle ohne
Debug-Spawn, (g) **Seed-Drift-Pin**: 160 Spawns über 20 Seeds stehen alle auf
begehbaren Zellen des echten worldfield-Feldes (`walkableAt`).

## K4 NACHHER — gleiche Probe (Commit `#32693`)

`node scripts/m11-debug-spawn-near-player-probe.mjs --label nachher
--spawn bat,16,90210 --abnahme shots/abnahme/m11-debug-spawn-1280x720.png`

| Messgröße (Tick 15001–1510x) | VORHER | NACHHER |
|---|---|---|
| lebende Gegner | 44–46 | 58–64 |
| `placed` (Hook) | — (`hookPresent=false`) | **16/16** |
| `onScreen` | 13–15 | **27–29** |
| `nearVisible` (Gate ≥ 10) | 13–15 | **27–29** |
| `nearWorld` ≤ 9 m (exakt) | 7–9 | **27** |
| JS-Fehler | 0 | 0 |
| Renderer | Mesa Intel (RPL-S) | Mesa Intel (RPL-S) |

Gates: `tsc --noEmit` rc=0 · `npm run build` rc=0 ·
`npx vitest run` 5659/5659 grün (536 Dateien) · Probe 0 JS-Fehler.

Beweisbild: `shots/abnahme/m11-debug-spawn-1280x720.png` — 16 Fledermäuse im
Ring um den Helden, mit Boden und Kontaktschatten, Laternenpool sichtbar.
Belege: `~/games/.evidence/m11-render3d-simsource-debug-spawn/nachher.json` +
`nachher-1280x720.png`.

**AD-Hinweis:** Das Bild belegt nur die **Belegfähigkeit** (deterministischer
Spawn + Sichtbarkeit im Nahfeld), keine Optik-Abnahme — Zeichnung/Farbe der
bat-/spider-Sheets bleibt Sache der Lanes
`m11-render3d-helligkeit-gegner-lesbarkeit` / `m11-assets-gegner-bat-spider-reforge`.

---

## K5 API, Grenzen, Nutzung für Folge-Lanes (Commit `#32694`)

### Signatur

```ts
// src/render3d/simSource.ts (Klasse SimBindSource)
debugSpawnEnemyNearPlayer(typ: EnemyId, n: number, seed: number): number
// Browser (nur ?sim=bind):
window.__lf3dSimBind.debugSpawnEnemyNearPlayer(typ, n, seed) // -> Anzahl platziert
```

- `typ`: `EnemyId` aus `src/data/enemies.ts` (z. B. `"bat"`, `"spider"`,
  `"ghoul"`, `"wisp"`). Unbekannt → `Error("Unbekannter Gegnertyp: …")`.
- `n`: Anzahl (nicht-ganzzahlig wird abgerundet; `<= 0` = No-op, Rückgabe 0).
- `seed`: eigener RNG-Strom des Spawns (Wellen-RNG bleibt unberührt).
  **Für reproduzierbare Shots fix halten** (z. B. `90210`).
- Rückgabe: tatsächlich platziert (≤ n, Deckel `ENEMY_SOA_CAPACITY`; an
  Wasser/Fels/Klippe/Feldrand wird der Kandidat verworfen).

### Grenzen (bewusst)

- Nur Debug-/Beleg-Pfad: kein Balancing, keine Gegner-Daten, kein Render-Pfad,
  kein Eingriff in Tick/Wellen-Generator (Test-Pin (d)).
- Ring **3–8 m** um die Pose; keine Boss-Spawns (dafür `debugSpawnBoss`).
- Wasser-Vermeidung nutzt den **worldfield-Seed 1234** (gespiegelt, weil
  `worldfield.ts` ihn nicht exportiert). Ändert eine Welt-Lane den Seed, muss
  `DEBUG_SPAWN_WORLD_SEED` mit — Test (g) schlägt dann fehl (Drift-Pin).
- Feldgrenze: `walkable()` lehnt Chunks außerhalb des Feldes ab (Feldgröße
  aus `WORLD_SIZE`/`CHUNK_SIZE` abgeleitet, kein zusätzliches Literal).
- Positionen im SoA sofort, im Render erst im nächsten Tick (Probe: 1 s warten).

### Nutzungshinweis für Folge-Lanes (Belag-/Lesbarkeits-Shots)

```js
// 1) fixen Sim-Zustand herstellen (frame-raten-unabhängig), z. B. Tick 15000
const src = window.__lf3dSimBind.source;
while (window.__lf3d.simSource.tick() < 15000) src.advance(0.1);
// 2) Level-Up-Modals wegklicken (verdecken sonst die Bildmitte!)
while (window.__lf3d.levelup?.open?.()) window.__lf3d.levelup.pick(0);
// 3) Gegner deterministisch in den Nahbereich legen
window.__lf3dSimBind.debugSpawnEnemyNearPlayer("bat", 16, 90210);
// 4) 1 s warten, dann Shot; Kamera explizit: __lf3d.sight.setCamera("game")
```

Referenz-Probe: `scripts/m11-debug-spawn-near-player-probe.mjs`
(`--label … --spawn typ,n,seed --abnahme shots/abnahme/…png`).

### Offen / nicht Teil dieser Lane

- Der Zähler „Laternenkreis“ ist als sichtbares Nahband (≤ 9 m) definiert; der
  Lichtpool selbst (`LANTERN_GROUND_RADIUS_M = 1,6 m`) ist kleiner als der
  geforderte Spawn-Ring — wer Gegner *im hellen Pool* braucht, muss den Ring
  bewusst unterschreiten (dann Fix in dieser Datei nötig).
- #32282-Bildursache „Level-Up-Modal“ betrifft jede Abnahme-Probe, die lange
  Sim-Zeit vorspult (Level 10+): Panel vor dem Shot wegklicken.
