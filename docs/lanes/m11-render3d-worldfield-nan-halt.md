# Lane m11-render3d-worldfield-nan-halt

**Auftrag:** `heightNearest` darf den Frame-Loop bei nicht-finiten Weltpositionen
nicht mehr killen (Robustheits-Blocker für den 30-min-Echtzeitlauf im v2-Pfad).
Vorbefund aus `docs/lanes/m11-perf-endgame-burst-budget.md` („Grenzen“).

**Bereich (Disponent):** `src/render3d/worldfield.ts`,
`tests/render3d-worldfield-nan-halt.test.ts`,
`scripts/m11-worldfield-nan-probe.mjs`,
`docs/lanes/m11-render3d-worldfield-nan-halt.md`,
`shots/abnahme/m11-worldfield-nan-*.png`. Keine anderen Dateien geändert.

**Board:** #30787 (K1 Repro) · #30788 (K2 Fix) · #30789 (K3 Test) ·
#30790 (K4 E2E) · #30791 (K5 Doku/Abschluss).

---

## Ist-Defekt (K1, auf Altcode reproduziert — ohne Shims)

Ursache in `worldfield.ts` (Altcode):

```
chunkAt: cx = Math.min(FIELD_CHUNKS-1, Math.max(0, Math.floor(wx/32)))
         → Math.max(0, NaN) = NaN, Math.min(3, NaN) = NaN
         → field[NaN] = undefined → undefined.cx → TypeError
```

`Math.min/max` fängt NaN **nicht** (NaN propagiert). `±Infinity` und `1e30`
sind dagegen finit-kodiert und wurden schon vorher auf die Feldkante geklemmt —
tödlich ist allein **NaN**.

Probe `scripts/m11-worldfield-nan-probe.mjs`, Messpfad **ohne** route-Patch/
Wert-Ersetzung (die zwei Mess-Shims der Vorgänger-Lane sind nicht im Pfad):

```
$ node scripts/m11-worldfield-nan-probe.mjs --tag vorher --phase repro
renderer: ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)  valid
direct  NaN        → TypeError: Cannot read properties of undefined (reading 'cx')
                     at Module.heightNearest (/src/render3d/worldfield.ts:124:63)
direct  NaN/NaN    → derselbe Throw
direct  ±Infinity  → 0.2701 / 1.7042 (finit, kein Throw)
direct  ±1e30      → 0.1717 / 0.2110 (finit, kein Throw)
loopkill framesAdded=14, loopAlive=false, jsErrors=1
  TypeError: Cannot read properties of undefined (reading 'cx')
    at heightNearest (/src/render3d/worldfield.ts:124:63)
    at BillboardLayer.update (/src/render3d/billboards.ts:1366:15)
    at frame (/src/render3d/main.ts:1182:14)
```

**Loop-Kill mechanisch:** `main.ts frame()` ruft `requestAnimationFrame(frame)`
erst am Ende auf — wirft `heightNearest` (über `BillboardLayer.update`) vorher,
stirbt die Kette. Beleg im JSON: Frame-Zähler `renderer.info.render.frame`
wächst nach dem Throw nicht mehr (`framesAdded 14`, danach eingefroren).

Beleg: `~/games/.evidence/m11-render3d-worldfield-nan-halt/vorher.json`
(Anker-Commit `62bf03f9`, **vor** dem Fix).

## Fix (K2, `src/render3d/worldfield.ts`)

Kleinste Änderung an der Eintrittsstelle, `finiteAxis()`:

```ts
const FIELD_MID_M = FIELD_M / 2;                 // 64 m
function finiteAxis(v: number): number {
  return Number.isFinite(v) ? v : FIELD_MID_M;   // NaN/±Infinity → Feldmitte
}
```

- `heightNearest`, `cellAt` und `chunkAt` indizieren nur noch mit
  `finiteAxis(x/z)` → `field[]` kann nicht mehr `undefined` liefern.
- Feldmitte als Ersatz: für NaN gibt es keine „nächste“ Position; die Mitte
  existiert garantiert und liefert eine **echte Rasterhöhe** (Kamera/Billboards
  springen nicht aus dem Feld). Pro Achse, nicht global.
- Zusätzliche Schranke in `heightNearest`: ist eine Chunk-Höhe wider Erwarten
  nicht finit, wird `WATER_PLANE_Y` geliefert (endlicher Vertrag).
- **Kein globaler Clamp:** gültige und auch absurd-große *finite* Koordinaten
  (`1e30`, Feldrand) laufen unverändert durch den bestehenden Chunk-Clamp —
  `tests/render3d-bodenhoehe-heightnearest.test.ts` bleibt bitgleich grün.
- Verhalten im Doku-Kopf der Datei + an `finiteAxis` dokumentiert.

Commit `871a32b0`.

## Regressionstest (K3)

`tests/render3d-worldfield-nan-halt.test.ts` — **8 Tests**, Vertrag zuerst,
keine Assertion ans Ist angepasst:

1. `heightNearest(NaN/±Infinity/±1e30)` wirft nicht, Höhe endlich,
   `[WATER_PLANE_Y .. 5]`.
2. `cellAt/walkableAt` ebenso (gültige Klasse 0–3, kein Throw).
3. Dokumentierte Semantik: nicht-finite Achse = Feldmitte (pro Achse);
   finit-riesig = unverändert (gegen Referenz-Clamp).
4. Kein globaler Clamp: Rand-/Überlauf-Koordinaten == unabhängige Referenz.
5. **Bitgleich ganzer Wertebereich:** `heightNearest` ≡ unabhängige
   Nearest-Raster-Referenz auf dem 1-m-Gitter über das ganze Feld
   (16 384 Punkte, davon > 1000 Land und > 1000 Wasser).
6. **5 Seeds** (1234, 7, 99, 2024, 31337) gegen `generateChunks`-Raster:
   jeder Wert exakt Rasterhöhe oder Wasserlinie, Raster je Seed verschieden
   (Pins nicht vakuum).
7. Pin K6-Anker (7.222, 18.175) bleibt Land ≈ 0.282 m.
8. Negativ-Kontrolle: `field[NaN] === undefined` (Ursache) vs. Guard greift.

```
$ npx vitest run tests/render3d-worldfield-nan-halt.test.ts
Test Files 1 passed | Tests 9 passed
$ npx vitest run tests/render3d-bodenhoehe-heightnearest.test.ts tests/render3d-worldfield-nan-halt.test.ts
Test Files 2 passed | Tests 20 passed
```

Commit `d397a895`.

## Ende-zu-Ende (K4)

Gleiche Probe, gleiche Phasen, ohne Shim:

| Messung (repro) | vorher | nachher |
|---|---|---|
| direct Throws (NaN) | 2 | **0** |
| direct nicht-finit | 2 | **0** |
| loopkill `framesAdded` | 14 | 140 |
| loopkill `loopAlive` | **false** | **true** |
| jsErrors | 1 | **0** |
| Renderer | Mesa Intel (RPL-S) | Mesa Intel (RPL-S) |

Belege: `…/vorher.json`, `…/nachher.json`.

**10-min-Bot-Drift** (echter v2-Entry `?sim=bind`, keine Pose-Pin, keine
Skalierung, keine Shims), `…/nachher-drift.json`:

| Größe | Wert |
|---|---|
| Laufzeit | 601 s (1 162 Samples à 500 ms) |
| Crashes / `killed` | **0** (`killed: null`) |
| JS-Fehler | **0** |
| Frame-Zähler | 21 → **165 200** (Loop lebt) |
| Sim-Tick | 6 → **28 465** (`alive` 0, kein Kampf nötig — der Crash-Pfad ist Frame-seitig) |
| Spieler-Bewegung (px) | x 2052 → 1484, y 2048 → 3416 (Drift über das Feld) |
| nicht-finite Spieler-Samples | 0 |
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — **kein SwiftShader** |

**Höhen-Korridor im Live-Pfad** (`…/nachher-drift-hoehen.json`, 3 min Drift,
`heightNearest` an Spielerposition + 5 Nachbar-Offsets, Sim-Pixel ÷ 32 px/m):

| Größe | vorher (Altcode) | nachher |
|---|---|---|
| nicht-finite Höhen-Samples | – | **0** |
| `heightNearest` min/max | – | **0,115 m … 0,381 m** (Marsch-Niederung, ≥ `WATER_PLANE_Y`) |
| JS-Fehler | – | 0 |

Der Vorher-Vergleich derselben Probe ist der Repro-Lauf oben: `direct` 2 Throws,
`loopkill.loopAlive = false`. Nach dem Fix 0 Throws, Loop lebt.

*Messfehler-Korrektur (dokumentiert):* die erste Drift-Aufzeichnung speiste
Sim-**Pixel** statt Meter in `heightNearest` (konstant 0,172 m an der
Feldkante); der Probe teilt jetzt durch 32 px/m (`src/sim/units.ts`). Die
Korridor-Zahlen oben sind aus dem korrigierten Lauf.

## Volle Suite / Build (K5)

```
$ npx tsc --noEmit                → rc 0
$ npm run build                   → rc 0 (nur die bekannte Chunk-Größen-Warnung)
$ npx vitest run --maxWorkers=6   → Test Files 517 passed | Tests 5443 passed
```

**Ehrlich:** `npx vitest run` mit Default-Parallelität (517 Worker, einer je
Datei) ist auf dieser Maschine last-flaky — in drei Läufen 9 / 3 / 4 rote
Dateien (`src/worldgen/terrain.test.ts`, `tests/hazard-tex-cap.test.ts`,
`tests/render3d-simsource-elite.test.ts`, `tests/worldgen-fels-fuss.test.ts`),
alle per 5-s-Timeout, isoliert und mit `--maxWorkers=6` grün. Keine dieser
Dateien importiert `worldfield.ts` (grep leer) — vorbestehender Last-Flake,
nicht dieser Diff.

## Offene Punkte

- **Bewusste Verhaltensänderung `±Infinity`:** vorher Feldkante (Probe: 0.2701),
  jetzt Feldmitte (Probe: 0.02 — Mitte liegt an dieser Stelle unter Wasser).
  Nur nicht-finite Werte sind betroffen; kein Aufrufer in `src/` benutzt
  `±Infinity` als Sentinel (grep: keine Treffer), ein solcher Fall wäre also
  ohnehin kaputt. Die neue Semantik ist im Test 3 gepinnt.
- Vollsuite-Flake bei Default-Parallelität (s. o.): eigener Backlog-Kandidat
  (Timeout 5 s für prozedurale Generatoren unter 517 gleichzeitigen Workern).
- Die eigentliche **Quelle** der NaN-Sim-Position (Bot-Drift → Sim-Entität mit
  NaN) liegt außerhalb dieser Lane/Dateien; dieser Fix hält den Frame-Loop
  stand, statt die Ursache zu beseitigen. Siehe K4-Drift-Beobachtung.

## Abschluss (K5)

| Karte | Commit | Ergebnis |
|---|---|---|
| #30787 K1 Repro (vor Fix) | `62bf03f9` | NaN → TypeError `undefined.cx`, Loop-Kill (framesAdded 14, loopAlive false) |
| #30788 K2 Fix | `871a32b0` | `finiteAxis` → nicht-finit = Feldmitte, gültige Werte bitgleich |
| #30789 K3 Test | `d397a895` + `58e4dab5` | 9 Tests; Bitgleichheit ganzes 1-m-Gitter + 5 Seeds + Grenzen |
| #30790 K4 E2E | `9f38c9f2` | 10 min Drift: 0 Crashes, 0 JS-Fehler, Loop lebt |
| #30791 K5 Doku | dieser Commit | tsc/build/volle Suite grün (5443 Tests), `.lane-done` |

Abnahmekriterien: Repro auf Altcode fällt (2 Throws) und ist nach dem Fix PASS
(0 Throws) ✓ · gültige Höhen bitgleich (Diff 0 über 16 384 Gitterpunkte + 5 Seeds)
✓ · 10-min-Lauf ohne Crash/JS-Fehler, 0 Shims im Messpfad ✓ · keine Datei
außerhalb des Bereichs geändert ✓ (`git diff --name-status 15397526..HEAD`:
worldfield.ts, Test, Probe, Lane-Doku).

## Merge in main (01.12.2026)

- **Rebase vor dem Merge (Pflicht):** Branch lag auf Basis `15397526`, main war
  `d49ac0d6`. `git rebase main` ohne Konflikt in Code/Test/Probe; einziger
  Konflikt `.opencode/board.json` → main-Fassung behalten (Lane-Karten danach
  per `board_add` neu angelegt). Rebase-Stand: `dd5244c8`.
- **Rebase-Grün:** `npx tsc --noEmit` rc 0, `vitest render3d-worldfield-nan-halt`
  + `render3d-bodenhoehe-heightnearest` 20/20, `npm run build` rc 0.
- **Merge:** `a1b480de` (`--no-ff`), `.lane-done` im Folge-Commit `0a871f0e`
  wieder entfernt.
- **Kontroll-Screenshots (960x540 + 1280x720), 0 JS-Fehler, Canvas voll
  gefüllt, kein Schwarzfeld:**
  `shots/merge-m11-render3d-worldfield-nan-halt-check-960.png`,
  `shots/merge-m11-render3d-worldfield-nan-halt-check-1280.png` (+ `.json`-Sidecars).
- **Board:** Lane-Karten #30787-#30791 als main #31082-#31086 übernommen,
  alle `done` (Notiz `lane #<alt>, Merge a1b480de`).
