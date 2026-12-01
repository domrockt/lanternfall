# Lane m11-render3d-pickups-kamerafacing — Gem-/Herz-Billboards kameragerecht ausrichten

Ziel: Gems (`gem-xp` klein/mittel/groß), Elite-Kristall und Lanternen-Herz liegen
als flache Billboards mit Identitäts-Quaternion im Raum (Plane-Normale +z). Bei
seitlicher Kamera verschwinden sie komplett (0 px) — im Endgame (Gems überall
verstreut) fehlen damit die wichtigsten Aufnahme-Ziele im Bild. Reine
Sichtbarkeit, kein Balancing.

Vorbild: **Lane `m11-render3d-powerups-popring`** (`docs/lanes/m11-render3d-powerups-popring.md`,
Branch-Commits #20391–#20394). Dort wurden Powerup-Billboards + Pop-Ring auf
`faceQ.copy(camera.quaternion)` gedreht; Gates: Seitenhöhe 0 px → > 0 px bei
90°-Kamera, Draw-Calls +0, wertneutral. In `coding-brain/Wissen/Vorbilder.md`
gibt es (Stand 2026-12-01) noch keinen Eintrag „Billboard-Kamera-Facing" — dieser
Fall übernimmt die Gates des Powerups-Vorbilds 1:1.

## K0 — VERIFY-FIRST + Vorher-Beleg (#33904)

### Befund (Code-Stelle)

`src/render3d/pickups.ts:650` (in `PickupsLayer.render()`):

```
this.mat4.compose(this.pos, this.q, this.scale);   // this.q = Identität
```

`this.q` wird in `pickups.ts:439` als `new THREE.Quaternion()` angelegt und **nie
verändert** (nur die Park-Matrizen im Konstruktor und am Ende von `render()`
nutzen sie ebenfalls als Identität). Die Plane-Geometrie
(`PlaneGeometry(1,1)`, `translate(0,0.5,0)`) hat ihre Normale auf +z, jedes
Pickup steht also fest im Raum — nicht kamerarelativ. Der Instanz-Loop ist für
**Herz und Gems derselbe** (`render()` Zeilen 629–655: `cell` unterscheidet nur
Atlas-Zelle/Höhe, die Matrix kommt aus derselben `compose`-Zeile); der
Elite-Kristall ist ebenfalls nur eine andere Zelle/Skala.

Kamera-Quelle im Layer: **keine**. `main.ts:1703` ruft
`pickups.render(lights.lantern.position, tSec)` ohne Kamera-Argument
(`main.ts` ist fremder Claim → nicht anfassen). Das vorhandene Muster für
kamerabezogene Layer ohne Aufrufer-Änderung ist die
`mesh.onBeforeRender`-Kamera-Erfassung (`billboards.ts:1156-1165`, dort „Muss 4",
Kamera ein Frame verzögert).

### Vorher-Messung (Probe, Modus `before`)

`scripts/m11-pickups-facing-probe.mjs` (Gates im Skriptkopf **vor** der Messung
fixiert; je Szene nur der Pickup-Layer im Bild, Bounding-Box der
Nicht-Hintergrund-Pixel aus dem Render-Buffer, Kamera 6 m/fov 40, 1280×720).
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
gültig, kein SwiftShader/llvmpipe. 0 JS-Fehler.

| Kamera-Azimut | Gem-Höhe (px) | Gem-Breite (px) | Herz-Höhe (px) | Herz-Breite (px) | Elite-Höhe (px) |
|---|---|---|---|---|---|
| 0° frontal (+z) | 31 | 32 | 75 | 74 | 104 |
| 45° diagonal | 30 | 21 | 73 | 50 | 104 |
| **90° seitlich (+x)** | **0** | **0** | **0** | **0** | **0** |
| Fallback-Pfad (90°, ohne Kamera-Arg) | – | – | – | – | 0 |

Seitenhöhe/Frontalhöhe: **Gem 0,0 % · Herz 0,0 %** (Defekt-Tor < 50 %: PASS —
die Pickups sind seitlich nicht „dünner", sie sind weg). Breite kollabiert
schon bei 45° auf 21 px (Gem) bzw. 50 px (Herz) — die Plane wird kantig.

Kosten/Ist-Werte der Vorher-Messung (14 Instanzen, 240 Frames, feste Kamera):
Draw-Calls/Frame **1**, Texturen **1**, p95-CPU-Frame-Zeit **0,1 ms**
(Chrome quantisiert `performance.now()` auf 0,1 ms; p50 = 0).

**G4-Ausreißer (ehrlich):** die Sanity-Schwelle „frontal ≥ 60 px" im Skriptkopf
war auf die Höhe des 1×1-Quad geschätzt. Gemessen wird aber die **Silhouette**:
der Gem-Körper belegt 11 von 32 Texeln der Zelle (`drawGem`, `widths`-Profil),
bei 0,55 m Zellhöhe sind das 31 px. Herz (75 px) und Elite (104 px) liegen über
der Schwelle, der Gem nicht. Das Gate wurde **nicht nachträglich angepasst**
(Probe eingefroren, Gate = Vertrag); es bleibt als `G4: false` im JSON stehen.
Die Abnahme-Gates der Karte (Renderer gültig, 0 JS-Fehler, Seitenhöhe 0 px)
sind PASS. Für K4 zählt der Zahl-Vergleich gegen diese JSON, nicht das
`pass`-Flag der Vorher-Datei.

### Werkzeug-Hinweis (warum der Lauf einen Shim braucht)

Die eingefrorene Probe ruft `rolldown({ input })` ohne Plugins. `pickups.ts`
importiert `*.json?raw` (Vite-Feature) und `worldfield.ts` ein PNG — beides kann
rolldown allein nicht laden (Bundle-Fehler `UNLOADABLE_DEPENDENCY`). Der Lauf
nutzt deshalb einen **Läufer-Shim außerhalb des Repos**
(`~/tmp/m11-render3d-pickups-kamerafacing/shim/`, ESM-Loader-Hook, der nur das
Modul `rolldown` durch einen Wrapper mit `?raw`-/Asset-Plugin ersetzt). Die
Probe selbst bleibt byte-identisch:

```
NODE_OPTIONS="--import file:///home/ai/tmp/m11-render3d-pickups-kamerafacing/shim/register.mjs" \
flock /home/ai/games/.lf-perf.lock node scripts/m11-pickups-facing-probe.mjs before|after
```

(wie `m11-render3d-pickups-probe.mjs` das mit eigenem rawPlugin macht — dort
gab es die PNG-Kante in `worldfield.ts` noch nicht.)

Belege: `~/games/.evidence/m11-render3d-pickups-kamerafacing/probe-before.json`,
`pickups-before-{gem,heart}-{0,45,90}.png`,
`pickups-before-kontaktbogen.png`; Commit-Kopie
`shots/abnahme/m11-pickups-facing-before.json` +
`shots/abnahme/m11-pickups-facing-before-kontaktbogen.png`.

### Kontaktbogen-Befund (3 Azimute)

0° Gem/Herz voll lesbar · 45° sichtbar schmal (Gem 32→21 px Breite, Herz 74→50)
· 90° **beide komplett aus dem Bild** (leere Kacheln). Exakt der Defekt-Typ aus
dem Powerups-Vorbild.
