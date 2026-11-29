# Lane m11-loading-warmup-repoint — Guard-Repoint loading-warmup-Test

**Auftrag:** Offener Bedarf aus `requests.md` (m11-loading-progress-real, Lane lane-done + gemergt):
Der Guard-String in `tests/loading-warmup.test.ts` muss zum gemergten Stand passen —
`buildWarmupTasks(this)` → `buildWarmupTasks(this, [onProgress-Callback])` bei unveränderter
Verdrahtung 1-Task-pro-Frame.

## K1 — Befund: Repoint bereits über den Merge gelandet → Doku-only

**Entscheidung: Repoint nötig? NEIN.** Der Repoint wurde bereits im Merge von
`m11-loading-progress-real` mitgeliefert (Commit `ea8cf81c`, „K3 #16168 Loading/Boot an echten
Fortschritt angebunden", 2026-11-29 00:51Z). Diff-Zitat aus diesem Commit:

```diff
-    expect(LOADING_TS).toContain("buildWarmupTasks(this)");
+    expect(LOADING_TS).toContain("buildWarmupTasks(this,");
+    // m11-loading-progress-real K3: gewichteter Fortschritts-Tracker angeschlossen.
+    expect(LOADING_TS).toContain("createProgressTracker");
```

Das ist exakt die im Briefing geforderte Form: Guard pinnt den Aufruf **mit** onProgress-Callback.

Verdrahtung 1-Task-pro-Frame unverändert (src/scenes/Loading.ts):

- Zeile 135: `this.tasks = buildWarmupTasks(this, (frac) => { ... })` (Aufruf mit Callback)
- Zeile 140: `this.time.addEvent({ delay: 1, loop: true, callback: this.runChunk, ... })` —
  genau ein Task pro Frame, Titel-Start weiterhin erst nach dem letzten Task (`startTitleOnce`).
- Signatur in `src/gfx/warmup.ts:305-307`: `buildWarmupTasks(scene, onProgress?: (frac, label) => void)`.

Der Branch stand exakt auf main (`git log main..HEAD` leer, `git diff main...HEAD` leer) —
es gab **keine Code-Änderung in dieser Lane** (K2 entfällt).

## K3 — Suite-Belege

- `npx tsc --noEmit` → rc=0.
- `npx vitest run tests/loading-warmup.test.ts` → 10/10 passed.
  Beleg: `~/games/.evidence/m11-loading-warmup-repoint/vitest-loading-warmup.json`.
- `npm test` (volle Suite) → erster Lauf 1 failed / 2981 passed: nur
  `tests/sim-parity-guard.test.ts` (Playwright `waitForScene` Timeout 8000 ms im
  Browser-Harness). Retry einmalig: `npx vitest run tests/sim-parity-guard.test.ts` → 1/1 passed.
  **Flake, nicht lane-relevant** — diese Lane hat keine src-Änderung vorgenommen.
  Log: `~/tmp/m11-loading-warmup-repoint-fulltest.log`.
- `npm run build` nicht erneut ausgeführt: Doku-only-Lane ohne src-Änderung; der gemergte
  Stand (Commit `ea8cf81c` inkl. Tests) wurde bereits gebaut/gemergt.
- Strukturierter Befund: `~/games/.evidence/m11-loading-warmup-repoint/k1-befund.json`.

## Offene Punkte

Keine. Bedarf aus `requests.md` (m11-loading-warmup-repoint) ist damit abgeschlossen.
