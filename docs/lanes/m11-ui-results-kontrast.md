# Lane m11-ui-results-kontrast — Ergebnis-Screen: drei Kontrast-Punkte + Banner (A1)

Folge der heute gemergten Lane `m11-ui-results-politur` (#30761): deren AD-Abschluss
nennt in „Offene Punkte" drei gemessene Lesbarkeits-Maengel, die im 640-Pfad (Handy)
bei jedem Run auffallen, plus den AD-Befund A1 zum Bestwert-Banner. Diese Lane fasst
NUR diese Punkte an — die M1–M5-Politur (Kopfblock-Raster 8 px, Wertspalte 10/11,
Legende, Einheit K, Name→Balken 8 px) bleibt unveraendert.

Bereich (Disponent): `src/scenes/Results.ts`, `src/logic/results.ts`,
`tests/m11-ui-results-kontrast.test.ts`, `scripts/m11-ui-results-kontrast-probe.mjs`,
`docs/lanes/m11-ui-results-kontrast.md`, `shots/abnahme/m11-ui-results-kontrast-*.png`,
`.lane-done`. Tabu: `src/ui/**`, `src/scenes/{Title,Credits,UI}.ts`, `src/render3d/**`,
`src/sim/**`, `GAME.md`; `tests/text-wrap.test.ts` nur lesen (26-Zeichen-Vertrag).

Lane-Karten: #32363 (K1 Probe/Vorher), #32364 (K2 Fixes), #32365 (K3 Banner),
#32366 (K4 Test), #32367 (K5 Nachher/Abnahme).

## Gates — VOR der Messung festgeschrieben (K1, Skriptkopf)

Gemessen wird `scripts/m11-ui-results-kontrast-probe.mjs` **offline** aus den
eingesetzten Palette-Tinten und Alpha-Werten (kein Pixelraten), bei 640x360 und
1280x720 mit fester Synthetik (Seed 7, Sieg/Mira, 6 Basen + 6 Entwicklungen,
Summe 3.700.000, laengster Name `SEELENLEUCHTFEUER`) — dieselben Stats wie in
`m11-ui-results-politur`.

| Metrik | Flaechenpaar | Grenze (verbindlich) |
|---|---|---|
| Fusszeile | Footer-Tinte vs Panel **und** vs Backdrop | min(**2**) **>= 3:1** |
| Spaltentrennlinie | Trennlinien-Tinte vs Panel | **>= 3:1** |
| Balken-Track | sichtbare Track-Kante vs Panel (`trackRim`; ohne Kante die Track-Flaeche) | **>= 3:1** |
| Balkenfuellung | `lantern` **und** `paleMist` vs Track-Flaeche | min >= **4,5:1** |

Nebengates: 0 JS-Fehler, Renderer nicht SwiftShader, Banner-Text `<= 26` Zeichen
und vollstaendig in der 164-px-Box, Szene-Report == unabhaengige Probe-Rechnung
(Delta <= 0,02). Eine Wiederholung ist erlaubt, dann gilt der Wert.

Panel-Flaeche = `night` (0x101724) @ 0,96 ueber `nightDeep` (0x0a0e16) → **#101724**;
Track-Flaeche = `nightMid` @ 0,9 darueber; Fusszeile liegt unter dem Panel auf dem
Backdrop (Kamera `nightDeep`), deshalb wird sie gegen BEIDE Flaechen geprueft.

## K1 — VORHER (#32363, Commit 1)

`node scripts/m11-ui-results-kontrast-probe.mjs --tag before` — 2 Laeufe (640x360,
1280x720), Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
0 JS-Fehler, beide Laeufe in jeder Zahl gleich:

| Metrik | Tinte (Ist) | VORHER | Grenze | Urteil |
|---|---|---|---|---|
| Fusszeile | `fog` (0x4e5f6e) | **2,73:1** Panel / 2,93:1 Backdrop | >= 3 | **FAIL** |
| Spaltentrennlinie | `nightMid` (0x17202e) | **1,10:1** | >= 3 | **FAIL** |
| Balken-Track | `nightMid` @ 0,9 | **1,09:1** (keine Kante) | >= 3 | **FAIL** |
| Balkenfuellung | `lantern` / `paleMist` @ 0,95 | 10,95 / 5,64 | >= 4,5 | PASS |
| Banner A1 | `NEUER BESTWERT: ZEIT,..` | 23/26 Zeichen, 137 px in 164 px, Luft 14/13 px | <= 26, kein Clip | PASS |

Die Probe reproduziert damit den AD-Befund exakt: Fusszeile **2,73:1** (identisch
zur AD-Zahl), Trennlinie 1,10:1, Track 1,09:1. Belege (ausserhalb git):
`~/games/.evidence/m11-ui-results-kontrast/probe-before.json` und
`~/games/.evidence/m11-ui-results-kontrast/before/*.png`.

**Instrumentierung ohne Bildaenderung:** Die Tinten stehen jetzt als
`RESULTS_INK` (+ `resultsInkReport()`, WCAG-Helfer) in `src/logic/results.ts`;
die Szene liest nur noch diese Werte, `proof().contrast` liefert den Report, die
Probe rechnet ihn mit eigener WCAG-Implementierung nach (Delta 0,00). Beweis,
dass K1 nichts umgestellt hat: `compare -metric AE` des 640er-Shots gegen
`shots/abnahme/m11-results-politur-640x360.png` = **0**.

## K2 — Fixes (#32364, Commit 2)

Nur Tinte/Alpha in `RESULTS_INK` (Szene liest diese Werte); alle Layout-Masse aus
`RESULTS_GRID` (Kopfblock 8-px-Raster, Wertspalte, Name→Balken, Legende,
Zeilenpitch 16) bleiben unveraendert, die Balkengeometrie (`barBg` 56x5,
Fuellung, Icons) ebenfalls.

| Punkt | vorher | nachher | Ratio vorher → nachher | Gate |
|---|---|---|---|---|
| Fusszeile | `fog` | **`mist`** | 2,73 / 2,93 → **4,16 / 4,46** | >= 3 PASS |
| Spaltentrennlinie | `nightMid` | **`mist`** | 1,10 → **4,16** | >= 3 PASS |
| Balken-Track | nur Flaeche `nightMid` @ 0,9 | Flaeche unveraendert + **1-px-Kante `mist`** (oben/unten/rechts) | 1,09 → **4,16** (Kante) | >= 3 PASS |
| Balkenfuellung | `lantern` / `paleMist` @ 0,95 | unveraendert | 10,95 / 5,64 | >= 4,5 PASS |

**Warum Kante statt „Track-Tinte anheben" (Rechnung, vor der Umsetzung geprueft):**
Auf dem Panel (`night` @ 0,96 → #101724, L 0,0083) verlangt 3:1 eine Track-Leuchtdichte
**L >= 0,1249**. `fog` (L 0,109) ergibt 2,73, `mist` (L 0,193) 4,16 — zwischen beiden
liegt **keine** Palettenfarbe. Gleichzeitig verlangt die 4,5:1-Grenze fuer die
`paleMist`-Fuellung (L 0,308) eine Track-Flaeche mit **L <= 0,0296**; nur
`nightMid` (0,0135), `nightSlate` (0,0206) und `ink` liegen darunter. Beide
Forderungen an EINE Flaeche sind damit unerfuellbar:

| Track-Flaeche | Track/Panel | paleMist-Fuellung/Track |
|---|---|---|
| `nightMid` (Ist) | 1,09 | 5,64 |
| `blueGrey` | 1,39 | 4,46 (knapp unter 4,5) |
| `fog` | 2,45 (alpha 0,9) | 2,60 |
| `mist` | 3,61 (alpha 0,9) | 1,79 |

Deshalb: dunkle Track-FLAECHE (Fuellung bleibt 5,6–11:1) + helle 1-px-Kante als
sichtbare Tracklaenge (4,16 >= 3). Die Kante wird als drei 1-px-Rechtecke
(oben/unten/rechts) gezogen — ganzzahlig auf dem Pixelraster, kein
halbtransparenter Stroke (der wuerde bei 640 unscharf). Die Fusszeile liegt unter
dem Panel auf dem Backdrop; sie wird gegen beide Flaechen gemessen (4,16 / 4,46).

## K3 — Banner A1: kein Ueberlauf, kein Fix noetig (#32365, Commit 3)

AD-Befund A1: „`NEUER BESTWERT: ZEIT,…` stoesst an den 26-Zeichen-Vertrag"
(`tests/text-wrap.test.ts`, gesetzt in `docs/lanes/m10-text-wrap.md`: Bruch an
Wortgrenzen, Ellipsis `..`, alle 15 Label-Kombinationen <= 26 Zeichen). Geprueft
wird die GEOMETRIE im gerenderten 640er Screen, nicht der Vertragstext:

| Messung (640x360, Seed 7, leeres Meta → alle 4 Bestwerte neu) | Wert |
|---|---|
| Banner-Text | `NEUER BESTWERT: ZEIT,..` |
| Zeichen | **23 / 26** (Vertrag eingehalten) |
| Textbreite (23 x 6 − 1) | **137 px** (gemessen 137) |
| Box (gerendert) | **164 x 17 px** bei x 120, y 232,5 (Mitte 241) |
| Luft links / rechts | **14 / 13 px** → **kein** Ueberlauf, kein Clip |
| 1280x720 | identisch (137 px, 14/13; logisch 640x360) |

Die Grenze des Vertrags ist geometrisch exakt: 26 Zeichen = 155 px (4,5 px bis zum
Boxrand je Seite), 27 Zeichen = 161 px (1,5 px bis zum Rand, damit 0,5 px bis zur
1-px-Rahmenlinie — Text am Rahmen). Der Vertrag ist damit richtig gesetzt; die vom AD
gesehene „Stoerung" ist die **gewollte** Inhalts-Kuerzung (mehr als zwei
Bestwert-Labels passen nicht in 164 px), kein Ueberlauf. **Kein Fix noetig, keine Testaenderung:**
`tests/text-wrap.test.ts` bleibt unangetastet. Eine andere Formulierung (z. B.
kuerzeres Praefix `BESTWERT: `) waere eine Inhalts-/Vertragsaenderung ohne
Lesbarkeitsgewinn und ist hier nicht beauftragt.

## K4 — Vertragstest (#32366, Commit 4)

`tests/m11-ui-results-kontrast.test.ts` (12 Tests) pinnt
`RESULTS_CONTRAST_GATES` (3 / 4,5), die verwendeten **Farb-IDs** (Fusszeile,
Trennlinie, Track-Kante = `mist`; Track-Flaeche = `nightMid`; Fuellung =
`lantern`/`paleMist`; Panel `night` ueber `nightDeep`) und die Alpha-Werte aus
m10/m11 (0,95 / 0,9 / 0,96 / 1). Dazu die WCAG-Helfer (21:1 schwarz/weiss,
Komposition an den Raendern), die drei Gates als Verhaeltnisse (Ist-Pins
4,16 / 4,46 / 4,16 / 10,95 / 5,64), der Szene-Report (`gates` alle true) und ein
Layout-Guard, dass K2 die m11-Politur-Masse nicht verschoben hat (Kopfblock 8 px,
Balken `x+112` 56x5, Wertanker `x+208`, Name→Balken >= 6 px).

**Rot-Nachweis:** mit den K1-Tinten (`fog` / `nightMid` / keine Kante) laufen
**5 von 12 Tests rot** — Fusszeile `2.7321 >= 3` (FAIL), Trennlinie
`1.0998 >= 3` (FAIL), Track-Kante `null`, Farb-IDs, Report-Gates; 7 gruen. Mit dem
K2-Stand 12/12 gruen. `tests/text-wrap.test.ts` (26-Zeichen-Vertrag) und
`tests/results-politur.test.ts` bleiben unveraendert und gruen.



