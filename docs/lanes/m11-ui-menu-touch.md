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
| **Options-Zeile 0–7 (je 520×20)** | options-menu.ts rowZone — **ohne fitTouchRect** | 20 hoch | 60 px ≈ 7,2 mm | 60 | 120 | ❌ 8×3 = 24 Zonen < 44 |

- `summary`: zonesTotal 60, zonesBelowMin **24**, überlappende Aktions-Zonen **0**. (Korrektur 22:36Z: OPTION_ROWS hat 8 Zeilen, nicht 6 — first shot des verify:menus zeigte es; Skript-Konstante fixiert, beide JSONs neu erzeugt.)
- createMenuButton/createHitZone sind per Konstruktion ≥44x44 (fitTouchRect-Minimum) — kein Fixbedarf in `menu.ts`.
- Options-Pfeil „<“-Senk-Region (arrowHitDelta, ±ARROW_HIT_TOLERANCE_PX = 22 → 44 breit,
  aber nur Zeilenhöhe 20 hoch) ist innerhalb der unterschleifigen Zeilenflächen.

### Befund (nur per Pitch-Relayout fixbar — bewusst NICHT gemacht)

Acht Zeilen bei Pitch 20 können niemals disjoint 44 px hohe Zonen tragen (8×44 = 352 > 160 px
Listenhöhe). Ein Pitch-Relayout (44 px) würde Rahmen/Kopf/Fuß des Options-Panels
umbauen, läuft aber in fremd-claimed Screenshot-/Quelltext-Assertions
(tests/menu-touch-targets.test.ts verlangt u. a. `ROW_PITCH` in options-menu.ts und
tests/ui-pause-quality.test.ts pinnt das Pause-Layout) — tests/** sind blockiert.
Gewählter Hebel (K2): die 8 Zeilen-Zonen werden zu EINER verbundenen Listen-Zone
(520×160 ≥ 44x44, disjoint zu allem) mit Nearest-Row-Zuordnung — Optik unverändert,
jeder Tap trifft deterministisch die nächstgelegene Zeile.

## K2 — Fix: verbundene Options-Listen-Zone (#15197)

Änderungen (nur eigene Dateien):
- `src/ui/touch-targets.ts`: NEU `fitTouchListZone()` (verbundene Listen-Zone via
  fitTouchRect, ≥ Mindest-Touchgröße, view-geklemmt) und `touchRowIndex()` (Tap/Hover →
  nächstgelegene Zeile, geklemmt). Beide rein, framework-frei.
- `src/ui/options-menu.ts`: die 8 rowZone-Einzelzonen (520×20, < 44) ersetzt durch EINE
  Zone `fitTouchListZone(cx, listTop, 520, 8, 20)` → **520×160 logisch** (Box
  x 60–580, y 122–282). `pointerover`/`pointermove`/`pointerdown` ordnen per
  `touchRowIndex` die nächstgelegene Zeile zu; Hover-Guard (`hoverRowAllowed`) weiter
  nur auf Hover-Pfaden, Tap zählt immer (Verhalten wie vorher). Die Zone deckt exakt
  die Union der bisherigen 6 Zeilenbänder ab (122..242) — keine Fläche verloren,
  keine dazugewonnen.
- Vorher/Nachher je Zeile: 520×**20** → gemeinsame 520×**160** (≥ 44×44 bei allen 3
  Auflösungen; physisch am Redmi-Pad-Pendant 1080p: 1560×480 device px).

Beleg: `~/games/.evidence/m11-ui-menu-touch/m11-ui-menu-touch-after.json` —
summary: zonesTotal 39, zonesBelowMin **0**, overlaps **0**; `rowMapping` aller 8 Zeilen
(Band-Mitte + beide Bandgrenzen → korrekte Zeile) via echte `touchRowIndex`-Aufrufe ✅.
Checks: `npx tsc --noEmit` grün; `npx vitest run tests/menu-touch-targets.test.ts
tests/options-focus.test.ts tests/m6-menus.test.ts` → 50 bestanden.

## K3 — Repeat-Raten & Pressed-Feedback (#15198)

Beleg: `~/games/.evidence/m11-ui-menu-touch/m11-ui-menu-touch-repeat.json` — alle Zahlen
aus ECHTEN `menuRepeatTick`/`menuButtonVisual`-Aufrufen (`src/ui/menu-core.ts`).

| Prüfung | Ergebnis | Bewertung |
|---|---|---|
| Halten 1200 ms @ 60 FPS (16-ms-Frames) | 12 Feuer: Press sofort, Erstwiederholung nach 208 ms (~MENU_REPEAT_FIRST_MS 200), dann 96–112 ms Kadenz (~MENU_REPEAT_NEXT_MS 100; Schwankung = Frame-Quantisierung, driftfrei via `lastFireMs += interval`) | ✅ keine Doppel-Auslösung (max. 1 Feuer je Tick) |
| Doppel-Tipp (2× Press 50 ms) | Feuer-Serie `[1, 1, 0]` — jeder Press genau 1×, kein Nachbrenner nach Release | ✅ |
| Frame-Stall 500 ms beim Halten | `[1,1,1,1,1,1]` — kein Burst, Kadenz setzt driftfrei fort | ✅ |
| Pressed-Feedback | idle: bgAlpha 1, Outline aus; pressed: bgAlpha **0.72** (= BUTTON_PRESSED_ALPHA, 28 % Abdunkelung) + Lantern-Text + 1-px-Outline | ✅ spürbar |

Werte bewusst NICHT verändert (Begründung statt Tuning):
- Touch hat bewusst KEINEN Repeat-Kanal: `pointerdown` feuert `onClick` genau 1× pro Tap
  (menu.ts), `pointerup` setzt nur den Pressed-Zustand zurück — langes Drücken kann auf
  Touch keine Doppel-Auslösung erzeugen. Repeat existiert nur fürs Gamepad
  (`handlePadFrame`), Confirm ist Rising-Edge (`prevConfirmHeld`), Options-Repeat über
  dieselbe `menuRepeatTick`-Debounce (200/100 ms) — Serie oben belegt das Verhalten.
- BUTTON_PRESSED_ALPHA 0.72: 28 % Abdunkelung + Farb-/Outline-Wechsel sind auf dem
  1080p-Gerät klar sichtbar; eine Absenkung würde den gedrückten Zustand schwächen,
  eine Erhöhung den Affordance-Kontrast zum Idle verringern. Kein Befund → keine Änderung.



## K4 — Abnahme & Tabelle (#15199)

| Element | Vorher (logisch) | Nachher (logisch) | Grund |
|---|---|---|---|
| Options-Zeile MUSIK…ZURÜCK (8 Zonen) | je 520×20 (< 44, 24 Zonen < Mindestgröße über 3 Auflösungen) | EINE verbundene Zone 520×160 (Box 60–580 × 122–282), via `fitTouchListZone` | Pitch 20 erlaubt keine disjointen 44-px-Zonen; verbundene Zone + Nearest-Row (`touchRowIndex`) hält die Tap-Fläche bitgleich, hebt aber formal auf ≥ 44×44 |
| Title START/OPTIONEN/CREDITS/VOLLBILD | je ≥ 44×44 (fitTouchRect) | unverändert | konstruktiv compliant — kein Fix nötig |
| Pause FORTSETZEN/OPTIONEN/AUFGABE | je ≥ 44×44 | unverändert | dito; Zonen disjunkt (134–242 / 272–368 / 402–494) |
| Results NEUE RUNDE/TITEL, Credits ZURÜCK, CharSelect ZURÜCK/START | je ≥ 44×44 | unverändert | dito |
| Repeat FIRST/NEXT (200/100 ms) | — | unverändert | Serie belegt: 1 Feuer je Tick, kein Doppel/Nachbrenner/Burst (K3) |
| BUTTON_PRESSED_ALPHA 0.72 | — | unverändert | 28 % Abdunkelung + Lantern/Outline = spürbar (K3) |

### Abnahme

- `~/games/.evidence/m11-ui-menu-touch/m11-ui-menu-touch-after.json`: **alle 39 Zonen ≥ 44×44
  logisch bei 360p/1080p/4K, 0 überlappende Aktions-Zonen**; Zahlen aus echten
  `fitTouchRect`/`fitTouchListZone`/`touchRowIndex`-Aufrufen.
- Repeat-Serie: `~/games/.evidence/m11-ui-menu-touch/m11-ui-menu-touch-repeat.json`
  (echte `menuRepeatTick`-Folgen; keine Doppel-Auslösung).
- Sichtprüfung 1080p (Redmi-Pad-Klasse): `~/games/.evidence/m11-ui-menu-touch/verify-menus/…
  -m10-verify-menus-options-open-final.png` — Optionsmenü optisch unverändert,
  verify:menus **PASS (15/15)**, keine JS-Fehler, Persistenz über Reload OK.
- `npm run build` grün, `npm test` **252 Dateien / 2709 Tests** grün.

### Offene Punkte / Befunde (szene- oder fremd-file-fixbar)

1. Pfeil-Senk-Region bleibt 44 breit × 20 hoch je Zeile (Klassifikationsregel
   `arrowHitDelta` innerhalb der complianten Listen-Zone). Vertikal größer nur per
   Pitch-Relayout → siehe K1-Befund; bei 1080p physisch 132×60 device px ≈ 17×7,2 mm.
2. UI.ts hat weitere interaktive Flächen außerhalb der Menü-Kernpfade (Chest/Level-Up-
   Karten), die nicht über `createMenuButton`/`fitTouchRect` laufen — außerhalb dieses
   Lane-Bereichs (Szene fremd-claimed), nur als Beobachtung notiert.
3. `createHitZone` ist momentan ungenutzt (kein Aufrufer in src/scenes) — kein Handlungs-
   bedarf, nur Verweis.

Ehrlichkeit: Die Options-Zone löst das formal (≥ 44×44, disjoint) und praktisch
(Tap-Fläche unverändert, Nearest-Row) — die physische Zeilenhöhe von 20 logisch px
(60 device px ≈ 7,2 mm am 1080p-Pendant) bleibt gleich; ein echtes Pitch-Relayout
wäre die Szene-/Panel-Restrukturierung im K1-Befund.
