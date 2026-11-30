# Lane m11-build-glb-copy-override (2026-11-30, Versuch 2)

## Ziel
`npm run build` überschrieb `dist/v2/props/moor-leuchtpilz.glb` (dezimierte
600-Tris-Variante, md5 `8a41f3da96300501c9421cbb6c1b9202`) mit dem
Forge-1500-Original aus dem neuesten done-Job — nach jedem Build musste die
600-Variante manuell aus `~/games/.evidence/m11-props-pilz-dezimierung/`
zurückkopiert werden (Befund requests.md 2026-11-30). Fix: expliziter
Override-Mechanismus im Kopier-Plan, damit frische Checkouts reproduzierbar
die dezimierte Variante ausliefern.

## Umsetzung
- **K1 (#23237, 87ebb8ee):** dezimierte GLB bytegleich als
  `public/v2/props/override/moor-leuchtpilz.glb` committed
  (1.145.880 Bytes, md5 `8a41f3da96300501c9421cbb6c1b9202`, Quelle
  `~/games/.evidence/m11-props-pilz-dezimierung/m11-pilz-dezim-600tris.glb`).
- **K2 (#23238, f0d7119b):** `vite.config.ts`: neuer Export
  `PROP_GLB_OVERRIDES` (Rezept → GLB-Pfad, relativ zum Repo-Root).
  `planPropsGlbCopy(forgeDir?, distDir?, overrides?)`: existiert die
  Override-Datei, gewinnt sie über den neuesten Forge-Job (`override: true`),
  fehlt sie → unveränderte Forge-Kopie (kein stiller Ausfall, kein
  Fallback-Wildwuchs — nur explizite Einträge). Gilt auch, wenn das
  Forge-Verzeichnis ganz fehlt (Export-/CI-Maschine).
  `copyPropsGlbsToDist` loggt Override-Rezepte: `(override: moor-leuchtpilz)`.
- **K3 (#23239, b8379812):** `tests/build-glb-copy.test.ts` mit 7 Pins:
  Override gewinnt über neuesten Forge-Job; nur das Override-Rezept aus dem
  Override; leere Map → Forge-Verhalten; deklariertes, fehlendes Override →
  Forge-Kopie; Forge-Dir fehlt → Override bleibt; Kopier-Dest-Weg; Repo-Vertrag
  (Map pinnt genau moor-leuchtpilz auf den committed Pfad, Datei existiert).
  Bestehende Forge-Pins in `tests/render3d-dist-assets.test.ts` stellen für
  ihre reinen Forge-Fälle explizit `{}` (Default-Override dort ausgeklammert).
- **Constraint eingehalten:** `src/render3d/propsGltf.ts` unangetastet
  (Claim merge-m11-props-pilz-dezimierung); `PROP_GLB_BINDINGS` wie gemergt.

## Abnahme (K4, Build-Vertrag)
- `npm run build` rc=0, Log-Zeile 35:
  `lf-3d-entry-build: 15 Prop-GLBs nach dist/v2/props kopiert (override: moor-leuchtpilz)`
- `md5sum dist/v2/props/moor-leuchtpilz.glb` =
  `8a41f3da96300501c9421cbb6c1b9202` — **OHNE manuelles Zurückkopieren**
  (dist-GLB vor dem Build gelöscht; Override schlägt den neuesten Forge-Job
  `20261129-012946-moor-leuchtpilz-c80f`, dessen Original
  `ae12248f3ec4d387ea341d8c996e23b0` wäre).
- Full-Suite: 422 Dateien / 4377 Tests grün, `npx tsc --noEmit` rc=0.
- Belege: `~/games/.evidence/m11-build-glb-copy-override/` (k1-glb-override.json,
  k4-build-vertrag.json), Logs `~/tmp/m11-build-glb-copy-override-k4-*.log`.

## Offene Punkte / Folge-Bedarf
- Der Live-Gate-Probe der Ursprungs-Lane bleibt
  `~/games/.evidence/m11-props-pilz-dezimierung/pilz-dezim-probe-after-driver600.json`
  (17 Pilz feldweit, glbTris 600) — hier wurde kein Welt-/FPS-Messlauf
  geführt, nur der Build-Vertrag.
- Neue Override-Einträge: Zeile in `PROP_GLB_OVERRIDES` + bytegleiche Datei in
  `public/v2/props/override/` + md5 in dieser Doku fixieren.
