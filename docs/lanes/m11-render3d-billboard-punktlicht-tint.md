# Lane m11-render3d-billboard-punktlicht-tint

Ziel: Türkis Licht-Pools (WISP-/Pilz-Punktlichter, lights.ts SSOT) sollen auch
Billboards färben. Quelle: „Offene Punkte" Nr. 5 der Lane-Doku
`docs/lanes/m11-render3d-tuerkis-korridor.md` (art-director Runde 2, Note 4
statt 5: „die türkis Licht-Pools wirken nur auf Terrain/Wasser (Shader-Wrap),
nicht auf Billboards — Gras-Tuffs in Pools bleiben dunkel, das Licht liest sich
leicht draufgemalt").

Bereich (Disponent): nur `src/render3d/billboards.ts` + Probe/Test/Doku/Shots.
lights.ts, worldfield.ts, details.ts, post.ts, props.ts sind draußen
(details.ts arbeitet parallel in m11-render3d-wisp-form-details).

---

## K1 — Vorher: Nah-Shot eingefroren + Baseline-Pins

Belege: `~/games/.evidence/m11-render3d-billboard-punktlicht-tint/`
(`billboard-tint-before.json`, Shots `m11-billboard-tint-before-*.png`).
Probe: `scripts/m11-billboard-tint-probe.mjs` (entry `?sim=bind` für den
deterministischen ground-Frame; `--pose-near-wisp` für den Mock-Nah-Shot am
WISP-Cluster; A/B durch Ersetzen der Billboard-Uniform-OBJEKTE durch
Nullwert-Klone — das Rig schreibt nur seine eigenen Objekte, dadurch sind die
Pools dauerhaft NUR am Billboard aus).

### Befund 1 — Der WISP-Wrap hängt bereits am Billboard-Material (Überraschung)

Die Material-Traverse der Probe (Fingerprints `uAtlas,uNormal,uBlocks,uLantern,…`
= BILLBOARD_FRAG) zeigt am Gegner-Billboard-Material:
`lfFireflyApplied/lfPilzApplied/lfWispApplied = true`, Shader enthält
`uWispLights`, Uniforms referenzgeteilt, **0 Shader-Compile-Fehler**. Dasselbe
gilt für Details (Gras-Tuffs, DETAIL_FRAG), Props, Held, Terrain, Wasser.

Schlussfolgerung: die generische `patchWispReaction`-Traverse von lights.ts
(Korridor-Lane) erreicht das Billboard-Material bereits — die AD-Note „wirkt
nicht auf Billboards" kann daher ZWEI Ursachen haben:
1. In den Abnahme-Frames war schlicht kein Billboard im Pool (ground-Frame:
   nur 2 Billboard-Instanzen sichtbar, beide > 1,4 r außerhalb — Probe-JSON
   `ab.in = null`), die AD hat den Tint also nie an einem Billboard SEHEN können.
2. Der multiplikative Tint (Gain 0,4 × mix zu TINT) auf sehr dunklen
   Billboard-Pixeln liest sich kaum (dunkel × Faktor = dunkel) — Verdacht,
   in K3/K4 zu prüfen.

### Befund 2 — Aktive Lichter / Metrik-Stand (Vorher)

- ground-Frame: 4 WISP-Lichter aktiv um WISP_VIEW_CENTER (52.8/57.6), Pilz 0.
- Pose-Nah-Shot (Mock, Spieler ~1,4 m neben dem Cluster): 3 WISP-Lichter
  aktiv; 6 Billboards im Radius (≤ 0,7 r), 16 im Randband (≤ 1,4 r),
  88 außerhalb. `meanAbs/dGmR = null` — **Probe-Metrik-Defekt**: die Screen-
  Projektion (px/py) liefert im Probe-String-Eval NaN für alle Instanzen
  (isoliertes Debug-Skript in ~/tmp projiziert dieselben Instanzen FEHLERFREI —
  Verdacht: Kamera-/Timing-Snapshot im A/B-Schritt). Feintuning gehört nach
  K3 (Guard-Messung), nicht in K1 (Supervisor-Steer 30.11.).
- Pilz-Lichter in beiden Probe-Läufen 0 aktiv (GLB-Routing gesetzt) —
  Verdacht: Pilz-Cluster-Bind braucht das Prop-Feld/Laufzeit; beobachtet,
  nicht behoben (Pilz-Wrap ist ohnehin am Material).
- A/B „out"-Billboards (ground-Frame): meanAbs 0,86/255 ≈ Restrauschen der
  Frame-Animation — konsistent mit „außerhalb neutral".

### Befund 3 — Mock-Game-Kamera schwarz

`--pose-near-wisp` + `setCamera("game")` liefert ein schwarzes Frame
(vermutlich Chunk-Streaming nach setPose noch nicht durch; 60 Frames). Der
deterministische ground-Frame funktioniert und zeigt die Pools. Lösung gehört
in K3 (Nah-Shot-Inszienierung), nicht K1.

### Baseline-Pins bestehender billboard-Tests (nur notiert, unverändert)

- `npx vitest run tests/render3d-billboard-kanten.test.ts` — 5/5 grün.
- `npx vitest run tests/render3d-billboards-compile.test.ts
  tests/render3d-billboard-licht.test.ts` — 16/16 grün (uBlocks-Pins,
  Toon/Laterne-Pins, contactShadow-Doppel-Umrechnungs-Regression).

### Renderer / Build

- WebGL-Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (gültig, kein SwiftShader/llvmpipe).
- `npm run build` rc=0 (Worktree-Stand vor K2).

## K2 — WISP-/Pilz-Tint im Billboard-Shader

(folgt — Design nach K1-Befund: Uniform-Referenzsharing mit der Rig-SSOT statt
Doppel-Patch, Falloff/Stärke 1:1 aus dem Terrain-Wrap, Guard „außerhalb
bytegleich")

## K3 — Probe + Tests

(folgt)

## K4 — Abnahme

(folgt)
