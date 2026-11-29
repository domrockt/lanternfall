# Lane m11-render3d-fx-layer — Effekt-Licht-Ebene für den HD-2D-Renderer (Plan v2 T1-Schnitt m11-port-fx)

Stand: 2026-11-29 (Lane abgeschlossen)

## Ziel

Verbraucher-Seite des S2-Ereignisvertrags: Der 3D-Proto hatte KEINE Effekte
(Treffer, Tode, Truhen-Moment unsichtbar). Diese Lane liefert
`src/render3d/fx.ts` — eine `FxLayer`, die den gemergten `SimEventRing`
(src/sim/events.ts) per `drain` konsumiert und additive Licht-/Sprite-Effekte
erzeugt. `src/render3d/main.ts` wurde NICHT angefasst (Claim
merge-m11-render3d-hud-bind).

## Karten

| Karte | Inhalt | Ergebnis |
|---|---|---|
| #17220 K1+K2 | FxLayer: Event-Mapping + drain-Vertrag | Commit 7279d3b9 |
| #17221 K3 | Probe + Vorher-Referenz „0 Effekte“ | Commit 43f969a8 |
| #17222 K4 | tests/render3d-fx-layer.test.ts | Commit 21b5e2c4 |
| #17223 K5 | Abnahme + Doku + .lane-done | Commit siehe git log |

## API (K1)

```ts
new FxLayer(scene: THREE.Scene, ring: SimEventRing, options?: {
  levelUpAnchor?: { x: number; z: number }  // veränderlicher Anker für LEVEL_UP
})
fx.update(dt: number, camera?: THREE.Camera): void
```

- Konstruktor legt ALLE Slots/Arrays an (Muster events.ts — 0 Allokation im
  Hot Path); Slots: 128 Billboard-Glows + 16 Bodenringe (fixed capacity).
- `update(dt, camera?)` konsumiert den Ring mit GENUEINEM `drain` je Frame
  (drain-Vertrag K2: nie in denselben Ring pushen — `onSimEvent` berührt den
  Ring nicht), altert die Effekte und schreibt die Instanzattribute in die
  vorallokierten Float32Arrays (`instanceCount` = lebende Effekte; Gruppe bei
  0 unsichtbar → kein Draw-Call).
- Überlauf: Ring-Cursor verwirft das älteste Licht und zählt
  `metrics.droppedQuads` / `metrics.droppedRings`.
- Inspektion für Probe/Test: `fx.quads` / `fx.rings` (feste Slot-Objekte,
  inkl. effektiver Intensität), `fx.metrics`, `fx.quadPosArray` usw.

## Effekt-Mapping

| Ereignis | Effekt | Gruppe | Hebel |
|---|---|---|---|
| HIT | Treffer-Blitz (warm, kurz 0.12 s) | Billboard | `aux` = Schaden skaliert Intensität: 0.35 + dmg/60, Deckel 1.0 (Near-White-Hebel) |
| DEATH | Verlösch-Funken (Glut, 0.45 s, schrumpft + verlischt) | Billboard | flackert deterministisch über seed |
| CHEST | Glow-Puls (1.4 s) | Billboard | `chestGlowPhase(ageMs)` aus src/sim/systems-chest.ts als Phasen-Hebel (NUR importiert) moduliert Ramp-in, plus sanfter Puls |
| BOSS | Bodenring, karmesin, expandiert auf 4 m (1.0 s) | Ring | am Ereignis-Ort (pxToM) |
| LEVEL_UP | Bodenring, warm, expandiert auf 2.6 m (0.9 s) | Ring | `levelUpAnchor` (Event trägt keine Position) |
| SPAWN | bewusst kein Licht (Budget §10) | — | — |

Farben: nur Palettenfarben (flameBright/emberOrange/lantern/crimson/glow).

## Rendering (§10)

ZWEI Attribut-Gruppen = zwei Draw-Calls: Billboard-Glows (1× InstancedBuffer-
Geometry, kamera-zugewandt, `uCamRight/uCamUp`) und Bodenringe (flach in XZ).
AdditiveBlending, depthWrite off, renderOrder 10, frustumCulled off.

## Messwerte (K3, scripts/m11-render3d-fx-probe.mjs)

Belege: `~/games/.evidence/m11-render3d-fx-layer/` (fx-probe.json + 3 PNG).
Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
gültig (kein SwiftShader). Szenario: 10 HIT / 5 DEATH / 1 CHEST_OPEN / 1 BOSS.

| Tor (Budget §10) | Vorher (0 Effekte) | Nachher (Szenario) | Urteil |
|---|---|---|---|
| Draw-Calls fx-Delta | 1 (Boden) | +2 (EIN Aufruf je Attribut-Gruppe je Layer) | PASS (≤ 2) |
| Dreiecke fx-Delta | 0 | 34 im Peak (16 Quads + 1 Ring à 2 Tris) | PASS (≤ 36) |
| fx-JS je Frame | ~0 ms | avg 0.07 ms, max 0.2 ms | PASS (≤ 0.5 ms) |
| Frame-JS gesamt | — | avg ~0.4 ms, max 0.7 ms | PASS (≤ 5 ms) |
| Allokation im Frame | — | 0 (Struktur-Guard + Array-Identität im Test) | PASS |

## Tests (K4)

`npx vitest run tests/render3d-fx-layer.test.ts` — 14/14 grün:
deterministisch Ereignis→Licht-Parameter (Position via pxToM, Intensität,
Dauer, Größe), drain-Vertrag (Ring nach update leer, `pushed` unverändert,
Vertragswächter-Negativbezug: Push-während-Drain wirft), Fixed Capacity +
Überlauf-Zähler, 0-Alloc-Beleg (kein `new` im Hot-Path, Identität der
Instanz-Arrays über 7000 updates, heapUsed konstant ±4 MB-Toleranz).

Full-Suite (`npm test`): 3154/3155 grün; 1 Flaky-Fail in
tests/sim-parity-guard.test.ts (30-s-Parity-Skript unter Volllast), in der
isolierten Wiederholung grün — meine drei Dateien berühren die Sim nicht
(nur neue Dateien: fx.ts, Probe, Test). `npm run build` grün (Warnung
Chunk-Größe, Bestand).

## Abnahme (K5)

art-director auf den Probe-Shots: **PASS, Note 4/5** (2026-11-29).
- Belege: `shots/abnahme/m11-render3d-fx-layer-{peak,late,before}.png`
  (Originale + JSON: `~/games/.evidence/m11-render3d-fx-layer/`).
- Kriterien: Arten unterscheidbar 4/5, Lesbarkeit 5/5, nicht überstrahlend
  5/5 (0 Near-White-Pixel, gemessen), Bossring 5/5, keine Artefakte 5/5.
- Vorbehalt des Kontrolleurs: Beleg auf Probe-Boden (leichtester
  Kontrastfall) — Trennbarkeit über dem echten v2-Moor-Terrain mit der
  Anschluss-Karte erneut belegen.
- Nachbesserungs-Empfehlungen (optional, nicht umgesetzt — keine Schleife):
  (a) DEATH-Glut von schwachen HITs trennen (Glut ~10 % rötlicher oder
  längeres Fade), (b) Chest-Glow etwas wärmer (khaki → Amber).

Code-Review (reviewer): **PASS** (2026-11-29, Commit e8a4ed43 setzt die
Sollte/Nit-Punkte um: Vertragskonstanten, dispose-Dokumentation,
Struktur-Guard über writeQuad, tote Test-Hilfe entfernt). Belegt: tsc rc=0,
14/14 Tests, Scope = genau die drei Lane-Dateien, main.ts/src/sim leere
Diffs, kein Import-Guard-Verstoß.

## Anschluss-Punkt (Folge-Karte, NICHT Teil dieser Lane)

`src/render3d/main.ts` (Claim merge-m11-render3d-hud-bind / res-param) wird
NICHT hier angefasst. Anschluss, wenn der Claim frei ist:

1. `import { FxLayer } from "./fx";` in main.ts.
2. Ring-Quelle: der gemergte SimEventRing liegt an der Sim-Bindung
   (src/render3d/simSource.ts → Sim-Kette); Instanz an `new FxLayer(scene, ring)`
   — ggf. Ring in SimBindSource/Adapter exponieren (dort erzeugen die
   Sim-Systeme die Ereignisse).
3. Im Frame-Loop nach `billboards.update(...)`: `fx.update(dt, camera);`
   (vor `world.update`, damit Kamera-Uniforms stimmen).
4. `levelUpAnchor`: Options-Objekt mit `{ x: sim.playerX, z: sim.playerZ }`
   übergeben und je Frame aktuell halten (FxLayer liest es in update).
5. Der Probe-Entry (scripts/m11-render3d-fx-probe.mjs, rolldown-Build) zeigt
   den Minimal-Aufbau; Budget-Beleg gilt übernommen (2 DC / 34 Tris / ≤0.2 ms).

## Offene Punkte

- LEVEL_UP-Ring liegt ohne `levelUpAnchor` am Ursprung (dokumentierter
  Fallback) — wird von der Anschluss-Karte verdrahtet.
- Waffen-/Evolutions-Projektileffekte sind NICHT Teil des T1-Schnitts
  (Ereignisvertrag hat keine Projektil-Events); Folge im Plan v2 (T1-UX).
