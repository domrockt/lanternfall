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

## K4 In-Game-Beleg (2026-12-01)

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

| Typ | Soll | Figur VORHER (Quad=Soll) | Delta | Quad Briefing-Formel | Figur | Delta | Quad kalibriert | Figur NACHHER | Delta |
|---|---|---|---|---|---|---|---|---|---|
| banshee | 1.2 | 0.96 | −20.22 % | 1.449 | 1.16 | −3.60 % | 1.531 | 1.23 | +2.12 % |
| skeleton | 1.1 | 0.87 | −21.03 % | 1.371 | 1.07 | −2.86 % | 1.433 | 1.12 | +1.39 % |
| scarecrow | 1.3 | 1.09 | −16.08 % | 1.504 | 1.27 | −2.44 % | 1.533 | 1.29 | −0.44 % |
| cultist | 1.1 | 0.91 | −16.86 % | 1.288 | 1.07 | −2.62 % | 1.330 | 1.10 | −0.36 % |
| bogzombie | 1.05 | 0.89 | −14.97 % | 1.260 | 1.07 | +2.10 % | 1.233 | 1.05 | +0.30 % |
| golem | 1.6 | 1.22 | −23.98 % | 1.885 | 1.43 | −10.48 % | 2.073 | 1.58 | −0.97 % |

**Befund:** Im heutigen Renderpfad ist die sichtbare Figur **15–24 % zu klein** (0,87 m statt
1,10 m … 1,22 m statt 1,60 m) — genau die Zellfuellung, die beim Neu-Crop verloren ging.
Die *gemessene* Fuellung im Render ist 0,760–0,850 (banshee 0,798 / skeleton 0,790 /
scarecrow 0,839 / cultist 0,831 / bogzombie 0,850 / golem 0,760) und liegt damit systematisch
etwas unter der Fuellung des Sheet-Atlasses (0,802–0,865): im kombinierten Atlas und im
Alpha-Test des Shaders geht an den Kanten noch etwas verloren.

**Ziel-Quad-Hoehen fuer die Renderer-Lane** (aus der gemessenen Render-Fuellung, damit die
Silhouette exakt die Soll-Welthoehe trifft — Toleranz erfuellt: −0,4 … +2,1 %):

| Typ | Soll | Ziel-Quad (kalibriert) | Faktor vs. Soll |
|---|---|---|---|
| banshee | 1.20 | 1.531 | 1.276 |
| skeleton | 1.10 | 1.433 | 1.303 |
| scarecrow | 1.30 | 1.533 | 1.179 |
| cultist | 1.10 | 1.330 | 1.209 |
| bogzombie | 1.05 | 1.233 | 1.174 |
| golem | 1.60 | 2.073 | 1.296 |

Die Briefing-Formel `Soll * 96/contentH` (Sheet-Median) trifft es bis auf golem (−10,5 %) schon
gut (−3,6 … +2,1 %); der Unterschied kommt daher, dass `contentH` ein Median ueber alle 16
Zellen ist, waehrend im Frame nur Zelle (0,0) zu sehen ist und der Atlas/Alpha-Test die Kanten
zusaetzlich beschneidet. **Empfehlung an `m11-render3d-gegner-klassenband`:** Fuellung am
*gerenderten* Block messen (nicht am Sheet-Median) und den Faktor pro Klasse kalibrieren; die
Spalte „Ziel-Quad" ist die direkt verwendbare Zahl.

**Abnahme K4:** Silhouette trifft die Soll-Welthoehe ±5 % (max. Abweichung 2,12 %, 6/6 PASS),
Vorher-Zustand messbar zu klein (−15 … −24 %), iGPU-Renderer, 0 JS-Fehler, Kontaktbogen
`shots/abnahme/m11-zellframing-hoehe-top6-kontaktbogen.png` (je Typ links Quad=Soll, rechts
kalibriert).

Hinweis zur Messung: im isolierten Frame bleibt der Held sichtbar (er haengt nicht am
Billboard-Mesh); die BBox wird deshalb um die projizierte Figur gecroppt, der Held liegt
ausserhalb. Die Zahlen sind Reproduktionen mit je frischem Seitenzustand — ohne Reload
kollabierten die Messungen ab dem zweiten Typ (Debug-Hook-Zustand), deshalb der Reload je Typ.

## K5 Bilanz + Uebergabe (2026-12-01)

**Ergebnis in einem Satz:** Die Zell-Framing-Nebenwirkung ist belegt und quantifiziert
(Figuren 15–24 % zu klein), sie sitzt aber **nicht in den Daten**, sondern im Billboard-Scale —
die hier gebaute Faktortabelle und der Guard-Test liefern der Renderer-Lane alles, was fuer den
Fix noetig ist. Ein Daten-Fix wurde bewusst **nicht** angewendet (sonst Doppelkompensation).

**Was geliefert ist**

| Artefakt | Zweck | Beleg |
|---|---|---|
| `scripts/m11-zellframing-hoehe.mjs` | `--probe` (contentH/Faktor je Typ, JSON-Beleg), `--apply` (Notfall-Hebel, ungenutzt), `--ingame` (In-Game-Silhouette vorher/nachher, 1280x720) | `probe.json`, `ingame.json` in `~/games/.evidence/m11-assets-zellframing-hoehe-top6/` |
| `tests/render3d-zellframing-hoehe-top6.test.ts` | Guard: Daten-Soll-Hoehe == Renderer-Klasse, contentH/Faktor ±0,5 %, Quad ≥ Soll, 13 Keys + Rest-SHA | 37 Tests gruen, `tsc` sauber |
| `shots/abnahme/m11-zellframing-hoehe-top6-kontaktbogen.png` | 6 Typen vorher/kalibriert im echten Render | 3x nearest, Labels mit Messwerten |
| Lane-Doku (diese Datei) | Befund, Zahlen, Uebergabe | – |

**Was NICHT geliefert ist (und warum)**

- Kein `worldHeightM`-Diff: `sheet.json` wird zur Laufzeit nicht gelesen; die Werte sind die
  Soll-Welthoehen und bleiben unveraendert (Diff = 0 Zeilen). Details im K2-Abschnitt.
- Kein Renderer-Fix: `src/render3d/billboards.ts` ist fremd geclaimt
  (`m11-render3d-gegner-klassenband`, dort laeuft die Fuellungs-Kompensation bereits).
- **Offener Punkt:** Die Wirkung im Spiel tritt erst mit dem Merge von
  `m11-render3d-gegner-klassenband` ein. Bis dahin rendert das Spiel die Figuren weiter
  15–24 % zu klein.

**Uebergabe an `m11-render3d-gegner-klassenband`** (Ziel-Quad-Hoehen, gemessen, nicht gerechnet):

| Typ | Soll-Welthoehe | Ziel-Quad | Faktor |
|---|---|---|---|
| banshee | 1.20 m | 1.531 m | 1.276 |
| skeleton | 1.10 m | 1.433 m | 1.303 |
| scarecrow | 1.30 m | 1.533 m | 1.179 |
| cultist | 1.10 m | 1.330 m | 1.209 |
| bogzombie | 1.05 m | 1.233 m | 1.174 |
| golem | 1.60 m | 2.073 m | 1.296 |

Zwei Fallstricke, die dort zu beachten sind:
1. `contentFill` **am gerenderten Block** kalibrieren, nicht am Sheet-Median (`96/contentH`
   liegt 3–10 % zu niedrig; golem −10,5 %). Grund: Median ueber 16 Zellen ≠ sichtbare Zelle
   (0,0), plus Alpha-Test/AA an den Kanten.
2. Kein zusaetzlicher Daten-Aufschlag: `worldHeightM` muss die **sichtbare** Soll-Hoehe bleiben,
   sonst verdoppelt sich der Faktor.

**Hinweis fuer die 15 noch offenen Typen** (`m11-assets-zellframing-rest-a/-b`: abom, lich,
voidcaller, bat, reaper_bat, ghoul, imp, gargoyle, bog_rat, witchling, crow, harpy, knight,
wraith, spider): nach ihrem Merge dasselbe Vorgehen —
`node scripts/m11-zellframing-hoehe.mjs --probe` fuer die contentH-Tabelle und
`--ingame` fuer die kalibrierten Ziel-Quads; `TYPEN` im Skript dafuer erweitern. Diese Lane hat
die fremden Typen bewusst nicht angefasst (Claim).

**Abnahme-Checkliste**

| Kriterium | Status | Beleg |
|---|---|---|
| `worldHeightM`-Diff nur die 6 Sheets, sonst byte-gleich | erfuellt (Diff = 0 Zeilen, weil Daten nicht die Wirkstelle sind — begruendet) | K2-Abschnitt, `git diff` |
| Faktor je Typ = 96/contentH (Toleranz 0,5 %) | erfuellt (Test pinnt Faktor je Typ) | 37 Tests gruen |
| In-Game: Figurhoehe trifft Soll ±5 % | erfuellt **mit kalibriertem Quad** (max. 2,12 %, 6/6) | `ingame.json`, Kontaktbogen |
| Vorher messbar zu klein, Zahl belegt | erfuellt: −14,97 … −23,98 % | K4-Tabelle |
| `npx vitest run tests/render3d-zellframing-hoehe-top6.test.ts` gruen, `tsc` sauber | erfuellt | 37/37, rc=0 |
| `npm test` einmal vor K5 gruen | erfuellt: 503 Dateien / 5150 Tests | `~/tmp/m11-assets-zellframing-hoehe-top6/test.log` |
| art-director ≥ 4/5 auf dem Kontaktbogen | siehe AD-Abschnitt | AD-Session |
| Renderer-String + 0 JS-Fehler | erfuellt: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 | `ingame.json` |

**Empfehlung an den Lead:** Die Zielgroesse der Gegner gehoert in die Renderer-Lane (dort laeuft
sie schon). Diese Lane ist als Mess-/Uebergabe-Lane abgeschlossen; ein erneutes Anwenden der
Daten-Formel ist schaedlich, solange die Renderer-Lane die Fuellung selbst kompensiert.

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
