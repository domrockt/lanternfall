# Lane m11-render3d-props-dist-404 — Prop-GLBs im Dist-Build liefern (2026-11-29)

## Befund (Anlass)

Merge-Abschnitt `docs/lanes/m11-render3d-ground-detail.md` (Z. ~129): „Props-GLB 404en
im Probe-Dist-Build und laufen auf Fallback-Instanzen (Fallback 105)“. Der zweite
Vite-Build-Entry `dist/render3d` (Lane m11-render3d-build-entry, gemergt) lieferte die
Prop-GLBs nicht — im Dist-Lauf liefen ALLE gebundenen Schmiede-Requisiten auf
Fallback-Instanzen. Im Dev-Server war der Pfad sauber.

## Ursache (K1/K2-Analyse)

Zwei gestapelte Ursachen:

1. Der zweite Build-Pass setzt bewusst `publicDir: false` (public/ gehört zur
   Phaser-Entry) — `public/v2/**` landete nicht in der render3d-Asset-Subtree.
2. Entscheidend: die Prop-GLBs liegen **gar nicht im Repo** — `public/v2` enthält nur
   `bosses/`. Die Schmiede-GLBs liegen in `~/.assetforge/done/<job>/<rezept>.glb` und
   werden im Dev-Beleg per Playwright-Route-Interception serviert
   (`scripts/m11-render3d-props-probe.mjs`). Im Dist-Lauf fehlte diese Route völlig:
   `fetch("/v2/props/<rezept>.glb")` → HTTP 404 → Fallback.

`src/render3d/propsGltf.ts` (Loader, `PROP_BASE_URL = "/v2/props"` absolut → Server-Root
der dist-Bedienung) ist korrekt und blieb unberührt.

## Fix (K2, nur vite.config.ts)

`buildRender3dEntry` (zweiter Pass) kopiert nach dem HTML-Move die **geladenen**
Rezepte aus der Schmiede nach `dist/v2/props/` (Server-Root, passt zur absoluten
`PROP_BASE_URL`):

- `PROP_GLB_RECIPES` = 4 × `PROP_GLB_BINDINGS` (moor-mooskiesel, moor-leuchtpilz,
  moor-mooskissen, ruinen-grab) + 2 Proto-Extras (moor-baum-totholz,
  moor-laternenpfahl);
- `planPropsGlbCopy()` (rein, exportiert): je Rezept die **neueste** Schmiede-Ausgabe
  (`<forgeDir>/<job>/<rezept>.glb`, Jobs absteigend nach Zeitstempel-Präfix);
  Forge-Verzeichnis fehlt (Export-/CI-Maschine) → stiller Skip, Build bleibt rc=0
  (Override: `LF_ASSETFORGE_DONE`).
- Kopie läuft im `closeBundle` des zweiten Passes; die Phaser-Entry (`dist/`-Wurzel,
  `dist/assets/**`, `dist/index.html`) wird nicht angetastet. `package.json`, `src/**`
  und der Phaser-Entry-Bewertungspfad sind unangetastet.

## Vorher/Nachher (K1/K4, Probe `scripts/m11-render3d-dist-probe.mjs`)

Probe: bedient `dist/` per HTTP (python3 http.server, Muster
m11-render3d-build-probe.mjs), lädt `dist/render3d/index.html`, sammelt HTTP-404s der
Asset-Requests + `window.__lf3d.propsReady` + Renderer-String + Phaser-Output-Manifest.

| Kennzahl | Vorher (K1) | Nachher (K4) |
|---|---|---|
| HTTP-404s Asset-Requests | 6 (`/v2/props/*.glb`) | **0** |
| `propsStatus.failed` | 6 Rezepte (HTTP 404) | **0** |
| `propsStatus.loaded` | 0 | **6/6 gebundene Rezepte** |
| `glbInstances` | 0 | **51** |
| `fallbackInstances` | 105 | 78 — nur `ruin_fence`/`ruin_wall` (keine GLB-Bindung vorgesehen, Design; in `tests/render3d-props-bind.test.ts` gepinnt) |
| Renderer-String | Mesa Intel RPL-S (iGPU, kein SwiftShader) | Mesa Intel RPL-S (iGPU) |
| Phaser-Output-Manifest | 48 Dateien | **48/48 bitgleich** (Stamp-/Asset-Ref-Normierung, Muster „48/48 nach Stamp-Normierung“ der Lane m11-render3d-build-entry) |

Abnahme-Shot: `shots/abnahme/m11-render3d-props-dist-404-after-960x540.png` — echte
Schmiede-Requisiten sichtbar (GLB-Baum mit Moos-Sockel, Leuchtpilz-Cluster statt
Platzhalter-Klötzen); `renderer.info.render`: calls 18→22, tris 34 796→182 670.

Belege (SSOT, außerhalb des Repos):
`~/games/.evidence/m11-render3d-props-dist-404/{before,after}.json` (+ `before-960x540.png`),
Kopien als Briefing-Pfade `shots/m11-render3d-props-dist-404-{before,after}.json`
(gitignored). Build-/Probe-Logs: `~/tmp/m11-render3d-props-dist-404-*.log`.

## Guard (K3)

`tests/render3d-dist-assets.test.ts` (5/5): Kopier-Plan gegen Fake-Forge im tmp
(neuester Job gewinnt, Ziel `dist/v2/props`), missing-/Forge-frei-Vertrag (stiller
Skip bleibt möglich), Rezept-Vertrag gegen `PROP_GLB_BINDINGS` (neuer Binding-Eintrag
ohne Kopierlisten-Eintrag schlägt an — genau die Befund-Klasse dieser Lane),
Konfig-Pin (Kopie im zweiten Pass, `publicDir: false` bleibt). Import von
`vite.config.ts` über berechneten Specifier — die Datei liegt außerhalb des
tsconfig-Graphen („include“: src/tests, keine Node-Types).

## Abnahme

- `npm run build` rc=0 ✓ (Log: „6 Prop-GLBs nach dist/v2/props kopiert“)
- Dist-Probe: 0 fehlende Assets, alle gebundenen Rezepte echte GLB-Bindungen ✓
- Phaser-Entry bitgleich gegen Vorher (48/48 im Probe-JSON) ✓
- `npx tsc --noEmit` rc=0 ✓, `npm test` 309 Dateien / 3294 Tests grün ✓
- Renderer-String im Beleg: Mesa Intel RPL-S (kein SwiftShader) ✓
- Grenzen gehalten: nur `vite.config.ts` + eigene Probe/Test/Doku/Shots; `src/**`
  unberührt ✓

## Mess-Skript-Iterationen (Argus-Regel, ehrlich)

4 Edits an der Probe: 1× Cleanup, 3× Instrument-Normierung (Stempel-/g+test()-Drift;
Asset-Hashes in Dateinamen kaskadieren aus dem Build-Stempel in Chunk-Referenzen —
verifiziert: 2 Builds am selben Commit unterscheiden sich AUSSCHLIESSLICH im
Build-Stempel, der stempeltragende `debug-*.js`-Chunk ist nach Normierung
byte-identisch). Danach eingefroren; beide Proben (before/after) mit dem finalen
Skript gemessen. 1 transienter Server-Start-Fehler in Probe 4 → Zyklus wiederholt
statt gepatcht.

## Offene Punkte / Bedarf

1. **Dev-Parität (Vorschlag, nicht Teil dieser Lane):** `/v2/props` könnte dauerhaft
   über einen kleinen vite-dev-Middleware/Plugin aus der Schmiede serviert werden —
   dann bräuchten Dev-Probes keine Route-Interception mehr. Bedarf melden, falls
   gewünscht.
2. **GLB-Größe im Dist:** 6 GLBs ≈ 10 MB in `dist/v2/props/` — für den APK-Pfad
   akzeptabel (Assets, kein JS), Größen-Hinweis für die Device-Messungen
   (m11-proto-device) dokumentiert.
3. Befund-Verifikation: die Nachher-Zahlen gelten für die dist-Bedienung über
   Server-Root (wie in den Probes und der APK-Pipeline). Falls ein künftiger
   Consumer `dist/render3d` unter einem SUB-Pfad bedient, zeigt `PROP_BASE_URL`
   (absolut) weiterhin auf den Server-Root — dann wäre `dist/v2/props` weiterhin
   korrekt platziert.
