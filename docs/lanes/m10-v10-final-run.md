# Lane m10-v10-final-run — Endabnahme-Lauf + Doku (2026-11-28)

Ziel: Endabnahme-Lauf (30-min-Echtzeitlauf am Gerät, 2 Läufe für das Heap-Tor) + Gegenprobe
Host-Harness, Doku in `docs/qa/v10-final-2026-11-28.md`, Urteil je Tor + Empfehlung an Lead.
Die v1.0-Markierung (Tag/README/Release) bleibt bei Ops/Lead — nicht Teil der Lane.

Kein Code im src/ oder tests/ geändert (reine Mess-/Doku-Lane).

## Karten

- **K1 #13706** — Skript `scripts/m10-v10-final.mjs` (Commit a378499d): Muster
  m10-v10-device-10min.mjs + fullrun-guard-Tore + gfxinfo/409-Muster aus m10-janky-remeasure.mjs.
  Tore: 6/6 Bosse 300–1800 s ±2 s, 6 Truhen, Sieg dawn, 0 JS-Fehler, FPS ≥ 60, gfxinfo janky < 10 %,
  Heap-Tor retained über Szenen-Teardown strikt ≤ +15 % (2 Läufe); In-run-Heap Minute 1→29 nur als
  gekennzeichnete Beobachtung (Verfahrensanmerkung K4 aus docs/lanes/m10-inrun-tor-sweep.md).
  Renderer-Guard (kein SwiftShader/llvmpipe). `--host`/`--m25` für die K3-Gegenprobe.
- **K2 #13707** — Endabnahme-Lauf am Gerät + Belege: **Lauf 1 abgeschlossen und dokumentiert**
  (FPS 59,1 / janky 0 % / JS-Fehler 849× chunk_5_9 FAIL; Content-/Heap-Tore nicht bewertbar,
  Sim-Endpunkt verfehlt → Skript-Iteration 1, Commit 5ae1d26e). **Lauf 2 abgebrochen** (Abschlussbudget
  per Supervisor-Steer; Skript hing im Lock-Wartezustand).
- **K3 #13708** — Gegenprobe iGPU-Harness: **nicht ausgeführt** (Mess-Sperre durch Parallel-Lanes
  belegt; Restpunkt als offene Karte).
- **K4 #13709** — Tor-Urteile teilausgewertet (Basis Lauf 1, ehrlich als OFFEN/FAIL/PASS markiert),
  Empfehlung an Lead: v1.0-Markierung NOCH NICHT — erst verbindlicher Lauf 2 + chunk_5_9-Fix (#13283)
  im Geräte-Build. Details: `docs/qa/v10-final-2026-11-28.md`.

## Offene Karten (Rest der Lane)

- Verbindlicher Gerätelauf 2 (Heap-Tor 2 Läufe + Content-Tore) + K3-Host-Gegenprobe + K4-Abschlussurteil:
  als offene Karten auf dem Board (Backlog), Skript `scripts/m10-v10-final.mjs` ist fertig
  (`--host --m25`/Volllauf), keine Code-Arbeit mehr nötig.

## Belege

- `~/games/.evidence/m10-v10-final-run/v10-final-device-run1.json` (Lauf 1, 180 Fenster)
- `~/games/.evidence/m10-v10-final-run/doc-lint-v10-final-2026-11-28.json` (Doc-Lint: 12 Dateien,
  7 Funde — alle in Historien-Dokumenten; **0 Funde in der neuen Doku**)
- `shots/abnahme/m10-v10-final-run1-{min05,min15,min25,chest}.png` (Abnahme-Screenshots in git)
- Logs: `~/tmp/m10-v10-final-run-{smoke,k2-run1,k2-run2}.log`
- Skript-Commits: a378499d (K1), 5ae1d26e (Iteration 1), fa59c028/1e3bb914 (Doku)
