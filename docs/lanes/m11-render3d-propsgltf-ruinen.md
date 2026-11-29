# Lane m11-render3d-propsgltf-ruinen — Ruinen-GLBs im 3D-Proto (propsGltf.ts)

Ziel: Die gemergten Ruinen-Rezepte (`assets/recipes/props/ruinen-*.json`) im 3D-Proto
sichtbar machen — Prop-Bindungen in `src/render3d/propsGltf.ts` um das Ruinen-Set
erweitern (KONSUMIERT die Rezepte, ändert sie nicht — Rezept-Dateien sind nicht im Claim).

## K1 — Bestandsaufnahme Ruinen-GLBs (#18192)

Scan `.assetforge/done` (`$HOME/games/.assetforge/done`) + Tris-Messung per GLB-JSON-Accessors
(Skript `~/tmp/m11-render3d-propsgltf-ruinen/tris.mjs`, Mess-Skript, kein Deliverable).

| Rezept | Forge-Job (neuester) | Tris | art-director | Bindung |
|---|---|---|---|---|
| ruinen-grab | 20261128-223354-…-2982 | 1500 | 4/5 PASS (k1-inventory) | bereits gebunden: `ruin_grave` |
| ruinen-torbogen | 20261128-231731-…-dd1a | 1500 | 4/5 PASS (k1-inventory) | **NEU als Extra** (kein Worldgen-Typ) |
| ruinen-obelisk | 20261129-033630-…-2bc4 | **1238** | **4.5 PASS** (m11-props-obelisk-reforge K1: `clean`, Tilt 33.3° korrigiert) | **NEU als Extra** (kein Worldgen-Typ) |
| ruinen-mauer-fragment | 20261129-022225-…-c7e7 | **1453** | clean (result.json, siehe obelisk-reforge K1) | **NEU: `ruin_wall`** |
| ruinen-set-steine | 20261128-231731-…-1261 | 967 294 | (Set) | **keine Bindung** — §7.2-Budget gesprengt → bleibt Fallback |

`ruin_fence`: kein Einzel-GLB im Bestand → bleibt Low-Poly-Fallback (kein Bedarf-Melden,
Fallback ist dokumentiertes Verhalten).

**Keine fehlenden GLBs** → kein Eintrag in `~/games/.dispatch/requests.md` nötig; Lane
arbeitet K2–K4 mit Bindung + Extras, Abnahmeziel „≥ 3 Ruinen-GLB-Typen sichtbar“ ist
über grab (Worldgen) + mauer-fragment (Worldgen) + obelisk/torbogen (Extras) erreichbar.

## K2 — Ruinen-Bindungen an Worldgen-Positionen (#18193)

- `PROP_GLB_BINDINGS` + `ruin_wall: { recipe: "ruinen-mauer-fragment", tris: 1453 }` —
  die Ruinen-Mauer steht jetzt an den deterministischen Worldgen-Positionen (Seed 1234).
- `EXTRAS` + `ruinen-obelisk` (h 3.2 m, 3×, seed 903) und `ruinen-torbogen` (h 2.6 m, 2×,
  seed 904): beides Ruinen-Singles ohne Worldgen-Kategorie — deterministische
  Ring-Positionen wie Baum/Laternenpfahl (hashR), kleine Stückzahlen fürs §7.2-Budget
  (K4-Messung).
- `tests/render3d-props-bind.test.ts` (Pin aktualisiert; Datei nicht fremd beansprucht,
  Begründung siehe K1): Bindungs-Map mit ruin_wall (1453 Tris), ruin_fence bleibt Fallback.
  Verhaltensänderung dokumentiert: ruin_wall ist jetzt über die Budget-Auswahl gecappt
  (vorher ungedeckelter Low-Poly-Fallback) — bei fehlgeschlagener Ladung nur die
  auserwählten Positionen auf Fallback, daher `fallbackInstances` 90 statt >100.
- `npx tsc --noEmit` grün; `npx vitest run tests/render3d-props-bind.test.ts` 8/8 grün.

## K3 — Variation rot/scale deterministisch (#18194)

Neu: `tests/render3d-ruinen-props.test.ts` (4 Tests, grün):
1. Jitter innerhalb der Set-Platzierung (scaleJitter/rotJitterDeg je Ruinen-Typ).
2. Variation über das Set belegt (≥ 4 verschiedene Rotationen/Scales). **Befund:**
   rotDeg/scale sind in `worldgen/props.ts` an die Gitterzelle gebunden — gleiche
   Zellkoordinate über Chunks ⇒ gleicher Wert (z. B. ruin_wall: 15 Instanzen aus
   2 überlebenden Zellen, Rot-Spread ~21°). Deterministisch gewollt; eine Änderung
   (z. B. Chunk-Koordinate in den Hash) wäre ein Eingriff in fremde Datei → nur notiert.
3. Gleicher Seed (1234) ⇒ byteidentische Ruinen-Instanzen.
4. Instanz-Matrizen tragen den Jitter: Position/Rotation/Scale der Fallback-Meshes
   == placeProps (Float32-Rundung über Toleranzen abgedeckt).

`npm test`: 3309/3310 grün; 3 Flakes unter 20-Kernen-Parallel-Last in fremden Dateien
(render3d-fx-layer heap, separation-crowd Timing, sim-parity-guard) — alle 3 einzeln
gelaufen: 33/33 grün. fx-layer-heap ist eigene Lane (m11-render3d-fx-layer-heap-flake).

## K4 — Dreiecksbudget + Tests (#18195)

- `tests/render3d-ruinen-props.test.ts` +2 Tests (6/6 grün):
  1. Gemessene Tris verankert: `ruin_grave` 1500, `ruin_wall`/mauer-fragment **1453**
     (K1-Messung per GLB-Accessors), `ruin_fence` ungebunden.
  2. Reale Moor+Ruinen-Kandidaten (placeProps, Seed 1234) durch
     `selectInstancesWithinBudget`: Σ Tris je Chunk ≤ 5000 (geteilt über Typen),
     Überslauf > 0 (statische Dichte-Cap), `ruin_wall` und `ruin_grave` kommen durch.
- `npm run build` grün (666 ms). Budget-Beleg: geteiltes Chunk-Budget respektiert
  die neue 1453-Tris-Bindung; Extras (obelisk 3×1238 + torbogen 2×1500 = ~6.7k Tris
  über das Feld) liegen außerhalb des Chunk-Budgets wie Baum/Laternenpfahl —
  Szene-Gesamtzahl misst K5 (Gate ≤ 206 060 Tris, Stand props-after: 181 796).

## K5 — Probe + Shots + art-director (#18196)

- `scripts/m11-render3d-ruinen-probe.mjs` (NEU, Muster m11-render3d-props-probe):
  vite dev + Route-Interception der GLBs aus `.assetforge/done` (inkl. mauer-fragment
  c7e7 + obelisk 2bc4), Kamera game/fern/nah + Nahaufnahmen an den Sample-Positionen
  der Ruinen-Rezepte. PASS-Kriterien im Skript: Renderer gültig (kein SwiftShader),
  ≥ 3 Ruinen-GLB-Typen geladen, Tris ≤ 206 060, keine Ladefehler/JS-Fehler.
- **Ergebnis (ruinen-after.json in `~/games/.evidence/m11-render3d-propsgltf-ruinen/`):**
  - Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — iGPU, gültig.
  - **4/4 Ruinen-GLB-Typen geladen**: ruinen-grab 7×, ruinen-mauer-fragment 1×,
    ruinen-obelisk 3×, ruinen-torbogen 2× → Abnahme „≥ 3 Ruinen-Typen sichtbar“ erfüllt.
  - Dreiecke: **195 819 ≤ 206 060 Gate** (26 Draw-Calls) — Budget gehalten.
  - 0 JS-Fehler, 0 GLB-Ladefehler; budgetSkipped 293 (statische Dichte-Cap).
  - Belege: `ruinen-after-*.png` (game/fern 960x540, nah + 4 Rezept-Nahaufnahmen).
- Befund (nur notiert, keine Karte): ruinen-mauer-fragment wird an nur 1 Position
  durch das geteilte Chunk-Budget gewählt (1453 Tris konkurrieren mit 3× 1500er
  Moors) — deterministisch, dokumentiert; mehr Mauern würden Budget-Erhöhung
  (fremde Karte, K3-Tor „≤ Baseline + 25 %“) brauchen.
- art-director-Abnahme: R1 FAIL 2,5/5 (siehe unten); **Versuch 2 (R3/R4, 2026-11-29):**
  Zwei der vier Befunde waren im eigenen Claim fixbar — neue Diagnose:
  - **Befund 3 (Obelisk beschnitten):** Ursache NICHT fehlende Kamera-API, sondern der
    weiterlaufende `closeup`-Cam (dist 7.5, fov 25 → ~3,3 m Bildhöhe am Ziel — der
    3,2-m-Obelisk passt dort nie). R3: Nah-Shots je Objektgröße (game-Cam für
    obelisk/torbogen), R4: EINE Kamera (game, dist 14 → ~6,2 m) für alle vier
    Nah-Shots + zentrierende Offsets. Obelisk-Spitze + Basis voll im Bild
    (`shots/abnahme/m11-render3d-propsgltf-ruinen-ruinen-r4-ruinen-obelisk-960x540.png`).
  - **Befund 1 (Beleuchtungs-Bruch):** Stimmung (Fog/Biome) wird an der
    Spielerpose gewichtet (`main.ts` lights.setBiome, K2 m11-world-biome) — kein
    Pipeline-Bug. Die R1-Nah-Cams standen auf Sample-Instanzen in einer ANDEREN
    Biome-Zone als der Anchor. Fix: `propsGltf.ts` Status nennt jetzt alle
    Instanz-Positionen je Rezept (`instances`, max. 24), das Probe-Skript wählt
    die Instanz nahe dem Anchor → game/nah/grab/obelisk/torbogen zeigen dieselbe
    Zone; der Mauer-Fragment-Shot steht als EINZIGE Budget-Instanz an einer
    hell/dunkel-Zonengrenze (gleicher Mechanismus wie Overview — AD R2: entkräftet
    den Bug-Verdacht zusätzlich, Formulierung hier bewusst präzise). Die
    `overview`-Cam bleibt eine feste Welt-Position
    (dunkle Zone ~90 m entfernt) — das ist Produktverhalten, kein Bug; request
    Z.506 (1) insoweit zurückgenommen.
  - **Befund 2 (Grab-Albedo orange/terrakotta):** bleibt Schmiede-Bedarf
    (requests.md Z.506 (3)) — im GLB gebacken, hier nicht fixbar.
  - **Befund 4 (Zaun-Fallback dunkle Balken/Boxen):** bleibt props.ts-Bedarf
    (requests.md Z.506 Nebensatz) — in r4-Shots sichtbar (dunkle Boxen/Balken).
  - Belege R4: `~/games/.evidence/m11-render3d-propsgltf-ruinen/ruinen-r4*.png|json`
    (Renderer RPL-S iGPU, 4/4 Typen, 195 819 Tris ≤ 206 060 Gate, 0 JS-Fehler).

### art-director-Urteil (R1): FAIL — Note 2,5/5 (Ziel ≥ 4/5 nicht erreicht)

Volltext im Abschlussbericht des Kontrolleurs (Sitzung ses_dd9e10988ffePkx0jQADxaC0Y7).
Technik-Seite sauber (Renderer gültig, 4 Typen, Tris im Gate). Bild-Befunde:

1. **Kamera-/positionsabhängiger Beleuchtungs-Bruch (systemisch, HAUTPROBLEM):**
   `fern`/Mauer-Shot zeigen Moor-Nacht, `game`/`grab`/`obelisk` zeigen hellgrüne
   Tageswiese — gleicher Frame, gleicher Renderer. AD-Diagnose: Bug in der
   Fog/Exposure/Env-Licht-Pipeline der Nah-Cams. **Fix liegt in FREMDEN Claims**
   (`src/render3d/main.ts`/sight = m11-render3d-scene-abnahme) → Bedarf gemeldet.
2. **Grabstein-Albedo** (satt orange/terrakotta) bricht die Ruinen-Stein-Palette —
   Albedo ist im Schmiede-GLB gebacken → Bedarf an Schmiede-Lane gemeldet.
3. **Obelisk-Shot** beweist die Form nicht (Spitze beschnitten). Probe-Offsets
   2× korrigiert (R1: [2.6,2.0] → Objekt out-of-frame; R2: [1.8,1.2] = 2×
   bewährter Strahl → weiterhin beschnitten). **2-Edit-Limit am Probe-Skript
   erreicht** (Argus 27.11.): Ursache ist, dass `sight.setPose()` nur Position
   setzt — Kein Blickwinkel-/Distanz-Kontrolle über die Beleg-API. Bedarf
   „Kamera-API für Beleg-Shots (yaw/pitch oder lookAt)“ gemeldet.
4. **Zaun-Fallback unlesbar** (dunkle Schrägbalken) + Hintergrund-Props als
   dunkle Boxen — `fallbackPropFor`/props.ts = fremder Claim → Bedarf gemeldet.

### art-director-Urteil (R2, Versuch 2): PASS — 4/5 (Lane-Scope)

Kontrolleur art-director, Re-Abnahme gegen die R4-Shots. Je Shot: grab 3,5
(Albedo fremd), obelisk 4 (Befund 3 behoben: Spitze + Sockel vollständig,
„die game-Cam mit dist 14 war die richtige Diagnose“), mauer-fragment 3
(Prop gut, Umgebung = Zonengrenze + Fallback-Kisten, fremd), torbogen 3,5
(Prop 4,5, Umgebung fremd), game 3,5, fern 4 (kohärente Moor-Nacht-Zone).

- Frage 1 (Obelisk behoben?): **JA** — Beleg obelisk-r4-Shot.
- Frage 2 (Biome-Erklärung): **JA, Pipeline-Bug-Vorwurf entkräftet** — der
  Mechanismus (Stimmung an Spielerpose) erklärt ALLE Beobachtungen inkl.
  Mauer-Shot an der Zonengrenze.
- Frage 3 (fremde Mängel): zählen **nicht gegen die Lane-Note**, werden aber
  als Blocker fürs Meilenstein-Gate weitergereicht: Grab-Albedo Terrakotta →
  Stein-Grau (Schmiede-GLB) + Fallback-Props schwarze Balken/Kisten
  (src/render3d/props.ts, zusätzlich Totholz-/Vierbein-Silhouetten prüfen).
  PASS ≠ „Spiel auslieferungsreif“.
- muss neu (Lane): nichts. nachbessern (Lane): Doku-Präzisierung Mauer-Shot
  → erledigt (oben). Beide fremden Punkte stehen in requests.md (Z.506 + Update).

## Lane-Abschluss

Alle 5 Karten (#18192–#18196) done. Abnahme: 4/4 Ruinen-GLB-Typen sichtbar
(≥ 3 gefordert), Dreiecksbudget 195 819 ≤ 206 060, Tests grün (Suite 3311/3312,
1 bekannter fremder Flake sim-parity-guard, einzeln grün), art-director 4/5 PASS.
Offene fremde Punkte → requests.md. `.lane-done` gesetzt.





