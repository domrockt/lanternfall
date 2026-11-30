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
