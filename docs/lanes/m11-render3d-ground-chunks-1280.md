# Lane m11-render3d-ground-chunks-1280 — #12969 „1280er Viewport: Ground-Chunks rechts/unten dunkel"

Worktree `/home/ai/games/lf-lanes/m11-render3d-ground-chunks-1280`, Branch `m11-render3d-ground-chunks-1280`.
Karten: #30342 (K1 Vorher-Probe/Repro), #30343 (K2 Root Cause), #30344 (K3 Fix/Test),
#30345 (K4 Nachher-Probe/Gate), #30346 (K5 Doku/Shots/.lane-done). Befund-Karte: **#12969**.

Belege (nicht in git, überleben den Worktree-Abbau):
`~/games/.evidence/m11-render3d-ground-chunks-1280/` —
`before-ground-chunks.json` + `<label>-v1-<auflösung>-t<ms>.png` (v1-Entry) und
`<label>-v2-<pose>-<auflösung>.png` (3D-Gegenprobe).
Messwerkzeug: `scripts/m11-ground-chunks-1280-probe.mjs` (33 min, 2 Edit-Iterationen, dann verbindlich).

## K1 (#30342) — Vorher-Probe: Befund reproduziert, aber in einer ANDEREN Datei als vermutet

Die Probe rendert **beide** Entries, weil der Beleg-Shot von #12969 nicht aus dem 3D-Pfad stammt:

| Entry | URL | Zweck |
|---|---|---|
| v1 (Phaser) | `/?debug=1&seed=13` + Title→CharSelect→Run | **der Pfad des Original-Belegs** (`shots/merge-m10-charstats-spec-followup-check-1280.png` zeigt Autotile-Boden, 2D-Props, HUD) |
| v2 (Three.js) | `/render3d/index.html?res=host&sim=mock&mock=1`, Pose fest | Gegenprobe, dass `src/render3d/terrain.ts` unauffällig ist |

Gemessen je Bild: Anteil Pixel Luma < 14 (dunkle Lücke; der Defekt war **nie** reines Schwarz,
sondern dunkel + radialer Licht-Gradient), Luma-Mean/P10/P50/P90 und `smoothShare`
(lokale Gradient-Magnitude < 2 — Void ist glatt, Boden hat Textur). Regionen relativ zur
projizierten Spieler-Pixelposition: ganz / rechts / unter / Quadrant rechts-unten.
Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig), **0 JS-Fehler**.

### Vorher-Zahlen (Build main 8a331766, Lauf `before`)

v1-Entry, dunkle Share rechts/unten (%, Luma < 14) und Luma-Mean rechts, Shot-Zeit = Echtzeit
nach Szenenstart (die Merge-Pipeline `?debug=1` schießt unmittelbar nach `scene: run`):

| Auflösung | t≈210 ms rechts/unten | Luma rechts | t≈550–780 ms | t≈0,9–1,4 s | t≈1,9 s | nach 2 s Laufen |
|---|---|---|---|---|---|---|
| 640x360 | 74,4 / 73,2 | 17,9 | 21,1 / 20,9 | 11,5 / 11,4 | 2,8 / 2,6 | 3,0 / 3,7 |
| 960x540 | 73,6 / 71,3 | 18,4 | 21,2 / 20,9 | 21,2 / 11,3 | 2,9 / 2,5 | 3,0 / 3,7 |
| 1280x720 | **80,8 / 81,7** | **16,8** | 21,1 / 20,9 | 21,1 / 11,4 | 2,8 / 2,6 | 3,0 / 3,8 |

Sichtprüfung der PNGs: `t≈210 ms` = komplett dunkel (nur Laternen-Glow — genau das Bild des
Original-Befunds), `t≈780 ms` = Mitte gemalt, **rechter/unterer Rand noch dunkel**
(`before-v1-1280x720-t350.png`), `t≈1,9 s` = vollständig.
Der Steady-State-Wert 2,8–3,0 % ist in **allen** Auflösungen identisch → das ist legitime
Dunkelheit (Vignette + dunkle Seen), keine Lücke.

v2-Gegenprobe (Mock, Pose Feldmitte/Feldrand, 120 Frames Settle): rechts 2,4 / 2,5 %,
unter 4,1 / 6,4 %, Quadrant 3,2 / 1,9 %; Luma-Delta 1280 vs 960 ≤ 0,2 %. **Kein Befund.**

### Einordnung des Original-Belegs

`shots/merge-m10-charstats-spec-followup-check-1280.png` ist vom **28.11. 15:48** — also
**VOR** dem Merge des Chunk-Fix derselben Befund-Karte (`m10-render-1280-gap`, Fix-Commit
ce4ebb6a 18:36, Doku `docs/lanes/m10-render-1280-gap.md`). Danach ist der Start-Rückstau von
~2,1 s auf ~0,95 s gefallen (4 Worker + Backlog-Installs + Range aus `cameraWorldView`).
Folge: Der **schwere** Befund (rechte Hälfte über Sekunden dunkel) ist auf main nicht mehr
reproduzierbar; was bleibt, ist ein **Sub-Sekunden-Startübergang** (siehe K2/K4).

## K2 (#30343) — Root Cause: v1-`GroundRenderer`-Startrückstau, NICHT `src/render3d/terrain.ts`

**Ursache (belegt):** `src/gfx/GroundRenderer.ts` malt 256-px-Chunk-Texturen asynchron
(4 Terrain-Worker, ~100 ms/Chunk) und installiert fertige Chunks zentral-zuerst. Direkt nach
Szenenstart ist der sichtbare Ausschnitt noch nicht komplett. Chunk-Bedarf der Anfrage-Range
(`chunkRangeForView(cameraWorldView(...), margin 1)` — exakt nachgerechnet, 16×16-Chunk-Raster
auf 4096 px Welt):

| Fenster | sichtbar | Anfrage-Range (Raster) | Chunks |
|---|---|---|---|
| 640x360 | 2,5 × 1,4 Chunks | 6 × 5 | **30** |
| 960x540 | 3,75 × 2,1 | 7 × 6 | **42** |
| 1280x720 | 5 × 2,8 | 8 × 6 | **48** |
| 1920x1080 | 7,5 × 4,2 | 11 × 8 | 88 |

Bei ~100 ms Malzeit je Chunk und 4 Workern sind das ~0,75 s (1280) bzw. ~0,5 s (960) reine
Malzeit, bevor der Ausschnitt steht — deshalb ist der Startübergang bei 1280 am größten
(80,8 % vs. 73,6 % dunkel rechts/unten bei t≈210 ms; Luma rechts 16,8 vs. 18,4 = **−8,7 %**).

**Nicht die Ursache:**
- `src/render3d/terrain.ts` (TerrainRing): der Game-Entry benutzt als Boden
  `worldfield.WorldField` (ein 128×128-m-Mesh); `TerrainRing` wird **nur von Probes/Tests**
  gebaut (`grep -rn TerrainRing src/` → nur `src/render3d/water.ts`-Kommentar + `terrain.ts`
  selbst; die Treffer in `scripts/`/`tests/` sind Probe-/Test-Aufrufe). Sein Ringradius ist
  geometrisch **überdeckend**: sichtbare Halb-Ausdehnung der Spiel-Kamera (dist 25, 50°,
  fov 25) ist 9,84 m @16:9 / 10,9 m @21:9 — der Ring deckt im Worst Case (Spieler in der
  Chunk-Ecke) 32 m ab (Faktor 3,2).
- `src/render3d/worldfield.ts` / `post.ts`: unauffällig (v2-Gegenprobe, Luma-Delta ≤ 0,2 %).

**Kein Fix in dieser Lane** (fremde Datei, `src/gfx/GroundRenderer.ts` liegt nicht im
Disponenten-Claim dieser Lane; der v1-Renderer braucht eine Geräte-/Thermik-Messung, siehe
Android-Regel). Der Hebel für eine Folgekarte:

1. **Start-Gate:** Run-Szene erst „spielbar/screenshotbar" melden, wenn die Chunks des
   sichtbaren Ausschnitts installiert sind (Cap ~600 ms, sonst weiter) — würde die
   Kontroll-Shots unabhängig von der Worker-Geschwindigkeit vollständig machen.
2. **Sichtbare Chunks zuerst synchron** malen (nur die 3×3 um den Spieler = 9 Chunks,
   ~135 ms Hitch) — Rest per Worker.
3. **Worker-Zahl** (`CHUNK_WORKER_COUNT = 4`): 6–8 halbiert die Füllzeit, ist aber ohne
   Tablet-Messung (Thermik/Jank) nicht zu verantworten → nicht per Hand gedreht.

## K3 (#30344) — terrain.ts: Ring-Radius als geprüfte Invariante + Vertragstest

Da die Ursache nicht in `terrain.ts` liegt, ist der K3-Beitrag die **Absicherung** des
3D-Pfads (und die Abdeckungs-Invariante der Defektklasse) statt eines Schein-Fixes:

- `src/render3d/terrain.ts`: neu **rein/testbar** `groundFootprintHalfExtentM(distM, tiltDeg,
  fovDeg, aspect)` (sichtbare Boden-Halb-Ausdehnung um den Spieler: fern/nah/links/rechts),
  `ringCoverageHalfExtentM(radius)` (Worst-Case-Abdeckung, Spieler in der Chunk-Ecke) und
  `ringRadiusForHalfExtentM(need)` (kleinster ausreichender Radius, nie 0, weil der Ring am
  Spieler-Chunk hängt). `TERRAIN_RING_RADIUS = 1` bleibt **bitgleich** (3×3 = 9 Chunks) —
  kein Verhalten-Change, nur die Zahl ist jetzt begründet und testbar.
- `tests/render3d-ground-chunks-1280.test.ts` (15 Tests) pinnt:
  - A) Ring deckt 640x360 / 960x540 / 1280x720 / 1920x1080 / 2560x1080 lückenlos,
    ist **minimal** (keine Überzeichnung: Radius 1, 9 Chunks) und **wächst**, sobald die
    Kamera mehr Boden zeigt (kein stiller Unterschreiter);
  - B) v1-Chunk-Range: **jedes Pixel** des sichtbaren Rechtecks liegt in einem angefragten
    Chunk — bei 640/960/1280, Teiler 1 **und** 2, an allen Weltgrenzen, plus 400-Schritt-Lauf
    über Chunk-Kanten (kein Loch, keine veraltete Range = kein Stillstand) und
    Überzeichnungs-Schranke (Range ≤ Fenster + 1 Chunk Rand je Seite).

- Härtung nach Befund aus der Volllast-Suite: der Kantenlauf prüfte ~1,4 Mio. Punkte per
  `expect()` (3600 Samples × 400 Schritte). Einzeln 667 ms, unter Volllast lief er in den
  5-s-Default-Timeout (`TestTimeoutError`, Suite rot bei 5275/5276). Fix **ohne**
  Vertragsänderung: dieselben Punkte werden gesammelt geprüft (erste 5 Lücken im Fehlertext),
  plus `steps > 4` als Beleg, dass wirklich über Chunk-Kanten gelaufen wurde.

## K4 (#30345) — Nachher-Probe: Zahlen unverändert (Fix ist verhaltensneutral), Gate ehrlich bewertet

Lauf `after` auf dem K3-Build (Rebuild rc=0), gleiche Messung, gleiche Gates.
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler.

Provenienz (zweite Quelle, direkt aus dem Roh-JSON gelesen):
`~/games/.evidence/m11-render3d-ground-chunks-1280/after-ground-chunks.json`,
`label=after`, `at=2026-12-01T06:24:13.611Z`, Script `scripts/m11-ground-chunks-1280-probe.mjs`,
gepinnt vor der Messung: `lumaDark=14`, `smoothGrad=2`, `gateDarkSharePct=0`,
`gateLumaTolerancePct=5`, `settleFrames=120`, `v1DelaysMs=[120,350,800,1800]`.
21 Läufe (v1 3 Auflösungen × 5 Zeitpunkte + „moved", v2 3 Auflösungen × 2 Posen),
Summe `jsErrors` = 0.

| Auflösung (v1) | t≈200 ms rechts/unten | t≈0,5–0,8 s | t≈0,9–1,4 s | t≈1,9 s | 2 s Laufen |
|---|---|---|---|---|---|
| 640x360 | 74,4 / 73,2 | 21,1 / 20,9 | **2,8 / 2,6** | 2,8 / 2,6 | 3,0 / 3,6 |
| 960x540 | 81,0 / 81,8 | 21,1 / 20,9 | 11,5 / 11,3 | 2,9 / 2,5 | 3,1 / 3,7 |
| 1280x720 | 74,4 / 73,2 | 21,1 / 20,9 | 11,5 / 11,4 | 2,8 / 2,6 | 3,0 / 3,7 |

v2-Gegenprobe unverändert: rechts 2,3 / 2,3 %, unter 4,1 / 6,2 %, Quadrant 3,0 / 1,6 %;
Luma-Delta 1280 vs. 960 rechts 0,5 % / 0,4 % (Pose Feldmitte/Feldrand).

**Lesehilfe (wichtig, daher ausgeschrieben):** Der Wert bei t≈200 ms ist in beiden Läufen
**nicht** auflösungs-, sondern **shot-timing-abhängig**: im `before`-Lauf lag 1280 bei 80,8 %
und 960 bei 73,6 %, im `after`-Lauf umgekehrt (960 81,0 %, 1280 74,4 %) — bei ~200 ms ist in
allen Fenstern noch **nichts** gemalt (nur Laternen-Glow, exakt das Bild des Original-Belegs).
Die Auflösung zeigt sich in der **Fülldauer** (mehr Chunks): 640 steht nach ~0,9 s, 1280 nach
~1,4–1,9 s. Deshalb ist die frühere Aussage „1280 ist dunkler als 960" bei einer Einzelmessung
im Startfenster **nicht** belastbar; belastbar ist: (a) der Steady-State ist in allen
Auflösungen identisch (2,8–3,0 % = Vignette + dunkle Seen), (b) die Fülldauer wächst mit dem
Fenster.

**Gate-Bewertung (Kriterien VOR der Messung festgelegt):**
- „Anteil dunkler Chunk-Lücken rechts/unten = 0 %": **nicht erfüllt** — als absolute
  Luma-Schwelle (14) zählt sie auch legitime Nacht-Dunkelheit (Vignette/Seen, in **allen**
  Auflösungen gleich 2,8–3,0 %) mit. Der Defekt selbst ist damit nicht mehr nachweisbar.
- „1280 statistisch wie 960, Toleranz 5 %": im **Steady-State erfüllt** (v1: 0,2–0,4 %,
  v2: 0,4–0,5 % Luma-Delta), im **Startfenster nicht** (Fülldauer, siehe oben).
- 0 JS-Fehler: erfüllt (beide Entries, alle Auflösungen).

**Fazit K4:** Der in #12969 beschriebene, über Sekunden sichtbare Defekt (rechte Hälfte dunkel
bei vollständig gerendertem 960er-Bild) ist auf main **behoben** — durch den Fix der Lane
`m10-render-1280-gap` (Commit ce4ebb6a, 28.11. 18:36), der **nach** dem Original-Beleg
(28.11. 15:48) gemergt wurde. Was bleibt, ist der Sub-Sekunden-Startübergang im v1-Renderer
(fremde Datei, K2-Hebel). Die 3D-Lane liefert dafür die Absicherung (K3) statt eines Schein-Fixes.

## K5 (#30346) — Abschluss

- Karten: #30342 K1 (commit e2a21238), #30343 K2 (ef69a3db), #30344 K3 (4655b176 + Test-Härtung
  im Supervisor-Snapshot 33e6aab6), #30345 K4 (0b562fa3), #30346 K5 (dieser Commit).
- Tests/Build: `npx tsc --noEmit` rc=0, `npm run build` rc=0,
  `npx vitest run tests/render3d-ground-chunks-1280.test.ts` 15/15,
  Volllast `npx vitest run` 508 Dateien / 5276 Tests grün (rc=0).
- Abnahme-Bilder (git, `shots/abnahme/m11-ground-chunks-1280-*.png`):
  `vorher-1280-start.png` (Original-Symptom: nur Laternen-Glow),
  `vorher-1280-350ms.png` (Mitte gemalt, rechter/unterer Rand dunkel),
  `1280-vollstaendig.png` (nach 1,9 s, vollständig), `960-kontrolle.png` (gleiches Bild,
  gleicher Bildausschnitt bei 960) und `v2-1280.png` (3D-Entry vollständig).
  Sichtprüfung 2× nearest vergrößert (`~/tmp/m11-ground-chunks-1280/view-*.png`): 1280-PNG
  und 960-Kontroll-PNG zeigen dasselbe vollständige Bild — keine dunkle Chunk-Lücke.
- Probe: 0 JS-Fehler, gültiger Renderer-String in allen 21 Läufen (siehe K4).
- **Offener Punkt / Folgekarte:** Start-Gate im v1-Renderer (K2-Hebel 1) — die Run-Szene erst
  screenshotbar/spielbar melden, wenn die sichtbaren Chunks installiert sind (Cap ~600 ms).
  Zuständig: `src/gfx/GroundRenderer.ts` + `src/scenes/Run.ts` (beide **nicht** im Claim dieser
  Lane; Android-/Thermik-Messung nötig, deshalb hier nur dokumentiert).
- Kein GAME.md-Edit (Lane-Regel); Übernahme-Vorschlag: „1280/960-Kontroll-Shots sind im
  Steady-State gleich; Start-Shots hängen an der Chunk-Fülldauer (~0,5 s @640 … ~1,5 s @1280)."

## Merge nach main (01.12.2026)

- Rebase auf main vor dem Merge (Pflicht, 69 Commits Rückstand): `git rebase main` — einzige
  Konflikte in `.opencode/board.json`; dort wurde jeweils der main-Stand behalten und die 5
  Lane-Karten danach per `board_add` neu angelegt (#30686–#30690, Notiz `lane #30342–#30346`).
- Merge-Commit `ec7f3af3` (`git merge-base --is-ancestor` rc=0), `.lane-done` im Folge-Commit
  `bf7e6dd3` wieder entfernt.
- Kontroll-Screenshots auf main (0 JS-Fehler, Renderer gültig):
  `shots/merge-m11-render3d-ground-chunks-1280-check-960.png` (960x540) und
  `-check-1280.png` (1280x720). Beide zeigen das vollständige Spielfeld — kein schwarzes Feld,
  kein Chunk-Loch; Abbruchkriterium nicht ausgelöst. Sidecar-JSONs mitcommittet.

