# Lane m11-render3d-props-gltf-bind — Echte Rezept-GLBs an Worldgen-Prop-Positionen

Ziel: Bindungslücke schließen — das PropField des Prototyps zeigt generische
Low-Poly-Requisiten bzw. nur 4 ring-platzierte GLBs; die echten Schmiede-Rezepte
(`assets/recipes/props/*.json`, GLBs in `.assetforge/done/`) sind gemergt, aber
unkonsumiert. Bindung: `propsGltf.ts` (Loader) × `props.ts` (Low-Poly-Fallback) so
verdrahtet, dass die Welt echte Rezept-GLBs an den **deterministischen
Worldgen-Prop-Positionen** (`placeProps`, `src/worldgen/props.ts` — nur gelesen)
zeigt, mit Fallback auf Low-Poly für fehlende/zu große GLBs.
Muster: m11-render3d-billboard-atlas (gebundene Klassen zuerst, Fallback sonst).
KEIN Schmiede-Submit — nur Konsum vorhandener Assets.

Karten: #16974 (K1 Inventar/Probe/Baseline) · #16975 (K2 Bindung) · #16976 (K3
Robustheit) · #16977 (K4 Test) · #16978 (K5 Abnahme).

## K1 — Inventar + Probe-Skript + Baseline (#16974)

### GLB/Rezept-Inventar (gemergte Rezepte × Schmiede-Jobs, Scan `~/games/.evidence/m11-render3d-props-gltf-bind/k1-inventory.json`)

| Rezept (`/v2/props/<name>.glb`) | Job (.assetforge/done) | Tris | §7.2-Budget | art-director | Bindung |
|---|---|---|---|---|---|
| moor-baum-totholz | 20261128-225442-…-1779 | 2799 | ≤ 3000 (Baum) OK | 4/5 PASS (v2) | Extra (Baum) |
| moor-laternenpfahl | 20261128-223354-…-55c9 | 1499 | ≤ 1500 OK | 4/5 PASS | Extra (Laternenpfahl) |
| ruinen-grab | 20261128-223354-…-2982 | 1500 | OK | 4/5 PASS | ruin_grave |
| ruinen-torbogen | 20261128-231731-…-dd1a | 1500 | OK | 4/5 PASS | Extra (Tor) |
| moor-mooskiesel | 20261129-012946-…-ff44 | 1500 | OK | 2/5 FAIL (R3) | moor_stone |
| moor-leuchtpilz | 20261129-012946-…-c80f | 1500 | OK | 2/5 FAIL (R3) | moor_mushroom |
| moor-mooskissen | 20261128-235430-…-da44 | 1500 | OK | 4/5 PASS | moor_bush |
| ruinen-set-steine | 20261128-231731-…-1261 | 967294 | §7.2 gesprengt | (Set) | **keine Bindung** → Fallback |

Nicht gebunden (fehlende Einzel-GLBs): `ruin_wall` (kein Einzel-GLB im Budget —
ruinen-mauer-fragment ist **nicht** in main gemergt, wird nicht konsumiert),
`ruin_fence` (kein GLB). Beide laufen über den Low-Poly-Fallback.
Produziert, aber art-director-FAIL und ohne Worldgen-Typ: moor-findling,
ruinen-obelisk, moor-knochen, moor-schilf, moor-torfhuegel, moor-wurzel,
moor-totholzast, moor-steinhaufen (Quelle: docs/lanes/m11-props-moor-recover.md
K4). moor-set-deko: nie produziert (Worker-FAILED).

Abgleich mit den Worldgen-Requisiten-Typen (assets/world/moor-set.ts,
ruins-set.ts — nur gelesen): moor_stone → moor-mooskiesel, moor_mushroom →
moor-leuchtpilz, moor_bush → moor-mooskissen, ruin_grave → ruinen-grab,
ruin_wall/ruin_fence → Fallback (kein Einzel-GLB).

### Probe-Skript + Baseline

`scripts/m11-render3d-props-probe.mjs` (NEU, Muster m11-proto-sight-shots +
m11-render3d-details-probe): vite dev + Route-Interception der GLBs aus
`.assetforge/done`, Kameras game/overview/closeup, JSON mit Renderer-String,
propsReady, renderer.info (Draw-Calls/Dreiecke) je Kamera.

**Baseline (`props-before.json`/`-shots`, 03:1xZ):**
- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — iGPU, gültig.
- Props: 39 Ring-Instanzen (alter Mechanismus: baum 14, laterne 10, grab 12, tor 3) an
  hashR-Ring-Positionen — NICHT an Worldgen-Positionen; Worldgen-Typen fehlen komplett.
- renderer.info je Kamera: 19 Draw-Calls / 164 840 Dreiecke.
- 0 JS-Fehler, pass=true.

## K2 — Bindung (#16975)

**Umsetzung (Commit nach diesem Abschnitt):**
- `src/render3d/propsGltf.ts`: `PropFieldGltf` platziert echte Rezept-GLBs an den
  deterministischen Worldgen-Prop-Positionen: `placeProps(FIELD, 1234, MOOR_SET/RUINS_SET)`
  (src/worldgen/props.ts, nur konsumiert; Seed = Welt-Seed 1234 → gleicher Seed ⇒ gleiche Props).
  Rezept→GLB-Auflösung je TypeId über `PROP_GLB_BINDINGS`: moor_stone → moor-mooskiesel,
  moor_mushroom → moor-leuchtpilz, moor_bush → moor-mooskissen, ruin_grave → ruinen-grab.
  GLB wird auf `heightM` des Worldgen-Rezepts normiert (SSOT assets/world/*-set.ts),
  Instanz-Scale/Drehung aus der Platzierung (rotDeg, scaleJitter).
- `src/render3d/props.ts`: `fallbackPropFor(typeId)` — Low-Poly-Ersatz-Geometrien für alle
  6 Worldgen-TypeIds (dauerhaft für ruin_wall/ruin_fence, als Ladung-Fallback für die
  gebundenen Typen). `PropField` (Legacy-Feld, 150 Klötze) unverändert.
- Extras außerhalb der Worldgen-Sets (kein TypeId-Anker): moor-baum-totholz (14×, Schatten)
  + moor-laternenpfahl (10×, Schatten) an deterministischen hashR-Ring-Positionen (wie
  m11-proto-sight). ruinen-torbogen bleibt ungebunden (keine Worldgen-Kategorie + Draw-Call-
  Budget, s. K3) — offener Punkt.
- `main.ts` unberührt (API `new PropFieldGltf(anchor.x, anchor.z)` + `propsReady` unverändert).

**Messung (`props-after.json`, iGPU `Mesa Intel(R) Graphics (RPL-S)`):**
- Echte GLB-Instanzen im Feld: **51** (27 Worldgen-gebunden: mooskissen 6, leuchtpilz 9,
  mooskiesel 5, grab 7 — + 24 Extras Baum/Laterne); Fallback-Instanzen: **78**
  (ruin_fence 63, ruin_wall 15); Fallback-Anteil an Worldgen-Positionen: 78/383 ≈ 20 %
  (dazu Budget-Überlauf: 278 Positionen ohne Prop, statische Dichte-Cap, s. K3).
- Draw-Calls 22 (Baseline 19, Tor ≤ 23,75 ✓), Dreiecke 181 796 (Baseline 164 840,
  Tor ≤ 206 060 ✓, +10,3 %). 0 JS-Fehler.

## K3 — Robustheit (#16976)

- **Kein Doppel-Laden:** statischer GLB-Cache je Rezeptname (`glbCache`), Concurrent-Aufrufe
  teilen dasselbe Promise; fehlgeschlagene Ladungen werden aus dem Cache entfernt (Neuversuch möglich).
- **Fehlgeschlagene GLBs → Fallback + Status-Flag:** `status.failed[]` nennt Rezept+Ursache,
  die Positionen laufen synchron auf `fallbackPropFor` — Requisiten verschwinden nie (v1-Lektion).
  Fehlt die Route komplett, laden alle gebundenen Typen auf den Fallback (`propsReady` zeigt
  failed + fallback, kein JS-Fehler; Probe-Beleg ohne Route unten).
- **Poly-Budget §7.2/§10:** gebundene GLB-Instanzen über geteiltes Chunk-Budget
  `PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK = 5000` gedeckelt (reale GLB-Tris, nicht Rezept-Sollwerte);
  Auswahl deterministisch — Kandidaten je Chunk nach Distanz zur Chunk-Mitte, danach totale
  Ordnung (typeId, x, y, scale, rotDeg). Überlauf-Positionen entfallen statisch (278 von 383;
  kein Laufzeit-LOD → kein Flackern).
  **Dreiecke je sichtbarem Chunk (Feld 3×3 = 9 Chunks, alle frustumCulled=false):**
  gesamt 181 796 / 9 ≈ 20 199 je Chunk; davon Requisiten 96 872 / 9 ≈ 10 764
  (Extras 6 020 + gebundene GLBs 4 500 + Fallback 244). Der §7.2-SSOT-Cap (10 000 je Chunk,
  Platzierungsseite, Rezept-Sollwerte) wird um ~8 % überschritten — Ursache sind die
  Proto-Extras (Baum 2799 Tris × 14). Offener Punkt: Extras-Dichte oder Decimate
  entscheidet die Port-Lane.
- **Draw-Call-Budget:** 22 Calls (Tor ≤ 23). Schatten: nur Extras werfen Schatten (2 Caster);
  gebundene GLBs ≤ 1,1 m und Fallback casten bewusst nicht (Schatten-Pass-Draws zählen in
  renderer.info — WebGLShadowMap → renderBufferDirect). §7.2-Abweichung dokumentiert,
  Qualitätsstufe "hoch" (Port-Lane) kann zuschalten.
- **Probe-Beleg ohne GLB-Route** (`~/games/.evidence/m11-render3d-props-gltf-bind/k3-no-route.json`,
  alle `/v2/props/*.glb` → 404): loaded [], failed = alle 6 Rezepte (HTTP 404), fallback =
  ruin_fence + ruin_wall + alle gebundenen Positionen → **105 Fallback-Instanzen**,
  glbInstances 0, **0 JS-Fehler**, propsReady meldet sauber. Feld bleibt mit Requisiten
  belegt (v1-Lektion erfüllt).

## K4 — Test (#16977)

`tests/render3d-props-bind.test.ts` (Canvas-Stub statt DOM, Muster
render3d-details-filter), 8 Tests:
- Rezept→GLB-Auflösung: 4 Bindings (moor_stone→mooskiesel, moor_mushroom→leuchtpilz,
  moor_bush→mooskissen, ruin_grave→grab), Tris-Pin 1500 (K1-Inventar), ruin_wall/fence
  + unbekannt → Fallback.
- Budget-Konstanten eingefroren: PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK = 5000,
  PROP_WORLDGEN_SEED = 1234 (= Welt-Seed).
- Geteiltes Chunk-Budget: 6 Kandidaten à 1500 im Chunk, Budget 5000 → 3 gewählt/3 skip;
  nahe Chunk-Mitte gewinnt; Budget gilt je Chunk; Ergebnis total geordnet.
- Determinismus: placeProps über generateChunks(3×3, 1234) × MOOR/RUINS — zwei Läufe
  byte-identisch (>300 Instanzen, Ist 383).
- Fallback: alle 6 TypeIds haben Fallback-Geometrie; 404 auf allen GLBs → PropFieldGltf
  meldet failed=6, glbInstances=0, 105 Fallback-Instanzen, Gruppe belegt, kein Wurf.

Ergebnis: 8/8 grün · tsc rc=0 · Full-Suite 286 Dateien / 3085 Tests grün (ein
Last-Flakiness-Fail von sim-parity-guard im ersten Suite-Lauf unter parallelen
Lanes, einzeln und im zweiten Lauf grün — nicht lane-bedingt, src/sim unberührt) ·
build rc=0 (498 ms).

## K5 — Abnahme (#16978)

**Tore (messbar):**
- Draw-Calls: 22 (Baseline 19; Tor ≤ 19×1,25 = 23,75) → **PASS**
- Dreiecke: 181 796 (Baseline 164 840; Tor ≤ 206 060) → **PASS** (+10,3 %)
- Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — iGPU,
  kein SwiftShader → **gültig** (props-after.json)
- 0 JS-Fehler in before- und after-Lauf → **PASS**
- art-director: siehe unten
- Tests grün (3085) · tsc rc=0 · build rc=0 (K4)

**Belege:**
- Evidence: `~/games/.evidence/m11-render3d-props-gltf-bind/` — k1-inventory.json,
  props-before.json/-shots, props-after.json/-shots, k3-no-route.json.
- Abnahme-Shots (git): `shots/abnahme/m11-props-gltf-bind-{before,after}-{fern,game,nah}*.png`.

**Bilanz:**
- Echte GLB-Props im Feld: **51** (27 Worldgen-gebunden + 24 Extras Baum/Laterne) statt
  39 Ring-Props vorher; gebundene Rezepte: moor-mooskiesel, moor-leuchtpilz, moor-mooskissen,
  ruinen-grab.
- Fallback-Anteil: 78/383 Worldgen-Positionen ≈ **20 %** (ruin_fence 63, ruin_wall 15 —
  kein Einzel-GLB im Budget); 278 Positionen entfallen per Dreiecksbudget (statische Cap).
- art-director-Note: **Runde 2 PASS 4/5** (Urteil 03:5xZ, Re-Abnahme nach R1 FAIL 3/5).
  Kriterien: Bindung GLBs lesbar 4/5 (Kissen + Kiesel groß im Bild, 3D-modelliert +
  texturiert; Grab/Pilz sauber), Z-Fighting/Floaten ok (5 Shots geprüft), Verteilung
  natürlich (Hinweis: Spielkamera-Nahfeld prop-arm, nicht blockierend), Fern-Silhouetten
  4,5/5, keine Regression. Muss-Befunde: keine.
  **Nachbessern (nicht blockierend, spätere Karte):** (a) ~2–3 Prop-Gruppen im
  Spielkamera-Sichtradius (placeProps-Dichte ums Anchor), (b) Laterne-Warmton am Boden
  sichtbar machen (Bodenshader-Tint im Laterne-Radius — lights.ts ist fremd beansprucht),
  (c) Leuchtpilz-Emissive (post.ts/Emissive-Channel offenkundig noch offen).
  R1-Befund (ferne Props im Mondlicht dunkel) = Szenen-Mood, nicht Materialfehler;
  Lesbarkeits-Beleg über laternebeleuchtete Nah-Shots.

**Offene Punkte / Bedarfe:**
- ruinen-torbogen (4/5 PASS-GLB) ungebunden: keine Worldgen-Kategorie + Draw-Call-Budget —
  Bedarf: Worldgen-Typ „Tor/Tor­bogen" oder Platzierungs-Kategorie in prop-set.ts.
- 5 der 7 gebundenen GLBs haben art-director-FAIL-Noten aus der Schmiede-Lane
  (mooskiesel 2/5, leuchtpilz 2/5 — m11-props-moor-recover K4); sie sind hier NUR konsumiert.
  Optische Nachbesserung = Asset-Schmiede-Bedarf (bereits in requests.md gemeldet).
- Schatten: gebundene GLBs (≤ 1,1 m) und Fallback casten bewusst nicht (Draw-Call-Tor);
  Qualitätsstufe „hoch" (Port-Lane) kann sie zuschalten.
- Requisiten-Tris je Chunk 10 764 — ~8 % über dem §7.2-SSOT-Cap, Ursache Extras-Baum
  (2799 Tris × 14); Decimate/Extras-Dichte entscheidet die Port-Lane.

