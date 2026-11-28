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
- **K2 #13707** — Endabnahme-Lauf am Gerät + Belege (JSON `~/games/.evidence/m10-v10-final-run/`,
  Screenshots Minute 5/15/25 + Truhe + Ergebnis), APK-Stand dokumentiert.
- **K3 #13708** — Gegenprobe iGPU-Harness (fullrun-guard Content-Tore + M25-FPS-Fenster) für die Host-Tore.
- **K4 #13709** — Urteil je Tor (PASS/FAIL + Abweichung), Empfehlung an Lead, Doc-Lint, `.lane-done`.

*(Belege und Messwerte werden nach Abschluss der Läufe ergänzt.)*
