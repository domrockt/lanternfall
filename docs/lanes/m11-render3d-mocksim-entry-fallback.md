# Lane m11-render3d-mocksim-entry-fallback

Ziel: Der Mock-Fallback im 3D-Entry darf nicht mehr still wie eine echte Quelle
durchgehen. Umsetzung des K4-Vorschlags 1+3 der Lane m11-render3d-mocksim-exit
(docs/lanes/m11-render3d-mocksim-exit.md): main.ts-Fallback entschärfen, Pins
mitziehen, Label pflegen, Abnahme. Nachtrag Dora: serialisiert hinter
m11-render3d-kamera-zielbild (beide claimen src/render3d/main.ts); diese Lane
startet nach deren lane-done (8e235504) — Kamera-Commit liegt in main, die
Fallback-Zeile liegt daneben (kein Konflikt).

## Karten

- #20062 K1 Fallback entschärfen (src/render3d/main.ts)
- #20063 K2 Pins mitziehen (tests/render3d-sim-bind.test.ts, tests/render3d-mocksim-exit.test.ts)
- #20064 K3 Label-Pflege (src/render3d/mockSim.ts + Pin)
- #20065 K4 Abnahme (Probe rc=0, Build, Suites, iGPU-Beleg)

## K1 — Neues Verhalten des Entry (#20062)

Vorher (main.ts, hier Zeile 230): `const source: SimSource = injected ?? createMockSource();`
— ohne Injektion lief der 3D-Entry still auf dem Mock (Label „MOCK (fallback)“).

Neu:

1. **Quellen-Gate in `createRenderer`** (main.ts, Quellen-Block):
   - Mit Injektion (`options.simSource`): Verhalten bitgleich zum echten Pfad.
   - Ohne Injektion UND ohne `?mock=1`: **harter throw** —
     `[lf3d] Keine SimSource: Entry verweigert den Start — ?sim=bind (echte Sim-Kette) oder ?mock=1 (Debug-Mock) erforderlich.`
   - Ohne Injektion MIT `?mock=1`: `injected ?? debugCreateMockSource()` (die
     einzige `debugCreateMockSource()`-Stelle in main.ts, genau EINE).
2. **Boot-Gate** (main.ts, `if (typeof window !== "undefined")`): verweigert den
   Start bereits vor `createRenderer()`, wenn weder `?sim=bind` noch `?mock=1`
   gesetzt ist. `?sim=bind` → Injektion `createSimBindSource()` (unverändert);
   `?mock=1` → `{}` (das Quellen-Gate erzeugt den Debug-Mock).
3. **kind-basiert statt `!injected`**: da der Debug-Mock jetzt als Injektion
   durchgeht, erkennen die Mock-Sonderpfade (Weltfeld-Anker-Shift, Demo-HUD,
   Props-Anker) die Mock-Quelle über `source.kind === "mock"` statt
   `!injected` — Verhalten bitgleich zum alten Fallback-Pfad; die
   Bind-Referenz (BossMirror) wird nur für `kind === "sim"` gesetzt.

Import-Seite: main.ts importiert `debugCreateMockSource` statt des deprecated
`createMockSource` (im Produktionspfad kommt `createMockSource` nicht mehr vor).

## K2 — Pins mitziehen (#20063)

- tests/render3d-sim-bind.test.ts: Fallback-Pin („Fallback bleibt
  createMockSource“) ersetzt durch Debug-Gate-Pin — main.ts darf KEINEN
  deprecated `createMockSource()`-Call mehr enthalten, muss `?mock=1`-Gate +
  Startverweigerung + `debugCreateMockSource()` pinnen. Label-Pin
  `toContain("fallback")` → `"debug"` (K3) + negative Assertion.
- tests/render3d-mocksim-exit.test.ts Pin 3: **Whitelist geleert** — der
  deprecated Pfad wird in src/render3d NIRGENDWO mehr erzeugt
  (`(?<!debug)createMockSource\(` → `[]`); `debugCreateMockSource` nur in
  main.ts, genau EINE Call-Stelle, hinter `?mock=1`. Toter Helper
  `mockCreationFiles` entfernt.

## K3 — Label-Pflege (#20064)

`mockSim.ts`: Label `MOCK (fallback) seed=…` → `MOCK (debug) seed=…` (der Mock
ist nur noch im Debug-Kontext sinnvoll); Interface-Doku angepasst;
deprecated-Kommentar von createMockSource aktualisiert (Restpfad-Verweis auf
den nun entfernten main.ts-Fallback getilgt, Bestands-Tests bleiben legitim).

**Disponent-Abweichung:** src/render3d/mockSim.ts steht nicht in „Deine
Dateien“ des Briefings; die Datei ist laut /home/ai/games/.dispatch/claims.json
unbeansprucht. Request-Zeile in /home/ai/games/.dispatch/requests.md eingetragen
(K3 Label-Pflege ist Briefing-Bestandteil, Änderung minimal: 1 Label + 2
Kommentarzeilen).

## K4 — Abnahme (#20065)

Belege (alle nach `~/games/.evidence/m11-render3d-mocksim-entry-fallback/`):

- **Probe rc=0:** `node scripts/m11-mocksim-entry-probe.mjs --tag k4-abnahme`
  → `PROBE PASS (0 Fehler)`. 10 statische Pins + Browser-Lauf + 4 Vitest-Suiten.
- **Browser-Lauf** (Playwright, `--use-angle=gles-egl`):
  - `?sim=bind`: `{kind:"sim", label:"REAL (bound, seed=90210)", injected:true, count:1024}` — echter Sim-Pfad funktioniert unverändert, 0 JS-Fehler.
  - `?mock=1`: `{kind:"mock", label:"MOCK (debug) seed=1337", injected:false, count:300}` — Debug-Mock nur hinter Flag.
  - ohne Parameter: Boot wirft `[lf3d] Keine Quelle beim Boot: …` — Entry verweigert den Start, kein `__lf3d`.
  - **iGPU-Beleg (WebGL-Renderer-String):** `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader/llvmpipe.
- **Echter Sim-Pfad bitgleich:** `git diff 4aa9e11e..HEAD -- src/render3d/simSource.ts src/sim/` = leer (simSource.ts/Sim-Kette nicht angefasst); Injektion `{ simSource: createSimBindSource() }` unverändert (Pin + Probe); REAL-Label + Seed 90210 + 1024 Gegner live belegt.
- **Build:** `npm run build` rc=0 (lf-3d-entry-build, 15 Prop-GLBs).
- **Suiten:** sim-bind, mocksim-exit, hero-bind, simsource-elite = **42/42 PASS**; `npx tsc --noEmit` rc=0.
- JSON-Beleg: `probe-k4-abnahme.json` (Probe-Skript: 3 Fix-Iterationen beim ersten Bau — existsSync-Import, Port-Handshake (python loggt auf stderr → fester Port 8791 + Fetch-Polling), Renderer-Erfassung im sim=bind-Lauf statt nach dem Boot-throw; danach verbindlich ausgewertet).

## Offene Punkte

- (keine)
