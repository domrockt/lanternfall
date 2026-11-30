# Lane m11-devpage-glb-404 — Dev-Page-404s der 7 gebundenen Prop-GLBs

Offener Punkt 2 der Lane m11-render3d-props-feldrand-abstand (10:10Z): auf der Mock-Dev-Page
laden 7 in `PROP_GLB_BINDINGS` gebundene Rezepte als 404→index.html (`failedLoads` in
`~/games/.evidence/m11-render3d-props-feldrand-abstand/nachher-probe.json`). Vorher-Beleg:
dieselbe Datei (7 failed-Entries, alle `<!doctype` = Dev-Server-HTML-Fallback statt GLB).

## K1 — Root-Cause je GLB (#25016)

Dev-Mechanik: die Mock-Dev-Page (`src/render3d/index.html` im vite-Dev-Server, Probe-Weg
`k4-probe.mjs` der feldrand-Lane) bedient `/v2/props/*.glb` aus `public/v2/props/` — der
dist-Kopierpfad (`planPropsGlbCopy` → `dist/v2/props/`) läuft im Dev-Server NICHT.
`public/v2/props/` enthält auf main nur die 14 GLBs des Import-Laufs
(m11-props-import-pipeline, `scripts/import-props.mjs` `PASS_IMPORTS`) — die 7 hier fehlen:

| Rezept | Rezept-JSON | Forge-GLB (neuester done-Job) | import-props PASS_IMPORTS | Ursache |
|---|---|---|---|---|
| moor-leuchtpilz | ja | ja (20261129-012946-…-c80f, 1500-Tris-Original) | **nein** — bewusst: nur die dezimierte 600-Tris-Variante (md5 8a41f3da) ist abgenommen, sie liegt als Override im Repo (`public/v2/props/override/moor-leuchtpilz.glb`) | Override-GLB existiert im Repo, wird aber nicht nach `public/v2/props/` importiert |
| moor-mooskiesel | ja | ja (20261129-012946-…-ff44, 0.9 MB) | nein | fehlt im Import-Eintrag |
| ruinen-bogen-gestuerzt | ja | ja (20261129-080617-…-2427, 2.2 MB) | nein | fehlt im Import-Eintrag |
| ruinen-brunnen | ja | ja (20261129-080617-…-bbe5, 2.5 MB) | nein | fehlt im Import-Eintrag |
| ruinen-obelisk | ja | ja (20261129-033630-…-2bc4, 1.4 MB) | nein | fehlt im Import-Eintrag (Proto-Extra, geladen via `PROP_GLB_EXTRAS`) |
| geroell-steine | ja | ja (20261130-020224-…-6fcb, 1.9 MB) | nein | fehlt im Import-Eintrag |
| geroell-platte | ja | ja (20261130-022233-…-6325, 1.7 MB) | nein | fehlt im Import-Eintrag |

Historie/Vertrag: der Import-Lauf (Bestand `docs/lanes/m11-props-import-pipeline-bestand.json`)
importierte nur art-director-PASS-Fassungen — die 6 Forge-Rezepte hier waren FAIL 2–3/5
(Asset-Sauberkeit). Die späteren Render-Lanes haben dieselben GLB-Jobs dann **bewusst
gebunden** (`PROP_GLB_BINDINGS`, tris = gemessen; `docs/lanes/m11-render3d-ruinen-bind.md`
K1-Tabelle: „die beiden FAILs betreffen Textur-/Mesh-Sauberkeit der Assets, nicht die
Bindung“; geroell via m11-render3d-geroell-bindung K3). Der Dev-Pfad (`public/v2/props/`)
ist dabei nicht nachgezogen worden — deshalb laden die Bindungen im Dev 404, im Dist
(planPropsGlbCopy, neuester Forge-Job) funktionieren sie.

Fix-Ort: `scripts/import-props.mjs` (Import-Tabelle um die 7 Rezepte erweitern, leuchtpilz
aus dem Repo-Override statt aus der Schmiede — md5-Vertrag 8a41f3da), NICHT `propsGltf.ts`
(Bindung korrekt) und nicht der dist-Kopierpfad (Verhalten unverändert).

## K2 — Fix: Import-Einträge + GLBs ins Dev-Verzeichnis (#25017)

## K3 — Test + Abnahme (#25018)
