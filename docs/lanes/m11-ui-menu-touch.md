# Lane m11-ui-menu-touch — Menü-Usability Touch (Vorrat-Job)

Ziel: Hit-Zonen, Repeat-Raten und Button-Zustände der Menüs (Titel/Optionen/Pause) gegen
Doms Redmi-Pad-Situation prüfen und fixen. Rahmen: MIN_TOUCH_SIZE = 44 logische px
(`src/ui/touch-targets.ts`), View logisch immer 640x360 (`logic/view.ts`: Höhe 360,
Scale = floor(GeräteHöhe/360)). Auflösungen im Audit: 360p (scale 1), 1080p (scale 3,
Redmi-Pad-Klasse), 4K (scale 6). Physische Touchgröße = logisch × scale.

Belege (außerhalb git, Dom 27.11.): `~/games/.evidence/m11-ui-menu-touch/`.

## K1 — Ist-Audit (#15196)

Skript: `~/tmp/m11-ui-menu-touch/audit.test.ts` (läuft via vitest, ruft das ECHTE
`fitTouchRect` aus `src/ui/touch-targets.ts`); Szenen-Geometrie aus Title/UI/Results/
Credits/CharSelect ausgelesen (nur Lesezugriff — Szenen fremd-claimed).
Beleg: `~/games/.evidence/m11-ui-menu-touch/m11-ui-menu-touch-before.json`.

Ergebnis (Zonen = interaktive Aktionsflächen; passiver Klick-Blocker und die
Arrow-Klassifikationsregion zählen nicht als Zonen):

| Element | Quelle | logische Zone | 360p physisch | 1080p physisch | 4K physisch | ≥44x44? |
|---|---|---|---|---|---|---|
| Title START/OPTIONEN/CREDITS | createMenuButton 96–108 × 22 | 44 hoch (fitTouchRect) | 132 | 132 | 264 | ✅ |
| Title VOLLBILD (92×18) | createMenuButton | 92×44, in View geklemmt | 92×44 | 276×132 | 552×264 | ✅ |
| Pause FORTSETZEN/OPTIONEN/AUFGABE | createMenuButton h20 | 44 hoch | 132 | 132 | 264 | ✅ |
| Results NEUE RUNDE/TITEL (h20) | createMenuButton | 44 hoch | 132 | 132 | 264 | ✅ |
| Credits ZURÜCK (116×22) | createMenuButton | 44 hoch | 132 | 132 | 264 | ✅ |
| CharSelect ZURÜCK/START (h18) | createMenuButton | 44 hoch | 132 | 132 | 264 | ✅ |
| **Options-Zeile 0–5 (je 520×20)** | options-menu.ts rowZone — **ohne fitTouchRect** | 20 hoch | 60 px ≈ 7,2 mm | 60 | 120 | ❌ 6×3 = 18 Zonen < 44 |

- `summary`: zonesTotal 54, zonesBelowMin **18**, überlappende Aktions-Zonen **0**.
- createMenuButton/createHitZone sind per Konstruktion ≥44x44 (fitTouchRect-Minimum) — kein Fixbedarf in `menu.ts`.
- Options-Pfeil „<“-Senk-Region (arrowHitDelta, ±ARROW_HIT_TOLERANCE_PX = 22 → 44 breit,
  aber nur Zeilenhöhe 20 hoch) ist innerhalb der unterschleifigen Zeilenflächen.

### Befund (nur per Pitch-Relayout fixbar — bewusst NICHT gemacht)

Sechs Zeilen bei Pitch 20 können niemals disjoint 44 px hohe Zonen tragen (6×44 > 120 px
Listenhöhe). Ein Pitch-Relayout (44 px) würde Rahmen/Kopf/Fuß des Options-Panels
umbauen, läuft aber in fremd-claimed Screenshot-/Quelltext-Assertions
(tests/menu-touch-targets.test.ts verlangt u. a. `ROW_PITCH` in options-menu.ts und
tests/ui-pause-quality.test.ts pinnt das Pause-Layout) — tests/** sind blockiert.
Gewählter Hebel (K2): die 6 Zeilen-Zonen werden zu EINER verbundenen Listen-Zone
(520×120 ≥ 44x44, disjoint zu allem) mit Nearest-Row-Zuordnung — Optik unverändert,
jeder Tap trifft deterministisch die nächstgelegene Zeile.
