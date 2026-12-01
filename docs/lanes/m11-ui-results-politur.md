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

_(offen)_

## K3 — Darstellung M3/M4 (#30969)

_(offen)_

## K4 — Vertragstest (#30970)

_(offen)_

## K5 — NACHHER + AD + Abschluss (#30971)

_(offen)_

## Offene Punkte

_(wird beim Abschluss gefuellt)_
