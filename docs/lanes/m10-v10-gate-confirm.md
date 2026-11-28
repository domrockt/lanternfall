# Lane m10-v10-gate-confirm — v10-Gate-Bestätigung auf main nach Merge-Welle (2026-11-28)

## Ausgangslage

Das v10-Gate-Urteil von m10-v10-gate-rerun (17:37Z, main 11f929c7) war **FAIL ausschließlich
js-errors-0**: 13× `Texture key already in use: chunk_*` (Folgetor: fullrun-inhalt). Der Fix ist in
Lane m10-ground-chunk-tex-dup gelandet (K2 Key-Wiederverwendung an GroundRenderer Z.807/859, K3
Guard-Test). Diese Lane belegt mit dem **unveränderten Instrument**
(`scripts/m10-v10-gate-rerun.mjs` → Suite `scripts/m10-v10-gate.mjs`, kein zweiter Mess-Apparat,
disjunkt zu m10-golden-frame-rebaseline-r4), dass das Gate auf dem neuen main **PASS** ist.

Worktree: `/home/ai/games/lf-lanes/m10-v10-gate-confirm`, Branch `m10-v10-gate-confirm`,
main-Basis `37bb6dd0` (nach den 3 Merges; `m10-ground-chunk-tex-dup` b5cb3c6b und
`m10-heap-budget-renderer-valid` 82cbf3d0 per `git merge-base --is-ancestor` als enthalten geprüft).

## K1 — 2 Gate-Läufe (#14517): PASS

Instrument unverändert, Aufruf `flock /home/ai/games/.lf-perf.lock node scripts/m10-v10-gate-rerun.mjs`
(Ein-Aufruf = 2 feste Läufe). Belege:

- `~/games/.evidence/m10-v10-gate-confirm/gate-run1.json` — **PASS**, 2026-11-28T21:04:23Z
- `~/games/.evidence/m10-v10-gate-confirm/gate-run2.json` — **PASS**, 2026-11-28T21:06:24Z
- Exit-Code des Rerun-Wrappers: **0** (Log: `~/tmp/m10-v10-gate-confirm/k1-gate.log`)
- **Renderer-String (Pflicht, Regel 6):** beide Läufe
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — echter GPU-Renderer,
  **kein SwiftShader**, Tor `renderer-pflicht` PASS.

Urteil je Tor (identisch in beiden Läufen):

| Tor | Lauf 1 | Lauf 2 |
|---|---|---|
| renderer-pflicht | PASS | PASS |
| fps-avg | PASS | PASS |
| frame-p95 | PASS | PASS |
| content-counts | PASS (30/6/6/6/6/2) | PASS (30/6/6/6/6/2) |
| js-errors-0 | PASS (jsErrors 0, verifyChecksFailed 0) | PASS (jsErrors 0, verifyChecksFailed 0) |
| fullrun-inhalt | PASS (6 Bosse 300–1800 s, 6 besiegt, 6 Truhen, Sieg dawn) | PASS |
| heap-retained | PASS | PASS |

Beobachtung (Warnung, kein Tor): „Minute-25-Top-up nicht gehalten (avg 81/56 < 200 Gegner)“ —
Bestandteil der Run-JSONs (`warnings`).

### Vorkommnisse während K1 (ehrlich berichtet)

- **21:05Z, selbst verursacht:** ein Test-`import()` des noch nicht import-sicheren K3-Wrappers
  führte dessen Top-Level aus und startete ungewollt einen Suite-Lauf **ohne Lock**. Ich habe die
  Prozesse (Wrapper 13021, Suite 21579/21638) bei ~21:07Z beendet, die dabei geschriebenen
  Dateien in `~/games/.evidence/m10-v10-gate-confirm/` gelöscht und den Wrapper import-sicher
  gemacht (main-Guard). Die oben genannten kanonischen K1-Belege stammen aus dem Lock-geschützten
  Rerun-Lauf (`~/games/.evidence/m10-v10-gate-rerun/run{1,2}.json`, 21:04/21:06Z) und sind von
  dem Vorfall nicht berührt; der unbeabsichtigte parallele Lauf konnte die gemessenen Werte nur
  **belasten** (Mehr-LAST), nie entlasten — PASS bleibt konservativ gültig.
- **21:08–21:10Z, zweiter Agent derselben Lane:** ein nicht von mir gestarteter Prozess
  (`node scripts/m10-v10-gate-confirm.mjs`, PID 29358, hielt `/home/ai/games/.lf-perf.lock`)
  überschrieb zwischenzeitlich die Dateien `gate-run{1,2}.json` + `verdict-table.md` in meinem
  Evidence-Ordner (auch PASS, echter Renderer). Auflösung: es war ein paralleler Agent desselben
  Lane-Jobs („Versuch 2“-Muster). Er hat damit den echten Bug in meinem K3-Wrapper gefunden
  (Suite loggt kein JSON auf stdout → Urteil war `null`, Exit 1 trotz PASS) und den Fix
  committet: **5f2b9690** — Wrapper liest das Urteil jetzt aus der `--out`-Datei. Ich habe die
  kanonischen K1-Belege (21:04/21:06Z) wiederhergestellt und `verdict-table.md` ohne neuen
  Messlauf aus ihnen regeneriert (beide Läufe PASS, Renderer korrekt in der Tabelle).

## K2 — Delta gegen das 17:37Z-Urteil (#14519)

| Tor | 17:37Z (main 11f929c7) | jetzt (main 37bb6dd0) | Erwartung erfüllt |
|---|---|---|---|
| js-errors-0 | **FAIL** — 13× `Texture key already in use: chunk_*` | **PASS** — 0 jsErrors (beide Läufe) | ja |
| fullrun-inhalt | FAIL (Folge des js-errors-FAILs) | **PASS** | ja |
| renderer-pflicht | PASS (Intel RPL-S) | PASS (identischer String) | ja |
| fps-avg, frame-p95, content-counts, heap-retained | PASS | PASS — unverändert | ja |
| **Gesamt** | **FAIL** | **PASS** (beide Läufe, Exit 0) | ja |

**Kein FAIL → keine Hebelliste, keine Bedarfsmeldung nötig.** Die 13 Texture-Key-Duplikate sind
durch den GroundChunk-Fix (Key-Wiederverwendung an `GroundRenderer` Z.807/859) behoben; alle
übrigen Tore blieben unverändert PASS.

Querverweis in `docs/qa/v10-final-2026-11-28.md` ist laut Abnahme im PASS-Fall **nicht nötig**
(final-run läuft parallel und setzt dort K2).

## K1b — heap-rv Probelauf (#14518): Beleg erbracht (rendererValid=true)

Einmaliger 1-min-Probelauf des Renderer-Gate-Teils von `scripts/m10-heap-budget.mjs`
(geliefert 82cbf3d0, **Skript unverändert**):

```bash
flock -n /home/ai/games/.lf-perf.lock node scripts/m10-heap-budget.mjs --minutes 1 \
  --out ~/games/.evidence/m10-v10-gate-confirm/heap-rv-probe.json
```

- **Beleg:** `~/games/.evidence/m10-v10-gate-confirm/heap-rv-probe.json` (21:15Z) —
  `rendererValid=true`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
  `gitSha = 8a1f8419`, `minutes = 1`, `errors = []`
- **Exit-Code:** 124 (`timeout 200` nach Ausgabe des Urteils — das Skript hängt nach dem
  flush-then-exit-Urteil am Browser-Cleanup)
- Zwei frühere Versuche (21:08Z, 21:10Z) scheiterten an **Lock busy** (`flock -n` Exit 1, Sperre
  hielt der Fremdprozess 29358) — kein Polling, gemäß Briefing kein Warten; nach Freigabe ein
  dritter Versuch, der den Beleg lieferte.

**Ehrliche Einordnung:** Der **Renderer-Gate-Teil** (Gegenstand des Probelaufs) funktioniert:
`rendererValid=true` wird korrekt maschinell ins JSON geschrieben und der echte Renderer-String
mitgeführt. Die **Heap-Messung selbst** war in diesem Probelauf `UNMESSBAR` (Fehlerklasse
`target-closed`: `page.waitForTimeout: Target page, context or browser has been closed`, 2
Versuche, `victory=false`, `hardPass=false` wegen fehlender Minute-1-Referenz). Das ist ein
Befund für die Besitzer-Lane m10-heap-budget-renderer-valid (Browser-Cleanup/Robustheit bei
1-min-Läufen), keine Gate-Aussage über Lanternfall — die Gate-Aussage kommt aus K1.

## K3 — Wrapper `scripts/m10-v10-gate-confirm.mjs` (#14520)

Dünner Wrapper um die unveränderte Suite, committet als `8a1f8419`:

- 2 feste Läufe von `scripts/m10-v10-gate.mjs`, Ergebnis-JSONs nach
  `~/games/.evidence/m10-v10-gate-confirm/gate-run{1,2}.json`
- schreibt/druckt Urteil-Tabelle je Tor nach `verdict-table.md` (buildTable exportiert,
  Logik gegen echte Run-JSONs geprüft); liest das Urteil aus der `--out`-Datei statt stdout
  (Fix 5f2b9690 durch den zweiten Agenten der Lane — Suite loggt kein JSON auf stdout)
- import-sicher (main-Guard; siehe Vorkommnis 21:05Z)
- Exit-Codes: 0 = beide PASS, 1 = FAIL/kein Urteil, 2 = Renderer ungültig
- `npx tsc --noEmit` grün

Einzeiler für release-prep:

```bash
flock /home/ai/games/.lf-perf.lock node scripts/m10-v10-gate-confirm.mjs
```

## Fazit

Das v10-Gate ist auf dem aktuellen main (37bb6dd0) **PASS in beiden Läufen** mit echtem
GPU-Renderer — der einzige FAIL des 17:37Z-Urteils (js-errors-0) ist durch den
GroundChunk-Texture-Key-Fix behoben. release-prep hat damit den Gegenbeleg zum alten FAIL.
