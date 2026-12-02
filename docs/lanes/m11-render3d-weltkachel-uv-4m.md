# Lane m11-render3d-weltkachel-uv-4m

**Ziel:** Die belegte 1-m-Serienwiederholung des sichtbaren WorldField-Bodens
(`?r=three`-Entry) brechen, indem der Boden auf die 4-m-Periode des bereits
fertigen Kachelsatzes umgestellt wird (`makeGroundTiles4mPacked()`, 512 px = 4 m,
4 Varianten je Layer als 2×2-Pack, 128 Texel/m).

**Anlass:** K0-Falsifikation der Lane `m11-worldgen-bodenkachel-wiederholung`
(requests 2026-12-01T19:20Z) plus Aufteilung 19:4xZ: Kachelsatz-Teil und
Shader-Flip getrennt. Messung VORHER: rep(1 m)=0,4518, rep(2 m)=−0,1111,
rep(4 m)=−2,4188 (32 px/m).

**Dateien dieser Lane (Disponent):** `src/render3d/worldfield.ts`,
`tests/m11-render3d-weltkachel-uv4m.test.ts`,
`scripts/m11-weltkachel-4m-probe.mjs`, diese Doku,
`shots/abnahme/m11-weltkachel-uv4m-*`, `.lane-done`.

---

## K0 VORHER-BELEG (isoliertes A/B, nicht Stichtag)

### Befund: der Flip liegt bereits auf main — dieser Job ist ein Nachweis, kein Neubau

Der Branch basiert auf `main` e8f270d4e. Die Vorlane
`m11-worldgen-weltkachel-4m-satz` hat den Shader-Flip bereits gebaut und
gemergt (`69f72f661` K1-Generator, `5b100d2af` K2-Flip, `cac53488d` Merge).
Beleg im Ist-Code:

| Stelle | Ist auf diesem Branch |
|---|---|
| `src/render3d/worldfield.ts:853-862` | `GROUND_UV_GLSL`: `groundCell = floor(uvW / 4.0)`, Zell-Hash, `variantIdx`, `uv = uvW * 0.1250 + variantOff` |
| `src/render3d/worldfield.ts:2777` | `const groundPacked = makeGroundTiles4mPacked();` |
| `src/render3d/worldfield.ts:2785-2790` | `uT0..uT5 = buildGroundTileTexture4m(groundPacked, layer)` |

**Konsequenz:** K1 wird als Vorhanden-Nachweis geführt (kein erneuter Umbau,
kein `git checkout`/Rebase). Wäre der Kachelsatz nicht auf main, wäre K1 ein
1-Karten-Nachzug aus `makeGroundTiles4mPacked` — er ist vorhanden.

### Mess-Aufbau (ein Skript, zwei Läufe, nur der Flip unterschieden)

`scripts/m11-weltkachel-4m-probe.mjs` (Werkzeug der Vorlane, unverändert
wiederverwendet, 0 neue Edits). Gemessen wird die rohe Boden-Albedo
(`WorldField.terrainMat`, `uDbg=1`, 6-Layer-Splat ohne Toon/Fog) in
orthografischer Draufsicht, Crop 200×200 auf 100-px-Gitter mit höchster
Luma-Streuung; `rep(d) = 1 − meanAbsDiff(d)/ctrl`.

**Warum ein iso-Worktree statt des alten Commits:** Ein Lauf auf `69f72f661`
(Stand vor dem Flip) misst nicht nur den Flip — zwischen ihm und diesem Branch
liegen u. a. `decal-lichtterm`, `entry-hud` und Beleuchtungs-Merges. Ergebnis
dieses Stichtag-Laufs: Luma 32,03 statt 5,45, also **kein gültiges A/B** (nur
die rep-Zahlen stimmen zufällig). Verworfen, nicht als Beleg verwendet.

Gültiges A/B: separater Worktree auf **demselben HEAD**, in dem ausschließlich
der Boden-Sampler auf die 1-m-Fassung zurückgestellt ist (UV-Block
`uv = vWorld.xz`, `makeGroundTiles()` 128 px je Layer). Alles andere — Licht,
Decals, Props, Post — ist identisch. Läufe:

| Lauf | Arbeitsbaum | Beleg |
|---|---|---|
| VORHER (iso) | HEAD + Boden-UV/Textur 1 m | `~/games/.evidence/m11-render3d-weltkachel-uv-4m/bodenkachel-vorher-iso.json` |
| NACHHER | dieser Branch (4 m) | `~/games/.evidence/m11-render3d-weltkachel-uv-4m/bodenkachel-nachher.json` |

Renderer beider Läufe: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(gültig, kein SwiftShader), **0 JS-Fehler**, Determinismus `same: true`.

### VORHER-Werte (iso, HEAD + 1-m-Boden)

| Metrik | Skala | VORHER |
|---|---|---|
| **rep(1 m)** | 64 px/m | **0,4406** (meanAbsDiff 6,258 / ctrl 11,187) |
| rep(2 m) | 64 px/m | −0,1325 |
| **rep(1 m)** | 32 px/m | **0,1784** |
| rep(2 m) | 32 px/m | −0,7071 |
| **rep(4 m)** | 32 px/m | **−2,4188** |
| rep(4 m) | 16 px/m | −0,9518 |
| Block-Zwillinge (64 px = alte 1-m-Kachel) | 64 px/m | **0,2222** |
| Luma-Mittel (1280×720-Bodenshot) | – | **5,4503** |
| Draw-Calls / Dreiecke / Programme | – | 6 / 51 870 / 5 |
| Renderer-Texturen | – | 13 |
| Kaltstart (Kachelsatz-CPU) | – | pack 92,0 ms · first call 93,2 ms · 4 Varianten 25,2 ms |

Der VORHER-Lauf zeigt die 1-m-Serie auch im Bild: `…-orthoAlbedo32ppm.png`
(Crop 200×200+200+200, 4× nearest) hat ein wiederkehrendes Stempel-Motiv im
1-m-Raster; der 1280-Bodenshot liegt unter
`shots/abnahme/m11-weltkachel-uv4m-vorher-1280.png`.

### Abnahme-Tor (vor der Nachher-Messung fixiert, aus dem Briefing)

| # | Gate | Schwelle |
|---|---|---|
| G1 | rep(1 m), echte Bodenfläche | ≤ **0,27** (64 px/m; Ist 0,4406) und ≤ 0,27 bei 32 px/m |
| G2 | Luma-Mittel | **±3** gegen VORHER (5,4503) |
| G3 | Draw-Calls | **nicht erhöht** (Ist 6) |
| G4 | Kaltstart | ≤ **+200 ms** |
| G5 | Textur-Budget | ≤ **24 MB** Basis (Mips separat) |
| G6 | Technik | 0 JS-Fehler, Renderer Mesa, `npx vitest run`, `npx tsc --noEmit`, `npm run build` rc=0 |
| G7 | Sicht | art-director **≥ 4/5**: Wiederholung nicht mehr sichtbar, Kachelkorn/Detailniveau unverändert |

---

## K1 SHADER-FLIP — Vorhanden-Nachweis + UV-Audit (keine Code-Änderung)

Der Flip ist auf main vorhanden (siehe K0). Diese Karte belegt, dass **nur** die
Bodenkachel-UV auf 4 m steht und keine andere `vWorld`-Nutzung eine 1-m-Periode
annimmt, die mitgezogen werden müsste.

### Ist-Stand `GROUND_UV_GLSL` (`src/render3d/worldfield.ts:853-862`)

```glsl
vec2 uvW = abs(nFace.y) > 0.5 ? vWorld.xz
         : (abs(nFace.x) > 0.5 ? vWorld.zy : vWorld.xy);
vec2 groundCell = floor(uvW / 4.0);
float cellHash = fract(sin(dot(groundCell, vec2(127.1, 311.7))) * 43758.5453);
float variantIdx = floor(cellHash * 3.999);
vec2 variantOff = vec2(mod(variantIdx, 2.0), floor(variantIdx * 0.5)) * 0.5;
vec2 uv = uvW * 0.1250 + variantOff;
```

* Weltperiode **4 m** (`floor(uvW / 4.0)`), Quadrant **0,5 der 1024²-Textur**
  = 512 px = **128 Texel/m** (Faktor `0.1250 = 0.5/4`; der im Briefing genannte
  „0,25-Faktor“ gilt nur für eine 4-m-Kachel als Ganztextur — der 2×2-Pack
  braucht 0,5 je 4 m).
* Variantenwahl **deterministisch** aus der 4-m-Zelle (Hash der Zellkoordinaten),
  kein `rand()`/Zeit/Frame-Input.
* 6 Sampler `uT0..uT5`, **6** `texture2D(uT0..5, uv)` — unverändert.

### Audit aller `vWorld`-Nutzungen im Fragment (`grep -n vWorld worldfield.ts`)

| Nutzung | Periode? | Bewertung |
|---|---|---|
| `uvW`/`uv` (Z. 854-861) | 4 m | **der geänderte Bodenkachel-Pfad** |
| `vnoise(vWorld.xz * f)` Pfad/Moor/Pool/Wasser (Z. 938-1224) | keine (kontinuierliches Rauschen, feste Frequenz) | **nicht angetastet** — Pfad-/Decal-Optik bleibt wie vorher |
| `vRock`-Pfad `uvBase = uRock/ROCK_TILE` (Z. 1017-1023) | eigene Fels-Kachel | **nicht angetastet** |
| Ufer-Nässe `vWorld.y`, `moorDist`, `formMul` (Z. 933-1104) | keine | nicht angetastet |
| `vWorld` in `applyToonRamp*` (Licht/Fog) | keine | nicht angetastet |

**Ergebnis:** Nur die Bodenkachel-UV trägt eine Weltperiode; alle anderen
`vWorld`-Terme sind kontinuierlich bzw. eigene Kachelsätze. Es gibt keinen
zweiten 1-m-Faktor, der mitgezogen werden müsste. Pick-/Pfad-/Decal-UVs bleiben
unverändert (Briefing-Randfall: Decal-Pfad unangetastet → kein offener Punkt).

**Kein Produktcode-Diff in dieser Karte** — der Flip kam mit `5b100d2af` auf
main; ein erneuter Umbau wäre ein Duplikat. Diese Lane liefert den Nachweis,
den Vertragstest und die unabhängige Nachmessung.

---

## K2 MESS-TOR — Nachher gegen iso-Vorher (dieselbe Probe)

Lauf auf diesem Branch, gleiche Kamera/Crop-Wahl wie VORHER:
`~/games/.evidence/m11-render3d-weltkachel-uv-4m/bodenkachel-nachher.json`.
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
**0 JS-Fehler**, Determinismus `same: true`.

| Metrik | Skala | VORHER | NACHHER | Gate | Urteil |
|---|---|---|---|---|---|
| **rep(1 m)** | 64 px/m | 0,4406 | **−0,1191** | ≤ 0,27 | **PASS** |
| rep(2 m) | 64 px/m | −0,1325 | −0,4034 | – | ok |
| **rep(1 m)** | 32 px/m | 0,1784 | **−0,2833** | ≤ 0,27 | **PASS** |
| rep(2 m) | 32 px/m | −0,7071 | −0,9719 | – | ok |
| rep(4 m) | 32 px/m | −2,4188 | −2,3383 | – | ok (+0,08) |
| rep(4 m) | 16 px/m | −0,9518 | −1,1408 | – | Beobachtung, s. u. |
| Block-Zwillinge (64 px) | 64 px/m | 0,2222 | **0,0000** | ≤ 0,2222 | **PASS** |
| **Luma-Mittel** | 1280×720 | 5,4503 | **5,4459** | ±3 | **PASS** (Δ −0,0044) |
| **Draw-Calls** | – | 6 | **6** | +0 | **PASS** |
| Dreiecke / Programme / Texturen | – | 51 870 / 5 / 13 | identisch | +0 | **PASS** |
| **Kaltstart Kachelsatz** | – | pack 92,0 ms | pack 96,8 ms | ≤ +200 ms | **PASS** (Δ +4,8 ms) |
| **Textur-Budget** | – | 24,0 MB | 24,0 MB (32 mit Mips) | ≤ 24 MB | **PASS** |
| Varianten-Anteil (dbg=variant) | – | – | 29,9 / 21,1 / 26,0 / 20,7 % | 4 Varianten genutzt | **PASS** |

**Beobachtung rep(4 m) @16 px/m:** Der Wert fällt von −0,9518 auf −1,1408. Das ist
kein Produkt-Rückschritt, sondern die Crop-Wahl: die Probe sucht den 200×200-Crop
mit höchster Luma-Streuung, und nach dem Flip liegt er anders (std 9,59 statt
8,87). Auf der festen 32-px/m-Skala bleibt rep(4 m) praktisch gleich
(−2,4188 → −2,3383). Das Briefing dieser Lane gatet rep(4 m) nicht; notiert für
die Nachvollziehbarkeit.

**Sicht:** `shots/abnahme/m11-weltkachel-uv4m-vergleich-ortho32ppm.png` zeigt
denselben 200×200-Albedo-Crop bei 32 px/m, 4× nearest, links VORHER (1-m-Kachel),
rechts NACHHER (4-m-Kachel + 4 Varianten): links das wiederkehrende
Stempel-Motiv im 1-m-Raster, rechts ohne Serienmuster. Der In-Game-Vergleich
liegt als `…-vorher-1280.png` / `…-nachher-1280.png` bei (gleiche Kamera,
Luma ±0,004).

Alle Gates G1–G5 sind **PASS**; G6/G7 folgen in K3/K4.

---

## K3 TEST — `tests/m11-render3d-weltkachel-uv4m.test.ts` (9/9 grün)

Kein GPU-Zwang: der Test pinnt den Source-/Datenvertrag des exportierten
`GROUND_UV_GLSL` bzw. der Kachelsatz-Exporte.

| Gruppe | Fälle | Pin |
|---|---|---|
| (a) Shader-Periode | 5 | `floor(uvW / 4.0)`, `uvW * 0.1250 + variantOff`, 512 px/4 m = 128 Texel/m, **kein** `vec2 uv = abs(nFace.y)…`, kein `rand`/`uTime`, 6 Sampler / 6 `texture2D(uT0..5, uv)`, Block in `TERRAIN_FRAG_SRC` eingesetzt |
| (b) Varianten-Adressierung | 3 | gleiche 4-m-Zelle → gleiche Variante (10 Wiederholungen), Indizes 0…3 über 41×41 Zellen, alle 4 Varianten erreichbar, Nachbarzelle teils gleich/teils anders (kein Schachbrett, keine Einfarbe) |
| (c) Pack | 1 | `makeGroundTiles4mPacked()` = 6 × 1024² × 4 B = **24,0 MB**, `GROUND_TILE4M_PX*2 = 1024`, 4 Varianten, 6 Layer |

Der Hash wird in TS mit **denselben Konstanten** nachgerechnet, die der GLSL-Block
enthält (`127.1, 311.7`, `43758.5453`, `3.999`); die Testfälle (a) pinnen diese
Literale zusätzlich direkt im Shader-String. Ändert jemand die Adressierung,
wird der Test rot, ohne dass eine GPU nötig ist.

```
npx vitest run tests/m11-render3d-weltkachel-uv4m.test.ts
Test Files  1 passed (1)
     Tests  9 passed (9)
```

---

## K4 ABNAHME

### Technik (einmal pro Karte)

| Prüfung | Befehl | Ergebnis |
|---|---|---|
| Gesamtsuite | `npx vitest run` | **593 Dateien, 6418 passed / 1 skipped**, rc=0 (41,4 s) |
| Typecheck | `npx tsc --noEmit` | rc=0 |
| Build | `npm run build` | rc=0 (Chunk-Größen-Warnung bestand vorher) |
| Eigener Test | `npx vitest run tests/m11-render3d-weltkachel-uv4m.test.ts` | 9/9 grün |

### Gate-Bilanz

| # | Gate | Soll | Ist | Urteil |
|---|---|---|---|---|
| G1 | rep(1 m) | ≤ 0,27 | −0,1191 (64 px/m), −0,2833 (32 px/m) | **PASS** |
| G2 | Luma-Mittel | ±3 | 5,4503 → 5,4459 (Δ −0,0044) | **PASS** |
| G3 | Draw-Calls | nicht erhöht | 6 → 6 | **PASS** |
| G4 | Kaltstart | ≤ +200 ms | 92,0 → 96,8 ms (Δ +4,8 ms) | **PASS** |
| G5 | Textur-Budget | ≤ 24 MB | 24,0 MB Basis (32 mit Mips) | **PASS** |
| G6 | Technik | Suite/tsc/build/0 Fehler/Mesa | 6418 grün, rc=0, 0 JS-Fehler, Mesa RPL-S | **PASS** |
| G7 | Sicht | AD ≥ 4/5 | **4,0 / 5 PASS** (Runde 2) | **PASS** |

### AD-Urteil

**Runde 1:** 3/5 — FAIL. Der Mechanik-Teil wurde anerkannt (1-m-Serie
gebrochen, kein Kornverlust, keine Variantennähte), aber der Belegsatz war zu
klein: 189×194-Texel-Crop ≈ 5,9 m (weniger als 1,5 Perioden der 4-m-Kachel),
das In-Game-Paar war fast schwarz (Luma 5,2/255), und rep(4 m)/Naht bei
Spiel-Sicht fehlten.

**Runde 2 — nachgezogene Belege** (alle auf **640×640 px = 20 m** bei 32 px/m,
gleicher Crop (280,40), dieselbe Kamera; `ad-r2-20m.json`):

| Metrik (20 m) | VORHER (1 m) | NACHHER (4 m) | Soll | Urteil |
|---|---|---|---|---|
| rep(1 m), 32-px-Lag | 0,5095 | **−0,0912** | < 0,10 | **PASS** |
| rep(2 m), 64-px-Lag | 0,0378 | **−0,4514** | < 0,10 | **PASS** |
| rep(4 m), 128-px-Lag | −0,7867 | **−1,0458** | < 0,10 | **PASS** (keine 4-m-Periode) |
| Naht an 4-m-Zellgrenzen, roh | 2,597 / Kontrolle 2,357 | 3,411 / 3,189 | Überschuss < 2 Luma | **PASS** (Überschuss **0,22**, vorher 0,24) |
| Naht, 2-px-geblurrt | 0,307 / 0,314 | 0,333 / 0,289 | < 2 Luma | **PASS** (Überschuss 0,044) |
| Korn belichtet: mean / sd / Kantendichte | 8,55 / 6,47 / 0,0029 | 8,55 / 6,47 / 0,0029 | gleich | **PASS** |
| Korn Albedo: mean / sd | 13,53 / 9,69 | 13,52 / 9,71 | gleich | **PASS** |
| Korn Albedo: Kantenanteil (Schwelle 8) | 0,1182 | 0,1356 | gleich | Beobachtung (s. u.) |

Sichtbelege (in git):
* `shots/abnahme/m11-weltkachel-uv4m-vergleich-20m-albedo.png` — 20×20 m
  Albedo-A/B, 2× nearest, identischer Gain 2,6: links 1-m-Raster, rechts
  4-m-Kachel + 4 Varianten, keine Zellkante.
* `shots/abnahme/m11-weltkachel-uv4m-vergleich-20m-lit.png` — dieselbe Fläche
  **belichtet** (Toon/Fog/Laterne), 2× nearest, identischer Diagnose-Gain 6,0
  (nur zur Sichtbarkeit; beide Seiten gleich behandelt).
* `shots/abnahme/m11-weltkachel-uv4m-zellgrenze-zoom.png` — 6×-Zoom über eine
  4-m-Zellgrenze (x = 408), belichtet.

**Beobachtung Kantenanteil roh:** +0,017 (relativ +15 %) auf dem ungefilterten
Texel-Rauschen. Im belichteten Bild ist der Korn-Satz **exakt identisch**
(mean/sd/Kantenanteil 8,55/6,47/0,0029), und der Naht-Überschuss ist 0,04 Luma —
die Differenz ist 1-px-Salz-Rauschen unter der Licht-/Fog-Antwort, keine sichtbare
Kante. Ein 2–3-Texel-Klumpen statt 1-px-Salz ist ein **Generator**-Thema
(`preview/textures.ts`, nicht Datei dieser Lane) und gehört zu #33541
(„Teppich aus der Bodenkachel lösen") als Folgekarte.

**Runde 2 (art-director): 4,0 / 5 — PASS.** Kern (sinngemäß): im 20-m-Albedo
links ein echter Lattenzaun (eigene Hochpass-Autokorrelation: 1 m **0,99**,
2 m 0,97, 3 m 0,96), rechts 1 m **0,004**, 2 m −0,004, 3 m 0,000. Im belichteten
20-m-Paar links gepflastertes, wiederkehrendes Zellmuster, rechts reines
unregelmäßiges Korn; Korn belichtet **exakt identisch** (8,55/6,47/0,0029), sd
9,69→9,71 — nichts weichgezeichnet. Die 6×-Zellgrenze zeigt bei 18×-Vergrößerung
keinen Sprung (Überschuss 0,044 Luma). „Meine Hebel 1–3 sind erfüllt", keine
verbleibenden Muss-Punkte.


### Belege

| Art | Pfad |
|---|---|
| Vorher/Nachher-JSON | `~/games/.evidence/m11-render3d-weltkachel-uv-4m/bodenkachel-{vorher-iso,nachher}.json` |
| Roh-Albedo ortho | `~/games/.evidence/m11-render3d-weltkachel-uv-4m/bodenkachel-{vorher-iso,nachher}-orthoAlbedo{16,32,64}ppm.png` |
| In-Game 1280 | `shots/abnahme/m11-weltkachel-uv4m-vorher-1280.png`, `…-nachher-1280.png` |
| Sicht-Vergleich | `shots/abnahme/m11-weltkachel-uv4m-vergleich-ortho32ppm.png` |

### Offene Punkte / ehrliche Einordnung

1. **Der Shader-Flip war bereits auf main** (Vorlane, `5b100d2af`/`cac53488d`).
   Diese Lane hat ihn nicht neu gebaut, sondern unabhängig nachgewiesen
   (iso-A/B), vertraglich getestet und abgenommen. Der Briefing-Stand „nur der
   Shader-Flip fehlt“ war zum Lane-Start überholt.
2. **rep(4 m) @16 px/m** ist mit −1,1408 schlechter als der iso-Vorher-Wert
   (−0,9518). Ursache ist die Crop-Wahl der Probe nach max. Luma-Streuung, nicht
   der Flip (32-px/m-Skala praktisch unverändert). Nicht Teil des Lanes-Tors;
   für eine 8-m-Perspektive wäre die Variantenzahl/Packgröße der Hebel.
3. **AD-R2-Anmerkung (offen, kein Blocker):** Die unabhängige Hochpass-ACF des
   AD findet bei **exakt 4,00 m** einen scharfen Restpeak von 0,29 in x/y
   (Nachbarlags 120/124/126/130/132 ≈ 0), in Albedo und belichtet gleich — der
   rep(4 m)-Wert der Probe (< 0,10) ist wegen des 4-m-Kontrollwerts (8,98 vs.
   ctrl 4,39) nicht direkt vergleichbar. Visuell ist der Peak auch im
   kontrastverstärkten Hochpass nicht auffindbar → kein Abwertungsgrund. Erst
   bei Sichtbarkeit über mehr Varianten/größere Kachel nachziehen.
4. **Tablet-/Heap-Messung des 24-MB-Satzes** bleibt offen (Karte #34049 /
   Vorlauf #33703): 24 MB Basis, 32 MB mit Mips sind hier nur gegen das Budget
   gemessen, nicht auf dem Redmi Pad.
5. **Fremder Beobachtungspunkt (AD-R2):** Der Laternenpool hat eine harte,
   treppige Kontur (4–8-px-Stufen) — Kandidat für eine Licht-Karte, nicht diese
   Lane.
6. Pfad-/Decal-UVs wurden nicht angefasst (Audit K1), es gibt keine messbare
   Decal-Abweichung.





