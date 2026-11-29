# Lane m11-render3d-mond-rim-anbindung

Bedarf (requests.md 2026-11-29): die Mond-Rim-Bindung (`PropFieldGltf.moonRim` / `updateMoonRim`,
Claims m11-render3d-mond-rim-bind, gemergt) wirkt nur, wenn main.ts sie im Frame-Update aufruft.
Vor diesem Job: kein `updateMoonRim`-Aufruf in main.ts (grep-Beleg, Versuch 1 16:3xZ) → `uCamPos`
der Rim-Ebenen bleibt beim Konstruktionswert (0,0,0) → Distanz-Gewichtung/Fade
(`MOON_RIM_BIND_DISTANCE_FADE` near 14 / far 80) folgt der echten Kamera nicht.

Dateien (Disponent): `src/render3d/main.ts`, `scripts/m11-mond-rim-anbindung-probe.mjs`,
`tests/render3d-mond-rim-anbindung.test.ts`, `docs/lanes/m11-render3d-mond-rim-anbindung.md`,
`shots/abnahme/m11-mond-rim-anbindung-*.png`. props.ts/propsGltf.ts bleiben FREMD (nur konsumiert).

## K1 (#21965) — Vorher-Probe: Rim-Abweichung ohne je-Frame-Update

Probe: `scripts/m11-mond-rim-anbindung-probe.mjs` — eigenständige Szene wie bind-Probe
(PropFieldGltf + createMoonRim/createMoonRimSil + fillMoonRimFromGroup, GLBs aus /v2/props),
VITE build, Chrome headless Intel-iGPU (`Mesa Intel(R) Graphics (RPL-S)`, kein SwiftShader),
KEINE FPS-Messung → ohne flock. main.ts unangetastet.

Drei Kamera-Zustände am Ziel-Prop (anker-nächstes gebundenes Requisit):
- **A** az 0°, dist 14 m, tilt 40° — `update(cameraA)` → Referenz (Fade w=1, Vollband).
- **Bs** az 135°, dist 60 m, tilt 28° — KEIN `update` → `uCamPos` bleibt A (stale, w=1 statt ~0.30).
- **Bf** wie Bs — `update(cameraB)` → frisch (w≈0.30). 2. frischer Render = Wiederholungs-Check.

Kennzahl: Rim-an/aus-Diff (>6/255) am LINEAR-Render (raw, ohne Post-Grade — der Nacht-Grade
komprimiert Intensitäts-Unterschiede, Lauf-1-Befund: coolnessMean stale vs. fresh nur −6 %
trotz fade 1.0 vs. 0.30; Messung deshalb am Raw-Output, Beauty-PNGs bleiben Post).

Ergebnis (`~/games/.evidence/m11-render3d-mond-rim-anbindung/m11-mond-rim-anbindung-probe.json`, pass=true):

| Zustand | rimPx | rimLumaMean | coolnessMean | bandWidthMaxPx |
|---|---|---|---|---|
| A frisch (w=1) | 2012 | 99.35 | 84.89 | 0.93 |
| B stale (uCamPos=A) | 775 | **87.70** | 78.20 | 0.57 |
| B frisch (w≈0.30) | 773 | **73.63** | 65.36 | 0.57 |
| B frisch (Wiederholung) | 773 | 73.63 | 65.36 | 0.57 |

Tore (vor der Messung fixiert): renderer iGPU ✓ · rimFreshA 2012 ≥ 150 ✓ · coolnessFreshA
84.89 ≥ 8 ✓ · **abweichungStale 0.191 ≥ 0.15 ✓** (max rel. Abweichung stale→fresh über
rimPx/rimLumaMean/bandWidth/areaFraction/Fenster-Energie) · **wiederholung 0 ≤ 0.01 ✓**
(update je Frame → kein Drift, Raw-Render deterministisch).

`uCamPos`-Beleg (JSON `camPos`): nach update(A) slab/sil = [2.34, 9.74, −5.5]; bei Bs UNVERÄNDERT
(stale), bei Bf = [39.8, 28.91, 42.68] = Kamera-B-Position. Rim-Bindung: 380/380 Instanzen,
95 Props, Sil 15 Meshes/95 Instanzen; Props 44 GLB-Instanzen + 51 Fallback (5 Rezepte 404 =
dokumentierter Fallback-Pfad).

Belege: `~/games/.evidence/m11-render3d-mond-rim-anbindung/m11-mond-rim-anbindung-{a-fresh,b-stale,b-fresh}.png`
+ `…-probe.json`. Abnahme-Shots (git): `shots/abnahme/m11-mond-rim-anbindung-stale-fresh.png`
(Linear-Side-by-Side, Metrik-Beweis), `shots/abnahme/m11-mond-rim-anbindung-nachher.png`.

**Befund K1:** Ohne je-Frame-`updateMoonRim(camera)` weicht der Rim an Requisiten bei
Kamerabewegung messbar ab (Luma −16 % bei 14→60 m trotz Post-Kompression; Roh-Fade 1.0 vs. 0.30).
Mit je-Frame-Update ist der Rim kamera-konsistent und deterministisch (Abweichung 0).

## K2 (#21966) — main.ts-Anschluss

Commit 15cfe719: GENAU eine Zeile `props.updateMoonRim(camera);` im Frame-Update von
`src/render3d/main.ts`, direkt nach dem Kamera-Block (letztes `camera.lookAt`), vor
`fx.update` und vor dem Render — Vertrag propsGltf.ts („NACH dem Kamera-Update rufen“,
Lane-Doku m11-render3d-mond-rim-bind). Keine weiteren main.ts-Änderungen (commit-gate PASS:
Hunk = 1 Zeile + Kommentar). tsc rc=0, gezielte Tests 40/40, npm run build rc=0.

## K3 (#21967) — Test + Abnahme + Abschluss

- `tests/render3d-mond-rim-anbindung.test.ts` (4/4 PASS): pinnt den Aufruf (exakt 1×),
  die Reihenfolge (nach letztem lookAt, vor fx.update, vor post.render/renderer.render)
  und den dokumentierten Vorher-Befund (Raw-Source-Muster fx-layer K5).
- Volle Suite: 394 Dateien / 4150 Tests PASS; `npm run build` rc=0 (K2-Log
  /home/ai/tmp/m11-anbindung-build-k2.log); 0 JS-Fehler im Probe-Lauf (JSON `errors: []`).
- Abnahme-Shots (git, aus dem Probe): `shots/abnahme/m11-mond-rim-anbindung-nachher.png`
  (Rim an Requisiten, kamera-konsistent, Kamera B frisch) und
  `shots/abnahme/m11-mond-rim-anbindung-stale-fresh.png` (Linear-Side-by-Side: ohne vs.
  mit je-Frame-Update — Metrik-Beweis). Probe-JSON + Vollbilder in
  `~/games/.evidence/m11-render3d-mond-rim-anbindung/`.

**Abnahme erfüllt:** Rim-Richtung/-Gewichtung auf Requisiten folgt der Kamera
(abweichungStale 0.191 ohne Bindung → 0.0 Drift mit Bindung, Vorher belegt);
main.ts-Diff = genau der eine Aufruf; tsc + vitest + build grün; 0 JS-Fehler.

Offene Punkte: keine. props.ts/propsGltf.ts blieben unangetastet (Fremd-Claims respektiert).

