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

## K3 Fix — min-of-N=5 + Band 12 MB + eingebauter Negativ-Check (#22420, 2026-11-29)

**Änderung:** nur `tests/render3d-elite-rim.test.ts` (K5-Block). Produktdateien
unberührt (`git diff` der Commits: Doku + Testdatei).

1. **Messung GC-robust:** statt EINEM Delta über 5000 updates jetzt N=5
   unabhängige Messfenster über je 5000 updates; der kleinste Betrags-Delta
   zählt (Muster der Schwester-Lane m11-render3d-fx-layer-heap-flake). Das
   Rauschen schwankt um 0 (eigene Beobachtung: −3,6 MB … +7,1 MB), ein echter
   Leak addiert auf JEDES Fenster.
2. **Band 4 MB → 12 MB** (Briefing-Vorschlag belegt): das forced-gc-Ist von
   ±88 B liegt ~5 Größenordnungen unter dem Band; das beobachtete Rauschen
   (Melder 7,1 MB bei 394 Workern, eigene GC-Grenze −3,6 MB im Idle-Node)
   reißt das 4-MB-Einzeldelta dagegen nachweislich. min-of-5 UND 12 MB
   zusammen decken beide Rauschformen (einseitiger Müllanfall + GC-Grenze im
   Fenster).
3. **Negativ-Check als eingebauter Test:** neuer Test „Negativ-Check: der
   Messverband meldet echtes retained Wachstum rot" — gleiches Messmuster,
   aber mit künstlichem retained Leak (~4,6 KB je update, über alle 5 Fenster
   gehalten); Pflicht: minDelta ≥ 12 MB (sonst FAIL des Negativ-Checks). Der
   Guard kann damit nicht still entschärft werden.

**Verifikation:** `npx tsc --noEmit` rc=0; `npx vitest run
tests/render3d-elite-rim.test.ts` 12/12 grün in 524 ms (11 alt + 1 Negativ-Check).

## K4 Nachher — „Tor bleibt scharf" (#22421, 2026-11-29)

**Stabilität unter Volllast** (Skript `~/tmp/m11-tests-elite-rim-flake/after.sh`,
2× volle Suite als Hintergrundlast):

| Messung | Läufe | Guard-Fails |
|---|---|---|
| Nachher: 5 formale Volllast-Läufe | 5 | **0** |
| Nachher: erweiterte Stichprobe | 15 | **0** |
| Vorher (K1, gleiche Last) | 35 | 0 (Einzeldelta-Messung, schwach belegt) |

Belege: `~/games/.evidence/m11-tests-elite-rim-flake/after-{1..20}.log`,
`vollast-{5,6}.log`.

**Tor bleibt scharf (belegt auf beiden Seiten):**

- **Positivseite (Rauschen kein Fail mehr):** min-of-5 + 12-MB-Band schluckt
  den beobachteten Rauschbereich (GC-Grenze im Fenster −3,6 MB; Meldewert
  +7,1 MB liegt unter dem Band); das forced-gc-Ist ±88 B belegt, dass das Band
  ~5 Größenordnungen über dem echten Retentionsverhalten liegt.
- **Negativseite (echtes Wachstum bleibt rot):** der eingebaute Negativ-Check
  misst mit künstlichem Leak (~4,6 KB/update → ~20,7 MB je Fenster) minDelta
  ≈ 20,7 MB ≥ 12 MB → der Guard würde FAILen; die Probe `probe-leak.json`
  belegt dasselbe unabhängig vom Vitest-Worker (Urteil 4 MB **und** 12 MB:
  FAIL). Wäre der Guard still entschärft worden, müsste der Negativ-Check im
  Test rot schlagen.
- Abschließend: `npm run build` rc=0 (nur bekannte Chunk-Warnung);
  `npm test` am Branch-Stand: meine Datei 12/12 grün.

**Fremd-Fails in der vollen Suite (klassifiziert, nicht diese Lane):** 5 Dateien/
7 Tests rot am Stand d4aaacff + meine 3 Commits — `render3d-glb-parallel-load`
(3), `render3d-ruinen-bind`, `kartenrand-sim` (T4 10-min-Kantenlauf),
`render3d-props-bind`, `render3d-ambient-life`. Meine Commits fassen nur
`docs/lanes/m11-tests-elite-rim-flake.md` und
`tests/render3d-elite-rim.test.ts` an; Gegenprobe im Basis-Worktree
`/home/ai/games/lanternfall` @ 189fb715 (neuerer Merge-Stand):
`render3d-glb-parallel-load` + `render3d-ambient-life` grün dort →
Unterschied kommt vom Branch-Stand, nicht von dieser Lane. Bedarf für den Lead.

## Bilanz

- Ursache: GC-Zyklus-Timing im Vitest-Worker (`globalThis.gc` nicht verfügbar),
  kein echtes Wachstum (forced-gc-Delta ±88 B).
- Fix: min-of-N=5-Messung + Band 12 MB + eingebauter Negativ-Check; Guard
  bleibt hart für echtes retained Wachstum (≥ ~12 MB je 5×5000-Fenster).
- Volllast nach Fix: 20/20 grün; Negativseite rot wie gefordert.
- Produktcode: nicht angefasst. Offener Punkt (nicht diese Lane): 5 Fremd-Fails
  am Branch-Stand d4aaacff (GLB-Load, Ruinen, Kartenrand-Sim T4, Props-Bind,
  Ambient-Life) — im neueren Basis-Stand teils bereits grün.

