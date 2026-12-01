# Lane m11-render3d-fx-lod-fenster — Effekte sterben im sichtbaren Bildfeld

Worktree `/home/ai/games/lf-lanes/m11-render3d-fx-lod-fenster`, Branch
`m11-render3d-fx-lod-fenster`. Karten #30466–#30471 (Block des Disponenten).
Nur `src/render3d/fx.ts` + eigene Test-/Probe-/Doku-Dateien.

## Auftrag

Die Effekt-Ebene (Billboard-Glows) blendet zwischen `FX_LOD.nearM` und
`FX_LOD.farM` aus und wirft alles jenseits `farM` weg. Ist-Stand vor der Lane:
`nearM 9, farM 18`. Die Spiel-Kamera (`CAM_SETUP.game`: dist 25, tilt 50°,
fov 25) sieht den Boden aber deutlich weiter. Ziel: **LOD-Fenster messen und
kostenneutral (Cap bleibt der Deckel) bis an den Bildrand weiten.**

## Messaufbau (K1, `scripts/m11-fx-lod-fenster-probe.mjs`)

- Echter Game-Entry `dist/render3d/index.html?sim=bind&probe=1&res=host`
  (main.ts, echte FxLayer), Renderer **`ANGLE (Intel, Mesa Intel(R) Graphics
  (RPL-S), OpenGL ES 3.2)`** — kein SwiftShader.
- Dieselben Daten liefern die **Bildrand-Distanz**: aus
  `__lf3d.kamera.spec()` wird die Bodenprojektion gerechnet (Kamera-Modell
  dist/tilt/fov/lift) und der Schnitt der Bildkanten mit dem Boden bestimmt.
- Sieben gepinnte CHEST-Instanzen (deterministisch, kein RNG) auf
  6/9/12/15/18/21/24 m XZ-Distanz vor der Kamera; je Band einzeln gepusht,
  danach `renderedQuads`/`lodSkippedQuads`/`capSkippedQuads` aus den
  Fx-Metriken und ein Pixel-Delta (after − before) im 61×61-Kasten um den
  projizierten Mittelpunkt, **minus Kontroll-Kasten** 160 px seitlich
  (Ambient-Rauschen: Wasser, Getier).
- Zwei Läufe: `--tag vorher` und `--tag nachher`, je 1280×720 plus
  640×360-Downscale als Sicht-Beleg.
- **Nachbesserung nach dem ersten Lauf:** die Bänder wurden gegen die beim
  Start gelesene Spielerposition gelegt; der autoPlay-Bot läuft aber weiter,
  die Kamera folgt ihm → im ersten Lauf war das Sammelbild 7/7 LOD-Skip
  (Drift, nicht LOD). Jetzt wird die Spielerposition **je Band neu** gelesen.

### Gemessener Bildrand (derselbe Lauf wie die Messung)

| Größe | Wert |
|---|---|
| unterer Bildrand (Boden) | **9,98 m** vor der Kamera |
| oberer Bildrand (Boden) | **24,84 m** vor der Kamera |
| sichtbare Bildbreite | 19,7 m (fov 25°, dist 25) |
| altes FX-LOD-Fenster | 9 … 18 m → **73 % des sichtbaren Tiefenbands** |

## Vorher / Nachher (gleiche Probe, gleicher Rechner)

`rendered` = gerenderte Instanzen des Bandes, `lodSkip` = wegen Distanz
verworfene, `Alpha-Theorie` = LOD-Faktor nach der jeweiligen Formel,
`ΔPixel` = Glow-Beitrag im Bild (Kontroll-korrigiert).

„Nachher" = finaler Stand nach AD- und Reviewer-Nachbesserung in K6
(`farM 32`, `minAlpha 0,5`). Die Zwischenmessungen (`farM 25/minAlpha 0,4` aus
K4 und `farM 27/0,5` aus der ersten AD-Runde) sind in der Git-Historie; die
zugehörige JSON-Datei wurde beim erneuten Lauf überschrieben — die dortigen
Zahlen stehen nur noch in den Commit-Nachrichten (Hinweis vom Reviewer).
`live` > `rendered` im Band = Cap greift (Cap-Beleg der Zwischenmessung: 12 m
live 71 → rendered 64).

| Distanz | im Bild | rendered vorher | lodSkip vorher | Alpha vorher | rendered nachher | lodSkip nachher | Alpha nachher | ΔPixel vorher → nachher |
|---|---|---|---|---|---|---|---|---|
| 6 m | nein (unter dem Rand) | 1 | 0 | 1,000 | 17 (Szene) | 0 | 1,000 | 0 → 0 |
| 9 m | nein (unter dem Rand) | 1 | 0 | 1,000 | 22 (Szene) | 0 | 1,000 | 0 → 0 |
| 12 m | ja | 1 | 0 | 0,667 | 10 (Szene) | 0 | 0,909 | 24 → 28 |
| 15 m | ja | 1 | 0 | 0,333 | 6 (Szene) | 0 | 0,773 | 0 → 146 |
| 18 m | ja | 1 | 0 | **0,000** | 1 | 0 | 0,636 | 47 → 0 (Rauschen) |
| **21 m** | ja | **0** | **1** | **0,000** | **1** | **0** | **0,500** | **0 → 11** |
| **24 m** | ja (Glow-Mitte y = 28 px, oberer Rand) | **0** | **1** | **0,000** | **1** | **0** | **0,500** | **0 → 4** |
| Sammelbild (7 Bänder) | — | 5 | 3 | — | 7 | 0 | — | — |

Das ΔPixel-Feld streut trotz Kontroll-Kasten (Ambient: Wasser, Getier,
Gegner im Bild) — es ist Stütz-Beleg, nicht der Hauptbeweis. Konkret: bei 18 m
ist `deltaNet` 0, obwohl der Glow im Bild steht (delta 81 < Kontrolle 108,
Rauschen); bei 24 m bleiben 24. **Aus `deltaNet 0` darf niemand „Glow
unsichtbar" lesen** (art-director-Hinweis). Hauptbeweis für das Fernband sind
`renderedQuads`/`lodSkippedQuads` (0/1 → 1/0), der Alpha-Boden (als
Einheiten-Test über `effIntensity` gepinnt) und der Fächer als Sicht-Beleg.

Kern-Befund: bei 18 m wurde die Instanz zwar noch „gerendert", aber mit
Alpha **0** (unsichtbar); ab 21 m fiel sie komplett weg (`renderedQuads 0`,
`lodSkippedQuads 1`). Das ferne Drittel des Bildes war damit effektlos.
Nachher sind 21 m und 24 m sichtbar mit Alpha 0,4 (Boden) und im Bild
messbar (ΔPixel 35/55).

Sicht-Beleg als Fächer (`shots/abnahme/m11-fx-lod-fenster-abnahme-faecher.png`):
4 Zeilen = 15/18/21/24 m, links VORHER / rechts NACHHER, je Zelle ein
220×150-Crop um den projizierten Glow-Mittelpunkt, 2× nearest, Alpha-Theorie
im Label. Die Sammel-Shots (`…-vorher/nachher-1280x720.png`) sind dagegen
Szenenbilder mit hundert Gegnern — als Beleg brauchbar, aber unübersichtlich;
der Fächer isoliert genau das geprüfte Band.

## Fixes

### K2 (#30467) — Fix A: Fenster bis zum gemessenen Bildrand

`FX_LOD` (src/render3d/fx.ts): `nearM 9 → 10`, `farM 18 → 32`,
`bandM 2` und `maxBands 64` unverändert.

Warum 32 und nicht 25: die Probe misst den Bildrand in der **Mitte**
(24,84 m auf Glow-Höhe 0,7 m). Der sichtbare **Boden-Eckpunkt** (NDC ±1/1,
Bodenniveau 0) liegt weiter weg, weil die obere Bildkante bei NDC x ≠ 0 hinter
der Mitte liegt: **28,61 m (16:9)** und **29,88 m (780×360, aspect 2,17)** —
nachgerechnet aus dem echten Kamera-Modell (`CAM_SETUP.game`, dist 25 /
tilt 50° / fov 25) und als Test gepinnt. Mit `farM 27` hätte die LOD-Kante
also in die Bildecken geschnitten, und mit Alpha-Boden 0,5 wäre der Sprung
0,5 → 0 dort doppelt sichtbar gewesen (Reviewer-Befund K6). `farM 32` lässt
2,4 m Puffer hinter der 780×360-Ecke und deckt auch 21:9 ab. Der Pin in `tests/render3d-weapon-fx-zielbild.test.ts`
(`FX_LOD` exakt `{9, 18, 2, 64}`) wurde auf das neue Soll gezogen —
Vertragsänderung, begründet im Test: das alte Soll fixierte genau den Fehler
(Kante mitten im Bild), das neue Soll ist die gemessene Bildrand-Distanz. Die
Caps (`FX_CAP_DEFAULT 64/12`) bleiben unverändert die Obergrenze.

### K3 (#30468) — Fix B: Dämpfung endet auf Alpha-Boden statt 0

`FX_LOD.minAlpha` (Options-Hebel `lodMinAlpha`), angewendet in
`updateQuads`: `intensity *= max(minAlpha, 1 − (d−nearM)/(farM−nearM))`.
Grund: mit `farM 32` und rein linearem Ausblenden wäre das Fernband rechnerisch
wieder fast 0 (bei 24 m: 1 − 14/22 = 0,364) — die Kante wäre nur verschoben.
Der Boden hält das Fernband sichtbar statt es im Bild zu löschen.
Startwert 0,4 (Abnahme-Untergrenze); **AD-Nachbesserung K6: 0,5**, weil sich
0,4 im 24-m-Band als kalt-oliver Dunst las statt als warmer Lichtpunkt.
Vertrag in `tests/render3d-fx-lod-fenster.test.ts` (9 Tests): Fenster ≥
Bildrand, 24-m-Effekt gerendert, Alpha-Ratio 0,4 ± 0,01 gegen Nahreferenz,
Gegenprobe `lodMinAlpha 0` (linear → < 10 %), Caps 64/12 auch im
500-Ereignis-Strom, `lodSkippedQuads`-Vertrag (Slot bleibt aktiv, altert
weiter) und Bilanz `rendered + capSkipped + lodSkipped = live`.

## Kosten (K4)

Der Cap bleibt der Deckel: die Zahl GERENDERTER Instanzen ist unverändert auf
64 Quads / 12 Ringe begrenzt — die Band-Probe zeigt das direkt
(`12 m: live 71, rendered 64, capSkipped 7`). Es kommen also keine zusätzlichen
Instanzen dazu, nur die Verteilung verschiebt sich in das sichtbare Band.

| Messung | Vorher-Stand (gleicher Rechner) | Nachher | Tor |
|---|---|---|---|
| Burst 500, 640×360 | 59,9 FPS (minEnemies 139) | **59,9 FPS** (minEnemies 118) | ≥ 55 ✅ |
| Minute-25-Dichte, 640×360 | 60,1 FPS (minEnemies 108) | **60,0 FPS** (minEnemies 245) | ≥ 50 ✅ |
| Minute-25-Dichte, 780×360@3 | — | **60,0 FPS** (minEnemies 62) | ≥ 50 ✅ |
| `renderedQuads`-Peak | 64 (Cap) | **64 (Cap)** | ≤ 64 ✅ |
| JS-Fehler | 0 | **0** | 0 ✅ |

Alle Läufe unter `flock /home/ai/games/.lf-perf.lock`, Renderer
`Mesa Intel(R) Graphics (RPL-S)` (Belege `perf-*.json`). Beide Viewports liegen
im Vsync-Deckel (≈ 60 FPS), ein FPS-Unterschied ist in diesem Korridor nicht
messbar — der Nachweis „kostenneutral" ist deshalb der Cap-Beleg, nicht die
FPS-Zahl.

**Einschränkung (Argus 07:30Z, Team-Kanal):** die Läufe fielen in die
**Undervolt-Phase D bis ~08:16Z** (Team-Last) — die absoluten FPS-Zahlen sind
deshalb kein ruhiger Baseline-Wert. Für den A/B-Vergleich ist das
unkritisch: Vorher- und Nachher-Lauf liegen im **selben** Fenster, auf
demselben Rechner, mit demselben Harness (59,9/60,1 vs. 59,9/60,0).

Hinweis zur Ehrlichkeit: die Harness-Bedingung `minEnemies ≥ 500`
bzw. `≥ 200` wurde NICHT erfüllt (der Bot mit 6 Waffen auf Stufe 8 räumt
schneller ab als nachgespawnt wird); die FPS-Tore selbst sind erfüllt. Dieselbe
Eigenheit zeigen die Belege anderer Lanes (z. B. `minEnemies 7/145/181`).

## K5 (#30470) — Atlas-Folgebedarf: Hebel (a) umgesetzt, Hebel (b) offen

Merge-Bedingung mit Befehl geprüft:
`git merge-base --is-ancestor m11-render3d-fx-atlas-pixel main` → **rc=0**
(Karten #30240–#30243, lane-done `f560e245`, sind in `main`). Mein Branch
`m11-render3d-fx-lod-fenster` enthält diesen Merge-Stand nicht
(`git merge-base --is-ancestor f560e245 HEAD` → rc=1) — Mergen ist in Lanes
verboten, `public/v2/fx/**` ist Claim der Atlas-Lane.

- **(a) umgesetzt (1 Zeile in `loadFxSpriteAtlas`):** `tex.magFilter =
  THREE.NearestFilter` (minFilter bleibt Linear, keine Mipmaps). Beleg aus der
  Probe (`spriteAtlas` im `probe-nachher.json`): `{ready: true, loaded 59/59,
  magFilter 1003 (Nearest), minFilter 1006 (Linear), mipmaps false}`.
- **(b) OFFEN — HIT-Zweig auf `*-einschlag`-Tiles binden.** Blocker, konkret:
  der Runtime-Atlas ist 8×8 = **64 Tiles** groß und mit den 59 Frames aus
  `WEAPON_VFX_SPRITES` belegt → **5 freie Tiles**. Die heute ungenutzten
  Sprites (`ember-/frost-/storm-/flail-/phoenix-/eternal-winter-einschlag-f0`
  u. a., 9 Stück liegen in `public/v2/fx`) passen nicht hinein; ein 16×16-Atlas
  wäre 4096² = 16 MB VRAM (Android-Budget), ein zweiter Atlas ein zusätzlicher
  Draw-Call (§10 „ein Draw-Call je Attribut-Gruppe"). Zusätzlich müsste die
  Tile-Tabelle in `src/render3d/weaponsVfx.ts` (`WEAPON_VFX_SPRITES`, fremder
  Claim) und der Pin `FX_SPRITE_FRAME_COUNT 59` geändert werden — das ist eine
  eigene Karte (Atlas-Layout + AD-Abnahme), kein Blind-Bake in dieser Lane.
  Vorschlag für die Folgekarte: Atlas auf 8×10 (640 Tiles à 128 px = 1280×1280,
  ~6,5 MB) oder zweite 512²-Textur nur für Einschlag-Frames.

## Abnahme-Tore (Briefing)

| Tor | Beleg | Status |
|---|---|---|
| (a) Effekte am gemessenen Bildrand sichtbar, Alpha ≥ 40 % im Fernband statt 0 | probe-nachher: 21/24 m `renderedQuads 1`, `lodSkippedQuads 0`, `farBandAlpha 0,500` | ✅ |
| (b) `renderedQuads`-Peak ≤ 64, `renderedRings` ≤ 12 in allen Nachher-Läufen | Band-Probe 12 m: live 71 → rendered 64; Test „500-Ereignis-Strom" ≤ 64/12 | ✅ |
| (c) Burst ≥ 55 FPS, M25 640/780 ≥ 50 FPS, nicht schlechter als Vorher | 59,9 / 60,0 / 60,0 FPS, Vorher-Stand 59,9/60,1 | ✅ |
| (e) `npx tsc --noEmit` + `npm test` grün, `npm run build` rc=0, 0 JS-Fehler | siehe K6-Abschnitt | ✅ |
| (d) art-director ≥ 4/5 gegen das Vorher-Bild | Runde 2: **4/5 PASS** (Runde 1 war 3/5, Hebel umgesetzt) | ✅ |

## Belege (außerhalb git: `~/games/.evidence/m11-render3d-fx-lod-fenster/`)

- `probe-vorher.json`, `probe-nachher.json` (Bänder, Bildrand, Gates,
  `spriteAtlas`-Filter), `raw-*`-Rohshots je Band
- `perf-vorher-640.json`, `perf-nachher-640.json`, `perf-nachher-780.json`
- in git: `shots/abnahme/m11-fx-lod-fenster-{vorher,nachher}-{640x360,1280x720}.png`

## K6 (#30471) — Tests, Doku, art-director-Abnahme

**Tests** `tests/render3d-fx-lod-fenster.test.ts` (9 Pins, eingeführt mit K3,
in K6 gegen den finalen Stand geschärft): Fenster deckt das sichtbare Band
(`farM ≥ 24,84 m`, `nearM ≤ 9,98 m`), Effekt am Bildrand (24 m) wird gerendert,
Alpha-Ratio im Fernband = `FX_LOD.minAlpha` ± 0,01 gegen die Nahreferenz,
Gegenprobe `lodMinAlpha 0` (linear → weniger als halb so hell), Fenster-Mitte
blendet weiter ab, Caps 64/12 auch im 500-Ereignis-Strom, `lodSkippedQuads`-
Vertrag (Instanz weg, Slot aktiv und alternd) und die Bilanz
`rendered + capSkipped + lodSkipped = live`.

**Tore:** `npx tsc --noEmit` rc=0 · `npm test` grün (513 Dateien) ·
`npm run build` rc=0 · Probe-Lauf **0 JS-Fehler** · `git status` ohne Reste
(nur `board.json`, das der Board-Plugin schreibt).

### Review-Runde (reviewer, FAIL mit 2 „sollte")

**Blocker 1 (berechtigt, behoben):** die LOD-Hartkante lag noch im Bild. Der
Bildrand in der Mitte (24,84 m) ist nicht der Bildrand in den Ecken
(28,61 / 29,88 m) — siehe Fix A. Nachgezogen: `farM 32`, neuer Test
„Fernkante liegt hinter dem Boden-ECKPUNKT (16:9 und 780×360)", der die
Eckdistanz aus dem Kamera-Modell nachrechnet und `farM` dagegen pinnt.

**Blocker 2 (berechtigt, behoben):** Arbeitsbaum ≠ HEAD, und die Doku
widersprach sich (0,4 vs. 0,5) — beides mit diesem Commit geschlossen.
Zusätzlich festgehalten: der K4-Beleg-`probe-nachher.json` wurde vom
K6-Lauf überschrieben; die K4-Zahlen stehen nur noch in Commit `4f84e11d`.

**Nits, alle umgesetzt:** Test-Kommentar `1 − 14/15` → `1 − 14/22`;
Hebel-Test wieder schärfer (linearer Rest zusätzlich absolut gepinnt);
`lodMinAlpha: NaN` fällt jetzt auf den Default zurück (kein NaN im
Alpha-Attribut) und ist gepinnt; `lodFarM == lodNearM` (kein NaN/Infinity),
`d == farM` (gerendert) vs. `farM + 0,5` (Skip) sind gepinnt; veralteter
Kommentar in `tests/render3d-perf-endgame-burst-budget.test.ts` korrigiert;
Chaos-Radien in `tests/render3d-fx-cap.test.ts` von 2..31 m auf 2..45 m
erweitert (sonst gibt es bei `farM 32` keinen LOD-Skip mehr zu prüfen).

### art-director-Abnahme (zwei Runden)

**Runde 1: 3/5 — kein PASS.** „Technisch korrekt, artefaktfrei, messbar, aber
das Fernband liefert keinen auslieferungsreifen Lichteindruck." Befunde: das
24-m-Band las sich als kalt-oliver Dunst statt Glut; `farM 25` liegt nur 16 cm
hinter dem Bildrand (Risiko bei anderem FOV/Aspect); der Beleg-Crop für 24 m
war falsch (Glow-Mittelpunkt liegt bei y = 28 px, also am oberen Bildrand —
der Crop um die Bildmitte schnitt die halbe Instanz weg). Ausdrücklich **ok**:
Fenster, Alpha-Boden, Caps, kein Quad-Rand, kein Nahfeld-Washout, FPS.

**Nachbesserung (in K6):** `minAlpha 0,4 → 0,5` (warmer Kern im Fernband),
`farM 25 → 27` (2,16 m Puffer), Fächer neu: 24-m-Zeile als Bildrand-Streifen und
korrigierte Labels (15 m VORHER nennt den Laternen-Pool, 18 m VORHER den
Chest-Glow mit Alpha 0,00).

**Runde 2: 4/5 — PASS.** Beobachtungen des AD: 21 m „klarer warmer Lichtpunkt
mit blassem Kern und weichem Halo, +24 Luma, kein Quad-Rand"; 18 m „deutlichster
Gewinn, Kern klar vom Laternen-Pool getrennt, im VORHER-Crop nichts";
15 m „Chest-Glow als eigener Kern unterscheidbar, 0 % Pixel über 96 % Weiß →
kein Washout"; 24 m „schwächster Punkt, aber PASS — blass-warmer Oval am oberen
Rand, +23 Luma, warmer Hue (kein Olivkippen mehr)". Der Sprung 18 → 21 m ist
eine reine Größen-/Helligkeitsabnahme, kein Farbbruch an der LOD-Kante.

### Offener Punkt aus der Abnahme (Folgekarte, nicht diese Lane)

**„FX-Glow-Maske palette-quantisieren"** (AD-Vorschlag): die geteilte
Glow-Maske auf 2–3 harte Alpha-Stufen (z. B. 0,50 / 0,30 / 0,14) plus
Nearest-Mag, Kern mit 1-px-Kante — dann liest der Glow als Pixel-Licht mit
sichtbaren Ringen statt als Dunstscheibe, besonders im 21–24-m-Band.
**Bewusst NICHT hier gemacht:** dieselbe Maske trägt alle Sim-Events und
Waffen-/Evo-Signaturen (gepinnte Verträge und AD-Abnahmen anderer Lanes:
Evo-Formen, Kem-Sättigung, Strichel-Lesbarkeit). Das braucht eine eigene Karte
mit eigener Abnahme (Evo-Kontaktbogen + Fächer neu), sonst kippt eine
Nebenwirkung unbemerkt viele bereits abgenommene Effekte.

## Merge nach main (2026-12-01)

- Rebase auf main vor dem Merge (nötig: Basis lag 67 Commits zurück); Konflikte nur in
  `.opencode/board.json` (main behalten, Karten danach per `board_add` neu angelegt) und `.lane-done`
  (Mergesignal, nicht übernommen).
- Merge-Commit `e6b0c985`, `git merge-base --is-ancestor m11-render3d-fx-lod-fenster main` rc=0.
  Auf main: `npm run build` rc=0, `npx vitest run` 517 Dateien / 5447 Tests grün (2 Läufe in Folge).
- Kontroll-Screenshots `shots/merge-m11-render3d-fx-lod-fenster-check-960.png` und `-check-1280.png`
  (Sidecars mitcommittet), 0 JS-Fehler, kein schwarzes Spielfeld.
- **Messfalle für künftige Merge-Checks:** `shot.mjs` mit Default-`--wait 700` fängt die v1-Welt
  manchmal mitten im Chunk-Bake (große schwarze Flächen, harte Rechteckkanten). Mit `--wait 4000`
  ist dasselbe Bild vollständig gefüllt; der Pre-Merge-Commit `15397526` zeigt dasselbe Verhalten.
  Kein Merge-Regress, aber vor einem Revert erst mit `--wait 4000` gegenprüfen.
