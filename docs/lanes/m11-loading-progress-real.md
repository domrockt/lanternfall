# Lane m11-loading-progress-real — Echter Initialisierungs-Fortschritt (v2 T3-Vorbereitung)

Ziel: Der Ladescreen zeigt ECHTEN Initialisierungs-Fortschritt statt des uniformen
`idx/tasks.length`. Grundlage für den späteren v2-Renderer-Boot (T3), der dieselbe
Task-Kette mit echten Progress-Meldungen füttert.

## K1: Bestandsanalyse (Stand 2026-11-29, Worktree m11-loading-progress-real)

### Wer setzt Fortschritt heute — und wie

1. **`src/scenes/Boot.ts` (Vor-Phase, `preload()`)**: zeichnet via `drawLoadingChrome()`
   Laterne + Balken-Rahmen + „0 %" — der Balken bleibt in dieser Phase bei **0**
   (`AudioSystem.preload()` lädt ~20 WAVs synchron auf die Loader-Queue, ohne
   Progress-Verdrahtung; Loader-Events werden nicht benutzt).
2. **`src/scenes/Loading.ts` (`runChunk()`)**: EIN Warmup-Task pro Frame; Fortschritt =
   `this.idx / this.tasks.length` (uniform!) → Balkenbreite `round(BAR_W * pct)` und
   `${round(pct*100)}%`. Keine Gewichtung, kein Per-Task-Callback.
3. **`src/gfx/warmup.ts` (`buildWarmupTasks()`)**: liefert 53 Tasks (gezählt via
   Inventar-Skript, `~/tmp/m11lpr/inventar.json`):
   - 32 × `glyphs-cN` (je ~67 Glyphen, winzige Chunks = **60 % der Tasks, <5 % der Arbeit**)
   - Große Ein-Tasks: `chars` (24 SPRITE_GRIDS + Char-Frames), `enemies`, `bosses`,
     `fx`, `ui-frames`, `props` (21), `icons`, `static-atlas`, `runtime-atlas`,
     `gpu-warmup` (alle Texturen!)
   - `WarmupTask` ist heute `{ label, run }` — **kein weight, kein progress**.

### Befund

- Der Balken springt 32-mal um ~1,9 % in Sekundenbruchteilen (Glyphen) und dann
  in seltenen, großen Schritten (Chars/Bosses/Atlas/GPU-Warmup) — Anzeige und
  realer Fortschritt sind stark entkoppelt (geschätzt, nicht gemessen).
- Für v2-T3 (Renderer-Boot) braucht die Kette eine Progress-Quelle pro Task:
  Tasks melden sich selbst (`onProgress`-Callback) und tragen ein Gewicht, das die
  reale Kostenstruktur widerspiegelt.

### Ziel-Aufteilung der Tasks (Gewichtungsmodell für K2/K3)

Gewichte werden **rein additiv** aus dem Texturen-Inventar abgeleitet (reine
Funktion `computeTaskWeights(tasks, inventory)` in warmup.ts, testbar ohne Phaser):

- **Inventar-Quelle**: `Object.keys(...)`-Zählungen von `SPRITE_GRIDS`, `GEN_UI`,
  `GEN_PROPS`, `GEN_TITLE`, `GLYPHS`, `PAL` — alle Module sind rein data-driven,
  keine Phaser-Abhängigkeit beim Zählen (Inventar: SPRITE_GRIDS=24, GEN_UI=2,
  GEN_PROPS=21, GEN_TITLE=4, GLYPHS=67, PAL=32).
- **Grundgewicht**: jeder Task bekommt `weight = Basis + Inventaranteil`
  (Basis-Konstante pro Task-Familie über eine statische Tabelle im warmup-Modul,
  z. B. Atlas/GPU-Tasks schwerer als Glyphen-Chunks).
- **Summe = 1** (normalisiert), Tests in K4 erzwingen Summe=1, Monotonie und
  „1.0 erst wenn alle done".
- **`WarmupTask`** erweitert um optional `weight?: number` und optional
  `progress?: (frac: number) => void` (K2); `Loading.runChunk()` meldet done-Events
  über den gewichteten Akkumulator (K3), Boot bleibt unverändert außer dass die
  Vor-Phase denselben Progress-Slot füllt, sobald sie echte Arbeit meldet
  (Aud-Preload bleibt Phase-0-Anzeige, kein Scope-Drift).
