# Lane m11-render3d-kartenrand-kulisse

Stand: 2026-11-29 (Abschluss nach Supervisor-Budget). Auftrag: Dom 2026-11-29 17:05Z (P0) —
„da wo die Karte aufhört muss auch eine Wand sein oder Klippe oder Unüberwindbares … aktuell
läuft der Testheld auch out of bounds." Karten #22065–#22068 (reservierter Block).

## K1 — Ursache belegt (#22065, done)

**Befund:** Das Render-Weltfeld deckte nur **96 m (3×3 Chunks)** der **128-m-Sim-Fläche** ab
(`WORLD_SIZE` 4096 px ÷ `PX_PER_METER` 32 = 128 m; alt: `FIELD_CHUNKS = 3`). **Offset Sim↔Render
= 0** (beide ab Ursprung), Abdeckung **75 %**. Die Sim klemmt Figuren auf
[10 px; 4086 px] = [0,3125; 127,6875] m — alles ab 96 m stand optisch hinter der Feldkante im
Leeren (Hintergrundfarbe). Messung: `~/games/.evidence/m11-render3d-kartenrand-kulisse/vorher/probe.json`
(Feld-Probe: `fieldProbe(120,48)` liefert geklemmte Kantenwerte — der JS-Zugriff kann das Loch
nicht sehen, nur die Kamera).

**Vorher-Belege** (`~/games/.evidence/m11-render3d-kartenrand-kulisse/vorher/`, iGPU
„Mesa Intel(R) Graphics (RPL-S)", 1280×720, sim=bind):
- `vorher-overview.png` — Übersicht mit sichtbarer Quadrat-Kante + flachem Grau/Leer dahinter (Doms Befund 1:1).
- `vorher-game.png` — Spiel-Kamera (Normalfall).
- Hero-OOB-Probe (12 s, Sim-Bot): max. Chebyshev-Abstand zur Kartenmitte 14,7 m (78,7/68,8 m) —
  der Bot war in der Stichprobe noch im 96-m-Feld; das OOB-Risiko ist konstruktiv (Feld zu klein),
  nicht nur empirisch.

## K2 — Barriere sichtbar + Kulisse (#22066, review)

Umsetzung in `src/render3d/worldfield.ts` (ein Mesh im Terrain-Material → +1 Draw-Call, ~2,8 k Tris):
- **Feld 96 → 128 m** (`FIELD_CHUNKS = SIM_SIZE_M / CHUNK_SIZE = 4`); bestehende 9 Chunks bleiben
  bitgleich (Chunks sind (cx,cy,seed)-deterministisch).
- **N/E/W: Felsmauer**, Innenkante exakt auf der Kartengrenze (128 m), blockig gezackte Krone
  **3,2–5,5 m** (2-m-Segmente, `hashR`-deterministisch), Krone 2,6 m nach außen, Außenseite bis
  unter den Außenboden. Ecken durch übergreifende Kronen geschlossen.
- **S: Felsklippe** (Dom-Option „Klippe/tiefes Moorwasser"): Steilface an z=0, dunkel getönt
  (0,42–0,58), Abbruch auf den Außenboden (−6,5 m). **Grund:** die Spiel-Kamera steht immer
  SÜDLICH des Helden (dist 25, tilt 50°) — eine aufgehende Südwand würde den Helden am Südrand
  verdecken (Blickstrahl kreuzt z=0 bei y≈0,95 m < Kronenhöhe); die Klippe verdeckt nie.
- **Jenseits (4 Seiten): dunkle Totwald-Silhouette** 7–12 m (Moos/Wurzeln-Splat, Tint 0,38–0,52)
  hinter 5 m Saum + **Außenboden ±600 m** — Distanznebel (`dist/200`) ist ab 200 m voll, das
  Ende des Außenbodens liegt also immer im Nebel: **nie Leere/Hintergrundfarbe**.
- **Shader-Fix (Flachen-UV):** Vertikalflächen bekamen degenerierte xz-UVs (Streifen/Slabs).
  `TERRAIN_FRAG` wählt jetzt UV flachenabhängig (Boden n.y>0,5: `xz` unverändert → Feld
  bitgleich; Wände: Seiten-UVs). Nebeneffekt: Klippen-Zellen im Feld verlieren denselben
  Streifen-Artefakt.
- **Übersicht-Kamera** (main.ts, minimaler Fremdgriff — CAM_SETUP liegt in main.ts, Feldgröße
  hat sie ungültig gemacht): `eye [117.8, 138.6, 123.2]`, `target [64,0,64]`, fov 42. Altes
  Framing (dist 148,6, fov 26) fasste ~69 m projizierte Tiefe; das 128-m-Quadrat braucht ~111 m.
  160 m/60°/fov 42 fassen ~123 m und bleiben in der Nebel-Lage der alten Übersicht (196 m wäre
  bei fog≈1,0 komplett gewaschen gewesen). `tests/render3d-billboard-fern.test.ts` bleibt grün
  (pinnt die Faktor-Funktion mit Literalen, nicht die Kamera).

**Nachher-Belege** (`~/games/.evidence/m11-render3d-kartenrand-kulisse/nachher/` + Abnahme-Kopien
in `shots/abnahme/m11-kartenrand-*.png`):
- `nachher-overview.png` — geschlossene Karte, außen durchgehend dunkle Kulisse/Nebel, keine
  flache Leere.
- `nachher-kante-{nord,ost,sued,west}.png` — Spiel-Kamera je Kante: Felswand/Klippe im Bild,
  Held direkt davor (mock=1, `setPose` wirkt nur auf die Mock-Debug-Quelle).
- `nachher-game.png`, `probe.json` (iGPU-Renderer-String, Void-Messung, Hero-Probe).

## K3 — Verdrahtung + Tests (#22067, review)

`tests/render3d-kartenrand.test.ts` (6 Tests, grün):
- Feld = 128 m = `WORLD_SIZE/PX_PER_METER`, Offset 0.
- **Barriere-Kante auf der Sim-Grenze:** `BARRIER_REACH_GAP_M = BARRIER_FACE_M −
  (WORLD_SIZE−WORLD_MARGIN_PX)/32 = 0,3125 m = WORLD_MARGIN_PX` — der Held kann die Barriere nie
  erreichen/überlappen (Sim-Clamp unverändert, v1-Parität).
- Kronenband 3,2–5,5 m über die volle Kante, gezackt, deterministisch; Totwald 7–12 m lückenlos
  hinter der Krone; Außenboden ≥ 200 m (voller Distanznebel) und ≥ NEAR_FOG_FAR_M.
- Kern-Regressionen grün (boden-licht, worldgen-bind, zielszene, moor-nahband incl. Fern-Pfad-
  Guard, matschpfad, worldfield-water; `npx tsc --noEmit` grün; `npm run build` grün).

**Offen (nicht mehr gebaut, Supervisor-Budget):**
1. Chunk-Paritäts-Test (9 alte Chunks bitgleich) ist im Test-Docstring zugesagt, aber NICHT
   implementiert — Nachzieher-Karte empfohlen (reiner Vergleich `generateChunks(0,0,4,4)` vs
   `(0,0,3,3)` je Chunk).
2. art-director-Abnahme (K4c) gegen ZIELBILD + Dom-Latte 21:50Z lief nicht mehr — Shots liegen in
   `shots/abnahme/`, Bewertung steht aus. Sichtbefund Lane (nicht als Ersatz für die AD): Barriere
   liest sich als unüberwindbare Felswand/Klippe mit Totwald-Kulisse; Übersicht geschlossen.

## K4 — Abnahme (#22068, review)

- (a) Übersicht: `shots/abnahme/m11-kartenrand-overview.png` — geschlossen, außen Kulisse/Nebel.
- (b) Kanten 4 Richtungen: `shots/abnahme/m11-kartenrand-kante-*.png` — Barriere je im Bild.
- (c) art-director ≥ 4: **OFFEN** (siehe K3-Offen 2).
- (d) iGPU vorher+nachher: beide Läufe „ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES
  3.2)" — kein SwiftShader (probe.json je Phase). Kein flock (keine FPS-Messung).
- Void-Metric `voidPct` (flache 8×8-Blöcke im 12-%-Randband): liefert 100 % in BEIDEN Phasen —
  der Distanznebel glättet auch fernes Terrain, das Metric kann Void nicht isolieren. Es ist nur
  eine supporting number; die 0-px-Leere-Abnahme ist Sichtprüfung + Geometrie-Test (Außenboden/
  Totwald-Band schließt den Horizont geometrisch).

## Nebenfunde (nicht meine Dateien — an Verantwortliche melden)

- **Vorheriger Shader-Fehler in `src/render3d/lights.ts`** (props-matband-Patch,
  `lfFireflyOrigMain`: `vWorld` undeclared → Fragment-Shader kompiliert nicht) — **auf main
  vorhanden, vor dieser Lane** (Beleg: probe.json-`errors` in VORHER, Commit e050369e-Stand).
  Betrifft Firefly-/Lantern-Materialien; Lanes lights/props sollten das fixen.
- `mockSim`-Feldanker und Sim-Bot starteten vorher an unterschiedlichen Zentren (48 vs 64 m) —
  mit Feld 128 m ist beides 64/64 (Seitenfix der K1-Ursache).
- Pfad-Korridore (`pathCorridors`) hängen am Feldmaß: Zentrum wandert 48→64 m (Kartenmitte = Sim-
  Mitte). matschpfad-Tests pinnen ihr eigenes 96 und bleiben grün; die akzeptierte Pfad-Lage im
  inneren Feld verschiebt sich damit konstruktiv (dokumentiert, kein Regressions-Gate verletzt).

## Merge (2026-11-29, Merge-Job)

- **Merge 956ba54b** auf main nach Rebase (Rebase-Konflikt nur board.json — main behalten,
  Lane-Karten #22065-#22068 als #22458-#22461 neu angelegt, danach done; AD-Abnahme als #22485 backlog).
- **Kontroll-Shots:** shots/merge-m11-render3d-kartenrand-kulisse-check-{960,1280}.png (+ Sidecars) —
  nicht schwarz, Spielfeld voll gerendert; Zusatzbeleg 3D-Entry `render3d/index.html?sim=bind`
  (sim REAL, seed 90210, 1024 enemies, tris 401804). Merge bleibt stehen.
- **Merge-Fix 1 (#22462, 775de21b):** Feld 96→128 m (4×4 Chunks) stapelte die Garantie-Prop-Instanzen
  (ruin_well/ruin_fallen_arch/ruin_stairs) im selben dichten Chunk; die distanzsensitive faire
  GLB-Budget-Auswahl (selectInstancesWithinBudget, 5000 Tris/Chunk) wählte sie nicht mehr → Rezepte
  verschwanden als GLB (7 Test-Fails). Fix in src/worldgen/props.ts (claim-frei): Garantie-Raster
  nach Abstand zur Chunk-Mitte + Rotation über die leichtesten Chunks. Nachher: 11/11 gebundene
  Typen ≥ 1 gewählte Instanz, 15/15 Rezept-Fetches. Offener Bedarf: robuste Hebel liegen in
  selectInstancesWithinBudget (propsGltf.ts, Claim pilz-tris-budget) — siehe requests.md.
- **Merge-Fix 2 (#22463, e4e894cb):** Wind-Phasen-Pin (ambient-life) vergleicht modulo 6.283 —
  f32-Argument-Rundung bei 128-m-Koordinaten kann über den %6.283-Wrap heben (Diff ~2π bei gleicher Phase).
- **Merge-Fix 3 (#22464, 6a926808):** kartenrand-sim T4 Pin fieldOobEventsBeyond96m > 0 → = 0
  (Alt-Pin belegte den 96-m-Missstand, den diese Lane behebt; Renderfeld 128 m = Sim-Clamp 127,69 m).
- Suite nach Merge: 400/400 Dateien, 4192/4192 Tests grün; build grün.
- **Nicht gemergt:** Overview-Kamera-Framing (src/render3d/main.ts, Claim hero-gameentry-bind,
  Patch gesichert ~/tmp/m11-render3d-kartenrand-kulisse/overview-camera-uncommitted.patch, requests.md #42).
- Vorheriger `vWorld`-Shader-Fehler (lights.ts, lfFireflyOrigMain) auf main VOR dieser Lane
  bestätigt (3D-Entry-Shot 29.11.) — bleibt an lights/props-Lanes gemeldet.
