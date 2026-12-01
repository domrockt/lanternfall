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

Probe (gleiche synthetische Stats wie K1, `--tag after`):
`node scripts/m11-results-layout-probe.mjs --tag after` — `pass: true`, 2 Laeufe
(640×360 und 1280×720), Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))`, 0 JS-Fehler.

Gates auf dem K4-Stand: `npx tsc --noEmit` rc=0 · `npm run build` rc=0 (nur der bekannte
Chunk-Groessen-Hinweis) · `npx vitest run` **5271/5271 Tests in 508 Dateien gruen**, inkl.
`tests/results-layout.test.ts` (10) und `tests/results-overlap.test.ts` (9).

Pixel-Beleg 1280×720: `compare -metric AE` zwischen dem 640×360-Shot (2× nearest) und dem
1280×720-Shot ergibt **0** — der 1280er-Shot ist exakt der 640er-Render ganzzahlig 2×
nearest hochskaliert (kein Resampling, keine Unschaerfe); Text ist dort pixelgleich lesbar.

AD-Urteil (art-director, 2026-12-01): **PASS — 4/5 auf 640×360 und 4/5 auf 1280×720** (Gate ≥ 4/5
auf beiden Aufloesungen erfuellt).

Belege des Urteils:
- (a) Kopfblock: Header x433..533 und Total x463..533 enden exakt auf der Wertkante x533
  (alle 12 Werte ink-rechts x533), Untertitel endet 44 px links — keine gemeinsame Grundlinie,
  `overlapCount 0` / `clippedCount 0`.
- (b) `SEELENLEUCHTFEUER` einzeilig (x326..426, y241..248), `charsetOk true`, `hyphenOk true`;
  Trennstrich-Logik (`NAME_HYPHEN_HINTS`, `wrapNameLines`) fuer Ueberlaengen vorhanden, kein Zeichenverlust.
- (c) 12 Zeilen mit echten Einzelwerten (600K…70K wie in den Stats; vorher auf 1M aufgeblasen, um die
  Summe zu halten), Summe 3.700.000 = `GESAMT`, `allRows true`, `wrapsOk true`.
- Kontrast in der Tabelle 10,0:1 (Namen) / 15,3:1 (Werte) / 13,1:1 (Header); 16-px-Zeilenraster (113…289),
  5 px Name→Balken im schlechtesten Fall; alle Farben aus `src/palette.ts`, kein Dither.
- 1280×720: pixelgleich 2× nearest (AE 0), Konturen exakt 2 px, keine Unschaerfe.

AD-Nachbesserungen (ausdruecklich **nicht blockierend**, als Folgekarte vermerkt):
M1 Kopfblock laeuft im 9-px-Takt (Header y95..101, Total y104..110, Zeile 1 y113 → 2 px/2 px Luft,
Korpus hat 8 px) · M2 Wertspalte endet x533 bei Panel-Innenkante 539 (5 px rechts, links 19 px) ·
M3 Balkenfarben gold(Basis)/paleMist(Evolution) ohne Legende · M4 Total in M, Zeilen in K · M5 laengster
Name endet 5 px vor dem Balken. Ausserhalb Scope (fremder Vertrag/Bestand): A1 Banner
„NEUER BESTWERT: ZEIT,…" (26-Zeichen-Vertrag `tests/text-wrap.test.ts`), A2 Footer-Kontrast 2,73:1,
A3 Untertitel/CHARAKTER 4,16:1, A4 Spaltentrennlinie 1,15:1.

## K5 — Abschluss (#30264)

- Eine Karte = ein Commit: K1 `d63dca9a` (VORHER-Probe), K2 `a01d0a35` (Fix 12 Zeilen/Kopfblock/
  Trennstrich), K3 `df242bab` (Regressionstest), K4 `9208d01f` (NACHHER-Belege + AD-Urteil).
- Abnahme erfuellt: 0 Text-Overlaps, 12 Waffen-Zeilen, kein Umbruch ohne Trennstrich, 640×360 **und**
  1280×720; 0 JS-Fehler im Probelauf; `tsc` rc=0, `build` rc=0, Suite 5271/5271 gruen; AD-PASS 4/5 + 4/5.
- Belege: `shots/abnahme/m11-results-layout-640x360-after.png`,
  `shots/abnahme/m11-results-layout-1280x720-after.png`; Mess-JSONs und VORHER-PNGs unter
  `~/games/.evidence/m11-ui-results-layout/{before,after}/` (ausserhalb git).
- Folgekarte #30526 (AD-Politur M1–M5) im backlog; A1–A4 betreffen fremde Dateien/Vertraege.
- Tabu eingehalten: `src/ui/hud-core.ts`, `src/render3d/**`, `GAME.md` unberuehrt.

## Offene Punkte

- Die 12 Zeilen sind ein dichtes 16-px-Raster (bestehender Stress-Layout-Vertrag aus m10). Wer mehr Luft
  will, muss die Panelhoehe oder die Zeilenzahl aendern — bewusst nicht in dieser Karte.
- `slotNameLines` (Truhen-Slots, `src/logic/text.ts`) bleibt beim alten Verhalten (ohne Trennstrich); der
  Ergebnis-Screen nutzt jetzt `wrapNameLines`. Die m10-Tests fuer `slotNameLines` bleiben deshalb gruen.
- `includeBases` zeigt Basis + Entwicklung; wer nur die Evolutions-Slots sehen will, kann die Option
  weiterhin aus lassen (alter Pfad getestet).
- **AD-Politur offen (Folgekarte):** M1 Kopfblock-Rhythmik (2 px Luft statt 8 px), M2 Wertspalte 5 px vor
  dem Panel-Rand, M3 fehlende Legende Basis(=gold)/Evolution(=paleMist) auf den Balken, M4 Einheiten
  (Total M vs. Zeilen K), M5 Namensspalte 5 px vor dem Balken bei 17 Zeichen. Alle vier sind laut AD
  „ausgeliefert-fähig, nicht poliert", kein Abnahme-Blocker.
- **Ausserhalb dieser Lane:** A1 Banner „NEUER BESTWERT: ZEIT,…" — der Wert fehlt, weil
  `tests/text-wrap.test.ts` den 26-Zeichen-Vertrag von `m10-text-wrap` pinnt (fremde Datei); Vorschlag
  dort: Label kuerzen (z. B. „REKORD: ZEIT 30:30"). A2 Footer-Hinweis „ENTER/PFEILE ODER MAUS"
  Kontrast 2,73:1, A3 Untertitel/`CHARAKTER` 4,16:1, A4 Spaltentrennlinie 1,15:1 — alles Bestand aus m10.
