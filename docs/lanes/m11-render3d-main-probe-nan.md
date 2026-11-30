# Lane m11-render3d-main-probe-nan

Ziel (Fix-Job aus requests.md 2026-11-30, Theo/env-artist — messen UND beheben):
Probe-Metriken im Zielszene-Harness liefern sporadisch NaN — Kamera
`projectionMatrix[0]` ist NaN im Probe-Moment (Beleg:
`~/games/.evidence/m11-render3d-billboard-punktlicht-tint/billboard-tint-after.json`
+ `prae-k2.json`: `proj0: [null, 0, 0, 0]`, `ab.in: null`). Verdacht:
Resize-Rennzustand in `src/render3d/main.ts`. Der NaN trifft jede Probe, die
`projectionMatrix` liest.

Bereich (Disponent): `src/render3d/main.ts`, `scripts/m11-main-resize-nan-probe.mjs`,
`tests/render3d-main-resize-race.test.ts`, diese Doku,
`shots/abnahme/m11-main-probe-nan-*.png`. ABGRENZUNG: Nah-Shot „Billboards im
türkis Pool" + AD-Termin bleiben bei m11-render3d-billboard-punktlicht-tint
(billboards.ts). Kein HUD-, Kamera-Framing- oder Sicht-Verhalten-Edit.

Karten: #23619 (K1 Repro+Root-Cause), #23620 (K2 Fix), #23621 (K3 Test),
#23622 (K4 Abnahme). Belege: `~/games/.evidence/m11-render3d-main-probe-nan/`.

---

## K1 — Repro + Root-Cause (in Arbeit)

Probe: `scripts/m11-main-resize-nan-probe.mjs` (Entry `render3d/index.html?sim=bind`,
wie die tint-Probe; danach `setResolution(1280, 720)` = deren Probe-Moment).
Methode: Instanz-Interception der Kamera (`aspect`/`fov`-Setter + gepatchtes
`updateProjectionMatrix`) zeichnet jeden nicht-finiten Schreibvorgang MIT Stack
auf; ein rAF-Sampler liest `projectionMatrix.elements[0]` je Frame. Sturm in 3
Phasen: (A) echte Viewport-Wechsel (`setViewportSize`) + resize-Events, (B)
`setResolution`-Wechsel je Frame, (C) kombiniert + Screenshots.

Akzeptanzgrenze VOR der Messung festgelegt: Probe-JSON mit NaN-Zahl + erstem
NaN-Moment (Stack) ist das K1-Deliverable; pass (= 0 NaN) ist erst K4.

### Befund Root-Cause

(noch offen — wird nach dem ersten Probe-Lauf mit Datei+Zeile+Mechanik gefüllt)

## K2 — Fix in main.ts

(offen)

## K3 — Test

(offen)

## K4 — Abnahme

(offen)
