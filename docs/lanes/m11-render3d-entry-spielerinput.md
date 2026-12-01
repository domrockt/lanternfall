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
  `combatMode === "player"` **und** gesetztem Übernahme-Latch (erste Eingabe ≠ 0
  kam) gehen `dx/dy` aus den Achsen und
  `speed = CHARACTERS[aktiver Charakter].speed` (SSOT: mira 62, kael 59 px/s).
  Sonst exakt die alte Bot-Arithmetik (`cos/sin(t·0.0008)·0.6`, `speed=64`).
  Klemmung/Boden unverändert `stepPlayerMovement` (Welt-Clamp), `terrainFactor` 1.
  Im manuellen Stand (Achsen 0) bleibt die Blickrichtung stehen (v1-Verhalten).
- Bot-/Mock-Modus (`combat:"bot"`, `combat:false`) ignoriert die Achsen.

Pins (`tests/render3d-entry-spielerinput.test.ts`, 14/14 grün):
Deadzone/NaN/Diagonale/Klemme; Tempo = Charakter-Speed (kael 59, mira 62 über
`setPlayerCharacter`); Loslassen nach Übernahme = Position exakt stehen +
Idle-Pose; `(0,0)` ohne je gesetzte Eingabe == K0-Pin; Bot-Modus mit Eingabe
== ohne.

## K2 — Verdrahtung `main.ts`

- Tasten: `playerAxesFromKeys(Set<string>)` — **Zustand**, keine Flanke
  (Gedrückthalten bewegt, Key-Repeat egal). WASD + Pfeile, Gegen-Tasten heben
  sich auf, `isPlayerMoveKey` für preventDefault (Pfeile scrollen nicht);
  Ctrl/Cmd/Alt-Kürzel werden ignoriert (nicht geschluckt, keine Bewegung).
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
- Eingabe ist keine RNG-Quelle: `setPlayerInput` selbst zieht nie RNG; 10 s
  Spielermodus mit/ohne Steuerung spawnen dieselbe Typfolge (pickEnemy-Folge
  unverändert), nur die Positionen der Spawns verschieben sich mit dem Spieler.
  Grenze der Aussage: indirekt kann die Bewegung später über Kills den
  `room/toSpawn`-Pfad verschieben (jeder Spawn = 3 `rng`-Züge) — der Pin gilt
  für das gemessene Fenster ohne Tode, nicht für den ganzen Lauf.

## K4 — Erhalt

- `npx tsc --noEmit` rc=0, `npm run build` rc=0 (17 Prop-GLBs kopiert).
- Volle Suite: **5967/5967 Tests, 552 Dateien grün** — inkl. der bestehenden
  Bind-/Bot-/Paritäts-Pins (keine Assertion angefasst).
- Keine neue Draw-Call-Stelle: die Eingabe endet in `setPlayerInput`/`stepTick`,
  der Render-Pfad ist unverändert (nur der `projectToScreen`-Beleg-Hook liest
  die Kamera).

## K5 — Probe (Browser, echter Pfad)

`node scripts/m11-entry-spielerinput-probe.mjs` — Beleg:
`~/games/.evidence/m11-render3d-entry-spielerinput/probe.json`,
Shots in `shots/abnahme/m11-entry-spielerinput-*.png` (1280x720, 640x360,
Panel 1280x720). Grenzen **vor** der Messung fixiert (im Skriptkopf):
Versatz ≤ 2 %, Loslassen-Delta = 0, Bot-Pin ≤ 1e-3 px, Radius 380 ± 5 px,
Panel ΔPosition = ΔTick = 0, 0 JS-Fehler, kein Software-Renderer.

| Check | Messung | Grenze | Urteil |
|---|---|---|---|
| (a) 3 s D + 2 s W | 180 + 126 Eingabe-Ticks; Ist x −5,5312 m / z 3,8719 m vs. Soll −5,5313 / 3,8719 m (59 px/s · Ticks) — rel 0,00 % | ≤ 2 % | PASS |
| (a) Bildschirmrichtung | Startpunkt nach der Bewegung bei px 386/1259 (Mitte 1280/800) ⇒ Figur lief nach rechts+oben am Schirm | Vorzeichen | PASS |
| (b) Loslassen (2 s) | Drift 0,000000 m, 120 Ticks gelaufen | 0 | PASS |
| (c) 10 s ohne Eingabe | Tick 600: (2417,3872, 2138,5518) px == unabhängige Bot-Integration, Δ 0,000000 px; Radius 380,32 px | ≤ 1e-3 px / 380±5 | PASS |
| (d) Panel offen (Level 10) | Taste VOR dem Öffnen gedrückt und WÄHREND offenem Panel gehalten: gelesene Achse (0,0), ΔTick 0, ΔPosition 0 | 0 / 0 | PASS |
| (f) Maus-Drag | Achse (−1, 0) (Schirm rechts), 120 Ticks VOLLE Achse (Zwischenschritte des Drag ausgeschlossen), Ist == Soll (59 px/s · Ticks) — rel 0,00 % | ≤ 2 % | PASS |
| (f) Drag loslassen | Achse exakt 0; nach 60 weiteren Ticks Drift 0,000000 m | 0 / ≥ 60 Ticks | PASS |
| (d2) Panel-Pick per Maus | 9 Klicks (Level 10 → mehrere Stufen), Button je 250 ms GEDRÜCKT gehalten und währenddessen gemessen: Achse nach jedem Klick 0, Panel zu, 60 Ticks Drift 0 | Achse 0 | PASS |
| (e) Fehler/Renderer | 0 JS-Fehler; `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | 0 / kein Software | PASS |

Messmethode (a): rAF-Sampler je Tick (Tick, Position, aktive Achsen); die
Eingabe-Dauer wird aus den ECHTEN Ticks abgeleitet (Tasten-Events liegen
zwischen zwei Frames) — deshalb ist der Ist-Versatz exakt
`speed · ticks / 60`, ohne Zeitpolster.

### Offene Punkte (nicht in dieser Lane)

- **Gamepad**: nicht verkabelt (v1 hat `src/input/Gamepad.ts`; der 3D-Entry
  nutzt nur Tasten + Zeiger).
- **Terrain-Slow** (`terrainFactor`) bleibt 1 — Moorwasser bremst im Bind-Pfad
  weiterhin nicht (Bestand, nicht Eingabe-spezifisch).
- **HUD-Leiste** (Herzen/XP) erscheint im Bind-Entry nicht in den Shots (nur
  Level-up-Panel/Boss-Banner) — fremde Datei `src/render3d/hud.ts`, nicht in
  dieser Lane angefasst; Beleg: alle drei K5-Shots.
- Die x-Achse ist am Schirm gespiegelt (Kamera bei −z, `hero.ts:63`): Tasten
  und Drag sind entsprechend gedreht, damit „rechts" auch rechts heißt.

## Ergebnis

Der Spieler im Bind-Entry (`?sim=bind`, `combatMode "player"`) ist ab jetzt
steuerbar: WASD/Pfeile (Zustand, kein Flanken-Trigger) und Maus-/Touch-Drag
ab dem Spielfeld laufen in EINEN Kanal (`setPlayerInput`), Tempo aus der
Charakter-SSOT, Welt-Clamp wie bisher. Ohne Eingabe ist alles bitgleich zum
alten Bot-Pfad (K0-Pin: Position nach 600 Ticks exakt, Browser-Beleg Δ 0 px).

- K1 `simSource.ts`: `normalizePlayerInput` (Deadzone 0,2, stetige Magnitude,
  NaN→0, Klemme 1), `setPlayerInput`, Übernahme-Latch, Tempo =
  `CHARACTERS[…].speed`; Bot-Zweig unverändert.
- K2 `main.ts`: `playerAxesFromKeys`, `pointerAxesFromClient`,
  `isPlayerMoveKey`, Listener (keydown/keyup/blur/visibilitychange/
  pointerdown/move/up/cancel), Pointer-Capture, Frame-Gate (Panel offen ⇒ 0),
  Beleg-Hook `__lf3d.projectToScreen`.
- K3 Determinismus: gleiche Eingabefolge + Seed ⇒ bitgleich; Wellen-RNG
  eingabeunabhängig.
- K4 Erhalt: tsc/build rc=0, 5967/5967 Tests grün (552 Dateien).
- K5 Probe: alle 9 Checks PASS (Tabelle oben), 0 JS-Fehler, Mesa RPL-S.
- K6: dieser Abschnitt + `.lane-done`.

Commit-Kette: `685bd8151` (K0) → `bb1510a16` (K1) → `4ce8818c3` (K2+Latch) →
`9f35bbc28` (K3) → `267f9bf10` (K4) → `1cb517ef1` (K5).

### Gegenprobe (Negativ-Beleg, beweist dass die Panel-Checks greifen)

`if (e.defaultPrevented) return;` im Drag-Handler **temporär entfernt** und die
Probe erneut gefahren → **FAIL** `d2_pick_drag` mit gelesener Achse
(0,830, 0,558) während des gehaltenen Kartenklicks (der alte Bug). Guard
zurückgesetzt → 9/9 Checks grün. Damit sind (d)/(d2) keine Tautologien: sie
messen die Achse WÄHREND des Haltens, nicht danach.
