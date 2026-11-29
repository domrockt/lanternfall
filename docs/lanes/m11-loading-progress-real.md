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

## K2: Gewichte + Progress-Callback (Commit c66b65d1)

`src/gfx/warmup.ts`, rein additiv (bestehende Tasks unverändert, nur neue
optionale Felder + neue Exporte):

- `readWarmupInventory()`: Inventar-Zählung (SPRITE_GRIDS/GEN_UI/GEN_PROPS/
  GEN_TITLE/GLYPHS/PAL) als reine Funktion — keine Phaser-Abhängigkeit.
- `computeTaskWeight(label, inv)` / `computeTaskWeights(labels, inv)`:
  ROH-Gewicht pro Task-Familie (Basis + Inventaranteil), normalisiert auf
  Summe = 1 (Restkorrektur auf dem letzten Task, damit die Summe exakt stimmt).
- `WarmupTask.weight?: number`, `WarmupTask.progress?: (frac) => void`.
- `createProgressTracker(weights)`: gewichteter Akkumulator mit Vertrag
  Monotonie + 1.0 erst wenn alle Tasks frac=1 gemeldet haben;
  `onTaskProgress(taskIndex, frac)` liefert den Gesamtwert 0..1.
- `buildWarmupTasks(this, onProgress?)`: leitet Gewichte aus dem Inventar ab
  und hängt jedem Task seinen progress-Callback an; der `gpu-warmup`-Chunk
  meldet echten Zwischenfortschritt pro Textur (`(i+1)/keys.length`).

## K3: Loading/Boot-Anbindung (Commit ea8cf81c)

- `src/scenes/Loading.ts`: `runChunk()` meldet Task-done über den Tracker,
  der Balken folgt `tracker.onTaskProgress(idx, 1)` statt `idx/tasks.length`;
  `renderChromeProgress()` klemmt auf 0..1. Neuer gemeinsamer Chrome-Anker
  `drawLoadingChrome()`/`renderChromeProgress()` (aus m10-loadscreen-continuity).
- **Fix nach Reviewer-FAIL Runde 1 (Commit cd9113a5):** der done-Bericht stand
  NACH `this.idx++` — Task 0 wurde nie gemeldet, der letzte Bericht (idx = N)
  ging ins Leere (Endstand 1 − w₀ ≈ 99 %, nie exakt 100 %) und der gpu-warmup-
  Task galt schon als done, bevor er seine echten Zwischenfracs meldete (die
  der Tracker dann als No-op verschluckte). Bericht läuft jetzt VOR dem
  Inkrement; Regressionstest in tests/loading-progress.test.ts sichert das
  Muster ab (inkl. Gegenprobe, die das Bug-Muster als <1.0 fängt) plus
  Quelltext-Reihenfolge-Check. Zusätzlich Reviewer-N1: `barFill.clear()`
  vor dem Fill (keine akkumulierenden Graphics-Kommandos).
- `src/scenes/Boot.ts`: die Vor-Phase (WAV-Preload) füllt denselben
  Progress-Slot mit dem echten Phaser-Loader-Fortschritt (`loader.progress`),
  danach übernimmt die Ladeszene — identische Anker, kein Stil-Sprung.
- Fremd-Touch (dokumentiert): `tests/loading-warmup.test.ts` Guard-String
  `'buildWarmupTasks(this)'` → `'buildWarmupTasks(this,'` — nur Signatur-Anpassung,
  Verdrahtung unverändert.

## K4: tests/loading-progress.test.ts NEU (Commit d2463b1f)

9 Tests, ohne Phaser-Laufzeit (Tracker/Weights sind reine Funktionen):
Gewichtssumme exakt 1, Monotonie bei beliebiger Melde-Reihenfolge,
1.0 erst wenn alle Tasks done (auch out-of-order), gpu-warmup-Progress-
Verdrahtung (Zwischenfracs fluessen gewichtet ein).

## K5: Screenshot-Belege + Boot-Pfad (Commit siehe Board)

Belege in `shots/abnahme/m11-loading-progress-real-{early,mid,done}.png`
(960×540, Seed 123, ein Lauf; RAW + JSON in `~/games/.evidence/m11-loading-progress-real/`):

- **früh: 65 %** — direkt nach Warmup-Task 1/53. Der zweite Task (chars) trägt
  ~65 % Gewicht (Reihenfolge nach Sichtbarkeit), 65 % ist damit der früheste
  sichtbar unterschiedliche Ladeszene-Zustand — konsistent über 5 Läufe
  (CDP-Screencast und Screenshot-Polls zeigten alle als ersten Frame 63–65 %).
- **mittel: 85 %** (nach Task 30/53), **fertig: 100 %** (alle 53 Tasks done,
  Balken komplett voll — erst durch den K3-Fix Reviewer-FAIL R1 erreicht der
  Balken exakt 100 %, vorher Endstand 99 %). Übergang zum Titel sichtbar sauber.
- **Boot-Vorphase: „LADE MOOR“ 0 % → 100 %** (WAV-Loader-Progress, gleicher
  Chrome) — Beleg-JPGs in `.evidence/`.
- Boot-Pfad: **0 JS-Fehler** in allen Aufnahme-Läufen (pageerror + console.error).

Aufnahme-Methode: CDP `Page.captureScreenshot` bei Task-Marken mit CPU-Throttle 2×
(Screencast liefert im gedrosselten Boot kaum Frames; Playwright-Screenshots ~1,4 s
Verzögerung). Aufnahme-Skript als Werkzeug in `~/tmp/m11lpr/`, nicht im Repo.

## Ergebnis / Verbleib

- Ladescreen zeigt echten, gewichteten Initialisierungs-Fortschritt statt
  uniformem `idx/53`; die Task-Kette meldet sich selbst per `progress`-Callback —
  Grundlage für den v2-Renderer-Boot (T3), der dieselbe Kette mit echten
  Progress-Meldungen füttert.
- Offener Punkt für T3: die Gewichts-Basistabelle ist eine statische Heuristik
  (Basis + Inventaranteil); wenn T3 echte Kostendaten (ms/Task aus
  `__bootTimings.tasks`) heranziehen will, kann `computeTaskWeight` dort eine
  gemessene Quelle statt der Heuristik verwenden.

