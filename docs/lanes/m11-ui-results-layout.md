# Lane m11-ui-results-layout — Ergebnis-Screen: kein Overlap, kein Wortabriss, 12 Zeilen

Board-Karte #3424 (art-director FAIL 3,25/5, Beleg `shots/m3-fullrun-results.png`), Lane-Karten
#30260–#30264. Bereich: `src/scenes/Results.ts`, `tests/results-layout.test.ts`,
`scripts/m11-results-layout-probe.mjs`, `docs/lanes/m11-ui-results-layout.md`,
`shots/abnahme/m11-results-layout-*.png`. Zusaetzlich angefragt (requests.md, keine Fremdclaims):
`src/logic/results.ts` + `src/logic/text.ts` (Layout muss als reine Funktion testbar bleiben) und
eine Vertragszeile in `tests/results-overlap.test.ts` (siehe K2).

## K1 — VORHER-Beleg (#30260, Commit d63dca9a)

`scripts/m11-results-layout-probe.mjs` startet die Results-Szene direkt mit festen, reproduzierbaren
Stats (12 Eintraege = 6 Basen + 6 Entwicklungen, `SEELENLEUCHTFEUER`, Gesamtschaden exakt 3.700.000)
bei **640×360** und **1280×720** (logisch beide 640×360) und misst die echt gerenderten Bounding-Boxen.

| Messung (640×360) | VORHER |
|---|---|
| Tabelle Zeilen | **6** (Rest der Panelhaelfte leer) |
| Text-Overlaps (BBox) | 0 (`overlaps` sind exakt 0, der Defekt ist Grundlinie/Abstand) |
| Kopfblock | Untertitel x252–389 y85–92; `SCHADEN PRO WAFFE` x**300**–401 y95–102; `GESAMT: 3.7M` x**300**–371 y104–111 |
| Umbruch | `SEELENLEU` / `CHTFEUER` — **ohne Trennstrich** (Buchstabenabriss) |
| JS-Fehler / Renderer | 0 / `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))` |

Der Kopfblock stand linksbuendig bei `cx−20` (x=300) direkt unter dem **zentrierten** Untertitel
(x252–389): 3 px vertikaler Abstand, 89 px horizontale Ueberdeckung → der art-director las das als
„Ueberlappung auf gebrochener Grundlinie".

Belege: `~/games/.evidence/m11-ui-results-layout/before/` (2 PNG + `probe-before.json`).

## K2 — Fix (#30261, Commit a01d0a35)

- **12 Zeilen im echten Pfad:** `damageTable`/`resultsLayout` bekommen die Option `includeBases`; der
  Ergebnis-Screen zeigt Basiswaffe UND Entwicklung als eigene Zeile (vorher kollabierte
  `collapseEvolutionDamage` die Basis in die Evolutionszeile → 6 Zeilen). Summe der Zeilen = Gesamtschaden
  (3.700.000), keine Doppelzaehlung. Der alte Slot-Pfad (`includeBases: false`) bleibt unveraendert.
- **Kopfblock rechtsbuendig** ueber der Wertspalte (`valueRightX = cx+214`): `SCHADEN PRO WAFFE`
  x433–534, `GESAMT: 3.7M` x463–534. Keine gemeinsame Grundlinie mehr mit dem zentrierten Untertitel
  (44 px horizontale Trennung), Zeilenraster unveraendert (Header 50+oy, Total 59+oy, Zeilen ab 68+oy).
- **Kein Wortabriss:** Namensspalte auf 17 Zeichen verbreitert (Balken 70→62 px), damit der laengste
  echte Name `SEELENLEUCHTFEUER` (17) **in einer Zeile** steht. Fuer Ueberlaengen gibt es
  `wrapNameLines` (`src/logic/text.ts`): Wortgrenze bevorzugt, Einzelwort nur MIT Trennstrich
  (`SEELEN-` / `LEUCHTFEUER`, natuerliche Trennstellen in `NAME_HYPHEN_HINTS`), kein Zeichenverlust.
- **Vertragswechsel:** `tests/results-overlap.test.ts` pinnte `lines.join("") === name` — das verbietet
  den geforderten Trennstrich. Neu: hyphen-bewusste Rekonstruktion (`join("|").replace(/-\|/g,"")…`),
  d. h. der Strich ist Trenner, kein verlorenes Zeichen. Alter Vertrag: m10-results-followup (kein
  Wortabriss gefordert), neues Soll: Trennstrich bei wortinternem Bruch.

## K3 — Regressionstest (#30262, Commit df242bab)

`tests/results-layout.test.ts` (10 Tests, gruen) prueft dieselben Rechtecke wie die Szene:
12 Zeilen (6 Basen + 6 Entwicklungen, Summe 3.700.000), 0 Overlaps, jede Zeile im Panel
(x cx±220, y 9+oy…263+oy), Kopfblock nicht auf der Untertitel-Grundlinie, 16-px-Zeilenraster,
kein wortinterner Umbruch ohne Trennstrich, Ueberlaengen-Helfer — bei **640×360 und 1280×720**.

## K4 — NACHHER-Belege (`--tag after`)

| Messung (beide Aufloesungen) | VORHER | NACHHER |
|---|---|---|
| Tabellenzeilen | 6 | **12** |
| Text-Overlaps / Clipping | 0 / 0 | **0 / 0** |
| Kopfblock horizontal | x300 (unter Untertitel) | **x433** (Wertspalte) |
| Umbruch `SEELENLEUCHTFEUER` | `SEELENLEU` / `CHTFEUER` | **eine Zeile** (kein Abriss) |
| Gesamtschaden | 3.7M | 3.7M (Summe der 12 Zeilen exakt) |
| JS-Fehler | 0 | **0** |
| Renderer | Mesa Intel RPL-S | Mesa Intel RPL-S |

Belege: `shots/abnahme/m11-results-layout-640x360-after.png`,
`shots/abnahme/m11-results-layout-1280x720-after.png`,
`~/games/.evidence/m11-ui-results-layout/after/probe-after.json`.

AD-Urteil: **PASS 4,5/5 (640×360) und 4/5 (1280×720)** — Details siehe Abschnitt „AD-Abnahme".

## Offene Punkte

- Die 12 Zeilen sind ein dichtes 16-px-Raster (bestehender Stress-Layout-Vertrag aus m10). Wer mehr Luft
  will, muss die Panelhoehe oder die Zeilenzahl aendern — bewusst nicht in dieser Karte.
- `slotNameLines` (Truhen-Slots, `src/logic/text.ts`) bleibt beim alten Verhalten (ohne Trennstrich); der
  Ergebnis-Screen nutzt jetzt `wrapNameLines`. Die m10-Tests fuer `slotNameLines` bleiben deshalb gruen.
- `includeBases` zeigt Basis + Entwicklung; wer nur die Evolutions-Slots sehen will, kann die Option
  weiterhin aus lassen (alter Pfad getestet).
