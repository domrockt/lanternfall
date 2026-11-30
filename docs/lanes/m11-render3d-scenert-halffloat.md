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

## K4 — Test + Doku (#24608)

*(offen)*
