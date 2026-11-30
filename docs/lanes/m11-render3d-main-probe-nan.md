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

## K2 — Fix in main.ts (Commit 578322c8)

`src/render3d/main.ts`: neuer reiner Export `validResolution(w, h)` (lehnt
NaN/±Infinity/undefined/Fremdtypen/<1 ab) + Guard AM ANFANG von
`setResolution` — nicht-finite Größen werden mit `console.warn` verworfen,
BEVOR eine Zustandsänderung passiert. `camera.aspect = w / h` kann dadurch
nie mehr NaN werden. Gültige Aufrufe: bytegleich (Reihenfolge setSize →
post.resize → aspect → updateProjectionMatrix → lowRes → resize unverändert).
Bewusste Nebenwirkung: kaputte Probe-Aufrufe wie
`setResolution(undefined, undefined)` erzeugen jetzt eine Warnung statt
schwarzer Frames — genau der K1-Schadenspfad. `npx tsc --noEmit` rc=0.

## K3 — Test (Commit 39574abb)

`tests/render3d-main-resize-race.test.ts` (6/6 grün): validResolution-Vertrag
(lehnt GENAU die Paare ab, die NaN/Infinity in `w / h` oder degenerierte
Frusta erzeugen; akzeptierte Paare beweisbar finit), Gegenprobe je
abgelehntem Paartyp, Source-Pins (Guard vor `renderer.setSize` und vor der
aspect-Schreibung, `camera.aspect =` genau EINE Stelle in main.ts, Frame-Loop
schreibt `camera.aspect` nie). Suite gesamt: 435 Dateien / 4496 Tests rc=0.

## K4 — Abnahme (Commit siehe git log, Belege
`~/games/.evidence/m11-render3d-main-probe-nan/`)

- **Gate-Lauf** (`main-resize-nan-k4-gate.json`, `--gate`, rc=0): exakte
  tint-Probe-Abfolge (Traverse → setResolution+setCamera → detach → A/B-Replikat)
  + Resize-Sturm A/B/C → **0 NaN-Frames** über 1413 instrumentierte Kamera-
  Writes, `proj0` finit, Shots hell (`tint-ground-on` mean 86,2 / `off` 85,5
  — vorher 0,6 = schwarz), 0 JS-Fehler, Renderer
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig).
- **Gegenprobe im Zielszene-Harness** (tint-Probe UNVERÄNDERT,
  `billboard-tint-k4-gegenprobe.json`, rc=0): `diag.proj0` = [2.819, 0, 0, 0]
  (finit — vorher [null, 0, 0, 0] = NaN), Ground-Shot mean 104,4 (hell),
  0 errors. **`ab.in/rand/out` bleiben null — ZWEITER, unabhängiger Defekt
  DER TINT-PROBE (fremd-Claim, eingefroren):** dieselbe Desstruktur-Bug macht
  `nearWisp = VH = 720` (truthy) → `if (!nearWisp) setCamera("ground")`
  überspringt den Kamera-Wechsel; die Metrik läuft gegen die Game-Kamera und
  die Klassen bleiben leer. Fix ist EINE Zeile in
  `scripts/m11-billboard-tint-probe.mjs:254-257` (Argument als Objekt
  übergeben statt Array-Desstrukturierung) — gehört zur tint-Lane; via
  Team-Kanal gemeldet. Der NaN-Defekt (projectionMatrix) ist mit diesem Job
  behoben; der Nah-Shot „Billboards im türkis Pool" + AD-Termin bleiben
  laut Abgrenzung bei der tint-Lane.

### Abgabe-Zusammenfassung

- Root-Cause: kein Resize-Rennzustand (Verdacht widerlegt), sondern
  ungeschützte `camera.aspect`-Schreibung in `setResolution` (main.ts:885)
  bei nicht-finiten Argumenten + Probe-seitiger `page.evaluate`-Desstruktur-
  Fehler als Auslöser. Fix: `validResolution`-Guard (main.ts), gepinnt im
  Test. Alle 4 Karten (#23619–#23622) done, Suite 4496/4496 grün.
