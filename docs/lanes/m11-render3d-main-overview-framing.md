# Lane m11-render3d-main-overview-framing

Ziel: die Übersicht-Kamera (`CAM_SETUP.overview` in `src/render3d/main.ts`) rahmt das
128-m-Feld (Kulisse-Merge 956ba54b: Feld 96 → 128 m) vollständig — alle 4 Feldkanten
im Frustum, Rand-Kulisse sichtbar, 0 px Hintergrund jenseits der Feldkante.
Karten #22540 (K1 Vorher-Beleg) – #22543 (K4 Nachher-Beleg).

## K1 — Vorher-Beleg + Kamera-Suche (#22540)

**Probe:** `scripts/m11-render3d-overview-framing-probe.mjs` (kein flock — keine
FPS-Messung). Zwei Modi:

- `render <label> [breiten]` — liest `CAM_SETUP.overview` per Regex AUS main.ts
  (die Datei ist die Wahrheit), rendert `src/render3d/index.html?res=host&sim=bind`
  (echte Sim-Kette, Playwright/Chromium, iGPU), projiziert 32 Prüfpunkte in NDC
  (Feldring y=0, Kronenring y=8,1 = BARRIER_H_MAX 5,5 + CROWN 2,6, Klippenfuß
  y=−6,5 = BARRIER_FLOOR_Y, Kulisse-Band ±12 m — Konstanten aus worldfield.ts),
  zählt Void-px (≈ PAL[1] nightDeep, Toleranz ±12) im Screenshot und schreibt
  Shot+JSON nach `~/games/.evidence/m11-render3d-main-overview-framing/`.
- `sweep` — rein geometrische Suche (Argus-Regel: Suchskript mit festem
  Iterationslimit, kein Hand-Drehen): Grid fov {42,46,50,55,60,65} × Blickrichtung
  {Achse, Diagonale} × Höhe 100–175 m (5er-Schritt) × Pitch 48–80° (2er) ×
  Aug-Offset 112–176 m (4er). Harte Bedingung: alle harten Prüfpunkte im Frustum
  mit NDC-Margin ≥ 0,04 und Kameratiefkoordinate < 300 (Far-Plane). Ziel:
  minimale Kameradistanz D zum Feldzentrum (Distanznebel = clamp(dist/200),
  worldfield.ts Z. 269), TieBreak: Band-Abdeckung.

**Ist-Stand (Vorher, `before-overview-1280.{png,json}`):** eye [126,92,134],
target [48,0,48], fov 26 → hardMin **−4,127** NDC (5 von 8 Feldpunkten AUS dem
Frustum — das Frame zeigt nur ~69 m Feldtiefe, Doms Befund), bandIn 2/8,
Void 13 611 px = 1,477 % (sichtbare Leere), dist 131 m. Renderer Mesa Intel
RPL-S (kein SwiftShader), 0 JS-Fehler.

**Sweep (`~/games/.evidence/m11-render3d-main-overview-framing/sweep.json`):**
beste feasible Zeilen (D = Kameradistanz, fogCenter = D/200):

| fov | yaw | D | fogCenter | hardMin | bandIn | eye |
|----|----|------|------|-------|----|-----|
| 65 | 0° | 110,9 | 0,555 | 0,071 | 5/8 | [112,100,64] |
| 60 | 0° | 114,6 | 0,573 | 0,041 | 5/8 | [120,100,64] |
| **55** | **0°** | **123,2** | **0,616** | **0,064** | **5/8** | **[136,100,64]** |
| 50 | 0° | 132,0 | 0,660 | 0,042 | 5/8 | [144,105,64] |
| 60 | 45° | 150,1 | 0,751 | 0,056 | 7/8 | [143,100,143] |
| 42 | 0° | 147,2 | 0,736 | 0,040 | 5/8 | [172,100,64] |
| 42 | 45° | 200,3 | 1,002 | 0,053 | 7/8 | [169,135,169] |

**Befund 1 — der Kulisse-Patch (eye [117.8,138.6,123.2], target [64,0,64],
fov 42) ist geometrisch unbrauchbar:** das Auge liegt fast senkrecht über der
Feldecke (128,128) (11 m horizontal); der Pitch zur Nahkante (~89,5°) passt nie
in ein 42°-Sichtfeld, dessen unterer Strahl bei Pitch 60° auf 81° endet. Probe:
hardMin **−0,794** (Nahfeld-Ecke + Klippe unten raus, ferne Krone oben raus),
bandIn 6/8. Der Frame schneidet weiterhin die FELDEcke ab — genau Doms Befund.

**Befund 2 — Achsen-Blick schlägt Diagonale:** die Diagonal-Sicht braucht
215 m Bodentiefe (Feld 181 m + Band), die Achsen-Sicht nur 152 m — bei fov 42
heißt das D ≈ 200 m (fogCenter 1,0 = komplett gewaschen) vs. D ≈ 147 m.
Ursache: das breite 16:9-Sichtfeld trägt bei Achsen-Blick die Feldbreite
(128 m) über die Horizontalachse, die enge Vertikalachse nur die 152-m-Tiefe.

**Wahl: fov 55, eye [136,100,64], target [78,0,64]** (Begründung je Abweichung
vom Kulisse-Patch in K2). **Abweichung vom Sweep-Besten:** Rang 1 der Sweep-
Tabelle ist fov 65 (D 110,9, fogCenter 0,555, hardMin 0,071); gewählt wurde
Rang 3 (fov 55). Grund: fov 65 vertikal entspricht bei 16:9 einem
Horizontalwinkel von ~97° (2·atan(tan 32,5°·16/9)) — die Feldkanten liegen
dann nahe am Bildrand im stärksten Randstreckungsbereich, die Übersicht
liest sich verzerrt und das Feld wirkt kleiner; fov 55 (hfov ~88°) hält das
im Zaum und liegt mit fogCenter 0,616 noch deutlich unter dem alten
akzeptierten 0,74. Der Nachher-Beleg (hardMin +0,07, borderLeere ok,
Sichtprüfung K4) bestätigt die Wahl am echten Frame. Alle 8 Feldpunkte drin (min Margin 0,087), Krone/
Klippe drin, 5/8 Bandpunkte (die 3 fehlenden sind die 2 Nah-Band-Ecken + Mitte
— unmittelbar unter dem Auge; die Barriere an der Nahkante selbst ist im Bild),
Feldzentrum auf NDC (0, 0,19) — gut zentriert. D 123 m → fogCenter 0,616,
besser als die alte akzeptierte Übersicht (148,6 m → 0,74) und ihre ferne
Feldecke (fog 1,0). Gegner-Billboards bleiben ≥ 3 px ohne Floor-Eingriff:
projPx(0,72 m, ~123 m, 720, fov 55) ≈ 4,5 px (billboardMinScreenFactor = 1,
Grenze greift erst < 3 px — Pin tests/render3d-billboard-fern.test.ts bleibt
unberührt, er pinnt Literale).

## K2 — Kern-Fix (#22541)

`CAM_SETUP.overview` in src/render3d/main.ts: `eye [136,100,64]`,
`target [78,0,64]`, `fov 55` (Begründungskommentar direkt am Eintrag). Das ist
eine belegte Abweichung vom Kulisse-Lane-Patch (fov 42/eye [117.8,138.6,123.2]):
dessen Frame schneidet die Nah-Feldecke weiterhin ab (K1 Befund 1). Die
fov-42-Spalte des Sweeps zeigt: vollständige Feldabdeckung wäre erst bei
D ≈ 147 m (Achse) bzw. 200 m (Diagonale, fog 1,0) möglich — fov 55/123 m ist
in der Nebel-Lage BETTER als die alte akzeptierte Übersicht (148,6 m).

**Diff-Check (Bitgleichkeit):** der Diff an main.ts berührt ausschließlich den
`overview`-Eintrag (+ Kommentar). Der Spiel-Pfad (`game`/`closeup`, Spieler-
Kamera) liest andere Einträge; `overview` wird nur über
`__lf3d.sight.setCamera("overview")` gesetzt (Beleg-/Probe-Pfad).
`npx tsc --noEmit` grün; `tests/render3d-billboard-fern` + `render3d-kamera-
zielbild` 22/22 grün.

**Nachher-Messung (`after-overview-1280.{png,json}`, `after-overview-960.*`):**
hardMin **+0,07** NDC (alle 8 Feldpunkte im Frustum, min px-Randabstand ≈ 25 px
bei 720p), bandIn 5/8, dist 123,2 m. `borderLeere: ok` — alle 8 Bildrand-
Strahlen treffen Boden (y=0/-6,5 Außenboden) bei ≤ 241,5 m < Far-Plane 300 und
innerhalb ±600 m Außenboden-Ausdehnung (worldfield VOID_FLOOR_EXTENT_M):
**geometrisch kann kein Hintergrundpixel sichtbar sein.**

**Void-Metric nur supporting:** `voidPct` 4,44 % @1280 vs. 0,70 % @960 — an
denselben NDC-Positionen misst 1280 srgb(11,16,26), 960 srgb(17,30,53). Echter
Hintergrund (ClearColor nightDeep durch Post) wäre auflösungsunabhängig
identisch; die dunklen Flächen sind die dunkel getönten Totwald-Silhouetten
(Backdrop-Quads, worldfield „Jenseits"), die bei der 960-Downskalierung mit den
helleren Nebellücken verschmelzen. Gleiches Lehrexperiment wie kulisse-Lane
K4 („das Metric kann Void nicht isolieren") — die 0-px-Abnahme bleibt
Geometrie-Test (borderLeere) + Sichtprüfung (K4).

## K3 — Test (#22542)

`tests/render3d-overview-framing.test.ts` (6 Tests, grün): pinnt eye [136,100,64],
target [78,0,64], fov 55; alle 4 Feldkanten als 8-Punkt-Ring im Frustum
(NDC-Margin ≥ 0,04); Kronen-/Klippenring drin; 0-px-Leere als Rechenprobe —
8 Bildrand-Strahlen treffen Boden y∈{0, −6,5} bei t < Far-Plane 300 und
innerhalb VOID_FLOOR_EXTENT_M ±600. Gegenprobe pinnt das Vorher-Versagen
(5/8 draußen mit den alten Werten) — unabhängig von main.ts nachgerechnet,
nicht tautologisch. test-auditor/reviewer: PASS (Sitz 2026-11-29).

## K4 — Nachher-Beleg + Abnahme (#22543)

**Belege:** `shots/abnahme/m11-overview-framing-{1280,960,kontaktbogen}.png`
(im git) + `~/games/.evidence/m11-render3d-main-overview-framing/after-overview-{1280,960}.{png,json}`.
Nachher (echter Frame, iGPU RPL-S, 0 JS-Fehler): hardMin **+0,07 NDC** (8/8
Feldpunkte drin, min ≈ 25 px Randabstand @720p), bandIn 5/8 (3 Nahband-Punkte
gewollt unter dem Frame, Barriere im Bild), borderLeere ok (8/8 Randstrahlen
Boden < 300 m) → geometrisch kann kein Hintergrundpixel sichtbar sein.

**Kontaktbogen:** 1280er + 960er vertikal gestapelt; art-director prüfte
framingleichheit (1280→960 runtergerechnet vs. 960er: nur ~4 % Pixel >30
Diff = animierte Gegner/Wasserfunkeln) und die Void-Zonen per Boost-Crop:
organische Blob-Struktur (Jenseits-Backdrop), keine flache ClearColor-Fläche.

**art-director: PASS** (Sitz 2026-11-29) — alle 4 Kriterien erfüllt:
(1) alle 4 Feldkanten im Bild (Klippenband links, Wasser/Ufer rechts,
Barriere+Pfosten unten, Nebelübergang oben), (2) 0 px echte Leere,
(3) Feld liest sich als geschlossene Welt, (4) keine Kamera-Verzerrung.
Hinweise (kein FAIL): Barrierenband unten grenzwertig dunkel; künftige
Void-Belege sollten die Maske mitspeichern (voidPct 4,44 % @1280 allein
wäre roter Flag).

**reviewer: PASS** (Sitz 2026-11-29) — main.ts-Diff ausschließlich overview-
Eintrag + Kommentar (Game-Pfad bitgleich, `git diff 189fb715..HEAD --
src/render3d/main.ts` = 1 Hunk); Probe liest CAM_SETUP aus main.ts und
schreibt nur nach ~/games/.evidence/; Test echt und grün (6/6); kein Scope-/
Secret-Verstoß; tsc rc=0. Soll-Befunde adressiert: **S1** Sweep-Best fov 65
nicht gewählt — Begründung (hfov ~97° Randstreckung vs. fog-Gewinn) in K1
nachgetragen; **S2** Probe-Skript entfestigt (REPO = process.cwd(), Port
über LF_PROBE_PORT konfigurierbar) + Nits N1 (Deklaration vor Nutzung)
und N3 (toter Code entfernt). Build rc=0.

**ABNAHME erfüllt:** Test grün (6/6) ✓ Probe belegt alle 4 Kanten im
Frustum + borderLeere (0 px Leere geometrisch) ✓ Shots im Beleg (git +
evidence) ✓ Spielverhalten außerhalb der Overview bitgleich (Diff-Check) ✓.
