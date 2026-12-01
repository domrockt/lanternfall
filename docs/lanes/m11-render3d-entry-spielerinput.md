# Lane m11-render3d-entry-spielerinput

Ziel: Der 3D-Entry (`?sim=bind`, `combatMode "player"`) läuft AUTONOM — `stepTick`
bewegt den Spieler auf einer Bot-Kreisbahn, es gibt keine Eingangsverkabelung.
Für einen Vampire-Survivor-Klon ist Bewegung (Kiting) die Kernmechanik.
Soll: Tastatur (WASD + Pfeile) und Touch/Maus-Drag bewegen den Spieler im
Bind-Pfad; ohne Eingabe bleibt der heutige Bot-Pfad bitgleich.

Branch: `m11-render3d-entry-spielerinput`, Worktree
`/home/ai/games/lf-lanes/m11-render3d-entry-spielerinput`.
Vorgänger-Merges (beide in der Basis): `m11-render3d-levelup-wahl-echt`
(`ef5231d4e`) und `m11-render3d-bind-parietaet-skalierung` (`a198f0a9f`).

## K0 — Ist-Befund (verify-first, nur gelesen)

### Bot-Pfad (SSOT `src/render3d/simSource.ts`)

| Was | Fundstelle | Wert |
|---|---|---|
| Basistempo des Bots | `simSource.ts:370` (`BOT_SPEED_PX`) | 64 px/s |
| Richtungs-Drall | `simSource.ts:380` (`BOT_TURN`) | 0.0008 rad/Tick |
| Bot-Richtung je Tick | `simSource.ts:793-799` (`stepTick`) | `dx=cos(t·0.0008)·0.6`, `dy=sin(…)·0.6` |
| Spieler-Params | `simSource.ts:565-571` | `speed=BOT_SPEED_PX`, `terrainFactor=1` |
| Bewegung/Klemmung | `simSource.ts:797` → `stepPlayerMovement` (`src/sim/systems-movement.ts:242`) | Welt-Clamp, Deadzone `len<0.001` = stehen |
| Sicht-Sync | `simSource.ts:1004-1018` (`syncPlayer`) | px→m, Blickachse, `playerSoa.set(..., hp 100)` |
| Charakter-Speed (v1-SSOT) | `src/data/characters.ts:14/27` | mira 62, kael 59 px/s |

### Vorhandene Eingabe-Hooks im Entry (`src/render3d/main.ts`)

- `keydown` `main.ts:810`: **nur** Level-up-Panel (`1-3`, Pfeile, Enter/Leer),
  früher Return `if (!levelupFeed.open)` — kein Bewegungs-Key.
- `pointerdown` `main.ts:832`: **nur** Karten-Pick im Level-up-Panel, ebenfalls
  `if (!levelupFeed.open) return`.
- Kein `keyup`, kein `pointermove`, kein `pointerup`/`pointercancel` → es gibt
  **keinen** Bewegungs-/Zeiger-Pfad im 3D-Entry.
- Panel-Pause: `main.ts:1431-1434` (`levelupPaused = playerCombat &&
  levelupFeed.open`) → `source.advance(dt)` wird ausgelassen; die Welt steht.

### v1-Bausteine (wiederverwendbar, NICHT kopiert)

- Tasten: `src/scenes/Run.ts:563-570` (`addKeys` W/S/A/D + Pfeile).
- Achsen-SSOT: `src/input/InputState.ts` — `InputState.update({keyboard,
  gamepad, touch})` → normalisierter Vektor (Länge 0..1) inkl. Deadzone
  (`Run.ts:620-632`).
- Touch: `src/input/TouchState.ts` + `TouchControls.ts` (Joystick), Gamepad:
  `src/input/Gamepad.ts`.
- Entscheidung dieser Lane: die Achsen-SSOT bleibt `InputState`-Denkweise
  (Deadzone + Normalisierung), aber der 3D-Entry hat **einen** Kanal
  `setPlayerInput(x,z)`; Joystick-Snapshot vs. Drag ist ein anderes Modell,
  Gamepad bleibt offener Punkt (K6).

### Vorher-Pin (Messwert ohne Eingabe)

Seed 90210, `{combat:"player"}`, 600 Ticks (10 s) ohne Eingabe:

- `playerX = 75.54334872205932 m`, `playerZ = 66.82974457159983 m`
  (Feldmitte 64 m / 2048 px; Abstand ≈ **11,885 m = 380 px**)
- `enemyCount = 3`

Gepinnt in `tests/render3d-entry-spielerinput.test.ts` (K0-Block).

## K1 — Eingabemodell (`simSource.ts`)

EIN Kanal, kein zweiter Tick-Pfad:

- `normalizePlayerInput(x, z, deadzone = 0.2)` (`simSource.ts`, exportiert):
  NaN/∞ → 0, Länge ≤ Deadzone → exakt `(0,0)`, sonst Richtung normiert und
  Magnitude stetig über die Deadzone abgebildet `(len−dz)/(1−dz)`, geklemmt auf 1.
- `SimBindSource.setPlayerInput(x, z)`: setzt nur den Zustand (kein Tick, kein
  RNG-Zug). `playerInput`-Getter für Belege/Tests.
- `stepTick` (`simSource.ts`, Block „1) Spieler“): bei
  `combatMode === "player"` **und** Eingabe ≠ 0 gehen `dx/dy` aus den Achsen und
  `speed = CHARACTERS[aktiver Charakter].speed` (SSOT: mira 62, kael 59 px/s).
  Sonst exakt die alte Bot-Arithmetik (`cos/sin(t·0.0008)·0.6`, `speed=64`).
  Klemmung/Boden unverändert `stepPlayerMovement` (Welt-Clamp), `terrainFactor` 1.
- Bot-/Mock-Modus (`combat:"bot"`, `combat:false`) ignoriert die Achsen.

Pins (`tests/render3d-entry-spielerinput.test.ts`, 6/6 grün):
Deadzone/NaN/Diagonale/Klemme; Tempo = Charakter-Speed (kael 59, mira 62 über
`setPlayerCharacter`); Loslassen = Bot-Schritt-Zuwachs bitgleich (kein
Nachlauf); Bot-Modus mit Eingabe == ohne; K0-Pin unverändert.
