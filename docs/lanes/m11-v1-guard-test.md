# Lane m11-v1-guard-test — v1-Baseline-Guard-Test nach main

## Auftrag
Der Guard-Test für die committeten v1-Referenz-Baselines (Lane m11-v1-baseline) konnte dort nicht
gecommittet werden (claimcheck blockte an `tests/**` von m11-split; Beleg: requests.md 21:40Z,
Lane-Commit-Versuch 475a8bc7). Die Baseline-JSONs sind über merge-m11-v1-baseline in main; nur der
Test fehlte. Diese Lane bringt ihn nach main.

## K1 — Vorbedingungen (PASS)
- (a) merge-m11-v1-baseline in main: `docs/baselines/` enthält alle 4 JSONs
  (`m11-v1-determinism.json`, `m11-v1-balance-corridor.json`, `m11-v1-fullrun-guard.json`,
  `m11-v1-golden-frame.json`), Merge-Fix-Commits aadd0593/b87fa3c9 in main-Historie.
- (b) claimcheck frei: keine fremde Lane claimed mehr `tests/**` als Glob — nur Einzeldateien
  (`tests/sim-events.test.ts` → m11-split-events, `tests/telemetry.test.ts` → merge-m11-telemetry-tests);
  `tests/v1-baseline.test.ts` ist explizit meinem Job m11-v1-guard-test zugewiesen
  (Beleg: `/home/ai/games/.dispatch/claims.json`, Stand 28.11. 22:4xZ).

## K2 — Test übernommen
- Quelle: Sicherungskopie `/home/ai/games/.evidence/m11-v1-baseline/tests-v1-baseline.test.ts`
  (139 Zeilen, byteidentisch per `diff -q`).
- Ziel: `tests/v1-baseline.test.ts` — unverändert, kein Fix nötig (Suite erfasst die Datei).
- Ein Commit: `M6-m11-v1-guard-test: #15370 …`

## K3 — Testergebnis
- Gezielt: `npx vitest run tests/v1-baseline.test.ts` → **4/4 grün** (169 ms).
- Gesamt: `npm test` → **2726/2726 Tests in 255 Dateien, 0 fail** (~9.4 s).
- `npx tsc --noEmit` → rc=0.
- Der Test prüft: Baseline-Vollständigkeit + Meta (lane/generatedAt/mainCommit/Renderer ohne
  SwiftShader), Aktualität (`mainCommit` ist Ancestor von HEAD, Alter < 90 d), Determinismus
  (3 Seeds bitgleich, Marken > 0), Balance-Korridor (accepted, Endlevel 25–40, Boss 20–60 s,
  kein Tod vor min 15), Fullrun-Guard (6/6 Bosse+Truhen, Sieg dawn, 0 JS-Fehler), Golden-Frame
  (sha256-Hashes je Seed 101/202/404, final scene = run).

## Hinweise
- Worktree-HEAD bei Lane-Start: b81e733c (main lag mit 3185a663 minimal vorn; Baseline-Commits sind
  Ancestors, der `expectFresh`-Ancestor-Check läuft deshalb auch hier grün). Merge in main übernimmt
  der Merge-Job.
- Board-Karte #15370 (Block #15370–#15389), angelegt+`doing` beim Start, nach grünem Commit `review`.
