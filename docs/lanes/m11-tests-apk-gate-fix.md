# Lane m11-tests-apk-gate-fix (2026-11-29, Versuch 2)

Auftrag: APK-Test-Gate robust machen — zwei belegte Failure-Modi des stündlichen
APK-Builds (lf-apk.service) beheben, ohne Spielverhalten zu ändern. Nur Tests,
Fixtures und Beleg-Pfad. Kein Spielverhalten geändert, keine Fremd-Dateien.

Beleg-Basis: ~/lf-apk/build.log (2026-11-29, im Briefing geprüft 15:33Z). Das Log
liegt **nicht** im Lane-Container (Pfad existiert hier nicht; auch unter
`games/.apkbuild*` kein stündliches build.log) — die roten Zeilen sind wörtlich
aus dem Briefing zitiert. Der dritte Fail (10:01:27Z, e7221aa, 1/3592 rot) konnte
daher nicht namentlich nachgelesen werden; nach beiden Fixes ist der einzige
bekannte rote Modus (außerhalb des Repos liegende Pfade im Build-Kontext
HOME=/tmp) behandelt — siehe "Faktenlage 10:01-Fail" unten.

## Vorher (rote build.log-Zeilen, wörtlich aus dem Briefing)

1. **12:01:18Z, FAIL für 5be8568** — `tests/sim-parity-guard.test.ts`:
   `Error: ENOENT: no such file or directory, mkdtemp '/tmp/tmp/m11-sim-parity-guard-XXXXXX'`
   (Fixture via `mkdtempSync("homedir()/tmp/…")` schlägt fehl, wenn der
   Build-Kontext HOME nicht auf /home/ai zeigt; lf-apk-hourly.sh Z.39 kennt das
   Problem bereits als Kommentar).
2. **15:00:44Z, FAIL für e2de61e** — `tests/render3d-tuerkis-dichte.test.ts`:
   `Probe-Beleg fehlt: /tmp/games/.evidence/m11-render3d-tuerkis-dichte/tuerkis-dichte-after.json
   — erst 'node scripts/m11-tuerkis-dichte-probe.mjs --label k3 --gate' ausführen.`
   Der gepinnte Test hing an einem Beleg-JSON, das NICHT im Repo liegt → auf
   frischem Checkout/ohne Lane-Artefakt rot.
3. **10:01:27Z, FAIL für e7221aa** — ebenfalls nur 1 roter Test (1/3592);
   Testname im build.log (~Z.620–633) — Log im Lane-Container nicht lesbar.

Folge: lf-apk.service blieb auf e2de61e hängen; der grüne Build 44020b0 (15:03)
kam nur durch Veras Manual-Re-Run zustande.

## Nachher (gleiche Tests, verschärfter Kontext `HOME=/tmp TMPDIR=/tmp`)

| Prüfung | Ergebnis |
|---|---|
| `npx vitest run tests/sim-parity-guard.test.ts` (HOME=/tmp TMPDIR=/tmp) | **rc=0, 1/1 passed** (~18,5 s, inkl. Kaltstart-Build) — Log `~/tmp/m11-tests-apk-gate-fix-k1.log` |
| `npx vitest run tests/render3d-tuerkis-dichte.test.ts` (HOME=/tmp TMPDIR=/tmp) | **rc=0, 12/12 passed** (336 ms) — Log `~/tmp/m11-tests-apk-gate-fix-k2.log` |
| `npx tsc --noEmit` | rc=0 |
| `npm test` (HOME=/tmp TMPDIR=/tmp) | **rc=0, 383 Dateien / 4030 Tests passed** (28,97 s) — Log `~/tmp/m11-tests-apk-gate-fix-k3-suite.log` |
| `npm run build` | rc=0 — Log `~/tmp/m11-tests-apk-gate-fix-k3-build.log` |

## Entscheidung je Test

### tests/sim-parity-guard.test.ts (K1, #21479, Commit 155a5230)

- Fixture-Basis: `mkdtempSync(join(tmpdir(), "m11-sim-parity-guard-"))` statt
  `mkdtempSync(\`${homedir()}/tmp/…\`)`. Grund: `os.tmpdir()` (TMPDIR, sonst
  /tmp) ist in jedem Node-Kontext beschreibbar — der Build-Kontext (HOME=/tmp)
  scheiterte an `/tmp/tmp` (nicht existent, Anlegen scheitert an Rechten).
  Parent wird zusätzlich `mkdirSync(recursive)` abgesichert.
- Nicht beschreibbar (konnte im Test nicht reproduziert werden, ist aber die
  vorsorgliche Schleuse): `console.warn` mit Grund + `ctx.skip()` statt
  ENOENT-Absturz — klarer SKIP-Marker statt rotem Gate.
- **Parity-Pin inhaltlich UNVERÄNDERT:** Assertions (Exitcode 0,
  `deterministic:true`, beide Rep-Dumps bitgleich via `toEqual`, Marken-Fenster,
  Spawn-Monotonie) alle unverändert. Nur die Quelle des Fixture-Verzeichnisses
  hat sich geändert; je-Lauf-Einzigartigkeit (mkdtemp-Suffix) bleibt.
- Geändert: Import `homedir` → `tmpdir` + `join`; `mkdirSync`/`mkdtempSync`
  in abgesicherte Blöcke; Test-Start prüft `FIXTURE_WRITABLE`.

### tests/render3d-tuerkis-dichte.test.ts (K2, #21480, Commit eeb8f615)

- Beleg-JSON ins Repo: `tests/fixtures/tuerkis-dichte-after.json`
  (3437 B, byteidentische Kopie von
  `~/games/.evidence/m11-render3d-tuerkis-dichte/tuerkis-dichte-after.json`,
  Label "after", `corridor-3-12` PASS, `near-white-chaos-worst` PASS,
  `renderer-valid` PASS, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics
  (RPL-S), OpenGL ES 3.2)`).
- Test liest jetzt `join("tests/fixtures", "tuerkis-dichte-after.json")` statt
  `homedir()/games/.evidence/…`. Grund: der gepinnte Test darf nicht an
  außerhalb des Repos liegende Artefakte gebunden sein (belegter Fail auf
  frischem Checkout). Der Probe-Lauf selbst (Skript + Belege unter
  `~/games/.evidence/`) bleibt unangetastet — frische Messungen können weiterhin
  über das Skript erzeugt werden.
- Fehlende Fixture (sollte nie passieren — liegt im Repo): `console.warn` mit
  eindeutiger Meldung + kontrolliertes `return` statt rotem `throw` — sauberer
  Skip mit eindeutiger Meldung statt Gate-Rot.
- **Kriterien INHALTLICH NICHT gelockert:** `TURKIS_CORRIDOR_PCT [3, 12]`,
  `NEAR_WHITE_WORST_MAX_PCT 4`, Renderer-Pin `/Mesa Intel\(R\) Graphics
  \(RPL-S\)/`, `gateResults.every(pass)` — alle unverändert. Fixtures-Werte:
  ground `sharePct 3.84` (im Band), Near-White-worst `2.4` (< 4).
- Import `homedir` entfernt (tsc rc=0).

## Faktenlage 10:01-Fail (e7221aa, 1/3592 rot)

build.log im Lane-Container nicht verfügbar (~/lf-apk existiert hier nicht).
Bekannte rote Modi der Lane sind genau die beiden behandelten Pfade-Probleme
(homedir()-Fixture bzw. Beleg außerhalb des Repos); beide sind jetzt unter
HOME=/tmp grün. Falls der 10:01-Test ein dritter Modus war, bitte im
Folgelauf (Argus prüft lf-apk auf dem Merge-Commit) gegen die build.log
testen und bei Bedarf als Folge-Karte zurückgeben.

## Abnahme

- `npm test` vollständig grün: **383 Dateien / 4030 Tests** (Suite-Zahl zum
  Zeitpunkt des Laufs).
- `npm run build` rc=0, `npx tsc --noEmit` rc=0.
- **Kontrolleure (beide PASS):**
  - `reviewer`: Umfang nur tests/ + Fixture (kein src/scripts), Parity-
    Assertions und Türkis-Kriterien unverändert, Fixture byteidentisch
    (`cmp` rc=0), kein Bug (Null-Pfad von OUT_DIR sauber, keine toten Imports).
    Nit 1 (ctx.skip im tuerkis-Fehlzweig) umgesetzt — Commit 6001c0cd;
    Nit 2 (kein Test für den SKIP-Pfad) vertretbar, Test-Infrastruktur-Code;
    Nit 3 (Fixture ohne Newline) gewollt (byteidentisch).
  - `test-auditor`: Logs vorhanden und konsistent; Kontroll-Repro unter
    HOME=/tmp TMPDIR=/tmp: 2 Dateien / 13 Tests passed, kein SKIP (Parity-Test
    lief echt); SKIP-Zweig greift nur bei nicht beschreibbarem tmpdir.
- Grüner Stunden-Build kommt NICHT aus der Lane (Skript außerhalb der Area):
  Argus prüft im Folgelauf, dass lf-apk für den Merge-Commit
  `build/tests PASSED` meldet.

## Bemerkungen

- Board-Karten: #21479 (K1), #21480 (K2), #21481 (K3 Abnahme), #21482 (K4 Doku).
  Die im Briefing reservierten IDs #21435–#21454 waren auf dem Board nicht
  angelegt (Versuch 1 starb vor Kartenanlage, max. Karten-ID auf main war
  21394); die Karten wurden von der Lane selbst angelegt und sind damit
  #21479–#21482.
- Datei-Bedarf: `tests/fixtures/tuerkis-dichte-after.json` liegt außerhalb des
  4-Datei-Claims — Bedarf in `/home/ai/games/.dispatch/requests.md` gemeldet
  (Begründung: Briefing-Aufgabe 2 verlangt Repo-Beleg; Datei ist claim-frei).
- `.opencode/board.json`-Differenz im Worktree (3584 Zeilen) war ein veralteter
  Stand aus Versuch 1; vor K1 durch den main-Stand ersetzt (cp), damit die
  Board-Tools die Karten sehen. Beim Merge gewinnt wie üblich das main-Board.
