# m11-render3d-hitstop-lokal — lokaler Hitstop (Sim-Freeze) im 3D-Entry

Resthebel aus `docs/lanes/m11-render3d-vfx-bind-frost-flegel.md` Z. 130–134:
„Lokaler Hitstop 50 ms: nicht gebaut — er braucht einen Eingriff in die Sim-Zeit
(`simSource`/Run-Takt).“ Diese Lane baut **nur** den Zeit-Anteil (Freeze), keine
zweite Blitz-Lane (Hit-Flash läuft parallel in `m11-render3d-vfx-trefferblitz-rest`).

Vorbild ist die v1-Semantik (`src/logic/feedback.ts`, `mergeHitStop`,
`MAX_HITSTOP_SECONDS = 0.12`, Budget-Doku `docs/lanes/m10-feedback-budget.md`
Z. 20–29): kurzer, gekappter, sich nicht aufsummierender Stop — hier rein auf
der Darstellungs-/Takt-Seite (Sim-Schritte werden übersprungen, nicht skaliert).

## K0 — Baseline (vor dem Fix)

Werkzeug: `scripts/m11-hitstop-probe.mjs` (Modi `baseline`, `freeze`, `parity`).
Lauf: `flock /home/ai/games/.lf-perf.lock node scripts/m11-hitstop-probe.mjs
--mode baseline --tag before --seconds 180`
(Entry `dist/render3d/index.html?sim=bind&combat=player&hitstop=0`, 640×360,
Auto-Pick 0 gegen Panel-Pausen).
Beleg: `~/games/.evidence/m11-render3d-hitstop-lokal/before.json` (nicht in git).

| Größe | Ist (180 s, `?hitstop=0`) |
|---|---|
| Renderer | ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2) |
| Frames | 10 684 |
| Sim-Ticks | 10 724 (59,57/s, 1,004 Ticks/Frame) |
| Waffentreffer (Hit-Sink) | 15 |
| Frames pro Treffer | 712,27 (kein Freeze: Tick-Histogramm 10 598×1 Tick) |
| Ticks pro Treffer | 714,93 |
| Frames mit 0 Ticks | 28 von 10 684 (Start/Level-Up-Picks; 0,26 %) |
| Draw-Calls avg / max | 37,77 / 46 |
| fpsMin (roh, 1-s-Bucket) | 2 (Start-Stall-Bucket; steady 60 ab Bucket 3, ein 51er-Ausreißer) |
| JS-Fehler | 0 |
| Freeze-Segmente | **0** (vor dem Fix erwartet) |

Die 15 Treffer in 3 Minuten sind Startwaffe (Kael/Flail L1) ohne Evolutionswaffe —
für die Freeze-Messung wird deshalb in K4 ein Elite-/Evo-Szenario erzeugt.

## Abnahmegrenzen (vor der Messung fixiert)

- Freeze je Segment **50–70 ms**, **3–5** Renderframes, Cooldown **≥ 250 ms**,
  Freeze-Anteil **≤ 2 %** der Laufzeit.
- Determinismus `?hitstop=0` vs. Default: identische Tickzahl/Endzustand
  (JSON-Diff leer; nur `wallMs` darf abweichen).
- fpsMin-Delta **≥ −1**, Draw-Calls **±0**, 0 JS-Fehler, gültiger Renderer.

## Offene Punkte

- K1–K4 folgen (Stop-Uhr in `simSource.ts`, Takt-Anbindung `main.ts`, Test,
  Abnahme/Doku).
