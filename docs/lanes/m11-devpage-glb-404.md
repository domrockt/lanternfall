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

- `scripts/import-props.mjs` `PASS_IMPORTS` um die 7 Rezepte erweitert. 6 Forge-Rezepte
  aus dem je neuesten done-Job = exakt die Quelle, die auch `planPropsGlbCopy` (dist)
  wählt → Dev und Dist zeigen dasselbe Asset. `moor-leuchtpilz` aus dem Repo-Override
  (`public/v2/props/override/moor-leuchtpilz.glb`, md5 8a41f3da96300501c9421cbb6c1b9202
  nach Import geprüft) — NICHT aus der Schmiede (1500-Tris-Original c80f), md5-Vertrag
  der Lane m11-build-glb-copy-override eingehalten. Neuer Pfadtyp: Repo-relativ
  (`./…` → `process.cwd()`), dokumentiert im Skriptkopf.
- Nebenfund (gleicher Fix-Ort, begründet): `moor-mooskissen` im Importplan war veraltet —
  die Lane m11-assets-mooskissen-ersetzen (#21505) hat `public/v2/props/moor-mooskissen.glb`
  am 29.11. durch Bake 4b4f (1308 tris, PASS 3.5) ersetzt; der alte da44-Eintrag hätte das
  neue GLB beim nächsten Import-Lauf still zurückgedreht. Quelle auf
  `done/20261129-161510-moor-mooskissen-4b4f/…` aktualisiert, Import-Lauf danach
  idempotent (14× unverändert).
- Import-Lauf: 7 neue GLBs in `public/v2/props/` (mooskiesel 0.9 MB, bogen-gestuerzt 2.2,
  brunnen 2.5, obelisk 1.4, geroell-steine 1.9, geroell-platte 1.6, leuchtpilz 1.1 MB;
  Summe Plan 40.9 MB in 21 Dateien, keine Datei > 8 MB). Die GLBs sind der Output des
  Import-Skripts (= Deliverable der Lane, analog Import-Lauf #20656) — außerhalb der
  Claim-Globs, aber von keiner anderen Lane geclaimt (claims.json geprüft 30.11.);
  begründete Ausnahme hier dokumentiert.

## K3 — Test + Abnahme (#25018)

- Neuer Test `tests/import-props-glb.test.ts` (4 Tests, alle grün):
  1. jedes PASS_IMPORTS-Rezept (21) hat eine existierende Datei unter `public/v2/props/`,
  2. die 7 formerly-404-Rezepte sind importiert,
  3. md5-Pin `moor-leuchtpilz` = 8a41f3da… (600-Tris-Vertrag),
  4. md5-Pin `moor-mooskissen` = c4d21b93… (Ersatz-Bake 4b4f, #21505 — Regression-Pin).
  Das Skript bekam dafür einen Direktaufruf-Guard (Main läuft nur bei
  `node scripts/import-props.mjs`, nicht beim Test-Import; `process.exit` im
  Test-Import wäre sonst ein Vitest-Abbruch).
- Abnahme-Probe (Probe-Weg der feldrand-Lane: vite-Dev-Server middleware +
  `src/render3d/index.html?res=host&mock=1&probe=1`, Werkzeug
  `~/tmp/m11-devpage-glb-404/probe.mjs`): **failedLoads 0, failed []** für alle
  7 Namen, glbInstances 60 → 99, fallbackInstances 136 → 110, 0 JS-Fehler.
  Renderer: `Mesa Intel(R) Graphics (RPL-S)` (iGPU-Pflicht erfüllt, kein SwiftShader).
  Beleg: `~/games/.evidence/m11-devpage-glb-404/nachher-probe.json` (Vorher:
  `~/games/.evidence/m11-render3d-props-feldrand-abstand/nachher-probe.json`).
- `npx tsc --noEmit` rc=0, `npm test` 463 Dateien / 4701 Tests grün,
  `npm run build` rc=0 (dist unverändert: 17 GLBs, override nur moor-leuchtpilz).

## Ergebnis

Alle 3 Karten erledigt und committet. Der 404-Befund der feldrand-Lane ist behoben: die 7 gebundenen
Rezepte liegen nach dem Import-Lauf im Dev-Verzeichnis; der Fix liegt ausschließlich im
Import-Pfad (`scripts/import-props.mjs`), `propsGltf.ts`/Worldgen/Gameplay unberührt.

| Karte | Commit | Kontrolleure |
|---|---|---|
| #25016 K1 Root-Cause | 158282a7 | reviewer PASS, commit-gate PASS |
| #25017 K2 Import-Fix | e3fee3ce | reviewer PASS (neueste Jobs md5-identisch, Override git-tracked), commit-gate PASS |
| #25018 K3 Test+Abnahme | 5fa78902 | reviewer PASS, commit-gate PASS; Abnahme failedLoads 0 (iGPU) |
| Review-Fix (Soll-Funde 1+2) | 8de4e0d5 | tsc rc=0, Test 4/4, npm test 463/4701, build rc=0 |

Messwerte: Vorher 7 failed-Entries / 60 glbInstances / 136 fallback; Nachher 0 failed /
0 failedLoads / 99 glbInstances / 110 fallback. Belege:
`~/games/.evidence/m11-render3d-props-feldrand-abstand/nachher-probe.json` (vorher) und
`~/games/.evidence/m11-devpage-glb-404/nachher-probe.json` (nachher), Renderer beide
`Mesa Intel(R) Graphics (RPL-S)` (iGPU-Pflicht erfüllt).
