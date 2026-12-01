# m11-ui-pause-hauptmenue-repeat

Ziel: Den in `docs/lanes/m11-ui-pause-padrepeat.md` (Abschnitt "Offene Punkte /
Grenzen") belegten Rest schliessen — das **Pausen-Hauptmenue**
(FORTSETZEN/OPTIONEN/AUFGABE) laeuft dort weiter ueber Flanken-Actions +
`menuRepeatTick`, ein gehaltener Stick wiederholt nicht, und nach dem Schliessen
des Options-Overlays mit gehaltenem Stick bleibt das Hauptmenue bis zum
Loslassen still. Soll: dieselbe Repeat-/Sync-Semantik (`MenuPadNav` +
`menuPadStep` + `syncMenuPadNav` + `primeMenuPadNav`) wie Titel/Options-Overlay,
ohne das Options-Overlay-Verhalten zu aendern.

Tabu: alles ausser `src/scenes/UI.ts` + eigene Dateien (kein `Title.ts`, kein
`src/input/**`, kein `src/ui/**`).

## K0 VERIFY-FIRST (dieser Commit)

Vorlane-Merge liegt vor:

- `git log --oneline -5 -- src/scenes/UI.ts` → Kopf
  `cdecbf5b6 M6-m11-ui-pause-padrepeat: #32464 K2 Fix Pausen-Optionsmenue mit gehaltenem Pad (handlePadFrame + Prime)`.
- `git merge-base --is-ancestor cdecbf5b6 HEAD` → rc=0 (ANCESTOR_OK).
- Der **Options**-Pfad nutzt seit dem Merge `this.options.handlePadFrame(held, now)`
  (UI.ts:1071) und liegt vor dem „keine Aktion"-Fruehreturn.

Der offene Pfad ist im Code weiter vorhanden (Stand `cdecbf5b6`):

| Stelle | Code | Befund |
|---|---|---|
| UI.ts:355-362 | `pausePadRepeat: Record<dir, MenuRepeatState>` | eigener Repeat-Zustand, NICHT `MenuPadNav` |
| UI.ts:1064-1065 | `fire = (dir) => menuRepeatTick(this.pausePadRepeat[dir], a[dir] === true, now)` | Kanal wird mit der **Flanke** `a[dir]` getickt — `InputState.update` liefert nur die Press-Flanke (InputState.ts:378-388), d. h. `held` ist jeden Folgeframe false → `menuRepeatTick` setzt zurueck → genau 1 Schritt pro Press |
| UI.ts:1066 | `fired = { up: fire("up"), … }` | vier Kanaele, aber alle flanken-getickt |
| UI.ts:1067-1071 | `if (this.options.visible) { options.handlePadFrame(held, now); return; }` | Overlay konsumiert den Frame; die Pausen-Kanaele werden in dieser Zeit **nicht** gesynct (kein `syncMenuPadNav`) |
| UI.ts:1092-1101 | `if (s.paused) { … if (fired.up) … if (confirmEdge) activatePauseButton() }` | Pausen-Hauptmenue reagiert nur auf `fired` (Flanken-Ergebnis) |
| UI.ts:800-806 | `resetPausePadRepeat()` | Reset nur bei Pause-Wechsel (`onPauseChanged`, UI.ts:1205-1208); beim Overlay-Close kein Sync |

Folge (in der Vorlane als Grenze dokumentiert, hier im Code bestaetigt): ein
1,2-s-Stick im Pausen-Hauptmenue wiederholt nicht, und nach Options-Close mit
gehaltenem Stick bleibt das Hauptmenue still, weil `a[dir]` ohne neuen Press
false ist. Der Fix ist damit nicht durch den Vorlane-Merge erledigt.

Beleg-Kommando (Wiederholung):
`grep -n "pausePadRepeat\|menuRepeatTick(this.pausePadRepeat" src/scenes/UI.ts`

## K3 Vorher-Probe (dieser Commit, vor dem Fix)

`scripts/m11-ui-pause-hauptmenue-repeat-probe.mjs` (Grenzen VOR der Messung im
Skriptkopf fixiert): synthetisches Gamepad (`navigator.getGamepads` gemockt),
Spiel per Tastatur starten, Pause per Pad-Start, dann deterministische
Pad-/Stick-Sequenzen auf dem Pausen-Hauptmenue.

| Messung (Land `vorher`) | Wert | Grenze vorher |
|---|---|---|
| Fokus-Wechsel in 1,2 s gehaltenem Stick (HOLD) | **1** | <= 1 |
| Einzel-Tap 60 ms (TAP) | 1 | === 1 |
| Wechsel nach Loslassen (500 ms, RELEASE) | 0 | === 0 |
| neuer Press nach Loslassen feuert | 1 | — |
| Options-Overlay oeffnet pro A-Zyklus (CONFIRM) | 1 | === 1 |
| Fokus-Wechsel in 1,2 s nach Overlay-Close mit gehaltenem Stick (RETURN) | **0** (still) | === 0 |
| Sim-Zeit-Delta waehrend Pause | 0 | === 0 |
| JS-Fehler | 0 | === 0 |

Beleg: `~/games/.evidence/m11-ui-pause-hauptmenue-repeat/vorher/probe-vorher.json`,
Shots `shots/abnahme/m11-ui-pause-hauptmenue-repeat-vorher-{640x360,1280x720}.png`.
Damit ist der in der Vorlane dokumentierte Rest am Ist-Stand reproduziert:
HOLD=1 (Flanke) und RETURN=0 (still bis Loslassen).

## K1 Fix (Commits 377d0810 + 6513e9c1)

Nur `src/scenes/UI.ts`:

- Der Pausen-Zweig nutzt jetzt die **Kern-Navigation** statt eigener Kanaele:
  `this.pauseNav: MenuPadNav` + `menuPadStep(this.pauseNav, held, now)` (wie
  `Title.ts`), Fokus-Delta ueber `menuPadFocusDelta`. `held` kommt aus
  `readGamepadMoveActions(snap)` (gehaltene Richtungen, Stick + D-Pad-Buttons).
- Der Repeat-Takt kommt ausschliesslich aus `MENU_REPEAT_FIRST_MS` (200) /
  `MENU_REPEAT_NEXT_MS` (100) im Kern — keine neuen Magic Numbers in UI.ts.
- Flanken-Pfad bleibt: kurze Taps (60 ms, ein Frame) feuern sofort; Tastatur
  laeuft unveraendert ueber `onKey`; die Listen-Overlays (Level-Up/Truhe)
  nutzen weiter ihre `a`-Flanken.
- Die Nav wird **jeden Frame** getickt (`navAction` vor dem
  „keine Aktion“-Fruehreturn). Ohne diesen Tick blieb der Kanal nach dem
  Loslassen „held“ mit alter `lastFireMs` und holte beim naechsten Press
  mehrere Schritte nach — die Nachher-Probe hat das belegt (Tap nach
  1,2-s-Hold = 4 Schritte statt 1), der Nachtrag-commit behebt es.
- Options-Overlay-Pfad unveraendert: `handlePadFrame(held, now)` vor dem
  Fruehreturn, Prime beim Oeffnen (`options.open(this.lastPadHeld)`).

## K2 Overlay-Rueckkehr + Tests (Commit 556abc5d)

- Solange ein Overlay offen ist (`options` / Level-Up / Truhe), wird die
  Pausen-Navigation mit `syncMenuPadNav(pauseNav, held)` gesynct (Kanaele
  zurueck, Confirm/Back als Flanke verbraucht).
- Beim ersten Live-Frame danach primet `primeMenuPadNav(pauseNav, held, now)`:
  ein gehaltener Stick loest **keinen Sofort-Schritt** aus (Flanke konsumiert),
  der Repeat laeuft nach 200 ms weiter (**kein Stillstand**). Ohne Prime wuerde
  der gehaltene Stick sofort feuern (Regressionstest pinnt das).
- `onPauseChanged` resettet die Nav (`resetMenuPadNav` + Prime-Flag).
- `tests/ui-pause-hauptmenue-repeat.test.ts` (14 Faelle, gruen): Repeat-Takt
  200/100 ms (>= 8 Schritte in 1,2 s, erster sofort), Loslass-Reset + neuer
  Press sofort, 60-ms-Tap = genau 1 Schritt und danach Ruhe, max. 1 Aktion je
  Frame, Pad-D-Pad ueber denselben Held-Pfad, Overlay-Rueckkehr (kein
  Sofort-Schritt / kein Stillstand / Loslass danach wieder genau 1),
  Quelltext-Pins (menuPadStep(held), sync+prime Reihenfolge, Nav-Tick vor dem
  Fruehreturn, Options-Pfad unveraendert, keine eigenen Takt-Konstanten).

## K3 Nachher-Probe (dieser Commit)

Gleiche Probe (`--tag nachher`) gegen den Fix-Stand:

| Messung | Vorher | Nachher |
|---|---|---|
| Fokus-Wechsel in 1,2 s gehaltenem Stick (HOLD) | 1 | **11** (Abstand 100/116 ms, erster nach 200 ms) |
| Einzel-Tap 60 ms (TAP) | 1 | 1 |
| Wechsel nach Loslassen 500 ms (RELEASE) | 0 | 0 |
| neuer Press nach Loslassen | 1 | 1 |
| Options-Overlay oeffnet pro A-Zyklus (CONFIRM) | 1 | 1 |
| Fokus-Wechsel in 1,2 s nach Overlay-Close mit gehaltenem Stick (RETURN) | 0 (still) | **11**, erster nach **159 ms** (kein Sofort-Schritt) |
| Overlay bleibt nach Close zu | ja | ja |
| Sim-Zeit-Delta waehrend Pause | 0 | 0 |
| JS-Fehler | 0 | 0 |

Beleg: `~/games/.evidence/m11-ui-pause-hauptmenue-repeat/nachher/probe-nachher.json`.
Der erste Nachher-Lauf war rot (TapSteps/RepressSteps = 4) — Ursache war der
fehlende Nav-Tick nach dem Loslassen (Catch-up, siehe K1); nach dem Nachtrag
ist der Lauf gruen (1 Wiederholung der Messung, keine Grenze nachjustiert).

## K4 Sicht (Commit 107d9a8aa)

- `shots/abnahme/m11-ui-pause-hauptmenue-repeat-nachher-640x360.png`: nach
  1,2 s gehaltenem Stick steht die Markierung auf **AUFGABE** (11 Schritte ab
  FORTSETZEN) — Rahmen in Laternenfarbe + amber Label, Footer/Fokus sichtbar,
  kein Clipping.
- `shots/abnahme/m11-ui-pause-hauptmenue-repeat-nachher-1280x720.png`: nach
  Options-Close mit weiter gehaltenem Stick ist das Overlay **zu** und die
  Markierung auf **AUFGABE** weitergelaufen (Rueckkehr ab OPTIONEN) — kein
  Sofort-Sprung auf OPTIONEN, Markierung sichtbar mitgelaufen.
- Vergleich `vorher-640x360`: nach 1,2 s haengt die Markierung auf
  **OPTIONEN** (genau 1 Flanken-Schritt) — der Unterschied ist im Bildpaar
  sichtbar (1 vs 11 Schritte).

## K5 Gates (dieser Commit)

- `npx tsc --noEmit` rc=0
- `npm run build` rc=0 (Log `~/tmp/m11-ui-pause-hauptmenue-repeat/k5-build.log`)
- `npm test` rc=0: **541 Dateien, 5728 Tests gruen** (Log
  `~/tmp/m11-ui-pause-hauptmenue-repeat/k5-test2.log`). Erster Full-Lauf hatte
  1 roten Fremdtest (`src/worldgen/terrain.test.ts`, TestTimeout 5000 ms bei
  541 parallelen Workern); der Test ist in Isolation gruen (9/9) und von dieser
  Lane nicht beruehrt (`src/worldgen/**` nicht im Diff) — Wiederholung des
  Full-Laufs gruen.
- Neue Tests: `tests/ui-pause-hauptmenue-repeat.test.ts` 14/14; bestehende
  UI-/Menue-Tests unveraendert gruen (`m11-ui-pause-padrepeat`,
  `m11-ui-gamepad-menues`, `ui-pause-quality`, `esc-pause`, `pad-start-pause`,
  `pause-freeze`: 74/74).
- Diff nur `src/scenes/UI.ts` + eigene Dateien (Test, Probe, Lane-Doku,
  Abnahme-Shots). Kein `Title.ts`, kein `src/input/**`, kein `src/ui/**`.

## Ergebnis / Grenzen

- Pausen-Hauptmenue wiederholt jetzt wie Titel/Options-Overlay: gehaltener
  Stick 11 Schritte in 1,2 s (vorher 1); nach Options-Close mit gehaltenem
  Stick kein Stillstand (11 Schritte, erster nach 159 ms) und kein
  Doppel-Schritt; Loslassen setzt zurueck (Tap danach wieder genau 1).
- Options-Overlay-Verhalten unveraendert (`handlePadFrame(held, now)` +
  Prime beim Oeffnen), Pause-Gate unveraendert (Sim-Zeit-Delta 0).
- Tastatur-Pfad (`onKey`, `ev.repeat`-Filter) bewusst unveraendert; Level-Up-
  und Truhen-Overlay nutzen weiter ihre Flanken (nicht Teil des Auftrags).
- Belege: `~/games/.evidence/m11-ui-pause-hauptmenue-repeat/{vorher,nachher}/`.
