# Lane m11-assets-geroell-fuss

**Ziel (Wünsche von Dom.md 2026-11-30T00:00Z „Kartenrand", Punkt 3 — disjunkter
Teiljob):** 2 Geröll-Rezepte für den Wandfuß der Kartenrand-Felsmauer schmieden
und bindbar machen — `geroell-steine.json` + `geroell-platte.json` (px 512,
Moor-Palette kühles Gestein, nah lesbar, art-director-Richtung der abgenommenen
Props „Richtung ist super", 16:30Z).

**Disjunkt-Schnitt:** Platzierung am Wandfuß + AO-Band bleibt bewusst DRAUSSEN
(fels-wiring-Job an worldfield.ts); `src/render3d/propsGltf.ts` NICHT angefasst
(PROP_GLB_BINDINGS/tests/render3d-props-bind.test.ts werden im laufenden Merge
merge-m11-props-pilz-dezimierung geändert — danach erst freigeben für die
Bindungs-Karte).

Karten: #23277 (K1 Rezepte) · #23278 (K2 Probe) · #23279 (K3 Tests + Abnahme +
Doku). Belege außerhalb des Repos: `~/games/.evidence/m11-assets-geroell-fuss/`.
Eigene Dateien (Disponent): die beiden Rezepte, `scripts/m11-geroell-probe.mjs`,
`tests/render3d-geroell-props.test.ts`, diese Doku, `shots/abnahme/m11-geroell-*.png`.

## K1 — Rezepte (#23277)

- `assets/recipes/props/geroell-steine.json` — 3 lose, kantige Geröllsteine als
  ein Körper (größter lehnt an zwei kleineren), Facetten 90–120°, kühles
  Mittelgrau (nie weiß/Kreide), Top-Streifen hellgrau, dunkel nur in Fugen,
  Moos nur in unteren Fugen.
- `assets/recipes/props/geroell-platte.json` — flache Platte, fast liegend, in
  zwei stückige Hälften geteilt (berühren sich), gleiche Farb-/Lichtverträge,
  `advanced: {"cleanup":"rebuild"}` gegen Mesh-Löcher.
- Muster: moor-findling.json (Facetten-/Lichtverträge, „Richtung ist super") +
  moor-steinhaufen/mooskiesel (Speckle-Verbot, Ein-Körper-Klausel).
- `finish: 1000` = Schmiede-Minimum (StudioError finish_detail ≥ 1000, Lehre
  Pilz-Lane); ehrlicher `tris`-Eintrag nach GLB-Accessor-Messung der Probe.
- **v1-Runde verworfen** (Jobs 20261130-014515-*, Kontaktbögen im done-Ordner):
  beide fast weiß statt kühlem Mittelgrau, Platte mit schwarzen Durchsicht-
  Löchern (Mesh-Defekt, Befundmuster Brunnen/Bogen aus m11-assets-ruinen-props-r2).
  Ein Re-Forge-Lauf (2. und letzte Tuning-Iteration) mit geschärftem Farbwortlaut
  („MID COOL GREY … never white", „no holes, sealed mesh") + `cleanup: rebuild`
  → v2-Jobs 20261130-020224-geroell-steine-6fcb / 20261130-020224-geroell-platte-44a0.

## K2 — Probe (#23278)

`scripts/m11-geroell-probe.mjs`: eigenes Harness (kein Spiel-Edit) — GLB-Tri-
Zählung in Node (GLB-JSON-Chunk, Accessoren, mode 4) + Nah-Shot je Rezept
(three.js GLTFLoader, Spiel-nahe Kamera leicht von oben, Playwright, Renderer-
String im JSON). Ergebnisse (Beleg
`~/games/.evidence/m11-assets-geroell-fuss/geroell-probe.json`, pass=true):

| Rezept | GLB | Tris (Accessor) | Bytes | Job (v2) |
|---|---|---|---|---|
| geroell-steine | geroell-steine.glb | **966** | ~2.0 MB | 20261130-020224-geroell-steine-6fcb |
| geroell-platte | geroell-platte.glb | **998** | ~1.0 MB | 20261130-020224-geroell-platte-44a0 |

Renderer: `Mesa Intel(R) Graphics (RPL-S)` (gültig, kein SwiftShader), 0 JS-Fehler.
Beide ≤ 1000 Tris → bei Chunk-Budget 5000 passen ≥ 5 Instanzen je Chunk, bevor
die Bindung (fremde Karte) drehrt. Nah-Shots: `shots/abnahme/m11-geroell-steine.png`,
`m11-geroell-platte.png` (+ Kopien im Evidence-Verzeichnis).

## K3 — Tests + Abnahme (#23279)

`tests/render3d-geroell-props.test.ts`: Rezept-Schema, Tri-Budget (≤ 1000/GLB),
Präsenz im Import-Pfad (neuester Schmiede-Job je Rezept, GLB-Accessor-Tris =
Rezept-Eintrag, < 8 MB; stiller Skip ohne Schmiede-Verzeichnis).

Abnahme-Nah-Shots: `shots/abnahme/m11-geroell-steine.png`,
`shots/abnahme/m11-geroell-platte.png` — Sichturteil art-director: (offen)

## Offene Punkte / Schnitt nach außen

- Bindung (PROP_GLB_BINDINGS) + Import-Freischaltung (vite.config.ts
  PROP_GLB_RECIPES bzw. import-props.mjs PASS_IMPORTS) gehören der Bindungs-
  Karte NACH dem Merge merge-m11-props-pilz-dezimierung — GLBs liegen in der
  Schmiede bereit (Job-IDs siehe K2) und werden über den glbJobDir-Mechanismus
  gefunden.
