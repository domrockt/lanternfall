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

- **`src/render3d/materials.ts` L78** (`LANTERN_GLSL`, an gepatchte Welt-Shader angehängt):
  `float lfL = uLanternParams.x * max(0.0, 1.0 - lfD / uLanternParams.y);`
  → linearer Abfall, Radius kommt aus dem Uniform `uLanternParams.y`.
  TS-Spiegel: `lanternReaction()` L59–70 (gleiches lineares `1 − dist/radius`).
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
