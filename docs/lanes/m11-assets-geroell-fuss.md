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
  ein Körper (größter lehnt an zwei kleineren), Facetten 90–120°, Top am hellsten,
  kühles bläulich-graues Gestein, Moos nur in unteren Fugen.
- `assets/recipes/props/geroell-platte.json` — flache abgebrochene Platte,
  ~15° geneigt, gerader Bruchkante + gezackter Gegenseite, ein Riss in zwei
  stückige Teile, gleiche Licht-/Farbverträge.
- Muster: moor-findling.json (Facetten-/Lichtverträge, „Richtung ist super") +
  moor-steinhaufen/mooskiesel (Speckle-Verbot, Ein-Körper-Klausel).
- `finish: 1000` = Schmiede-Minimum (StudioError finish_detail ≥ 1000, Lehre
  Pilz-Lane); ehrlicher `tris`-Eintrag nach GLB-Accessor-Messung der Probe.

## K2 — Probe (#23278)

`scripts/m11-geroell-probe.mjs`: eigenes Harness (kein Spiel-Edit) — GLB-Tri-
Zählung in Node (GLB-JSON-Chunk, Accessoren, mode 4) + Nah-Shot je Rezept
(three.js GLTFLoader, Spiel-nahe Kamera leicht von oben, Playwright, Renderer-
String im JSON). Ergebnisse: (nach Messung ergänzt)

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
