# Lane m11-render3d-scenert-halffloat

**Ziel:** Boden-Struktur im Laternen-Pool. Die restliche Struktur-Kompression sitzt im
Einfach-Encode heller Linearwerte (Kompressor ~0,5 bei Luma 0,85 — Falsifikation der
Lane m11-render3d-post-encode-poolstruktur, Belege `~/games/.evidence/m11-render3d-post-encode-poolstruktur/`)
und in der weichen Bloom-Wäsche am Pool. Beide post-encode-Hebel (Encode hell, Bloom-Maske)
wurden falsifiziert (inside-HP 6,45 → 6,44/6,43). Dokumentierter nächster echter Hebel:
**HalfFloat-SceneRT** (Pipeline-Präzision statt Post-Tuning).

**Karten:** #24605 K1 Vorher-Messung · #24606 K2 SceneRT→HalfFloat · #24607 K3 Nachher-Messung · #24608 K4 Test+Doku.

## K1 — Vorher-Messung (#24605)

Frozen Probe `scripts/m11-boden-post-lichtkreis-probe.mjs` (nur ausgeführt, nicht editiert)
und eigenes Probe-Skript `scripts/m11-scenert-halffloat-probe.mjs` (Metric-Definitionen =
frozen Probe: Anchor 639,378, inside-Disk r=85, outside-Ring 207–338, Luma-Maske 55–200,
24-px-Box-Tiefpass), beide gegen `dist` (Build 841cb131 + Lane-Stand ohne Code-Änderung).

Belege: `~/games/.evidence/m11-render3d-scenert-halffloat/boden-post-scenert-vorher.json`
und `scenert-halffloat-vorher.json` (+ PNG-Shots daneben).

| Metrik | frozen Probe | eigenes Probe |
|---|---|---|
| inside-HP (Std) | 6,72 | 6,71 |
| outside-HP (Std) | 4,82 | 2,84 |
| R p50 / p95 | 217 / 217 | 217 / 217 |
| clampRShare | 87,8 % | 87,8 % |
| crushBShare | 4,0 % | 3,9 % |
| nearWhiteShare | 0 % | 0 % |
| jsErrors | 0 | 0 |
| renderer | Mesa Intel iGPU (RPL-S), gültig | gleich |

Baseline bestätigt die post-encode-Befundlage: inside-HP ~6,7 (gegenüber dokumentiertem
6,45 leicht höher — Sim-Körnung/Seed-Rauschen, gleiche Größenordnung), R im Lichtkreis
weiterhin am Grade-Deckel (p50 = p95 = 217, clampRShare 87,8 %).

## K2 — SceneRT auf HalfFloatType (#24606)

Umstellung in `src/render3d/post.ts` (Konstruktor): sceneRT bekommt
`type: PostPipeline.resolveSceneRtType(renderer)` — HalfFloatType, wenn
`EXT_color_buffer_float` vorhanden ist, sonst bewusster Fallback auf
UnsignedByte (alter Ist-Stand). three 0.187 ist WebGL2-only — der
WebGL1-Fallback-Fall existiert nicht mehr (Messung bestätigt: Extension
an, Runtime `EXT_color_buffer_float`/`EXT_color_buffer_half_float` beide
true, renderer Mesa Intel iGPU RPL-S). Bloom-/DoF-RTs bleiben bewusst
UnsignedByte. `main.ts`: keine weiteren RT-Pfade (setRenderTarget nur in
post.ts Z. 777/813); `resize()` nutzt `setSize()` — dtype bleibt erhalten.

Runtime-Verifikation (`~/tmp/m11-render3d-scenert-halffloat/rttype-check.mjs`,
Einmal-Check): extFloat=true, postHook=object → SceneRT läuft als HalfFloat.

## K3 — Nachher-Messung (#24607): Zielband VERFEHLT — verbindliche Auswertung

Belege: `~/games/.evidence/m11-render3d-scenert-halffloat/scenert-halffloat-nachher.json`
(+ Vorher-JSON daneben), Kern-Chroma:
`~/games/.evidence/m11-render3d-post-frost-ew-lesbarkeit/m11-post-frost-ew-scenert-nachher.json`.

| Metrik | vorher (K1) | nachher | Ziel/Grenze |
|---|---|---|---|
| **inside-HP (Std)** | 6,71 | **6,88** | **>= 10 — VERFEHLT** |
| outside-HP (Std) | 2,84 | 3,03 | unverschlechtert (±Rauschen; K1-Lauf-varianz, frozen Probe: 4,82) |
| R p50 / p95 | 217 / 217 | 217 / 217 | Grade-Deckel unverändert |
| clampRShare | 87,8 % | 87,7 % | Erhalt ✓ |
| crushBShare | 3,9 % | 2,8 % | <= ~7 % ✓ |
| nearWhiteShare | 0 % | 0 % | <= 4,16 % ✓ |
| Kern-Chroma frost / ew / soul | — | 0,1995 / 0,1663 / 0,0941 | je >= 0,05 ✓ |
| jsErrors | 0 | 0 | 0 ✓ |
| renderer | iGPU RPL-S | iGPU RPL-S | kein SwiftShader ✓ |

Kein Wiederholungslauf: der Abstand zum Band (6,88 vs. 10) ist ~3× größer
als die beobachtete Lauf-Varianz (~±0,2), eine Wiederholung kann das Band
nicht erreichen — verbindliche Auswertung nach Probe-Regel.

**Root-Cause (Restbefund für den Folge-Schnitt):** Die Struktur-Kompression
sitzt NICHT im 8-bit-Zwischenstand der SceneRT, sondern im Encode selbst:
die sRGB-Encode-Kurve am Composite-Ausgang hat bei Luma 0,85 eine Steigung
von ~0,5 („Kompressor ~0,5 bei Luma 0,85") und staucht die Bodentextur-
Kontraste im hellen Bereich — unabhängig davon, mit welcher Präzision die
Pipeline dorthin rechnet (HalfFloat entfernt nur die Quantisierung des
Zwischenstands, Beitrag inside-HP +0,17 ≈ +2,5 %). Der Encode ist eine
Anzeige-Notwendigkeit (post-encode-Lane: Encode-Hebel visuell falsifiziert).
**Nächster dokumentierter Hebel: multiplikative Weltseite (worldfield.ts,
Textur-Kontrast VOR dem Encode erhöhen) — dort bewusst NICHT editiert
(laufende Kette).** HalfFloat bleibt trotzdem im Baum: gesetztes Erhalt-
Profil, B-Kanal leicht entcrushed (crushBShare 3,9 → 2,8 %), kein Kosten-
Anzeichen (Probe-Laufzeit unverändert),dtype-Konsistenz gepinnt (K4).

**Bewusst akzeptierte Semantik-Änderung (Reviewer-Befund 1):** Mit HalfFloat
wird der Szene-Zwischenstand nicht mehr implizit auf [0,1] geclamped —
Werte > 1,0 erreichen Bloom-Schwelle/DoF unverzerrt (vorher 8-bit-Clamp).
Die Welt ist LDR (Toon-Licht 3 Stufen, kein HDR-Renderweg), und die K3-
Messung zeigt den sichtbaren Pfad unverändert (lit-Korridore ±0,2 %,
nearWhite 0 %, kein Bloom-Ausreißer im Pool). Der Fall bleibt beobachtet;
sollte ein späterer Hebel Werte > 1,0 erzeugen, ist der Bloom-Threshold
(0,72) der betroffene Leser und dann mit Erhalt-Pin zu prüfen.

## K4 — Test + Doku (#24608)

`tests/render3d-scenert-halffloat.test.ts` (4 Tests):
- (a) `resolveSceneRtType`: HalfFloat nur mit `EXT_color_buffer_float`, sonst
  Fallback UnsignedByte; tolerant gegen Test-Stubs ohne `getContext`
  (Fix im Guard: try/catch → Fallback — ohne ihn brachen 5 fremde Post-Tests,
  die PostPipeline mit Stub-Renderern bauen; nach Fix 51/51 in den betroffenen
  Dateien, Gesamtsuite 4638/4638 grün).
- (b) RT-Vertrag: sceneRT HalfFloat, Bloom/DoF bewusst UnsignedByte,
  `resize()` (setSize) erhält den dtype.
- (c) Erhalt-Toleranz-Pin: Ausgabe über HalfFloat-Zwischenstand vs. 8-bit-Ist
  — Boden-Band (linear >= 0,03) max 2 LSB, ab linear 0,1 max 1 LSB
  (praktisch bitgleich); nur im Encode-Toe bis 6 LSB (kein Boden-Pixel dort).
  Encode-Kompressor bei Luma 0,85 unverändert ~0,5 (0,45–0,55 gepinnt).
- (d) Konstruktor/Resize/Dispose ohne Extension (Fallback-Pfad) werfen nicht.

Fremde Test-Dateien (render3d-palette-kuehl.test.ts, render3d-ew-scherben-tint.test.ts)
unangetastet (git diff leer). Build rc=0.

**Lane-Ergebnis:** HalfFloat-SceneRT ist sauber verdrahtet und erhalten, erreicht
aber das Struktur-Zielband nicht (inside-HP 6,71 → 6,88 vs. >= 10). Der Hebel
für den Pool liegt auf der multiplikativen Weltseite (worldfield.ts, Textur-
Kontrast VOR dem sRGB-Encode) — dort bewusst nicht editiert (laufende Kette).

Belege (alle außerhalb des Repos):
- `~/games/.evidence/m11-render3d-scenert-halffloat/boden-post-scenert-vorher.json`
- `~/games/.evidence/m11-render3d-scenert-halffloat/scenert-halffloat-vorher.json`
- `~/games/.evidence/m11-render3d-scenert-halffloat/scenert-halffloat-nachher.json`
- `~/games/.evidence/m11-post-frost-ew-lesbarkeit/m11-post-frost-ew-scenert-nachher.json`
- PNG-Shots daneben (vorher/nachher game-Stand).

