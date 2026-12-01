# Lane m11-tests-decal-lichtterm-scope (01.12.2026)

**Auftrag:** Die Claim-Schutz-Assertion in `tests/m11-decal-lichtterm.test.ts` (Z. 181–198) ist als
geteilter Repo-Test positionsabhängig: sie baut `git diff --name-only $(git merge-base main HEAD) HEAD`
und verlangt, dass `src/render3d/worldfield.ts` / `src/render3d/terrain.ts` dort NICHT vorkommen.
Auf main ist der Diff leer → grün; in **jeder** Lane, die `worldfield.ts` legitim ändert, wird sie
falsch rot (belegt: Lane `m11-worldgen-weltkachel-4m-satz`, `npm test` 6056/6057, mit `--exclude`
6056/6056 rc=0). Sie war der Claim-Schutz genau EINER Lane (`0dec2f37b`, Merge `4c42c8f83`).

## K0 — Repro (vorher)

Scratch-Branch `scratch/scope-repro` von main (`f4dcebe1b`), **eine** Kommentarzeile in
`src/render3d/worldfield.ts`, Commit `c08f08bbd`:

```
npx vitest run tests/m11-decal-lichtterm.test.ts
→ rc=1, Tests 1 failed | 13 passed (14)
   AssertionError: src/render3d/worldfield.ts darf nicht im Lane-Diff sein
```

Belege: `~/games/.evidence/m11-tests-decal-lichtterm-scope/k0-repro.log` und `k0-repro.json`.
Scratch-Branch danach gelöscht; der worldfield-Edit wurde **nie** auf die Lane committet
(`git diff --stat main` auf der Lane enthält keine `src/`-Datei).

## K1 — Fix (nur Testdatei)

`tests/m11-decal-lichtterm.test.ts`: Die Diff-Assertion wertet nur noch aus, wenn der ausgecheckte
Branch `decal-lichtterm` im Namen trägt (`git branch --show-current`); auf main und fremden Branches
wird sie übersprungen (Kommentar im Test erklärt das Warum). Die Grep-Assertion
(„`lights.ts` / `worldfield.ts` / `terrain.ts` tragen keine Marke dieser Lane") bleibt **immer** aktiv
und ist der ortsunabhängige Claim-Schutz. Keine der übrigen 13 Assertions wurde abgeschwächt.

## K2 — Verify (nachher)

| Lauf | Ergebnis | Beleg |
|---|---|---|
| Fremde Lane: Branch `scratch/scope-verify-fremde-lane` + 1 worldfield-Kommentarzeile | **14/14 grün** (vorher 1 fail) | `~/games/.evidence/.../k2a-fremde-lane.log` |
| Original-Lane-Branch (`scratch/m11-render3d-decal-lichtterm-nachweis`) + worldfield-Edit | **1 failed \| 13 passed** (Verletzung bleibt nachweisbar) | `~/games/.evidence/.../k2d-original-lane.log` |
| main-Worktree (`/home/ai/games/lanternfall`, `f4dcebe1b`) | 14/14 grün | `Test Files 1 passed` |
| `tests/m11-fx-licht-ssot-rest.test.ts` + `tests/ground-chunk-tex-dup.test.ts` | 2 Dateien / 16 Tests grün | `Test Files 2 passed` |
| voller `npm test` (Lane, ohne Scratch-Edit) | **6120/6120, rc=0** (567 Dateien) | `~/tmp/m11-tests-decal-lichtterm-scope/full-test.log` |
| `npm run build` | rc=0 | `~/tmp/m11-tests-decal-lichtterm-scope/build.log` |

Repro-Kommando (auf einem Scratch-Branch mit 1-Zeilen-worldfield-Edit):
`npx vitest run tests/m11-decal-lichtterm.test.ts` → vorher 1 fail, nachher 0 fail.

## Keine Abschwächung

Auf dem Branch der Original-Lane (`m11-render3d-decal-lichtterm`, Namensmatch) feuert die
Diff-Assertion weiterhin: der Scratch-Lauf `k2d-original-lane.log` zeigt mit Fix exakt dieselbe
rote Assertion wie K0. Nur fremde Branches (kein `decal-lichtterm` im Namen) sind entlastet —
das ist der eigentliche Zweck: der Test darf keine Landmine für die worldfield-Kette
(nächste Lane `m11-render3d-worldfield-isolinie-r6c-rest`) mehr sein.

## Offene Punkte / Hinweise

- Die Assertion bleibt „best-effort": auf detached HEAD / ohne git wird sie nicht ausgewertet
  (wie bisher bei fehlendem `merge-base`). Für den Claim-Schutz zählt der Grep, der überall läuft.
- `lights.ts` ist seit 01.12. claimfrei (Lane `m11-render3d-fx-licht-ssot-rest`) — der alte
  Sonderfall-Kommentar dazu bleibt im Test erhalten.
- Kein Produktionscode geändert; Diff gegen main: nur `tests/m11-decal-lichtterm.test.ts`,
  diese Doku, `.lane-done` und `.opencode/board.json`.
- Guard bewusst als Substring `decal-lichtterm` (wie im Briefing): damit läuft die Diff-Prüfung
  auch auf diesem Test-Lane-Branch (grün, kein `src/` im Diff). Präziser wäre
  `m11-render3d-decal-lichtterm`; dann würde nur die Original-Lane prüfen. Beides erfüllt die
  Abnahme (fremde Lane grün, Original-Lane-Branch rot) — Substring ist die briefing-treue Variante.

## Merge-Hinweis (Reviewer-Befund, kein Lane-Fehler)

main ist nach dem Branch-Punkt weitergelaufen (`f4dcebe1b` → `10b2e8fa9`) und hat dort neue Karten
`#34605–#34613` (m11-render3d-waffenparitaet-v1) bekommen. Der Board-Diff dieser Lane gegen ihre
Basis enthält **nur** die drei eigenen Karten (`#34583–#34585`, 0 entfernt); die neun main-Karten
fehlen nur, weil sie nach dem Branch-Punkt entstanden sind. Beim Merge main-Board behalten und die
drei Lane-Karten per `board_add` ergänzen (AGENTS.md-Mergeregel), nicht das Lane-Board kopieren.
- Reviewer-Lauf unter Parallellast sah 2 Fünf-Sekunden-Timeouts in nicht angefassten Dateien
  (`tests/render3d-nah-fog.test.ts`, `src/worldgen/terrain.test.ts`), einzeln grün. Der Lane-Beleg
  (`npm test` 6120/6120, rc=0) ist davon unberührt.
