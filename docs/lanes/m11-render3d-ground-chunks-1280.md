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

## K4 (#30345) — Nachher-Probe

(siehe Abschnitt „Nachher-Messung" unten — nach dem Lauf eingetragen.)

## K5 (#30346) — Abschluss

(siehe unten.)
