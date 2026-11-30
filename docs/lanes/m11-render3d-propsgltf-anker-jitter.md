# Lane m11-render3d-propsgltf-anker-jitter (Versuch 2, 2026-11-30)

Zwei Bedarfe aus fertigen Lane-Dokus, beide im Prop-Render-Pfad `src/render3d/propsGltf.ts`:

1. **„Anker-Props teils nicht gerendert“** (Fremd-Befund 2, docs/lanes/m11-render3d-wisp-drift-clamp.md K4): am details-Layer-Ruinen-Anker (well/statue/arch/stairs) steht in Nah-Frames teils KEIN Prop — „Wisp am Anker liest sich ohne Prop nicht“.
2. **bindingOffsetPosition-Jitter-Overshoot über die Feldflucht** (Offener Punkt 1, docs/lanes/m11-worldgen-props-placeprops-marge.md): ruin_column Basis (126.444, 6.353) → gerendert (128.003, 2.672) im G5-ost-wallProfile-Band.

## K1 — Vorher-Probe (#25120)

Probe-Skript `scripts/m11-anker-props-probe.mjs` (echter Game-Entry `render3d/index.html?res=host&sim=bind`, Beleg-Hooks `__lf3dProps.status` / `__lf3dDetails.ruinAnchors`, Renderer-String im JSON). Belege: `~/games/.evidence/m11-render3d-propsgltf-anker-jitter/`:

- `probe-vorher.json` — Browser-Ist bei Build-Anker Feldmitte: **4/4 Anker-Props gerendert** (nearestDist 2.667–3.995 m), budgetSkipped 807, glbInstances 99.
- `vorher-headless.json` — volle Feldrechnung (placeProps Seed 1234, beide Sets, Budget-Auswahl):
  - **Budget/Culling-Verdacht DATENBELEGT WIDERLEGT:** alle 4 Landmarks werden bei **22/22 getesteten Build-Ankern** gewählt (Chunk-Zentren-Raster + 4 Feld-Ecken + 2 Anker-Positionen) — die Singleton-Reservierung (m11-render3d-pilz-tris-budget) schützt sie strukturell.
  - **Marge-Overshoot bestätigt: 20 Verstöße feldweit** über alle Instanzen (u. a. ruin_column 126.444/6.353 → 128.003/2.672 exakt wie im Fremd-Beleg; moor_mushroom → 128.413/44.450). Davon **0 in der gerenderten GLB-Auswahl** (das Budget überspringt die Rand-Kandidaten zufällig) — **ABER der Fallback-Pfad rendert Verstöße**: ruin_fence (ungebunden → Low-Poly-Fallback) bei (122.138, 1.176) bzw. (22.931, 0.621), also IN der Barrier-Wand.

**Wurzelursache von Bedarf 1 (korrigierte Diagnose):** die Anker-Props WAREN gerendert — der 2–4-m-Jitter verschob sie **2,7–4,0 m vom details-Anker weg**. Nah-Frames framden den details-Anker (bzw. laut Fremd-Befund 1 der wisp-Lane teils das falsche Exemplar) und wirkten daher „prop-los“. Der Budget-Hebel des Briefings wäre am Ziel vorbeigegangen; der tatsächliche Defekt ist die Jitter-Verdrahtung der Landmarks.

## K2 — Anker-Props (#25121, abweichender Hebel, datenbegründet)

`bindingOffsetPosition` gibt für `RUIN_LANDMARK_TYPE_IDS` (SSOT-Import aus `src/worldgen/props.ts`) die **placeProps-Basis unverändert** zurück (kein Jitter). Das Anker-Prop steht damit exakt am details-Anker — auf dem die Wisp-Cluster (WISP_RUIN_AT_COUNT, details.ts) und die Nah-Frames aufbauen. Nebenwirkung: der Wisp-Anker-Clamp der wisp-drift-clamp-Lane (Begründung „Anker liegt im Prop-Fußabdruck“) wird jetzt wörtlich wahr.

Keine Budget-Änderung: der Briefing-Hebel („vom Budget ausgenommen/zuerst ausgewählt“) war gegen ein nicht existierendes Problem gerichtet; eine zusätzliche Prioritätsphase wäre toter Code gewesen und hätte die fremden Golden-Baselines zusätzlich verschoben.

## K3 — Feldrand-Clamp (#25122)

`bindingOffsetPosition` clampt die Jitter-Zielposition auf `[PROP_FELDRAND_MARGE_M, FIELD_M − PROP_FELDRAND_MARGE_M]` (beide Achsen, SSOT-Import aus `src/worldgen/props.ts` — Richtung worldgen → render3d, dort dokumentiert erlaubt). Fallback Originalposition wie beim walkableAt-Fail, deterministisch. Der lokale Duplikat-Wert 1.5 in propsGltf.ts ist entfernt (Re-Export des Imports, bitgleich). Kernband-Positionen bleiben **bitgleich** (Math.min/max ist dort ein No-op; Test-Pin gegen Vorher-Replik).

Nachher: **0 Marge-Verstöße** über alle Instanzen × 3 Seeds (Tests) und über alle gerenderten GLB-Positionen im Browser (probe-nachher.json).

## K4 — Tests (#25123)

`tests/render3d-anker-props-jitter.test.ts` (9 grün): Clamp-Grenzen über 3 Seeds, Repro ruin_column (126.444, 6.353), Kernband-Bitgleich gegen 1:1-Vorher-Replik (> 200 bitgleich, > 0 geclampt), walkableAt-Fallback-Vertrag, Landmark-Basis-Pin, Budget-Garantie-Pin (22/22 Build-Anker), Feld-Build-Matrizen (Landmarks an der Basis, 0 Instanzen außerhalb der Marge), Determinismus 3 Seeds.

**Fremde Pins NICHT angefasst:** `tests/render3d-pilz-tris-budget.test.ts` (Golden 313→306) und `tests/render3d-ruinen-props.test.ts` (125 ≥ 128) sind **bereits auf sauberem HEAD rot** (per `git stash`-Gegenprobe verifiziert) — Vor-Bestand der placeprops-marge-Lane, dokumentiert in `/home/ai/games/.dispatch/requests.md` Zeile 141, Job `m11-tests-placeprops-baselines` besitzt die Baselines. Beide Änderungen berühren deren Werte nicht zusätzlich (Budget-Auswahl unangetastet; der ruinen-props-Zähler ist auf HEAD identisch 125).

## K5 — Nachher-Probe + Abnahme (#25124)

`node scripts/m11-anker-props-probe.mjs --tag nachher --shots shots/abnahme` (Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, kein SwiftShader):

- **4/4 Anker: nearestDistM = 0** — Anker-Prop exakt am details-Anker; Nah-Shots mit sichtbarem Prop + Wisp: `shots/abnahme/m11-propsgltf-anker-jitter-nachher-{ruin_well,ruin_statue,ruin_fallen_arch,ruin_stairs}-nah.png` (+ 3×-nearest-Zooms im Evidence-Dir).
- **0 gerenderte Basen außerhalb der 1,5-m-Marge** (probe-nachher.json margeVerstoesse.count = 0) — damit auch nichts mehr im G5-ost-wallProfile-Band (der Vorher-Repro 128.003/2.672 ist durch Landmark-Ausnahme UND Clamp doppelt abgedeckt: ruin_column ist kein Landmark, wird aber geclampt).
- budgetSkipped/gl_Instance-Zahlen unverändert zum Vorher (807/99) — kein Budget-Eingriff.

`npm run build` grün; `npm test` 4714/4721 grün — die 2 roten Dateien sind der dokumentierte Vor-Bestand (siehe K4). `tests/hazard-tex-cap.test.ts` + `src/worldgen/terrain.test.ts` flackerten einmal unter Volllast und sind isoliert grün (Flakiness unter Last, kein Zusammenhang zu dieser Lane).

## Karten

| Karte | Status |
|---|---|
| #25120 K1 Vorher-Probe | done |
| #25121 K2 Anker-Props | done (Hebel abweichend, datenbegründet) |
| #25122 K3 Feldrand-Clamp | done |
| #25123 K4 Tests | done |
| #25124 K5 Nachher-Probe + Abnahme | done |

## K6 (optional) — Root-Cause-Diagnose Pilz-Glow-Closeup-leer (#24528-Bedarf)

NUR Diagnose (keine Edits — main.ts/post.ts fremd, Hebel liegt vermutlich bei worldfield/terrain). Belege: `~/games/.evidence/m11-render3d-propsgltf-anker-jitter/k6-pilz-*.png`. Befund zur Anker-Instanz moor_mushroom (7.222, 18.175) — dem ersten gebundenen Pilz (diag10 der pilz-glow-quelle-Lane):

1. **Die Instanz ist gebunden UND cull-aktiv:** echtes Budget wählt sie (headless 17/17-Kandidatenliste, Position 1), und der Prop-Distanz-Cull (props.ts, PROP_CULL_FAR_M 60 m) reaktiviert sie im Closeup (mesh.count 14→7 aktiv, Slot 0 = (7.22, 0.282, 18.17)).
2. **Das Mesh rendert prinzipiell:** Slot-Kompressions-Reihenfolge täuschte initially — die in diag2 gehobene+rot getauschte Instanz (13.19, 2.2, 35.07, ~23 m) erscheint als dunkelroter Speck im Shot → Material/Mesh im Render-Pfad.
3. **Die Anker-Instanz selbst steht UNTER der gerenderten Oberfläche:** bei heightNearest-y ≈ 0.282 sind am Blickpunkt 0 Szene-Pixel messbar (Closeup genau auf samples[0]; türkis 0). Nach +2,5 m Anheben (+ Rot/Emissive-Swap) erscheint ein leuchtendes Pilz-Objekt knapp über der sichtbaren Fläche (k6-pilz-anker-rot-hoch-zoom.png) — vorher vollständig verdeckt.
4. **Schlussfolgerung:** heightNearest(7.22, 18.17) ≈ 0.28 m liegt deutlich UNTER der sichtbaren Terrain-/Wasser-Oberfläche an der Stelle (West-Moor, wasser-naher detail_mushlight-Anker-Bereich) — Höhe-Sampling ↔ gerendertes Mesh/Wasserlinie divergieren dort um ~2,5 m. Der Leuchtpilz (0,35 m) sinkt komplett weg → „Glow ohne Quelle". Der Distanz-Cull (60 m, Kameragebunden, reaktivierend) ist NICHT die Ursache des Closeup-Bugs, erklärt aber separat fehlende Fern-Props in Game-Frames.

Interpretations-Caveat: die exakte Oberflächenhöhe an der Stelle wurde nicht independently gemessen (nur Sicht-Appeared-Nach-Anheben); die 2,5 m sind die untere Grenze der Diskrepanz. Nächster Diagnose-Schritt für den Fix-Job: heightNearest vs. Terrain-Mesh-Höhe (Raycast) an (7.22, 18.17) vergleichen — worldfield.ts (fremd).

## Offene Punkte

1. **Pilz-Glow-Quelle (#24528, blockiert auf dem Prop-Pfad):** K6-Diagnose oben — Fix-Hebel liegt bei heightNearest/Terrain-Oberfläche (worldfield.ts/terrain, fremd), Bedarf unten in requests.md eingetragen.
2. **Look-at-Exemplar-Fix** (Fremd-Befund 1 der wisp-Lane): mit dieser Lane stehen die Landmarks jetzt AUF der Basis — `resolveSightLookAtFromStatus` trifft damit automatisch das richtige Exemplar; die alte Lücke ist faktisch geschlossen, ein Test-Pin dafür gehört in die sight-Lane (fremd).
3. Flaky unter Volllast: hazard-tex-cap / worldgen-terrain (isoliert grün) — Beobachtung, kein Bedarf dieser Lane.
