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
