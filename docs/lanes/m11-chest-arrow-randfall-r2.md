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

## K1 — Ursache (Datei:Zeile)

Drei Befunde, in dieser Reihenfolge geprüft:

1. **Die Briefing-Signatur (5/10 FAIL, 90–180°, `visibleAtSpawn: false`) ist
   ein Messartefakt und reproduziert nicht.** Belegter Ursprung: der Lauf vom
   2026-11-27 (`shots/qa-reaccc-chest-arrow.json`, `"sampling"` fehlt) hat per
   `requestAnimationFrame` *vor* dem Phaser-Step gesampelt → stale Frames: der
   Pfeil wurde mit der Position/Rotation des Vorgängerfalls gemessen und beim
   Spawn als unsichtbar gelesen. Das ist bereits in
   `tests/chest-arrow.test.ts:114-121` (#5378) festgehalten und im Harness
   (`scripts/m10-chest-arrow.mjs:86-103`) auf `postupdate`-Sampling umgestellt.
   Nachmessen mit aktuellem Harness (K0): alle 10 Fälle `visibleAtSpawn = true`,
   Winkel 0–0,08°.

2. **Die zwei Schein-FAILs `tr`/`bl` im unveränderten m10-Skript sind ein
   Soll-Anker-Fehler des Skripts, kein Layoutfehler.** `run.chests.spawn(x, y)`
   verschiebt die Truhe über `fairChestSpawn`
   (`src/sim/systems-waves.ts:490-560`): Klemmung auf `CHEST_EDGE_MARGIN_PX = 48`
   (`systems-waves.ts:441`) plus Zellensuche ±64 px. Beispiel: angefordert
   `(2880, -620)`, tatsächlich `(2880, 48)` → die zu erwartende Richtung
   verschiebt sich um 13,7°/18,9°. Das m10-Skript verglich den Pfeil gegen die
   *angeforderte* Position (`scripts/m10-chest-arrow.mjs:124-132` nutzt
   `chest.cx/cy` aus dem Spawn-Aufruf, nicht die zurückgegebene
   `ChestRuntime`). Die Probe misst deshalb seit K0 die **tatsächliche**
   Truhenposition.

3. **Echter, 640-spezifischer Defekt: der Pfeil liegt bei „Truhe oben“ im
   HUD.** `computeChestArrow` nutzt einen symmetrischen Rand von
   `CHEST_ARROW_MARGIN = 24` (`src/systems/ChestSystem.ts:68`) und schneidet den
   Strahl mit dem Rechteck `cx/cy ± 24` (`ChestSystem.ts:93-98`). Damit sitzt
   der Pfeil bei einer Truhe senkrecht oben auf `y = 24`; das Pfeil-Sprite ist
   16 px × `scale 1.35` (`ChestSystem.ts:246-252`) = 22 px hoch, also 13…35 px.
   Der HUD-Topstreifen endet bei **32 px** (`hudAnchorBoxes`,
   `src/scenes/UI.ts:149-176`, `iconrow-bg: y 13 + h 19`; XP-Balken
   `xp: y 8 + 4`). Der HUD läuft in der UI-Szene, die nach der Run-Szene
   registriert und damit **darüber** gerendert wird (`src/main.ts:266-267`,
   `Run.ts:581`), der Pfeil (`setDepth(92)`, `ChestSystem.ts:248`) ist dort
   verdeckt. Bei 640x360 liegt der Bildschirmmittelpunkt x = 320 zusätzlich
   mitten in der Icon-Reihe (`iconrow-bg` x 114…326) — genau der Fall aus dem
   Crop. Bei 780/1280 ist die Überdeckung kleiner (Evo-Hinweis-Box), aber
   dieselbe Rechnung (13…35 px vs. HUD bis 32 px). Deshalb sind `top`, `tl`,
   `tr` in **allen** Formaten rot, nicht nur bei 640.

Fazit: Der Winkel-/Kanten-Teil von `computeChestArrow` ist korrekt (K0: 0°,
`edgeOk` überall). Zu beheben ist ausschließlich die obere Schutzzone: der
Pfeil muss unter dem HUD bleiben. Offener Punkt: Geräte-Safe-Area oben
verschiebt den HUD-Block nach unten (`hudTopMargin`, `src/logic/safearea.ts:74`);
die Konstante der Pfeil-Schutzzone kennt heute nur den Inset-0-Fall.
