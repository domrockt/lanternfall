# Lane m10-postwave-smoke-r3 — Integrations-Smoke Merge-Welle 16:00–20:44Z

NUR-MESS-Lane: Befunde → Fix-Jobs, kein Spielcode. Karten #14413–#14416.
Abgrenzung: kein v10-Host-Gate (m10-v10-gate-confirm), kein Gerät/janky/fps (m10-fps-pacing-after-verify), kein Golden-Frame (m10-golden-frame-rebaseline-r3).

## Getesteter Stand

- Worktree `/home/ai/games/lf-lanes/m10-postwave-smoke-r3`, Branch `m10-postwave-smoke-r3`
- main-HEAD: `821ddfd7 merge-merge-m10-v10-final-run: Kontroll-Screenshots (fast-path)`
- Belegete Merge-Welle: fullrun-renderer-valid, panel-hz-pref, device10min-refresh, acceptance-tor-sync,
  ground-chunk-tex-dup, fps-pacing-fix, panel-hz-remeasure/-k2, heap-budget-renderer-valid,
  board-hygiene-wip-reset, release-check-tool, v10-final-run (fx-medium-cap noch nicht gemerged)

## K1 — Basis (#14413): PASS

| Check | Ergebnis |
|---|---|
| `npx tsc --noEmit` | rc=0 |
| `npm run build` | rc=0, `built in 439ms` |
| `npm test` | rc=0 — **248 Test-Dateien, 2678 Tests, 0 Fail** (6.43 s) |

Belege: dieser Commit (Ausgabe oben), kein Spielcode geändert.

## K2 — Verify-Sätze (#14414): PASS

| Satz | Ergebnis | Beleg (~/games/.evidence/m10-postwave-smoke-r3/) |
|---|---|---|
| `verify:final` | **7/7 PASS** (u. a. Master-Mute persistiert, Aggregation ab 120, Ergebnis-Screen Sieg 12 Waffen) | `2026-11-28T20-48-06-440Z-final-verify.json`, `k2-final.log` |
| `verify:input` | **29/29 PASS** (Briefing nannte 28/28 — Satz ist inzwischen um 1 Check gewachsen, kein FAIL) | `m8-input.json`, `k2-input.log` |
| `verify:terrain` | Gras/Wasser-Ratio 0.6 (Ziel 0.6, 0.55–0.68), Spritzer 3, **0 schwarze Fläche** in 960x540 / 1280x720 / 1920x1080 (start+end), `rendererValid=true`, 0 JS-Fehler | `2026-11-28T20-48-44-881Z-m10-terrain-guard.json` (+ m3-terrain/water), `k2-terrain.log` |
| `acceptance-count` | **30/6/6/6/6/2 = expected** (enemies/weapons/powerups/evolutions/bosses/characters), `ok:true` | `k2-acceptance.log` |

Hinweis (kein Befund): `scripts/terrain-coverage.mjs` ist nur Bibliothek; Runner ist `verify-terrain.mjs`
(Output-Hygiene: schreibt nach `~/games/.evidence/verify-hygiene/`, nicht shots/).

## K3 — Flake-Spotcheck (#14415): PASS

`node scripts/m10-flake-sweep.mjs` **einmal** als Diagnose gestartet (rc=0):

| Lauf | exit | Tests | FAIL |
|---|---|---|---|
| 1/3 | 0 | 2678/2678 | 0 |
| 2/3 | 0 | 2678/2678 | 0 |
| 3/3 | 0 | 2678/2678 | 0 |

Gesamt: 3 Läufe, 8034 Testausführungen, 0 FAILs, 0 betroffene Dateien — konsistent mit 18:58Z (3x sauber).

Belege: `~/games/.evidence/m10-postwave-smoke-r3/m10-v10-flake-sweep-run{1,2,3}.json`

## K4 — Befundliste (#14416)

Gesamturteil: **Grün.** Basis + alle Verify-Sätze + Flake-Sweep PASS; kein FAIL, keine Bedarfsmeldung
erforderlich (~/games/.dispatch/requests.md unverändert — nur FAILs gehören dort hinein).

| # | Severity | Befund | Beleg/Hebel |
|---|---|---|---|
| B1 | INFO | **fx-medium-cap nicht im getesteten Stand**: `git merge-base --is-ancestor 2d56e4a9 HEAD` → nicht Vorgänger von `821ddfd7`. Welle damit 11/12 Merges; der Merge-Branch existiert (`merge-m10-fx-medium-cap` 37bb6dd0). release-prep sollte die Freigabe-Unterlage erst nach dessen Merge schreiben oder den Stand in der Unterlage explizit als "ohne fx-medium-cap" kennzeichnen; danach K2-Sätze einmal gegen neuen main wiederholen. | `git merge-base --is-ancestor 2d56e4a9 HEAD` (rc=1); Merge-Commit 2d56e4a9 |
| B2 | LOW | **verify-input ist inzwischen 29/29 statt 28/28** — ein Check wurde nach dem Briefing-Stand ergänzt. Zahl in Briefing/ACCEPTANCE-Doku aktualisieren, sonst Verwirrung bei Abnahme-Vergleichen. | `k2-input.log` („PASS (29/29 Checks) -> shots/m8-input.json") |
| B3 | LOW | **m10-flake-sweep.mjs schreibt nach `shots/`** statt nach `~/games/.evidence/` — verletzt das E-4-Output-Hygiene-Muster (vgl. verify-terrain.mjs schreibt nach `~/games/.evidence/verify-hygiene/`). Durch `.gitignore` kein Repo-Schaden, aber Belege überleben den Worktree-Abbau dort nicht automatisch. Hebel: `scripts/m10-flake-sweep.mjs:24` (`OUT_DIR = resolve(ROOT, "shots")`) auf `~/games/.evidence/m10-flake-sweep/` umstellen. | Datei zeile 24; JSONs mussten manuell nach `.evidence` kopiert werden |
| B4 | LOW | **verify-input.mjs überschreibt die getrackte Datei `shots/m8-input.json`** statt timestamped nach `.evidence` zu schreiben (gleiches Muster wie B3). Inhalt war diesmal unverändert (git-Diff leer), aber ein FAIL-Lauf würde eine getrackte Abnahme-Datei überschreiben. Hebel: OUT_DIR-Muster aus verify-terrain.mjs übernehmen. | `grep OUT_DIR scripts/verify-input.mjs` (kein Treffer) |
| B5 | LOW | **Board-Race bei parallelen Merges:** `.opencode/board.json` wurde während der Lane zweimal von außen auf einen älteren Stand zurückgesetzt (done-Karten #14414/#14415/#14416 standen wieder auf doing/todo), obwohl die Karten-Commits (+Commit-Shas in den Notizen) existieren. Ursache ist vermutlich ein Read-Modify-Write der Board-Datei durch parallele Lane-/Merge-Jobs. Hebel: Board-Plugin Schreib-Lock (z. B. flock auf `.opencode/board.json`) oder last-write-wins mit Merge der Spalten. | dieser Branch: Rücksetzungen zwischen c66a5d3e und 45b7ffd8 beobachtet, Restaurierung in 9717ee32 |

Kein Spielcode geändert, keine Fremd-Dateien angefasst (nur `.opencode/board.json` + Lane-Doku).

## Zusammenfassung

- Stand: main `821ddfd7` (merge-merge-m10-v10-final-run), Branch `m10-postwave-smoke-r3`
- K1 PASS: tsc rc=0, build rc=0 (439 ms), 248 Dateien / 2678 Tests / 0 Fail
- K2 PASS: verify:final 7/7, verify:input 29/29, terrain Ratio 0.6 + 0 schwarze Fläche (960/1280/1920, rendererValid), acceptance 30/6/6/6/6/2
- K3 PASS: Flake-Sweep einmal, 8034 Ausführungen, 0 FAILs
- K4: 1 INFO + 4 LOW, kein FAIL, keine Bedarfsmeldung
- Belege: `~/games/.evidence/m10-postwave-smoke-r3/`
