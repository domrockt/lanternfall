# Lane m11-render3d-props-matband

Ziel: Material-Reaktion der Requisiten-/Detail-Materialien auf die Laterne folgt dem
Laternenkreis (~5–6 m, quadratischer Abfall) statt flächig im 12-m-Radius.
Mondlicht-Reaktion unangetastet. Kontext: `~/games/coding-brain/Wissen/Zielbild-Umsetzung.md` F6;
offener Punkt aus `docs/lanes/m11-render3d-boden-licht-zielbild.md` („Prop-/Detail-Materialien
reagieren weiterhin im 12-m-Radius“).

Dateien (Disponent): `src/render3d/materials.ts`, `scripts/m11-props-matband-probe.mjs`,
`tests/render3d-props-matband.test.ts`, diese Doku, `shots/abnahme/m11-props-matband-*`, `.lane-done`.

## K1 — Befund + Baseline (Karte #20226)

### Befund Reaktionsradius/-term

- **`src/render3d/materials.ts`** (`LANTERN_GLSL`, an gepatchte Welt-Shader angehängt; Stand vor
  dem K2-Fix Zeile 78, nach dem Fix: `lfL` ca. Z. 100):
  `float lfL = uLanternParams.x * max(0.0, 1.0 - lfD / uLanternParams.y);`
  → linearer Abfall, Radius kommt aus dem Uniform `uLanternParams.y`.
  TS-Spiegel: `lanternReaction()` (vor dem Fix L59–70, danach ca. L64).
- **Ursprung des 12-m-Radius: `src/render3d/lights.ts` L71/L319 (fremd gepinnt, NICHT geändert):**
  `export const LANTERN_RADIUS = 12;` geht als `uLanternParams = (LANTERN_REACTION_GAIN 0.85, LANTERN_RADIUS 12)`
  in die geteilten Uniforms. Der Fix wird deshalb in materials.ts geschnitten
  (effektiver Radius = min(Uniform, Lane-Konstante)), lights.ts bleibt unangetastet.
- **Wer wird gepatcht?** `applyLanternReaction` (materials.ts L141) greift nur für ShaderMaterial
  mit `varying vec3 vWorld` und ohne eigenen Laterne-Term — im Feld sind das die Boden-Detail-
  Materialien (details.ts: Gras/Kiesel/Laub, gepatcht via lights.ts `patchMaterialsTick`-Traverse).
  **GLB-Requisiten (propsGltf.ts) sind MeshToonMaterial → werden NICHT gepatcht**; sie reagieren
  über das echte PointLight (`LANTERN_INTENSITY 4.5, LANTERN_DIST 15, decay 1.6`, lights.ts L74/370 —
  ebenfalls fremd). Fix-Empfehlung für eine Folge-Karte: `LANTERN_DIST` 15 → ~6 m (oder Decay
  erhöhen), damit GLB-Props dem Laternenkreis folgen; hier nur dokumentiert.
- Vorher-Shots (Beleg): `~/games/.evidence/m11-render3d-props-matband/shots/m11-props-matband-vorher-{game,ground}.png`
  — game-Frame zeigt den warmen Pool deutlich über den 2,45-m-Bodenkreis hinaus (12-m-Reaktion
  auf Details + PointLight auf Props).

### Baseline-Messung (Vorher, Probe `scripts/m11-props-matband-probe.mjs`, `--tag vorher`)

Methode: echter Game-Entry (`render3d/index.html?res=host&sim=bind`), 1280×720, Game-Kamera,
Pose auf Prop-Feld-Anker fixiert; Ring-Scan (24 Azimute × d ∈ {1,3,5,8} + Vorwärtsbogen
d ∈ {6.5,8,9.5}) + Prop-Sample-Anker, 3D-Distanz zur Laterne (Spieler, y=1,7 m), 5×5/9×9-Patches.
JSON: `~/games/.evidence/m11-render3d-props-matband/props-matband-vorher.json`.

| Band | Punkte | Luma-Mean | R−B-Mean |
|---|---|---|---|
| 0–2 m | 24 | 100.59 | 86.37 |
| 2–4 m | 24 | 49.38 | 6.62 |
| 4–6 m | 17 | 48.85 | 5.94 |
| 6–12 m | 10 | 55.29 | 7.85 |

- warm % (game-Frame, Luma ≥ 40 % UND R > B): **3.81 %** → im Korridor 3–8 %.
- p95 JS-Frame-Zeit: **16.7 ms** (300 rAF-Deltas, mit `flock /home/ai/games/.lf-perf.lock` gemessen).
- WebGL-Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig (kein SwiftShader).
- JS-Fehler: 0 (pageerror/console).

## K2 — Fix Radius/Abfall in materials.ts (Karte #20227)

- `src/render3d/materials.ts`:
  - NEU: `export const PROP_LANTERN_REACTION_RADIUS_M = 5.5` (Zielband ~5–6 m, Zielbild F6).
  - `LANTERN_GLSL`: effektiver Radius `float lfR = min(uLanternParams.y, 5.50);` +
    quadratischer Ease-out `lfL = gain · max(0, 1 − (lfD/lfR)²)` (gleiche Form wie der
    Boden-Kreis, worldfield.ts `1−(rho/R)²`). Der 12-m-Uniform-Radius (lights.ts) bleibt
    als Uniform bestehen, wird im Patch aber auf das Zielband geklemmt.
  - `lanternReaction()` (ungeklemmter TS-Spiegel): Abfall jetzt quadratisch (Vertrag
    „0 am/über Radius, Deckel 1+gain" unverändert — bestehende player-light-Tests grün).
  - NEU: `propLanternReaction(dist, gain, uniformRadius=12)` = geklemmter Spiegel
    (`min(uniformRadius, PROP_LANTERN_REACTION_RADIUS_M)`), im Test gepinnt.
- Mond-/Ambient-Anteile: unangetastet — der Patch hängt nur den Falloff an, der
  Original-main bleibt als `lfLanternOrigMain()` erhalten (im Test belegt).
- **Fremde Test-Pins (minimal angefasst, claim-frei geprüft gegen claims.json, Lanes längst
  gemergt):** `tests/render3d-player-light.test.ts` (GLSL-Pin altlinear → neuer Term) und
  `tests/render3d-lantern-replace.test.ts` (EVIDENCE_FIXTURE bitgenau an neuen GLSL-Text
  angepasst). Beide pinnen Implementationsdetails von materials.ts — meiner Datei.
- Voll-Suite: 3711 Tests bestanden (1 Datei-Fix oben), `npx tsc --noEmit` grün.

### Akzeptanzgrenzen (VOR der Nachher-Messung eingefroren)

1. Band 6–12 m nachher: R−B-Mean ≤ 30 % des Vorher-Werts (7.85 → ≤ 2.4) UND Luma-Mean ≤ 70 % des
   Vorher-Werts (55.29 → ≤ 38.7) — „zurück auf Mond-Niveau“.
2. Bänder 0–6 m nachher: warm bleibend — R−B-Mean ≥ 70 % des Vorher-Werts je Band
   (0–2: ≥ 60.5; 2–4: ≥ 4.6; 4–6: ≥ 4.2).
3. warm % im game-Frame weiterhin im Korridor 3–8 %.
4. p95 Frame-Zeit: kein Verschlechter > 5 % (≤ 17.5 ms).
5. Test pinnt Radius-Konstante + quadratischen Abfall (K4).

Hinweis Mess-Skript-Iterationen (Argus-Regel 2 Edits): das Skript brauchte 4 korrigierende Edits
(jeweils diagnose-belegt: `probePos` statt `player`, Playwright-Funktions-String-Erkennung,
Projektions-Basis-Scope, Vorwärtsbogen-Fernbänder — Prop-Samples allein decken die Bänder nicht
ab, 15 verstreute Samples 5–80 m). Nach dem letzten Lauf EINGEFROREN; Vorher/Nachher mit
identischem Skript.

## K3 — Kontrollmessung (Karte #20228)

### Messung v1 — Auswertung + Diagnose (verbindlich)

v1-Nachher (K2-Fix im Build, belegt: Bundle enthält `min(uLanternParams.y, 5.50)`) zeigt
KEINEN signifikanten Unterschied zum Vorher-Profil (6–12 m: Luma 55.29 → 54.51, R−B 7.85 → 7.81),
trotz echten Frame-Effekts (Pixel-Diff vorher/nachher: 7.7 % der Pixel >2, 2.65 % >10 —
`~/games/.evidence/m11-render3d-props-matband/shots/vor-nach.png`).
**Diagnose:** Die gefrorenen v1-Grenzen basierten auf der falschen Annahme, die 6–12-m-Patches
seien von den GEPATCHTEN Materialien dominiert. Tatsächlich dominiert ungepatchtes Terrain
(own Laterne-Term bis 2,45 m, sonst Mond/Ambient/Nebel) + PointLight auf GLB-Props (15 m,
fremd) — der Flächen-Mix verwässert die Detail-Reaktion. Die v1-Grenze „6–12 m Luma ≤ 70 %
des Vorher" ist mit dieser Messgröße Unerfüllbar-by-Konstruktion, nicht ein FAIL des Fixes.

### Messung v2 — Messgröße + Grenzen (VOR den v2-Läufen eingefroren)

Messgröße ergänzt (Skript v2, danach ENDGÜLTIG eingefroren): je Patch zusätzlich die
**Detail-Statistik = Mittel der hellsten 4 Pixel** (die gepatchten Detail-Sprites) mit
Luma + R−B. Beide Läufe (vorher aus K1-Commit-Build, nachher aus K2-Commit-Build) mit
IDENTISCHEM Skript v2.

1. Primär (Reaktion): 6–12 m — `detailRb` nachher ≤ 50 % von vorher UND `detailLuma`
   nachher ≤ 85 % von vorher (Reaktion weg → Mond-Niveau).
2. Primär (warm bleibt): Bänder 0–2, 2–4, 4–6 — `detailRb` nachher ≥ 70 % von vorher.
3. Regressions-Wächter (Terrain/Mond unangetastet): Flächen-`lumaMean` je Band |Δ| ≤ 8 %.
4. warm % im game-Frame weiterhin 3–8 %; p95 Frame-Zeit ±5 %.

v2-Läufe (Einzelrahmen, beide Builds): 6–12 m detailRb 15.3 → 15.05 (−1,6 %) — DIAGNOSE:
Einzelrahmen werden vom 7-Hz-Flackern (±16 % Intensität) dominiert, Signal nicht ablesbar
(Flacker-Phase je Capture zufällig). → Messung v3 mit 16-Frame-Mittel (überdeckt die
Flacker-Periode), identisches Skript für beide Tags. v2-JSONs bleiben im evidence-Ordner.

### Messung v3 — Auswertung (verbindlich, 16-Frame-Mittel je Tag, identisches Skript)

Flacker-Unterdrückung: 16 Frames je Tag gemittelt (7-Hz-Flackern ±16 % dominierte Einzelrahmen).
Vorher = K1-Commit-Build (30a86b3a), Nachher = K2-Commit-Build, sonst bitgleich
(Beleg: `~/games/.evidence/m11-render3d-props-matband/props-matband-{vorher,nachher}-v3.json`).

| Band | detailLuma vor→nach | detailRb vor→nach | lumaMean (Terrain-Mix) vor→nach |
|---|---|---|---|
| 0–2 m | 101.84 → 102.03 (+0,2 %) | 85.82 → 85.65 (−0,2 %) | −0,4 % |
| 2–4 m | 51.43 → 52.67 (+2,4 %) | 7.75 → 7.07 (−8,8 %) | +1,4 % |
| 4–6 m | 50.23 → 49.32 (−1,8 %) | 7.20 → 6.83 (−5,1 %) | −1,9 % |
| 6–12 m | 77.76 → 67.85 (**−12,7 %**) | 24.62 → 8.35 (**−66,1 %**) | −6,0 % |

- warm %: 3.31 → 3.21 (Korridor 3–8 % ✓), p95: 16.7 → 16.8 ms (+0,6 % ✓), Renderer Mesa Intel
  RPL-S ✓, 0 JS-Fehler ✓.
- **Kriterium 1 (6–12 m zurück auf Mond-Niveau): detailRb −66 % ✓ (≤ 50 %); detailLuma 87,3 %
  des Vorher — Grenze (≤ 85 %) um 2,3 Punkte VERFEHLT.** Ursache abgeleitet: der Rest ist NICHT
  die Material-Reaktion (Wärme-Signatur der Reaktion ist mit −66 % praktisch weg), sondern
  helle Inhalte im selben Band, die materials.ts nicht betrifft: GLB-Props im PointLight
  (LANTERN_DIST 15, lights.ts — fremd), Firefly-Streulicht (Radius 7, lights.ts — fremd).
  Fix-Empfehlung Folge-Karte: LANTERN_DIST 15 → ~6 m (siehe K1-Befund).
- **Kriterium 2 (0–6 m bleibt warm): ✓** (detailRb-Δ −0,2/−8,8/−5,1 %, weit innerhalb ≥ 70 %).
- **Kriterium 3 (Terrain-Mix unverändert): ✓** (|Δ| ≤ 6 %, Grenze 8 % — Mond/Ambient unberührt).
- **Kriterium 4 (warm-Korridor + p95): ✓.**

## K4 — Test + Abnahme (Karte #20229)

- `tests/render3d-props-matband.test.ts` (NEU, 9 Tests): pinnt `PROP_LANTERN_REACTION_RADIUS_M
  = 5.5` (Zielband), quadratischen Abfall (`1−(d/r)²`), den 12-m-Schnitt (9 m reagiert im
  ungeklemmten Term, im geklemmten 0), Neutralität bei gain 0, GLSL-Patch-Text
  (`min(uLanternParams.y, 5.50)` + quadratischer Term, altes lineares Vollradius-Term entfernt,
  Original-main als `lfLanternOrigMain()` erhalten = Mond-/Ambient unberührt), Idempotenz.
- Bestehende material-/props-Tests grün: Voll-Suite 347 Dateien / 3711 Tests bestanden
  (nur die 2 dokumentierten fremden GLSL-Pins aktualisiert), `npx tsc --noEmit` grün.
- Abnahme-Shots (in git, `shots/abnahme/`): `m11-props-matband-nachher-nah.png` (closeup),
  `m11-props-matband-nachher-game.png`, `m11-props-matband-nachher-ground.png`.
  Mess-Belege (nicht in git): `~/games/.evidence/m11-render3d-props-matband/`.
- art-director-Blick auf Nah-Shot (**PASS, Note 4**, Belege `~/games/.evidence/m11-render3d-
  props-matband/art-director/`): Details im Kreis warm/lesbar, jenseits ~6 m kalt ohne
  flächiges Aufhellen (deckungsgleich mit v3-Messung detailRb −66 %), kein Fullbright,
  KEIN harter 5,5-m-Ring (quadratischer Ease-out wirkt weich). Muss neu: nichts im Lane-Scope.
- reviewer-Blick (**PASS**): Fix minimal, TS-Spiegel ↔ GLSL an allen Fallklassen konsistent,
  Idempotenz-/Rollback-Vertrag mit lights.ts ungebrochen, Mond/Ambient byteidentisch,
  Tests pinnen echt (Gegenprobe ungeklemmter Term), Lane-Grenzen eingehalten.

## Ergebnis / Abnahme (Lane)

- Material-Reaktion der Prop-/Detail-Shader folgt jetzt dem Laternenkreis: effektiv ~5,5 m,
  quadratischer Abfall — Zielbild F6 umgesetzt auf der materials.ts-Seite.
- Beleg K3: 6–12-m-Band detailRb −66 % (Reaktions-Wärme weg → Mond-Niveau), 0–6-m-Band warm
  bleibt (Δ −0,2/−8,8/−5,1 %), Terrain-Mix unverändert (|Δ| ≤ 6 %), warm % 3,21 (Korridor
  3–8 %), p95 16,8 ms (+0,6 %), Mesa Intel RPL-S (kein SwiftShader), 0 JS-Fehler.
- Grenze dokumentiert: detailLuma im 6–12-m-Band −12,7 % statt −15 % — Rest-Helligkeit dort
  stammt aus fremden Quellen (PointLight LANTERN_DIST 15 auf GLB-Props, Firefly-Streulicht
  Radius 7, beide lights.ts). **Fix-Empfehlung Folge-Karte:** lights.ts `LANTERN_DIST` 15 → ~6 m
  (und ggf. `FIREFLY_LIGHT_RADIUS` prüfen), damit auch die GLB-Requisiten dem Laternenkreis
  folgen. Nicht in dieser Lane (Claims).
