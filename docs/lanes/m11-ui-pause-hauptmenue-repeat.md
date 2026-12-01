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

## K1 Fix (folgt)

(Pending — Karte #32935.)

