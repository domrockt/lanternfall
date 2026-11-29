# Lane m11-render3d-worldfield-water-anim

Ziel: Das sichtbare Spielwasser (`WorldField`, worldfield.ts) bekommt die geprüften
Wellen-/Schaum-Terme der WaterSurface-Lanes (m11-render3d-water-look / -water-anim).
Offener Punkt water-look „Ergebnisse / offene Punkte" und water-anim Tabelle Punkt 7:
das echte Spielwasser rendert statisch hinter dem Probe-Stand zurück.

Karten: #18970 (K1 Wellen-Terme), #18971 (K2 atmende Schaum-Kante),
#18972 (K3 Tests), #18973 (K4 Probe + Abnahme).

## Baseline (VOR dem Fix, Commit-Stand 288bf062)

Probe: `scripts/m11-worldfield-water-probe.mjs`, In-Page-WorldField-Render
(512×288, fixe Ufer-Kamera, kein Post-Pass — Metrics auf dem rohen Frame-Buffer,
Vorher/Nachher über denselben Pfad vergleichbar). Belege:
`~/games/.evidence/m11-render3d-worldfield-water-anim/baseline/`.

| Metrik | Baseline | Vertrag |
|---|---|---|
| Frame-Diffs (12 Festzeit-Frames, Δt 0.25 s) | > 0 in 11/11 Paaren (Alter Shader war bereits fragment-animiert) | Beweis Anim |
| LumaMean (gamma-korr., Rec.709) | 46.07 | Nachher nicht schlechter |
| Near-White-Korridor (mean) | 0.0 | nicht schlechter |
| Burst-FPS (4 s, 512×288) | 60.56 | nicht schlechter (−5 % Toleranz) |
| Determinismus (2× frameAt(7.25)) | bitgleich | deterministisch |
| Renderer | ANGLE Mesa Intel RPL-S — kein SwiftShader | gültig |

Hinweis ehrlich notiert: Der alte WorldField-Wasser-Shader war bereits
fragment-seitig zeitanimiert (2 sin-Lagen, Puls). Der Zuwachs dieser Lane ist
die **Interferenz-Wellen-Lage** (w1–w3 + Domain-Warp, w4 Swell — wandernde
Toon-Bänder wie im Probe-Stand) und die **atmende Schaum-Kante** (water-anim K3).

## K1 — Wellen-Terme (Karte #18970)

Commit 4f3a4681: `WATER_FRAG` in src/render3d/worldfield.ts trägt jetzt die
geprüften Terme 1:1 aus src/render3d/water.ts (water-anim K2): w1–w3
Interferenz mit Domain-Warp + w4 langsame Swell-Lage, Gewichte 0.45/0.27/0.18/0.25,
Toon-Knipps 0.45/−0.3 → 1.14/1.0/0.87. Der JS-Spiegel bleibt `waveRawAt`/`waveBand`
in water.ts — **kein Duplikat** in worldfield.ts (Frequenz-Drift-Risiko aus dem
water-look-Reviewer-Hinweis damit strukturell ausgeschlossen; Test K3 pinnt die
Parität beider Shader zeichengleich). Die worldfield-eigene Tonung blieb
unangetastet: Basisfaktor `uWaterCol * band * 0.72` und Deep-Mix-Kurve
(smoothstep 0.15/0.7, 0.8) unverändert — moor-nahband-Regeln (Terrain) sowieso
nicht berührt. tsc rc=0; water-anim/look-Suiten 31/31; Probe rc=0,
Luma 46.05 vs Baseline 46.07, Burst 60.13 fps (−0.7 %).

## K2 — Atmende Schaum-Kante (Karte #18971)

Commit 000e18da: `foamDyn = clamp(shoreEdge * (FOAM_BREATH_BASE +
FOAM_BREATH*wave), 0, 1)` wie water-anim K3 (`foamDynamicAt`) — Konstanten
**importiert** aus water.ts (`import { FOAM_BREATH, FOAM_BREATH_BASE } from "./water"`)
und per Template in WATER_FRAG injiziert; Drift-Guard-Test stellt sicher, dass
kein numerisches Literal im worldfield-Quelltext steht. Schaum-Band, arc/gaps,
`step(h, -0.005)` (Schaum nur auf Wasserzellen) unverändert; der helle Ufer-Saum
(`rim`, smoothstep −0.10…−0.01) atmet mit (`rim * foamDyn`) und bleibt auch im
Wellental vorhanden (foamDyn ≥ 0.48·shoreEdge > 0 — Kriterium „Saum lesbar");
Einzelpunkt-Sparkles koppeln mit (`0.5 + 0.5*foamDyn`, wie water-anim K3).
Probe rc=0, Luma 45.61 (−1.0 % vs Baseline — Atem-Faktor moduliert die
Schaumhelligkeit wie im geprüften Probe-Stand), Burst 60.46 fps.

## K3 — Tests (Karte #18972)

Commit 5c55cd42: `tests/render3d-worldfield-water.test.ts`, 17 Tests, alle grün:
- **Wellen-Parität:** die 7 Wellen-Zeilen (s1/w1/w2/w3/w4/wave/band) stehen
  zeichengleich in worldfield.ts UND water.ts (Quell-Scan beider Dateien) —
  jede Frequenz-Änderung muss beide Shader treffen (schließt den offenen
  water-look-Reviewer-Hinweis „waveBand-JS-Spiegel, beide Seiten").
- JS-Pins: `waveRawAt` bitgleich an festen Sample-Punkten (Referenzwerte
  toPrecision(14)), `waveBand` knipst in 1.14/1.0/0.87.
- Atem-Konstanten: Import-Guard (`from "./water"`), Injection-Regex,
  Drift-Guard (kein `shoreEdge * (0.`- und kein `+ 0.3 * wave`-Literal),
  `foamDynamicAt`-Pins, Saum-lesbar-Vertrag (foamDyn > 0.4 im Tal).
- Determinismus: 2× Frame (16×16-Raster) bitgleich; Rawwert ändert sich mit t.
- Keine Frame-Allokationen: `WorldField.update()` reallociert nichts
  (Uniform-Objekte/Meshes/Attribute bleiben dieselben Referenzen).

Suite: 3576 Tests, **1 fremder Failure** (`tests/bog-rat-toad-proc.test.ts`,
Toad-Dreiecksbudget) — per `git stash` verifiziert: besteht identisch auf dem
Lane-Basisstand 288bf062 VOR dieser Lane, kein worldfield-Bezug (Toad-Proc),
hier nicht gefixt (fremder Claim). Alle render3d/worldgen-Suiten grün.
`npx tsc --noEmit` rc=0, `npm run build` rc=0.

## K4 — Probe + Abnahme (Karte #18973)

`scripts/m11-worldfield-water-probe.mjs`: In-Page-WorldField-Render (512×288,
fixe Ufer-Kamera über `findShore`, Laterne am Ufer, KEIN Post-Pass — Metrics auf
dem rohen Frame-Buffer, Vorher/Nachher über denselben Pfad vergleichbar;
Luma/Near-White gamma-korrigiert ≈ Post 1/2.2 und als solches dokumentiert).
12 Festzeit-Frames (Δt 0.25 s), Pixel-Diff je Framepaar, Near-White-Korridor,
Luma-Log, Burst-FPS (4 s rAF), Determinismus (2× frameAt(7.25) bitgleich),
Renderer-String-Check.

**Vorher/Nachher (Belege: `~/games/.evidence/m11-render3d-worldfield-water-anim/`,
`.../baseline/`):**

| Metrik | Baseline (288bf062) | Nachher (K1/K2) | Vertrag | Urteil |
|---|---|---|---|---|
| Frame-Diffs (fixe Kamera) | > 0 in 11/11 Paaren (Shader war fragment-animiert) | > 0 in 11/11 Paaren (Beweis Anim) | > 0 | ✅ |
| LumaMean (gamma-korr.) | 46.07 | 45.61 | nicht schlechter | ✅ −1.0 % (Atem-Faktor, moor-nahband unberührt) |
| Near-White-Korridor (mean) | 0.0 | 0.0 | nicht schlechter | ✅ |
| Burst-FPS (512×288, 4 s) | 60.56 | 60.51 | nicht schlechter (−5 %) | ✅ −0.1 % |
| Determinismus | bitgleich | bitgleich | deterministisch | ✅ |
| Renderer | ANGLE Mesa Intel RPL-S | ANGLE Mesa Intel RPL-S | kein SwiftShader | ✅ |

Abnahme-Shots (in git, `shots/abnahme/`): `m11-worldfield-water-anim.gif`
(12 Frames, 2× nearest, gamma-korrigierte Ansicht des linearen Buffers —
dokumentiert), `m11-worldfield-water-strip.png` (3 Phasen t=0.25/1.25/2.25),
`m11-worldfield-water-shore.png` (Einzelframe). Sie zeigen wandernde
Wellen-Bänder und die schaumige Uferkante im echten Spielwasser (WorldField-Shader,
dasselbe Material wie main.ts rendert).

**art-director-Abnahme: PASS, Note 4** (2026-11-29). Alle 4 water-look-Kriterien
belegt: Schaum-Schale harter Sprung >40 Luma-Stufen, kein Alpha-Wash; Ufer-Saum
Wasserseite, lesbar; Bänder wandern (Phasen-Diff 16 600/14 268 px Δ>30 über die
ganze Wasserfläche + wanderte Schaum-Kontur); keine Neuheiten (0 Fremd-Hue-px,
p99-Luma 98, kein Hellwäsche, 2× nearest). „muss neu": nichts. Nachbessern
(kosmetisch, kein Blocker — hier bewusst NICHT im Loop gedreht, siehe offen 4):
(1) Kontrast der Wellen-Bänder im Wasserinneren ~1 Toon-Stufe, (2) Schaumband
intern quantisieren (2 Stufen statt sanfter Rampe).

**Reviewer: PASS** (2026-11-29, keine kritischen Befunde). Wellen-Terme
zeichengleich zu water.ts belegt, foamDyn nur über importierte Konstanten,
kein Zirkelbezug (water.ts importiert worldfield.ts nicht), Deep-Mix/Nah-Fog/
Tonung unangetastet, alle Lane-Dateien in der Dispositur-Claim-Liste, tsc rc=0,
48/48 Wasser-Tests grün. Angenommene Hinweise: Allokations-Test-Tautologie
gefixt (Referenz-Vergleich), `viteServer.close()` robust; Hinweis ehrlich
notiert: Burst-FPS misst **inkl. PNG-Encode pro Frame** (`frameAt` encodiert je
rAF-Frame) — für Vorher/Nachher fair (gleicher Pfad, wie water-anim-Probe),
die absolute Zahl ist kein reines Render-FPS.

## Ergebnisse / offene Punkte

- K1–K4 done, je ein Commit: #18970 `458d963d`+`4f3a4681`, #18971 `000e18da`,
  #18972 `5c55cd42`, #18973 (dieser Commit). Probe rc=0, 0 JS-Fehler,
  Anim-Beweis 11/11 Diffs > 0, art-director-Abnahme siehe Karten-Notiz.
- Ehrlich notiert: Die Probe rendert WorldField **ohne Post-Pass** und ohne
  Billboards/Props — dieselbe Wasser-Shader-Pipeline wie im Spiel (Material,
  Uniforms, Tonung identisch), aber die Gamma-/Grade-Stufe fehlt; die
  Abnahme-Bilder sind daher als gamma-korrigierte Ansicht (≈ Post-Ausgabe)
  geliefert, nicht als 1:1-Spielframe.
- **Offen (Folgekarten):**
  1. Vertex-Ripple (Oberfläche bewegt sich geometrisch, water-anim K2) braucht
     im WorldField eine unterteilte Wasser-Plane (aktuell 1×1 Segmente) —
     bewusst NICHT hier (Füllrate/Overdraw auf Android zuerst messen).
  2. Mond-Glanz/Schilf-Terme (water-look K3) sind weiter nur in der
     WaterSurface; Übernahme wäre eine eigene Karte (Claim worldfield.ts).
  3. Fremd-Befund (nicht diese Lane): `tests/bog-rat-toad-proc.test.ts`
     Toad-Dreiecksbudget rot auf Basisstand 288bf062 (Claim: proc/asset-Lane).
  4. art-director-Kosmetik (kein Blocker, PASS Note 4): Kontrast der
     Wellen-Bänder im Wasserinneren ~1 Toon-Stufe anheben + Schaumband intern
     quantisieren (2 Stufen) — eine eigene Karte mit Claim worldfield.ts;
     bewusst nicht im Loop gedreht (Werte-Regel).
