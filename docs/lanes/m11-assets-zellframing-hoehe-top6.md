# Lane m11-assets-zellframing-hoehe-top6 — Zell-Framing-Nebenwirkung beheben

**Ziel:** Die Figuren der 6 bereits gemergten Typen (banshee, skeleton, scarecrow, cultist,
bogzombie, golem) sind seit dem Neu-Crop (`m11-assets-zellframing-top6`, 02:52Z) zu klein:
der Inhalt fuellt nur ~80–86 von 96 Zellenpixeln, das Billboard haengt aber weiter an der vollen
Zelle → derselbe `worldHeightM` rendert eine ~10–25 % kleinere Figur. Diese Lane stellt die
Soll-Welthoehe daten-only in `sheet.json` (`worldHeightM`) wieder her. Kein Shader-, kein
Billboard-Code, keine Atlas-Pixel.

**Hebel:** `worldHeightM_neu = round3(worldHeightM_alt * 96 / contentH)`, mit
`contentH` = Median der Alpha-BBox-Hoehen (alpha >= 8) aller 16 Zellen (96 px, 4x4).
Kein Hochskalieren bei `contentH >= 92` (Zelle praktisch voll).

**Werkzeug:** `node scripts/m11-zellframing-hoehe.mjs --probe` (Tabelle + JSON-Beleg, schreibt
nichts) / `--apply` (schreibt nur den Key `worldHeightM` in die 6 `sheet.json`).
Belege: `~/games/.evidence/m11-assets-zellframing-hoehe-top6/probe.json` bzw. `after.json`.

## K1 Baseline (2026-12-01)

Gemessen mit `--probe` auf dem Lane-Branch (Atlas 384x384, cellPx 96, 16/16 Zellen mit Inhalt):

| Typ | contentH | Spanne | Faktor 96/contentH | worldHeightM alt | Figur ist (m) | Figur soll (m) | worldHeightM neu |
|---|---|---|---|---|---|---|---|
| banshee   | 79.5 | 77–84 | 1.2075 | 1.20 | 0.994 | 1.20 | 1.449 |
| skeleton  | 77.0 | 74–83 | 1.2468 | 1.10 | 0.882 | 1.10 | 1.371 |
| scarecrow | 83.0 | 80–84 | 1.1566 | 1.30 | 1.124 | 1.30 | 1.504 |
| cultist   | 82.0 | 79–83 | 1.1707 | 1.10 | 0.940 | 1.10 | 1.288 |
| bogzombie | 80.0 | 77–84 | 1.2000 | 1.05 | 0.875 | 1.05 | 1.260 |
| golem     | 81.5 | 74–85 | 1.1779 | 1.60 | 1.358 | 1.60 | 1.885 |

„Figur ist“ = `worldHeightM_alt * contentH / cellPx` (Billboard haengt an der vollen Zelle) —
also der aktuell sichtbare Ist-Zustand; „Figur soll“ = `worldHeightM_alt`, die Welthoehe, die
das Sheet vor dem Crop bedeutete.

Gegenprobe (zweite Implementierung, unabhaengig): ImageMagick `convert … -crop 96x96 -alpha
extract -threshold 3% -format "%@"` je Zelle, Median der Hoehen → skeleton 77, golem 81.5,
cultist 82 — identisch zum Skript.

Roh-Beleg (JSON des Skripts, `--probe`):

```json
{
  "lane": "m11-assets-zellframing-hoehe-top6",
  "modus": "--probe",
  "erzeugtAm": "2026-12-01T03:25:37.473Z",
  "alphaSchwelle": 8,
  "zelleVollSchwelle": 92,
  "ergebnisse": [
    { "typ": "banshee",   "cellPx": 96, "cols": 4, "rows": 4, "zellenMitInhalt": 16, "contentH": 79.5, "contentHSpanne": [77, 84], "contentW": 58.0, "faktor": 1.2075, "worldHeightMAlt": 1.2,  "worldHeightMNeu": 1.449, "figurHoeheIstM": 0.994, "figurHoeheSollM": 1.2  },
    { "typ": "skeleton",  "cellPx": 96, "cols": 4, "rows": 4, "zellenMitInhalt": 16, "contentH": 77.0, "contentHSpanne": [74, 83], "contentW": 42.0, "faktor": 1.2468, "worldHeightMAlt": 1.1,  "worldHeightMNeu": 1.371, "figurHoeheIstM": 0.882, "figurHoeheSollM": 1.1  },
    { "typ": "scarecrow", "cellPx": 96, "cols": 4, "rows": 4, "zellenMitInhalt": 16, "contentH": 83.0, "contentHSpanne": [80, 84], "contentW": 56.5, "faktor": 1.1566, "worldHeightMAlt": 1.3,  "worldHeightMNeu": 1.504, "figurHoeheIstM": 1.124, "figurHoeheSollM": 1.3  },
    { "typ": "cultist",   "cellPx": 96, "cols": 4, "rows": 4, "zellenMitInhalt": 16, "contentH": 82.0, "contentHSpanne": [79, 83], "contentW": 57.0, "faktor": 1.1707, "worldHeightMAlt": 1.1,  "worldHeightMNeu": 1.288, "figurHoeheIstM": 0.94,  "figurHoeheSollM": 1.1  },
    { "typ": "bogzombie", "cellPx": 96, "cols": 4, "rows": 4, "zellenMitInhalt": 16, "contentH": 80.0, "contentHSpanne": [77, 84], "contentW": 53.0, "faktor": 1.2,    "worldHeightMAlt": 1.05, "worldHeightMNeu": 1.26,  "figurHoeheIstM": 0.875, "figurHoeheSollM": 1.05 },
    { "typ": "golem",     "cellPx": 96, "cols": 4, "rows": 4, "zellenMitInhalt": 16, "contentH": 81.5, "contentHSpanne": [74, 85], "contentW": 60.5, "faktor": 1.1779, "worldHeightMAlt": 1.6,  "worldHeightMNeu": 1.885, "figurHoeheIstM": 1.358, "figurHoeheSollM": 1.6  }
  ]
}
```

**Befund K1:** Alle 6 Typen liegen mit `contentH` 77–83 deutlich unter der vollen Zelle; die
sichtbare Figur ist aktuell 12–17 % zu klein (Figur ist 0,875–1,358 m statt 1,05–1,6 m).
`contentH >= 92` tritt bei keinem Typ auf → alle 6 werden kompensiert. `worldHeightM` wurde in
der Git-Historie dieser Sheets noch nie geaendert (je 1 Treffer in `git log -S`), es gibt also
keine Vorkompensation, die doppelt wirken koennte.

## K2 Befund + Revert: `sheet.json` ist NICHT die Wirkstelle (2026-12-01)

Der in K2 zunaechst angewandte Daten-Fix (`worldHeightM_neu = alt * 96 / contentH`, 6/6
kompensiert) wurde nach Quellenpruefung **wieder zurueckgenommen**. Belege:

1. **Der Renderer liest `sheet.json` gar nicht.** `src/render3d/billboards.ts` bezieht
   Humanoid-Hoehen aus der hartkodierten Tabelle `SHEET_CLASSES` (in `bindSheets()`:
   `entries.push({ classId, sheet: canvas, heightM: s.heightM })`; `HEIGHT_BY_CLASS` aus
   `SHEET_CLASSES` + `REAL_CLASSES`); `loadSheetCanvas()` laedt ausschliesslich
   `/v2/enemies/<id>/atlas.png`. `grep -rn "sheet.json" src/` findet nur Boss-/Prop-Kommentare.
   → Eine Aenderung an `sheet.json` hat **null Pixelwirkung**.
2. **Ein bestehender Pin erzwingt die Gleichheit**: `tests/render3d-atlas-humanoid.test.ts`
   (`expect(meta.worldHeightM).toBeCloseTo(s.heightM)` — „SSOT-Hoehe == Renderer“). Mit dem
   angewendeten Wert schlaegt er fehl (`expected 1.288 to be close to 1.1`), d. h. `worldHeightM`
   ist semantisch die **Soll-Welthoehe der Figur** (= Klassen-heightM), nicht die Hoehe der
   Atlas-Zelle.
3. **Die Kompensation ist bereits in Arbeit — in der Renderer-Lane**
   `m11-render3d-gegner-klassenband` (`src/render3d/billboards.ts`, fremder Claim): deren K2
   misst die Alpha-BBox-Fuellung je Atlas-Block (`contentFill`) und skaliert die Quad-Hoehe
   `enemyBillboardHeightM(classHeightM, contentFill) = classHeightM * Faktor / fill`. Das ist
   **genau derselbe Faktor** `96/contentH` wie hier — nur an der richtigen Stelle
   (Billboard-Scale) und mit `classHeightM` als sichtbarer Soll-Hoehe.
4. **Doppelkompensation:** Beide Aenderungen zusammen ergaeben fuer skeleton
   `Quad = 1,371 * 1,2468 = 1,709 m` → sichtbar 1,371 m statt 1,10 m (**+25 % zu gross**).

**Konsequenz:** Die Datenseite ist bereits korrekt (`worldHeightM` = Soll-Welthoehe
1,05–1,6 m, seit dem Import unveraendert); der Fix gehoert in den Billboard-Scale
(fremde Lane). Diese Lane liefert dafuer die **Faktortabelle** (K1) und einen **Guard-Test**
(K3), der Datenseite, Renderer-Klasse und Zellfuellung zusammenhaelt, damit ein erneuter
Atlas-Re-Crop nicht unbemerkt wieder eine zu kleine Figur erzeugt.

**Uebergebene Soll-Quad-Hoehen** (= `worldHeightM * 96 / contentH`, fuer die Renderer-Lane):

| Typ | Soll-Welthoehe (data) | contentH | benoetigte Quad-Hoehe |
|---|---|---|---|
| banshee   | 1.20 | 79.5 | 1.449 |
| skeleton  | 1.10 | 77.0 | 1.371 |
| scarecrow | 1.30 | 83.0 | 1.504 |
| cultist   | 1.10 | 82.0 | 1.288 |
| bogzombie | 1.05 | 80.0 | 1.260 |
| golem     | 1.60 | 81.5 | 1.885 |

`node scripts/m11-zellframing-hoehe.mjs --probe` liefert die Tabelle weiterhin; `--apply`
bleibt als Notfall-Hebel im Werkzeug (dann darf die Renderer-Seite die Fuellung NICHT
zusaetzlich kompensieren), ist auf diesem Branch aber **nicht** angewendet. Der Daten-Diff
dieser Lane ist damit 0 Zeilen.

## K3 Unit-Test: Guard fuer Daten ↔ Renderer ↔ Zellfuellung (2026-12-01)

`tests/render3d-zellframing-hoehe-top6.test.ts` — 37 Tests, `npx vitest run …` gruen,
`npx tsc --noEmit` sauber. Der Test pinnt den **Zusammenhang** statt einer Wert-Aenderung:

- Baseline-Kopie im Testfile (`BASELINE`: Soll-Welthoehe + contentH aus der K1-Probe) —
  kein Selbstbezug.
- (a) `worldHeightM` (Daten) **==** Klassen-heightM aus `HEIGHT_BY_CLASS`
  (`src/render3d/billboards.ts`) — Daten und Renderer-SSOT duerfen nicht auseinanderlaufen.
- (b) `contentH` live aus `atlas.png` == K1-Baseline; daraus Faktor `96/contentH` ==
  Baseline-Faktor (±0,5 %) und `benoetigte Quad-Hoehe >= Soll-Welthoehe` (nur hochskalieren).
- (c) `cellPx` 96, `cols/rows` 4x4, exakt 13 Keys und SHA-256 ueber die kanonische Rest-JSON
  (Sheet ohne `worldHeightM`) = Baseline → alle uebrigen Keys byte-gleich.
- Sichtbare Figur (`Quad * contentH/96`) trifft bei gesetztem Faktor die Soll-Welthoehe
  (±0,5 %).

Der Test schlaegt damit fehl, wenn (i) die Datenseite ohne Renderer verschoben wird,
(ii) die Renderer-Klasse ohne Datenangleich wandert oder (iii) ein neuer Atlas-Crop die
Fuellung aendert, ohne dass der Quad-Faktor nachgezogen wird.

Das Skript exportiert `messeTyp()` und `cli()`; die CLI laeuft nur bei direktem Aufruf
(`process.argv[1] === fileURLToPath(import.meta.url)`), der Import aus dem Test hat keine
Nebenwirkungen. **Hinweis:** `--apply` ist nicht idempotent (ein zweiter Lauf wuerde doppelt
kompensieren) — Eingabe ist immer der unkompensierte Stand.
