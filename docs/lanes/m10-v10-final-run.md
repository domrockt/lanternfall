# Lane m10-v10-final-run — Endabnahme-Lauf + Doku (2026-11-28)

Ziel: Endabnahme-Lauf (30-min-Echtzeitlauf am Gerät, 2 Läufe für das Heap-Tor) + Gegenprobe
Host-Harness, Doku in `docs/qa/v10-final-2026-11-28.md`, Urteil je Tor + Empfehlung an Lead.
Die v1.0-Markierung (Tag/README/Release) bleibt bei Ops/Lead — nicht Teil der Lane.

Kein Code im src/ oder tests/ geändert (reine Mess-/Doku-Lane).

## Karten

- **K1 #13706** — Skript `scripts/m10-v10-final.mjs` (Commit a378499d, Iteration 1: 5ae1d26e): Muster
  m10-v10-device-10min.mjs + fullrun-guard-Tore + gfxinfo/409-Muster aus m10-janky-remeasure.mjs.
  Tore: 6/6 Bosse 300–1800 s ±2 s, 6 Truhen, Sieg dawn, 0 JS-Fehler, FPS ≥ 60, gfxinfo janky < 10 %,
  Heap-Tor retained über Szenen-Teardown strikt ≤ +15 % (2 Läufe); In-run-Heap Minute 1→29 nur als
  gekennzeichnete Beobachtung (Verfahrensanmerkung K4 aus docs/lanes/m10-inrun-tor-sweep.md).
  Renderer-Guard (kein SwiftShader/llvmpipe). `--host`/`--m25` für die K3-Gegenprobe.
- **K2 #13707 + Rest #13710** — Geräteläufe (Redmi Pad Pro, Build `11f929c7` 17:14Z, vor chunk-/blend-Fix):
  - **Lauf 1** (18:0x–18:4xZ, Commit 1e3bb914): FPS 59,1/janky 0 %/849× chunk_5_9-FAIL; Results nicht
    erreicht → Content-/Heap-Tore nicht bewertbar.
  - **Lauf 2** (19:44–20:14Z, Commit 3da60a1c): **alle Tore bewertbar** — Content-Tore 4/4 PASS
    (Bosse exakt ±0 s, 6/6 besiegt, 6/6 Truhen, dawn), janky 0 % (0/168 186);
    FAIL: js-errors 770× chunk_* (reines Build-Stand-Problem — Fix gemergt b5cb3c6b, auf main grün),
    FPS 58,9 < 60 (konsistent knapp, Pacing-Ursachenklasse), **Heap retained über Teardown +50,5 %**
    (neuer Befund, Hebel #2438/#2439/TextureManager-chunks).
  - **Screenshot-Befund:** Playwright-CDP-Shots am Gerät = Blank-Frames (eine Farbe); echter
    Ergebnis-Screen via device-bridge `/screenshot` (Muster m10-v10-device-panels.mjs):
    `shots/abnahme/m10-v10-final-run2-result.png`. In-Run-Shots fehlen für beide Läufe.
- **K3 #13708 + Rest #13711** — Host-Gegenprobe (main 5731ab22, Mesa Intel RPL-S, Renderer-String im
  Beleg): fullrun-guard **PASS** (alle Content-Tore, 0 JS-Fehler); M25-Fenster `--host --m25`
  **FPS 60,0 / p95 16,8 ms → PASS**; Heap-Teardown +45,7 % (konsistent zum Gerät → echter Befund).
  Restbefund: 22× chunk_* auf dem skipTo-Pfad (Rest-Doppel-Add-Stelle nach #13283, Folge-Karte
  gameplay-dev empfohlen). Belege: `~/games/.evidence/m10-v10-final-run/host-{fullrun-guard,m25}.json`.
- **K4 #13709** — Urteil je Tor + Empfehlung: 5/8 Tore PASS, 3 FAIL (JS-Fehler: nur Build-Stand;
  FPS knapp: Pacing-Job läuft; Heap: plattformübergreifend echt). **Empfehlung: v1.0 NOCH NICHT** —
  erst Gerätelauf gegen Fix-Build (JS-Fehler-Tor) + Pacing-Merge (FPS-Tor) + Heap-Fix-Karte(n);
  Positiv: gesamter Content-Ablauf inkl. Bosstiming und Sieg auf dem Gerät vollständig PASS.
  Details + Hebelliste: `docs/qa/v10-final-2026-11-28.md` (K4/Offene Punkte).

Belege: `~/games/.evidence/m10-v10-final-run/` (run1/run2/host-JSONs, doc-lint), Abnahme-Bilder
`shots/abnahme/`. Versuch-2-Verlauf: Session-Ausfall von Versuch 1 überstanden — Lauf-2-Prozess
lief weiter, Board-State (Verwechslung „abgebrochen") korrigiert, verfrühtes `.lane-done` von
Versuch 1 entfernt (f5c41bd1) und nach Abschluss neu gesetzt.
