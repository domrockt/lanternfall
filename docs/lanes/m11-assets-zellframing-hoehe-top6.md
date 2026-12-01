# Lane m11-assets-zellframing-hoehe-top6 — Zell-Framing-Nebenwirkung beheben

**Ziel (Briefing-Wortlaut vom Lane-Start):** Die Figuren der 6 bereits gemergten Typen
(banshee, skeleton, scarecrow, cultist, bogzombie, golem) waren seit dem Neu-Crop
(`m11-assets-zellframing-top6`, 02:52Z) zu klein, **solange die Zellfuellung nicht
kompensiert wurde**: der Inhalt fuellt nur ~80–86 von 96 Zellenpixeln, ein an der vollen Zelle
haengendes Billboard rendert dann eine ~10–25 % kleinere Figur. Diese Lane stellte die
Soll-Welthoehe zunaechst daten-only in `sheet.json` (`worldHeightM`) wieder her — **das wurde
zurueckgenommen** (K2), weil der Renderer die Kompensation selbst uebernimmt (gemergt mit
`7f8ce392`; siehe Korrektur-Abschnitt am Ende). Kein Shader-, kein Billboard-Code, keine
Atlas-Pixel in dieser Lane.

**Hebel:** `worldHeightM_neu = round3(worldHeightM_alt * 96 / contentH)`, mit
`contentH` = Median der Alpha-BBox-Hoehen (alpha >= 8) aller 16 Zellen (96 px, 4x4).
Kein Hochskalieren bei `contentH >= 92` (Zelle praktisch voll).

**Werkzeug:** `node scripts/m11-zellframing-hoehe.mjs --probe` (Tabelle + JSON-Beleg, schreibt
nichts) / `--apply` (schreibt nur den Key `worldHeightM` in die 6 `sheet.json`).
Belege: `~/games/.evidence/m11-assets-zellframing-hoehe-top6/probe.json` bzw. `after.json`.

> **Korrektur 2026-12-01 (Doku gegen den gemergten Stand):** Drei Aussagen dieser Doku
> waren nach dem Merge der Klassenband-Lane (`7f8ce392`) falsch:
> (1) „Figuren 15–24 % zu klein“ beschreibt einen **Messstand vor dem Merge**, dessen Pfad
> (`setInstanceOverride` mit explizitem `h`) die Füllungs-Kompensation umgeht — auf main ist
> die Kompensation aktiv, die Silhouette ist ~+6 % über der Soll-Welthöhe (gewollt);
> (2) die Testdatei hat **31** Tests (1 + 6×5), nicht 37;
> (3) die „Ziel-Quad-Höhen“-Tabellen sind gegen den gemergten Renderer ungültig und würden
> doppelt kompensieren — sie sind unten gestrichen.
> Belegstellen je Aussage im Abschnitt **„Korrektur 2026-12-01“** am Ende der Datei.
> **Weiter gültig:** `sheet.json` ist nicht der Renderpfad (K2), und die PNG-/BBox-Messung per
> ImageMagick ist als zweite Implementierung unabhängig bestätigt (K1-Gegenprobe).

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

„Figur ist“ = `worldHeightM_alt * contentH / cellPx` (Billboard haengt an der vollen Zelle **ohne**
Füllungs-Kompensation) — also die Rechnung fuer den Stand **vor** dem Merge von `7f8ce392`,
nicht der heutige Ist-Stand auf main; „Figur soll“ = `worldHeightM_alt`, die Welthoehe, die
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

**Befund K1:** Alle 6 Typen liegen mit `contentH` 77–83 deutlich unter der vollen Zelle. Wuerde
das Billboard an der vollen Zelle haengen **und die Fuellung nicht kompensieren** (Stand vor
`7f8ce392`), waere die Figur 12–17 % zu klein (Figur ist 0,875–1,358 m statt 1,05–1,6 m).
Der gemergte Renderer kompensiert die Fuellung jedoch selbst (Korrektur-Abschnitt), d. h. die
Rechnung dieser Spalte ist der **Vorher-Stand**, kein Ist-Stand. `contentH >= 92` tritt bei
keinem Typ auf → alle 6 werden vom Renderer kompensiert. `worldHeightM` wurde in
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
3. **Die Kompensation ist in der Renderer-Lane
   `m11-render3d-gegner-klassenband` entstanden und mit `7f8ce392` gemergt**: deren K2
   misst die Alpha-BBox-Fuellung je Atlas-Block (`contentFill`) und skaliert die Quad-Hoehe
   `enemyBillboardHeightM(classHeightM, contentFill) = 1,06 * classHeightM / fill`
   (`src/render3d/billboards.ts:531`, `:546-551`, Aufrufstelle `:1195`). Das ist
   **genau derselbe Faktor** `96/contentH` wie hier — nur an der richtigen Stelle
   (Billboard-Scale) und mit `classHeightM` als sichtbarer Soll-Hoehe.
4. **Doppelkompensation:** Beide Aenderungen zusammen ergaeben fuer skeleton
   `Quad = 1,371 * 1,2468 = 1,709 m` → sichtbar 1,371 m statt 1,10 m (**+25 % zu gross**).

**Konsequenz:** Die Datenseite ist bereits korrekt (`worldHeightM` = Soll-Welthoehe
1,05–1,6 m, seit dem Import unveraendert); der Fix gehoert in den Billboard-Scale
(fremde Lane). Diese Lane liefert dafuer die **Faktortabelle** (K1) und einen **Guard-Test**
(K3), der Datenseite, Renderer-Klasse und Zellfuellung zusammenhaelt, damit ein erneuter
Atlas-Re-Crop nicht unbemerkt wieder eine zu kleine Figur erzeugt.

**Uebergebene Soll-Quad-Hoehen — GESTRICHEN (2026-12-01).** Hier stand eine Tabelle
`worldHeightM * 96 / contentH` (1,449 / 1,371 / 1,504 / 1,288 / 1,260 / 1,885 m). Sie ist gegen
den gemergten Renderer **ungueltig**: der rechnet seit `7f8ce392` selbst
`Quad = 1,06 * classHeightM / contentFill` (`src/render3d/billboards.ts:531`, `:546-551`,
`:1195`). Wer die Tabelle zusaetzlich anwendet, kompensiert doppelt (skeleton: 1,371 m Quad
auf ein bereits kompensiertes 1,454-m-Quad → sichtbar 1,75 m statt ~1,17 m). Verbindlich ist:
**Quad = 1,06 × Klassenhoehe / Fuellung, sichtbare Silhouette = 1,06 × Klassenhoehe** — der
+6-%-Huellkurven-Faktor ist gewollt (Zielmitte des Klassenbands), kein Fehler
(`tests/render3d-gegner-klassenband.test.ts:126` pinnt die Kette).

`node scripts/m11-zellframing-hoehe.mjs --probe` liefert die contentH-Tabelle weiterhin; `--apply`
bleibt als Notfall-Hebel im Werkzeug (dann darf die Renderer-Seite die Fuellung NICHT
zusaetzlich kompensieren), ist auf diesem Branch aber **nicht** angewendet. Der Daten-Diff
dieser Lane ist damit 0 Zeilen.

## K3 Unit-Test: Guard fuer Daten ↔ Renderer ↔ Zellfuellung (2026-12-01)

`tests/render3d-zellframing-hoehe-top6.test.ts` — **31 Tests** (1 Sammel-Test „deckt genau die
6 Lane-Typen ab“ + 5 Pruefungen je Typ = 1 + 6×5; `npx vitest run …` → `Tests 31 passed (31)`,
rc=0), `npx tsc --noEmit` sauber. Der Test pinnt den **Zusammenhang** statt einer Wert-Aenderung:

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

## K4 In-Game-Beleg (2026-12-01) — **Messstand VOR Merge `7f8ce392`, Messpfad umgeht den Kompensationspfad**

> **Wichtig (Korrektur 2026-12-01):** Dieser Abschnitt beschreibt einen Messlauf auf einem
> dist-Build **vor** dem Merge der Klassenband-Lane. Der Messpfad setzt die Figur mit
> explizitem `h = Soll` ueber `setInstanceOverride` (`src/render3d/billboards.ts:1019`,
> angewandt `:1395`); `billboardHeightFor` gibt bei gesetztem `h` sofort zurueck (`:1192`) und
> **ueberspringt** damit `enemyBillboardHeightM` (`:1195`). Gemessen wurde also ein Quad in
> Hoehe der Soll-Welthoehe, ohne Fuellungs-Kompensation (Skript: `h` = `worldHeightMAlt`,
> `scripts/m11-zellframing-hoehe.mjs:254` / `:371`). Die Zahlen −15 … −24 % sind daher der
> **Vorher-Stand vor dem Merge**, nicht der heutige Ist-Stand von main. Auf main ist die
> Kompensation aktiv: Quad = `1,06 * classHeightM / contentFill`, sichtbare Silhouette =
> `1,06 * classHeightM` (also ~+6 % ueber der Soll-Welthoehe, gewollt) — s. Abschnitt
> „Korrektur 2026-12-01“. Die alten Spalten „Quad Briefing-Formel“ / „Quad kalibriert“ und die
> daraus gebaute Ziel-Quad-Tabelle sind **gestrichen** (sie wuerden doppelt kompensieren).

`node scripts/m11-zellframing-hoehe.mjs --ingame` — echter Renderpfad (`?res=host&sim=bind`,
1280x720, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, **0 JS-Fehler**).
Methode je Typ: Figur per Probe-Hook `setInstanceOverride` einzeln vor die Spiel-Kamera setzen
(2,5 m vor dem Anker, ~27 m Kameraabstand), alle uebrigen Meshes + Bodenschatten aus (Lichter
bleiben), Screenshot mit/ohne Billboard-Mesh → Hide-Diff → Alpha-BBox in CSS-px; Meter aus der
eigenen Fuss-Kopf-Projektion (`quadPxCss / Instanz-Skala`, damit die Distanznaeherung
rausfaellt). Je Typ frischer Seitenzustand. Vorher/Nachher im **selben Lauf**.
Beleg-JSON: `~/games/.evidence/m11-assets-zellframing-hoehe-top6/ingame.json`,
Einzel-Shots `ingame-<typ>-{vorher,nachher,nachher-sheet,fein}.png`, Szene-Shots
`ingame-szene-{vorher,nachher,sim}.png`. Kontaktbogen: `shots/abnahme/m11-zellframing-hoehe-top6-kontaktbogen.png`.

Historische Messung (Bypass-Pfad, Quad = Soll, also ohne Fuellungs-Kompensation):

| Typ | Soll | Figur gemessen (Quad=Soll) | Delta |
|---|---|---|---|
| banshee | 1.2 | 0.96 | −20.22 % |
| skeleton | 1.1 | 0.87 | −21.03 % |
| scarecrow | 1.3 | 1.09 | −16.08 % |
| cultist | 1.1 | 0.91 | −16.86 % |
| bogzombie | 1.05 | 0.89 | −14.97 % |
| golem | 1.6 | 1.22 | −23.98 % |

**Befund (Stand vor `7f8ce392`):** Mit einem Quad in Hoehe der Soll-Welthoehe und ohne
Kompensation ist die sichtbare Figur −15 … −24 % zu klein (0,87 m statt 1,10 m … 1,22 m statt
1,60 m). Genau diesen Verlust behebt die Klassenband-Lane im Renderer:
`enemyBillboardHeightM(classHeightM, contentFill) = 1,06 * classHeightM / fill`
(`src/render3d/billboards.ts:546-551`), gepinnt in
`tests/render3d-gegner-klassenband.test.ts:126` („Sichtbarer Anteil = Quad × Fuellung =
Huellkurve“). Die im Bypass gemessene Render-Fuellung ist 0,760–0,850 (banshee 0,798 /
skeleton 0,790 / scarecrow 0,839 / cultist 0,831 / bogzombie 0,850 / golem 0,760) und liegt
systematisch etwas unter der Fuellung des Sheet-Atlasses (0,802–0,865): im kombinierten Atlas
und im Alpha-Test des Shaders geht an den Kanten noch etwas verloren — deshalb kompensiert der
Renderer mit der **gemessenen** `contentFill`, nicht mit dem Sheet-Median.

**Ziel-Quad-Hoehen: GESTRICHEN (2026-12-01).** Die frueher hier stehende Tabelle (kalibrierte
Quads 1,531 / 1,433 / 1,533 / 1,330 / 1,233 / 2,073 m) ist gegen den gemergten Renderer
**ungueltig**. Verbindlich ist die Formel des Renderers: **`1,06 * classHeightM / fill`,
sichtbare Huellkurve = `1,06 * classHeightM`** — der +6-%-Faktor
(`ENEMY_ENVELOPE_TARGET_FACTOR`, `billboards.ts:531`) ist gewollt. Kein Nachkalibrieren, kein
Daten-Aufschlag.

**Abnahme K4 (Stand vor dem Merge):** im Bypass-Pfad war die Figur −15 … −24 % zu klein belegt,
iGPU-Renderer, 0 JS-Fehler, Kontaktbogen
`shots/abnahme/m11-zellframing-hoehe-top6-kontaktbogen.png`. Der Bogen zeigt die
Groessenwirkung der Kompensation als Bild; er belegt **nicht**, dass main vor dem Merge zu
kleine Figuren hatte — die Zahlen stammen aus dem Bypass-Pfad.

Hinweis zur Messung: im isolierten Frame bleibt der Held sichtbar (er haengt nicht am
Billboard-Mesh); die BBox wird deshalb um die projizierte Figur gecroppt, der Held liegt
ausserhalb. Die Zahlen sind Reproduktionen mit je frischem Seitenzustand — ohne Reload
kollabierten die Messungen ab dem zweiten Typ (Debug-Hook-Zustand), deshalb der Reload je Typ.

## K5 Bilanz + Uebergabe (2026-12-01)

**Ergebnis in einem Satz (korrigiert 2026-12-01):** Die Zell-Framing-Nebenwirkung war real —
solange die Füllung nicht kompensiert wurde, rendete die Figur 15–24 % zu klein (Messstand vor
Merge `7f8ce392`, Bypass-Pfad). Sie sitzt **nicht in den Daten**, sondern im Billboard-Scale;
die dort gemergte Kompensation (`1,06 * classHeightM / contentFill`) behebt sie — d. h. auf
main ist die sichtbare Hüllkurve absichtlich ~+6 % über der Soll-Welthöhe, **nicht** 15–24 %
zu klein. Ein Daten-Fix wurde bewusst **nicht** angewendet (sonst Doppelkompensation).

**Was geliefert ist**

| Artefakt | Zweck | Beleg |
|---|---|---|
| `scripts/m11-zellframing-hoehe.mjs` | `--probe` (contentH/Faktor je Typ, JSON-Beleg), `--apply` (Notfall-Hebel, ungenutzt), `--ingame` (In-Game-Silhouette vorher/nachher, 1280x720) | `probe.json`, `ingame.json` in `~/games/.evidence/m11-assets-zellframing-hoehe-top6/` |
| `tests/render3d-zellframing-hoehe-top6.test.ts` | Guard: Daten-Soll-Hoehe == Renderer-Klasse, contentH/Faktor ±0,5 %, Quad ≥ Soll, 13 Keys + Rest-SHA | **31 Tests** gruen (1 + 6×5), `tsc` sauber |
| `shots/abnahme/m11-zellframing-hoehe-top6-kontaktbogen.png` | 6 Typen vorher/kalibriert im echten Render | 3x nearest, Labels mit Messwerten |
| Lane-Doku (diese Datei) | Befund, Zahlen, Uebergabe | – |

**Was NICHT geliefert ist (und warum)**

- Kein `worldHeightM`-Diff: `sheet.json` wird zur Laufzeit nicht gelesen; die Werte sind die
  Soll-Welthoehen und bleiben unveraendert (Diff = 0 Zeilen). Details im K2-Abschnitt.
- Kein Renderer-Fix hier: `src/render3d/billboards.ts` war fremd geclaimt
  (`m11-render3d-gegner-klassenband`); die Fuellungs-Kompensation ist dort entstanden und mit
  `7f8ce392` gemergt (`enemyBillboardHeightM`, `billboards.ts:546-551`).
- **Kein offener Punkt mehr (korrigiert 2026-12-01):** Die Wirkung ist mit `7f8ce392` im Spiel
  — die Figuren sind auf main **nicht** mehr 15–24 % zu klein.

**Uebergabe an `m11-render3d-gegner-klassenband` — erledigt, Tabelle GESTRICHEN (2026-12-01).**
Die hier gestandene Ziel-Quad-Tabelle (1,531 / 1,433 / 1,533 / 1,330 / 1,233 / 2,073 m) ist
gegen den gemergten Renderer **ungueltig** — die Lane hat die Kompensation selbst gebaut und
gemergt, ein Nachziehen dieser Zahlen wuerde doppelt kompensieren. Verbindlich:
`Quad = 1,06 * classHeightM / contentFill`, sichtbare Huellkurve `= 1,06 * classHeightM`
(`billboards.ts:531`, `:546-551`, `:1195`; `tests/render3d-gegner-klassenband.test.ts:126`).

**Hinweis fuer die 15 noch offenen Typen** (`m11-assets-zellframing-rest-a/-b`: abom, lich,
voidcaller, bat, reaper_bat, ghoul, imp, gargoyle, bog_rat, witchling, crow, harpy, knight,
wraith, spider): nach ihrem Merge dasselbe Vorgehen —
`node scripts/m11-zellframing-hoehe.mjs --probe` fuer die contentH-Tabelle; die Hoehe regelt der
Renderer selbst (`1,06 * classHeightM / contentFill`), ein Daten-Aufschlag ist **nicht** noetig.
`--ingame` mit explizitem `h` misst nur den Bypass-Pfad (ohne Kompensation) und taugt nicht als
Ist-Stand-Beleg. `TYPEN` im Skript dafuer erweitern. Diese Lane hat die fremden Typen bewusst
nicht angefasst (Claim).

**Abnahme-Checkliste**

| Kriterium | Status | Beleg |
|---|---|---|
| `worldHeightM`-Diff nur die 6 Sheets, sonst byte-gleich | erfuellt (Diff = 0 Zeilen, weil Daten nicht die Wirkstelle sind — begruendet) | K2-Abschnitt, `git diff` |
| Faktor je Typ = 96/contentH (Toleranz 0,5 %) | erfuellt (Test pinnt Faktor je Typ) | **31 Tests** gruen |
| In-Game: Figurhoehe trifft Soll ±5 % | Zahlen aus dem Bypass-Pfad (h = Soll); fuer den gemergten Renderer **ungueltig**, dort gilt `1,06 * classHeightM` | K4, Korrektur-Abschnitt |
| Vorher messbar zu klein, Zahl belegt | erfuellt fuer den Stand **vor** `7f8ce392`: −14,97 … −23,98 % | K4-Tabelle |
| `npx vitest run tests/render3d-zellframing-hoehe-top6.test.ts` gruen, `tsc` sauber | erfuellt | 31/31, rc=0 |
| `npm test` einmal vor K5 gruen | erfuellt: 503 Dateien / 5150 Tests | `~/tmp/m11-assets-zellframing-hoehe-top6/test.log` |
| art-director ≥ 4/5 auf dem Kontaktbogen | siehe AD-Abschnitt | AD-Session |
| Renderer-String + 0 JS-Fehler | erfuellt: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 | `ingame.json` |

**Empfehlung an den Lead (aktualisiert 2026-12-01):** Die Zielgroesse der Gegner sitzt in der
Renderer-Lane und ist mit `7f8ce392` gemergt. Diese Lane ist als Mess-/Uebergabe-Lane
abgeschlossen; ein erneutes Anwenden der Daten-Formel (oder der gestrichenen Ziel-Quad-Tabelle)
ist schaedlich, weil der Renderer die Fuellung bereits selbst kompensiert.

## AD-Abnahme (art-director, 2026-12-01)

**Note 4/5 — PASS** auf `shots/abnahme/m11-zellframing-hoehe-top6-kontaktbogen.png`.

Begruendung (Auszug): rechts in allen sechs Zeilen sichtbar groesser (+15–24 %), kalibrierte
Hoehen 1,05–1,58 m = innerhalb ±2,2 % der Sollwerte, „die Zwerge sind weg", Groessenreihenfolge
plausibel (golem > scarecrow > banshee > skeleton ≈ cultist > bogzombie), 3x-Skalierung echt
nearest, nichts verzerrt, keine Ueberlappung mit fremder Geometrie, Labels lesbar.

Nebenbefunde (NICHT in dieser Lane behebbar — `atlas.png`/Shader sind tabu, gehoeren in die
Asset-/Renderer-Lanes; als Zeile in `~/games/.dispatch/requests.md` gemeldet):

1. Weiche, halbtransparente Bilinear-Raender an banshee (Haende/Schweif), skeleton (Arm),
   scarecrow (Aermel), bogzombie (Arm/Bein) → Sampler hart stellen (`NearestFilter`,
   `generateMipmaps = false`, `alphaTest ≈ 0,5`).
2. cultist (Violett) und bogzombie (Oliv) loesen sich vor dem dunklen Grund fast auf →
   1 px dunklere Kontur + hellere Randkante (Asset/Renderer).
3. Texel-Dichte springt zwischen den Typen (golem ~2x groeber als skeleton bei gleicher
   Distanz) → Aufloesung angleichen oder Regel dokumentieren.
4. Der Bogen hat kein Bezugsobjekt im Frame; ein gehaltener Spieler (1,75 m) wuerde „richtige
   Groesse" visuell pruefbar machen (Messung liefert die Zahlen, das Bild nicht).
5. Golem: Kopf verschmilzt mit den Schultern, oberste Anim-Frames gegen Zellrand pruefen.
6. banshee +2,12 % / golem −0,97 % — innerhalb der Toleranz, kein Nachziehen noetig.

Fuer diese Lane zaehlt Punkt 1–3/5 nicht als FAIL: das Kontaktbogen-Bild zeigt bewusst nur die
Groessenfrage (Crops aus dem echten Frame, 3x nearest), die Pixelqualitaet der Sheets ist
unveraendert und nicht Teil dieses Auftrags.

> **Fussnote zur AD-Abnahme (Doku-Korrektur 2026-12-01):** Die Zahlen im AD-Text
> („+15–24 %“, „kalibrierte Hoehen 1,05–1,58 m“, Punkt 6 banshee +2,12 % / golem −0,97 %)
> beziehen sich auf die **Bildpaare des Bypass-Pfads** (Quad = Soll vs. kalibriertes Quad) und
> sind als Bildurteil gueltig. Sie sind **kein** Ist-Stand von main: dort gilt
> `Quad = 1,06 * classHeightM / contentFill` (`src/render3d/billboards.ts:531`, `:546-551`).
> Die AD-Note 4/5 selbst bleibt gueltig (Silhouetten lesbar, Groessenreihenfolge plausibel).

## Korrektur 2026-12-01 — Doku gegen den gemergten Stand

Ausloeser: Korrektur-Meldung 2026-12-01 05:3xZ (Reviewer-FAIL zur gemergten Lane
#30194-#30198). Drei Aussagen dieser Doku waren nach dem Merge von
`m11-render3d-gegner-klassenband` (`7f8ce392`) falsch. Jede Ersatzaussage ist unten mit
Datei:Zeile bzw. Testlauf belegt; alle drei sind im Text oben ersetzt, die alten Tabellen
sind gestrichen. **Kein Code, kein Test, kein Asset geaendert — nur diese Doku.**

### (1) „Figuren 15–24 % zu klein“ war kein gueltiger Ist-Stand

Der Renderer kompensiert die Zellfuellung bereits:

- `src/render3d/billboards.ts:531` — `export const ENEMY_ENVELOPE_TARGET_FACTOR = 1.06;`
- `src/render3d/billboards.ts:534-536` — `enemyEnvelopeHeightM(h) = h * 1.06`
- `src/render3d/billboards.ts:546-551` — `enemyBillboardHeightM(classHeightM, contentFill)
  = enemyEnvelopeHeightM(classHeightM) / fill` (= `1,06 * classHeightM / fill`)
- `src/render3d/billboards.ts:1195` — der Produktionspfad ruft genau diese Funktion:
  `return enemyBillboardHeightM(hClass, this.contentFillForType(type));`
- `tests/render3d-gegner-klassenband.test.ts:126` — pinnt die Kette
  („Quad-Hoehe = heightM × 1,06 / Zellfuellung“; „Sichtbarer Anteil = Quad × Fuellung =
  Huellkurve“), also sichtbare Silhouette = `1,06 × classHeightM`.

Die `--ingame`-Messung lief ueber den Probe-Hook `setInstanceOverride` **mit explizitem
`h = Soll`** und umging damit genau diesen Pfad:

- `src/render3d/billboards.ts:1019-1020` — `setInstanceOverride` speichert die Liste,
- `src/render3d/billboards.ts:1395` — `let h = this.billboardHeightFor(type, o.h);`,
- `src/render3d/billboards.ts:1192` — `if (explicitH !== undefined) return explicitH;`
  → Rueckgabe **vor** der Kompensation in `:1195`,
- `scripts/m11-zellframing-hoehe.mjs:254` und `:371` — das Skript uebergibt `h`
  (aus `worldHeightMAlt`, siehe `:538`) an `setInstanceOverride`.

Ergebnis: Die −15 … −24 % aus K4 sind der **Vorher-Stand vor dem Merge `7f8ce392`** (Quad =
Soll, ohne Kompensation), nicht der heutige Ist-Stand. Auf main liegt die sichtbare
Huellkurve bei `1,06 × classHeightM`, also **~+6 %** ueber der Soll-Welthoehe — gewollt
(Zielmitte des Klassenbands, `billboards.ts:512-530`).

### (2) Testzahl ist 31, nicht 37

`npx vitest run tests/render3d-zellframing-hoehe-top6.test.ts` (2026-12-01, dieser Worktree):

```
 Test Files  1 passed (1)
      Tests  31 passed (31)
   Duration  727ms
```

Struktur = 1 Sammel-Test „deckt genau die 6 Lane-Typen ab“ + 5 Pruefungen je Typ
(`tests/render3d-zellframing-hoehe-top6.test.ts:92` und `:97` ff.) → 1 + 6×5 = 31.
Die „37“ war eine Fehlzaehlung im damaligen Commit-Text; die Testdatei selbst ist unveraendert.

### (3) Die „Ziel-Quad-Hoehen“-Tabelle ist ungueltig

Die Tabellen (1,449/1,371/1,504/1,288/1,260/1,885 m bzw. kalibriert
1,531/1,433/1,533/1,330/1,233/2,073 m) sind gegen den gemergten Renderer falsch: sie
unterstellen ein unkompensiertes Quad und wuerden auf dem bereits kompensierten
`1,06 * classHeightM / fill` **doppelt** kompensieren (skeleton: 1,371 m Daten-Quad ×
1,454 m Renderer-Quad → sichtbar ~1,75 m statt ~1,17 m). Gueltig ist allein:
**Quad = 1,06 × Klassenhoehe / Fuellung, sichtbare Huellkurve = 1,06 × Klassenhoehe**
(`billboards.ts:531`, `:546-551`, `:1195`; `tests/render3d-gegner-klassenband.test.ts:126`).
Der +6-%-Faktor ist gewollt, kein Fehler.

### Weiter gueltig (nicht korrigiert)

- **`sheet.json` ist nicht der Renderpfad** (`src/render3d/billboards.ts:506-509`:
  `HEIGHT_BY_CLASS` aus `SHEET_CLASSES`/`REAL_CLASSES`; `loadSheetCanvas()` laedt nur
  `atlas.png`) — K2 bleibt stehen.
- **Die PNG-/BBox-Messung per ImageMagick** (Median der Alpha-BBox-Hoehen je Zelle) ist als
  unabhaengige zweite Implementierung bestaetigt (skeleton 77, golem 81.5, cultist 82 —
  identisch zur Skript-Probe) — K1-Gegenprobe bleibt stehen.
- Der `--probe`-Pfad (contentH je Typ) ist unveraendert gueltig; `--apply` bleibt Notfall-Hebel.
