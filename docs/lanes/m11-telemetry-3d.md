# Lane m11-telemetry-3d — Telemetrie & Renderer-Info kontextunabhängig (M11-proto-Tore)

Ziel (Briefing): Telemetrie und Renderer-Info müssen den HD-2D-/Three.js-Kontext sauber abbilden,
damit die M11-proto-Tore (60 FPS, janky < 5 % bei 300 Gegnern) am Redmi Pad mit echtem
Renderer-String belegbar sind — auch wenn die Szene nicht der Phaser-2D-Pfad ist.

## K1 — Ist-Aufnahme (Karte #14813)

Gelesen: `collectRendererInfo` (src/debug.ts), `installTelemetry`/`TelemetryCollector`/
`buildSample`/`frameStats` (src/telemetry.ts), Tests tests/telemetry*.test.ts (nur gelesen,
nicht angefasst).

### Was setzt einen Phaser-2D-Kontext voraus?

| Stelle | Datei | Phaser-Abhängigkeit | Folge im Three.js-/render3d-Kontext |
|---|---|---|---|
| `gl`-Beschaffung | debug.ts Z79 | `(game.renderer …).gl` — nur Phaser WebGL-Renderer hat `gl` | `gl = null` → `context: "none"`, `renderer: ""`, `vendor: ""` → Beleg ohne Renderer-String = ungültig (Dom-Regel) |
| `context`-Erkennung | debug.ts Z81–86 | `game.renderer.type === Phaser.CANVAS` | meldet fälschlich `"none"`/`"canvas"`, obwohl WebGL existiert |
| Textur-Inventar | debug.ts Z128–145 | `game.textures` (Phaser TextureManager) | `textures.count = 0` — für Three (THREE.Texture) nicht aussagekräftig |
| Canvas-Größe | debug.ts Z167–175 | `game.canvas`, `game.scale` (Scale-Manager) | `attrWidth/Height`, `logicalWidth/Height` = 0; `rendersDevicePixels` sinnentstellt |
| FPS-Ziel | debug.ts Z147–151 | `game.config.fps` | target/limit = 0 → `cappedAt60: false` |
| Renderer-String-Quelle Telemetry | telemetry.ts Z426 + debug.ts Z426 | `readRendererInfo()` liest Registry `lf-render-info`, die nur `installDebugApi` (Phaser) füllt | Samples ohne `renderer` — Geräte-Beleg nicht zuordenbar |
| Frame-Zeiten | telemetry.ts Z393 | `game.events.on("step")` (Phaser-Loop) | `frameMs` bleibt leer → p50/p95/max = null → janky-Auswertung unmöglich |
| `drawCalls` | telemetry.ts Z242 | `game.renderer.drawCount` (Phaser) | null (Three: `renderer.info.render.calls`, anderes Feld) |

### Was ist bereits kontextunabhängig (bleibt unverändert)?

- `frameStats(frameMs)` (telemetry.ts Z123) — reine Funktion, nimmt beliebige Frame-Dauern.
- `recordFrame(deltaMs)` (telemetry.ts Z299) — öffentliche Methode, kann aus JEDEM Loop
  (auch Three-rAF) gefüttert werden; Deckel 2 s gegen Thermik-Hitches.
- `env.dpr` via `window.devicePixelRatio` (telemetry.ts Z180) — kontextunabhängig, landet im Sample.
- `build` via `__LF_BUILD__` (vite define) — kontextunabhängig.
- `screenW/H` (Screen, nicht Canvas) — kontextunabhängig, aber kein Canvas-Drawing-Buffer.

### Lücken (K2-Bedarf, rein additiv)

1. **Renderer-String ohne Phaser:** WebGL-Info (UNMASKED_RENDERER/VENDOR, VERSION, Precision,
   MAX_TEXTURE_SIZE) direkt aus einem übergebenen `WebGLRenderingContext` lesen — dann kann
   `collectRendererInfo` denselben Code mit Phasers `gl` nutzen (bitleich) und der
   3D-Pfad/Probe mit jedem Kontext.
2. **DPR in RendererInfo:** fehlt komplett (nur im Telemetrie-Env); als Feld ergänzen.
3. **Canvas-Größe kontextunabhängig:** `attrWidth/Height` eines beliebigen Canvas + DPR
   (Drawing-Buffer), ohne `game.scale`.
4. **Telemetry-Fallback:** wenn `readRendererInfo()` nichts liefert (keine Phaser-Registry),
   Renderer-String direkt aus einem Offscreen-WebGL-Kontext lesen — Sendepfad/Sampling-Raten
   bleiben unangetastet (Budgets full/reduced/minimal wie Ist).
5. **Frame-Zeiten im 3D-Pfad:** kein Code-Änderungsbedarf — `recordFrame` + `frameStats`
   sind bereits kontextfrei; Nutzung im Lane-Doku dokumentieren (K4).

## K2 — Additive Erweiterung (Karte #14814)

Diff rein additiv; bestehende Feld-Semantik, Sampling-Raten und Budgets (full 5 s /
reduced 10 s / minimal 20 s) unverändert. Tests tests/telemetry*.test.ts nicht angefasst
(38/38 grün, `npx tsc --noEmit` rc=0).

| Änderung | Datei | 2D-Pfad |
|---|---|---|
| `readGlRendererInfo(gl)` — exported, liest VERSION/SHADING_LANGUAGE_VERSION/UNMASKED_RENDERER+VENDOR/MAX_TEXTURE_SIZE/Precision aus einem beliebigen `WebGLRenderingContext` (null → leer) | src/debug.ts | bitleich: `collectRendererInfo` nutzt exakt diese Lesung mit Phasers `gl` (identische Werte) |
| `RendererInfo.dpr` — neues Feld, `window.devicePixelRatio \|\| 1` | src/debug.ts | nur zusätzlich |
| `TelemetryEnv.canvasW/canvasH` — optionale Felder (erster Canvas im DOM, Drawing-Buffer px) | src/telemetry.ts | nur zusätzlich (0 ohne Canvas) |
| `collectStandaloneRendererInfo()` — exported, Offscreen-WebGL-Kontext, Renderer/Vendor via `WEBGL_debug_renderer_info` (Fallback `gl.RENDERER` wie lf-renderer.mjs), nie werfen | src/telemetry.ts | 2D unverändert: Registry `lf-render-info` gewinnt weiterhin; Fallback greift nur bei leerem Registry-String (render3d-Pfad) |
| `TelemetryOptions.recordFramesFromStep?: boolean` — `false` → `start()` hängt frameMs NICHT an den Phaser-Step; Frame-Zeiten via `recordFrame()` aus dem eigenen (Three-)rAF-Loop | src/telemetry.ts | Default undefined/true = Ist-Verhalten |

Nutzung im 3D-Kontext (K4-Doku-Vorlage):
1. Renderer-Info: `readGlRendererInfo(renderer.getContext())` (Three) → gleiches Format wie
   `__lf.rendererInfo()`; `collectStandaloneRendererInfo()` als Probe ohne Spiel.
2. Telemetry: `new TelemetryCollector(...)` wie Ist, `start({ recordFramesFromStep: false })`
   bzw. Option setzen, im rAF-Loop `collector.recordFrame(deltaMs)` rufen — p50/p95/max/janky
   entstehen wie gehabt in `frameStats`.

## K3 — Probe (Karte #14815)

`scripts/m11-telemetry-3d.mjs` (Muster: m10-telemetry-budget.mjs + lf-renderer.mjs):
rolldown bündelt `src/telemetry.ts`, Headless-Chromium (route-fulfill auf
`http://probe.local/?telemetry=1`) führt die gebündelten Exporte im echten WebGL2-Kontext aus.
Geprüft wird der 3D-Pfad OHNE Phaser: Spiel-Stub (events/scene/loop/renderer/canvas),
`installTelemetry(game, () => undefined, { recordFramesFromStep: false })` → Fallback auf
`collectStandaloneRendererInfo()`, 45 echte rAF-Frame-Dauern via `recordFrame()`.

**Ergebnis (alle 8 Checks PASS, rc=0):**
- Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (Vendor `Google Inc. (Intel)`, webgl2) — **kein SwiftShader** (Skript bricht sonst mit rc=1 ab).
- `sample.renderer ===` Standalone-Renderer === Page-Renderer-String (K1-Lücke 4 geschlossen).
- `frameMsP50/P95/Max = 16.7/16.7/16.8` aus rAF-Frames ohne Phaser-Step (K1-Lücke 5).
- `dpr = 1`, `canvasW/H = 1280/720` (Drawing-Buffer des Probe-Canvas, K1-Lücken 2/3).
- Qualitäts-Budget unverändert `full` (5000 ms) — K2-Anforderung „Sampling unverändert".

Beleg (Dom-Wunsch 27.11., Belege außerhalb git):
`~/games/.evidence/m11-telemetry-3d/m11-telemetry-3d-probe.json` (Kopie von
`shots/m11-telemetry-3d-probe.json`; `shots/*` ist git-ignoriert, `git add` wurde
korrekt mit „paths are ignored" verweigert → Pfad hier referenziert statt `-f`).
Skript-Edits: 2 Iterationen (Check `budgetUnchanged` → `budgetFullIst` korrigiert; Limit eingehalten).


