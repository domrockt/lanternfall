# Lane m11-chest-arrow-randfall-r2 — Randpfeil zur Truhe, Randfälle kleinste Profile

Ziel: Der Bildschirmrand-Pfeil zur Truhe muss bei jedem Offscreen-Fall auf der
richtigen Kante sitzen, im View bleiben, die Truhenrichtung ≤ 5° treffen und
**nicht hinter dem HUD** liegen — bei 640x360, 780x360, 1280x720 und Zoom 1.14.
Reine Layout-Funktion `computeChestArrow` (`src/systems/ChestSystem.ts`), kein
Rendering-Umbau.

Render-Pfad aller Zahlen: v1-Phaser-Standard (`/`, kein `?r=three`), Browser
Chromium/Playwright, Sampling im `postupdate` der Run-Szene (nicht rAF),
`?debug=1&seed=101`. Renderer-String der Belege:
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.

## K0 — Repro + Baseline (vor jeder Produkt-Änderung)

Werkzeug: `scripts/m11-chest-arrow-r2-probe.mjs` (dünne Hülle um die Messlogik
aus `scripts/m10-chest-arrow.mjs`). 10 Fälle (8 Ränder/Ecken, Zoom 1.14,
disappear) × 3 Formate. Belege:
`~/games/.evidence/m11-chest-arrow-randfall-r2/before.json` (+ Kopie in
`shots/abnahme/m11-chest-arrow-r2-before.json`), Crops
`shots/abnahme/m11-chest-arrow-r2-before-*-2x.png`.

Fall-Aufbau: Spieler bei (1000, 1000), Truhe `FAR = 1500` px hinter dem
jeweiligen Rand angefordert; gemessen wird gegen die **tatsächliche**
Truhenposition nach `fairChestSpawn` (`ChestSystem.spawn`).

| Fall | 640x360 | 780x360 | 1280x720 | vorher: Winkel / Pos | HUD? |
|---|---|---|---|---|---|
| left | ok | ok | ok | 0° / 0 px | frei |
| right | ok | ok | ok | 0° / 0 px | frei |
| top | **FAIL** | **FAIL** | **FAIL** | 0° / 20 px | **im HUD** |
| bottom | ok | ok | ok | 0° / 0 px | frei |
| tl | **FAIL** | **FAIL** | **FAIL** | 0° / 28,3 px | **im HUD** |
| tr | **FAIL** | **FAIL** | **FAIL** | 0,04° / 41,5 px | **im HUD** |
| bl | ok | ok | ok | 0,07° / 0,3 px | frei |
| br | ok | ok | ok | 0,08° / 0,4 px | frei |
| zoom1.14 | ok | ok | ok | 0° / 0 px | frei |
| disappear | ok | ok | ok | – | frei |

Ist-Stand: **7/10 PASS je Format**, 0 JS-Fehler. Alle 10 Fälle sind sichtbar
(`visibleAtSpawn = true`); die im Briefing genannte Signatur (5/10 FAIL, `top`/
`bottom` mit 90–180° und `visibleAtSpawn: false`) **reproduziert nicht mehr** —
sie stammt aus dem Lauf vom 2026-11-27 (`shots/qa-reaccc-chest-arrow.json`) mit
rAF-Sampling *vor* dem Phaser-Step; die Ursache ist in
`tests/chest-arrow.test.ts:114-121` (#5378) dokumentiert und der Harness seither
auf `postupdate` umgestellt. Siehe K1.

Die 3 reproduzierbaren FAILs sind **kein** Winkelproblem, sondern der Pfeil
liegt bei nach oben zeigenden Truhen im HUD-Streifen (y < 32): Pfeilmitte bei
`y = 24` (Symmetrie-Margin 24), Pfeilrechteck 22 px hoch → 13…35 px, HUD endet
bei 32 px (`hudAnchorBoxes`: `iconrow-bg` 13 + 19). Bei 640x360 liegt der
Bildschirmmittelpunkt x = 320 zusätzlich mitten in der Icon-Reihe
(x 114…326) — der Fall tritt dort sichtbar auf (Crop
`m11-chest-arrow-r2-before-640x360-top-2x.png`).
