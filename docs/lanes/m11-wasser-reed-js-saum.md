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
