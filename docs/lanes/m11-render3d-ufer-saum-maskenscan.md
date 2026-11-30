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

- **Determinismus:** 2 Läufe (`maskenscan`, `maskenscan2`) → JSON ohne `tag`/`at`/`stage`
  **bitgleich** (`JSON bitgleich: true`), Vollbild- und Zoom-PNGs md5-gleich (W/S/N/rng/mp).
- **`pass` im JSON = Lauf-Hygiene** (keine Fehler, iGPU, deterministisch, ≥ 6 Ufer bearbeitet),
  **kein** Korridor-Gate; die Korridor-Bewertung steht ausschließlich in `summary` + dieser Doku.
- Bekannte, bewusst belassene Nits im Werkzeug: ungenutzte Reste `maskAt()`/`dirSourceM`
  (schaden nicht, Entfernen würde einen neuen Messlauf erzwingen), `nearLand` nur Diagnosefeld.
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
| (2) mp 0 px am festen Zellfenster | 0 px | **Kontur 2 px, Saum Wasser 2 px** | Masken-Scan: der Masken-Übergang liegt bei s = +0,5, die **sichtbare** Wasserlinie aber ~14 px landwärts (mp-Viewpoint) → das feste Fenster an s = +0,5 misst strukturell daneben |
| (3) S „Kantenschärfe" (Dark-Threshold-Klasse) | frozen JSON (`vorher-probe.json`): `land.thr0.35 = 39 px`, `water.thr0.35 = null`; Wrapper-JSON (`m11-wasser-ufer-saum-probe.json`): Kontur-Runs 24/15 px hinter der Linie; **74 px** nur im verworfenen Masken-Scan-Lauf der Vorgänger-Lane (`m11-render3d-wasser-saum-rest`, vor Supervisor-Rücksetzung, JSON nicht in `.evidence`) | **7 px** | RIM-Band am lokalen Luma-Peak statt Dunkel-Lauf: das Moorland hinter der Linie ist mit Luma 0,652 hell, ein `≤ 0,35`-Lauf kann dort nicht enden — die 39/74 px laufen über die Moorfläche. 7 px ist die reale Breite der hellen Kante (Peak 0,678, Plateau 5 px), kein Terrain-Luma |

**Urteil / Hebel für den Lead:**
1. **Saum-Thema ist für den Zielkorridor erledigt.** Alle 5 messbaren Ufer liegen mit 0–2 px
   hellen Saum deutlich unter 60 px; der einzige dokumentierte Verstoß (rng 78 px) war ein
   Messartefakt, keine gerenderte Fläche. Ein water.ts-Hebel für den Saum ist **nicht** belegt.
2. **Kontur S = 7 px (> 3):** flaches 5-px-Plateau (Peak 0,678) mit Kantenmitte 9 px
   wasserseits des Masken-Übergangs — das Muster einer **Plateau-/Kai-Plattenkante**
   (Terrain-/groundtex-Bereich, in dieser Lane tabu), nicht der schmale Wasser-RIM
   (`RIM_MIX`/`RIM_LINE_*`, gepinnt). Kein water.ts-Edit empfohlen; wenn der Lead die 7 px
   schließen will, gehört das in eine terrain/groundtex-Karte (S-Kai-Geometrie).
3. **Kontur W/rng `null`:** dort ist am gesnappten Linienpunkt kein RIM-Band (Unterschied
   Peak↔Wasser-Baseline < 0,10). Das ist eine Definitionsgrenze des RIM-Bands, kein Beleg
   für eine fehlende Kontur: W zeigt wasserseits ein 54-px-Plateau 0,333, rng ein 33-px-Plateau
   0,384 — beide unter der Korridor-Schwelle 0,5 und beide ≤ 60 px. Für eine AD-Aussage
   „Kontur vorhanden“ müsste die Kontur an der Wasser-RIM-Kante (nicht an der gescannten
   Uferlinie) gemessen werden — das wäre eine neue Messdefinition, kein Rendering-Fix.

## K4 — Abnahme + Übergabe (#27881)

| Abnahmekriterium (Briefing) | Beleg | Ergebnis |
|---|---|---|
| Alle 3 Artefakte im neuen Skript beseitigt, gegen frozen Probe belegt | Vorher: `…/frozen/vorher-probe.json` (+ Doku-Vorwert der Vorgänger-Lane für die 74 px); Nachher: `…/maskenscan-maskenscan.json` | **PASS** — rng 78 → **0 px**, mp Kontur 0 → **2 px**, S „Kantenschärfe“ 39/74 → **7 px** (Tabelle K3) |
| Determinismus: 2 Läufe gleicher Seed bitgleich, 0 JS-Fehler, iGPU-Renderer | `maskenscan` vs. `maskenscan2`: JSON ohne `tag`/`at`/`stage` bitgleich, PNG-md5 gleich; `errors: []`; `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | **PASS** |
| Gates/Bänder der Wasser-Lanes unverändert; water.ts/terrain.ts/groundtex.ts unangetastet | `git show --name-only` der 4 Karten-Commits (18f10016, c741fc24, bf69ca5b, 608a7ebd) = nur `docs/lanes/…`, `scripts/m11-ufer-saum-maskenscan.mjs`, `shots/abnahme/m11-ufer-saum-maskenscan-*.png`, `.opencode/board.json`; Build rc=0, 495 Dateien/5028 Tests grün | **PASS** (0 src-Edits) |
| Belastbare Saumbreiten-Zahl je Ufer als Entscheidungsgrundlage | Tabelle K3 + Kontaktbögen | **PASS** — O n/m, W 0, S 0, N 0, rng 0, mp 2 px heller Saum (Wasser), Land 0 px |

**Ergebnis in einem Satz:** Der helle Ufer-Saum liegt an allen 5 messbaren Ufern mit 0–2 px
weit unter dem Korridor (≤ 60 px); die drei dokumentierten Artefakte der Vorgänger-Messung sind
beseitigt (rng 78 px war eine Extrapolation, mp misst per Masken-Scan 2 px, die S-„Kantenschärfe“
39/74 px war die helle Moorfläche, reale Kante 7 px). **Kein water.ts-Hebel für den Saum belegt.**

**Offene Punkte / Übergabe an den Lead:**
1. **Kontur S 7 px (> 3):** flaches 5-px-Plateau (Peak 0,678) 9 px wasserseits der Masken-
   kante = Plateau-/Kaikante. Kandidat für eine **terrain/groundtex-Karte** (S-Kai), nicht
   water.ts. Empfehlung: erst AD-Sichturteil, ob die 7 px als Kante störend sind.
2. **Kontur W/rng `null`:** RIM-Band-Definition greift am gescannten Linienpunkt nicht
   (Peak↔Basis < 0,10). Für ein „Kontur vorhanden“-Urteil bräuchte es eine Messung an der
   Wasser-RIM-Kante selbst (neue Messdefinition, neues Probe-Skript) — nur nötig, wenn der
   Lead die Kontur-Aussage je Ufer braucht; der Saum-Korridor ist davon unberührt.
3. **O nicht messbar:** Bank-Terrain verdeckt das Ufer im O-Viewpoint (Wasser erst 125 px vom
   projizierten Punkt); die frozen Probe liefert dort ebenfalls `null`. Kein Messfehler.
4. Werkzeug ist wiederverwendbar: `--tag` + `--out` als Parameter; jede künftige Saum-Messung
   (auch nach einem Fix) läuft mit demselben Skript und ist mit diesen Zahlen vergleichbar.
