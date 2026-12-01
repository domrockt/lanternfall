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

## K2 — Verdrahtung `main.ts`

- Tasten: `playerAxesFromKeys(Set<string>)` — **Zustand**, keine Flanke
  (Gedrückthalten bewegt, Key-Repeat egal). WASD + Pfeile, Gegen-Tasten heben
  sich auf, `isPlayerMoveKey` für preventDefault (Pfeile scrollen nicht).
- Zeiger: `pointerAxesFromClient(...)` — Drag ab `pointerdown` **auf dem
  Spielfeld**; Client-Pixel → Low-Res-Content wie beim Panel-Pick, Vektor von
  der Feldmitte, Radius = 35 % der kurzen Bildseite bis Vollausschlag, ±1
  geklemmt. `pointerup`/`pointercancel` → sofort `(0,0)` (kein Nachlauf),
  `blur` räumt Tasten + Drag.
- **Achsen-Drehung** (aus `hero.ts:63-67`: Kamera steht bei −z, schaut nach +z):
  oben am Schirm = **+z**, rechts am Schirm = **−x**. Deshalb W→+z, S→−z,
  A→+x, D→−x; der Drag wird genauso gedreht. Beleg: `projectToScreen`-Hook
  (Weltpunkt → Content-Pixel) + Probe (K5a prüft die Bildschirmrichtung).
- Frame (`main.ts`, vor `source.advance`): `levelupPaused` ⇒ `setPlayerInput(0,0)`,
  sonst `setPlayerInput(Tasten + Drag)`; nur im Spielermodus. Panel-Pick
  (`m11-render3d-levelup-wahl-echt`) bleibt unberührt: beide Pointer-Handler
  gaten auf `levelupFeed.open` (Pick) bzw. `!open` (Drag).
- **Übernahme-Latch** (aus K5b „Loslassen → Position bleibt, keine
  Bot-Kreisbahn"): Die erste Eingabe ≠ 0 schaltet den Autopiloten für den Lauf
  dauerhaft ab — `(0,0)` heißt danach stehen. Ohne jemals gesetzte Eingabe
  bleibt der Bot-Pfad bitgleich (K0-Pin). Damit sind Briefing-K1 („(0,0) =
  Bot-Pfad") und K5b („kein Nachlauf nach Loslassen") beide erfüllt.
- Pins: Tasten-/Drag-Mapping (inkl. Spiegelung, Clamp, kaputtes Rechteck),
  Gate im Frame (Quelltext-Pin), Loslassen = stehen + Idle-Pose.

## K3 — Determinismus

- Gleiche Eingabefolge (rechts → oben → diagonal → loslassen) + gleicher Seed
  ⇒ bitgleiche Spielerposition UND bitgleicher Gegner-Bestand (uid/Typ/x/y/hp).
- Anderer Seed ⇒ gleiche Spielerposition (seed-frei), anderer Bestand.
- Eingabe ist keine RNG-Quelle: 10 s Spielermodus mit/ohne Steuerung spawnen
  dieselbe Typfolge (pickEnemy-Folge unverändert), nur die Positionen der
  Spawns verschieben sich mit dem Spieler.

## K4 — Erhalt

- `npx tsc --noEmit` rc=0, `npm run build` rc=0 (17 Prop-GLBs kopiert).
- Volle Suite: **5967/5967 Tests, 552 Dateien grün** — inkl. der bestehenden
  Bind-/Bot-/Paritäts-Pins (keine Assertion angefasst).
- Keine neue Draw-Call-Stelle: die Eingabe endet in `setPlayerInput`/`stepTick`,
  der Render-Pfad ist unverändert (nur der `projectToScreen`-Beleg-Hook liest
  die Kamera).
