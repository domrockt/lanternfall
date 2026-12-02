# Lane m11-render3d-lichtung-kern-wear

AD-Hebel 1 aus der blocked Lane `m11-worldgen-detail-lichtungsdichte` (Karte
#36658, Tip `fe97a73c6` nicht in main): **Lichtungskern entsättigen und mit
Wear brechen** — der Kern las als gemalte orange Platte (AD 2,0/5 FAIL).

Dateien (Disponent): `src/render3d/worldfield.ts`,
`tests/m11-lichtung-kern-wear.test.ts`, `scripts/m11-lichtung-kern-probe.mjs`,
diese Doku, `shots/abnahme/m11-lichtung-kern-*`, `.lane-done`.
Nicht angefasst: `assets/world/detail-set.ts` (Hebel 2, Decal-r2) und
`src/render3d/grass.ts` (Hebel 3, fremde Lane).

## K0 — Baseline (main, vor Produkt-Edit)

Probe `scripts/m11-lichtung-kern-probe.mjs` (neu, deterministisch):
echter 3D-Entry `render3d/index.html?res=host&mock=1`, Welt-Seed 1234, LUT
Default **aus**, **kein `?sim`** (Mock-Quelle). Pose = Anker-Lichtung (64,64),
Kamera `CAM_SETUP.game`, 90 Frames eingeschwungen, 0 JS-Fehler.
Kern = projizierte Lichtungsfläche `x 0.33–0.67, y 0.24–0.56`; Referenz =
umgebendes Bodenband `x 0.04–0.19` bzw. `0.81–0.96, y 0.45–0.86`. Luma-Filter
0,02–0,60 (Held/Glow/HUD raus), HSV-Sättigung `(max−min)/max`.

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig.

| Viewport | Kern S Mittel | Kern S P95 | Kern Luma | Kern-Stufen | Band S | Band Luma | Luma Kern/Band |
|---|---|---|---|---|---|---|---|
| 640×360 | **44,9 %** | 68,8 % | **18,6 %** | 8 | 35,6 % | 11,2 % | **1,661** |
| 1280×720 | **45,1 %** | 69,0 % | **18,7 %** | 8 | 35,3 % | 10,8 % | **1,731** |

Draw (640 und 1280): **34 Calls / 422 130 Triangles / 31 Geometries / 45 Texturen**
(die Mock-Szene streut mit den sichtbaren Gegnern: ein anderer Lauf hatte
33 Calls bei 392 628 Triangles — Draw folgt der Triangle-Zahl, nicht dem Shader).
Beleg: `~/games/.evidence/m11-render3d-lichtung-kern-wear/lichtung-kern-before.json`
+ `m11-lichtung-kern-before-{640x360,1280x720}.png`.

**Befund, der den AD-Hebel präzisiert:** Der Splat-Zweig allein ist im
Spielbild unsichtbar. Der Moor-Nahband-Shader ersetzt bis `MOOR_NEAR_M = 36 m`
die Splat-Albedo vollständig durch das Torf-Tonziel
(`worldfield.ts:1183–1192`: `lumaK = mix(lumaSrc/lumaTgt, 1.0, moorW)` →
bei `moorW = 1` ist `lumaOut = lumaTgt`). Belegt: erster Fix-Versuch nur in
`splatWeights` änderte die Kernpixel **nicht** (640: 39,2 %/17,4 % vs. vorher
39,5 %/17,4 %). Deshalb trägt derselbe Wear-Hebel zusätzlich im Nahband
(`vClearCore`, s. Review-Fix), sonst bliebe der Fix im ausgelieferten Bild
wirkungslos.

## K1 — Fix (`src/render3d/worldfield.ts`)

Zwei Zweige, ein Wear-Feld:

1. **`splatWeights` `clearingW`-Zweig** (`worldfield.ts:156–201`): vier
   Wear-Stufen ersetzen im Kern den reinen Matsch (PAL 14) durch
   Silt/Stein/Wurzeln; die Gewichts-Summe ist der Abdunkel-Faktor
   (`CLEARING_WEAR`, Summen 0,46/0,56/0,66/0,72). Außerhalb `clearingW = 0`
   bitgleich (Summe 1). Wirkt im Fern-/Übergangspfad (36–88 m), wo der
   Nahband-Ton ausläuft.
2. **Nahband-Kern** (`worldfield.ts` Wear-Block + Desat vor `gl_FragColor`):
   dieselben vier Luma-Gains `CLEARING_WEAR_GAIN = [0,47 / 0,60 / 0,70 / 0,80]`
   (Mittel 0,6425) auf einen hash-basierten Zwei-Skalen-Noise
   (`CLEARING_WEAR_SHADER`: 0,28/m + 0,87/m, 4 Stufen quantisiert) und 48 %
   Entsättigung der fertig belichteten Bodenfarbe (`CLEARING_DESAT`,
   Luma-erhaltend). Nur `vClearCore > 0`, mit `moorW` gefadet — keine
   Doppel-Abdunkelung mit Zweig 1 an den Enden, außerhalb bitgleich.

**Review-Fix (Reviewer FAIL, kritisch):** `vClear` ist `max(Lichtung, Pfad)`
(`clearing.ts:265`) — der erste Stand dunkelte damit auch den Matschpfad
außerhalb der Lichtungen ab/entsättigte ihn. Fix: neues Vertex-Attribut
`aClearCore` (reiner Lichtungsanteil, `1 - smoothstep(-0.2,1.2,
clearingDistance)`, `worldfield.ts` buildTerrainGeometry) → `vClearCore` im
Fragment; `splatWeights` bekommt denselben reinen Wert. Pfadmaterial außerhalb
der Lichtung ist wieder bitgleich, der Pfad IN der Lichtung bleibt getretener
Boden (gewollt). Kein Draw-Call (nur ein Attribut). Test pinnt einen echten
`pathWeight > 0.9`-Punkt außerhalb der Lichtung.

Determinismus: reine `hashR`/`floorNoise`/`vnoise`, kein `Math.random`.
Keine neue Geometrie/Textur/Sampler, keine Kollisions-/Gameplay-Änderung,
keine Gate-/Schwellen-Abschwächung.

## K1-Nachher (gleiche Probe, gleiche Pfade/Flags)

| Viewport | Kern S | Δ vs K0 | Kern Luma | Δ Luma vs Band | Kern-Stufen | Band Luma | Draw |
|---|---|---|---|---|---|---|---|
| 640×360 | **29,5 %** | **−34,3 %** | 10,3 % | **−8,8 %** (0,912) | 6 | 11,3 % | 34 (422 130 Tri) |
| 1280×720 | **29,5 %** | **−34,6 %** | 10,3 % | **−4,6 %** (0,954) | 6 | 10,8 % | 34 (422 130 Tri) |

Gate-Erfüllung (finale Messung nach Review-Fix): Kern-Sättigung ≥ 30 % unter K0
(−34,3 / −34,6 %) ✓; Luma im ±10-%-Band (−8,8 / −4,6 %) ✓; ≥ 3 Luma-Stufen
(6) ✓; Draw-Calls **34 = 34 bei identischer Szene** (before und after, je
422 130 Triangles, 31 Geometries, 45 Texturen) ✓. Ein früherer 640-Lauf hatte
33 Calls bei 392 628 Tri (andere Mock-Gegner sichtbar) — Draw folgt der
Triangle-Zahl, nicht dem Shader; der Test pinnt 6 Boden-Sampler und kein neues
Textur-Objekt.
Belege: `~/games/.evidence/m11-render3d-lichtung-kern-wear/lichtung-kern-after.json`,
`m11-lichtung-kern-after-{640x360,1280x720}.png`.

## K2 — Pin-Test / Verifikation

`tests/m11-lichtung-kern-wear.test.ts` (9 Tests): Determinismus bitgleich
inkl. **Golden-Pin** der Splat-Gewichte am Anker (0.1584/0.3036/0/0/0.066/0.132),
Kern-Summe < 1 + Silt/Stein/Wurzeln > 0, ≥ 3 Wear-Stufen über die Fläche,
echter Pfadpunkt (`pathWeight > 0,9`, `clearingDistance > 2 m`) bleibt
bitgleich (Summe 1), Blend `0 < k < 1` monoton zwischen Grundstand und Wear,
Luma-Korridor ±10 % (gemessene Ratios 0,912/0,954), Sättigungs-Korridor
≥ 30 % unter K0 (gemessen 29,5/44,9), Draw-Vertrag (genau 6 Boden-Sampler,
**injizierte** Gains 0,47/0,60/0,70/0,80, Noise 0,28/0,62/0,87/13,7/0,38 und
`kernW * 0.48` im gebauten Shader-String — nicht nur im Kommentar), Wear nur
über `vClearCore`, Splat-Sättigungsmodell gegen PAL 14.

Verifikation: `npx vitest run tests/m11-lichtung-kern-wear.test.ts` → 9/9 pass;
`npm test` → 604 Dateien, **6546 passed | 1 skipped (6547)**, 0 fail;
`npx tsc --noEmit` rc=0; `npm run build` rc=0. Probe-Läufe je Label einmal mit
`timeout 300`, Logs `~/tmp/m11-lichtung-kern-probe-afterd.log` (vor) und
`…-aftere.log` (final).

## K3 — AD-Abnahme (LIVE-Vollbild)

LIVE-Shots (echte Sim, **LUT Default aus**, Entry
`render3d/index.html?res=host&sim=bind`, Pose = Anker-Lichtung 64,64,
Kamera `game`, 120 Frames):

| Shot | md5 | Kern S | Kern Luma | Kern-Stufen | warm-Anteil Kern | Band Luma (links) |
|---|---|---|---|---|---|---|
| after 640 | `30a73e0b453bad680c5e3cc976dee742` | 35,2 % | 16,6 % | 8 | 53,0 % | 9,6 % |
| after 1280 | `1241ea44762515e1ea0ac3839fdcb763` | 35,0 % | 16,6 % | 8 | 53,3 % | 9,4 % |
| before 640 | `3b0dd838c8fcf55f4e6eee4829741bfc` | 44,0 % | 17,8 % | 7 | 70,0 % | 9,2 % |
| before 1280 | `375cc07d951db1d9591571b9f66efcae` | 40,1 % | 17,5 % | 5 | 58,7 % | 9,5 % |

Live-Zahlen sind deskriptiv (animierte Sim: Held/Gegner/Laternenphase streuen
zwischen Läufen um bis zu ~1,3 pp Sättigung und ~10 pp warm-Anteil — zwei
Läufe desselben Codes ergaben 36,3/63,8 % bzw. 35,2/53,0 %); die Gate-Zahlen
sind das deterministische Mock-Paar oben. Vorher-JSON der committeten Shots:
`live-shots-before.json` (Nachanalyse der committeten PNGs, gleiche Fenster/
Funktionen), Nachher-JSON `live-shots-after.json` (md5 = committete Dateien).

Der LIVE-`warm`-Anteil enthält Laternenpfahl, Held und Gegner im Kernfenster —
kein reiner Bodenwert; die belastbare Materialzahl ist das deterministische
Mock-Paar oben (Kern S −34 %, Ratio 0,912/0,954, 6 Stufen, Draw 34 = 34).
A/B-Beleg: `~/games/.evidence/m11-render3d-lichtung-kern-wear/vergleich-live-before-after-640.png`
(links VORHER orange Platte, rechts NACHHER graubrauner abgetretener Boden mit
sichtbaren Wear-Flecken), Mock-Paar `vergleich-mock-before-after-640.png`.

AD-Urteil **Gutachter A (unabhängige Session, PASS): 4,0/5** — Tor ≥ 4,0
erreicht. Eigene Gegenmessung im LIVE-640-Kernfenster rechts (x390–470/y140–200,
ohne Laterne): vorher S 39,9 %/L 16,9 % → nachher **S 20,8 %/L 10,8 %**
(−48 % S, −36 % L); Live-md5 bestätigt. Review-Fix bestätigt: **Note bleibt
4,0/5** auf den finalen Shots (`30a73e…`/`1241ea…`) — Pfad außerhalb der
Lichtung tritt wieder heller aus, Kern unverändert. Befund: „gemalte orange
Platte" weg,
3–4 gezackte Wear-Flecken sichtbar, kein Dither. Nicht blockierende
4,5+-Wünsche: Lichtungsrand noch zu glatte Ellipse/konzentrische Bogenbänder,
1,15-m-Korn im Nahband etwas schwach. Kommentar-Drift 42 %/48 % behoben.

AD-Urteil **Gutachter B (unabhängige Session, PASS): 4,0/5** — Tor knapp
erreicht. Eigene Gegenmessung Mock 640/1280: S 29,7/29,8 % (vorher 44,9/45,2),
Luma 12,9/13,0 % (vorher 20,2/20,3); LIVE S 36,1/37,1 %; Live-md5 bestätigt.
Review-Fix bestätigt: **Note bleibt 4,0/5** auf den neuen Shots. Befund: Kern
liest als Erd-/Trampelboden, nicht als orange Platte; Wear noch grob/weich
(zwei Oktaven, konzentrischer heller Ring), Rand weiter glatte Ellipse.
Nicht blockierend.

**AD-Gesamt: PASS 4,0/5 (beide unabhängigen Gutachten).** Nicht blockierende
4,5+-Wünsche (beide Gutachter): Lichtungsrand ausfransen (Moos/Gras-Kerben,
Dither statt hellem Bogen), dritte hochfrequente Wear-Oktave (~0,2–0,4 m) für
Trittkorn, hellen Ring um den Helden brechen.

**Nebenbefund B (eigene Karte, nicht diese Lane):** flache einfarbig orange
Kastenfläche unten mittig (LIVE 640 x≈0,40–0,47/y≈0,84–0,90) — separate
„orange Platte", kein Lichtungsboden → #36991 (backlog).

## Reviewer-Durchgang — Antworten (PASS nach Fix)

Reviewer-Befund war **FAIL**; Abarbeitung:

- **K1 (kritisch) Pfad wurde mit abgedunkelt → FIX.** `vClear` ist
  `max(Lichtung, Pfad)` (`clearing.ts:265`). Neu: Attribut `aClearCore` =
  `1 - smoothstep(-0.2, 1.2, clearingDistance)` (nur Lichtung), im Fragment
  `vClearCore`, an `splatWeights` derselbe reine Wert. Test sucht deterministisch
  einen echten Pfadkern (`pathWeight > 0,9`, `clearingDistance > 2 m`) und pinnt
  Summe 1/reinen Matsch; Pfad IN der Lichtung bleibt Wear (gewollt). Nachweis:
  9/9 Tests, Probelauf unverändert im Korridor, neue LIVE-Shots.
- **S1 Doku-Zahlen → korrigiert.** K0-Draw ist 34 Calls/422 130 Tri (nicht 33);
  „33 = 33" ersetzt durch **34 = 34 bei identischer Szene** (before/after 1280
  je 422 130 Tri); die 33/392 628-Zahl ist als Szenen-Streuung benannt.
- **S2 `before-live-640` ohne JSON-Quelle → nachgezogen.**
  `live-shots-before.json` (Nachanalyse der committeten PNGs, gleiche Fenster/
  Luma-Filter/Funktionen: 640 S 44,0/L 17,8/7 Stufen).
- **S3 Test zu schwach → gepinnt.** Golden-Pin der Splat-Gewichte; Pins auf die
  **injizierten** Werte im gebauten `TERRAIN_FRAG_SRC` (Gains 0,47/0,60/0,70/0,80;
  Noise 0,28/0,62/0,87/13,7/0,38; `kernW * 0.48`); Partial-k-Blend-Test
  (`0 < k < 1` exakt zwischen Grundstand und Wear); Luma-/Sättigungs-Korridor
  gegen die **gemessenen** K0/K1-Werte (0,912/0,954 bzw. 29,5/44,9).
- **S4 Prozess (mehrere Karten je Commit) → eingeräumt.** `01ba602e6`
  (Lane-Setup, 5 Karten), `8e91960b1`/`2155b7ae6` (Board-Moves mehrerer Karten)
  verletzen die Regel. Rückwirkend nicht reparierbar; ab hier **ein Commit =
  eine Karte** (dieser Abschluss-Commit nennt nur #36990).

Nits (bewusst offen, dokumentiert statt still):

- **N1** Probe-Header nennt `x 0.30..0.70, y 0.40..0.88`, Code nutzt
  `[0.33,0.24,0.67,0.56]` — die Probe war nach 3 Edits vom Supervisor
  **read-only eingefroren** (`-r--r--r--`); Code ist maßgeblich, Header-Drift
  hier festgehalten statt die Sperre zu umgehen.
- **N2** GLSL-Noise und CPU-`floorNoise` sind verschiedene Funktionen/Salts
  (verschiedene Domänen: Fragment-Welt-Noise vs. Vertex-Splat). Gemeinsame
  Konstanten gibt es jetzt für den Shader (`CLEARING_WEAR_SHADER`, Test-Pin);
  der CPU-„≥ 3 Stufen"-Test deckt bewusst nur das Splat-Modell, das sichtbare
  Muster belegen Probe (6 Luma-Stufen) und Shots.
- **N3** Der Splat-Zweig (Summe < 1) ist nur bei `moorW = 0` (Übersicht/Fernweg)
  sichtbar; dafür gibt es keinen AD-Shot. Ausgelieferter Spiel-Kameraboden ist
  das Nahband (Gain-Zweig) — dort liegt der AD-Beleg.
- **N4** Das Entsättigungs-Grau (~#24201a) ist keine PAL-Farbe — konsistent mit
  dem v2-Continuous-Shading (Bestand, nicht diese Lane).
- **N5** erledigt durch Golden-Pin (s. S3).
- **N6** „keine Doppel-Abdunkelung" gilt exakt an den Enden `moorW = 0/1`;
  dazwischen wirken Splat-Summe und Gain gemeinsam. Im Spiel nicht erreichbar
  (Kern < 36 m, dort `moorW = 1`).

## K4 — Doku / Abschluss

Gates (alle mit Beleg):

| Gate | Soll | Ist | Beleg |
|---|---|---|---|
| Kern-Sättigung | ≥ 30 % unter K0 | **−34,3 % / −34,6 %** | `lichtung-kern-{before,after}.json` |
| Kern-Luma vs Band | ±10 % | **0,912 / 0,954** | dito |
| Luma-Stufen | ≥ 3 | **6** | dito |
| Determinismus | bitgleich | reine Funktion bitgleich (Golden-Pin im Test); Shader ohne Zeit/Zufall. Mock-**Bild** streut ±0,3 pp S aus der animierten Szene (2 Läufe: 29,8/29,4 → 29,5/29,5) — Gatter haben ≥ 4 pp Reserve | Test, `afterd/e.log` |
| Draw-Calls | ±0 | **34 = 34** (gleiche Szene/422 130 Tri; Geometries 31, Texturen 45) | `before/after.json` |
| Suite / tsc / build | grün | 6546 pass, rc=0, rc=0 | `npm test`, `tsc`, `build` |
| AD | ≥ 4,0/5 | **4,0/5 (A) + 4,0/5 (B)** | zwei unabhängige Sessions |

Shots (Tracked, `shots/abnahme/`):
`m11-lichtung-kern-after-live-640x360.png` (`30a73e0b453bad680c5e3cc976dee742`),
`…-after-live-1280x720.png` (`1241ea44762515e1ea0ac3839fdcb763`),
`…-before-live-640x360.png` (`3b0dd838c8fcf55f4e6eee4829741bfc`),
`…-before-live-1280x720.png` (`375cc07d951db1d9591571b9f66efcae`).

Render-Pfade: Gate-Zahlen = kontrolliert `render3d/index.html?res=host&mock=1`
(LUT Default aus, kein `?sim`, Seed 1234); AD = LIVE
`render3d/index.html?res=host&sim=bind` (LUT Default aus). Der ausgelieferte
Default-Pfad ist `?sim=bind` — die LIVE-Shots zeigen ihn.

Offene Punkte (nicht blockierend, aus AD 4,5+-Wünschen): Lichtungsrand
ausfransen (Moos/Gras-Kerben, Dither statt hellem Bogen), dritte
hochfrequente Wear-Oktave (~0,2–0,4 m) für Trittkorn, hellen Ring um den
Helden brechen. Nebenbefund „orange Kastenfläche unten mittig" → #36991.

Vor dem Commit geprüft: `git status --short` clean (bis auf Board/Doku),
keine `zz/`/`.tmp/`-Reste, Evidence nur unter
`~/games/.evidence/m11-render3d-lichtung-kern-wear/`.

## Status

**PASS.** K0–K4 abgeschlossen: Kern entsättigt/gebrochen (S −34,3/−34,6 %,
Ratio 0,912/0,954 im ±10-%-Band, 6 Luma-Stufen), Pfad außerhalb bitgleich,
Draw 34 = 34, Suite 6546 pass/1 skipped, tsc/build rc=0, AD 4,0/5 ×2
(unabhängig, finale md5). Nicht merge/push — der Scheduler übernimmt.
