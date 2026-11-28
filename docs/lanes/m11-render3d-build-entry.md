# Lane m11-render3d-build-entry (2026-11-28)

Bedarf: m11-proto-spike 21:5xZ (K5) + m11-proto-device 22:1xZ (K1) — `vite build` baute nur die
Phaser-Entry; `src/render3d/index.html` war dev-only, damit gab es keinen Build-/APK-Pfad für den
3D-Entry und die Geräte-Messung (Stufe A/B) konnte strukturell nicht laufen.

## K1 — zweiter Build-Entry `dist/render3d/index.html`

**Lösung: separater zweiter Build-Pass statt zweiter Vite-Input im selben Lauf.** Begründung
(Voruntersuchung, 2 verworfene Varianten, Beleg in `~/games/.evidence/m11-render3d-build-entry/phaser-bitgleich.json`):

- Variante A (HTML als zweiter Input, `rolldownOptions.input`): Vite extrahiert den
  `modulepreload-polyfill` als gemeinsamen Chunk beider Entries → 13 Phaser-Dateien abweichend.
- Variante B (`src/render3d/main.ts` als JS-Entry + handgeschriebenes HTML): gfx-Chunk verliert 6 Bytes
  (Minifier-Alias/Import-Reihenfolge), 12 Dateien abweichend.
- Variante C (genommen): Phaser-Build läuft unverändert als einziger Input; ein Plugin
  (`lf3dEntryBuildPlugin`, `closeBundle`) baut `src/render3d/index.html` danach isoliert in
  `dist/render3d/` (eigenes outDir, `publicDir: false`), das HTML wird von
  `dist/render3d/src/render3d/index.html` auf `dist/render3d/index.html` verschoben und die
  Asset-URLs korrigiert (`../../assets` → `./assets`). render3d teilt keine Module mit dem
  Phaser-Graph → kein Ripple.

**Bedingung:** `src/render3d/**` gehört zur Merge-Area m11-proto-spike und liegt auf main noch nicht.
Der zweite Pass aktiviert sich per `existsSync` automatisch, sobald m11-proto-spike gemerged ist —
Merge-Reihenfolge egal, `npm run build` bleibt in jedem Zwischenstand rc=0.

**Vorher/Nachher (Base-Kopie = Worktree + Overlay `src/render3d` aus m11-proto-spike, three@0.187.0):**

- Vorher (Original-Config): 48 dist-Dateien, nur Phaser-Entry.
- Nachher (K1-Config): 48 Phaser-Dateien **bitgleich nach Stamp-Normierung** + neu
  `dist/render3d/index.html` + `dist/render3d/assets/render3d-*.js`.
  Der `__LF_BUILD__`-Stamp (Commit + Build-Zeit in `debug`-Chunk, kaskadierend in `Run`/`index`/
  `index.html`-Hash-Referenzen) variiert zwischen JE zwei Builds auch ohne Änderung — Kontrolle per
  Byte-Diff: einziger Inhaltsunterschied ist der Stamp selbst (Beleg: phaser-bitgleich.json,
  `ersteDifferenz`-Kontexte + `~/tmp/m11-render3d-build-entry/build-*.log`).

## K1b — px-Faktor-Schalter für Proto-Stufen A/B

`LF_3D_PX` als Build-Parameter (Umgebungsvariable), umgesetzt als Build-Transform-Plugin in
`vite.config.ts` — **ohne jede Änderung an `src/render3d/**`** (Merge-Area proto-spike):

- unset / `LF_3D_PX=1`: intern 640×360 → 32 Texel/m (Stufe A, identisch zum dev-Stand).
- `LF_3D_PX=2`: intern 1280×720 → 64 Texel/m (Stufe B; gleiche Welt-Ausdehnung, doppelte Texeldichte,
  da main.ts die Texelgröße aus `LOW_RES_H` + fester Kamera ableitet). Beleg: render3d-Chunk enthält
  1280/720 statt 640/360 (`~/tmp/m11-render3d-build-entry/build-px2.log`).
- sonstige Werte: harter Build-Fehler rc=1 ("nicht unterstützt", `build-px3.log`); bricht auch hart,
  wenn das Quelltext-Muster (`const LOW_RES_W = 640;` / `const LOW_RES_H = 360;`) nicht mehr passt —
  kein stilles Verhalten.

Hinweis: ein Query-Param zur Laufzeit ist ohne Griff in `src/render3d/main.ts` nicht möglich.
Langfristig sollte proto-spike `?px=2` in main.ts lesen und der Build-Transform kann entfallen
(Vorschlag, kein Fremdgriff dieser Lane).

## K2 — Probe auf der dist-Ausgabe

`scripts/m11-render3d-build-probe.mjs` (Claims: verify-3d.mjs + m11-proto-device.mjs bewusst
ausgespart — Lane m11-proto-device). Headless Chromium lädt **dist/render3d/index.html** per HTTP
(nicht dev), rendert ≥ 5 s, zählt rAF-Frames, sammelt JS-/Console-Fehler, liest den
WebGL-Renderer-String, macht einen Screenshot; Kontrolle: Phaser-Entry bootet auf derselben dist.

Probe-Lauf (flock `/home/ai/games/.lf-perf.lock`, Stufe A, Overlay-Build): **PASS**

- 0 JS-/Console-Fehler, render3d gebootet, 301 rAF-Frames / 5 s (~60 FPS)
- Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — iGPU, kein
  SwiftShader/llvmpipe (Pflicht erfüllt)
- lowRes 640×360 (Stufe A korrekt), Phaser-Entry bootet ebenfalls mit 0 Fehlern
- JSON: `~/games/.evidence/m11-render3d-build-entry/probe.json`

## K3 — Belege

- Screenshot (Sichtprüfung: Terrain, 600 Enemy-Billboards, Laterne, Props, Statuszeile
  "calls 18 tris 17440"): `shots/abnahme/m11-buildentry-1280x720.png` (im Commit)
- dist/render3d-Dateiliste: `~/games/.evidence/m11-render3d-build-entry/dist-liste-nachher.txt`
  (`dist/index.html`, `dist/render3d/index.html`, `dist/render3d/assets/render3d-*.js`)
- Alle Build-/Probe-Logs: `~/tmp/m11-render3d-build-entry/`

## Abnahme

- `npm run build` rc=0 (Worktree ohne src/render3d: nur Phaser-Entry, Output bitgleich; Overlay:
  beide Entries) ✓
- `dist/render3d/index.html` + Assets vorhanden ✓
- Probe: 0 JS-Fehler + Renderer-String (iGPU) belegt ✓
- Phaser-Entry-Output bitgleich (48/48 nach Stamp-Normierung) ✓
- Suite grün: 252 Test Files / 2709 Tests PASS (`npm test`, `~/tmp/m11-render3d-build-entry/test.log`) ✓

## Bedarfsmerke

1. **m11-proto-device EINMAL neu anstoßen** (nach Merge dieser Lane UND m11-proto-spike): Bedarf (1)
   ist damit gedeckt — Build-Pfad für den render3d-Entry (`dist/render3d/index.html`) + px-Schalter
   (`LF_3D_PX=2 npm run build` für Stufe B). Messprotokoll steht in deren Lane-Doku
   (docs/lanes/m11-proto-device.md). Bedarf (2) Lane-APK bauen+installieren bleibt bei Vera
   (ops/escalations.md 21:5xZ). Kein doppelter /install-Versuch.
2. **Vorschlag an m11-proto-spike:** px-Faktor langfristig als Query-Param in
   `src/render3d/main.ts` lesen (z. B. `?px=2`), dann kann der Build-Transform in vite.config.ts
   entfallen. Bis dahin arbeitet der Schalter ausschließlich über den Build-Output.
3. m11-proto-spike K5 (device-probe): Bedarf (1) gleichermaßen gedeckt; Bedarf (2) Geräte-Fenster
   (Spieler-Sperre) bleibt unverändert.
