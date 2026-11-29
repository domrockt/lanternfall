# Lane m11-render3d-post-zielbild — POST-Teil F9 (Split-Toning, Vignette, NEGATIV-Regeln)

Karten: #20319 (K1 Probe) · #20320 (K2 Split-Toning) · #20321 (K3 gepinnter Test) · #20322 (K4 Abnahme/Doku).
Anlass: Zielbild-Umsetzung Teil 1 F9 + Teil 2 Schritt 9 („Argus: Karten nach Teil 2 anlegen“), Dom 2026-11-29T10:55Z.
Abgedeckt durch andere Lanes (nicht doppelt gebaut): Teiche/Uferkante → m11-render3d-water-zielbild; Glühwürmchen →
bereits implementiert in src/render3d/details.ts (m11-render3d-ambient-life).

## Was umgesetzt wurde

**K2 — src/render3d/post.ts (Composite, keine neuen Passes):**
- Split-Toning: Schatten Richtung kühles Blau (Mond), Lichter Richtung warm (Laterne/Glut) —
  `uSplitShadow`/`uSplitWarm` (luminanz-normierte Tints, dot(0.299,0.587,0.114) = 1) + `uSplit` = (0.6, 0.5).
  Luminanz-Bänder: Schatten `1.0 - smoothstep(0.06, 0.40, luma)`, Lichter `smoothstep(0.50, 0.78, luma)`,
  strikt multiplikativ (`color *= mix(vec3(1.0), tint, k)`) — kein additiver Pfad, keine Kanal-Sättigung.
- Tint-Basen: kühl [0.88, 1.00, 1.14], warm [1.14, 1.02, 0.86], luminanz-normiert (`lumaNeutral`) →
  **KEINE globale Aufhellung** (Gesamt-Luma bleibt), **kein Grün-Pfad** (Tints greifen nur über Luminanz-Bänder).
- Vignette bleibt „leicht“ (0.22, unverändert), Tilt-Shift/DoF (0.8), Grade (1.25), Exposure (NIGHT_EXPOSURE 0.85,
  daynight-Kurve), Bloom (0.9), Körnung (0.012) alle unverändert. Pass-Reihenfolge unverändert (7 setRenderTarget).

**K1 — scripts/m11-post-zielbild-probe.mjs (Neu):** Mini-Szene-Fallback (Ziel-Szene-Harness existiert in diesem
Worktree noch nicht) aus echten Bausteinen: TerrainRing (echtes Gelände + Wasser-Surface) + LightsRig (nur Konsum)
+ Paletten-Props (Nadelhölzer fern, Felsen im Laternenkreis), gerendert durch die ECHTE PostPipeline bei 960x540
und 1280x720, fixes `tSec` (deterministische Körnung, 2× toDataURL bitgleich). Metriken mit fixen Definitionen:
lumaMean255, centerLuma/edgeLuma (radial, Ecke = 1.0), vignetteRatio, shadowBlueBias (Luma 0.05–0.40),
highlightWarmBias (Luma ≥ 0.50), greenFrac (G − max(R,B) ≥ 0.06), warmFrac, tealFrac, p95/mean Frame-Zeit (120 rAF).

## Messwerte (Belege: ~/games/.evidence/m11-render3d-post-zielbild/before-probe.json, after-probe.json, after2-probe.json)

Renderer-Pflicht erfüllt: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader.

960x540 (1280x720 praktisch identisch, Werte in den JSONs):

| Metrik | before | after | Bewertung |
|---|---|---|---|
| lumaMean255 (Gesamt) | 18.7232 | 18.7573 | Delta +0.034/255 ≈ 0 → **keine globale Aufhellung** ✓ |
| centerLuma | 39.56 | 39.33 | unverändert im Rauschen ✓ |
| vignetteRatio (edge/center) | 0.319 | 0.323 | **Vignette aktiv** (Rand deutlich dunkler als Mitte) ✓ |
| shadowBlueBias (mean B−R, Schatten) | −0.0485 | −0.0397 | Schatten Richtung Blau verschoben ✓ |
| highlightWarmBias (mean R−B, Lichter) | 0.1704 | 0.2193 | Lichter Richtung Warm verschoben ✓ |
| greenFrac (flächiges Grün) | 0.05 % | 0.17 % | +0.12 pp ≤ Baseline + 1 pp ✓ (Mini-Szene weit unter 8 %; Korridor der Ziel-Szene kann durch Post nicht verschlechtern: Tints luma-neutral, kein Grün-Pfad) |
| warmFrac / tealFrac | 2.72 % / 0 | 2.72 % / 0 | unverändert ✓ |
| Frame-Zeit p95 / mean | 41.3 / 37.1 ms | 37.8 / 36.6 ms | nicht schlechter ✓ (Details unten) |

0 JS-Fehler in beiden Probe-Läufen; Render-Metriken zwischen den beiden After-Läufen bitgleich (deterministisch).

**Frame-Zeit-Begründung:** ein After-Lauf zeigte p95 57.5 ms (+39 %). Wiederholung (die erlaubte eine) ergab
p95 37.8 ms / mean 36.6 ms — identisch zur Baseline; die Before-Läufe selbst streuten bei unverändertem Shader
zwischen 41.3 und 55.6 ms (Parallel-Lane-Rauschen auf dem Shared-Host). Verbindliche Auswertung: **nicht schlechter**.
Der Split-Toning-Split fügt dem Composite ~10 ALU-ops hinzu; kein neuer Pass, kein Extra-RT.

## Tests (K3)

`tests/render3d-post-zielbild.test.ts` (5 Tests, Muster render3d-post-grade.test.ts, Renderer-Stub):
Split-Toning-Koeffizienten gepinnt (Tints = normierte Basen, Stärken 0.6/0.5) · Luma-Neutralität dot = 1
(kein Aufhellungspfad) + Richtung kühl/warm · Vignette 0.22 + Grade/Exposure/DoF/Bloom/Körnung unverändert ·
Shader-Band-Edges (0.06–0.40 / 0.50–0.78) und multiplikativer Vertrag gepinnt, kein additiver Split-Term ·
Pass-Reihenfolge 7 setRenderTarget (keine neuen Passes).

Gesamt: `npm test` 355 Dateien / 3778 Tests grün, `npm run build` grün, `npx tsc --noEmit` grün.

## Abnahme-Bilder (git)

- shots/abnahme/m11-post-zielbild-before-960.png / -after-960.png / -paar-960.png (Vorher/Nachher nebeneinander):
  belichtete Felsenflächen nach dem Fix wärmer, Schatten/Bildrand leicht kühler, Gesamthelligkeit identisch.
- Alle übrigen Belege (Probe-JSONs, PNGs 960+1280) außerhalb des Repos: ~/games/.evidence/m11-render3d-post-zielbild/.

## Offene Punkte / Hinweise für den Merge

- Die Mini-Szene ist der Fallback: Sobald der Ziel-Szene-Harness (m11-zielszene-harness) auf main liegt, kann die
  Probe auf den Harness-Konsum umgestellt werden (gleiche Metrik-Definitionen, then-Korridore Luma 50–75 /
  Grün < 8 % / warm 3–8 % / türkis 3–12 % sind dort messbar). Die Split-Toning-Konstanten sind im Test gepinnt —
  ein Harness-Re-Run ändert nichts am Code.
- highlightPx ist in der Mini-Szene dünn (143 px bei 960) — der Nachweis „Lichter warm“ stützt sich auf den
  Laternenkreis + Felsen im Licht; in der Ziel-Szene (mehr Emissive) ist das Band größer.
- post.ts wird bis zum Merge von merge-m11-render3d-post-tsec gehalten (Disponent-Koordination) — diese Lane war
  danach dran; Konflikte sind nicht zu erwarten (unterschiedliche Shader-Regionen).
