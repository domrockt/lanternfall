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
   Crop. Bei 780x360 überdeckt der Pfeil noch die Evo-Hinweis-Box
   (x 330…450, y 15…30); bei 1280x720 schneidet er keinen HUD-Anker mehr,
   liegt aber im HUD-Band der Probe (y < 32 über die volle Breite, bewusst
   strenger als die minimale Vereinigung). Deshalb sind `top`, `tl`, `tr` im
   Probe-Gate in **allen** Formaten rot; der Unit-Test pinnt exakt gegen die
   `hudAnchorBoxes`.

Fazit: Der Winkel-/Kanten-Teil von `computeChestArrow` ist korrekt (K0: 0°,
`edgeOk` überall). Zu beheben ist ausschließlich die obere Schutzzone: der
Pfeil muss unter dem HUD bleiben. Offener Punkt: Geräte-Safe-Area oben
verschiebt den HUD-Block nach unten (`hudTopMargin`, `src/logic/safearea.ts:74`);
die Konstante der Pfeil-Schutzzone kennt heute nur den Inset-0-Fall.

## K2 — Fix (`src/systems/ChestSystem.ts`)

Kein Rendering-Umbau, nur die reine Layout-Funktion:

- Neue, exportierte Konstanten: `CHEST_ARROW_HUD_BOTTOM = 32` (Unterkante des
  HUD-Topstreifens, an `hudAnchorBoxes` gebunden), `CHEST_ARROW_HALF_PX = 11`
  (halbe Pfeilhöhe, 16 px × 1.35) und
  `CHEST_ARROW_SAFE_TOP = 32 + 11 + 1 = 44` (Oberkante der sicheren Zone).
- `computeChestArrow` schneidet den Strahl Kamera-Mitte → Truhe jetzt mit dem
  **asymmetrischen** sicheren Rechteck (links/rechts/unten `CHEST_ARROW_MARGIN`,
  oben `CHEST_ARROW_SAFE_TOP`) statt mit `cx/cy ± 24`. Dadurch bleibt der
  Winkel exakt die Truchenrichtung und der Pfeil kann nicht mehr ins HUD
  kippen. Der alte `Math.max(1e-6, |dx|)`-Trick entfällt ersatzlos.
- Degenerierter Fall (View flacher als die Schutzzone): fällt auf die normale
  Margin zurück, statt das Rechteck zu kippen (kein Vorzeichenfehler).

Nachher-Messung (`shots/abnahme/m11-chest-arrow-r2-after.json`):

| Fall | 640x360 | 780x360 | 1280x720 | Winkel / Pos (max) | HUD |
|---|---|---|---|---|---|
| left | ok | ok | ok | 0° / 0 px | frei |
| right | ok | ok | ok | 0° / 0 px | frei |
| top | ok | ok | ok | 0° / 0 px | frei |
| bottom | ok | ok | ok | 0° / 0 px | frei |
| tl | ok | ok | ok | 0° / 0 px | frei |
| tr | ok | ok | ok | 0,05° / 0,5 px | frei |
| bl | ok | ok | ok | 0,11° / 0,4 px | frei |
| br | ok | ok | ok | 0,08° / 0,4 px | frei |
| zoom1.14 | ok | ok | ok | 0° / 0 px | frei |
| disappear | ok | ok | ok | – | frei |

**10/10 PASS je Format**, `maxAngleDeg ≤ 0,11` (Tor ≤ 5), `maxPosErrPx ≤ 0,5`
(Tor ≤ 24), `edgeOk` und `hudOk` überall true, 0 JS-Fehler. Der Renderer der
Belege ist der Intel-iGPU-Pfad (`Mesa Intel(R) Graphics (RPL-S)`), kein
SwiftShader.

Determinismus: zwei Browser-Läufe (`after.json`, `after-run2.json`) liefern
30/30 gleiche Urteile; der einzige Zahlenunterschied ist 780x360 `bl`
0,11° → 0,07° (0,04° / 0,1 px, Sub-Pixel-Rundung der Kamera), weit innerhalb
der Tore. Die reine Funktion ist bit-deterministisch (Test 5).

Sichturteil (Crops 2x, `shots/abnahme/m11-chest-arrow-r2-{before,after}-*`):
vorher sitzt der Pfeil bei „Truhe oben“ mitten in der HUD-Zeile
(`before-640x360-top-2x.png`: der Pfeil klebt am Zeitband) und bei „tl“ in der
HP-/Icon-Ecke (`before-640x360-tl-2x.png`). Nachher steht er in beiden Fällen
44 px unter der Oberkante, vollständig lesbar als Pfeil und ohne HUD-Kontakt;
bei 1280x720 (`after-1280x720-br-2x.png`) sitzt er am unteren rechten Rand und
zeigt schräg nach unten rechts zur Truhe. Der Pfeil ist am Rand lesbar, die
Richtung stimmt mit dem Weg zur Truhe überein.

## K3 — Test

`tests/chest-arrow-r2.test.ts` (5 Tests) pinnt den Vertrag:

1. die HUD-Konstante gegen die **echte** `hudAnchorBoxes`-Geometrie
   (Unterkante 32 px in allen drei Formaten) — keine duplizierten HUD-Zahlen;
2. 3 Formate × 8 Ränder × Zoom 1 / 1.14: sichtbar, ≤ 5°, Pfeilrechteck im View,
   auf der Margin-Kante und **ohne Overlap mit jedem HUD-Anker**;
3. Extrem-Kamerapositionen (Welt-Ecken) halten die HUD- und View-Invariante;
4. `visible = false` nur innerhalb des 8-px-Einzugs (alle Formate);
5. Determinismus (zwei Aufrufe, gleiche Werte).

Auf dem Vorher-Stand (Commit `cfee187a2`) ist Test 2 rot (640x360 `top`/`tl`
überdeckt `iconrow-bg`/`icons`, 780x360 `top` überdeckt `evo-hint`), nach dem
Fix grün. `tests/chest-arrow.test.ts` und `tests/chest-arrow-fix.test.ts`
bleiben unverändert und grün (16/16 zusammen mit dem neuen Test).

## Werkzeug-Defekt der Probe (einmalig behoben, kein Gate-Tuning)

Beim ersten Nachher-Lauf lagen die 1280x720-Crops neben dem Pfeil: bei
CSS 1280x720 ist die Kamera logisch 640x360 (GAME_SCALE 2), der Crop wurde aber
mit Kamera-Pixeln als CSS-Pixeln gesetzt (Pfeil bei Kamera (489, 336), Clip bei
(449, 296) → leere Landschaft). Fix: `cssW / cam.width` als Faktor **nur für den
Screenshot-Clip**; Messwerte, Schwellen und Fallauswahl unverändert. Der
verdächtige Vorher-1280-Crop wurde entfernt statt mit falschem Anker committed.

## Abnahme (unabhängiger Lauf, Versuch 2, 2026-12-02 11:06Z)

Nachprüfung durch einen zweiten Lauf auf demselben Branch (kein Re-Build der Belege):

- `node scripts/m11-chest-arrow-r2-probe.mjs --out ~/games/.evidence/m11-chest-arrow-randfall-r2/after-verify.json`
  → `passed: true`, 640x360 / 780x360 / 1280x720 je 10/10 PASS, `jsErrors: 0`,
  `maxAngleDeg = 0,00`, `maxPosErrPx = 0,0`.
- Crops selbst angesehen: `640x360-top-2x.png` (Pfeil mittig unter dem Zeitband,
  Spitze nach oben), `640x360-tl-2x.png` (Pfeil oben links, frei von HP-/Icon-Ecke) —
  beide vollständig lesbar, kein HUD-Kontakt.
- `npx tsc --noEmit` rc=0; `npm run build` grün; `npm test` 6561 passed, 1 skipped
  (606 Dateien), inkl. `tests/chest-arrow.test.ts` + `tests/chest-arrow-fix.test.ts`
  unverändert grün.
- Board: #37104–#37108 mit Beleg-Notizen auf `done`.

## Offene Punkte

- Geräte-Safe-Area oben (`safeArea.top > 0`) verschiebt den HUD-Block nach
  unten; `CHEST_ARROW_SAFE_TOP` ist für Inset 0 gerechnet. Auf dem Redmi Pad
  (Querformat, Inset 0) nicht relevant, für Notch-Geräte wäre der Inset
  durchzureichen (Folgekarte, nicht Teil dieser Lane).
- 1280x720 ist im Spiel logisch 640x360 bei `GAME_SCALE 2`; die Messung prüft
  damit dieselbe Layout-Geometrie bei doppelter Geräteskalierung.
- Der ursprüngliche Befund `shots/qa-reaccc-chest-arrow.json` (5/10 FAIL) ist
  als rAF-Sampling-Artefakt widerlegt (K1). Er sollte in der Fundstelle als
  überholt markiert werden; die Datei liegt außerhalb dieser Lane.

