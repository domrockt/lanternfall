# m11-ui-pause-padrepeat

Bedarf (`.dispatch/requests.md` 13:35Z, Lane `m11-ui-gamepad-menues`): Im
**Pausen-Optionsmenue** reichte `src/scenes/UI.ts` (`handlePad`) nur die
Flanken-Actions (`this.pad.update(...).actions`) an `OptionsMenu.handlePad`
weiter. `menuPadStep` (Kern) tickt seinen Repeat aber aus dem **gehaltenen**
Zustand — Flanken erzeugen genau einen Schritt pro Stick-Press. Folge: Pad-Spieler
mussten im Pausenmenue den Stick je Eintrag neu antippen; Titel-/Credits-Optionen
liefen seit dem Merge der Nachbar-Lane (`c71e3016`) bereits mit Repeat.

## K1 Vorher-Probe (Commit c6dc7dd1)

`scripts/m11-ui-pause-padrepeat-probe.mjs`: synthetisches Gamepad
(`navigator.getGamepads` gemockt), Spiel per Tastatur starten, Pause per Pad-Start,
Pausen-Fokus auf OPTIONEN, A oeffnet das Options-Overlay, dann Stick 1,2 s
gehalten. Grenzen standen VOR der Messung im Skriptkopf.

| Messung | Vorher |
|---|---|
| Fokus-Wechsel Pausen-Optionsmenue in 1,2 s gehaltenem Stick | **1** |
| Kontrolle Titel-Optionsmenue, gleicher Stick | 11 |
| Einzel-Tap (60 ms) im Pausen-Optionsmenue | 1 |
| Sim-Zeit-Delta bei offenem Pausen-Optionsmenue | 0 (Pause-Gate haelt) |
| JS-Fehler | 0 |

Beleg: `~/games/.evidence/m11-ui-pause-padrepeat/vorher/probe-vorher.json`,
`shots/abnahme/m11-ui-pause-padrepeat-vorher-640x360.png`,
`shots/abnahme/m11-ui-pause-padrepeat-vorher-1280x720.png`.

## K2 Fix (Commit cdecbf5b)

Nur `src/scenes/UI.ts`:

- `handlePad` liest den Snapshot einmal (`readSceneGamepad`) und bildet daraus
  `readGamepadMoveActions(snap)` = gehaltene Aktionen (`held`).
- Der Options-Pfad ruft `this.options.handlePadFrame(held, now)` und liegt jetzt
  **vor** dem „keine Aktion“-Fruehreturn (`const any = ...`), damit ein
  gehaltener Stick jeden Frame den Repeat-Kanal tickt.
- `this.lastPadHeld` wird jeden Frame gepflegt; die drei Oeffnen-Stellen
  (Pausen-Knopf, `activatePauseButton`, Taste O) primen mit
  `options.open(this.lastPadHeld)` — wie `Title.ts` (`openOptions` mit
  `this.lastHeld`). Ohne Prime wuerde ein zum Oeffnen gehaltenes A sofort den
  ersten Optionswert aendern (Flanke war vorher implizit weg).
- Options-Logik (`src/ui/options-menu.ts`, `src/ui/menu-core.ts`), Layout, Sound,
  Pause-Gate und andere Szenen unveraendert.

Probe-Anpassung (Werkzeug, keine Produktwirkung): Timeouts fuer Titel-/
Szenenwechsel von 8 s auf 20–30 s. Unter Parallel-Lane-Last brauchte der
Titel-Start gemessen 5–6 s, `startRun` aus `harness.mjs` lief mit 8 s in den
Timeout (2 Fehlversuche ohne Messung, danach 1 gueltiger Lauf).

## K3 Test (Commit 0e5527b6)

`tests/m11-ui-pause-padrepeat.test.ts` (6 Faelle, gruen):

- (a) gehaltener Stick 1,2 s am `OptionsMenu` ueber
  `readGamepadMoveActions(Snapshot)` → >= 8 Zeilenwechsel, erster sofort,
  Folgeschritte >= 3 Frames auseinander (kein Doppel); 2-s-Lauf >= 12 Schritte.
- (b) Flanken-Action (1 Frame true, dann losgelassen) = genau 1 Wechsel;
  kurzer Tap (60 ms) = genau 1 Wechsel.
- (c) Pause-Gate: `UI.ts` nutzt `handlePadFrame(held, now)`, ruft nicht mehr
  `handlePad(a)`, der Aufruf liegt vor dem Fruehreturn, der Options-Zweig
  resumt/pausiert nicht; Oeffnen mit gehaltenem A aendert keinen Wert (Prime,
  3 Oeffnen-Stellen gepinnt).
- Bestehende Pause-Tests bleiben gruen: `pause-freeze`, `pad-start-pause`,
  `esc-pause`, `m11-ui-gamepad-menues` (50/50).

## K4 Nachher + Abnahme (dieser Commit)

Gleiche Probe (`--tag nachher`) gegen denselben Stand:

| Messung | Vorher | Nachher |
|---|---|---|
| Fokus-Wechsel Pausen-Optionsmenue in 1,2 s | 1 | **12** (Lauf 1), **11** (Lauf 2 nach Review-Nit) — Abstand 93–104 ms |
| Kontrolle Titel-Optionsmenue | 11 | 11 (beide Laeufe, unveraendert) |
| Einzel-Tap im Pausen-Optionsmenue | 1 | 1 |
| Sim-Zeit-Delta (Pause-Gate) | 0 | 0 |
| Pausen-Overlay sichtbar hinter Options | ja | ja |
| JS-Fehler | 0 | 0 |

Belege: `~/games/.evidence/m11-ui-pause-padrepeat/nachher/probe-nachher.json`
(zweiter Lauf ueberschreibt dasselbe JSON; Logs
`~/tmp/m11-ui-pause-padrepeat/k4-nachher3.log` = 12, `k4-nachher4.log` = 11),
`shots/abnahme/m11-ui-pause-padrepeat-nachher-640x360.png`,
`shots/abnahme/m11-ui-pause-padrepeat-nachher-1280x720.png`
(1280x720 und 640x360: Rahmen zentriert, 8 Zeilen + Footer, kein Clipping).

Gates:

- `npx tsc --noEmit` rc=0
- `npm run build` rc=0 (Log `~/tmp/m11-ui-pause-padrepeat/k4-build2.log`)
- `npm test` rc=0: 530 Files, 5595 Tests gruen (Log
  `~/tmp/m11-ui-pause-padrepeat/k4-test.log`)
- Probe nachher: alle Gates PASS, 0 JS-Fehler
- Diff nur `src/scenes/UI.ts` + eigene Test-/Probe-/Doku-/Shot-Dateien

## Review (reviewer, PASS)

Urteil PASS (530 Files / 5595 Tests, tsc rc=0, Evidenz gegengeprueft; keine
blockierenden Befunde). Uebernommen:

- Held-Actions werden nur noch in Pause-/Overlay-Frames abgeleitet
  (`s.paused || this.options.visible`), damit Gameplay-Frames keine zusaetzliche
  `ActionState`-Allokation pro Frame zahlen (AGENTS „keine Allokationen im
  Frame“). Commit 15c9cbc54.
- Source-Pins robuster: `handlePadFrame(held ?? this.lastPadHeld, now)`,
  Oeffnen-Stellen `>= 3` statt `=== 3`; Test-Strings nachgezogen
  (Commit 3d5e655a3), danach Nachher-Probe erneut: 11 Wechsel/1,2 s, alle Gates
  PASS, 0 JS-Fehler.

Nicht umgesetzt (bewusst, Karte bleibt klein):

- Die 4 Verhaltenstests pinnen den Widget-Vertrag (`OptionsMenu.handlePadFrame`);
  der Regressionsschutz fuer die UI.ts-Verdrahtung ist die Source-Assertion
  plus die In-Game-Probe. Eine testbare Extraktion der Entscheidung aus
  `handlePad` waere ein eigener Umbau (nicht Teil dieses Tickets).
- „Pausen-Hauptmenue bleibt nach Options-Close mit gehaltenem Stick still“ ist
  weiterhin ungetestet (Verhalten unveraendert, Flanken-Pfad).

## Offene Punkte / Grenzen

- Der Pausen-Hauptmenue-Pfad (FORTSETZEN/OPTIONEN/AUFGABE) laeuft bewusst
  weiter ueber Flanken + `menuRepeatTick` (eigene Kanaele, seit m10 unveraendert);
  dieses Ticket betrifft nur das Options-Overlay. Ein 1,2-s-Stick im
  Pausen-Hauptmenue wiederholt dort weiterhin nur bei neuem Press — nicht Teil
  des Auftrags.
- Nach dem Schliessen des Options-Overlays mit gehaltenem Stick bleibt das
  Pausen-Hauptmenue bis zum Loslassen still (Flanken-Pfad, unveraendertes
  Verhalten; der Titel nutzt dort `syncMenuPadNav`, UI nicht).

## Merge auf main (9835bc536, 2026-12-01)

Ops-Nachzug zu Vera: der Fastpath `fd2d567d9` hatte nur `af194d716` gemergt;
die Lane-Spitze (K2-/K3-Followups, K4-Nachtrag) fehlte. Die Lane wurde auf main
(`d966380ca`) rebased und dann `--no-ff` gemergt (Merge `9835bc536`).

Konfliktaufloesung `src/scenes/UI.ts` — beide Semantiken bleiben:

- Options-Overlay-Repeat (diese Lane): Held wird nur in Pause-/Overlay-Frames
  abgeleitet (`heldNow = s.paused || overlayOpen ? readGamepadMoveActions(snap)
  : null`), aufgeloest als `const held: ActionState = heldNow ?? this.lastPadHeld`;
  `options.handlePadFrame(held, now)` steht weiter vor dem „keine Aktion“-
  Fruehreturn, `lastPadHeld` wird an allen Oeffnen-Stellen geprimt.
- Pausen-Hauptmenue-Repeat/Sync (Folge-Lane `m11-ui-pause-hauptmenue-repeat`,
  `05534eb82`): `syncMenuPadNav` (Overlay konsumiert), `primeMenuPadNav`
  (Rueckkehr) und `menuPadStep` jeden Frame sind unveraendert uebernommen.
- Damit steht der Fallback `held ?? this.lastPadHeld` einmal zentral in der
  Aufloesung statt inline im Options-Aufruf (gleicher Wert, keine
  Verhaltensaenderung).

Zwei Source-Pins wurden an die gemergte Form angepasst (ein Fix-Commit
`58b44720`, Verhaltens-Pins unveraendert):
`tests/ui-pause-hauptmenue-repeat.test.ts` (Variablenform des Held-Pfads) und
`tests/m11-ui-pause-padrepeat.test.ts` (`handlePadFrame(held, now)`).

Der Abschnitt „Offene Punkte“ oben ist damit teilweise ueberholt: das
Pausen-Hauptmenue wiederholt inzwischen (Folge-Lane), und UI.ts synct dort
ebenfalls mit `syncMenuPadNav`.

Gates auf main: `npx tsc --noEmit` rc=0, `npm run build` rc=0, beide
Pad-Repeat-Testdateien 20/20 gruen (Pause/Menue-Umfeld 56/56). Kontroll-Shots
`shots/merge-m11-ui-pause-padrepeat-check-960.png` und
`...-1280.png` (+ Sidecar-JSONs) gesichtet, 0 JS-Fehler, Spielfeld gerendert.
`.lane-done` wurde nicht nach main uebernommen; die Lane-Karten liegen als
`#33282-#33285` auf dem main-Board (`lane #32463-#32466`).
