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

## K2 Apply (2026-12-01)

`node scripts/m11-zellframing-hoehe.mjs --apply` → 6/6 `worldHeightM geschrieben`;
Beleg `~/games/.evidence/m11-assets-zellframing-hoehe-top6/after.json`.

`git diff -U0 -- public/v2/enemies/` zeigt **genau 6 geaenderte Zeilen**, je Typ nur der
`worldHeightM`-Wert, alle anderen Keys byte-gleich:

| Typ | alt | neu | Faktor |
|---|---|---|---|
| banshee   | 1.2  | 1.449 | 1.2075 |
| skeleton  | 1.1  | 1.371 | 1.2468 |
| scarecrow | 1.3  | 1.504 | 1.1566 |
| cultist   | 1.1  | 1.288 | 1.1707 |
| bogzombie | 1.05 | 1.26  | 1.2000 |
| golem     | 1.6  | 1.885 | 1.1779 |

Kein bestehender Test pinnt einen dieser sechs Werte exakt (`grep worldHeightM tests/`: nur
`> 0`-Checks und Boss-/Coven-Manifeste) → keine Fremd-Pins nachzuziehen.

## K3 Unit-Test (2026-12-01)

`tests/render3d-zellframing-hoehe-top6.test.ts` (37 Tests) — `npx vitest run
tests/render3d-zellframing-hoehe-top6.test.ts` gruen, `npx tsc --noEmit` sauber.

- Baseline-Kopie im Testfile (`BASELINE`: alt-Wert + contentH aus K1, erwarteter neu-Wert) —
  kein Selbstbezug, das Sheet liefert nur den NEU-Wert.
- (a) `worldHeightM == round3(alt * 96 / contentH)` exakt **und** `|neu/alt − 96/contentH| /
  (96/contentH) <= 0,5 %`; `contentH` wird live aus `atlas.png` gemessen (dasselbe Verfahren
  wie `--probe`, als Modul importiert).
- (b) `worldHeightM_neu >= worldHeightM_alt` fuer alle 6 (nur hochskaliert).
- (c) `cellPx` 96, `cols/rows` 4x4, exakt 13 Keys und SHA-256 ueber die kanonische
  Rest-JSON (Sheet ohne `worldHeightM`) = Baseline → alle uebrigen Keys byte-gleich.
- Zusatz: `contentH < 92` (sonst waere nicht kompensiert worden) und
  `figurHoeheIstM == alt` (sichtbare Figur trifft wieder die Soll-Welthoehe).

Das Skript exportiert dafuer `messeTyp()` und `cli()`; die CLI laeuft nur bei direktem Aufruf
(`process.argv[1] === fileURLToPath(import.meta.url)`), der Import aus dem Test hat keine
Nebenwirkungen. **Hinweis:** `--apply` ist nicht idempotent (ein zweiter Lauf wuerde doppelt
kompensieren) — Eingabe ist immer der unkompensierte Stand.

