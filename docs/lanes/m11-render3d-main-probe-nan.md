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

### Befund Root-Cause (K1, belegt — kein Rennzustand, sondern Argument-Guard-Bug)

Repro: `scripts/m11-main-resize-nan-probe.mjs --label k1-repro2` reproduziert
den tint-Probe-Zustand exakt (schwarze Frames + `proj0: [null,0,0,0]`).
Instrumentierung (aspect/fov/near/far/zoom-Setter mit Stack + gepatchtes
`makePerspective`/`updateProjectionMatrix` an der Kamera-Instanz) fängt die
eine verursachende Schreibung: **1389 Kamera-Writes, GENAU EIN nicht-finter:
`aspect = NaN`, Stack `setResolution ← page.evaluate`**
(`~/games/.evidence/m11-render3d-main-probe-nan/main-resize-nan-k1-repro2.json`,
`firstNaN.lastWrites`, `nanProjCalls[0]`: `makePerspective(left=NaN, right=NaN,
top=0.1108, bottom=-0.1108, near=0.5)` — top/bottom endlich ⇒ ausschließlich
`aspect` ist NaN).

Mechanik (Datei + Zeile):
1. **Auslöser (Probe-Seite):** `page.evaluate(fn, arg)` übergibt GENAU EIN
   Argument. `scripts/m11-billboard-tint-probe.mjs:254-257` destrukturiert
   `([res, nearWisp])` aus `[VW, VH, POSE_NEAR_WISP]` → `res` ist die ZAHL
   `1280` (nicht das Array) → `res[0]`/`res[1]` = `undefined` →
   `__lf3d.setResolution(undefined, undefined)`. (Meine Probe-Replik hat
   denselben Fehler kopiert: `scripts/m11-main-resize-nan-probe.mjs:264-267`,
   `([res])` + `res[0]`.) Der Resize-Sturm allein (Phasen A/B/C, korrekt
   destrukturiert) erzeugt KEINEN NaN — Baseline-Lauf `main-resize-nan-k1-baseline.json`:
   0 NaN, 0 non-finite Writes über alle Sturm-Phasen.
2. **Vergiftung (main.ts, DER Fix-Hebel dieses Jobs):**
   `src/render3d/main.ts:885` schreibt `camera.aspect = w / h` UNGESCHÜTZT —
   `undefined / undefined` = `NaN` → `camera.updateProjectionMatrix()` (Zeile
   886) → `PerspectiveCamera.makePerspective` erhält `left/right = NaN` →
   `projectionMatrix.elements[0] = NaN`. `fov/near/far/zoom` bleiben endlich.
3. **Wirkung:** NaN-Frustum culled die GESAMTE Szene (alle nachfolgenden
   Screenshots schwarz, Beleg: Helligkeits-Scan der tint-Evidence —
   `m11-billboard-tint-after-ground.png` mean 0,6 vs. `before-ground.png`
   87,4) und macht jede Projizier-Metrik NaN (`ab.in/rand/out = null` in
   `billboard-tint-after.json`/`prae-k2.json`). **Kein Selbstheil:** der
   Frame-Loop (main.ts:770-798) schreibt je Frame nur `camera.fov`, NIE
   `camera.aspect` — der NaN bleibt, bis EIN weiterer `setResolution`-Aufruf
   mit gültigen Zahlen kommt (Probe-JSON: NaN-Phasen tint-setres+ground 65,
   tint-detach 66, A-viewport 480 — erst Phase B mit gültigen Aufrufen
   repariert: `finalProj0` wieder 2,436).
4. Der „Resize-Rennzustand"-Verdacht aus dem Briefing ist damit WIDERLEGT:
   es gibt kein Race zwischen Resize-Handler und Kamera-Update (der
   Resize-Handler `resize()` fasst die Kamera gar nicht an); der Schadenspfad
   ist die ungeschützte `aspect`-Schreibung in `setResolution` bei nicht-
   finiten/undefinierten Argumenten. K2 härtet genau diesen Pfad in main.ts
   (Probe-Seite bleibt fremd-Claim; der Guard entkräftet den NaN für ALLE
   Aufrufer, auch für kaputte).

## K2 — Fix in main.ts

(offen)

## K3 — Test

(offen)

## K4 — Abnahme

(offen)
