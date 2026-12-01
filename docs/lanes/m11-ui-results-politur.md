# Lane m11-ui-results-politur — AD-Politur M1–M5 am Ergebnis-Screen

Folgekarte zu #30761 (AD-Urteil 4/5 aus `docs/lanes/m11-ui-results-layout.md`, Abschnitt
„AD-Nachbesserungen"): der Screen ist funktional richtig (12 Zeilen, kein Overlap, kein
Wortabriss, beide Aufloesungen pixelgleich), sitzt aber im Detail nicht.

Bereich (Disponent): `src/logic/results.ts`, `src/scenes/Results.ts`,
`tests/results-politur.test.ts`, `scripts/m11-results-politur-probe.mjs`,
`docs/lanes/m11-ui-results-politur.md`, `shots/abnahme/m11-results-politur-*.png`.
Tabu: `src/render3d/**`, `src/ui/**`, `src/palette.ts` (nur lesen), `GAME.md`, `src/logic/text.ts`
(`wrapNameLines` ist Vertrag), Sim/Balance/`src/data/*`.

Lane-Karten: #30967 (K1 Probe), #30968 (K2 Layout), #30969 (K3 Darstellung),
#30970 (K4 Test), #30971 (K5 Abnahme).

## Die fuenf Punkte (Ist aus dem AD-Urteil)

| # | Befund | Soll |
|---|---|---|
| M1 | Kopfblock laeuft im 9-px-Takt: Header y95..101, Total y104..110, Zeile 1 y113 (2 px/2 px Luft); der Korpus hat 8-px-Rhythmik (Namezeilen +0/+8) | Header/Total/Zeile 1 auf demselben 8-px-Raster wie der Korpus |
| M2 | Wertspalte endet x533, Panel-Innenkante 539 (5 px rechts, links deutlich mehr) — optisch unzentriert | Wertspaltenband mittig zwischen Balkenende und Panel-Innenkante |
| M3 | Balkenfarben gold (Basis) / paleMist (Evolution) ohne Legende | 2 echte Legenden-Draws mit genau diesen Farben |
| M4 | Einheiten gemischt: Total in M, Zeilen in K | EINE Einheit fuer Zeilen und Total |
| M5 | laengster Name (17 Zeichen) stoesst 5 px vor den Balken | sichtbare Luft (>= 6 px) fuer den 17-Zeichen-Namen |

## Akzeptanzgrenzen — VOR der Messung festgeschrieben (K1)

Gemessen wird `scripts/m11-results-politur-probe.mjs` (Synthetik-Stats wie in
`m11-results-layout-probe.mjs`: 6 Basen + 6 Entwicklungen, Summe 3.700.000, laengster Name
`SEELENLEUCHTFEUER`, Seed 7) bei **640x360** und **1280x720** (logisch beide 640x360); die
`stress12`-Variante zusaetzlich auf Overlaps. Panel: 440x254 um (cx, 136+oy) → Innenkanten
`cx±219` (640: 101..**539**), `rowsTop = 68`, `oy = 45`.

| Metrik | Groesse | Grenze (verbindlich) |
|---|---|---|
| M1 Raster | `totalTop - headerTop` und `row1Top - totalTop` aus der Layout-Funktion (px) | beide **exakt 8** (Toleranz 0, ganzzahliges Raster) |
| M2 Anker | `leftGap = valueColumnLeft - barRight`, `rightGap = panelInnerRight - valueRight` mit reservierter Wertspalte 30 px | `|leftGap - rightGap| <= 2` **und** `min(leftGap, rightGap) >= 6` |
| M3 Legende | Anzahl gezeichneter Swatches (6x5-Rechtecke) in `lantern`/`paleMist` + Labels | **genau 2** Swatches, Farben = Balkenfarben, 0 Fremdfarben |
| M4 Einheit | gerenderte Schadenswerte (12 Zeilen + Total) per Regex | **100 % enden auf `K`**, **0** Treffer auf `M` |
| M5 Name | `barX - (nameX + Breite(SEELENLEUCHTFEUER))` | **>= 6 px** |
| Nebengates | Overlaps (12 Zeilen + stress12), Clipping, JS-Fehler, Zeilenzahl, Renderer | **0 / 0 / 0 / 12 / nicht SwiftShader** |

Eine Wiederholung ist erlaubt (Streuung), dann gilt der Wert. Keine Pixel-Schleife: die
visuellen Kriterien werden einmal per Sichtpruefung + AD-Urteil entschieden.

## K1 — VORHER-Probe (#30967)

`node scripts/m11-results-politur-probe.mjs --tag before` (3 Laeufe: 640x360, 1280x720,
640x360-stress12; Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
0 JS-Fehler). Alle drei Laeufe liegen in jeder Zahl gleich, deshalb eine Spalte.

| Metrik | VORHER (alle 3 Laeufe) | Grenze | Urteil |
|---|---|---|---|
| M1 Raster | Header y**95**, Total y**104**, Zeile 1 y**113** → 9 px / 9 px | je 8 | **FAIL** (9/9) |
| M2 Anker | Wertspalte rechts x**534**, Panel-Innenkante **539** → links 10 px / rechts **5 px** | \|L−R\| ≤ 2, min ≥ 6 | **FAIL** (∆5, R5) |
| M3 Legende | **0** Swatches, 0 Labels | 2 | **FAIL** |
| M4 Einheit | 12x `K` in den Zeilen, Total `3.7M` → 1 Treffer `M` | 100 % `K`, 0 `M` | **FAIL** |
| M5 Name | `SEELENLEUCHTFEUER` (17) endet x**427**, Balken ab x**432** → **5 px** | ≥ 6 px | **FAIL** (5) |
| Nebengates | Overlaps 0 (Szene + BBox), Clipping 0, 12 Zeilen, 0 JS-Fehler | 0/0/12/0 | PASS |

Die Probe reproduziert damit die fuenf AD-Befunde exakt (AD: Kopfblock 9-px-Takt, Wertspalte 5 px
rechts, keine Legende, M vs. K, 5 px Name→Balken). Belege (ausserhalb git, die Zahlen stehen hier):
`~/games/.evidence/m11-ui-results-politur/probe-before.json` und
`~/games/.evidence/m11-ui-results-politur/before/*.png`.

## K2 — Layout-Fix M1/M2/M5 (#30968)

Commit `228fa871`. Alles als exportierte Zahlen-Konstanten `RESULTS_GRID` in
`src/logic/results.ts` (die Szene liest nur noch `layout.*`):

| Punkt | vorher | nachher |
|---|---|---|
| M1 Header | `50+oy` (y95) | `rowsTop-16+oy` (**y97**) |
| M1 Total | `rowsTop-9+oy` (y104) | `rowsTop-8+oy` (**y105**) |
| M1 Zeile 1 | `rowsTop+oy` (y113) | unveraendert (y113) |
| M2 Wertanker | `cx+214`, Balken 62 px (Ende cx+174) | `cx+208`, Balken 56 px (Ende cx+168), reserviertes Band 30 px |
| M5 Name | `cx+6`, Spalte bis cx+108, Balken cx+112 | `cx+3`, 17 Zeichen bis cx+104, Balken cx+112 |

Begruendung der Zahlen:
- **M1:** 8-px-Raster = derselbe Takt, in dem die Namezeilen im Korpus liegen
  (+0/+8). Header/Total/Zeile 1 = 52/60/68 (+oy) → 8/8 statt 9/9; zwischen den
  7-px-Textzeilen bleibt 1 px (Text-zu-Text, kein Overlap).
- **M2:** Das Wertspaltenband (30 px Reserve fuer bis zu 5 Zeichen `3700K`) sitzt
  mittig zwischen Balkenende (`cx+168`) und Panel-Innenkante (`cx+219`):
  **links 10 px, rechts 11 px** (vorher 10/5). Die Zahlen sind ink-rechts auf
  `cx+208` verankert.
- **M5:** Namensspalte beginnt 3 px nach der Mitte, 17 Zeichen = 101 px → Ende
  `cx+104`, Balken ab `cx+112` = **8 px Luft** (vorher 5).
- `nameMaxChars` bleibt 17 (101 px <= 101 px Spalte), `wrapNameLines` unberuehrt.

**Vertragswechsel in zwei fremden Testdateien** (unvermeidbar, nicht anders
claimbar, beide ohne Fremd-Claim): `tests/results-overlap.test.ts` pinnte den
alten 9-px-Takt (`header.y == 50+oy`, `totalLabel.y == 59+oy`) und
`tests/results-followup.test.ts` den 2-px-Abstand Total→Zeile 1. Beide pinnten
genau den AD-Befund; neues Soll ist der 8-px-Takt (52/60 und 1 px Luft,
Ueberlappung weiter ausgeschlossen). Alte Vertraege: m11-ui-results-layout
(Kopfblock-Abstand), m10-results-followup (#4382, Bodenluft/kein Overlap).

## K3 — Darstellung M3/M4 (#30969)

**M4 Entscheidung: EINE Einheit, alles in `K`** (auch das Total) ueber
`formatDamageThousands`:
`3700000 -> 3700K`, `600000 -> 600K`, `70000 -> 70K`, `950 -> 0.9K` (unter 1000
eine Nachkommastelle, damit kurze Laeufe nicht `0K` zeigen). Begruendung: der
Spieler kann dann Zeilen gegen das Total pruefen (`600K + ... + 70K = 3700K`);
`M` und `K` nebeneinander waren der AD-Befund M4. Nachkommastelle/Punkt wie im
bestehenden UI (`3.7M`); Breite max. 5 Zeichen = 29 px <= 30 px Band.
`formatDamageCompact` bleibt fuer andere Aufrufer (m6-menus-Test) unveraendert.

**M3 Legende:** `layoutLegend(valueRightX, 40+oy)` liefert genau 2 Eintraege
(`BASIS` -> `colorKey: "lantern"`, `EVOLUTION` -> `"paleMist"`), rechtsbuendig am
Wertanker auf der Untertitel-Zeile; die Szene zeichnet Swatch (6x5, `PAL[C.*]`)
+ Label (7 px hoch) aus `layout.legend` mit Depth 3. Keine neuen Farben, keine
Farbe im Logik-Modul (nur der Palettenname). Die Legende ist in `layout.overlaps`
mitgeprueft (kein Konflikt mit Kopfblock/Untertitel).

## K4 — Vertragstest (#30970)

`tests/results-politur.test.ts` (14 Tests) pinnt: Raster-Tupel 52/60/68 (+oy) bzw.
8/8, Wertspaltenanker (`valueRight = cx+208`, links/rechts 10/11, alle Werte auf dem
Anker, im Band), 17-Zeichen-Name einzeilig mit 8 px Luft (auch Stress-Set 12
Namen), Einheit K fuer Zeilen und Total (inkl. nachrechenbarer Summe `3700K`),
Legende = genau 2 Eintraege mit `PAL[C.lantern]`/`PAL[C.paleMist]` (identisch mit
den Balkenfarben), Swatch-Geometrie 6x5 + kein Overlap mit Untertitel/Kopfblock,
12 Zeilen/0 Overlaps/Panel-Clip. Kein Screenshot-Vergleich.

**Rot-Nachweis:** mit dem Layout-Stand aus K1 (`b42de5ac`, ohne `RESULTS_GRID`/
`formatDamageThousands`/Legende) laufen **11 von 14 Tests rot**, 3 gruen; mit dem
Fix 14/14 gruen. Probe-Messfix (Balken vs. 6-px-Legenden-Swatch trennen,
`proof().overlaps` ist eine Zahl) ist mitcommittet; Zahlen der Probe unveraendert.

## K5 — NACHHER + AD + Abschluss (#30971)

_(offen)_

## Offene Punkte

_(wird beim Abschluss gefuellt)_
