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
