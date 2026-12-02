# Lane m11-tests-guard-branch-lokal (02.12.2026)

**Auftrag:** Der dauerhafte Test `tests/m11-decal-lichtterm.test.ts` (Case „best-effort git diff")
behauptet eine **branch-lokale** Tatsache (`git diff --name-only $(git merge-base main HEAD) HEAD`
enthält kein `worldfield.ts`/`lights.ts`/`terrain.ts`) und macht damit jede Lane rot, die eine der
Dateien legitim besitzt. Belegt in `~/games/.dispatch/requests.md` (Eintrag
`m11-worldgen-weltkachel-4m-satz`, 2026-12-01T20:50Z: 6056/6057, mit `--exclude` 6056/6056 rc=0).
Ziel: Case auf die Inhaltsebene umstellen (Quell-Grep), Sweep über alle Test-Guards, Meta-Test gegen
neue Branch-Guards.

**Ausgangsstand der Lane:** main = `a24c8248c`. Die Datei enthielt bereits die Vorschutzung aus
Lane `m11-tests-decal-lichtterm-scope` (`c11b9ddad`, 01.12. 23:22Z): die Diff-Assertion wertet nur
aus, wenn `git branch --show-current` den String `decal-lichtterm` enthält. Damit ist der Repro aus
dem Briefing (Branch `wg-guard-probe`) **nicht mehr rot** — der Guard feuert nur noch auf
Lane-förmigen Branch-Namen. Das ist keine Inhaltsprüfung, sondern eine Namensprüfung; der Case
bleibt eine Landmine und wird in K2 ersetzt.

## K1 — K0-Repro: der Guard misst den Branch-Namen, nicht das Produkt

Wegwerf-`git worktree` unter `~/tmp/m11-tests-guard-branch-lokal/probe` von main (`a24c8248c`),
**eine** Kommentarzeile in `src/render3d/worldfield.ts`, Commit `6ad918654`
(`git diff --name-only main HEAD` = `src/render3d/worldfield.ts`). Danach **derselbe Commit**,
nur der Branch-Name geändert:

| Branch-Name (gleicher Commit/Inhalt) | `npx vitest run tests/m11-decal-lichtterm.test.ts` | rc | Beleg |
|---|---|---|---|
| `wg-guard-probe` (Briefing-Name) | Tests **14 passed (14)** | 0 | `~/games/.evidence/m11-tests-guard-branch-lokal/k1-branch-wg-guard-probe.log` |
| `m11-decal-lichtterm-probe` (Name enthält `decal-lichtterm`) | **1 failed \| 13 passed (14)** | 1 | `~/games/.evidence/m11-tests-guard-branch-lokal/k1-branch-decal-lichtterm-probe.log` |

Zitat des FAIL:

```
AssertionError: src/render3d/worldfield.ts darf nicht im Lane-Diff sein:
expected [ 'src/render3d/worldfield.ts' ] to not include 'src/render3d/worldfield.ts'
  tests/m11-decal-lichtterm.test.ts:212
Tests  1 failed | 13 passed (14)
```

Damit ist belegt: identischer Produktinhalt, nur der Branch-Name entscheidet über rot/grün. Der
Case prüft keine Produkteigenschaft. Der Wegwerf-Branch/Worktree wird nach dem Nachher-PASS in K2
restlos entfernt; auf der Lane liegt kein `src/`-Diff.

## K2 — Fix: Case auf Quell-Grep umgestellt

`tests/m11-decal-lichtterm.test.ts`:
- Der Case „best-effort git diff: … Branch-Diff" ist ersetzt durch „Quell-Grep: keine
  Decal-Lichtterm-Konstanten in den drei Fremddateien". Er prueft in
  `lights.ts`/`worldfield.ts`/`terrain.ts` drei ortsunabhaengige Marker: `decal-lichtterm`,
  `DECAL_MOON_`, `LANTERN_TERM_` (der im Briefing genannte Marker existiert im Repo nicht,
  grep = 0; der reale Lane-Marker ist `decal-lichtterm` — beide werden geprueft).
- `execSync`-Import entfernt: die Datei enthaelt keinen git-Aufruf mehr (`git`/`execSync`
  nur noch als Kommentartext, K3-Sweep zaehlt Kommentare nicht).
- Der inhaltliche Case 1 („lights.ts / worldfield.ts / terrain.ts tragen keine Marke dieser
  Lane") bleibt wortgleich erhalten. Testzahl bleibt **14**.

| Lauf (gleicher Teststand) | Ergebnis | rc | Beleg |
|---|---|---|---|
| Lane-Branch `m11-tests-guard-branch-lokal` | **14/14** | 0 | `npx vitest run tests/m11-decal-lichtterm.test.ts` |
| Wegwerf-Branch `m11-decal-lichtterm-probe` mit worldfield-Kommentar-Commit `6ad918654` | **14/14** (K1 vorher: 1 failed / 13 passed) | 0 | `~/games/.evidence/m11-tests-guard-branch-lokal/k2-nachher-probe-branch.log` |
| Gegenprobe: `decal-lichtterm`-Marke in `worldfield.ts` (probe, nicht committet) | **2 failed \| 12 passed** | 1 | `~/games/.evidence/m11-tests-guard-branch-lokal/k2-gegenprobe-marker.log` |

Damit ist (a) der K0-FAIL auf demselben Wegwerf-Branch nachher gruen und (b) der inhaltliche
Schutz feuert weiterhin, wenn die Marke wirklich in einer Fremddatei steht.

## K3 — Sweep: 0 unbewertete Branch-Guards

`scripts/m11-guard-sweep.mjs` (neu) scannt `tests/**/*.test.ts` + `src/**/*.test.ts`,
ignoriert Kommentarzeilen und sucht `git diff --name-only` sowie `git merge-base`.
Legitime Funde brauchen einen Allowlist-Eintrag mit Begruendung; alles andere ist
„UNBEWERTET" und macht rc=1.

| Lauf | Ergebnis | rc | Beleg |
|---|---|---|---|
| Repo-Stand dieser Lane | **591 Testdateien gescannt, 1 Fund (legitim), 0 unbewertet** | 0 | `~/games/.evidence/m11-tests-guard-branch-lokal/k3-sweep-vor-meta.json` |
| Vorher-Stand (Testdatei aus `1180c967a^`) | **2 Funde UNBEWERTET** (`git merge-base main HEAD`, `git diff --name-only ${base} HEAD`), FAIL | 1 | `~/games/.evidence/m11-tests-guard-branch-lokal/k3-sweep-vor-fix.log` |
| Gegenprobe in `~/tmp/.../sweep-neg` (temporäre Testdatei mit `git diff --name-only ${base} HEAD`) | 1 Fund **UNBEWERTET**, FAIL | 1 | `~/games/.evidence/m11-tests-guard-branch-lokal/k3-sweep-gegenprobe.log` |

Der einzige verbleibende Fund ist bewertet und bleibt:

| Fund | Bewertung | Grund |
|---|---|---|
| `tests/v1-baseline.test.ts:35` — `git merge-base --is-ancestor ${mainCommit} HEAD` | **legitim** (Allowlist) | Fester Baseline-Commit aus `docs/baselines`; prueft nur, dass die Baseline ein Ancestor von `HEAD` ist. Kein Branch-Diff, auf main und in jeder Lane dieselbe Aussage. Briefing K3: bleibt. |

Vorher/nachher: K1/K2 hatten die einzige branch-lokale Stelle (`tests/m11-decal-lichtterm.test.ts`,
`git merge-base main HEAD` + `git diff --name-only <base> HEAD`) — die ist seit `1180c967a` weg.
Sweep vor dem Fix haette dort 2 Funde gemeldet (git-merge-base + git-diff-name-only); der
Nachher-Lauf zaehlt nur noch die begruendete Baseline-Pruefung.

## K4 — Meta-Test gegen neue Branch-Guards

`tests/m11-tests-guard-branch-lokal.test.ts` (neu): scannt `tests/**.test.ts` + `src/**.test.ts`
(kommentarfrei) und verbietet `git diff --name-only` sowie `git merge-base` ohne Allowlist-Eintrag.
Die Allowlist enthaelt genau die begruendete Ausnahme `tests/v1-baseline.test.ts`
(`merge-base --is-ancestor`, fester Baseline-Commit). Zusatzpruefung: jeder Allowlist-Eintrag muss
eine Begruendung (> 20 Zeichen) haben **und** tatsaechlich gebraucht werden (kein Freibrief auf
Vorrat). Die Suchmuster sind aus Teilen gebaut, damit der Meta-Test sich nicht selbst findet.

| Lauf | Ergebnis | rc | Beleg |
|---|---|---|---|
| Lane-Branch | **2/2 gruen**, Scan > 400 Testdateien | 0 | `npx vitest run tests/m11-tests-guard-branch-lokal.test.ts` |
| Wegwerf-Branch + temporaere `tests/zz-verbot-probe.test.ts` mit `git diff --name-only ${base} HEAD` | **1 failed \| 1 passed** — Fund `zz-verbot-probe.test.ts:4` | 1 | `~/games/.evidence/m11-tests-guard-branch-lokal/k4-meta-gegenprobe.log` |
| Wegwerf-Branch nach Entfernen der Probe-Datei | **2/2 gruen** | 0 | `~/games/.evidence/m11-tests-guard-branch-lokal/k4-meta-nachher-branch.log` |

## K5 — Abnahme

Basis: main `a24c8248c` bei Lane-Start (main ist waehrend der Lane auf `5c9284183`
weitergelaufen — Merge-Job prueft den neuen Stand; die Lane hat nichts davon gebraucht).
Der Testfile-Claim war frei (kein laufender Merge-Job), Randfall aus dem Briefing trat nicht ein.

| Kriterium | Beleg | Ergebnis |
|---|---|---|
| (a) K0-FAIL und Nachher-PASS auf demselben Wegwerf-Branch | K1/K2, `k1-branch-decal-lichtterm-probe.log` (1 failed / 13 passed) vs. `k2-nachher-probe-branch.log` (14/14) bei gleichem Commit `6ad918654` | **PASS** |
| (b) Sweep: 0 unbewertete branch-lokale Guards | `node scripts/m11-guard-sweep.mjs` → 592 Testdateien, 1 legitim, 0 unbewertet, rc=0 (`k3-sweep-final.json`) | **PASS** |
| (c) Gesamtsuite + tsc + build gruen | `npx vitest run`: **592 Dateien, 6404 passed, 1 skipped (6405), rc=0**; `npx tsc --noEmit` rc=0; `npm run build` rc=0 | **PASS** |
| (d) kein Produktcode im Diff | `git diff --name-only main...HEAD -- src/` = **0 Dateien**; Diff = nur Testdateien, Sweep-Skript, Lane-Doku, board.json | **PASS** |
| (e) `.lane-done` mit Vorher/Nachher-Beleg | siehe Datei im Worktree-Root | **PASS** |

**Aufraeumen:** Wegwerf-`git worktree` `~/tmp/m11-tests-guard-branch-lokal/probe` entfernt,
Branch `m11-decal-lichtterm-probe` geloescht; Sweep-Gegenprobe-Ordner entfernt. `git status`
sauber (nur board.json fuer den Abschluss-Commit), keine Hilfsordner im Worktree.

**AD-Urteil:** n/a — die Lane aendert keine Optik/Assets/Produktdateien, nur Test- und
Doku-Code. Kein art-director-Gate anwendbar.

## Offene Punkte

1. **main ist waehrend der Lane weitergelaufen** (`a24c8248c` → `5c9284183`). Die Lane wurde
   nicht rebased (Merge-Job uebernimmt); falls eine neue Lane dort erneut einen `git diff`
   gegen HEAD pinnt, faengt der K4-Meta-Test sie ab.
2. **`LANTERN_TERM_*` existiert im Repo nicht** (grep = 0). Der reale Lane-Marker ist der
   Kommentar-Tag `decal-lichtterm`; K2 prueft beide plus `DECAL_MOON_` als Konstanten-Leak.
3. Der Sweep erkennt nur die im Briefing genannten Formen (`git diff --name-only`,
   `git merge-base`). Andere branch-lokale Quellen (z. B. `git rev-parse --abbrev-ref HEAD`)
   waeren ein eigener Suchbegriff — bei Bedarf `NEEDLES` im Sweep und im Meta-Test ergaenzen.
4. Keine Fremddatei geaendert, kein Dispatch-Request noetig.
