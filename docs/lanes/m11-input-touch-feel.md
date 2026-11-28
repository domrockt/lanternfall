# Lane m11-input-touch-feel — Touch-/Gamepad-Feel (M11)

Dom spielt primär auf dem Redmi-Pad; Touch- und Gamepad-Gefühl sind Produktqualität.
Ziel: Joystick-Deadzone/Sektor-Hysterese/Knauf-Geometrie (`src/input/TouchControls.ts`) und
Gamepad-Stick-Feel (`src/input/Gamepad.ts`) messbar besser justieren — Präzision bei kleinen
Richtungswechseln, kein flatterndes Sektor-Wechseln, ohne Volldrehungs-Latenz zu opfern.

Claims: nur `src/input/TouchControls.ts`, `src/input/Gamepad.ts`, diese Doku, `shots/m11-input-touch-feel-*`, `.lane-done`.
`tests/**`, `src/sim/**`, `src/scenes/**`, `src/systems/**`, `src/input/InputState.ts`, `TouchState.ts` sind fremd.

## Messmethodik (K1)

Headless über **echte Funktionsaufrufe** der exportierten reinen Funktionen
(`sectorWithHysteresis`, `joystickDeadzonePx`, `sectorIndex8`, `touchOverlaySpec`,
`cleanStickSample`, `stickSectorIndex`, `stickSectorWithHysteresis`, Konstanten) mit
`node --experimental-strip-types`; `phaser` wird über einen Modul-Hook auf einen Stub
umgeleitet, `onTouchMove`-Ausgabesequenz 1:1 über die echten Funktionen nachgestellt.
Deterministischer LCG-Rauschgenerator. Kein Schätzwert.

- Skript: `~/tmp/m11-input-touch-feel/measure.mjs` (+ `register.mjs`, `phaser-hook.mjs`, `phaser-stub.mjs`)
- Belege: `~/games/.evidence/m11-input-touch-feel/before.json` / `after.json`
  (Belege leben außerhalb des Repos, Dom 27.11./Vera 28.11.)

## K1 — Ist-Verhalten (before.json, Baseline)

### Touch (480er-Basis-View, RING_RADIUS 44, KNOB_RADIUS 14)

| Messgröße | Vorher | Anmerkung |
|---|---|---|
| Deadzone @480 | 7 px (16 % Ring) | Basis |
| Deadzone @640 (360p) | 9 px (20 % Ring) | Deadzone skaliert mit View, Ring nicht |
| Deadzone @780 (Tablet) | 11 px (**25 %** Ring) | Daumen verliert ein Viertel des Rings |
| Deadzone @1920/3840 | 28 px (64 %) / **56 px (127 % — größer als der Ring!)** | theoretisch; View-Breiten im Spiel sind 480/640/780 |
| Wobble ±3° um Grenze | 0 Sektor-Wechsel / 600 Samples | |
| Wobble ±5° um Grenze | **0 Sektor-Wechsel** | Zielkriterium vorab erfüllt (Marge 5,625°) |
| Wobble ±10° um Grenze | **49 Sektor-Wechsel** (Flapping) | Rauschen jenseits Spec; überstreicht beide Seiten |
| Deadzone-Kante ±1 px / ±2 px | **8 / 8 Toggles** 0↔Richtung (96 Samples) | kein Engage/Release-Band im Touch-Pfad (Gamepad hat eins) |
| Volldrehung 12/24/48/96 °/Frame | Lag 1/1/1/0 Frames | Zielkriterium ≤1 Frame vorab erfüllt |
| Knauf-Geometrie | Ratio 0.318, Überhang 13 px bei Volleinschlag, Ring außen 45 px | |

### Gamepad (Engage 0.28 / Release 0.18 / Sektor-Marge 5,625°)

| Messgröße | Vorher | Anmerkung |
|---|---|---|
| Stillstand Drift 0.11 / 0.15 | 0 / 0 false moves (300 Samples) | |
| Stillstand Drift 0.20 | **161/300 false moves** | Engage 0.28 zu tief für stärkeren Drift |
| Stillstand Drift 0.25 | **297/300 false moves** | |
| Halten im Hysterese-Band (±0.04 Rauschen) | 0 Toggles | Band funktioniert |
| Push-Pull durchs Band | 10 Toggles / 600 = 2 pro Zyklus | korrekt (Referenzverhalten) |
| Sweep-Lag 12/24/48 °/Frame | 1/1/0 Frames | gut |
| Sektor-Dither ±5° an 45°-Grenze | 0 Wechsel | Marge ok |

### Testfixierungen (fremde Tests, müssen grün bleiben)

- `STICK_SECTOR_MARGIN` ist auf π/32 (5,625°) **fixiert** (tests/gamepad-stick-feel.test.ts).
- Engage muss > max. Rausch-Länge 0.222 und ≤ 0.4 sein (Half-Push-Test engagiert bei 0.4).
- `joystickDeadzonePx`-Formel (0.16 · Ring · max(1, w/480)) ist fixiert (2 Testdateien).
- `sectorWithHysteresis`/`stickSectorWithHysteresis`: nur relative Grenz-Tests → Marge frei.
- Touch-Tests: engage exakt an Deadzone, Release < 3 px-Bereich, `OUTPUT_EPSILON` < 0.03.

## K2 — TouchControls justen

**Änderung 1 (einzige): Kanten-Hysterese an der Deadzone** (`TOUCH_RELEASE_DEADZONE_FRACTION = 0.6`).
Engage bleibt exakt an der Deadzone (0 Frames Engage-Latenz); im Band [Release, Deadzone) läuft die
Richtung mit Sektor-Hysterese weiter, die Magnitude folgt dem Finger; unter Release sauberes Lösen.
Wertbegründung: > 3/7 ≈ 0.43 (fremder Test: len 3 muss lösen), ≤ ~0.64 (±2 px Kantenrauschen bleibt
im Band) → 0.6. **Sektor-Hysterese bewusst unverändert (5,625°):** Vergrößern auf ~9° würde einen
bewussten kleinen Richtungswechsel (30°-Kurve) um bis zu 9° verzögern — genau die Präzision, die
die Karte verbessern soll; ±5°-Wobble ist mit 5,625° Marge bereits flackerfrei (Messung unten).

| Parameter | Vorher | Nachher | Messgröße (echte Klasse, before/k2.json) | Vorher→Nachher |
|---|---|---|---|---|
| Kanten-Hysterese neu (`TOUCH_RELEASE_DEADZONE_FRACTION` 0.6) | — | 0.6 | Deadzone-Kante ±1 px: Toggles 0↔Richtung / 96 Samples | 16 → 1 |
| | | | Deadzone-Kante ±2 px: Toggles | 16 → 1 |
| | | | Engage-Latenz (Kante+2 px) | 0 Frames → 0 Frames |
| `SECTOR_HYSTERESIS_RAD` (unverändert, begründet) | 5,625° | 5,625° | Wobble ±3° / ±5° Wechsel | 0 → 0 |
| | | | Wobble ±10° Wechsel (Spec-Rauschen) | 49 → 49 |
| | | | Volldrehung-Lag @12/24/48/96 °/Frame | 1/1/1/0 → 1/1/1/0 |

Der verbleibende 1 Toggle ist das erste Engage der Messserie (0 → Vektor beim Serienstart), kein
Kanten-Flackern. Sanity: len 25 @0° → x = 25/44 = 0.568; len 3 → exakt 0. Tests
(touch-joystick-feel/-overlay-crisp/hud-safearea) bleiben grün (33/33).

## K3 — Gamepad-Feel justen

**Änderung: `STICK_ENGAGE_DEADZONE` 0.28 → 0.34, `STICK_RELEASE_DEADZONE` 0.18 → 0.20**
(Band 0.10 → 0.14). `STICK_SECTOR_MARGIN` bleibt π/32 (fremder Test fixiert die Marge ohnehin;
Dither ±5° an der Grenze ist mit 0 Wechsel bereits sauber).

| Parameter | Vorher | Nachher | Messgröße (echte cleanStickSample-Ketten, before/after.json) | Vorher→Nachher |
|---|---|---|---|---|
| `STICK_ENGAGE_DEADZONE` | 0.28 | 0.34 | false moves, Drift-Stream base 0.20 (300 Samples) | **161 → 0** |
| | | | false moves, base 0.15 | 0 → 0 |
| | | | false moves, base 0.25 | 297 → 280 (Grenze, s. u.) |
| `STICK_RELEASE_DEADZONE` | 0.18 | 0.20 | Halten im Band (±0.04 Rauschen) Toggles | 0 → 0 |
| | | | Push-Pull durchs Band (Referenz 2/Zyklus) | 10 → 10 |
| | | | Sweep-Lag @12/24/48 °/Frame | 1/1/0 → 1/1/0 |
| | | | Half-Push 0.4 engagiert (Test) | ja → ja |

Begründung Engage 0.34: max. Rausch-Länge des 0.20-Drift-Streams = 0.3245 → kleinster sicherer
Wert über dem (Testfenster > 0.222, ≤ 0.4); 0.25-Drift wäre erst bei Engage > 0.3815 behebbar —
zu nah an der Half-Push-Testgrenze 0.4 und zu träger Bewegungsstart; bleibt als Grenze dokumentiert.

## K4 — Overlay-Sichtbarkeit (Shots @3 Auflösungen)

Capture (echter Build + echte TouchControls, Touch-Geste per TouchEvent auf den Canvas
dispatcht — Joystick-Engage links + Knauf-Diagonale, Pause-Knopf im Run sichtbar):
`~/tmp/m11-input-touch-feel/overlay-shots.mjs` nach dem harness.mjs-Muster, 30 s Timeouts.

| Auflösung | Shot (`shots/abnahme/`) | Stick im Canvas | Pause sichtbar/im Canvas | Überlappung Stick/Pause | JS-Fehler |
|---|---|---|---|---|---|
| 640×360 (360p) | m11-input-touch-overlay-360p.png | ja | ja / ja | nein | 0 |
| 1280×720 (720p) | m11-input-touch-overlay-720p.png | ja | ja / ja | nein | 0 |
| 1920×1080 (1080p) | m11-input-touch-overlay-1080p.png | ja | ja / ja | nein | 0 |

Alpha-Spec (aus `touchOverlaySpec()`, maschinell gelesen): Ring-/Knauf-Fills 1.0, Pause bg/stroke/
Balken 0.9 — alles ≥ OVERLAY_MIN_ALPHA 0.85. Beleg-JSON: `~/games/.evidence/m11-input-touch-feel/
overlay-visibility.json` (Canvas-Rects, View-Größen, Boxen, Checks).

art-director-Note (Abnahme 2026-11-28): **PASS.** Geprüft 360p/720p/1080p (Voll-Shots + nearest-Zooms):
Ring/Knauf opak und lesbar (auch über hellem Pfad), Knauf diagonal unten-rechts, Pause-Knopf vollständig
im Canvas ohne HUD-Überlappung, Overlay skaliert sauber 1x/2x/3x, 0 JS-Fehler (Evidence-JSON).
- Hinweis A (nicht blockierend): bei 360p kreuzt der Knauf bei max. Auslenkung die Ringkontur —
  Klemmen auf RING_RADIUS − Knafradius wäre die Alternative. **Offener Punkt:** die Klemmung an
  RING_RADIUS (44) ist von fremden Tests fixiert (Magnitude = len/44, tests/touch-joystick-feel) →
  eigene Karte mit Test-Anpassung nötig.
- Hinweis B (nicht blockierend): Spalt Pause↔KILL-Leiste nur ~1 internes Pixel — PAUSE_MARGIN 10 ist
  test-fixiert (hud-safearea); größeres oberes Inset = eigene Karte.

## K5 — Fazit, Parameter-Tabelle, offene Punkte

### Parameter Vorher → Nachher (Gesamttabelle)

| Datei | Parameter | Vorher | Nachher | Messgröße (echte Funktionsaufrufe) | Vorher → Nachher |
|---|---|---|---|---|---|
| TouchControls.ts | Kanten-Hysterese `TOUCH_RELEASE_DEADZONE_FRACTION` | — (kein Band) | **0.6** (neu) | Deadzone-Kante ±1 px: 0↔Richtung-Toggles / 96 Samples | 16 → 1 (Rest = Serien-Start-Engage) |
| TouchControls.ts | | | | Deadzone-Kante ±2 px: Toggles | 16 → 1 |
| TouchControls.ts | | | | Engage-Latenz (Sprung an Kante+2 px) | 0 → 0 Frames |
| TouchControls.ts | `SECTOR_HYSTERESIS_RAD` | 5,625° | 5,625° (bewusst unverändert) | Wobble ±3°/±5° Sektor-Wechsel (600 Samples) | 0 → 0 |
| TouchControls.ts | | | | Wobble ±10° (Spec-Rauschen) | 49 → 49 |
| TouchControls.ts | | | | Volldrehung-Lag @12/24/48/96 °/Frame | 1/1/1/0 → 1/1/1/0 |
| Gamepad.ts | `STICK_ENGAGE_DEADZONE` | 0.28 | **0.34** | false moves, Drift-Stream base 0.20 (300 Samples) | **161 → 0** |
| Gamepad.ts | | | | false moves, base 0.25 | 297 → 280 (Grenze) |
| Gamepad.ts | `STICK_RELEASE_DEADZONE` | 0.18 | **0.20** | Halten im Band (±0.04 Rauschen) Toggles | 0 → 0 |
| Gamepad.ts | | | | Sweep-Lag @12/24/48 °/Frame | 1/1/0 → 1/1/0 |
| Gamepad.ts | `STICK_SECTOR_MARGIN` | π/32 | π/32 (test-fixiert) | Sektor-Dither ±5° an 45°-Grenze | 0 → 0 |
| (Geometrie) | Overlay-Fills | ≥0.85 | unverändert | min alpha (Spec) | 0.85/0.9/1.0 → dito |
| (Geometrie) | Knauf-Radius/Ring | 14/44 | unverändert | Ratio, Überhang bei Volleinschlag | 0.318 / 13 px → dito |

### Abnahme (Briefing-Kriterien)

- **after.json: Wobble ≤5° ohne Sektor-Wechsel** ✓ (0/0/0/0 bei ±3°/±5°, zwei Grenz-Offsets) und
  **Volldrehung ≤1 Frame** ✓ (Lag 1/1/1/0 bei 12–96 °/Frame). Beleg: `~/games/.evidence/m11-input-touch-feel/after.json`.
- **3 Overlay-Shots + Note** ✓ (shots/abnahme/m11-input-touch-overlay-{360p,720p,1080p}.png,
  art-director PASS, Geometrie-Checks grün, 0 JS-Fehler).
- **Alle Zahlen aus echten Funktionsaufrufen** ✓ (echte TouchControls-Klasse im Fake-Scene-Harness +
  getTouchSnapshot; echte cleanStickSample-Ketten; kein Schätzwert).
- Fremde Tests bleiben grün: touch-joystick-feel/-overlay-crisp/hud-safearea 33/33, gamepad-stick-feel 13/13;
  tsc rc=0; `npm run build` grün (je Karte durch Commit-Gate geprüft).

### Beleg-Index

- `~/games/.evidence/m11-input-touch-feel/before.json` — Ist-Matrix (K1, vor beiden Fixes)
- `~/games/.evidence/m11-input-touch-feel/k2.json` — nach K2 (Touch-Fix)
- `~/games/.evidence/m11-input-touch-feel/after.json` — final (K2+K3)
- `~/games/.evidence/m11-input-touch-feel/overlay-visibility.json` — K4-Geometrie-Checks
- `~/games/.evidence/m11-input-touch-feel/k4zoom/` — art-director-Zooms
- `shots/abnahme/m11-input-touch-overlay-{360p,720p,1080p}.png` — Abnahme-Shots (in git)
- Messskripte: `~/tmp/m11-input-touch-feel/measure.mjs`, `~/tmp/m11-input-touch-feel/overlay-shots.mjs` (+ Hook)

### Offene Punkte (Bedarf für künftige Karten, hier nur dokumentiert)

1. **Deadzone/Ring-Skalierungs-Inkonsistenz (test-fixiert):** `joystickDeadzonePx` skaliert mit der
   View-Breite, `RING_RADIUS` (44) nicht — bei View 780 frisst die Totzone 25 % des Rings, bei 1920
   64 %, bei 3840 wäre sie größer als der Ring (Joystick tot). Saubere Lösung: Ring/Knauf mit der
   View skalieren — braucht Test-Anpassung (touch-joystick-feel + touch-overlay-crisp).
2. **Gamepad-Drift ≥ 0.25:** Engage > 0.3815 würde auch das eradieren, kollidiert aber mit der
   Half-Push-Testgrenze (0.4) und macht den Bewegungsstart träge; 0.34 ist der kleinste sichere Wert.
3. **Knauf-Klemmung (art-director Hinweis A):** Knauf-Zentrum klemmt an RING_RADIUS statt
   RING_RADIUS − KNOB_RADIUS — test-fixiert; nur mit Test-Anpassung änderbar.
4. **Pause-Spalt (Hinweis B):** ~1 internes Pixel zur KILL-Leiste; PAUSE_MARGIN 10 test-fixiert.
5. **±10°-Wobble um Sektorgrenzen** überstreicht beide Seiten — kein Hysterese-Design verhindert das
   ohne relevante Latenzstrafe; Spec-Rauschen, Beobachtungspunkt.
