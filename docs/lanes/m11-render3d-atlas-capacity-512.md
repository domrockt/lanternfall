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

Commit `2e2c1d2b` (2026-11-29 04:33Z):

- `src/render3d/billboards.ts`: `BILLBOARD_INSTANCE_CAPACITY = ENEMY_SOA_CAPACITY`
  (1024, aus `src/sim/state.ts`) — Instanz-Puffer und beide `InstancedMesh`
  werden in voller Kapazität gebaut statt auf `sim.count` zum
  Konstruktionszeitpunkt eingefroren; `mesh.count = shadows.count = 0` bis zum
  ersten `update()` (kein Geister-Render).
- `billboardInstanceCount(sim)`: `enemyCount()` (kompakte lebende Slots) gewinnt
  über `sim.count`, Fallback `sim.count`, Clamp auf 1024.
- Regressionstest `tests/render3d-atlas-capacity.test.ts` 10/10 grün
  (Wachstum 7→40, Clamp 1024, Fallback-Vertrag, Quell-Guards); tsc rc=0,
  Suite 3169 grün, build rc=0.

**Runtime-Befund (offen, ehrlich):** Im `?sim=bind`-Lauf bleibt `mesh.count`
1024 konstant (K4-nachher-Probe) — `SimBindSource.view` (simSource.ts, fremder
Claim m11-render3d-boss-sim-bind) führt `count = ENEMY_SOA_CAPACITY` konstant
(Workaround) und enthält **kein** `enemyCount()`; `billboardInstanceCount`
fällt daher auf `sim.count = 1024` zurück. Die Ein-Zeilen-Verdrahtung
(`enemyCount: () => this.aliveCount` in `SimBindSource.view`) + Workaround-
Rückbau sind als Bedarfsmeldung (`requests.md`, 2026-11-29T04:5xZ)
dokumentiert, nicht angegriffen. Der numerische Nachweis für (A) bleibt der
Unit-Test (Wachstum 7→40 mit kompakter Quelle).

## K3 — (B) Verifikation: Render-Output-Vertrag + Laplacian vor/nach (#17308)

**(B) ist bereits auf main** (m11-proto-atlas-512 #15832, Commit `1047cd37`;
dort kontrollierte Vorher/Nachher-PNG-Paare + art-director-Abnahme). Hier nur
Verifikation + Vertrag-Doku, **kein zweiter Fix**.

Render-Output-Vertrag Billboard-Atlas (`src/render3d/sprites.ts`, ausgeliefert):

| Eigenschaft | Wert |
|---|---|
| Atlas-Blöcke | 512² px je Typ-Block (kombinierter Atlas, 2 Blöcke = 1024² Textur) |
| Sprite-Zellen | 128² px (128 Texel/m Sprite-Auflösung — device-r2 FIX-Empfehlung 1) |
| `minFilter` | `LinearMipmapLinearFilter` (trilineares Minification) |
| `generateMipmaps` | `true` |
| `magFilter` | `NearestFilter` (Pixel-Look bei Vergrößerung bleibt) |
| `colorSpace` | `NoColorSpace` (Raw-Bytes + eine `pow(2.2)` im Shader — keine SRGB-Doppelkonvertierung) |
| Upload | `DataTexture` (getImageData → RGBA), `flipY = false` (Bake flippt) |

Minification-Belege:

- Maßgeblich: kontrollierte Paare `~/games/.evidence/m11-proto-atlas-512/`
  (`before-128-nearest-*.png` vs. `after-512-mipmaps-*.png`), art-director:
  „Treppenstufen deutlich reduziert, kein Zell-Bleeding“ (Lane-Doku
  m11-proto-atlas-512 K3).
- Host-A/B dieser Lane (`probe-nachher.json`, overview-Kamera, fern = obere
  Bildhälfte): trilinear mean\|Laplacian\| 5.384 vs. erzwungen Nearest 5.310 —
  die Metrik ist am Gesamtbild **nicht sensitiv** für den Billboard-Sampler-
  Anteil (Terrain/Props dominieren die Fläche; A/B zeitversetzt ~400 ms,
  Gegner bewegt). Das Richtungskriterium „trilinear < nearest“ wird dadurch
  nicht belegt — ehrlich dokumentiert, NICHT neu gewürfelt (Regel: Akzeptanz-
  grenze vor der Messung, höchstens eine Wiederholung). PNG-Paare:
  `~/games/.evidence/m11-render3d-atlas-capacity-512/fern-{trilinear,nearest}-nachher.png`.
- 0 echte JS-Fehler in beiden Probeläufen (nur 6 bekannte 404-Resource-
  Console-Meldungen, vorbestehende propsGltf-/v2-Fetches).

## K4 — Probe vor/nach (#17309)

Skript `scripts/m11-render3d-atlascap-probe.mjs` (59.9-FPS-Format nach
verify-3d.mjs); Läufe unter `flock /home/ai/games/.lf-perf.lock`, Test-Chrome
auf Intel-iGPU. Evidence: `~/games/.evidence/m11-render3d-atlas-capacity-512/`.

| | vor (`probe-vor.json`, 04:32Z, Pre-K2-Build) | nachher (`probe-nachher.json`, 04:39Z, K2-Fix) |
|---|---|---|
| Renderer | Mesa Intel(R) Graphics (RPL-S), `rendererValid: true` | dito |
| median FPS (5-s-Fenster) | 59.88 (min 59.52) | 59.88 (min 59.52) |
| Draw Calls / Tris (Endstand) | 18 / 36 870 | 18 / 36 870 |
| `simCount` (`simSource.count()`) | 1024 konstant (Workaround-Padding) | 1024 konstant |
| `mesh.count` | — (Hook fehlt im Vorher-Build) | 1024 konstant (Fallback `sim.count`, siehe K2-Befund) |
| Atlas-Status | — | real wolf/slime/crow, 2 Blöcke, baked, `magFilter`-Vertrag K3 |
| echte JS-Fehler | 0 | 0 |
| PASS | true | true |

Interpretation: Performance-identisch (der Workaround-Regime-Zustand: 1024
geparkte, geclippte Instanzen in 2 Draw Calls kosten hier nichts Messbares —
iGPU-Budget weit unterschritten). Das Wachstum `mesh.count ~ enemyCount` wird
im Bind-Lauf erst sichtbar, wenn `SimBindSource.view` `enemyCount()` führt
(Bedarfsmeldung, siehe K2). Unit-Beleg: `tests/render3d-atlas-capacity.test.ts`.

## K5 — Bilanz + .lane-done (#17310)

| Auftrag | Ergebnis |
|---|---|
| (A) Instanz-Kapazität 1024 + `mesh.count`-Verdrahtung | **Fix übernommen** (`2e2c1d2b`): Puffer/Meshes in `ENEMY_SOA_CAPACITY`, `mesh.count = shadows.count = billboardInstanceCount(sim)` pro Frame, Unit-Beleg Wachstum 7→40 (10/10). Runtime im `?sim=bind`-Lauf noch im Workaround-Regime (`mesh.count` 1024 konstant) — siehe Bedarf unten. |
| (B) 512²-Atlas + trilineares Minification | **Bereits main** (m11-proto-atlas-512 #15832); hier Vertrag dokumentiert + verifiziert (K3), kein zweiter Fix. |
| Probe vor/nach | Beide PASS, performance-identisch (59.88 FPS median, 18 DC, 36 870 Tris, iGPU RPL-S, 0 echte JS-Fehler) — K4-Tabelle oben. |
| Workaround-Entfall (PARK_M) | **NICHT vollzogen — kein Griff:** `src/render3d/simSource.ts` ist fremdgeclaimed (m11-render3d-boss-sim-bind). Entfall-Befund: Der Workaround (alle 1024 Slots rendern, `v.count = ENEMY_SOA_CAPACITY`, tote Slots nach PARK_M geparkt, simSource.ts:352-400) ist mit dem K2-Fix **obsolet** — BillboardLayer trägt jetzt selbst die volle Kapazität und zählt kompakte lebende Slots. Was dafür noch fehlt: (1) EIN Zeile `enemyCount: () => this.aliveCount` in `SimBindSource.view` (Feld `aliveCount` existiert, simSource.ts:197/173) — sonst fällt `billboardInstanceCount` auf `sim.count = 1024` zurück und die geparkten Instanzen werden weiter gezeichnet; (2) danach Rückbau des Parkens/`v.count`-Paddings auf kompakte lebende Slots (Voraussetzung: kompakte Slot-Komprimierung im Spiegel-Schritt, Hinweis in billboards.ts:53-60). Beides als Bedarfsmeldung in `requests.md` (2026-11-29T04:5xZ) gemeldet. |

**Kosten des Ist-Zustands (gemessen, gering):** 2 zusätzliche Draw Calls mit
~1000 geclippten/geparkten Instanzen — im iGPU-Lauf nicht messbar (identische
FPS/DC/Tris vor/nach, Budget 120 DC / 250k Tris weit unterschritten).

**Offene Punkte (an Ansprechpartner):**
- sim-bind/boss-sim-bind: `enemyCount`-Verdrahtung in `SimBindSource.view` +
  Workaround-Rückbau (requests.md, siehe oben) — danach Probe-Kontrolllauf:
  `mesh.count` wächst 7→40, Tris fallen von 36 870 auf ~Terrain+Bills.
- Billboard-Block-0-Bug (Slime/Crow unsichtbar trotz korrektem Atlas) bleibt
  bei m11-render3d-billboard-atlas dokumentiert (nicht diese Lane).
