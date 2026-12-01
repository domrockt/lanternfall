# Lane m11-render3d-gegner-klassenband — Gegner-Silhouetten im Band 6–8 %

Grafik-Todo v2 Zeile 0.3 (P0 „Gegner in Zielgröße", Status 🟡). Belegt offen war:
Gegner 1,05–1,3 m liegen rechnerisch im Band, die **Direktmessung im gerenderten
Frame** fehlte bzw. war durch einen Klassen-Mapping-Bug verdeckt.

- Bereich (Disponent): `src/render3d/billboards.ts`, `tests/render3d-gegner-klassenband.test.ts`,
  `scripts/m11-gegner-klassenband-probe.mjs`, diese Doku, `shots/abnahme/m11-gegner-klassenband-*.png`.
- Belege (außerhalb git): `~/games/.evidence/m11-render3d-gegner-klassenband/`
  (`vorher.json`, `nachher.json`, `vorher-kontaktbogen.png`, `nachher-kontaktbogen.png`).
- Renderer jeder Messung: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (iGPU, kein SwiftShader).

## Band-Regel (VOR der Messung fixiert)

Verbindlich aus Dom/Wünsche 12:15Z, gepinnt in
`tests/render3d-zielgroesse-klassen.test.ts`: 6–8 % Bildhöhe bei 1,1 m,
**proportional** ×heightM/1,1, Toleranz ±0,3 pp. Kamera-Spec (fremd, nur gepinnt):
game dist 25 m, fov 25°, tilt 50°. Bosse separat (2,4–3,0 m, ≥ 15 %) — nicht Teil
dieser Lane. Messung ausschließlich über gerenderte Pixel, kein Weltmaß.

## K1 (#28200): Pixel-Probe + Mapping-Kette + Vorher-Zahlen

`scripts/m11-gegner-klassenband-probe.mjs` misst **gerenderte** Silhouetten:
je Klasse wird EIN Billboard exakt auf Referenz-Distanz (25 m, je Messung aus der
aktuellen Kamera neu berechnet) vor die Kamera gepinnt; dann wird dieselbe Szene
mit **nur** dem Billboard-Mesh vor Magenta gerendert (Masken-Szene) und die
Alpha-Test-BBox in Pixeln ausgelesen. Bildhöhen-Anteil = px / `drawingBufferHeight`.
Pro Klasse × 4 Frames × 4 Richtungen, Urteil auf der Hüllkurve (Maximum), damit
keine einzelne Laufpose das Urteil verzerrt. Buffer 1280×720.

### Mapping-Kette (welche Stufe verliert Information)

| Stufe | Quelle | Vorher | Befund |
|---|---|---|---|
| Klasse → Sim-Typ | `TYPE_CLASS_IDS` / `simSource` (fremd) | 30/30 korrekt | ok |
| Sim-Typ → Atlas-Block | `createAtlasLookup.blockForType` | 30/30 real, 0 Mock-Fallback | ok |
| Klasse → Weltgröße | `HEIGHT_BY_CLASS` (Rezept/Sheet-`heightM`) | 30/30 = Quelle | ok |
| **Weltgröße → Billboard-Scale** | `billboards.ts` (s. u.) | `h = heightM` als **Quad**-Höhe | **Bug** |
| Quad → sichtbare Silhouette | Atlas-Zelle (Alpha-BBox) | Füllung 0,125 … 1,000, Mittel 0,808 | nicht kompensiert |

**Root Cause (Datei + Zeile, Stand `8d90df04`):**
`src/render3d/billboards.ts:1051–1054` (Update-Pfad) und
`src/render3d/billboards.ts:1124–1125` (Probe-/Override-Pfad) setzen die
Billboard-Welthöhe direkt auf `heightM` der Klasse. Die Atlas-Zelle ist aber
nicht voll gefüllt: die sichtbare Figur belegt nur einen Teil der Zellhöhe
(transparenter Rand oben/unten). Damit ist die **sichtbare** Höhe
`heightM × Zellfüllung` — bei `bat` 0,219, `crow` 0,313, `wisp`/`reaper_bat`
0,406, `centipede` 0,125. Genau diese Klassen fielen aus dem Band, obwohl das
Quad korrekt projizierte.

**Warum die frühere Direktmessung das verdeckte:** `after-k2.json` der Lane
m11-render3d-zielgroesse-klassen nennt für `bog_rat` 4,29 % bei 25,28 m — das ist
exakt die Projektion der **Quad**-Höhe `heightM` (Modell `fracPct(0,72) = 4,38`).
Die Zahl war ein Weltmaß-Selbstzertifikat am Instanz-Scale, keine gemessene
Silhouette. Die Maskenmessung derselben Klasse ergibt 2,08–2,22 %.

### Vorher-Zahlen (`vorher.json`, gemessen auf `8d90df04`)

19/30 Klassen im Band, 11 außerhalb (alle zu klein):

| Klasse | heightM | Zellfüllung | Silhouette % (min–max) | Band % |
|---|---|---|---|---|
| bog_rat | 0,72 | 0,552 | 2,08–2,22 | 3,63–5,54 |
| wisp | 0,95 | 0,406 | 2,22–2,36 | 4,88–7,21 |
| crow | 0,85 | 0,313 | 0,83–1,53 | 4,34–6,48 |
| bat | 1,00 | 0,219 | 0,97–1,11 | 5,15–7,57 |
| slime | 0,74 | 0,823 | 2,78–3,61 | 3,74–5,68 |
| wolf | 0,72 | 0,583 | 2,22–2,36 | 3,63–5,54 |
| spider | 0,59 | 0,646 | 2,08–2,36 | 2,92–4,59 |
| bomber | 0,72 | 0,865 | 3,47–3,61 | 3,63–5,54 |
| horror | 1,35 | 0,792 | 6,39–6,53 | 7,06–10,12 |
| centipede | 0,34 | 0,125 | 0,14–0,28 | 1,55–2,77 |
| reaper_bat | 1,15 | 0,406 | 2,64–2,78 | 5,97–8,66 |

`meanSilOverQuad` vorher 0,805 — die Silhouette erreichte im Mittel nur 80 % des
Quads. 0 JS-Fehler, 30/30 Typen real gerendert.

## K2 (#28201): Fix in billboards.ts (Silhouetten-Band)

Die Billboard-Welthöhe wird mit der **Zellfüllung der Klasse** normalisiert, so
dass die sichtbare Silhouetten-Hüllkurve auf die Zielgröße zielt:

```
envelope   = heightM × ENEMY_ENVELOPE_TARGET_FACTOR (1,06)
quadHeight = envelope / contentFill(class)      (contentFill 0..1, ≥ 0,05)
```

`contentFill` wird beim Atlas-Bau einmalig aus den Alpha-Bytes gemessen
(`computeContentFill`: Alpha-BBox je Zelle, Maximum über alle Frames ×
Richtungen, relativ zur **Zellhöhe** 96 px). Faktor 1,06 setzt die Hüllkurve auf
7,4 % bei 1,1 m (Bandmitte 7,0 %, ±1 pp Bandbreite) — bewusst nur die Hüllkurve,
kein Per-Frame-Zoom (sonst verzerrt die Animation).

Unverändert: Atlas-/Zellwahl, Rezepte, `HEIGHT_BY_CLASS`, Mock-/Fallback-Pfad
(kein `computeContentFill`-Zugriff, Füllung 1), `o.h`-Override der Probe,
ASTC-Pfad (Füllung wird vor dem asynchronen Austausch der RGBA8-Textur gemessen
und bleibt als Zahl erhalten). Neue reine Funktion `enemyBillboardHeightM()`
macht die Kette ohne WebGL testbar.

## K3 (#28202): Tests (Mapping-Tabelle + Erhalt)

`tests/render3d-gegner-klassenband.test.ts` (10 Tests) pinnt:

- **Mapping-Tabelle**: 30 Klassen in ENEMY_LIST-Reihenfolge, `heightM` =
  `HEIGHT_BY_CLASS`, `fill` (Zellfüllung) und die gemessene Hüllkurve
  (`silMax`) aus `nachher.json` sowie die Vorher-Werte (`vorher.json`).
- **Reine Kette**: `enemyBillboardHeightM(h, fill) = h×1,06/fill`; sichtbarer
  Anteil `Quad × fill = h×1,06` (Kompensation exakt); Entartung (fill 0 /
  negativ / NaN) ⇒ keine Kompensation, Untergrenze 0,05.
- **Messung statt Selbstzertifikat**: Modell `fracPct(h×1,06)` vs. gemessene
  Masken-Silhouette Δ ≤ 1,0 pp (alle 30); bei Zellen mit fill < 0,8 ist die
  Quad-Projektion nachweislich > 1 pp größer als die Silhouette.
- **Band**: alle 30 `silMax` in `[6,8]·h/1,1 ± 0,3 pp`; die 1,1-m-Normalklasse
  zielt auf 7,4 % (Bandmitte 7 %, nicht Rand).
- **Negativ-Beleg**: genau die 11 Vorher-Fails lagen unter dem Band, die
  übrigen 19 schon vorher im Band (kein Regress-Vorwand).
- **Erhalt**: Scale-Fix (`billboardClassHeightM(6,1)=1,1`, minScreen-Floor bei
  25 m inaktiv, Konstanten 3/4), Block-0/Atlas-Selektion (Typ→Block Identität,
  0 Mock-Fallback, Fallback in Mock-Block), Zell-UV (Block 0 in Zelle 0,
  Spiegelung ab facing 4), Tint-Abnahme (`BILLBOARD_WISP_DARK_ADD = 0,3`,
  luma 0 → +0,3, luma 1 → 0).

Bestehende Nachbar-Pins bleiben unangetastet grün (`render3d-billboard-scale`,
`render3d-billboard-tint*`, `render3d-billboard-atlas`,
`render3d-zielgroesse-klassen`); volle Suite 5038/5038.
