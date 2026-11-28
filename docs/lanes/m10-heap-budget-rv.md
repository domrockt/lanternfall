# Lane m10-heap-budget-renderer-valid

**Ziel:** Doms Renderer-Regel maschinell im Heap-Tor-Skript `scripts/m10-heap-budget.mjs`:
`rendererValid` + `invalid` im Output-JSON, Exit 1 bei `rendererValid=false`
(Backlog-Eintrag Argus 17:14Z, Teil 2; Schwester-Lane `m10-fullrun-renderer-valid`
hat Teil 1 = `scripts/fullrun.mjs`, #13787/#13788, bereits geliefert).

**Blocker:** startbar erst nach `merge-m10-heap-gate-retry` — erfüllt, Branch
HEAD enthält den Merge (b7155a27, `Merge branch 'm10-heap-gate-retry'`).

## Karten

| Karte | Status | Commit |
|---|---|---|
| #14254 K1 Integration lf-renderer.mjs | done | ec7816bf |
| #14255 K2 Retry-Logik unangetastet | siehe unten | — |

**Review (reviewer-Subagent, PASS):** 5/5 Prüfpunkte mit Belegen bestanden —
Diff nur Renderer-Zeilen (28+/4−), Exit-Semantik schlüssig, Tests gegen echte
`rendererValid()`-Implementierung, `node --check` rc=0, 27/27 Heap-Tests grün,
Feldvertrag-Tabelle deckt sich mit dem Code. Nits (Diff-Umfang, Tippfehler)
im Nachgang gefixt.

## K2 — Verifikation: Retry-Logik unangetastet, vor_merge-Felder bitgleich

Beleg: `git show ec7816bf -- scripts/m10-heap-budget.mjs`. Der Diff enthält
**ausschließlich** Renderer-Zeilen (28+/4−, reviewer-geprüft):

1. `import { rendererValid } from "./lf-renderer.mjs";` (neu)
2. Mapping `rendererString`/`rendererValidFlag` nach dem Renderer-`page.evaluate` (neu)
3. `measureOnce`-Return: `rendererString, rendererValid: rendererValidFlag` ergänzt (bestehende Felder unverändert)
4. Output-JSON: `rendererString`, `rendererValid`, `invalid` (NEU) nach dem unveränderten PFLICHT-Feld `renderer`
5. Konsolen-Print: `rendererValid=…` ergänzt, Tor-Teil des Prints bytegleich
6. Exit: `const exitCode = measure != null && !measure.rendererValid ? 1 : 0;` (vorher immer 0)

Unangetastet (bytegleich, im Diff nicht enthalten):

- Retry-Mechanik aus heap-gate-retry: `MEASUREMENT_ATTEMPTS`, `classifyError`,
  `RETRYABLE_CLASSES`, `isRetryable`, `withRetry`, `buildCause`
- Tor-Aufruf `evaluateHeapGate({...})` inkl. `gate.fatal = fatal;` und dem
  UNMESSBAR-`gate.cause`-Zweig (HARD/SOFT-Tore in `m10-heap-budget-gate.mjs` ohnehin nicht angerührt)
- Alle vor_merge-JSON-Felder: `script, lane, gitSha, startedAt, endedAt, minutes,
  attempts, renderer, victory, resultReason, truncated, simSeconds, minute1MB,
  timeline, minutePeaks, windowPeaks, fps, errors, crashes, gate, fatal` — nur
  NEU-Felder kommen hinzu, kein Feld geändert oder entfernt.

Exit-Semantik-Note: UNMESSBAR/fatale Läufe **ohne** Messung behalten Exit 0
(Teil-JSON wird geschrieben; Retry-Semantik bleibt wie in heap-gate-retry
verifiziert). Exit 1 nur, wenn ein Messlauf vorliegt und dessen Renderer
ungültig ist (SwiftShader/leer). Begründung: Doms Regel entwertet den
*Beleg*, nicht den Messversuch; ein UNMESSBAR-Lauf ist bereits kein
Tor-Beleg (`gate.verdict=UNMESSBAR`) und würde durch Exit 1 nur die
Retry-Verträge der Schwester-Lane verwässern.

Quell-Guards, die das festnageln: `tests/heap-budget-renderer.test.ts`
("K2 unangetastet: …"), verifiziert mit `npx vitest run
tests/heap-budget-renderer.test.ts tests/heap-budget-retry.test.ts
tests/heap-budget.test.ts` → 27/27 grün; volle Suite 248 Dateien / 2678 Tests grün.

## K3 — tests/heap-budget-renderer.test.ts

9 Tests, Muster `tests/fullrun-renderer-valid.test.ts`:

- Verhalten (gemockt, kein Browser): iGPU-String
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL 4.6)` → valid;
  SwiftShader-Varianten (DevTools-Headless, "SwiftShader",
  "ANGLE (SwiftShader Vulkan Device)") → invalid; fehlender GL (`"none"` →
  `""`) und leerer String → nie valide.
- Quell-Guard: Import von `lf-renderer.mjs`, `"none"`-Mapping, JSON-Felder
  `rendererString`/`rendererValid`/`invalid`, Exit-Code-Ausdruck
  `measure != null && !measure.rendererValid ? 1 : 0` + `process.exit(exitCode)`.
- K2-Guards: Retry-/Tor-Marker weiterhin vorhanden, PFLICHT-Feld `renderer`
  (Objekt mit `vendor`) unverändert im JSON.

## K4 — Beleg + JSON-Feldverträge

**Probelauf entfallen:** `.lf-perf.lock` war belegt (geprüft 20:01Z mit
`flock -n … true` → LOCK-BUSY, eine Parallel-Lane misst). Laut Briefing gilt
dann: **parsing-only Test als Beleg**.

**Beleg (parsing-only):** `tests/heap-budget-renderer.test.ts` 9/9 grün —
Testlauf protokolliert in `~/games/.evidence/m10-heap-budget-renderer-valid/heap-budget-renderer-tests.log`
(20:01Z, 97 ms; Belege liegen außerhalb des Repos und überleben den
Worktree-Abbau; `shots/*` ist gitignored, daher kein git-Beleg).

Die Tests parsen/prüfen direkt den Quellcode (`readFileSync` auf
`scripts/m10-heap-budget.mjs`): Import des Helpers, `"none"`-Mapping,
JSON-Felder `rendererString`/`rendererValid`/`invalid`, Exit-Code-Ausdruck
sowie die K2-Marker (Retry-/Tor-Code unangetastet). Das Verhalten
(iGPU valid / SwiftShader invalid / leer nie valide) ist gegen die echte
`rendererValid()`-Implementierung aus `lf-renderer.mjs` getestet — dieselbe
Funktion, die das Skript im Lauf nimmt.

Ein Nachhol-Probelauf (`flock /home/ai/games/.lf-perf.lock node
scripts/m10-heap-budget.mjs --minutes 1 --out ~/games/.evidence/m10-heap-budget-renderer-valid/m10-heap-rv-probe.json`)
kann jederzeit nachgeholt werden, sobald das Lock frei ist; der JSON-Feldvertrag
ist bereits durch die Quell-Guards fixiert.

## JSON-Feldvertrag (Output `--out <file>`)

| Feld | Typ | Bedeutung |
|---|---|---|
| `renderer` | `{renderer, vendor}` | PFLICHT-Feld, unverändert (Objekt; `"none"` = kein GL) |
| `rendererString` | string | NEU: flacher Renderer-String (wie perf.mjs-JSONs), `""` bei fehlendem GL |
| `rendererValid` | bool | NEU: `rendererString` nicht leer UND nicht SwiftShader |
| `invalid` | bool | NEU: `!rendererValid` (nur bei vorhandenem Messlauf true) |
| `gate.verdict` | string | unverändert: PASS/FAIL/UNMESSBAR (HARD/SOFT-Tore) |

Exit-Code: `0` wenn kein Messlauf (UNMESSBAR, Teil-JSON) **oder** `rendererValid=true`;
`1` wenn Messlauf mit `rendererValid=false` (SwiftShader/fehlender Renderer).
