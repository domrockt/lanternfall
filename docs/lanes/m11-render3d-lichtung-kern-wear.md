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

Draw (640): 33 Calls / 392 628 Triangles / 31 Geometries / 45 Texturen.
Beleg: `~/games/.evidence/m11-render3d-lichtung-kern-wear/lichtung-kern-before.json`
+ `m11-lichtung-kern-before-{640x360,1280x720}.png`.

**Befund, der den AD-Hebel präzisiert:** Der Splat-Zweig allein ist im
Spielbild unsichtbar. Der Moor-Nahband-Shader ersetzt bis `MOOR_NEAR_M = 36 m`
die Splat-Albedo vollständig durch das Torf-Tonziel
(`worldfield.ts:1183–1192`: `lumaK = mix(lumaSrc/lumaTgt, 1.0, moorW)` →
bei `moorW = 1` ist `lumaOut = lumaTgt`). Belegt: erster Fix-Versuch nur in
`splatWeights` änderte die Kernpixel **nicht** (640: 39,2 %/17,4 % vs. vorher
39,5 %/17,4 %). Deshalb trägt derselbe Wear-Hebel zusätzlich im Nahband
(`vClear`), sonst bliebe der Fix im ausgelieferten Bild wirkungslos.

## K1 — Fix (`src/render3d/worldfield.ts`)

Zwei Zweige, ein Wear-Feld:

1. **`splatWeights` `clearingW`-Zweig** (`worldfield.ts:156–201`): vier
   Wear-Stufen ersetzen im Kern den reinen Matsch (PAL 14) durch
   Silt/Stein/Wurzeln; die Gewichts-Summe ist der Abdunkel-Faktor
   (`CLEARING_WEAR`, Summen 0,46/0,56/0,66/0,72). Außerhalb `clearingW = 0`
   bitgleich (Summe 1). Wirkt im Fern-/Übergangspfad (36–88 m), wo der
   Nahband-Ton ausläuft.
2. **Nahband-Kern** (`worldfield.ts:1250–1266` + `1287–1293`): dieselben vier Luma-Gains
   `CLEARING_WEAR_GAIN = [0,47 / 0,60 / 0,70 / 0,80]` (Mittel 0,6425) auf
   einen hash-basierten Zwei-Skalen-Noise (3,6 m + 1,15 m, 4 Stufen
   quantisiert) und 48 % Entsättigung der fertig belichteten Bodenfarbe
   (`CLEARING_DESAT`, Luma-erhaltend). Nur `vClear > 0`, mit `moorW` gefadet —
   keine Doppel-Abdunkelung mit Zweig 1, außerhalb bitgleich.

Determinismus: reine `hashR`/`floorNoise`/`vnoise`, kein `Math.random`.
Keine neue Geometrie/Textur/Sampler, keine Kollisions-/Gameplay-Änderung,
keine Gate-/Schwellen-Abschwächung.

## K1-Nachher (gleiche Probe, gleiche Pfade/Flags)

| Viewport | Kern S | Δ vs K0 | Kern Luma | Δ Luma vs Band | Kern-Stufen | Band Luma | Draw |
|---|---|---|---|---|---|---|---|
| 640×360 | **29,6 %** | **−34,1 %** | 10,3 % | **−8,0 %** (0,920) | 6 | 11,2 % | 33 |
| 1280×720 | **29,6 %** | **−34,4 %** | 10,3 % | **−4,6 %** (0,954) | 6 | 10,8 % | 33 |

Gate-Erfüllung: Kern-Sättigung ≥ 30 % unter K0 (34,1 / 34,4 %) ✓;
Luma im ±10-%-Band des umgebenden Bodens (−8,0 / −4,6 %) ✓;
≥ 3 Luma-Stufen (6) ✓; Draw-Calls 33 = 33, Geometries 31, Texturen 45 ✓.
Ein Lauf mit 34 Calls bei 640 hatte zugleich +29 502 Triangles (mehr sichtbare
Gegner/Props, Mock-Szene) — der Wiederholungslauf mit identischer Triangle-Zahl
ergab 33; der Shader fügt keinen Draw hinzu (Test pinnt 6 Boden-Sampler).
Belege: `~/games/.evidence/m11-render3d-lichtung-kern-wear/lichtung-kern-after.json`,
`m11-lichtung-kern-after-{640x360,1280x720}.png`.

## K2 — Pin-Test / Verifikation

`tests/m11-lichtung-kern-wear.test.ts` (8 Tests): Determinismus bitgleich,
Kern-Summe < 1 + Silt/Stein/Wurzeln > 0, ≥ 3 Wear-Stufen über die Fläche,
Außenboden/Pfad bitgleich (Summe 1), Luma-Korridor ±10 % (Baseline-Verhältnis
1,661), Sättigungs-Korridor ≥ 30 %, Draw-Vertrag (genau 6 Boden-Sampler,
Wear nur über `vClear`), Splat-Sättigungsmodell.

Verifikation: `npx vitest run tests/m11-lichtung-kern-wear.test.ts` → 8/8 pass;
`npm test` → 604 Dateien, **6545 passed | 1 skipped (6546)**, 0 fail;
`npx tsc --noEmit` rc=0; `npm run build` rc=0. Probe-Lauf (K1-Nachher) genau
einmal je Label mit `timeout 300`, Log nach `~/tmp/m11-lichtung-kern-probe-afterc.log`.

## K3 — AD-Abnahme (LIVE-Vollbild)

LIVE-Shots (echte Sim, **LUT Default aus**, Entry
`render3d/index.html?res=host&sim=bind`, Pose = Anker-Lichtung 64,64,
Kamera `game`, 120 Frames):

| Shot | md5 | Kern S | Kern Luma | Kern-Stufen | warm-Anteil Kern | Band Luma | Ratio |
|---|---|---|---|---|---|---|---|
| after 640 | `c07ff61a17412f4f0ed89c7ad78b240e` | 35,7 % | 15,3 % | 9 | 64,6 % | 11,1 % | 1,38 |
| after 1280 | `2268c63a5ca50ce15cb4f53646793307` | 36,5 % | 15,3 % | 8 | 67,2 % | 10,8 % | 1,42 |
| before 640 | `3b0dd838c8fcf55f4e6eee4829741bfc` | 44,0 % | 17,8 % | 7 | 70,0 % | — | — |
| before 1280 | `375cc07d951db1d9591571b9f66efcae` | 40,1 % | 17,5 % | 5 | 58,7 % | — | — |

Der LIVE-`warm`-Anteil enthält Laternenpfahl, Held und Gegner im Kernfenster —
kein reiner Bodenwert; die belastbare Materialzahl ist das deterministische
Mock-Paar oben (Kern S −34 %, Ratio 0,920/0,954, 6 Stufen, Draw 33 = 33).
A/B-Beleg: `~/games/.evidence/m11-render3d-lichtung-kern-wear/vergleich-live-before-after-640.png`
(links VORHER orange Platte, rechts NACHHER graubrauner abgetretener Boden mit
sichtbaren Wear-Flecken), Mock-Paar `vergleich-mock-before-after-640.png`.

AD-Urteil **Gutachter A (unabhängige Session, PASS): 4,0/5** — Tor ≥ 4,0
erreicht. Eigene Gegenmessung im LIVE-640-Kernfenster rechts (x390–470/y140–200,
ohne Laterne): vorher S 39,9 %/L 16,9 % → nachher **S 20,8 %/L 10,8 %**
(−48 % S, −36 % L); Live-md5 bestätigt. Befund: „gemalte orange Platte" weg,
3–4 gezackte Wear-Flecken sichtbar, kein Dither. Nicht blockierende
4,5+-Wünsche: Lichtungsrand noch zu glatte Ellipse/konzentrische Bogenbänder,
1,15-m-Korn im Nahband etwas schwach. Kommentar-Drift 42 %/48 % behoben.

AD-Urteil **Gutachter B (unabhängige Session, PASS): 4,0/5** — Tor knapp
erreicht. Eigene Gegenmessung Mock 640/1280: S 29,7/29,8 % (vorher 44,9/45,2),
Luma 12,9/13,0 % (vorher 20,2/20,3); LIVE S 36,1/37,1 %; Live-md5 bestätigt.
Befund: Kern liest als Erd-/Trampelboden, nicht als orange Platte; Wear noch
grob/weich (zwei Oktaven, konzentrischer heller Ring), Rand weiter glatte
Ellipse. Nicht blockierend.

**AD-Gesamt: PASS 4,0/5 (beide unabhängigen Gutachten).** Nicht blockierende
4,5+-Wünsche (beide Gutachter): Lichtungsrand ausfransen (Moos/Gras-Kerben,
Dither statt hellem Bogen), dritte hochfrequente Wear-Oktave (~0,2–0,4 m) für
Trittkorn, hellen Ring um den Helden brechen.

**Nebenbefund B (eigene Karte, nicht diese Lane):** flache einfarbig orange
Kastenfläche unten mittig (LIVE 640 x≈0,40–0,47/y≈0,84–0,90) — separate
„orange Platte", kein Lichtungsboden → #36991 (backlog).

## K4 — Doku / Abschluss

Gates (alle mit Beleg):

| Gate | Soll | Ist | Beleg |
|---|---|---|---|
| Kern-Sättigung | ≥ 30 % unter K0 | **−34,1 % / −34,4 %** | `lichtung-kern-{before,after}.json` |
| Kern-Luma vs Band | ±10 % | **0,920 / 0,954** | dito |
| Luma-Stufen | ≥ 3 | **6** | dito |
| Determinismus | bitgleich | 2 Läufe 29,6/10,3 identisch; Test | `afterc.log`, `kern-after2` |
| Draw-Calls | ±0 | **33 = 33** (Geometries 31, Texturen 45) | `before/after.json` |
| Suite / tsc / build | grün | 6545 pass, rc=0, rc=0 | `npm test`, `tsc`, `build` |
| AD | ≥ 4,0/5 | **4,0/5 (A) + 4,0/5 (B)** | zwei unabhängige Sessions |

Shots (Tracked, `shots/abnahme/`):
`m11-lichtung-kern-after-live-640x360.png` (`c07ff61a17412f4f0ed89c7ad78b240e`),
`…-after-live-1280x720.png` (`2268c63a5ca50ce15cb4f53646793307`),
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
