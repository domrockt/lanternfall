# Lane m11-wasser-reed-js-saum — JS-Truth `reedMirrorSilhouetteAt` um Shader-Saum/Sichtbarkeit erweitern

Bedarfsmeldung der Probe-Lane `m11-wasser-schilf-zaehler-v2` (requests.md 30.11,
„K2-Rest, 4 dev=2-Fälle“), Option (b): die JS-Truth um den Shader-Saum erweitern.
Option (a) Tor-Definition bleibt beim Lead, Option (c) drittes Messbein ist
bewusst NICHT dieser Job.

**Umfang:** Spielverhalten des Wasser-Shaders UNVERÄNDERT — es wird nur der
JS-Spiegel an die existierende Shader-Wirklichkeit angeglichen. Kein Edit an
`scripts/m11-wasser-schilf-zaehler-v2.mjs`, `docs/lanes/m11-wasser-schilf-zaehler-v2.md`
oder Gates der Probe-Lane.

## K1 — Ist-Analyse (#25819)

### Shader-Seite (src/render3d/water.ts)

Der Schilf-Spiegel-Mix steht in WATER_FRAG, Zeilen 1711–1774:

- **Geometrie (1717–1770):** pro Horst `uReeds[ri]` Strich von Basis (rp.xy) zur
  gespiegelten Spitze (`rTop`), Halbbreite `rHalfW = min(rHalfW0·rTaper·rWob·rStepF,
  REED_MIRROR_HALF_W_MAX)`; `if (distance(vWorld.xz, rC) <= rHalfW) reedSil = 1.0`
  (1762) — BINÄR, identisch zur JS-Truth.
- **Sichtbarkeits-Gate (1772):** `reedOn = step(RIM_BLEND_THRESHOLD, blend)` —
  Silhouette nur auf offenem Wasser (blend ≥ 0.5).
- **Mix (1773):** `col = mix(col, uDeepCol·0.85, reedSil·reedOn·REED_MIRROR_MIX)`
  mit `REED_MIRROR_MIX = 0.5` (Zeile 831). Der Differenzbeitrag auf dem Bild ist
  damit **background-abhängig**:
  `D = reedSil · reedOn · 0.5 · (L(col_bg) − L(uDeepCol·0.85))`.
- **Hintergrund `col_bg`:** Grund-Term (1442–1445)
  `mix(uWaterCol·band·WATER_BASE_LUM(0.78), uWaterCol·band·DEEP_BASE_LUM(0.42), depth)`,
  dann Tiefe-Mix (1452–1453) Richtung `uDeepCol·band·DEEP_BAND_LIFT(0.9)` mit
  `deepMix = smoothstep(DEEP_MIX_LO 0.12, DEEP_MIX_HI 0.75, depth)·DEEP_MIX_GAIN(0.92)`.
  `band` (1438–1439) = Toon-Stufe des Wellenfelds (wave, 1425–1432, **zeitabhängig
  über uTime**) × Makro-Hash `0.92 + 0.16·cellHash(floor(xz·0.5)+17.31)`
  ⇒ band ∈ [0.854, 1.163].

### Wo die JS-Truth abweicht (Datei + Zeilen)

`reedMirrorSilhouetteAt` (src/render3d/water.ts, Zeilen 890–934) gibt reine
Binärgeometrie zurück: `return d <= halfW ? 1 : 0` (Zeile 933) — **ohne** `reedOn`
und **ohne** Amplitude. Der Shader dunkelt dagegen mit background-abhängiger
Amplitude; liegt `col_bg` nahe an der Ziel-Farbe `uDeepCol·0.85`, fällt `D` unter
die Messbarkeitsschwelle der v2-Zähler-Probe (CONTRAST_MIN = 0.002 auf sRGB-
Luminanz, Float-RT) und der Zähler meldet „0“ bzw. eingedrückte Halbbreiten.

**Rechnung (Tiefe, deepMix ≈ 0.92):** `col_bg ≈ uDeepCol·band·0.9` ⇒
`D ≈ 0.5 · |0.9·band − 0.85| · L(uDeepCol)` — unsichtbar für
`band ∈ (0.919, 0.970)` (auf sRGB-Luminanz-Skala des Probe-Readbacks). Im Flachen
(deepMix ≈ 0) ist `|0.78·band·L(uWaterCol) − 0.85·L(uDeepCol)|` groß ⇒ immer
sichtbar. Die Horste stehen im Flachwasser-Band, der Strich läuft zur Kamera über
die Tiefe-Mitte — genau die Mitten-Samples kippen.

### Die 4 dev=2-Fälle (Beleg v2-lauf4-probe.json, iGPU Mesa RPL-S)

| Fall | v2 vs JS | Muster im Profil |
|---|---|---|
| 1234 ri 15 | 0 vs 2 (unterzählt) | Amplituden-Eindrückung glättet das Profil — alle ΔLevel < 0.02 |
| 5555 ri 8 | 3 vs 1 | Mitten-Samples (s ≈ 0.24–0.31, 0.62–0.84) auf 0 — Segment-Bruch erzeugt Zusatz-Stufen; maxHW 0.096 > jsMax 0.063 (hoher Kontrast nahe Basis) |
| 5555 ri 15 | 2 vs 0 | dito: JS-Plateaus [0.072, 0.062] werden durch Mitten-Zeros in 2 Stufen zerbrochen |
| 90210 ri 2 | 3 vs 1 | Mitten-Samples (s ≈ 0.36–0.55) auf 0, maxHW 0.104 > jsMax 0.087 |

main-Stand ri 15 (dasselbe Muster, 13:02-Z-Post der Probe-Lane): kein trennbares
Signal in 4 Posen — dunkler Hintergrund.

### Erwartete Korrekturformel (K2)

`sichtbar(wx, wz) = reedOn(blend ≥ 0.5) UND D_floor > EPS` mit

- `col_bg = mix(uWaterCol·band·0.78, uWaterCol·band·0.42, depth)` dann
  `mix(col_bg, uDeepCol·band·0.9, deepMix(depth))` (Floor-Modell: Grund-Term +
  Tiefe-Mix; Mondpfad/Glint/Schaum/Laterne/Nebel bewusst weggelassen — sie
  erhöhen den Kontrast nur, das Floor-Modell ist konservativ),
- `D_floor = |lum(srgb(mix(col_bg, uDeepCol·0.85, 0.5))) − lum(srgb(col_bg))|`
  (gleiche Skala wie der Probe-Readback),
- `EPS = 0.002` (Messbarkeitsschwelle der v2-Probe, dokumentiert übernommen),
- `band` zum Renderzeitpunkt (uTime), `depth`/`blend` aus der Wasser-Maske.

Da die Probe-Signatur `(cam, wx, wz, reed, index)` fest ist (frozen Probe),
bekommt die Truth die Maske/Zeit über einen optionalen Sichtbarkeits-Kontext
(module-level, von `WaterSurface` registriert; ohne Kontext = reine Geometrie =
altes Verhalten, bestehende Pins bleiben unangetastet).

## K2 — Fix implementiert (#25820), Gate FAIL auf den 4 Fällen — BLOCKER

Implementiert (Commit Supervisor-Snapshot d215418e, src/render3d/water.ts):

- `ReedMirrorVisibilityContext` (depthAt/blendAt/time) + `setReedMirrorVisibility()`;
  `WaterSurface` registriert den Kontext (Maske + live uTime), `dispose()` räumt ab.
- `reedMirrorSilhouetteGeomAt` (NEU, exportiert): die binäre Geometrie — von
  `reedMirrorFleckAt` weitergenutzt (der Glint-Fleck ist im Shader additiv,
  NICHT amplitude-gegate, WATER_FRAG 1774).
- `reedMirrorDiffFloorAt` (exportiert): Floor-Modell der Differenz auf der
  Probe-Skala (sRGB-Luminanz) — Grund-Term + Tiefe-Mix, band formgleich zum
  Shader (inkl. Makro-Hash), konservativ (Mondpfad/Glint/Schaum hellen nur auf).
- `reedMirrorSilhouetteAt`: Geometrie UND `blend ≥ RIM_BLEND_THRESHOLD` UND
  `D_floor > REED_MIRROR_VIS_EPS (0.002)`. Ohne Kontext: altes Verhalten
  (bestehende Pins unverändert). Shader UNVERÄNDERT. `npx tsc --noEmit` rc=0.

**Verifikation EINMAL mit der unveränderten Probe** (Tag `reed-js-saum-k2`,
JSON `~/games/.evidence/m11-wasser-schilf-zaehler-v2/reed-js-saum-k2-probe.json`,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
rendererValid=true, Determinismus 2× bitgleich, 0 JS-Fehler, 48/48 erkannt):

- **Gate FAIL:** `gegenprobeDevMax1` = 2 (n 48), `mainStandDevMax1` = 2 (n 15).
  Die 4 gemeldeten Fälle bleiben dev=2 — 1234 ri 15 (0 vs 2), 5555 ri 8 (3 vs 1),
  5555 ri 15 (2 vs 0), 90210 ri 2 (3 vs 1); main ri 2 (3 vs 1). Die JS-Steps sind
  unverändert zu lauf4: das Floor-Gate feuert NIRGENDS (alle Amplituden > EPS).

### Blocker-Analyse (2 Diagnose-Werkzeuge, Daten statt Theorie)

1. **GPU/JS-Hash-Divergenz (numerisch belegt):** der Makro-Hash des Band-Terms
   (`cellHash(floor(xz·0.5)+17.31)`, Argumente θ ≈ 2 000–9 800) ist chaotic
   sensitiv — eine Argument-Änderung um 1e-4 (float32-Rundungs-Skala des GPU-
   `dot/sin`) dreht das `fract` vollständig (Node-Check: h 0.8336 → 0.4775 bei
   Δθ = 1e-4). Das GPU-Band ist JS-seitig NICHT vorhersagbar.
2. **Die Tiefe ist der Amplituden-Hebel — und genau dort kollabiert das Modell:**
   die Horste stehen bei shoreDistance ≤ −0.75 m (depth ≥ 0.75, deepMix ≈ 0.92),
   d. h. die Amplitude ist `0.5·|0.9·band − 0.85|·L(uDeepCol)` — unsichtbar für
   band ∈ (0.919, 0.970). Ob band dort liegt, entscheidet der GPU-Hash (Punkt 1).
   Das JS-Band-Muster korreliert NICHT mit den Render-Nullen (Offline-Replay
   gegen lauf4-Profile: 0/4 Fälle erreicht; die Render-Nullen liegen an Samples,
   an denen mein JS-Band „sichtbar“ sagt).
3. **Weitere Render-seitige Effekte, die die JS-Truth prinzipbedingt nicht
   abbildet:** Vertex-Ripple (WATER_VERT, ±0.033 m vertikal ⇒ laterale
   Projektions-Verschiebung der ~0.02–0.095 m schmalen Linie um bis zu ~0.035 m —
   Vergleichbar mit der Halbbreite selbst), Pixel-Quantisierung des Readbacks
   (~0.007 m/px) und der helle Glint-Fleck (D wird negativ, die äußerste-d-
   Regel zählt nur positiv). Das sind Messraster-Physik und echte Shader-Wirkung
   zugleich — in die Truth zu modellieren hieße, das Messinstrument zu replizieren.

**Konsequenz (Supervisor-Abbruchkriterium gezogen):** Der Saum-Hebel „Sicht-
barkeit über background-abhängige Amplitude“ ist in der JS-Truth mit der festen
Probe-Signatur nicht belastbar umsetzbar — die notwendige Größe (GPU-Band am
Pixel) ist JS nicht deterministisch nachrechenbar (Punkt 1/2). Option (c) der
Probelane (drittes Messbein: Render-Target-Vergleich gegen Silhouetten-Maske
statt Luminanz) umgeht genau dieses Problem, indem sie die Amplitude NICHT über
die Luminanz misst. Option (a) (Tor an Sichtbarkeit koppeln / Tor weichen)
bleibt beim Lead.

### Status der Karten

- #25819 K1 Ist-Analyse — **fertig** (Commit 1a5dbb1b).
- #25820 K2 Fix — **blockiert**: Implementierung steht (d215418e), Gate FAIL,
  Blocker oben; keine weitere Iteration nach Supervisor-Abbruchkriterium.
- #25821 K3 Pins — nicht begonnen (hätte die 4 Fälle auf dev ≤ 1 pinnen sollen;
  ohne funktionierenden Fix sinnlos, bestehende Pins sind unangetastet grün).
- #25822 K4 Abnahme — **blockiert** (Versuch 2, 30.11.): unveränderte Probe auf
  Lane-Stand (HEAD adcc66c5) ausgeführt, Tag `reed-js-saum-k4`, JSON
  `~/games/.evidence/m11-wasser-reed-js-saum/reed-js-saum-k4-probe.json`,
  Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (rendererValid, kein SwiftShader), Determinismus 2× bitgleich, 0 JS-Fehler:
  - **48/48 erkannt** (Gegenprobe 3×16) — Teilergebnis PASS.
  - **dev-Gates FAIL:** `gegenprobeDevMax1` = 3 (n 48), `mainStandDevMax1` = 3
    (n 15). dev ≥ 2 an 8 Fällen: 1234 ri 4/14/15, 5555 ri 11/14/15,
    90210 ri 12/14; main ri 12/14. Nur 1234 ri 15 (0 vs 2) und 5555 ri 15
    (3 vs 0) decken sich mit der ursprünglichen Bedarfsmeldung — der Fall-Satz
    ist Probe-Versions-abhängig.
  - **EIN gezielte Gegencheck (Supervisor-Steer):** `git diff main...HEAD --
    src/render3d/water.ts` = +157/−3, ausschließlich JS-Truth/Kontext-API;
    WATER_FRAG/WATER_VERT und alle Shader-Konstanten unberührt ⇒ Render-Seite
    bitgleich main. Der FAIL-Satz kann vom Lane-Stand nicht verursacht sein;
    die Probe wurde seit lauf4 selbst weiterentwickelt (Leg C = RGB-Distanz =
    **Option (c)**, siehe Probe-Header „nach dem belegten Scheitern von
    Option b — m11-wasser-reed-js-saum, GPU-Hash-Divergenz … KEIN Modell des
    GPU-Bands nötig").
- #25821 K3 Pins — **blockiert**: Pins „4 Fälle dev ≤ 1" wären auf diesem Stand
  rot (8 Fälle dev ≥ 2); ohne wirksamen Fix nicht schreibbar.

## Lane-Ergebnis (Versuch 2, 30.11.)

Option (b) (JS-Truth um Shader-Saum/Amplitude erweitern) ist nach K2 UND K4
**belegt gescheitert**: die notwendige Größe (GPU-Band am Pixel) ist wegen der
float32-Hash-Divergenz JS-seitig nicht vorhersagbar, und der dev-Fall-Satz der
Probe ist zwischen ihren Versionen nicht stabil (4 → 8 Fälle bei bitgleicher
Render-Seite). Die Probe-Lane hat Option (c) (Leg C, RGB-Distanz statt
Luminanz — misst die Amplitude gar nicht über den Hintergrund) inzwischen
selbst eingebaut und im Probe-Header auf das belegte Scheitern dieser Lane
referenziert. **Offen bleibt die Lead-Entscheidung:** Option (a) Tor-Definition
anpassen oder Option (c) als verbindliches Messbein festziehen. Diese Lane
nimmt daran keine weiteren Iterationen vor (Supervisor-Abbruchkriterium, 2×
bestätigt).

Kein `.lane-done`: die Abnahme-Tore des Briefings sind nicht erfüllt, die
Entscheidung (a)/(c) steht aus.

