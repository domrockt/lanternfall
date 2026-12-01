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
