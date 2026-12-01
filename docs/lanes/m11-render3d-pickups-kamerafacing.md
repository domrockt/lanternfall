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

## K1 — Fix Gems: Kamera-Facing über Kamera-Erfassung (#33905)

`src/render3d/pickups.ts`:

1. **Kamera-Quelle ohne Aufrufer-Änderung** — Konstruktor setzt
   `mesh.onBeforeRender = (_r, _s, camera) => { this.lastCamera = camera; }`
   (Muster `billboards.ts:1156-1165` „Muss 4", kein Alloc im Frame; der Mesh
   existiert ab Start mit `count = 0` und ist `frustumCulled = false`, die
   Kamera ist also vor dem ersten Pickup erfasst).
2. **Rotation** — `render(lantern, time, camera?)`: `cam = camera ?? lastCamera`,
   `face = faceQ.copy(cam.quaternion)` (Scratch-Quaternion, je Frame einmal)
   bzw. `this.q` (Identität, Legacy-Stand) ohne Kamera.
3. **Instanz-Loop** — `mat4.compose(pos, face, scale)` statt `(pos, this.q, …)`.
   Position/Skala-Berechnung unverändert (compose-Semantik: Rotation berührt
   Translation nicht).

Kein neuer Draw-Call, keine neue Textur, keine zweite Render-Ebene, kein
Boden-Ribbon. Park-Slots (Konstruktor + Ende von `render()`) bleiben Identität
mit Skala 0,001 auf `PARK_M` — unsichtbar, bewusst nicht angefasst.

### Zwischenmessung nach K1 (Probe, Modus `after`)

Alle Instanzen (Gem, Herz, Elite) stehen jetzt aus jedem Azimut frontal:

| Azimut | Gem H/B (px) | Herz H/B (px) | Elite H/B (px) |
|---|---|---|---|
| 0° | 31 / 32 | 75 / 74 | 104 / 99 |
| 45° | 31 / 32 | 75 / 74 | 104 / 99 |
| **90°** | **31 / 32** | **75 / 74** | **104 / 99** |
| 90° ohne Kamera-Arg (onBeforeRender-Fallback, main.ts-Pfad) | 31 / 32 | – | – |

Seitenhöhe/Frontalhöhe: **100 %** für Gem, Herz und Elite (Tor ≥ 80 %: PASS);
Seitenhöhe 31 px / 75 px (> 0: PASS). Kosten: Draw-Calls **1 → 1**, Texturen
**1 → 1**, p95-CPU-Frame-Zeit **0,1 → 0,1 ms** (Δ 0), Verhaltens-Fingerprint
**identisch** (Gems/Herzen nach 120 Ticks fixer Seed bitgleich), 0 JS-Fehler,
Renderer gültig.

**G7-Ausreißer Herz @45° (ehrlich):** 73 px (vorher) → 75 px (nachher), also
**+2 px** statt der im Briefing geforderten ±1 px. Ursache ist die Perspektive
der **flachen** Plane vor dem Fix, keine Größen-/Verzerrungsänderung: die
Herz-Silhouette ist 74 px breit, ihre Randspalten liegen bei 45° um
±0,32 m in der Tiefe versetzt; bei 6 m Kameraabstand und 37 px Halbhöhe
verschiebt das die Randzeilen um 37 px · 0,32/6 ≈ 2 px. Beim Gem (15 px
Halbhöhe) ist derselbe Effekt 0,8 px → gemessen +1 px. Nach dem Fix ist 45°
exakt frontal (75 px = Frontalwert), Breite 74 px = Frontalbreite — **keine
Verzerrung**, die Abweichung ist der alte perspektivische Randfehler. Gate
bleibt unverändert auf ±1 px stehen (kein Nachtunen der Assertion).

Belege: `~/games/.evidence/m11-render3d-pickups-kamerafacing/probe-after.json`
+ `pickups-after-{gem,heart}-{0,45,90}.png` + Kontaktbogen; Commit-Kopie
`shots/abnahme/m11-pickups-facing-zwischen-k1.json`.

## K2 — Herzen + übrige flache Pickup-Billboards derselben Datei (#33906)

**Befund: kein zweiter Code-Hebel vorhanden.** `src/render3d/pickups.ts` hat genau
drei `mat4.compose`-Stellen:

| Zeile | Stelle | Rotation | sichtbar |
|---|---|---|---|
| 506 | Konstruktor-Park (alle Slots) | `this.q` (Identität) | nein (`PARK_M`, Skala 0,001) |
| 686 | **Instanz-Loop** — Gems (alle 3 Stufen), **Elite-Zelle**, **Herzen** | `face` (Kamera) | ja |
| 696 | Re-Park der Slots ≥ `total` | `this.q` (Identität) | nein |

Herz und Elite unterscheiden sich im Loop **nur** in `cell`/Höhe
(`PICKUP_CELL_HEART`, `PICKUP_CELL_ELITE`), die Matrix kommt aus derselben
`compose`-Zeile — der K1-Fix deckt sie mit ab (kein Sonderpfad, keine
Gruppen-Ausnahme). Die beiden Park-Matrizen sind unsichtbar und bleiben
absichtlich Identität (Determinismus der geparkten Slots unverändert).

Messung derselben Probe (`after`) für die beiden Nicht-Gem-Zellen, alle drei
Azimute: **Herz 75×74 px, Elite 104×99 px — bei 0°, 45° und 90° identisch**
(Seitenverhältnis 100 %). Vorher: 0 px bei 90° (K0-Tabelle).

Kamera-Erfassung ohne Loch: der Pickup-Mesh existiert ab Konstruktion mit
`count = 0`, `frustumCulled = false` und `renderOrder = 2`; `onBeforeRender`
läuft also ab dem ersten gezeichneten Frame — vor dem ersten möglichen Drop ist
`lastCamera` gesetzt. Ein identity-Frame beim Weltstart ist damit ausgeschlossen
(im Spiel unkritisch, weil ohne Pickups nichts zu sehen wäre).

Keine Code-Änderung in K2 nötig; Beleg = K1-Messung + Code-Audit oben.

## K3 — Regressionstest `tests/render3d-pickups-kamerafacing.test.ts` (#33907)

8 Tests, alle grün; **Gegenprobe: auf dem Vor-Fix-Stand (Commit 049e1afbd,
`pickups.ts` zurückgetauscht) schlagen 6/8 fehl** — der Test pinnt den Defekt
also wirklich, er läuft nicht nur mit:

| Test | Pin |
|---|---|
| Normale ∥ Blickrichtung | Gem klein/mittel/groß + Herz + Elite (7 Instanzen), 0°/45°/90°, \|dot\| ≥ 0.999 |
| Sichtbarkeit 90° | projizierte Quad-Breite bei 90° ≥ 80 % der Frontalbreite und > 0 px (Vor-Fix: ~0) |
| Erhalt | Position/Skala/Park-Slots bitgleich mit/ohne Kamera; Weltposition = `pxToM(Gem)`; Höhe = `pickupHeightM(cell)` |
| Determinismus | gleicher Kamera-Zustand + Zeit → bitgleiche `instanceMatrix`; 2 unabhängige Layer identisch; anderer Winkel ⇒ andere Matrix |
| onBeforeRender-Fallback | `render()` OHNE Kamera-Arg (main.ts:1703) wird kameragerecht |
| Kosten | 1 InstancedMesh in der Szene, 1 Material, Uniforms `uAtlas/uLantern/uTime` (keine neue Textur), Kapazität 120 |
| Verhalten bitgleich | 90 Ticks, fixer Seed, DEATH(inkl. Elite)/CHEST/BOSS: Gem-Felder + Herzen identisch mit/ohne Kamera-Rendering |
| Herz-/Elite-Zelle | Herz-Instanz trägt Kamera-Quaternion und Zellhöhe 0,9 m |

Numerische Schranken kommen aus Float32-Instanzmatrizen (`toBeCloseTo(…, 6)`,
also < 1e-6 relativ — weit unter jeder sichtbaren Abweichung).

`npx tsc --noEmit` rc=0 · `npm run build` rc=0 · `npm test` **562 Dateien /
6071 Tests grün** (4 Pickup-Bestandsdateien unverändert grün).

## K4 — NACHHER-Belege, AD-Urteil, Doku (#33908)

Finaler Lauf der eingefrorenen Probe (Modus `after`, KEIN Skript-Edit nach K0;
zwei unabhängige Läufe liefern bitgleiche Zahlen). Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler.

| Azimut | Gem H/B (px) | Herz H/B (px) | Elite H/B (px) | vorher (Gem/Herz H) |
|---|---|---|---|---|
| 0° | 31 / 32 | 75 / 74 | 104 / 99 | 31 / 75 |
| 45° | 31 / 32 | 75 / 74 | 104 / 99 | 30 / 73 |
| **90°** | **31 / 32** | **75 / 74** | **104 / 99** | **0 / 0** |
| 90° ohne Kamera-Arg (main.ts-Pfad) | 31 / 32 | – | – | 0 |

| Gate | Ergebnis |
|---|---|
| Renderer gültig (G1) | PASS — ANGLE Intel, kein SwiftShader/llvmpipe |
| 0 JS-Fehler (G2) | PASS |
| Instanz-Zahl je Szene (G3) | PASS — gem 1, heart 1, elite 3, fallback 1 |
| Seitenhöhe 90° > 0 px + ≥ 80 % frontal (G6) | **PASS — 100 % bei Gem, Herz, Elite; Fallback 31 px** |
| Draw-Calls / Texturen (G8) | **PASS — 1 → 1 / 1 → 1 (+0)** |
| p95-CPU-Frame-Zeit (G9) | **PASS — 0,1 → 0,1 ms (Δ 0; Chrome quantisiert auf 0,1 ms)** |
| Verhaltens-Fingerprint (G10) | **PASS — bitgleich** |
| 0°/45° Höhe ±1 px (G7) | Gem PASS (0/ +1 px) · **Herz 45° +2 px** — Ursache = Perspektive der flachen Plane vor dem Fix (Rechnung K1), keine Verzerrung; Gate NICHT angepasst |
| Sanity „frontal ≥ 60 px" (G4) | **FAIL als Spezifikationsfehler** — Schwelle war auf Quad-Höhe geschätzt; Gem-Silhouette ist konstruktiv 31 px (11/32 Texel). Im JSON sichtbar, nicht weggerechnet |

Abnahme-Belege (git): `shots/abnahme/m11-pickups-facing-after.json`,
`m11-pickups-facing-{gem,heart}-{0,45,90}.png`,
`m11-pickups-facing-kontaktbogen.png`, `m11-pickups-facing-ad-{gem,heart}-3azimut.png`
(3× nearest vergrößerte Crops); Vorher: `m11-pickups-facing-before.json` +
`-before-kontaktbogen.png`. Vollbelege:
`~/games/.evidence/m11-render3d-pickups-kamerafacing/`.

### AD-Urteil — **FAIL 3,0/5** (Schwelle 3,5) · Fix selbst PASS

AD-Runde auf den 3-Azimut-Crops (`m11-pickups-facing-ad-{gem,heart}-3azimut.png`,
3× nearest):

| Kriterium | Gem | Herz |
|---|---|---|
| Lesbarkeit als Objekt auf #0a0e16 | 4 | 1,5 (liest als Zwiebel/Laterne) |
| Silhouette unverzerrt | 4,5 | 2 (Rechteck-Deckel oben, flache 15-px-Kante unten) |
| Winkel-Gleichheit über 3 Azimute | 5 (0 px Diff) | 4 (Körper stabil, Randpixel wandern) |
| Palette-/Pixeldisziplin | 2,5 | 2 |
| **Gesamt** | **3,5** | **2,5** |

AD-Liste: „muss neu: — · ok: **Kamerafacing-Quaternion, Größenkonstanz,
Draw-Call-Budget** · nachbessern: Herz-Silhouette (Deckel/Bodenring fressen die
Spitze), freistehende Halo-Blöcke, PAL-Nachweis".

**Einordnung (wichtig für den Merge):** Die drei Nachbesserungs-Punkte sind
**vorbestehende Sprite-Optik**, nicht Folge dieser Lane:
- Die Herz-Zeichnung (`drawHeart`) ist unverändert — Vorher- und Nachher-Messung
  bei 0° sind identisch (75 px), und `git diff` dieser Lane berührt nur die
  Rotations-Zeile + Kamera-Erfassung in `render()`, keine Zeichenfunktion.
- Die „freistehenden Blöcke" sind die im Atlas gezeichneten Glow-/Glint-Pixel
  (`drawHeart`: Halo-Ring `P(1/14/0/15, …)` außerhalb der Silhouette, 2 blinkende
  `lanternWhite`-Glints); bei 3× liest ein 1-px-Atlas-Pixel als 3×3-Block. Die
  Probe-BBox misst sie mit (Herz 74 px breit, Körper ≈ 57 px) — für den
  Vorher/Nachher-Vergleich ist das dieselbe Basis.
- „Keine Farbe ist ein PAL-Wert" betrifft den **Render-Pfad der Probe**, nicht den
  Atlas: die Zeichenfunktionen schreiben ausschließlich `css(C.*)` /
  `fxLightIndex(...)` (`drawGem`/`drawEliteGem`/`drawHeart`), der Toon-Shader
  wendet danach `pow(rgb, 2.2) * light * tint` an (dokumentiert, gilt für alle
  v2-Billboards inkl. der mit 4,5 abgenommenen Powerups); die Probe rendert ohne
  Post-Pipeline/Quantisierung.

Damit ist das Lane-Ziel (Sichtbarkeit/Kamerafacing) AD-seitig **bestätigt**
(alle drei Fix-Kriterien „ok"), die Gesamtnote fällt wegen der Herz-Sprite-Optik.
Folgekarte für die Herz-Optik: **#33909** (backlog, Pixel-Art, mit den
AD-Zahlen). Kein Rollback nötig.

### Echter Entry-Pfad (`?r=three&sim=bind`, Ad-hoc-Check in `~/tmp`, nicht committet)

Zusätzlich zum Probe-Fallback im echten Spiel-Entry gemessen (dist-Build dieser
Karte, 1280×720, Playwright): natürlicher Gem-Drop nach dem Sim-Kampf,
`__lf3dPickups.mesh.count = 1`, Kamera-Rig des Spiels (Quaternion
`(0, 0.9096, 0.4155, 0)` — Yaw + Pitch, also NICHT horizontal), pro Instanz
`|dot(Plane-Normale, Kamera-Blickrichtung)| = 1.000` → das Pickup steht exakt
frontal, **ohne dass `main.ts` eine Kamera übergibt** (onBeforeRender-Pfad).
0 JS-Fehler. Beleg: `~/games/.evidence/m11-render3d-pickups-kamerafacing/`
(`entry-live-check.json`, `entry-live-pickups.png`).

### Nicht gebaut / offen

- Kein In-Game-90°-Shot: die Spielkamera steht fest (kein seitlicher Azimut im
  laufenden Spiel) — der Defekt-/Fix-Beleg kommt aus der Probe (0→31 px) und dem
  Entry-Check oben. Kein Entry-/Binding-/Licht-Default berührt,
  `main.ts`/`hud.ts`/`fx.ts`/`groundFx.ts` unverändert.
- **Ein Frame Verzug** der `onBeforeRender`-Erfassung (wie billboards.ts „Muss 4"):
  bei stehender Kamera exakt; bei Kamera-Schwenk richtet sich das Billboard einen
  Frame später aus (bei 0,1 ms Frame-Zeit nicht sichtbar). Wenn `main.ts` später
  `pickups.render(..., camera)` übergibt, ist der Verzug weg — Signatur ist dafür
  schon vorbereitet (optionaler 3. Parameter).
- Die im Probe-Kopf fixierte Sanity-Schwelle G4 (60 px) und die ±1-px-Toleranz
  G7 (Herz 45°) bleiben als **dokumentierte Abweichungen** stehen; beide sind
  Spezifikations-/Toleranzfehler, keine Sichtbefunde (Nachweis oben).
