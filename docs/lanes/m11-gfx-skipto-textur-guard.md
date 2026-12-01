# Lane m11-gfx-skipto-textur-guard — chunk_*-Doppel-Add im skipTo-Fenster

**Anlass:** `docs/qa/v10-final-2026-11-28.md` (Offene Punkte 2, Zeilen 143/157): im
Minute-25-Fenster (`m10-v10-final.mjs --host --m25`, skipTo 1490) blieben **22×**
`Texture key already in use: chunk_10_9 / chunk_10_5 / chunk_7_5`, im Guard-Lauf 0.
Das Tor „JS-Fehler 0“ der v1.0-Abnahme hing daran.

**Karte(n):** #33738 (K0), #33739 (K1), #33740 (K2), #33741 (K3), #33742 (K4)
**Branch:** `m11-gfx-skipto-textur-guard` (Worktree `/home/ai/games/lf-lanes/m11-gfx-skipto-textur-guard`)

## Grenzen (VOR der Messung fixiert)

| Grenze | Soll |
|---|---|
| `Texture key already in use` (m25-Fenster) | **0** (Befund war 22) |
| JS-/pageerror-Meldungen | 0 neu (Texture-Meldungen separat gezählt) |
| Bosse / Truhen / Sieg | 6/6 Bosse gespawnt + besiegt, 6 Truhen, `dawn` |
| FPS avg (6×10-s-Fenster) | >= VORHER − 2 |
| Renderer | echter GPU-String; SwiftShader/llvmpipe = ungültig |
| Probe-Edit-Limit | 2 (verbraucht: 2, danach eingefroren) |

Messwerkzeug: `scripts/m11-skipto-textur-guard-probe.mjs` — Host-Lauf (Chrome + lokaler
Server), `__lf.skipTo(1490)`, 6×10-s-Fenster, läuft bis Szenenende (Results) weiter, zählt
`Texture key already in use` **mit Key, Zeitpunkt und JS-Stack** (console.error im
Page-Kontext gewrappt, Stack ab `checkKey`).

## K0 — Reproduktion (VERIFY-FIRST): Befund NICHT reproduzierbar

Start unter `flock /home/ai/games/.lf-perf.lock`. Drei Läufe, alle auf diesem Branch
(Basis `94028c444`, dist wurde im Lauf 1 frisch gebaut):

| Lauf | Werkzeug | dup-Meldungen | FPS avg | Bosse | Truhen | Sieg | Renderer |
|---|---|---|---|---|---|---|---|
| 1 | Probe (33×10-s-Fenster bis Results) | **0** | 59,9 | 6/6 | 6 | dawn | ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2) |
| 2 | Probe (Wiederholung) | **0** | 59,1 | 6/6 | 6 | dawn | wie Lauf 1 |
| 3 | `m10-v10-final.mjs --host --m25` (Original-Harness) | **0** | 60,0 | 6/6 | 6 | dawn | wie Lauf 1 |

Belege (JSON, außerhalb von git):
`~/games/.evidence/m11-gfx-skipto-textur-guard/host-m25-before.json`,
`…/host-m25-before-run2.json`, `…/official-m25-run1.json`.
Boss-Timing im m25-Pfad ist methodisch verschoben (Bosse 0–3 bei 1490,1 s, Boss 4 bei
1500 s, Boss 5 bei 1800 s — skipTo-Artefakt, wie in der QA-Doku beschrieben); die
Boss-/Truhen-**Zahlen** (6/6, 6) und `dawn` sind unverändert.

## K1 — Lokalisierung (Befund)

Es gibt auf diesem Stand **keine ungeschützte chunk_-Add-Stelle**:

- Einzige Anlage von `chunk_*`-Canvas-Texturen: `src/gfx/GroundRenderer.ts:956`
  (`createCanvas: (key, f) => textures.createCanvas(key, CHUNK_SIZE, CHUNK_SIZE * f)`)
  — sie wird ausschließlich aus `acquireChunkTexture()` (`:939`) und damit aus
  `acquireChunkCanvas()` (`:259`) aufgerufen.
- Der Guard `if (registry.exists(key))` steht in `acquireChunkCanvas` **vor** dem
  createCanvas (`GroundRenderer.ts:265`); existierende Canvas-Textur gleicher Klasse
  wird wiederverwendet (`reused`), Klassen-Wechsel/Fremd-Textur erst `remove()`.
- Zusätzliche Sperre gegen den Rennfall/Borrowing: `textureKeyInUse()` (`:929`) wird in
  `buildChunkTexture` (`:1038`) und im Sync-Fallback `createChunk` (`:1074`) geprüft.
- Teardown räumt ab: `destroy()` entfernt Chunk- und Pool-Keys (`:1321`, `:1328`).
- `Run.ts:1770 skipTo(seconds)` setzt nur `elapsed`/Registry/Budget — kein Textur-Add;
  `src/scenes/Run.ts` enthält keinen `chunk_`-Key und keinen `textures.createCanvas`-Aufruf
  für Chunks (per Test gepinnt).

Gegenprobe am QA-Stand: `git show 5731ab22:src/gfx/GroundRenderer.ts` hat **denselben**
Guard (identische Zeilen 259–273/939–961/929/1038/1074). Damit lässt sich die 22×-Meldung
weder auf eine fehlende Guard-Stelle noch auf einen seither entfernten Add-Pfad
zurückführen; sie ist auf dem heutigen Stand (3 Läufe, s. K0) nicht reproduzierbar.
Wahrscheinlichste Erklärung: Build-/Mess-Artefakt des damaligen Laufs (die QA-Doku führt
für die 770 Geräte-Meldungen denselben Fall „Build-Stand ohne Fix“); beweisen lässt sich
das nicht mehr. **Kein Blind-Fix** (Briefing-Vorgabe für den Nicht-Repro-Fall).

## K2 — Entscheidung: kein Produktions-Fix

Da der Befund auf drei Läufen (2× Probe mit Stack-Aufnahme, 1× Original-Harness) bei
**0** Meldungen liegt und der Code-Audit keine ungeschützte Add-Stelle findet, wird
`src/gfx/GroundRenderer.ts` / `src/scenes/Run.ts` **nicht** angefasst (Briefing:
„nur wenn der Befund nicht reproduzierbar ist: K0-Doku mit Beleg, Karte schliessen,
kein Blind-Fix“).

Verworfene Varianten (und warum):

- `exists()`-Guard zusätzlich in `installOne`/`buildChunkTexture`: bereits vorhanden
  (`textureKeyInUse` + `acquireChunkCanvas`); ein zweiter Guard wäre toter Code.
- Textur-Keys umbenennen/versionieren: verboten (Pins/andere Pfade hängen an `chunk_*`),
  und ohne Repro kein belegbarer Hebel.
- `textures.remove()` defensiv vor jedem `createCanvas`: würde bei aktiv genutzten
  Chunk-Images Texturen unter laufenden Images entfernen (schwarze/fehlende Chunks) —
  Risiko ohne Befund.

**Wenn die Meldung wieder auftritt:** Probe starten (Stack-Aufnahme ist eingebaut);
`dupErrors.byStack` im JSON nennt dann die konkrete Add-Stelle (`Datei:Zeile`), und der
Fix ist ein `exists()`-Guard genau dort.

## K3 — Nachher + Regressionstest

Nachher = VORHER (kein Produktionscode geändert): 2× Probe **0** dup bei FPS avg
59,9 / 59,1 und 0 JS-Fehlern; Original-Harness **0** dup bei FPS 60,0, 6/6 Bossen,
6 Truhen, `dawn`, 0 JS-Fehlern. FPS-Grenze „>= VORHER − 2“ ist damit erfüllt.

`tests/m11-skipto-textur-guard.test.ts` (5 Tests, grün) pinnt den Vertrag:

1. Quell-Audit: in `src/gfx/GroundRenderer.ts` gibt es **keinen** `textures.createCanvas`/
   `addCanvas`-Aufruf mit `chunk_`-Key außer dem Guard-Adapter (Zeile 956), und
   `acquireChunkTexture` existiert.
2. `exists()`-Guard steht textuell **vor** `registry.createCanvas` (sonst warnt Phaser
   und liefert `null`).
3. `src/scenes/Run.ts` (skipTo-Pfad) enthält keinen `chunk_`-Key und keinen
   Chunk-`createCanvas`.
4. 600 s Streaming-/Eviction-Churn über 5 Chunk-Keys (deterministischer LCG, ein
   Wasser-Chunk mit 3 Stufen): Registry-Zahl == Zahl eindeutiger Keys, genau eine
   Neuanlage je Key, 0 „already in use“-Warnungen, jede Wiederanforderung `reused`.
5. Klassen-Wechsel am selben Key: Registry bleibt bei genau einer Textur, alter Key
   wird freigegeben (0 Warnungen).

Zusätzlich bestehen die 6 Guards aus `tests/ground-chunk-tex-dup.test.ts` unverändert.

## Offene Punkte

- Die 22× Meldung vom 28.11. (main `5731ab22`) ist auf dem heutigen Stand **nicht
  reproduzierbar**; ein Restrisiko bleibt, weil die damalige Ursache nicht mehr belegbar
  ist (Build-/Mess-Artefakt-Hypothese). Der Befund sollte beim nächsten v1.0-Gate-Lauf
  erneut am Host-m25-JSON geprüft werden; die Probe liefert bei Wiederauftreten den
  Stack und damit die Add-Stelle.
- Ein voller 30-min-Guard-Lauf wurde in dieser Lane **nicht** erneut gefahren (kein
  Produktionscode geändert; der QA-Guard-Lauf auf `5731ab22` hatte 0 JS-Fehler). Der
  m25-Pfad deckt 6/6 Bosse, 6 Truhen und `dawn` ab.
- Der FPS-Beleg läuft unter `flock /home/ai/games/.lf-perf.lock` mit Host-iGPU
  (`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`); kein Geräte-Lauf.
