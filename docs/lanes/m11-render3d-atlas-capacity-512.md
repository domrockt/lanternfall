# Lane m11-render3d-atlas-capacity-512 — Billboard-Instanz-Kapazität 1024 + 512²-Atlas-Vertrag

**Auftrag:** Zwei belegte Befunde am Billboard-/Sprite-Pfad abholen:
(A) Instanz-Kapazitäts-Freeze (Reviewer-FAIL K1 aus m11-render3d-sim-bind,
requests.md 2026-11-29T03:0xZ) und (B) FIX-Empfehlung 1 aus m11-proto-device-r2
(512²-Atlas + trilineares Minification).

**Board-Karten:** #17306 K1 (Status) · #17307 K2 (Fix A + Test) · #17308 K3 ((B)-Verifikation) ·
#17309 K4 (Probe vor/nach) · #17310 K5 (Doku + .lane-done).

## K1 — Status: was die Atlas-Lane schon geleistet hat (#17306)

Geprüft gegen `docs/lanes/m11-render3d-billboard-atlas.md` + git log (Merge
18dafe51, Lane-Ende f22fa3e6, 2026-11-29 04:14):

| Auftrag | Atlas-Lane erledigt? | Beleg |
|---|---|---|
| (A) Instanz-Kapazität 1024 + `mesh.count`-Verdrahtung | **NEIN → K2 hier** | `src/render3d/billboards.ts` Zeilen 165/186/199: `new THREE.InstancedBufferAttribute(new Float32Array(sim.count * 3), 3)` bzw. `new THREE.InstancedMesh(…, sim.count)` — Kapazität wird weiterhin zum Konstruktionszeitpunkt auf `sim.count` eingefroren; `update()` setzt `mesh.count` nie. |
| Atlas-Lane: 8-Direction-Sheet-Umbenennung | **NEIN** (nicht Teil des Lane-Auftrags) | Atlas-Doku K1/K5: Richtungs-Mapping bleibt Näherung (4 gebackene Reihen + Flip), „Facings/Directions-Finalisierung + Gutter bei Bedarf“ als offener Punkt an m11-render3d-sim-bind. |
| (B) 512²-Atlas + trilineares Minification | **JA — bereits auf main** | Mock-Atlas: Commit `1047cd37` (m11-proto-atlas-512 #15832, 29.11 00:04 — VOR device-r2-Merge 23:41 ist er dann nachgezogen): 512², Zellen 128², `minFilter=LinearMipmapLinearFilter`, `generateMipmaps=true`, `magFilter=Nearest`. Kombinierter Atlas (billboard-atlas K2, `38fa082d`): Blöcke à 512², identische Sampler-Regeln (`sprites.ts` Zeilen 481–488). device-r2-FIX-Empfehlung 1 ist damit **erledigt und mit Host-Belegen abgenommen** (`~/games/.evidence/m11-proto-atlas-512/before-128-nearest-*.png` vs. `after-512-mipmaps-*.png`, Lane-Doku K3: „Treppenstufen deutlich reduziert, kein Zell-Bleeding“). → **(B) wird hier nur verifiziert + als Render-Output-Vertrag dokumentiert (K3), kein zweiter Fix.** |

**Konsequenz für den Karten-Plan:** K2 = nur Fix (A). K3 = (B) Doku-only + Verifikation.
Der Workaround in `src/render3d/simSource.ts` (PARK_M = −1000, alle 1024 Slots rendern)
gehört der Lane m11-render3d-sim-bind (Claim, nicht angefasst) — Entfall-Befund in K5.

## K2 — Fix (A): Instanz-Kapazität ENEMY_SOA_CAPACITY + mesh.count-Verdrahtung (#17307)

Siehe unten (wird während der Karte ausgefüllt).

## K3 — (B) Verifikation: Render-Output-Vertrag + Laplacian vor/nach (#17308)

Siehe unten (wird während der Karte ausgefüllt).

## K4 — Probe vor/nach (#17309)

Siehe unten (wird während der Karte ausgefüllt).

## K5 — Bilanz + .lane-done (#17310)

Siehe unten (wird während der Karte ausgefüllt).
