# Lane m11-tests-tint-probe-fix (Versuch 2, 2026-11-30)

**Auftrag:** 1-Zeilen-Defekt in `scripts/m11-billboard-tint-probe.mjs` (Befund 4f1f39,
05:51Z, engine-dev; Frist 08:30Z verstrichen → Mini-Test-Lane, argus c821b3).
Karte #24375.

## Defekt (vorher)

Zeile 255 (vor Fix; nach Fix Z.257) destrukturierte `[res, nearWisp]` aus Playwrights EINEM Array-Argument
`[VW, VH, POSE_NEAR_WISP]` → `res = 1280` (Zahl), `nearWisp = 720` (truthy).
Folgen: `setResolution(1280[0]…)` → `setResolution(undefined, undefined)` (vom
Guard in main.ts Z.957 verworfen, `[lf3d] setResolution verworfen …` im Log) und
`setCamera("ground")` wurde ÜBERSPRUNGEN → Kamera blieb auf der Spiel-Pose.

**Vorher-Beleg** (`~/games/.evidence/m11-tests-tint-probe-fix/billboard-tint-before.json`):
`ab.in/rand/out = null/null/null`, `diag.camPos = [73.5, 19.5, 49.8]` (Spiel-Kamera,
nicht ground), `firstRecs = []` (0 messbare Billboard-Records). Renderer iGPU
RPL-S, 0 JS-Fehler.

## Fix (K1)

`page.evaluate` bekommt das Argument jetzt als **Objekt**:
`({ res, nearWisp }) => …` mit `{ res: [VW, VH], nearWisp: POSE_NEAR_WISP }`
(4 Zeilen inkl. Kommentar; einzige Änderung der Lane, +4/−2).

**Nachher-Belege** (`~/games/.evidence/m11-tests-tint-probe-fix/`):
- `billboard-tint-after.json` + `billboard-tint-after2.json` (Wiederholung):
  `setCamera("ground")` wirkt — `diag.camPos = [40.3, 3.2, 49.9]` (Ground-Kamera,
  Cluster im Frame); `setResolution` wirksam (nativ 1:1 1280×720);
  **`ab.out = {n: 2, meanAbs: 0.95/0.92}` non-null** (Rausch-Fuß ~1/255 →
  „neutral außerhalb" wie gefordert); `pass: true`; 0 JS-Fehler;
  Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
  `rendererValid: true`.
- `guard-warn-check.json` (Wegwerf-Skript `~/tmp/m11-tests-tint-probe-fix/`,
  kein Deliverable): `setResolution(undefined, undefined)` → Warn
  `[lf3d] setResolution verworfen (nicht-finit/<1): undefinedxundefined`;
  `setResolution(1280, 720)` (exakt die Fix-Args) → **keine Warn**. Die
  Guard-Warnung ist im Probe-Lauf damit belegt verschwunden.
- Shots: `m11-billboard-tint-after-ground.png` / `-ground-bb-off.png` /
  `-overview.png` (vorher-Pendants ebenfalls im Ordner).

## Befund: `ab.in`/`ab.rand` bleiben null — Mess-Realität, nicht der Fix-Defekt

Beide Nachher-Läufe liefern deterministisch (Seed 90210, 2. Lauf identisch)
genau 2 sichtbare Gegner-Billboards, bei 11,8 m / 14,7 m vom nächsten aktiven
WISP-Licht → beide in `out` (> 1,4·r = 4,9 m). `agg([]) → null` ist die
korrekte „keine Samples in der Klasse"-Darstellung des Probes.

Ursache der leeren `in`/`rand`-Klassen: die Lichtträger (Wisps) sind seit dem
Merge der Lane m11-render3d-wisp-nahband (d414f244/6ad72515) **nicht mehr im
Gegner-uBlocks-Pool** (eigenes WISP-Material in details.ts, im `ground-bb-off`-Shot
unverändert sichtbar). Im bind-Modus jagt die echte Sim den Spieler (nicht im
Ground-Frame) → im deterministischen Frame gibt es schlicht keine Gegner-Billboards
im Lichtkreis. Die 4 aktiven WISP-Lichter liegen selbst mittig im Frame
(55,5/56,6/53,3/52,8 · 61,1/57,9/57,9/60,4 = WISP_VIEW_CENTER-Cluster).

**Konsequenz:** In-Kreis-Samples für die A/B-Metrik liefert der Mock-Pfad
(`--pose-near-wisp`: Gegner garantiert im Lichtkreis) — genau der Nah-Shot, der
laut Briefing bei env-artist bleibt (kein Scope-Drift dieser Lane). Der Fix
selbst ist voll belegt: Kamera + Auflösung wirken, Metrik sammelt und klassifiziert
wieder (out non-null), Guard-Warn weg.

## Kriterien

- **K1** Fix + Probe-Lauf: ✓ (setCamera ground wirksam, setResolution wirksam,
  ab.out non-null, Guard-Warn weg — `in/rand` als oben belegt erklärt).
- **K2** `src/**` unberührt: ✓ `git diff --stat -- src/` leer; kein Verhaltens-
  Change außer der Probe-Datei (+ board.json/Doku).
- **K3** 0 JS-Fehler (beide Nachher-Läufe, `errors: []`), Renderer = iGPU
  RPL-S, JSON-Belege nach `~/games/.evidence/m11-tests-tint-probe-fix/`: ✓
