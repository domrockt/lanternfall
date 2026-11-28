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

folgt in separatem Commit (#14416).
