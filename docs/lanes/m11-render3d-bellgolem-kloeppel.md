# Lane m11-render3d-bellgolem-kloeppel

Fix des AD-Muss der Lane m11-render3d-boot-bellgolem-probe (K3 #26397,
lane-done 16:56): der Klöppel des bell_golem ist in keinem Tick lesbar —
dunkles Eisen-Toon `BELL_GOLEM_CLAPPER_COLOR` 0x565c66, Ball R 0,13 m auf
frac 0,2 = 0,54 m, gegen den dunklen Fels der Beine unsichtbar.

Muss laut AD-Protokoll: sichtbarer Kolben am Stiel unter dem Glockenmund, in
phase-30 als Silhouette gegen den warm beleuchteten Glockeninnenraum.
Der Boot-Probe-Check der alten Lane (main.ts, `?propProbe=bell-golem`)
liefert die Tick-Belege; der Hebel liegt NUR in `src/render3d/bosses.ts`
(Konstanten `BELL_GOLEM_CLAPPER_*`).

Worktree: `/home/ai/games/lf-lanes/m11-render3d-bellgolem-kloeppel`
(Branch gleichlautend). Karten: #26562 (K1 Vorher-Messung), #26563 (K2 Fix),
#26564 (K3 Nachher-Probe), #26565 (K4 AD-Re-Sichtung).
Belege: `~/games/.evidence/m11-render3d-bellgolem-kloeppel/`.

## Tore (vor der Messung festgelegt)

- **Gate A (Lesbarkeit):** Luminanz-Delta Klöppel-Ball-Disk vs. umgebender
  Ring ≥ 40/255 in `ruhe` UND `phase-30`. Begründung: ~16 % Weber-Kontrast,
  deutlich über der ~10 %-Lesbarkeits-Schwelle für Silhouetten auf dunklen
  Szenen; der Vorher-Ist liegt bei 4,9–16,5 (siehe K1) — der Abstand ist
  also nicht nur Rauschen.
- **Gate B (warmer Hintergrund, Messgröße):** phase-30 Ring-Luminanz ≥ 60 —
  die Silhouette muss gegen den warm beleuchteten Glockeninnenraum stehen,
  nicht gegen dunklen Fels. AD entscheidet visuell (K4).
- Metrik: Disk-Mittel (r ≤ 0,6·Ball-px) vs. Ring-Mittel (1,3–1,9·Ball-px),
  Luminanz ITU-R BT.709, gemessen im gerenderten Canvas
  (preserveDrawingBuffer) an der via `__lf3d.ballScreen()` projizierten
  Ball-Position. Renderer-Pflicht: kein SwiftShader/llvmpipe.

## K1 — Vorher-Messung (#26562)

Probe: `scripts/m11-bellgolem-kloeppel-probe.mjs` (NEU, Muster der
Boot-Probe-Lane `k3-abnahme.mjs`): Entry `?propProbe=bell-golem`, 1280×720
(Canvas 1:1), deterministische Phasen über `setPoseTick` (0/30/60/90).
Dafür eine reine Probe-Hilfe in `bootBellGolemPropProbe` (bosses.ts):
`__lf3d.ballScreen()` projiziert den Klöppel-Ball in Bildschirm-px (nur
Probe-Entry, kein Frame-Pfad, keine Konstanten berührt).

Belege: `~/games/.evidence/m11-render3d-bellgolem-kloeppel/kloeppel-vorher.json`,
Shots `m11-bellgolem-kloeppel-vorher-{ruhe,phase-30,phase-60,phase-90}.png`.

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(gültig, kein SwiftShader). `propReady = { source: "prop", fallback: false,
heightM: 2.7 }`. 0 JS-Fehler.

| Tick | Ball px (cx,cy,r) | lumDisk | lumRing | **lumDelta** | chanDelta |
|---|---|---|---|---|---|
| ruhe (0) | 680,559 r31,0 | 66,8 | 78,6 | **11,8** | 10,7 |
| phase-30 | 587,529 r29,7 | 49,0 | 38,5 | **10,4** | 9,2 |
| phase-60 | 579,525 r29,6 | 58,3 | 53,5 | **4,9** | 4,0 |
| phase-90 | 672,557 r30,9 | 49,3 | 65,8 | **16,5** | 15,4 |

(lumDisk aus dem JSON; Deltas fixiert.) **Gate A FAIL (11,8/10,4 < 40),
Gate B FAIL (38,5 < 60)** — bestätigt den AD-Befund: der Ball schwingt in
phase-30/60 zwischen den Beinen gegen dunklen Fels, in ruhe/phase-90 kaum
besser. Der Klöppel ist in keinem Tick als Silhouette lesbar.

Fixiert als Baseline: Die Nachher-Messung muss Gate A in `ruhe` UND
`phase-30` erfüllen (≥ 40) und phase-30 gegen warmen Hintergrund (Ring-Lum
≥ 60) messen. Akzeptanzgrenze steht VOR dem Fix fest; höchstens eine
Wiederholung, dann verbindlich auswerten.

## K2 — Fix in bosses.ts (#26563)

## K3 — Nachher-Probe + Kontaktbögen (#26564)

## K4 — AD-Re-Sichtung + Abschluss (#26565)
