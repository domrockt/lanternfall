# Lane m11-render3d-billboard-fern-lesbar (2026-11-29)

**Bedarf** (Muss 4 der Folgeabnahme, docs/lanes/m11-scene-folgeabnahme.md K2,
art-director R2 — „In Übersicht/Ufer sind trotz 1024 Billboard-Instanzen < 10
Gegner erkennbar“): minimale Screen-Größe der Gegner-Billboards an die
Kameradistanz koppeln, damit Gegner auch in Weit-Shots ≥ ~2–3 px haben. Basis:
minsize-Logik der Lane m11-render3d-bone-minsize (BONE_MINSCREEN_FACTOR,
details.ts) — erweitert, nicht neu gebaut.

**Karten:** #19187 K1 Probe+Baseline · #19188 K2 Fix (billboards.ts) ·
#19189 K3 Tests+Nachweise · #19190 K4 Doku+Abschluss (reservierter Block
#19187–#19206, Disponent).

## K1 — Probe + Vorher-Baseline (#19187, Commit a27749d4)

- `scripts/m11-billboard-fern-probe.mjs` (Muster m11-scene-folgeabnahme-probe.mjs):
  echter Game-Entry `render3d/index.html?res=host&sim=bind` (Seed 90210),
  Weit-Shots **uebersicht** + **ufer** 1280×720 nativ; Zählung je Shot im
  Probe-JSON: für jede Billboard-Instanz (Instanz-Matrix + Kamera projiziert,
  Kontrast-Check im Sprite-Fenster des Screenshots) alive / onScreen /
  px ≥ 2.5 / **recognizable** (on-screen UND ≥ 2,5 px UND ≥ 3 Pixel mit
  |Luminanz − Fenster-Median| ≥ 25) + px-Histogramm. rAF-Frame-Zeit-Sampler
  (JS-Dauer des Frame-Callbacks, p50/p95/max) + `__lf3d.jsMs()`.
- **Pflicht je Beleg erfüllt:** WebGL-Renderer-String „ANGLE (Intel, Mesa
  Intel(R) Graphics (RPL-S), OpenGL ES 3.2)“ (gültig, kein SwiftShader) +
  **0 JS-Fehler** (`errors: []`) + Atlas real 30/fallback 0 + 1024 Instanzen.
- **Vorher** (Beleg `~/games/.evidence/m11-render3d-billboard-fern-lesbar/
  fern-probe-before.json`, Shots `shots/abnahme/m11-billboard-fern-before-*.png`):

| Shot | alive | onScreen | px≥2.5 | recognizable | max px |
|---|---|---|---|---|---|
| uebersicht (65 s Sim-Settle) | 26 | 26 | 26 | **20** | 11.8 |
| ufer | 31 | **0** | 0 | **0** | — |

- **Ehrlicher Vorher-Befund (wichtig für die Folgeabnahme):** In der Übersicht
  sind ALLE on-screen-Gegner bereits **5–12 px** hoch (Bucket 5–10/über 10 —
  kein einziger unter 5 px; kleinste Klasse 0.72 m bei exakt 148 m rechnet
  sich zu 7.6 px). Der Muss-4-Befund „< 10 erkennbar“ lag an dieser
  Kamera NICHT an der Größe, sondern an (a) Kontrast/Licht (Muss 1/3-Lanes) und
  (b) **Framing am Ufer**: das Gegner-Cluster konvergiert auf den Sim-Spieler,
  der im Shore-Shot geometrisch AUSSERHALB des Frustums liegt — über ~4 min
  Sim-Zeit in 3 Probe-Läufen durchgehend onScreen 0 (bei 25–104 lebenden
  Gegnern). Ein size-Hebel kann Framing nicht ersetzen.
- Methodik-Historie (Transparenz, Supervisor-Steer befolgt): 4 Probe-Läufe;
  Run 1/2 brachten Atlas-Timing (async bindSheets — Warten auf real=30
  eingeführt) und Populations-Timing (90 Frames ≈ 3 Gegner — festes 65-s-Settle
  eingeführt); Run 3 hatte eine defective Frustum-Wait-Schleife (bricht in der
  Übersicht bei exakt 10 alive ab, am Ufer nie) — durch festes Settle ersetzt;
  Run 4 = eingefrorene Baseline (oben). Zähl-Heuristik bewusst NICHT weiter
  nachgeschärft (K3 nutzt dieselben Kriterien wie K1 — direkt vergleichbar).

## K2 — Fix (#19188, Commit b65d935c)

`src/render3d/billboards.ts`:
- Neu: `BILLBOARD_MIN_SCREEN_PX = 3` (Muss 4: „≥ ~2–3 px“, absolut in
  Low-Res-Buffer-Pixeln) und `BILLBOARD_MINSCREEN_MAX_FACTOR = 4` (keine
  Riesen-Entartung fern; 0.72 m → max 2.88 m Weltgröße).
- Rein (Test-Pin): `billboardMinScreenFactor(distM, worldHeightM, bufferH,
  fovDeg, minPx?, maxFactor?)` — Faktor = minPx/projPx nur wenn projPx < minPx,
  sonst exakt 1. Analogie zur bone-minsize-Logik (Faktor auf Darstellungsgröße,
  nicht Platzierung) — hier distanz-gekoppelt.
- `BillboardLayer.update()`: Kamera + Buffer-Höhe aus `onBeforeRender` des
  Billboard-Meshes (1 Frame veraltet — Weit-Kameras sind statisch, Spiel-Kamera
  folgt weich); allokationsfrei (tanHalf einmal je Frame, Distanz über dx²+dy²+
  dz²-Summe). Nur VERGRÖSSERND: Nahband (projPx ≥ 3) bleibt **bitgleich** —
  der kontakt-Pin („≥ 3 Gegnertypen lesbar“, bone-minsize wirkt nah) ist
  unberührt. Kontakt-Schatten folgt der skalierten Höhe.
- tsc rc=0, `npm run build` rc=0.

## K3 — Tests + Nachweise (#19189, Commit fb1c3ec1)

- `tests/render3d-billboard-fern.test.ts` **13/13 grün**: min-size je
  Distanzband — Nahband game (14 m)/closeup (7,5 m) Faktor exakt 1;
  Referenz-Weit-Kameras overview ~148 m/shore ~45 m Faktor 1 (**ehrlicher Pin**:
  Floor greift an den aktuellen Kameras nicht — Vorher-Messung 5–12 px);
  Fern-Band 360-px-Buffer/250 m und 600 m → Faktor > 1, skaliert ≥ 3 px;
  Deckel exakt 4; Monotonie; degenerierte Eingaben → 1.
- **After** (gleiche Kriterien/Wie-Run 4, Beleg `fern-probe-after.json`, Shots
  `shots/abnahme/m11-billboard-fern-after-*.png`):

| Shot | alive | onScreen | px≥2.5 | recognizable | max px |
|---|---|---|---|---|---|
| uebersicht | 25 | 25 | 25 | **19** (AK ≥ 10 ✓) | 11.8 |
| ufer | 30 | 0 | 0 | 0 (Framing-Befund, s. o.) | — |

- AK „Nachher-Weit-Shots mit ≥ 10 erkennbaren Gegnern“: in der Übersicht
  erfüllt (19, Vorher 20 — gleiche Größenordnung; der Floor greift an dieser
  Kamera nicht, der Fix ist dort ein No-Op — s. o.). Am Ufer durch den
  Framing-Befund limitiert (0 im Frustum vor UND nach dem Fix).

## K4 — Frame-Zeit + Budget (#19190, dieser Commit)

- **p95 JS-Frame-Zeit Vorher/Nachher** (iGPU Mesa Intel RPL-S, rAF-Callback-Dauer
  im Seitenkontext, 65-s-Settle Übersicht): uebersicht p95 **1.2 ms → 1.1 ms**,
  ufer p95 2.0 → 1.0 ms; `__lf3d.jsMs()` avg 1.96 → 0.63 ms (Single-Run-Streuung;
  max-Spitzen 962/224 ms sind Load-Artefakte der Headless-Umgebung). **Keine
  Verschlechter** — der Fix kostet im Nahband nichts (Faktor 1) und fern eine
  sqrt + Vergleich je Instanz.
- **Instanzzahl/Budget unverändert:** `BILLBOARD_INSTANCE_CAPACITY` = 1024
  (ENEMY_SOA_CAPACITY), 1 Draw Call, kein neuer Buffer, keine Allokation im Frame.
- Full-Suite: **3594/3595 grün** (1 FAIL pre-existing von main:
  `tests/bog-rat-toad-proc.test.ts` — toad-Rezept Dreiecksbudget 180 > 156,
  Asset-Rezept-Thema, von dieser Lane nicht berührt; Branch-Diff = nur die 8
  Lane-Dateien). tsc rc=0, build rc=0.
- Belege: `~/games/.evidence/m11-render3d-billboard-fern-lesbar/`
  (fern-probe-{before,after}.json mit Renderer-String + Fehlerzahl);
  Abnahme-Bilder in git: `shots/abnahme/m11-billboard-fern-{before,after}-*.png`.

## Offene Punkte (für Lead/Folge-Lanes — NICHT in dieser Lane behebbar)

1. **Ufer-Framing (blockiert Muss 4 am Ufer):** `CAM_SETUP.shore` (main.ts,
   fremd geclaimed) zielt auf (32.6, 57.6), das Gegner-Cluster liegt am Spieler
   (~Anker 48,48-Bereich) → durchgehend außerhalb des Frustums. Hebel: Shore-
   Target/Pose Richtung Spieler-Anker oder setPose zur Shot-Zeit. Erst danach
   kann „≥ 10 Gegner am Ufer“ überhaupt messtechnisch entstehen.
2. **Kontrast/Licht (Muss 1/3):** Gegner in der Übersicht sind 5–12 px, aber
   dunkel (Mond-Basis 0.55, kühler Tint) auf dunklem Moor-Grün — Erkennbarkeit
   wird primär durch die Taggrün/Muss-1- und Prop-Entfarbungs/Muss-3-Fix-Lanes
   gehoben, nicht durch Größe.
3. **Status-Text „1024 enemies“:** der HUD-Status zeigt `view.count` = KAPAZITÄT
   (1024), nicht die lebende Gegnerzahl (zum Shot-Zeitpunkt 25–31). Bei der
   Neuaufnahme des Muss-4-Textes beachten; Korrekturbereich: main.ts (fremd).

## Ergebnis

- Muss-4-Hebel umgesetzt: min-Screen-Größe (3 px) an Kameradistanz gekoppelt,
  Deckel 4×, Nahband bitgleich — Tests 13/13, tsc/build rc=0.
- Probe-Baseline + After-Beleg mit gezählten Zahlen (uebersicht 19–20
  erkennbare Gegner, ≥ 10 ✓), Renderer-Pflicht + 0 JS-Fehler in beiden Läufen.
- Zwei ehrliche Befunde dokumentiert (Floor greift an den Fix-Kameras nicht —
  Kontrast/Framing sind die tragenden Hebel; Ufer-Frustum blockiert Muss 4 am
  Ufer unabhängig von der Größe).
- Commits: c5347d8a (WIP-Checkpoint) · a27749d4 (K1) · b65d935c (K2) ·
  fb1c3ec1 (K3) · K4 (dieser).
