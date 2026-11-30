# Lane m11-render3d-moorkoenig-procanim-bind — Moorkönigin als Prop-GLB (ohne Rig) + proc-Anim an den Boss-Render-Pfad

**Auftrag:** Moorkönigin (moor_queen, B1) nach dem verbindlichen bell_golem-Muster
(Dom 16:35Z zu bell_golem; Präzedenz-Lane m11-render3d-bell-golem-procanim, geliefert +
gemerged) an den Boss-Render-Pfad binden: **Prop OHNE Rig + prozedurale Animation.**
Prop-Assets aus Lane m11-assets-moorkoenig-prop-anim (after-Abhängigkeit, dort geliefert:
Forge-Job 20261130-115630-moor-queen-85e3, Konzept bc29 v1, AD PASS 4,25/5).
**Branch:** `m11-render3d-moorkoenig-procanim-bind` · **Karten:** #25645–#25649
(Reserve-Block #25645–#25664)

**Asset-Quelle / Merge-Hinweis:** Die Asset-Dateien
(`public/v2/enemies/moor-queen/{model.glb,atlas.png,sheet.json}`) liegen committed auf dem
Branch `m11-assets-moorkoenig-prop-anim` (Commit `97c140f1`, Lane abgeschlossen mit
`.lane-done`), sind aber zum Lane-Start noch NICHT in main gemerged. Diese Lane hat sie
**untracked** aus dem Asset-Worktree kopiert (read-only, cp — kein git checkout fremder
Branches), um Probe und Shots fahren zu können, und committet sie NICHT (fremder Claim der
Asset-Lane). **Merge-Reihenfolge: Asset-Lane VOR dieser Lane** — dann enthält main die
Assets, diese Lane nur Bindung/Anim/Probe/Tests/Shots.

**AD-Auflage aus der Asset-Lane (adRestpunkt in sheet.json, Note 4,25/5):** Die türkis-
Leuchtakzente des Konzepts (ZIELBILD REF-boss-moorkoenigin) backen in der GLB-Textur
NICHT (2 Forge-Bakes, 212/277 türkis px von 4,2 M — Bremse nach 2 Anläufen). Der Bind-Job
liefert den türkis GLOW daher **prozedural** in `bosses.ts` (procAkzent, Muster Klöppel
bell_golem, Farbe SSOT 0x59ffe6). Liefert diese Lane ohne Türkis-Glow aus, fällt die
nächste Boss-/Szenen-Abnahme auf K2 durch (AD-Text).

## Karten

- **K1 Bindung (#25645) ✅ — Commit `f4263089`:** `MOOR_QUEEN_PROP_URL` =
  `/v2/enemies/moor-queen/model.glb`, Normierung auf `WORLD_HEIGHT_M.moor_queen` = 2,5 m
  (`MOOR_QUEEN_PROP_HEIGHT_M`), `loadMoorQueenProp()` (generischer bell_golem-Ladepfad:
  Fetch + parseAsync, Mesh-Merge, BasisColor sRGB), `MoorQueenPropLayer` (Boden-Pivot für
  Spawn-Rise, Körper-Mitte-Pivot auf 0,55 h für Schweb-Lesung, Bbox-Min-Robustheit,
  Kontaktschatten 0,55 × h, transparent+opacity für die Spawn-Alpha-Ramp), Fallback
  `moorQueenRenderSource`, Probe-Entry `bootMoorQueenPropProbe` (closeup + game25-Kamera,
  `screenRect` für das Dom-Band). tsc rc=0.
- **K2 proc-Anim (#25646) ✅ — Commit `0af2b772`:** `moorQueenPose(tick)` — schwebend/
  gleitend, KEIN Biped-Gang: Hover-Kosinus-Lift (144 Ticks = 2,4 s, 0 → 0,0625 m → 0),
  Kippen um die Körpermitte (240 Ticks, ±0,035 rad ≈ 2°), Gleit-Yaw um die Hochachse
  (360 Ticks, ±0,12 rad ≈ 6,9°), türkis Glow-Puls (96 Ticks). Deterministisch aus dem
  Sim-Tick (keine Wanduhr), Scratch-Vertrag (allokationsfrei). **Türkis GLOW (adRestpunkt):**
  3 additive Sprites (SSOT 0x59ffe6, Krone 0,96 / Brust 0,72 / Moos-Sockel 0,08 der
  Boss-Höhe), Texture/Materials EINMAL allokiert. Spawn-Intro opt-in (`spawnIntro` +
  `introSpawnTick`, Bestandskurven `bossSpawnRise`/`bossSpawnAlpha` nur gelesen, terminiert
  exakt nach 60 Ticks). Build rc=0, Suite 473 Files/4809 Tests grün (boss-hoehen,
  boss-spawn-intro, bell-golem-procanim intakt).
- **K3 Probe + Shots (#25647) ✅ — Commit `fd492e61`:** `scripts/m11-moorkoenig-procanim-probe.mjs`
  (frozen Pattern m11-bell-golem-procanim-probe.mjs). **PASS:** Renderer
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (kein SwiftShader),
  0 JS-Fehler, `source=prop` (kein Fallback), **heightFrac 0,2713 @game25** (Dom-Band
  >= 0,15 bei dist ~25 m), Spawn-Intro t045: scale 1,0424 (Overshoot-Phase),
  opacity 0,7429. Mess-JSON `~/games/.evidence/m11-render3d-moorkoenig-procanim-bind/probe.json`.
  Shots (git-tracked): `shots/abnahme/m11-moorkoenig-procanim-phase-{0,36,72,108}.png` +
  `m11-moorkoenig-procanim-spawn-t045.png` (Spawn-Intro-Moment wie boss-spawn-intro-Präzedenz).
  **Glow-Fix-Iterationen (Argus-Limit 2/2, im K3-Commit):** (1) feste z-Werte (0,10–0,16 m)
  lagen IM Körper (Modelltiefe ~1,49 m) → Konstruktions-Raycast auf die echte GLB-Front-
  Oberfläche; (2) Offset 5 % → 3 % h + Brust-Spot frac 0,62 → 0,72 (Parallax-Schweben im
  Closeup). Danach bewusst gestoppt.
  **Fremd-Befund (Asset-Lane-Deliverable, nicht die Bindung):** rosa-beiges Quadrat zwischen
  den Beinen — Innengeometrie/Textur des GLB, erst unter warmem Lantern-Toon-Licht sichtbar
  (im Asset-Kontaktbogen unsichtbar). Rückmeldung an asset-smith über den Team-Kanal.
- **K4 Abnahme + Tests (#25648):** tests/render3d-moorkoenig-procanim.test.ts (21 Tests:
  Bindung/Höhe, Determinismus, Scratch, Schweb-Latten inkl. Hover-Band 5–8 % Körperhöhe,
  Drift-Band, Glow-SSOT, Spawn-Intro-Kurven, Fallback) — 21/21 grün; Full-Suite
  474 Files/4830 Tests grün; build rc=0.
  **art-director-Runden:**
  - R1 (FAIL 3,1/5): Brust-Glow-Blob neben dem Torso · Hover/Drift nicht lesbar ·
    t045 zu dunkel → Fixes in Commit `b39ce629` (Raycast-Anker auf den vollen Trefferpunkt,
    Hover 0,15 m = 6 % Körperhöhe + Drift ±0,12 m/288 Ticks, Spawn-Shots im Closeup +
    game25-Komposition).
  - R2 (FAIL 3,4/5): Brust-Orb weiterhin ~60 px neben dem Arm (Messbeleg Orb-Zentroid) —
    Ursache: Parallaxe (x=0-Mittelachse, aber Front-z) × schräge Closeup-Kamera → Fix in
    Commit `cc414b77` (Achsen-Anker: x=0, depthTest aus, renderOrder 3); Framing-Nachbesserung
    (Krone bei Hover-Max komplett im Bild). Supervisor-Steer befolgt: nach den beiden
    Messkriterien (heightFrac ≥ 0,15 ✓, Phasen unterscheidbar ✓) Stopp des Tunings,
    Commit statt weiterem Feilen.
  - R3 (**PASS, Note 4,2/5**, abschließende Runde): Silhouette/würdevoll/kein Klotz 4,5 ·
    türkis-Auflage am Körper 4,5 (R2-muss-neu erledigt) · Hover/Drift lesbar 4 (Probe-JSON-
    Beleg) · Spawn-Intro inszeniert 4,5 · Messbelege 4,5. Muss-neu: nichts. Nicht-blockende
    Anmerkungen (dokumentiert, als Folgebedarf bei den Owner-Lanes): rosa Quadrat
    (Asset-Lane), Drift im Closeup-Framing schwach sichtbar (messbar erfüllt).
  **Ergebnis:** Abnahme-Kriterium AD >= 4/5 erfüllt (4,2/5).
  Fremd-Befunde (nicht die Bindung, gemeldet): rosa Quadrat zwischen den Beinen
  (GLB-Innengeometrie/Textur → asset-smith, Team-Kanal afa85c); dunkles Boden-Rechteck
  hinter dem Spawn in game25 (→ env-artist, Team-Kanal 8cd093).
- **K5 Doku + .lane-done (#25649):** diese Datei + Abschluss.

## Belege

- `~/games/.evidence/m11-render3d-moorkoenig-procanim-bind/` (Probe-JSONs)
- `shots/abnahme/m11-moorkoenig-procanim-*.png` (Abnahme, git-tracked)

## Ergebnis (Abnahmekriterien Briefing)

| Kriterium | Ist |
|---|---|
| Bindung an Prop/Sheet aus public/v2/enemies/moor-queen/ (Muster bell_golem) | ✓ K1 `f4263089` |
| Boss-Höhe 2,5 m (advanced.height_m), Größen-Band >= 15 % Bildhöhe @ dist ~25 | ✓ heightFrac 0,2713 (Probe-JSON) |
| Prozedurale Animation: schwebend/gleitend, würdevoll, kein Biped-Gang | ✓ K2 `0af2b772` (Hover 0,15 m/144 Ticks, Kippen ±2°/240, Yaw ±6,9°/360, Drift ±0,12 m/288) |
| Spawn-Intro (Präzedenz) intakt + t045-Moment | ✓ Bestandskurven nur gelesen (21/21 Pins); Shots t015/t045/game25 |
| türkis GLOW (adRestpunkt der Asset-Lane) | ✓ procAkzent SSOT 0x59ffe6, 3 Spots, AD 4,5 |
| Probe mit Zahlen | ✓ scripts/m11-moorkoenig-procanim-probe.mjs PASS: iGPU (Mesa Intel RPL-S, kein SwiftShader), 0 JS-Fehler, source=prop |
| Test-Pins tests/render3d-moorkoenig-procanim.test.ts | ✓ 21/21 |
| Bestehende Boss-Tests grün (boss-hoehen, boss-spawn-intro) | ✓ 474 Files/4830 Tests grün, keine Pin-Anhebung nötig |
| npm run build rc=0 | ✓ |
| art-director >= 4/5 | ✓ R3: 4,2/5 PASS (R1 3,1 FAIL → R2 3,4 FAIL → R3 PASS) |
| .lane-done | ✓ |

## Offene Punkte / Folgebedarf

1. **main.ts-Verkabelung** bleibt der main-Lane (Probe-Entry `bootMoorQueenPropProbe` ist
   probe-geprüft, gleiche Szene/Licht-Welt wie bootBellGolemPropProbe; main.ts fremd-claimed).
2. **Rosa Quadrat zwischen den Beinen** (GLB-Innengeometrie/Textur) — Asset-Lane, Team-Kanal
   afa85c; AD: nicht blockend, aber der Glow verstärkt es → Entfernung in der Asset-Lane.
3. **Dunkles Boden-Rechteck hinter dem Spawn (game25)** — World-Lane, Team-Kanal 8cd093.
4. **Merge-Reihenfolge:** Asset-Lane `m11-assets-moorkoenig-prop-anim` VOR dieser Lane
   (liefert public/v2/enemies/moor-queen/ — hier absichtlich NICHT committet, siehe oben).
5. AD-Anmerkung (nicht-blockend): Drift im Closeup-Framing nur schwach sichtbar — messbar
   erfüllt; optionaler Framing-Feinschliff, keine Karte in dieser Lane.

## Hebel (für spätere Lanes)

- Amplitude/Perioden als Konstanten in `bosses.ts` (`MOOR_QUEEN_*`), Werte nie per Hand im
  Loop drehen (Argus) — hier: Hover-Band 5–8 % Körperhöhe (AD), SSOT Atlas-Bake 0,15 m.
- Glow-Ankerung: breite Flächen (Krone/Sockel) = Surface-Raycast; schmale Körperteile
  (Brust) = Achsen-Anker mit depthTest aus — Surface-Anker liest sich an schräger Closeup-
  Kamera durch Parallaxe × Front-z neben dem Körper (2 AD-Runden Beleg).
- Kein Frame-Budget-Change (1 Mesh + 3 Sprites + 1 Schattenplane); kein FPS-Lauf nötig.

## Team-Kanal

- Inbox beim Lane-Start: keine offenen Nachrichten an die Lane.
- d4968a (asset-smith, Auflage): beantwortet `afa85c` (Umsetzung türkis GLOW + Gegenbefund
  rosa Quadrat) — vor `.lane-done` Reply mit Status.
- 8cd093 (env-artist, Boden-Rechteck-Befund) gepostet.
