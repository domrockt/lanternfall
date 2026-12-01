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
