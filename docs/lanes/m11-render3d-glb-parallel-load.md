# Lane m11-render3d-glb-parallel-load — GLB-Verbrauch überlappen (Inflight-Dedup in propsGltf.ts)

Ziel: sauberer Hebel aus m11-render3d-ladezeit-v2 (dort K2, „Nicht gewählt“ dokumentiert): die
15 Prop-GLB-Fetches werden in `PropFieldGltf` (`src/render3d/propsGltf.ts`) SEQUENZIELL konsumiert
(`await loadGlb` je Typ/Extra). Der gemergte Preload-Hebel der ladezeit-v2-Lane in `src/render3d/main.ts`
(`propGlbPreloadUrls`/`planPreloadBatches`/`runPreload`, 2 Batches à 8, Commit 362e6be6) bleibt
UNANGETASTET und wirkt weiter — diese Lane implementiert den Verbrauchs-Fix: alle `loadGlb`-Aufrufe
starten sofort (bestehender `glbCache` = Inflight-Dedup teilt Fetch+Parse), der deterministische
Build-Loop awaited nur noch die geteilten Promises. KEIN Diff an `main.ts` oder `props.ts`.

Dateien (Disponent): `src/render3d/propsGltf.ts`, `scripts/m11-glb-parallel-load-probe.mjs`,
`tests/render3d-glb-parallel-load.test.ts`, diese Doku, `shots/abnahme/m11-glb-parallel-load-*.png`.

## Setup / Methode

- Host-iGPU-Messung (K1/K4): `node scripts/m11-glb-parallel-load-probe.mjs --host --starts 3
  --out ~/games/.evidence/m11-render3d-glb-parallel-load/<vorher|nachher>-host.json`
  (Muster m11-ladezeit-v2-probe.mjs; dist/render3d?sim=bind&res=host, 3 Kaltstarts).
- Definition „bereit“: `readyRendererMs` = `window.__lf3d`; `readyAssetsMs` = zusätzlich
  `props.ready` + `bosses.ready()` settled. Renderer-Pflicht: GPU-String je Start im JSON
  (kein SwiftShader).
- Kein flock (keine FPS/Echtzeit-Messung). Gerät (K4) nur wenn frei (`dom_playing`-Sperre
  respektiert, max. 3 Versuche, sonst ehrlich „blocked“).

## K1 — Vorher-Baseline (#21804)

- Beleg: `~/games/.evidence/m11-render3d-glb-parallel-load/vorher-host.json`
- 3 Kaltstarts, Renderer je Start `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`:
  - assets settled: 2945 / 2490 / 2518 ms → **Median 2518 ms**
  - renderer ready: 1096 / 776 / 735 ms
- Lade-Posten props-glb: 30 Resource-Entries (15 Preload-Fetches + 15 loadGlb-Fetches als
  HTTP-Cache-Treffer, Stand ladezeit-v2-Mechanismus), ~3,3–5,3 s summierte Dauer — der
  sequenzielle Verbrauch (`await loadGlb` je Typ/Extra) serialisiert Fetch+Parse.
- Referenz ladezeit-v2 (gleiche Methode): Vorher 2847 ms, Nachher mit Preload 2632 ms (Median).
- **Befund JS-Fehler:** je Start 2 Konsolen-Fehler `THREE.WebGLProgram: Shader Error … 'vWorld'`
  (Fragment-Shader kompiliert nicht). PRE-EXISTING auf diesem Branch-Stand (Vorher-Baseline VOR
  der Änderung gemessen, Datei liegt außerhalb meines Claims) — kein JS-Exception, kein
  Lane-Hebel; Beleg im Vorher-JSON. K4 prüft, ob sich die Zahl ändert (sollte: 2).

## K2 — Implementierung (Overlap-Verbrauch) (#21805)

- `src/render3d/propsGltf.ts` (einziger Diff, nur Lade-Pfad):
  - `startGlbLoads(recipes)`: startet ALLE `loadGlb`-Aufrufe (11 Bindings + 4 Extras) SOFORT —
    der bestehende `glbCache` wirkt als Inflight-Dedup (je Rezept genau ein Fetch+Parse, auch
    über parallele Verbraucher hinweg).
  - `build()`: der deterministische Build-Loop (sortierte TypeIds, dann Extras-Reihenfolge)
    awaited nur noch die geteilten Promises — Fetch+Parse der 15 GLBs überlappen statt zu
    serialisieren. Meshes/Status-Reihenfolge unverändert (kein Render-/Verhaltens-Change).
  - `PropsStatus.failedLoads`: geschluckte Ladefehler werden GEZÄHLT (nicht still), deterministisch
    (== `failed.length`, da je Typ/Extra genau ein Eintrag).
- KEIN Diff an `main.ts` (Preload der ladezeit-v2-Lane bleibt unberührt) und KEIN Diff an
  `props.ts`. Commit 13fc1f18.

## K3 — Gepinnte Tests (#21806)

- `tests/render3d-glb-parallel-load.test.ts` (4 Tests, Commit aafa49b1):
  1. **Dedup + Inflight-Wiederverwendung:** zwei PARALLELLE `PropFieldGltf`-Verbraucher — je
     Rezept-URL genau 1 fetch (15 URLs), beide `ready` mit identischem `loaded`-Umfang.
  2. **Overlap:** Fetch-Stub mit Gate — alle 15 Fetches sind ANGESTARTET, bevor irgendein
     Parse-Abschluss (sequenzieller Verbrauch hätte vor dem ersten Parse-Abschluss genau 1).
  3. **Fehlerverhalten:** 15×404 → kein Wurf, `failedLoads == failed.length == 15`,
     `glbInstances 0`, Fallback-Meshes belegen das Feld (v1-Lektion).
  4. **Determinismus:** gleicher Fetch-Stub ⇒ bitgleicher Status-JSON (kein NaN/undefined).
- Erfolgspfad über minimalen echten GLB-Buffer (Dreieck-Mesh), den `GLTFLoader.parseAsync`
  wirklich parst — kein Mock des Loaders.
- Bestehende gepinnte Props-Bindungs-Tests (u. a. mond-rim-Bindung) bleiben grün; Full-Suite
  391 Dateien / 4120 Tests grün (K3), tsc rc=0, `npm run build` rc=0.

## K5 — Lane-Abschluss (#21808)

- **Ergebnis:** Vorher → Nachher (Median assets settled, Host-iGPU, gleiche Methode):
  **2518 → 1602 ms (−36,4 %)**; gegenüber dem ladezeit-v2-Stand (2632 ms, nur Preload-Hebel)
  **−39,2 %** — Ziel „≥ 5 %“ klar übertroffen. Gerät (Redmi Pad Pro, Adreno 710):
  Median **7665 ms** vs. ladezeit-v2-Geräte-Nachher 8427 ms → **−9,0 %** zusätzlich.
- **Hebel:** Overlap des Verbrauchs — der sequenzielle `await loadGlb`-Loop serialisierte
  Fetch+Parse der 15 GLBs (~1,2 s Vorher-Befund ladezeit-v2); Preload (main.ts, unverändert)
  macht die Fetches zu Cache-Treffern, der Overlap parallelisiert den Rest (Parse/Extraktion).
- Belege: `~/games/.evidence/m11-render3d-glb-parallel-load/{vorher,nachher}-host.json`,
  `nachher-device.json` (Renderer-String je Start; Host = Mesa Intel RPL-S, kein SwiftShader).
- **Offene Punkte / Hinweise:**
  - Pre-existing Konsolen-Shaderfehler (`THREE.WebGLProgram … 'vWorld'`, Fragment-Shader) auf
    Host: außerhalb des Claims (Water/Post-Shader-Kette), Basis-Vorher-Beleg im K1-JSON.
  - Geraete-APK fehlen 5 Prop-GLBs (404, identisch ladezeit-v2-Befund) — APK-Rebuild-Thema,
    nicht Lade-Pfad.
  - `startGlbLoads` bleibt modul-intern (kein Export nötig; Tests via fetch-Stub).

## K4 — Nachher-Messung (#21807)

- **Host-iGPU** (Beleg: `~/games/.evidence/m11-render3d-glb-parallel-load/nachher-host.json`):
  3 Kaltstarts, Renderer je Start `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`:
  - assets settled: 2026 / 1602 / 1501 ms → **Median 1602 ms**
  - **vs. Vorher (K1, gleiche Methode): 2518 → 1602 ms = −36,4 %** — Ziel „≥ 5 % unter dem
    ladezeit-v2-Stand“ klar übertroffen (ladezeit-v2 Nachher 2632 ms → −39,2 %).
  - props-glb weiterhin 30 Resource-Entries (15 Preload + 15 Cache-Treffer des loadGlb-Pfads),
    summierte Dauer 9,2–16,2 s nur noch im Parallel-Fenster statt sequenziell konsumiert.
  - Konsolen-Fehler: 1 je Start (`THREE.WebGLProgram … 'vWorld'`, derselbe pre-existing
    Shader-Kompilierfehler wie K1 — kein JS-Exception, kein Lade-Pfad-Bezug).
- **Geraet (Redmi Pad Pro, 1. Versuch von max. 3 — sofort frei, `dom_playing=false`), Beleg:
  `~/games/.evidence/m11-render3d-glb-parallel-load/nachher-device.json`:** 3/3 Kaltstarts,
  Launch 200, Renderer `Adreno (TM) 710`:
  - readyRendererMs: 6391 / 6090 / 5761 ms (Median 6090)
  - **readyAssetsMs: 8416 / 7665 / 7489 ms (Median 7665 ms)** — vs. ladezeit-v2 Geraete-Nachher
    (Median 8427 ms, deren Hebel war nur der Preload): **−9,0 %** zusätzlich durch den
    Verbrauchs-Fix. Ziel < 15 s Kaltstart weiter unterschritten.
  - Konsolen-404s (favicon + 5 Prop-GLBs im APK): pre-existing Inhaltslücke des älteren APKs,
    identisch zur ladezeit-v2-Doku; 0 JS-Exceptions.
  - Resource-Timing am Geraet: `resources: undefined` (bekannte Probe-Limitierung, siehe
    ladezeit-v2 K4-Supplement — Skript-Edit-Limit nicht ausgereizt, Zahlen über die zwei
    ready-Marker hinreichend belegt).

## K5 — Lane-Abschluss (#21808)

abgeschlossen — siehe oben.
