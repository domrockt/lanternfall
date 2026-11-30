# Lane m11-tests-chunkvariant-lastflakes — Last-Flake groundtex-chunkvariant (#23790–#23792)

**Auftrag** (Quelle: docs/lanes/m11-render3d-wasser-w4-fein.md K3): der fremde Test
`tests/render3d-groundtex-chunkvariant.test.ts` lief unter Merge-Gate-Volllast in ein
Timeout (Full-Suite 4441/4442, 5-s-Limit bei 430-Worker-Volllast; isoliert 10/10 grün).
Letzter gemeldeter Last-Flake der sprites-groundtex-Klasse. Fix nur im Test,
`src/**` unberührt (terrain.ts / groundtex.ts nicht angefasst).

## K1 — Repro + Root-Cause (#23790, Commit f9b49fa9)

Mess-Repro `~/tmp/m11-tests-chunkvariant-lastflakes/lastflake-probe.mjs`
(20 CPU-Busy-Worker auf 20 Kernen, Worker-Volllast-Muster der Lane
m11-tests-render3d-lastflakes; je Phase 3 Läufe). Beleg:
`~/games/.evidence/m11-tests-chunkvariant-lastflakes/lastflake-repro.json`.

| Phase | rc=0 | Timeout | Wall-Dauer (3 Läufe) |
|---|---|---|---|
| Volllast (20 Worker) | 0/3 | **3/3** (`Test timed out in 5000`) | 9,2 / 11,2 / 13,5 s |
| Isoliert | 3/3 | 0/3 | 2,9 / 3,0 / 3,1 s |

**Root-Cause (belegt):** der Test „Variante 0 bytegleich zur Basis-Kachel“
lief isoliert **2239 ms** — er machte **1 048 576 einzelne `expect()`-Aufrufe**
in einer Pixel-Schleife (`for i … expect(v0.data[i]).toBe(base.data[i])`,
Datenlänge 512×512×4). Der Timeout unter Last traf genau diesen Test
(Vitest-Fehlerausgabe zeigt Zeile 105 = `makeGroundTextureData(..., 0)`);
die anderen 9 Tests liefen auch unter Volllast grün. Ursache ist der
Assertions-Overhead, nicht die Textur-Arbeit (eine 512²-Textur ≈ 25 ms).

## K2 — Fix (#23791, Commit 034e55a2)

`tests/render3d-groundtex-chunkvariant.test.ts` (einzige geänderte Datei):
die 1M-expect-Schleife → **O(n)-Bulk-Vergleich über das GESAMTE Pixel-Array**
mit einem `expect(firstDiff).toBe(-1)` (firstDiff = erster abweichender
Byte-Index, Diagnose bei Fail). 

- **Pins semantisch unverändert:** jede Komponente muss identisch sein,
  eine einzige Abweichung lässt den Test rot aussehen. `git diff f0db89ab`
  zeigt nur die Schleifen-Zeile getauscht; alle anderen Assertion-Pins
  (bytegleich-Pin, Negativ-Check diff==0/corr==1, Naht <= 2x Kontrolle+4,
  Paar-Diff >= 5, terrain.ts-toContain-Pins, BIOME_TINTS) sind bytegleich.
- Keine Gate-Lockerung, kein expect-Wegkürzen, kein src/**-Change.

Effekt: bytegleich-Test **2239 ms → 54 ms**, Datei 2,68 s → 0,45 s.

## K3 — Stabilitätsbeleg (#23792)

Beleg: `~/games/.evidence/m11-tests-chunkvariant-lastflakes/lastflake-after.json`
(dasselbe Probe-Skript, gleiche Last).

| Phase | rc=0 | Timeout | Wall-Dauer (3 Läufe) |
|---|---|---|---|
| Volllast (20 Worker) | **3/3** | 0/3 | 3,7 / 3,5 / 3,6 s |
| Isoliert | 3/3 | 0/3 | 0,9 / 1,0 / 1,0 s |

- Volle Suite (`npm test`): **438 Dateien / 4517 Tests, alle passed**, rc=0
  (44,9 s) — kein neuer Fail.
- `npx tsc --noEmit` rc=0.

## Abnahme-Kriterien

- [x] .evidence/lastflake-repro.json: 3× unter Last rc=1 (Vorher-Timeout),
      3× isoliert rc=0
- [x] git diff nur Test-Datei, Assertions-Pins identisch (gegen f0db89ab)
- [x] Full-Suite ohne neuen Fail, tsc rc=0

## Offene Punkte

keine.
