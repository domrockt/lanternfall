# Lane m11-telemetry-tests — Nachzieh-Unit-Tests für die Telemetry-K2-Additions

Bedarf (`~/games/.dispatch/requests.md`, 21:47Z): Die Probe `scripts/m11-telemetry-3d.mjs`
der Lane m11-telemetry-3d deckt die K2-Additions nur integrationistisch mit echtem WebGL.
Diese Lane ergänzt Unit-Tests in `tests/telemetry.test.ts`. **Kein src-Code** —
`src/telemetry.ts`/`src/debug.ts` gehören zur wartenden Lane `m11-telemetry-3d`.

## K0 — Vorab-Prüfung: Telemetry-Merge in main (#15305)

- `git merge-base --is-ancestor m11-telemetry-3d HEAD` → rc=0. Der Zweig ist über
  Merge **3cc661d5** (`Merge branch 'm11-telemetry-3d'`) bzw. Merge-Commit
  **0ec6fb62** (`merge-merge-m11-telemetry-3d: Kontroll-Screenshots (fast-path)`)
  in main und damit in diesem Worktree (b81e733c) enthalten.
- Folge: Die K2-Interfaces (`readGlRendererInfo`, `collectStandaloneRendererInfo`,
  `recordFramesFromStep`, `TelemetryEnv.canvasW/H`) sind im Stand getestet —
  **keine** Tests gegen nicht-gemergte Interfaces, kein Doku-only-Ausweg nötig.

## K1/K2 — Baseline + 4 Nachzieh-Unit-Tests (#15306)

**Baseline (22:40Z, vor den neuen Tests):**
- `tests/telemetry.test.ts`: **19 Tests, 19/19 grün** (npx vitest run).
- Hinweis zur Bedarfsmeldung: Dort steht „38/38 grün“ — die Datei umfasst aktuell
  19 Tests (auch im Zweig m11-telemetry-3d identisch, geprüft via
  `git show m11-telemetry-3d:tests/telemetry.test.ts`). Die 38 sind in der Datei
  nicht reproduzierbar; möglicherweise Suites-zusammengezählt. Baseline hier
  ehrlich: 19/19. Nach den 4 neuen Tests: **23/23 grün**.

**Neue Tests (alle im describe-Block „K2-Additions m11-telemetry-3d (Nachzug-Unit-Tests)“):**

1. `readGlRendererInfo(null)` → komplett neutrale `GlRendererInfo`
   (`context:"none"`, leere Strings, 0, `[]`, alle Precision-Felder `null`),
   nie werfend. Import-Muster wie `tests/m25-density-mode.test.ts`:
   `vi.mock("phaser")` + dynamischer Import, weil `src/debug.ts` bei Modul-Init
   `window` liest.
2. `collectStandaloneRendererInfo()` ohne WebGL/document →
   `{ renderer:"", vendor:"", context:"none" }`, wirft nicht (Node-Testlauf).
3. `TelemetryOptions.recordFramesFromStep=false`: `start()` hängt **keinen**
   Phaser-`step`-Listener an (3D-rAF speist `recordFrame()` selbst; externe
   Einspeisung verifiziert via `collect().frameMsMax`), Default (undefined)
   hängt weiterhin `step` an (2D-Pfad bitleich).
4. `TelemetryEnv.canvasW/H` landen gerundet im Sample
   (`buildSample`: 1270.6→1271, 719.4→719; ohne Felder → 0/0).

**Abnahme:** `npx vitest run tests/telemetry.test.ts` 23/23 grün; ganze Suite
`npm test`: **254 Dateien / 2726 Tests, 0 fail**; `npx tsc --noEmit` rc=0;
`git diff` berührt nur `tests/telemetry.test.ts` (+ Board/Doku).

## K3 — Belege + Abschluss (#15307)

- Probe-Beleg der Ursprungs-Lane (echtes WebGL, RPL-S-iGPU, kein SwiftShader):
  `~/games/.evidence/m11-telemetry-3d/m11-telemetry-3d-probe.json` (8/8 PASS,
  Urteil der m11-telemetry-3d-Lane in `docs/lanes/m11-telemetry-3d.md`).
- Kein eigener Mess-/Screen-Beleg nötig: reine Test-Karte, Beleg ist der
  Testlauf (Zahlen oben).
- Offene Punkte: keine.
