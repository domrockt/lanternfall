# Lane m11-ui-gamepad-menues — Gamepad in Titel, Credits, Optionen

Stand: 2026-12-01. Worktree `lf-lanes/m11-ui-gamepad-menues`, Branch `m11-ui-gamepad-menues`.
Ziel (ACCEPTANCE „Offene Punkte: Menüs ohne Gamepad“): Titel, Credits und Optionen
mit D-Pad/Stick (Repeat-Takt wie `MENU_REPEAT_FIRST_MS`/`MENU_REPEAT_NEXT_MS`),
A = bestätigen, B = zurück; Tastatur/Maus unverändert.

## K1 VORHER — Messung (`scripts/m11-ui-gamepad-menues-probe.mjs`)

Synthetisches Pad (`navigator.getGamepads`-Mock, 17 Buttons, Achsen 0/1),
headless Chromium 640x360, Seed 7. Frame-Zählung per rAF-Protokoll; Abstand
zweier Fokuswechsel < 45 ms gilt als Doppel-Trigger (Repeat-Schritte ~100 ms
zählen nicht). Gates VOR der Messung festgelegt (siehe Skript-Kopf):
Fokus <= 2 Frames, 0 Doppel-Trigger, **>= 8 Schritte in 2 s gehaltenem Stick
(Repeat aktiv)**, A/B wirken, 0 JS-Fehler.

| Messung | Ist (vorher) | Gate | Urteil |
|---|---|---|---|
| Titel: D-Pad rechts bis Fokus 0→1 | 1–2 Frames | <= 2 | OK |
| Titel: gehaltener Stick rechts, 2 s | **1 Schritt** | >= 8 | **FAIL** |
| Titel: Doppel-Trigger (< 45 ms) | 0 | 0 | OK |
| Titel: A auf START → CharSelect | ja (1 Frame) | ja | OK |
| Credits: per Pad öffnen | ja | ja | OK |
| Credits: A → Titel | ja (3 Frames) | ja | OK |
| Credits: B → Titel | ja (4 Frames) | ja | OK |
| Optionen: D-Pad down 0→1 | 1 Frame | <= 2 | OK |
| Optionen: gehaltener Stick down, 2 s | **1 Schritt** | >= 8 | **FAIL** |
| Optionen: Doppel-Trigger | 0 | 0 | OK |
| Optionen: A ändert MUSIK (0,55→0,70) | ja | ja | OK |
| Optionen: B schließt | ja | ja | OK |
| JS-Fehler | 0 | 0 | OK |

**Befund:** Die Szenen sind bereits pad-fähig (m10-gamepad-nav-scenes-r2):
Fokus, A und B funktionieren. Es fehlt der **Wiederhol-Takt**: Titel und
Optionen bekommen in `update()` nur die *Flanken*-Actions aus
`InputState.update()`; `menuRepeatTick`/`handlePadFrame` sehen eine gehaltene
Richtung deshalb nur im Press-Frame (`held` fällt im Folgeframe auf false).
Ein gehaltener Stick/D-Pad bewegt den Fokus genau einen Schritt — 2 s Halten
ergibt 1 statt ~19 Schritten. Credits hat nur einen Knopf (A/B reichen).

Belege: `~/games/.evidence/m11-ui-gamepad-menues/vorher/probe-vorher.json`,
`title-fokus-640x360.png`, `options-fokus-640x360.png`,
`title-fokus-1280x720.png`, `options-fokus-1280x720.png`;
Abnahme-PNGs `shots/abnahme/m11-ui-gamepad-menues-vorher-{640x360,1280x720}.png`
(Fokus-Ring auf OPTIONEN sichtbar).

## K2 Fix — gemeinsame Pad-Navigation mit Repeat-Takt

- `src/ui/menu-core.ts`: neu `MenuPadNav` + `menuPadStep(nav, held, nowMs)`.
  Erwartet **gehaltene** Aktionen (`readGamepadMoveActions(snapshot)`), tickt je
  Richtung `menuRepeatTick` (Press sofort, 200 ms, dann 100 ms), Confirm/Back
  nur als Flanke, Priorität back > up > down > left > right > confirm und
  **höchstens eine Aktion pro Frame**. `menuPadFocusDelta` (up/left −1,
  down/right +1), `resetMenuPadNav`, `syncMenuPadNav`.
- `src/scenes/Title.ts`: `padArmed` richtet sich jetzt nach *gehaltenen*
  Aktionen; Fokus/Repeat über `menuPadStep`; B ist auf dem Titel ein bewusster
  No-op (kein Elternmenü). Beim Öffnen der Optionen per A wird die gehaltene
  Flanke an `OptionsMenu.open(primeHeld)` übergeben (kein Doppel-Trigger).
- `src/scenes/Credits.ts`: gleiche Anbindung; A = ZURÜCK, B = zurück.
- `src/ui/options-menu.ts`: lokale Repeat-Kanäle durch den gemeinsamen
  `MenuPadNav` ersetzt; `open(primeHeld?)` primed Confirm/Back.
- Tastatur-/Maus-/Touch-Pfade unverändert; `src/ui/menu.ts` bekam nur den
  Re-Export der neuen Kern-Symbole (Adapter-Datei, 8 Zeilen).

## Reviewer-Fix (nach FAIL-Runde 1)

Reviewer-Befunde und Behebung:
1. **Doppel-Trigger beim Öffnen ohne Pad-A** (Pad-B gehalten + `O`/Mausklick
   öffnete und schloss sofort): `Title.openOptions()` primed jetzt **immer**
   den letzten Held-Zustand (`lastHeld`), nicht nur den A-Confirm-Pfad;
   `OptionsMenu.open(primeHeld)` primed Confirm/Back und Richtungen.
2. **Pad-Gate konnte blind machen** (Achsen-Drift > Deadzone blockierte
   `padArmed` dauerhaft): neues `menuPadArmReady(snapshot)` prüft nur
   Knöpfe/D-Pad (0/1/9/12–15), Achsen zählen nicht; beim Scharfschalten
   werden gehaltene Richtungen geprimed (`primeMenuPadNav`, kein Sofort-Schritt).
3. **A-Tap während Richtungs-Repeat ging verloren** (~jeder 6. Tap): die
   Confirm-Flanke wird in Repeat-Frames nicht mehr verbraucht, sondern im
   nächsten ruhigen Frame ausgeliefert (weiterhin max. 1 Aktion/Frame).
Tests decken alle drei Fälle ab (`tests/m11-ui-gamepad-menues.test.ts`,
jetzt 21/21). Probe nach dem Fix unverändert grün (19/19 Schritte, 0 Doppel).

## K4 NACHHER — gleiche Probe (`--tag nachher`)

Gleiche Seite/Vorgehen/Seed wie K1, nur neuer Build. Gates vor der Messung
unverändert.

| Messung | Vorher | Nachher | Gate | Urteil |
|---|---|---|---|---|
| Titel: Fokus-Latenz D-Pad rechts | 1–2 Frames | **1 Frame** | <= 2 | OK |
| Titel: gehaltener Stick rechts, 2 s | 1 Schritt | **19 Schritte** | >= 8 | OK |
| Titel: Doppel-Trigger (< 45 ms) | 0 | **0** | 0 | OK |
| Titel: kleinster Schritt-Abstand | – | 83,4 ms | > 45 | OK |
| Titel: A auf START → CharSelect | ja (1 Frame) | **ja (1 Frame)** | ja | OK |
| Credits: A → Titel / B → Titel | ja (3/4 Frames) | **ja (3/4 Frames)** | ja | OK |
| Optionen: Fokus-Latenz down 0→1 | 1 Frame | **1 Frame** | <= 2 | OK |
| Optionen: gehaltener Stick down, 2 s | 1 Schritt | **19 Schritte** | >= 8 | OK |
| Optionen: Doppel-Trigger | 0 | **0** | 0 | OK |
| Optionen: A ändert MUSIK | ja (0,55→0,70) | **ja (0,55→0,70)** | ja | OK |
| Optionen: B schließt | ja | **ja** | ja | OK |
| JS-Fehler | 0 | **0** | 0 | OK |

Zusätzliche Tore: `npm run build` rc=0, `npm test` **5521/5521** in 522 Dateien,
`npm run verify:menus` **15/15 PASS** (Skript unverändert), `npx tsc --noEmit`
rc=0, `tests/m11-ui-gamepad-menues.test.ts` 17/17.

Belege: `~/games/.evidence/m11-ui-gamepad-menues/nachher/probe-nachher.json`
+ 4 PNGs; Abnahme-PNGs
`shots/abnahme/m11-ui-gamepad-menues-nachher-{640x360,1280x720}.png`.
Art-Director-Sicht (PASS, Note **4/5**): Fokus-Ring (Lantern #FFD77A, 1 px)
auf OPTIONEN (x 264–374/y 247–271) bzw. Optionszeile MUSIK (x 59–579/y 124–140)
klar sichtbar, genau ein Element fokussiert (Kontrast ~11:1), 1280er = exaktes
2×-Nearest der 640er. Drei Politur-Pixel notiert, **nicht gate-relevant**:
Titel-Ring sitzt 2 px zu tief (unten 3 statt 1 px Abstand), je eine untere
Ringecke fehlt, Options-Chevron „>“ berührt den Ring (2 px). Bewusst nicht
nachgebessert (weiche Optik, Note >= 4 erfüllt; Änderung würde den globalen
Button-Rahmen in `src/ui/menu.ts` betreffen — außerhalb dieser Lane).

## Offene Punkte / Folgebedarf

- Pause-Optionen (`src/scenes/UI.ts`, nicht in dieser Lane): reicht weiterhin
  nur Flanken-Actions an `OptionsMenu.handlePad`; der Repeat-Takt greift dort
  nicht. **Keine Regression** (vorher ebenfalls kein Repeat), Fix ist ein
  Drei-Zeiler (`readGamepadMoveActions(snapshot)` + `handlePadFrame`) —
  eingetragen in `/home/ai/games/.dispatch/requests.md`.
- Titel/CharSelect/Results waren schon vor dieser Lane pad-fähig
  (m10-gamepad-nav-scenes-r2); diese Lane schließt die verbliebene Lücke
  „gehaltene Richtung wiederholt nicht“ für Titel/Credits/Optionen.


## Merge nach main (2026-12-01, Argus)

- Rebase auf `main` (`7538c36c`) vor dem Merge: 6 Lane-Commits neu aufgesetzt, Konflikt nur
  in `.opencode/board.json` (main-Stand behalten, Lane-Karten danach per `board_add`
  als #32310-#32314 mit `lane #31146-#31150` neu angelegt).
- Merge-Commit `c71e3016`, `.lane-done` in `190cf2a5` wieder aus main entfernt.
- Build rc=0; Tests `5566/5570` im Parallel-Lauf, die 4 Timeout-Fehler
  (`main-bossmirror-live`, `render3d-simsource-elite`, `worldgen-fels-fuss`,
  `worldgen/terrain`) laufen einzeln grün (28/28) — Last-Flakes, kein Regress.
- Kontroll-Shots nach `--wait 4000`: `shots/merge-m11-ui-gamepad-menues-check-960.png`
  (960x540) und `...-check-1280.png` (1280x720), beide ohne schwarze Flächen im
  Spielfeld, 0 JS-Fehler.
