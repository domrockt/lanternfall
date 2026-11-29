# Lane m11-render3d-atlas-humanoid-classes — Gegner-Assets wirklich in den 3D-Renderer binden

**Auftrag:** Die im Spiel vorhandenen Gegner-Assets (Schmiede-/Proc-Anim-Rezepte) wirklich
in den 3D-Renderer binden. Die Laufende Atlas-Lane (m11-render3d-billboard-atlas) bindet nur
wolf/slime/crow; 16 Humanoid-Rezepte (m11-enemies-humanoid-16) und die Proc-Anim-Klassen
(quadrupede, schweber, sonderformen, flieger-w2 — alle gemergt) sind ungebunden.

**Board-Karten:** #17643 K1 (Bestandsaufnahme + Block-0-Bug) · #17644 K2 (Humanoid-Repräsentanten) ·
#17645 K3 (Proc-Anim-Anschluss) · #17646 K4 (Test) · #17647 K5 (Probe + Abnahme + .lane-done).

**Evidence:** `~/games/.evidence/m11-render3d-atlas-humanoid-classes/`

## K1 — Bestandsaufnahme + Block-0-Bug-Klärung (#17643)

### Bestandsaufnahme: Was die Vorgänger-Lanes selbst gebunden haben

| Lane | Beitrag zum Billboard-Asset-Pfad | Gebundene Klassen |
|---|---|---|
| m11-render3d-billboard-atlas (gemergt) | Runtime-Bake aus Rezepten, kombinierter Atlas (512²-Blöcke, 128²-Zellen), Mock-Fallback-Vertrag, `TYPE_CLASS_IDS`-Mapping, Shader Block/Direction-Sampling | **wolf, slime, crow** (K3, Commit 07a6fe97) |
| m11-proto-atlas-512 (gemergt) | 512²-Atlas + trilineares Minification (Sampler-Vertrag) | — (keine neuen Klassen) |
| m11-render3d-atlas-capacity-512 (gemergt) | Instanz-Kapazität ENEMY_SOA_CAPACITY + `mesh.count`-Verdrahtung; Render-Output-Vertrag dokumentiert | **keine** — nur Kapazität/Sampler, kein neues Binding (Lane-Doku K1-Tabelle: beide Aufträge A/B nicht-binding) |
| Supervisor-Snapshot 9643629f (in main) | **GPU-Upload-Fix: DataTexture statt CanvasTexture** (getImageData → RGBA-Bytes; „Canvas-Upload mit Mipmaps + premultiplied-Alpha-Quirks hat zu Block-Sampling-Ausfällen geführt (nur Block 0 sichtbar)") | — |

**Lücke (diese Lane):** 13 Proc-Anim-Klassen (bog_rat, toad, mudling, bat, bomber, treant,
wisp, horror, spider, centipede, …) + 16 Humanoid-Rezepte (undead, cult, cultist, ghoul,
skeleton, bogzombie, knight, wardens, bestiary, … — Liste in `assets/recipes/enemies/`)
sind ungebunden → Mock-Fallback.

### Block-0-Bug (Bedarfsmeldung billboard-atlas K5): NICHT reproduzierbar — bereits gefixt

Der gemeldete Bug („Billboard-Shader rendert nur Block-0-Inhalte zuverlässig; Slime/Crow
unsichtbar trotz korrektem Atlas-Dump") ist im aktuellen main-Stand **weg**:

**Ursachenkette (git-Historie):** Die Billboard-Atlas-Lane dokumentierte den Bug am
K3-Stand (CanvasTexture-Upload). Ihr Supervisor-Snapshot `9643629f` (04:10Z, vor dem
Lane-Abschluss) stellte den Upload auf **DataTexture** um (`src/render3d/sprites.ts`,
Kommentar „GPU-Upload via DataTexture … nur Block 0 sichtbar … deterministisch") —
dieser Snapshot ist über main in diesen Worktree geflossen, wurde aber nie als Bug-Fix
gegen die offene Bug-Meldung gebucht.

**Eigene Verifikation in diesem Worktree (Belege in Evidence, Probe iGPU Mesa Intel RPL-S,
kein SwiftShader):**

1. **GPU-Truth:** `k1-gpu-atlas-dump.png` + `k1-gpu-debug.json` — AtlasTexture im
   APP-Kontext via RenderTarget gelesen: alle 4 Blöcke **100 % opak** mit korrekten
   Inhalten (Wolf/Slime/Crow/Mock).
2. **Instanzdaten:** `aData`-Blockverteilung im Puffer `{0:100, 1:100, 2:100}` (k1-gpu-debug.json)
   — Slime-Instanzen tragen Block 1, Crow-Instanzen Block 2.
3. **Entscheidungstest:** Probe-Modus `--force-block N` (alle Instanzen auf Block N gezwungen):
   `k1-force-block1-slime.png` → komplette Szene zeigt Slime-Block-Inhalte,
   `k1-force-block2-crow.png` → komplette Szene zeigt Crow. Der per-Instanz-Block ist im
   Fragment-Shader wirksam.
4. **Normalbetrieb:** `k1-szene-normal-wolf-slime-crow.png` — alle 3 Ringe zeigen ihre
   Klassen (Wolf nah, Slime-Mitte, Crow fern).

**Konsequenz:** Kein Fix nötig; K1 liefert stattdessen die Klärung + dauerhafte
Debug-Infrastruktur (Probe-Modi `--debug` = GPU-Atlas-Dump im App-Kontext,
`--force-block N` = Block-Beleg-Shots; Hook `__lf3dBillboardAtlasDebug` mit
renderer/scene/camera-Capture + Block/Facing-Override in `billboards.ts`). Die Beleg-Shots
je gebundenem Typ in K5 nutzen genau diesen Weg.

**Offener Punkt (dokumentiert, nicht diese Lane):** Die atlas-lane-eigene Bug-Meldung in
`docs/lanes/m11-render3d-billboard-atlas.md` K5 ist damit gegenstandslos; die genannten
Belegdateien (gpu-tex.png, blk0..3, group12.png) existieren nicht mehr (Evidence-Ordner
wurde zwischenzeitlich überschrieben) — dieser Nachweis ersetzt sie.

## K2 — Humanoid-Repräsentanten gebunden: ghoul/cultist/knight/imp (#17644)

**Familien-Mapping:** Der Auftrag nennt undead/cult/wardens/bestiary als Familien-Vertreter —
diese 4 Rezepte (`assets/recipes/enemies/{undead,cult,wardens,bestiary}.json`) sind der
r2-Schmiede-Welle zugeordnet und haben NOCH KEINE gerenderten Sheets (Evidence enthält nur
die 16 Klassen des ersten Humanoid-16- Durchgangs). Gebunden wurden deshalb die gerenderten
Vertreter derselben Familien: **ghoul** (undead-Familie), **cultist** (cult), **knight**
(wardens), **imp** (bestiary). Die r2-Rezepte folgen, sobald deren Sheets existieren —
der Anschluss ist rein deklarativ (SHEET_CLASSES, siehe unten).

**Asset-Herleitung** (`public/v2/enemies/<id>/atlas.png` + `sheet.json`, je 512², Zellen 128²):
8×8-Kontaktbogen der Schmiede (840px-Zellen) → Reihen S(0)/W(2)/N(4)/gespiegeltes-W (Shader-
Flip-Vertrag liefert facings 4–7), Frames 0/2/4/6, je Zelle 48px-Inset-Crop gegen Zellüberlauf
des Nachbarn (Knight-Schild überragte die 840px-Zelle → schwebende Schild-Fragmente im Spiel,
Beleg vor/nach in Evidence), Mitchell-Downscale auf 128px. `sheet.json` dokumentiert Quelle,
Heuristik worldHeightM (keine Höhen-Tabelle in den Rezepten: Chibi 1.1 / Ritter 1.25 / Imp 0.85).

**Renderer-Verdrahtung:**
- `sprites.ts`: `AtlasClassInput` = Rezept (Runtime-Bake) ODER `sheet` (512²-Canvas);
  `buildBillboardAtlas` zeichnet Sheets direkt als Block (Reihe 0 = oben = Richtung S,
  gleicher Vertrag wie der Bake). Mock-Fallback-Blöcke auf 3 gekappt (MOCK_TYPE_HEIGHT).
- `billboards.ts`: `TYPE_CLASS_IDS` jetzt Index = **defIndex = ENEMY_LIST-Order** (die echte
  Sim spiegelt `defIndex = ENEMY_LIST.indexOf(def)` in soa.type — simSource.ts; vorher stand
  dort Mock-Ring-Order, im Bind-Lauf also falsch). Sheets laden asynchron
  (`/v2/enemies/<id>/atlas.png`, fetch + decode) → Atlas-Rebuild mit identischen Block-/
  Sampler-Verträgen, alter Textur-Dispose, Hook-Update (`sheetsReady`). Bis dahin Mock-
  Fallback; fehlgeschlagene Einzel-Sheets bleiben Fallback (kein Crash).
- Atlas-Größe: 7 Klassen + 3 Mock → 4 Blöcke/Kante = 2048² (K3 voll gebunden: 30 + 3 →
  6 Blöcke = 3072²).

**Belege** (`~/games/.evidence/m11-render3d-atlas-humanoid-classes/`, Probe iGPU Mesa Intel
RPL-S): `k2-gpu-atlas-cpu-truth.png` + `k2-canvas-truth.json` (alle 10 Blöcke belegt, Farben
je Klasse, Chibi-Masse oben = aufrecht), Kontakt-Shots je Typ via `--force-block`:
`k2-kontakt-{ghoul,cultist,knight,imp}-block*.png` — Silhouetten lesbar, aufrecht, korrekt
skaliert, Schild-Fragmente nach Inset-Fix weg. Zusätzlich `shots/abnahme/` (K5-Abnahme).

**Abgrenzung:** Sim-seitiges Spawnen der Humanoid-Typen (defIndex 4–29 im Bind-Lauf) gehört
m11-render3d-boss-sim-bind/m11-enemies-humanoid-16-r2 — diese Lane stellt Zuordnung +
Fallback bereit und belegt sie über force-block + Unit-Tests (K4).

## K3 — Proc-Anim-Klassen + restliche Humanoiden: 30/30 gebunden (#17645)

**Rezept-Bake erweitert** (`src/render3d/sprites.ts`, `buildBakedClass`): Die 11 neuen
Proc-Rezepte nutzen zwei Spec-Familien, die der Bake noch nicht kannte. Semantik 1:1 aus
den validierten Probe-Skripten der Proc-Anim-Lanes übernommen (kein neues Renderer-Wissen):

| Anim-Kind | Klassen | Transform (Probe-Muster) |
|---|---|---|
| procWalkQuadruped / procFlyFlap / procSquashStretch (Alt-Spec) | wolf, bog_rat, toad, spider, centipede / crow, **bat, reaper_bat** / slime, mudling | Pivot-Match über Part-Offset; Flügel jetzt zusätzlich über Pivot-NAMEN erkannt (`wingLeft/wingRight` in pivotsM — bat/reaper-bat haben keine `Fluegel`-colorRole, vorher statische Flügel) |
| procHover (schweber) | wisp, horror | JEDES Part bobbt um `bodyBobM[(f + round(bobPhaseDeg/90)) % 4]` (partBob aus schweber-Probe), Root-Bob 0 |
| procWalkStubby / procSwayStep (sonderformen, Group-Spec) | bomber, treant | `legGroups`→`legPhase[f][key]` um x an `legPivotsM`, `swayGroups`→`swayM` um z, `pulseGroup`→`pulseM[f]` (Skalierung um `pulsePivotM`), `bodyRollDeg[f]` um z (sonder-Probe) |

**Bake-Cache** (`bakeCache`): Der Atlas-Rebuild nach dem Sheet-Load backt nicht mehr ein
zweites Mal — Rezept-Klassen werden einmal in 512²-Canvases gebacken (ein Offscreen-Renderer
für alle Fehlenden), der kombinierte Atlas komponiert daraus (Canvases + Sheets) in ms.

**Voll-Bindung:** 14 Rezept-Klassen (Runtime-Bake) + 16 Humanoid-Sheets (`public/v2/enemies/`,
gleicher Ableitungspfad wie K2, Höhen-Heuristik je sheet.json) = 30/30 von ENEMY_LIST.
Kombinierter Atlas: 31 Blöcke → 6/Kante = **3072²** (RGBA+Mipmaps ≈ 57 MB VRAM — für den
Proto akzeptiert, Redmi-Pad-Budget als offener Punkt an perf-check dokumentiert). Mock-Fallback
klemmt an 1 Block (Resilienz, falls ein Sheet-Load zur Laufzeit scheitert).

**Belege** (Evidence, Probe iGPU Mesa Intel RPL-S): `k3-gpu-atlas-cpu-truth-3072.png` +
`k3-canvas-truth.json` (31/36 Blöcke belegt, Größe 3072²), Kontakt-Shots der neuen Anim-Kinds:
`k3-kontakt-{wisp,bomber,treant,bat}-block*.png` — procHover bobbt, Zünder-Puls/Wank-Schritt/
Flügel-Pivots sichtbar, Silhouetten lesbar. Restliche Typ-Shots folgen in K5 (alle 30 gebunden).

**Offene Punkte:** (1) Normal-map-Kanäle der Humanoid-Sheets (`*_normal.png` in Evidence)
nutzt der Billboard-Shader noch nicht — späterer Licht-Upgrade, bewusst nicht in dieser Lane.
(2) Sim-Seite muss für die Humanoid-Typen spawnen (defIndex 4–29), sonst zeigen sie sich nur
im Mock/Probe — Bedarf bei m11-render3d-boss-sim-bind gemeldet (siehe K2-Abgrenzung).
