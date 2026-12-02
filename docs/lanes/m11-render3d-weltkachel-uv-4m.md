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



