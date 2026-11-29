# Lane m11-tests-elite-rim-flake

**Auftrag:** Flake des Heap-Guards in `tests/render3d-elite-rim.test.ts` Z. ~284
(„Slot-Arrays behalten ihre Identität …; Heap wächst nicht", Toleranz 4 MB):
unter Volllast (394 Worker, GC/JIT-Rauschen) wurde ein Delta von **7,1 MB**
gemeldet (Review-Beleg ~18:35Z, Lane m11-sim-kartenrand-kollision,
Umgebung-Abschnitt); isoliert ist der Test stabil grün. Messung robust machen
und/oder Toleranzband anheben — **ohne** echtes Leak-Wachstum durchzulassen
(Negativ-Check bleibt grün-Pflicht). Abgrenzung: der fx-layer-Heap-Flake
(`docs/lanes/m11-render3d-fx-layer-heap-flake.md`) ist sein eigenes, früheres
Thema — hier geht es nur um die Heap-Pins der Elite-Rim-Slot-Arrays.

**Dateien (Disponent):** tests/render3d-elite-rim.test.ts, docs/lanes/m11-tests-elite-rim-flake.md.
**Karten:** #22418 Repro · #22419 Root-Cause · #22420 Fix · #22420 Nachher/Abschluss (#22421).

## K1 Repro — 5x Volllast (#22418, 2026-11-29)

**Setup:** künstliche Volllast = 2 gleichzeitige volle Suite-Läufe (`npx vitest
run --silent`, je ~3000+ Tests/394-Worker-Umgebung nachgestellt) im Hintergrund,
während die Zieldatei läuft. Skript: `~/tmp/m11-tests-elite-rim-flake/repro*.sh`.
Stufe 1 (leichte Last: 2× Teilmenge aus Sim/Render3d-Tests) zuerst — zu leicht,
0/5, daher auf Volllast erhöht.

| Messung | Läufe | Guard-Fails (Z. ~284) |
|---|---|---|
| Stufe 1: Teilmenge-Last, 5× Zieldatei | 5 | **0** |
| Stufe 2: Volllast (2× volle Suite), 5× Zieldatei | 5 | **0** |
| Stufe 3: Volllast (2× volle Suite), 25× Zieldatei | 25 | **0** |

Belege: `~/games/.evidence/m11-tests-elite-rim-flake/repro{,-2,-3}-{1..25}.log`,
`load-{a,b}-{1..3}.log`, `vollast-{1..4}.log`.

**Befund:** Der Flake ist **selten** — 0/35 Fehl-Fails unter künstlicher Volllast,
passend zum Melderbild (einmalig 7,1 MB bei 394 Workern; isoliert immer grün).
Ein deterministisches Repro gelingt nicht; die Guard-Schwäche ist statisch
nachweisbar: das **Einzeldelta** (ein heapUsed-Paar um 5000 updates) hat keine
Rauschunterdrückung — der Meldewert 7,1 MB liegt 3,1 MB über der Grenze, und die
Schwester-Lane (fx-layer-heap-flake) hat für dasselbe Messmuster einseitig
positives GC/JIT-Rauschen von bis 5,4 MB belegt. `heapUsed`-Verlauf → K2
(Zwischen-Snapshots).

**Fremd-Fails unter Volllast (klassifiziert, nicht meine Lane):**
- `tests/render3d-simsource-elite.test.ts` „Minute-4-Grenze" (5,1 s) FAIL in
  `vollast-1.log` — lastinduziert, nicht von dieser Lane verursacht (diese Lane
  ändert nur `tests/render3d-elite-rim.test.ts`).

## K2 Root-Cause — GC-Timing, kein echtes Wachstum (#22419, 2026-11-29)

**Methode:** Bundle-Probe (rolldown) von `src/render3d/eliteRim.ts` + `src/sim/state.ts`
nach `~/tmp/m11-tests-elite-rim-flake/probe/eliteRim.bundle.mjs`; `probe.mjs`
bildet das Messmuster des Guards exakt nach (Warmup 2000 updates mit Chaos
kill/alive, dann 5× {gc-if-available → heapUsed → 5000 updates → heapUsed}),
zusätzlich Feinsnapshots alle 250 updates. Läufe in reinem Node — einmal ohne
und einmal mit `--expose-gc` (im Vitest-Worker ist `globalThis.gc` NICHT
verfügbar, siehe Schwester-Lane m11-render3d-fx-layer-heap-flake; das `runGc()`
im Test wirkt dort als No-op). Belege: `~/games/.evidence/m11-tests-elite-rim-flake/probe-{plain,gc,leak,load}-*.json`.

| Szenario | Deltas je 5000 updates (B) | minDelta | Urteil 4 MB |
|---|---|---|---|
| plain (gc nicht verfügbar) — 3 Läufe | je 5× ~+320 256 … +320 360 | ~320 KB | PASS |
| plain **unter CPU-Last** (4 Busy-Loop-Prozesse), Lauf 2 | 4× ~+320 KB, **1× −3 626 640** | 320 KB | PASS |
| `--expose-gc` (forced gc vor jeder Lesung) | **+48, +16, −16, +88, −16** | **16 B** | PASS |
| `--expose-gc` + künstlicher retained Leak (~4,1 KB/update) | ~+20,72–20,81 MB | **20,72 MB** | **FAIL** |

**Entscheidung (dokumentiert):** Die 7,1 MB stammen aus **GC-Zyklen/-Timing
während der Messung, nicht aus echtem Wachstum**:

1. Mit forced GC kollabiert das Delta auf **±88 Bytes** über je 5000 updates —
   die Slot-Arrays (`state`, `fade`, Instanz-Buffer) retaineren nichts; die
   Identitäts-Pins (`toBe(stateRef)`/`toBe(fadeRef)`) passen dazu.
2. Ohne forced GC (Zustand im Vitest-Worker) steigt `heapUsed` monoton um
   nicht-yet-kolektierten Müll (~64 B/update hier; unter Last deutlich mehr,
   weil JIT-Tiering/Deopt und andere Worker den GC hinauszögern) — das
   Einzeldelta misst damit die **Position des GC-Zyklus relativ zu den beiden
   Lesungen**, nicht Allokationsverhalten. Der Last-Lauf belegt die Schwankung:
   eine GC-Grenze im Messfenster ergibt −3,6 MB, ohne GC im Fenster +320 KB …
   +7,1 MB (Melder) je nach Müllanfall. Das Einzeldelta ist GC-Timing-Roulette.
3. Negativ-Gegenprobe: ein echter retained Leak (~4,1 KB/update) addiert sich
   auf **jedes** Delta (~20,7 MB) — er ist vom GC-Rauschen klar trennbar.

