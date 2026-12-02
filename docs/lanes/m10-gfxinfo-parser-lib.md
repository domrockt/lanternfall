# Lane m10-gfxinfo-parser-lib (M10, 2026-11-28)

Ziel (Dom, 09:45Z): nach jedem Perf-Merge eine Gerätemessung (device-probe) fahren und
in die Lageberichte eintragen. Vor dieser Lane baute jede Mess-Lane ihr eigenes
gfxinfo-Parsing (m10-v10-device-10min.mjs, m10-janky-remeasure.mjs, m10-device-janky-node.mjs, …) —
Doppel-Messung des Parsings, abweichende Methodik. Diese Lane zieht das Parsing in eine
wiederverwendbare Bibliothek, damit künftige device-probes konstant und billig sind.

## K1-Befund: Quelle der Methodik

`scripts/m10-janky-remeasure.mjs` (Lane m10-janky-remeasure, gemerged 2026-11-28,
Commit 08ef5235) trägt die verbindliche Messmethodik K1 und hatte sie **inline**
in der Funktion `gfxinfo()` (Zeilen 66–82) — extrahierbar. Genau diese Funktion ist
in `scripts/lf-device-gfxinfo.mjs` gezogen worden; das remeasure-Skript wurde im selben
Nach-Merge-Commit auf die Lib umgestellt (Skript war unclaimed, Disponent-Anfrage nicht nötig).

**Werte-Gegenprobe** (Abnahme): Lib vs. alte inline-Funktion auf archivierten echten
Geräte-Dumps (`rawBefore`/`rawAfter` aus `~/games/.evidence/m10-device-janky-node/k1-baseline-device.json`)
→ **identisch** (totalFrames 282961→284063, jankyFrames 8721→8821, p50 8 / p90 18 / p95 22 / p99 36 ms).
Beleg: `~/games/.evidence/m10-gfxinfo-parser-lib/gegenprobe-k1.json` (rc=0). Kein Gerät
beansprucht, keine Wiederholung einer Messung nötig (409-Regel respektiert).

## API (scripts/lf-device-gfxinfo.mjs)

| Funktion | Bedeutung |
|---|---|
| `parseGfxinfo(raw, {refreshHz?})` | Parst einen kumulativen gfxinfo-Rohbericht (Bridge `/gfxinfo` bzw. `adb shell dumpsys gfxinfo <pkg>`): `totalFrames`, `jankyFrames`, `jankyPct` (kumulativ, 2 Dezimalen), `p50/p90/p95/p99` (ms, kumulativ seit Stat-Reset), `raw` (Text vor HISTOGRAM), `windowMeta` (`refreshHz`, `deadlineMs`, `hasHistogram`). |
| `diffGfxinfo(before, after)` | Fenster-Differenz zweier kumulativer Parses — Methode identisch zur `window_()`-Funktion der remeasure-Lane: `diffFrames`, `diffJanky`, `jankyPct` (2 Dezimalen, null bei diffFrames ≤ 0), `p95FrameMs`. **Perzentile im Bericht sind kumulativ — Fenster-Perzentile wie in der remeasure-Lane per rAF messen, nicht diffen.** |
| `jankyDeadlineMs(refreshHz)` | Chrome-Frame-Deadline je Panel-Rate: 1000/hz, gerundet 0,1 ms → **60 Hz = 16,7 ms**, 90 Hz = 11,1 ms, **120 Hz = 8,3 ms**; ungültig → null. |
| `parseDumpsysRefreshRate(raw)` | Best-effort: Refresh-Rate aus `adb shell dumpsys display`-Ausgabe (`refreshRate=120`, `Refresh rate: 60.0 Hz`, …), sonst null. Im Bridge-Betrieb bleibt die rAF-Probe (`panelHzEstimate` wie in m10-janky-remeasure.mjs) die Primärquelle; die APK erzwingt das Panel seit 2026-11-28 auf 60 Hz. |

Typen: `scripts/lf-device-gfxinfo.d.mts`. Tests: `tests/device-gfxinfo-lib.test.ts`
(15/15 grün, fixierte Auszüge aus den archivierten Geräte-Dumps, Deadline-Wechsel 60/90/120 Hz).

## Nutzungsmuster für künftige Perf-Job-Briefings

```js
// Device-Probe mit Fenster-Messung (10-s-Fenster, Methode K1):
import { parseGfxinfo, diffGfxinfo, jankyDeadlineMs } from "./lf-device-gfxinfo.mjs";

const gfxinfo = async () => parseGfxinfo(await (await bridgeFetch("/gfxinfo")).text());

const before = await gfxinfo();
// ... 10-s-Messfenster (rAF-Perzentile wie in m10-janky-remeasure.mjs) ...
const after  = await gfxinfo();
const win = diffGfxinfo(before, after);
// win.jankyPct   = Fenster-Janky % (diff-Counter, 2 Dezimalen)
// win.p95FrameMs = kumulativer Berichts-p95 (Referenz, NICHT fenstergenau)

// Deadline-Je-Rate (Pflichtfeld Panel-Rate; ohne Rate keine Janky-Bewertung):
const deadline = jankyDeadlineMs(refreshHz); // 60 -> 16,7 ms, 120 -> 8,3 ms
```

Regeln für Briefings:
1. **Nicht mehr selbst parsen** — Lib importieren; Regex-Abweichungen zwischen Lanes
   sind damit ausgeschlossen (K1-Auftrag: „Doppelmessung des Parsings" beenden).
2. **Kumulative vs. Fensterwerte sauber trennen** (Test deckt den Fall ab:
   kumulativ 3,08 % vs. Fenster 9,07 % im selben Dump-Paar).
3. **Panel-Rate als Pflichtfeld** mitschreiben (`windowMeta.refreshHz/deadlineMs`),
   renderer-String-Pflicht der Mess-Sperre bleibt unberührt.
4. **Geräte-Sperre**: 409/DOM_SPIELT → lokal analysieren (Lib + fixierte Dumps
   genügt für Parser-Änderungen), nicht wiederholen.

## Karten / Commits

| Karte | Commit | Inhalt |
|---|---|---|
| #13639 K1 | b5552f28 | Parsing aus remeasure-Skript extrahiert, Skript umgestellt, Gegenprobe identisch |
| #13640 K2 | b47bd57d | Vollsignatur parseGfxinfo + diffGfxinfo + jankyDeadlineMs + parseDumpsysRefreshRate |
| #13641 K3 | d75241d1 | tests/device-gfxinfo-lib.test.ts 15/15 grün |
| #13642 K4 | (dieser) | Lane-Doku + .lane-done |

Abnahme: `npx tsc --noEmit` rc=0; `npx vitest run tests/device-gfxinfo-lib.test.ts` 15/15;
`npm run build` rc=0; `npm test` rc=0 (ganze Suite); Gegenprobe gegen archivierten
Raw-Auszug identisch (Beleg oben). Offene Punkte: keine.

## Merge nach main (2026-12-02)

Vorpruefung: `git merge-base --is-ancestor m10-gfxinfo-parser-lib main` war rc=1;
`git cat-file -e main:scripts/lf-device-gfxinfo.mjs` (bzw. Test/Doku) rc=128 — die Lib
war nur auf der Lane. Rebase der 4 Lane-Commits auf `e40494a13` (nur `.opencode/board.json`
kollidierte, dort main-Stand uebernommen; zwei reine Board-Commits fielen als leer weg),
`.lane-done` entfernt (kein Artefakt im Repo), dann `git merge --no-ff` = **9e5089397**.
Board-Karten als #35505-#35508 mit Notiz `lane #13639`-`#13642` nachgezogen.

Nachweis auf main (nicht auf der Lane):

| Pruefung | Ergebnis |
|---|---|
| `git merge-base --is-ancestor m10-gfxinfo-parser-lib main` | rc=0 |
| `git show --stat 9e5089397` | nur `docs/lanes/…`, `scripts/lf-device-gfxinfo.mjs`, `.d.mts`, `scripts/m10-janky-remeasure.mjs`, `tests/device-gfxinfo-lib.test.ts` — **kein `src/**`** |
| `npx tsc --noEmit` | rc=0 |
| `npx vitest run tests/device-gfxinfo-lib.test.ts` | 15/15 gruen |
| `npx vitest run` (ganze Suite) | 590 Dateien, 6395 gruen, 1 skipped, rc=0 |
| `npm run build` | rc=0 |
| `node --check scripts/m10-janky-remeasure.mjs` | rc=0 |
| Offline-Rauchtest der Probe (echte Dumps aus `gegenprobe-k1.json` durch die gemergte Lib) | 23/23 PASS: 282961/8721 -> 284063/8821, Fenster 1102/100 = 9,07 %, Deadlines 16,7/11,1/8,3 ms, dumpsys 60/120 |
| Kontroll-Shot `shots/merge-m10-gfxinfo-parser-lib-check.png` | Start ok, 0 JS-Fehler |

Hinweis (ehrlich): `node scripts/m10-janky-remeasure.mjs --help` kennt kein `--help`;
ohne Geraet wartet das Skript ~120 s in der CDP-Connect-Schleife und bricht dann mit dem
CDP-Fehler ab. Das ist unveraendertes Bestandsverhalten (der Merge ersetzt nur die
inline-Parsing-Funktion durch den Lib-Import) — kein Regressionspunkt dieser Lane, aber
Kandidat fuer ein `--help`/`--dry-run` in einem Folge-Briefing.
