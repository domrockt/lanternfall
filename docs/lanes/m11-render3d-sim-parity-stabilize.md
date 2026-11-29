# Lane m11-render3d-sim-parity-stabilize — Flakey sim-parity-guard stabilisieren

Ziel: `tests/sim-parity-guard.test.ts` (Sim-Ketten-Determinismus, 1 Seed × 2 Reps) ist
flakey (Befund 1 in dispatch/m11-render3d-lighting-mood-run1.log; Nit
m11-render3d-boss-sim-bind 05:02Z). Entweder stabilisieren ODER echten
Determinismus-Bruch belegen. Karten: #18067 K1 Repro · #18068 K2 Robustheit ·
#18069 K3 echter Bruch (entfällt) · #18070 K4 Nachweis. Belege:
`~/games/.evidence/m11-render3d-sim-parity-stabilize/`.

---

## K1 (#18067): Repro 3× — Flake reproduziert, Ursache = Boot-Timeout unter Last

Läufe: 3× `npx vitest run tests/sim-parity-guard.test.ts` direkt hintereinander,
ohne flock (lastunabhängig gemäß Lane-Regeln), 2026-11-29 06:26–06:27Z.
Belege: `~/games/.evidence/m11-render3d-sim-parity-stabilize/k1-run{1,2,3}.log`.

| Lauf | Start (UTC) | loadavg (1/5/15, 20 Kerne) | Dauer | rc |
|---|---|---|---|---|
| 1 | 06:26:17Z | 8.5 / 11.7 / 13.6 | 16 s | 0 |
| 2 | 06:26:33Z | 10.3 / 12.0 / 13.7 | 16 s | 1 |
| 3 | 06:26:49Z | 13.2 / 12.5 / 13.8 | 21 s | 1 |

**Failure-Mode (Lauf 2 und 3 identisch):** NICHT eine Marken-/Event-Divergenz —
das Parity-Skript stürzt im Boot ab:

```
page.waitForFunction: Timeout 8000ms exceeded.
    at waitForScene (scripts/harness.mjs:115)
    at runRep (scripts/m11-sim-parity.mjs:124)
```

d. h. `waitForScene(page, "title")` bzw. `window.__lf`-Warte fix 8 s (harness.mjs
Default), Chromium/Phaser-Boot braucht unter Last länger. Die 8 s sind von der
Maschinenlast abhängig, nicht vom Seed → **last-/timing-abhängiger Flake**,
kein Determinismus-Bruch (K3 entfällt; die Marken wurden in keinem fehlgeschlagenen
Lauf überhaupt erreicht, `dist`-Stand identisch, gleicher Seed 101).

Konsistent damit: boss-sim-bind-Kontrolllauf 05:02Z grün (11,9 s) bei geringer Last.

Entscheidung: K2 — Boot-Phase lasttolerant machen (größerer Boot-Timeout +
begrenzte Boot-Wiederholung im Parity-Skript), Vertrags-Assertions unangetastet.

## K2 (#18068): Harness lastunabhängig — Boot-Timeout + Boot-Retry im Skript

Änderung NUR am Zeit-/Wiederholungsrahmen:

- `scripts/m11-sim-parity.mjs`: Boot-Phase (goto, `window.__lf`, title/charselect/run)
  mit `BOOT_TIMEOUT = 30 s` statt fix 8 s; auf `TimeoutError` in der Boot-Phase
  maximal `--retries=2` zusätzliche Boot-Versuche je Rep (Default 2, im Test
  explizit `--retries=2` gepinnt). Das Lauf-Fenster (Marken bis 30 s sim-time,
  600-s-Warte) wird NICHT wiederholt — ein Timeout dort bleibt ein echter Fehler.
- `tests/sim-parity-guard.test.ts`: `--retries=2` übergeben; Test-Timeout
  240 s → 360 s, execFileSync-Timeout 200 s → 300 s (Worst-Case: 2 Reps × 3
  Boot-Versuche je ~35 s; Happy-Path unverändert ~13–16 s).

**Vertrags-Assertions inhaltlich UNVERÄNDERT** (Intention-Diff = 0):
`deterministic:true`, `seeds=[101]`, `reps=2`, `limitSeconds=30`,
`marksPerRep=[30,30]`, `diffs=[]`, beide Rep-Dumps `toEqual` bitgleich
(Marken + Boss-Events), fortlaufende Sekunden, monotoner Spawn-Zähler,
`calls > 0`, Spawn-Bucket-Format. Kein `--retry` auf Vitest-Ebene (würde auch
echte Divergenz-Failures wegrandomisieren); Retry greift nur bei Boot-Timeout.

## K3 (#18069): entfällt — kein Determinismus-Bruch belegbar (Doku-only-Abschluss)

K1 zeigt Boot-Timeouts unter Last (8-s-`waitForScene`-Default in scripts/harness.mjs,
Lastabhängig, VOR jedem Markenvergleich), keine Marken-Divergenz. Die Sim-Kette bleibt
deterministisch (K1-Verdict `~/games/.evidence/m11-sim-parity-guard/m11-sim-parity.json`,
3 Seeds × 2 Reps bitgleich). Kein Bedarfsmeldung-Bedarf in
`/home/ai/games/.dispatch/requests.md`, kein src-Fix — die Divergenzklasse
(worldView-Leser im Sim-Pfad) ist durch den Guard weiterhin abgedeckt, die
Vertrags-Assertions wurden nicht angetastet.

## K4 (#18070): Nachweis

**3/3 Läufe des stabilisierten Guards grün** (ohne flock, Last-Kontext je Lauf,
Belege `~/games/.evidence/m11-render3d-sim-parity-stabilize/k4-run{1,2,3}.log`):

| Lauf | Start (UTC) | loadavg (1/5/15) | Dauer | rc |
|---|---|---|---|---|
| 1 | 06:31:55Z | 12.1 / 13.0 / 13.8 | 19 s | 0 |
| 2 | 06:32:14Z | 15.0 / 13.6 / 14.0 | 14 s | 0 |
| 3 | 06:32:28Z | 13.7 / 13.4 / 13.9 | 13 s | 0 |

Zum Vergleich K1 (vor dem Fix): 2/3 rot unter loadavg 10–18. Nach dem Fix: 3/3 grün
bei gleicher Last-Lage. Ein einzelner Validierungslauf direkt nach K2: grün, 18 s
(`k2-run1.log`, loadavg 13,0).

**Intention-Diff = 0:** Die Vertrags-Assertions in `tests/sim-parity-guard.test.ts`
sind inhaltlich unverändert (Exitcode 0, `deterministic:true`, `seeds=[101]`,
`reps=2`, `marksPerRep=[30,30]`, `diffs=[]`, beide Rep-Dumps `toEqual` bitgleich —
Marken + Boss-Events —, fortlaufende Sekunden, monotoner Spawn-Zähler,
`calls > 0`, Spawn-Bucket-Format). Geändert wurde nur der Zeit-/Wiederholungsrahmen:
Boot-Timeout 8 s → 30 s (im Skript, harness.mjs unberührt), Boot-Retry
`--retries=2` nur für die Boot-Phase, Test-Timeout 240 s → 360 s,
execFileSync-Timeout 200 s → 300 s.

**Suite + Build (Abnahme):** `npm run build` rc=0, `npm test` 308 Dateien /
3289 Tests, 0 fail (Belege `k4-build.log`, `k4-suite.log`). `npx tsc --noEmit` rc=0.
`src/**` unberührt (Änderungen nur in `scripts/m11-sim-parity.mjs` +
`tests/sim-parity-guard.test.ts`, geprüft per `git diff --stat main..HEAD`).
