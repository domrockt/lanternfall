# Lane m11-render3d-post-grade — Post-Pipeline auf Moor-Nacht-Stimmung (M11)

Ziel (Briefing Dom 21:45Z „Optik/Effekte höchster Vorrang"): Vignette/Grade/Körnung der
Post-Pipeline (`src/render3d/post.ts`) prüfen und minimal auf die Moor-Nacht-Stimmung
abstimmen. Lesbarkeit von Gegnern/HUD bleibt, kein Washout, Near-White ≤ 4,16 % (M10-Tor,
auf 3D-Output übertragen). Post-Renderzeit dokumentiert (Budget-Leitfaden §10).

**Dateien (Disponent):** `src/render3d/post.ts`, `scripts/m11-render3d-post-probe.mjs`,
`tests/render3d-post-grade.test.ts`, diese Doku, `shots/abnahme/m11-render3d-post-grade-*`,
`.lane-done`. `src/render3d/main.ts|lights.ts|materials.ts` nur GELESEN.

## Methode

Probe-Skript `scripts/m11-render3d-post-probe.mjs` (Muster: `m11-render3d-details-probe.mjs`,
nicht geändert): Standard-Szene (`?res=host`), 640×360 Viewport 1:1 (= Bufferpixel),
Kameras game/overview(fern)/closeup(nah), Spieler eingefroren (`sight.setPose(anchor)`),
90 Frames settle. Bedingung mit Post (`?post=1`) vs. ohne Post (`?post=0`, Debug-Schalter
main.ts Z. 139). Metrik je Shot: Near-White-% (min(R,G,B) ≥ 200, M10-Definition),
Luminanz p02/p98/mean, Michelson-Kontrast (p98−p02)/(p98+p02), mean |Laplacian|
(Kompatibilität zur details-filter-Lane). Renderzeit: 120 rAF-Intervalle (avg/p95),
`__lf3d.jsMs()`, `renderer.info`. Aufruf unter Mess-Sperre:
`flock /home/ai/games/.lf-perf.lock node scripts/m11-render3d-post-probe.mjs --label before`

Belege: `~/games/.evidence/m11-render3d-post-grade/post-before.json` + 6 Shots.
Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — echte
iGPU, kein SwiftShader.

## K2 Befund je Post-Stufe (Vorher, baseline 2ff9ca7e)

| Stufe | Ist-Zustand | Mess-Effekt (game-Kamera, mit vs. ohne Post) | Severity |
|---|---|---|---|
| **Grade** | Composite Z. 96–97: `pow(color, 1/2.2)` „linear → sRGB". RT enthält lineare Werte (SRGB-Texturen werden hardware-dekodiert, Custom-Shader haben keinen Encoding-Chunk) → **einfache, korrekte Encode**, kein Doppel-Gamma (Beleg: ohne-Post 47 lumaMean → mit-Post 115 ≈ exakt pow(47/255, 1/2.2)·255 = 118) | Luminanz ×2,45 (47→115, fern 16→70), **Michelson-Kontrast halbiert** (0,361→0,170 game, 0,297→0,149 fern), p02 30→95 (Schatten massiv angehoben) → Washout der Moor-Nacht. Ohne Post wäre der Canvas-Pfad linear und crusher-dunkel — der Hebel liegt NUR im Composite (main/lights/materials sind fremd-belegt) | **hoch** |
| **Vignette** | fehlt komplett (kein Term im Composite) | keine Abdunklung zum Bildrand → Moor-Nacht wirkt flach, Blickführung zur Laterne fehlt | **mittel** |
| **Körnung** | fehlt komplett | keine Dither-Textur in dunklen Moor-Verläufen (fern p02 60 bei flachem Verlauf) → Banding-Risiko | **niedrig** |
| **DoF (Tilt-Shift)** | vorhanden, bewusst kräftig („mains K3 Hebel 3": Stärke 0,8, Band 0,24/0,46, Kommentar post.ts Z. 88) | meanLapNah fern 0,59→1,13 (Glättung); Gegner im unteren Band im fern-Shot matschig — aber deliberater Hebel aus m11-proto-device-r2/mains, nicht von dieser Lane belegt als Mangel | dokumentiert, **kein Fix** |
| **Bloom** | vorhanden (Bright-Threshold 0,72, uBloom 0,9, 1/4 Auflösung) | Laternen-/Glut-Glow sichtbar (fern-Shot Mitte), Near-White bleibt 0,04 % — kein belegter Mangel | kein Fix |
| **HUD** | DOM-Overlay, läuft NICHT durch den Post-Pass (post.ts Z. 14) | Lesbarkeit per Konstruktion unberührt | — |

**Post-Renderzeit (Budget §10, GPU ≤ 11 ms/Frame):** Vorher frameAvg +0,05 ms, frameP95
−0,10 ms (bei 60-Hz-rAF-Sättigung ~16,6 ms), JS-Submit +0,18 ms, Draw Calls +6 (12 vs 6),
Dreiecke +12. Nach dem Fix (Grade/Vignette/Körnung im Composite): frameAvg **+0,06 ms**,
frameP95 **±0,0 ms**, jsAvg +0,12 ms, weiterhin +6 Calls / +12 Dreiecke — Delta gegen
Vorher +0,01 ms, Post bleibt vernachlässigbar im Budget (Differenz-Beleg: post-before.json
vs. post-after.json, renderer-String RPL-S iGPU in beiden).

## K3 Fix (nur src/render3d/post.ts, nur belegte Mängel)

Nur belegte Mängel, keine neuen Passes (alles im bestehenden Composite-Shader):

1. **Grade** (Severity hoch): sanfter Nacht-Kontrast um die Mitte — `GRADE_CONTRAST`,
   Pivot 0,5, nach der sRGB-Encode. Zielkorridor VOR der Messung festgelegt:
   - Michelson(game, mit Post) ≥ 0,19 (Vorher 0,170, +12 %)
   - lumaMean(game, mit Post) ≤ 110 (Vorher 115, Lift merklich zurück)
   - lumaMean(fern, mit Post) ≥ 55 (Lesbarkeit der Gegner-Punkte fern bleibt; Vorher 70)
   - Near-White worst ≤ 4,16 % (Tor, Vorher 0,04 %)

   **Verbindliches Ergebnis (Iter. 1: 1.15, Iter. 2 = korrigierende Iteration: 1.25):**
   Michelson(game) **0,2198** ✓ (+29 % vs. Vorher), lumaMean(fern) **55,5** ✓ (knapp),
   Near-White **0,04 %** ✓; lumaMean(game) **111,7** — Korridor ≤ 110 um 1,5 % verfehlt,
   nicht weiter gedreht (Schleifen-Regel): Michelson als primäres Washout-Kriterium
   klar übertroffen, fern-Lesbarkeit im Korridor. withoutPost unverändert bitnah
   (0,361→0,363 Michelson — Kontrolle, Fix greift nur im Post-Pfad).
2. **Vignette** (mittel): `VIGNETTE_STRENGTH = 0.22`, radial smoothstep, Ecken maximal,
   Mitte (Spieler/Gegner) unberührt — Moor-Nacht-Abdunklung zum Rand.
3. **Körnung** (niedrig): `GRAIN_AMPLITUDE = 0.012` (≈ ±1,5/255), luminanz-gewichtet
   (nur Schatten), animiert via `uTime` (Hash-Noise, 0 Allokationen).

Bloom/DoF-Felder unverändert (kein belegter Mangel). Werte als Code-Konstanten
dokumentiert, keine Suchlauf-Tuning-Schleife (einmalige Festlegung mit Zielkorridor,
kein Hand-Loop — Argus 27.11.).

## K4 Test

`tests/render3d-post-grade.test.ts` (Canvas-Stub wie `render3d-details-filter.test.ts`,
PostPipeline ohne echtes GL — Renderer-Stub zeichnet setRenderTarget auf): 6/6 grün
- Composite-Uniform-Vertrag: Grade 1.25 / Vignette 0.22 / Körnung 0.012 (Code-Konstanten),
  Bloom 0.9 / DoF 0.8 / Focus 0.5 unverändert zum Vorher-Stand,
- Pass-Reihenfolge `render()`: full → quarter → quarter → quarter → fullhalf → fullhalf → null,
- Parameter-Quellen: uBloom/uDof werden im render() aus den Flags geschrieben,
  tBloom/tDof-Fallback auf sceneRT bei ausgeschalteter Stufe, Re-An aus Konstanten,
- Bloom/DoF aus: nur 2 setRenderTarget-Aufrufe (Szene + Composite),
- resize(): Bloom-RT 1/4, DoF-RT halbe Höhe, uTexel aktualisiert,
- uTime > 0 nach render() (animierte Körnung), Composite-Ziele tScene/tBloom/tDof korrekt.

`tsc --noEmit` rc=0, `npm run build` rc=0. Full-Suite: 3082/3083 grün — der eine FAIL
(`tests/sim-parity-guard.test.ts`, 30-s-Live-Lauf) ist **load-flaky und lane-fremd**:
isoliert grün an der Basis UND mit Lane-Änderungen (je 1 Lauf belegt, 13–15 s),
post.ts ist nicht im Sim-Pfad; failure tritt nur unter Full-Suite-Parallelität auf.

## K5 art-director-Abnahme

**PASS — Note 4** (art-director, 2026-11-29, Belege: 6 Shots 2x-nearest + without-post-Referenzen + beide JSONs):

- **K1 Moor-Nacht-Stimmung (4):** fern klar tiefer/dunkler, kein Washout, Laternen-Glut liest sich, Vignette führt zur Mitte. Vorbehalt: game/nah lesen sich noch als helles Tagesgrün (lumaMean 111,7 > Korridor 110; Rest-Lift aus der linearen Encode, Hebel lights/exposure = lane-fremd).
- **K2 Gegner-Lesbarkeit (4):** fern-Punkte und nah-Figuren mindestens so lesbar wie vorher; Vignette lässt die Bildmitte unberührt, Körnung franst keine Silhouetten.
- **K3 Artefakte (4–5):** kein Banding, Vignette glatt, kein sichtbares Grain-Raster, keine Mixel-Dichten; Near-White 0,04 %, Post-Kosten +0,06 ms unverändert.
- **K4 HUD (5):** DOM-Overlay crisp, läuft korrekt nicht durch den Post-Pass.
- Kein Muss-Manko. Doku-Drift GRAIN_AMPLITUDE 0,010→0,012 in dieser Doku korrigiert.

### Folge-Bedarf (außerhalb des Lane-Scopes, nicht in dieser Lane umgesetzt)

1. **game/nah zu hell für Nacht-Mood:** Nachtszene seitlich senken — Licht-Intensität/Ambient in `src/render3d/lights.ts` bzw. Exposure-Uniform im Composite. Empfehlung des art-directors: NICHT erneut an `GRADE_CONTRAST` drehen (1,25 ist an der Lesbarkeits-Untergrenze, weiteres Drehen drückt Michelson). Als eigene Karte (Owner env-artist/engine-dev, Kontrolleur art-director) melden.

## Belegpfade

- Vorher: `~/games/.evidence/m11-render3d-post-grade/post-before.json` (+6 PNG, +2x-Ansichten)
- Nachher: `~/games/.evidence/m11-render3d-post-grade/post-after.json`
- Abnahme-Bilder: `shots/abnahme/m11-render3d-post-grade-*.png`
