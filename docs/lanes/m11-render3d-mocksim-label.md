# Lane m11-render3d-mocksim-label

Bedarf (requests.md 12:18Z, Bedarfsmeldung der Lane m11-render3d-mocksim-entry-fallback):
Die mockSim-Quelle meldet sich im lf3d-status als `MOCK (fallback)`, korrekt/ehrlich ist
`MOCK (debug)` — der Mock ist seit K2 (m11-render3d-mocksim-exit) Debug-only, kein
normaler Fallback-Pfad mehr. Umfang: 1 Label + 2 Kommentarzeilen in
`src/render3d/mockSim.ts`, kein Verhaltens-/Seeding-Change.

Karten: #20166 (K1 Befund + Probe) · #20167 (K2 Fix) · #20168 (K3 Test + Abschluss)

## K1 — Befund: Vorkommen von `fallback` / `MOCK (fallback)` in src/render3d/mockSim.ts

Stand vor dem Fix (Baseline-Probe: `~/games/.evidence/m11-render3d-mocksim-label/probe-before-K1.json`):

```json
{ "label": "MOCK (fallback) seed=1337", "labelDebug": "MOCK (fallback) seed=1337",
  "labelStartsWithDebug": false, "paritySameLabel": true, "seed": 1337 }
```

Befund im Area-File `src/render3d/mockSim.ts` (Zeilenstand af9dd13f):

| Zeile | Art | Ist | Soll (K2) |
|---|---|---|---|
| 151 | Label (Runtime) | ``label: `MOCK (fallback) seed=${seed}` `` | `MOCK (debug) seed=${seed}` |
| 106 | Kommentar | „…(z. B. „MOCK (fallback)“)“ | „MOCK (debug)“ |
| 114 | Kommentar | „Mock-Fallback ohne Tick-Konzept“ | „Mock-Debug-Quelle ohne Tick-Konzept“ |

Nicht geändert (bewusst):
- Zeile 12–13 (`main.ts-Fallback`): meint den Entry-Fallback-Pfad in main.ts (Fremd-Area,
  Lane m11-render3d-mocksim-entry-fallback), nicht das Mock-Label.
- `MOCK_SEED`, `createMockEnemies`, `advanceMockSim`, Seeding/Parität: unangetastet.

Außerhalb der Area (nur dokumentiert, NICHT angefasst — Disponent-Claims):
- `src/render3d/main.ts` Z. 10 + 157: Kommentare nennen „MOCK (fallback)“ (Entry-Fallback-Kontext).
- `tests/render3d-sim-bind.test.ts` Z. 10 (Kommentar) + **Z. 41: `expect(src.label).toContain("fallback")`** —
  pinnt das alte Label und wird durch K2 ROT. File gehört der Lane m11-render3d-mocksim-entry-fallback;
  Bedarf zur Anpassung Z. 41 (+ Z. 10 Kommentar) siehe `/home/ai/games/.dispatch/requests.md`.

Probe-Skript: `scripts/m11-mocksim-label-probe.mjs` (Node `--experimental-strip-types`,
erzeugt Quelle über `createMockSource()` und `debugCreateMockSource()`, gibt Label-JSON aus).
