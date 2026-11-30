# Lane m11-render3d-ufer-saum-maskenscan — Neue Probe: Saum + Kontur am sichtbaren Ufer

**Auftrag:** Probe-Infrastruktur für den Ufer-Saum-Zielkorridor (heller Saum beidseitig
≤ 25–60 px, Kontur 1–3 px). Die frozen Probe `scripts/m11-ufer-saum-terrain-probe.mjs`
hat drei belegte Messartefakte; diese Lane baut ein NEUES Skript (eigener Dateiname,
kein Konflikt) mit Masken-Scan + Kanten-Breite statt dark-threshold-Laufweite.
**0 src-Edits** — water.ts/terrain.ts/groundtex.ts sind tabu (nicht angefasst).
Belege liegen unter `~/games/.evidence/m11-render3d-ufer-saum-maskenscan/`.

## K1 — Frozen-Probe-Artefakte am aktuellen main reproduziert (#27878)

Lauf: `node scripts/m11-ufer-saum-terrain-probe.mjs --tag=vorher --out=<evidence>/frozen`
und `node scripts/m11-wasser-ufer-saum-probe.mjs` (Wrapper, unverändert) auf diesem
Worktree (Basis main, `git diff main -- src/render3d/` leer).
Renderer beider Läufe: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — iGPU, kein SwiftShader.
Determinismus: 2× `frameAt(7.25)` in-page bitgleich (`identical: true`); 0 JS-Fehler.
JSON: `~/games/.evidence/m11-render3d-ufer-saum-maskenscan/frozen/vorher-probe.json`,
`~/games/.evidence/m11-render3d-wasser-saum-rest/m11-wasser-ufer-saum-probe.json` (Wrapper).

| Artefakt | Reproduktion auf main (30.11.) |
|---|---|
| (1) tCross-Extrapolation: Breite = Bildschirm-Schrittweite eines 0,25-m-Samples | **rng Saum Wasser 78 px** (Profil dort max 0,38 Luma — kein helles Sample ≥ 0,5); alle anderen Ufer `null`/0 |
| (2) Kontur-Fenster an der festen Zellgrenze s = +0,5 | **mp Kontur 0 px**, obwohl die sichtbare Wasserlinie ~50 px neben der projizierten Zellgrenze liegt (siehe K3, neues Skript: 2 px) |
| (3) Dark-threshold-Kantenschärfe (KONTUR_DARK_LUM 0.35) | **S Kontur `null`** (kein Sample ≤ 0,35 im 0,5-m-Fenster), Wasserlinien-Luma 0.48, helle Läufe 24/15 px — dieselbe Klasse wie die dokumentierten 74 px: das Moorland hinter der Linie ist hell |

Messdefinition des neuen Skripts (in `scripts/m11-ufer-saum-maskenscan.mjs` als
`method`-Block im JSON dokumentiert):
1. **Uferlinie = Masken-Scan im Bild.** Zweiter Render: Terrain schwarz, Wasser weiß
   → sichtbare Wasserfläche je Pixel. Nächster sichtbarer Wasserpixel zum projizierten
   Uferpunkt, dort kürzeste Land-Richtung (144 Richtungen + Sub-Grad-Feinsuche, Land
   zählt erst nach 3 konsekutiven Landpixeln) = lokale Ufer-Normale im Bild; die Kante
   wird auf die stärkste Luma-Kante ±30 px gesnappt (bewusste Linie).
2. **Saum = heller Lauf ab der Uferlinie in 1-px-Schritten** entlang der Bild-Normalen
   (lum ≥ 0,5); wasserseits ab der Linie, landseits nur, was heller als die
   Binnenland-Baseline (+0,10) ist — die helle Moorfläche zählt damit nicht als Saum.
3. **Kontur = Breite des RIM-Bandes um die Linie**: Lauf um den lokalen Luma-Peak mit
   lum ≥ Wasser-Baseline + 50 % des Peaks (kein Dark-Threshold, kein fester Zellbezug).
4. Baselines = Median Luma 40–120 px beidseits der Linie; Profil (0–2 px) im JSON.

## K2 — Skript `scripts/m11-ufer-saum-maskenscan.mjs` (#27879)

Neues Skript, eigener Dateiname (frozen Probe unangetastet), Punkte/Kamera/Welt 1:1 aus
`m11-ufer-saum-terrain-probe.mjs` (O/W/S/N + rng Seed `20261129` + exakter mondpfad-
Viewpoint), 960×540, Nacht, `T = 7.25`, `--tag`-Parameter, Belege nach
`~/games/.evidence/m11-render3d-ufer-saum-maskenscan/<tag>-maskenscan.json` (+ Vollbild,
3x-Zoom mit roter Uferlinien-Markierung, Alpha-Maske je Ufer). Kein FPS-Skript → ohne flock.

- **Determinismus:** 2 Läufe (`maskenscan`, `maskenscan2`) → JSON ohne `tag`/`at` **bitgleich**
  (`JSON bitgleich: true`), Vollbild- und Zoom-PNGs md5-gleich (W/S/N/rng/mp).
- **Renderer:** `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` = iGPU, kein
  SwiftShader; `errors: []` (0 JS-Fehler); `rendererValid: true`.
- **Summary-Korrektur (Commit bf69ca5b):** `waterlinePx` las `sPx` (Feld existiert nicht) →
  immer `null`; jetzt `snapPx` + zusätzlich `maskEdgePx` (Masken-Übergang).
- **O:** nicht messbar — der Masken-Scan findet sichtbares Wasser erst 125 px vom projizierten
  Punkt (Bank-Terrain verdeckt das Ufer in dieser Ansicht). Die frozen Probe liefert dort
  ebenfalls `null`; das ist ein Viewpoint-Befund, kein Messfehler. Im Kontaktbogen als
  beschrifteter Platzhalter.
- Abnahme-Bilder in git: `shots/abnahme/m11-ufer-saum-maskenscan-{kontaktbogen,zoom-
  kontaktbogen,masken-kontaktbogen}.png` (ersetzt die `lauf1`-Zwischenbilder).

## K3 — Zahlenbasis + Urteil gegen den Zielkorridor (#27880)

Lauf: `node scripts/m11-ufer-saum-maskenscan.mjs --tag=maskenscan` (Seed fix, T 7.25).
Belege: `~/games/.evidence/m11-render3d-ufer-saum-maskenscan/maskenscan-maskenscan.json`
(+ `maskenscan2-maskenscan.json` für den Determinismus-Beleg).

Zielkorridor (geführt, Watch 62f058, unverändert): heller Saum beidseitig **≤ 25–60 px**
(Schwelle `lum ≥ 0,5`, wie die Vorgänger-Lanes), Kontur **1–3 px**.

| Punkt | Uferlinie mask → sichtbar (px) | Saum Wasser | Saum Land | Land roh | Kontur | Wasser-Base | Land-Base |
|---|---|---|---|---|---|---|---|
| O | n/m (Wasser erst 125 px entfernt) | – | – | – | – | – | – |
| W | 0,5 → −14,5 | **0** | 0 | 0 | null | 0,233 | 0,235 |
| S | 0,5 → −9,5 | **0** | 0 | 1 | **7** | 0,284 | 0,652 |
| N | 0,5 → −7,5 | **0** | 0 | 0 | **2** | 0,330 | 0,469 |
| rng | 0,5 → −16,5 | **0** | 0 | 0 | null | 0,170 | 0,288 |
| mp | 0,5 → **+14,5** | **2** | 0 | 0 | **2** | 0,115 | 0,094 |

**Soll/Ist:**
- **Saum beidseitig ≤ 60 px: 5/5 messbare Ufer ✓** (0–2 px heller Lauf; O nicht messbar).
  Kein Ufer hat einen hellen Saum über dem Korridor.
- **Kontur 1–3 px: 2/5 im Band** (N 2, mp 2). S 7 px (zu dick), W und rng `null`
  (kein RIM-Band am gefundenen Linienpunkt: Peak − nahe Wasser-Baseline < 0,10).

**Artefakte der frozen Probe — beseitigt (Vorher/Nachher):**

| Artefakt | frozen Probe | neues Skript | Ursache der Abweichung |
|---|---|---|---|
| (1) rng 78 px aus tCross-Extrapolation | 78 px | **0 px** | pixelweiser 1-px-Scan statt Extrapolation: am Ufer gibt es keinen Lauf `lum ≥ 0,5`; das helle Band dort (0,354–0,384 über 33 px) liegt **unter** der Korridor-Schwelle 0,5 — der 78er-Wert war die Bildschirm-Schrittweite eines 0,25-m-Samples |
| (2) mp 0 px am festen Zellfenster | 0 px | **Kontur 2 px, Saum Wasser 2 px** | Masken-Scan: der Masken-Übergang liegt bei s = +0,5, die **sichtbare** Wasserlinie aber 14,5 px landwärts (mp-Viewpoint) → das feste Fenster an s = +0,5 misst strukturell daneben |
| (3) S 74 px Kantenschärfe (Dark-Threshold 0,35) | 74 px | **7 px** | RIM-Band am lokalen Luma-Peak statt Dunkel-Lauf: das Moorland hinter der Linie ist mit Luma 0,652 hell, ein `≤ 0,35`-Lauf kann dort nicht existieren. 7 px ist die reale Breite einer hellen Kante (Peak 0,678, Plateau 5 px), kein Terrain-Luma |

**Urteil / Hebel für den Lead:**
1. **Saum-Thema ist für den Zielkorridor erledigt.** Alle 5 messbaren Ufer liegen mit 0–2 px
   hellen Saum deutlich unter 60 px; der einzige dokumentierte Verstoß (rng 78 px) war ein
   Messartefakt, keine gerenderte Fläche. Ein water.ts-Hebel für den Saum ist **nicht** belegt.
2. **Kontur S = 7 px (> 3):** die Kante liegt 9 px wasserseits des Masken-Übergangs, ist ein
   flaches 5-px-Plateau mit Peak 0,678 — das Muster einer **Plateau-/Kai-Plattenkante**
   (Terrain-/groundtex-Bereich, in dieser Lane tabu), nicht der schmale Wasser-RIM
   (`RIM_MIX`/`RIM_LINE_*`, gepinnt). Kein water.ts-Edit empfohlen; wenn der Lead die 7 px
   schließen will, gehört das in eine terrain/groundtex-Karte (S-Kai-Geometrie).
3. **Kontur W/rng `null`:** dort ist am gesnappten Linienpunkt kein RIM-Band (Unterschied
   Peak↔Wasser-Baseline < 0,10). Das ist eine Definitionsgrenze des RIM-Bands, kein Beleg
   für eine fehlende Kontur: W zeigt wasserseits ein 54-px-Plateau 0,333, rng ein 33-px-Plateau
   0,384 — beide unter der Korridor-Schwelle 0,5 und beide ≤ 60 px. Für eine AD-Aussage
   „Kontur vorhanden“ müsste die Kontur an der Wasser-RIM-Kante (nicht an der gescannten
   Uferlinie) gemessen werden — das wäre eine neue Messdefinition, kein Rendering-Fix.
