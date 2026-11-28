# Lane m11-input-simframe — Eingabe-Snapshot-Pfad frameworkfrei (M11-split-Vorbereitung)

Ziel (Dom, 20:40Z): Nach der Sim/Darstellung-Trennung muss die Eingabeschicht reine
InputFrame-Snapshots an die getrennte Sim liefern können — ohne dass die Sim Phaser
oder Szenen kennt. Diese Lane macht den Eingabepfad soweit nötig frameworkfrei und
belegt das. Sie baut KEINE Sim-Code (src/sim liegt bei der wartenden Split-Kette).

Karten: #14793 (K1 Audit) · #14794 (K2 Befunde) · #14795 (K3 Trennung) ·
#14796 (K4 Nachweis) · #14797 (K5 Doku + .lane-done)

## K1 Audit — Vorher-Beleg

Skript: `scripts/m11-input-audit.mjs`
- Statischer Scan über `src/input/**` nach Importen von `phaser`, `src/scenes/**`,
  `src/systems/**`, `src/render3d/**`.
- Pfad-Report: TouchState-Puffer (set/get/reset) → InputState-Aggregation → InputFrame.
- Exit 0 ⟺ alle Snapshot-Pfad-Dateien (InputState.ts, TouchState.ts, Gamepad.ts) frameworkfrei.

Vorher-Lauf (rc=1, erwartungsgemäß):
`~/games/.evidence/m11-input-simframe/m11-input-simframe-audit-before.json`

| Datei | Rolle | frameworkfrei | Befund |
|---|---|---|---|
| src/input/InputState.ts | snapshot-path | ✅ | keine Framework-Importe |
| src/input/TouchState.ts | snapshot-path | ✅ | keine Framework-Importe |
| src/input/Gamepad.ts | snapshot-path | ❌ | Zeile 1: `import type Phaser from "phaser"` |
| src/input/TouchControls.ts | adapter | ❌ (erlaubt) | Zeile 1: `import Phaser from "phaser"` (Visual-/DOM-Griff) |

## K2 Befundbewertung (Snapshot-Pipeline vs. Framework-Griff)

**F1 — Gamepad.ts, `readSceneGamepad(scene: Phaser.Scene)`.** Der Lesepfad selbst ist
bereits frameworkfrei: `readNavigatorGamepad()` liest nur `navigator.getGamepads()` und
`snapshotFromPad()` macht aus `PadLike` (struktureller Typ) den reinen Snapshot. Der
Phaser-Bezug ist (a) der **type-only** Import in Zeile 1 und (b) der Parameter-Typ
`Phaser.Scene` nur für den Plugin-Fallback (`scene.input.gamepad.pad1..4`), der nur
greift, wenn die Browser-API fehlt (eingebettete WebViews). *Hebel:* import streichen,
`readSceneGamepad` nimmt einen strukturellen `PadSceneLike { input?: { gamepad?: … } }` —
Szenen bleiben Aufrufer, ohne dass der Snapshot-Pfad phaser sieht. Verhalten bitgleich
(Reihenfolge navigator-first → Plugin-Fallback unverändert).

**F2 — TouchControls.ts, `update()`/Gesten-Handler.** Der Framework-Griff hier ist
ausschließlich Darstellung/DOM: `scene.scale`, `scene.game.canvas`,
`scene.add.graphics/rectangle/container`, `scene.time.delayedCall`, `scene.input.on`.
Die Datenerzeugung für den Snapshot läuft über die reinen Pufferfunktionen
`setTouchSnapshot`/`resetTouchSnapshot` (Werte werden kopiert und auf [-1,1] geklemmt);
Feel-Filter (Deadzone-Px, 8-Richtungs-Sektor, Sektor-Hysterese, Output-Epsilon) formen
nur die Ausgabe und liegen mit den Konstanten in der Adapter-Schicht. Kein Phaser-Wert
fließt in den Snapshot — `TouchSnapshot { active, x, y, pause }` ist reines Datenrecht.
*Hebel:* keiner nötig; Adaptermuster ist bereits realisiert (Griff in der
TouchControls-Schicht, Daten in TouchState). Der Audit markiert die Datei als
`role: adapter` und gate't sie nicht.

**F3 — TouchState.ts / InputState.ts.** Bereits sauber: keine Importe außer
Typ-Import `TouchSnapshot` aus InputState (TouchState) bzw. gar keine (InputState).
Deadzone-/Hysterese-Konstanten (`TOUCH_DEADZONE` 0.12, `TOUCH_RELEASE_DEADZONE` 0.75×,
`PAD_DEADZONE` 0.18) und Sektor-/Hysterese-Konstanten (Gamepad `STICK_*`, TouchControls
`SECTOR_*`, `DEADZONE_FRACTION` 0.16) bleiben unangetastet.

**Nicht betroffen (keine Hebel):** `src/scenes/Run.ts` (liest `getTouchSnapshot()` und
`readSceneGamepad(this)` — Aufrufer, keine Änderung nötig), `src/scenes/UI.ts`
(instanziiert TouchControls — Adapter-Nutzung), Menü-Szenen (nutzen InputState.update).

## K3 Minimal-Trennung

Umsetzung: nur `src/input/Gamepad.ts` — `import type Phaser` entfernt, stattdessen
struktureller `PadSceneLike`-Typ für den Plugin-Fallback-Parameter. TouchControls bleibt
Adapter (F2). Diff: 1 Datei, Verhalten bitgleich (Deadzones/Sektoren/Hysterese-Bytes).

## K4 Nachweis

Nachher-Lauf: `~/games/.evidence/m11-input-simframe/m11-input-simframe-audit-after.json`
(exit 0 — Snapshot-Pfad frameworkfrei) und Probe
`~/games/.evidence/m11-input-simframe/m11-input-simframe-probe.json`
(`--probe`: rolldown-Bundle von InputState+TouchState+Gamepad in Memory, synthetischer
Touch-(0.9, 0.9, pause) und Pad-(axes 0.8/-0.4, A/Start)-Snapshot → InputFrame, ohne
Phaser-Instanz, Bundle referenziert kein phaser, 9 Checks PASS).

## Messwerte / Verhalten (bitgleich)

- Touch: (0.9, 0.9) → Hysterese-Remap auf Einheitsvektor (0.7071, 0.7071); Pause-Flanke
  einmal (frame 1 true, frame 2 false).
- Pad: axes (0.8, −0.4) → radiale Deadzone-Remap via `applyDeadzone(…, 0.18)` — identisch
  zum Vorher-Wert; confirm/pause-Flanken je einmal.

## Belege

- Vorher: `~/games/.evidence/m11-input-simframe/m11-input-simframe-audit-before.json` (rc=1)
- Nachher: `~/games/.evidence/m11-input-simframe/m11-input-simframe-audit-after.json` (rc=0)
- Probe: `~/games/.evidence/m11-input-simframe/m11-input-simframe-probe.json` (rc=0)

## Offene Punkte

- `TouchControls.ts` bleibt bewusst der einzige Phaser-Import in src/input (Adapter).
  Die v2-Lane (Three.js) kann dieselbe reine Datenkette (TouchState → InputState →
  InputFrame) ohne Änderung übernehmen.
- Das Plugin-Fallback in `readSceneGamepad` ist strukturell getippt; ein echter
  Phaser-Typ-Check passiert damit nur noch an der Aufruferstelle in den Szenen.
