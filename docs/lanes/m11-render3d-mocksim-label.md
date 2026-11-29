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

## K2 — Fix (Commit Karte #20167)

`git diff src/render3d/mockSim.ts` = genau 3 Zeilen (Beleg: `~/games/.evidence/m11-render3d-mocksim-label/diff-K2-label-only.txt`):
Z. 106 Kommentar, Z. 114 Kommentar, Z. 151 Label. Sonst byte-identisch — kein Seeding,
`MOCK_SEED`/`createMockEnemies`/`advanceMockSim` unangetastet, main.ts/entry-fallback-Dateien nicht berührt.

Probe nach dem Fix: `~/games/.evidence/m11-render3d-mocksim-label/probe-after-K2.json` —
`label = "MOCK (debug) seed=1337"`, `labelStartsWithDebug: true`, `paritySameLabel: true` (beide Pfade),
Seed unverändert 1337, Deprecation-Warnung unverändert.

Tests (lokal, Karte #20168-Kontext): `npx tsc --noEmit` grün;
`npx vitest run tests/render3d-mocksim-exit.test.ts tests/render3d-sim-bind.test.ts`
→ 22/23 grün, **1 rot: tests/render3d-sim-bind.test.ts Z. 41** (pinnt `fallback` —
Fremd-Area, Disponent-Claim m11-render3d-mocksim-entry-fallback; Bedarf gemeldet in
`/home/ai/games/.dispatch/requests.md` 12:37Z, Owner die entry-fallback-Lane).

## K3 — Test + Abschluss (Commit Karte #20168)

`tests/render3d-mocksim-label.test.ts` (4 Tests, alle grün):
1. **Pinned:** `createMockSource().label === "MOCK (debug) seed=1337"` + Negativ-Check `not.toContain("fallback")`.
2. Parität: `debugCreateMockSource()` trägt denselben Label.
3. Verhaltens-Smoke: `MOCK_SEED` bleibt 1337, count=300, advance/animTime/enemyCount wirken.
4. Probe-JSON: echter Lauf des Probe-Skripts (`mockLabelProbe()` aus scripts/m11-mocksim-label-probe.mjs importiert)
   enthält `label = "MOCK (debug) seed=1337"`, `labelStartsWithDebug: true`, `paritySameLabel: true`.

Probe-Skript final: exportierte `mockLabelProbe()` + Main-Guard — Standalone
(`node --experimental-strip-types scripts/m11-mocksim-label-probe.mjs`) gibt JSON aus,
Import aus dem Test ist spawn-frei. `npx tsc --noEmit` rc=0.

Full-Check vor Commit: `npm run build` grün; `npm test` 3744/3745 grün — der einzige
Fehlschlag ist tests/render3d-sim-bind.test.ts Z. 41 (pinnt altes `fallback`-Label,
Fremd-Area m11-render3d-mocksim-entry-fallback, Bedarf 12:37Z in requests.md gemeldet;
die Lane gehört nach dem Label-Fix die Z. 41 + Kommentar Z. 10 anzupassen und ggf. den
Testnamen Z. 37 „Label markiert den Fallback deutlich" auf „Debug-Quelle" umzustellen).

Kontrolleur: `reviewer` **PASS** (ses_dd8ae0093ffeYcFqAekTu5tQVn, 2026-11-29): mockSim.ts-Diff exakt 3 Zeilen,
MOCK_SEED unangetastet, Grenzen sauber (main.ts / sim-bind / mocksim-exit unberührt), Probe spawn-frei beim Import.
Nits (nicht umgesetzt, kein FAIL): console.warn-Hijack ohne try/finally im Werkzeug-Skript; Testtitel Z. 31 etwas übertrieben.

## Belege (~/games/.evidence/m11-render3d-mocksim-label/)

- `probe-before-K1.json` — Ist: `MOCK (fallback) seed=1337` (beide Pfade, Parität)
- `probe-after-K2.json` — Soll: `MOCK (debug) seed=1337`, `labelStartsWithDebug: true`
- `diff-K2-label-only.txt` — `git diff src/render3d/mockSim.ts`: ausschließlich Z. 106/114/151

## Offene Punkte

1. tests/render3d-sim-bind.test.ts Z. 41 (+ Z. 10, Testname Z. 37) pinnt das alte Label —
   Owner m11-render3d-mocksim-entry-fallback, bis dahin rot in der Full-Suite (1/3745).
2. src/render3d/main.ts Z. 10/Z. 157: Kommentare nennen „MOCK (fallback)" — selbe Fremd-Area,
   kosmetisch (nur Kommentare).
