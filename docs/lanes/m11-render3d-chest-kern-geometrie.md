# Lane m11-render3d-chest-kern-geometrie

**Ziel:** Den in `m11-render3d-post-truhen-kern` offen belegten AD-Defekt am
Truhen-**KERN** beheben — Ursache laut AD eindeutig die Truhen-Geometrie/-Albedo
in `src/render3d/chest.ts`, **nicht** der Post-Pass. Kein Post-Tuning, kein
Kamera-/Shot-Tuning, `post.ts`/`daynight.ts`/`main.ts`/`worldfield.ts`/
`billboards.ts`/`propsGltf.ts` unberuehrt.

Karten: #30124 (K1 Vorher-Probe), #30125 (K2 Geometrie), #30126 (K3
Albedo/Licht), #30127 (K4 Verifikation), #30128 (K5 Doku + Erhalt).

## Befund (uebernommen, nicht neu erfunden)

Vor-Lane `m11-render3d-post-truhen-kern`, Abschnitt „AD-Abnahme + Offene
Punkte", AD-Runde 2 (`--camera=play`, 1280×720, Sim-Moment 0,416 s, **3/5**):

| # | AD-Befund am Kern |
|---|---|
| a | Kern = hartes Rechteck **32×29 px #FFFFFF** (928 geclippte Pixel, 38 % des 50×46-Kern-ROIs) |
| b | kein 1–2-px heller Rim auf der Deckel-Oberkante |
| c | Lichtrichtung invertiert: Deckel(-Oberkante) ist die **dunkelste** Flaeche |
| d | keine Plankenfugen/Eisenbaender lesbar |

Ursache im Code: der Kern ist der `Lichtstrahl`-Part des Rezepts
(`assets/recipes/pickups/chest.json`, `open`, 0,22×0,38×0,22 m,
`lanternWhite (…, emissive)`) — im Bake ein **flaches `BoxGeometry`-Rechteck**
in `MeshBasicMaterial`, also ein ausgefuellter Weissblock ohne Falloff. Deckel,
Fugen und Baender existieren nur als grobe Boxen ohne Kontrastkante.

## Messaufbau (`scripts/m11-chest-kern-geometrie-probe.mjs`)

Identischer Aufbau wie die Vor-Lane (dist-Build, 1280×720, echte GPU-Kette,
`?sim=bind`, `debugOpenChest()` → echter Oeffnungs-Event, Aufnahme auf der
**Sim-Uhr** bei `tOpen + 0,400 s` = Ende des Burst-Fensters, LID 280 ms /
BURST 420 ms):

- `closeup`: `sight.setCamera("closeup")` + `setPose(x,z)`, Held versteckt
  (`?sightHideHero=1`) — Messpfad der **eingefrorenen** Kern-ROI
  x 440, y 240, 400×420 (168.000 px; 2,0 % Gate = 3.360 px > 250).
- `play`: normale Spiel-Kamera, Held sichtbar, keine Probe-API-Eingriffe
  (das vom AD gepruefte „Spielgeschehen"). Kern-ROI laut AD = 2.442 px
  (928 px = 38 %), Suchfenster x 380..940, y 220..640.

Varianten `live` (Post-Kette wie im Spiel) und `?post=0` (Scene-Render, ohne
Highlight-Schulter). **Wichtig fuer diesen Stand:** der Post-Fix der
Parallel-Lane (`HIGHLIGHT_PEAK_*` in `post.ts`) ist auf diesem Branch **nicht
gemerged** — `live` kappt den Weisspunkt schon durch `NIGHT_EXPOSURE` 0,85
(Luma-Max 239). Deshalb ist `?post=0` die physikalische Referenz fuer den
Weisspunkt; `live` wird parallel ausgewiesen (Brief K4: beide Werte, nicht am
Post-Fix vorbeimessen).

Weitere Metriken je closeup-Bild:
- **Rim-Profil** Deckel-Oberkante: steilste Zeilenkante im Band
  x 600..790, y 396..464 (Suchfenster 400..432); Rim = 2 Zeilen an der Kante,
  Deckelflaeche = 6..18 px darunter, `rimDelta` = Rim − Deckelflaeche.
- **Luma je Flaeche**: Deckel-Oberkante (Rim-Band), Deckelflaeche,
  Koerperfront (x 620..780, y 650..700).
- **play-Kern**: groesste 4-Nachbar-Komponente > 250 im Suchfenster → px + bbox.

Abnahme-Grenzen (K1 eingefroren, in K4 unveraendert): Kern-ROI >250 ≤ 2,0 %
(post0) · play-Kernblob ≤ 48 px und bbox ≤ 10×12 px (kein 32×29-Rechteck) ·
Rim ≥ 1 px mit Δ ≥ 10 Luma · Oberkante > Deckelflaeche > Koerperfront.

## K1 — Vorher-Messung (echte GPU, 0 JS-Fehler)

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
kein SwiftShader. Sim-Phase 0,417 s. Beleg:
`~/games/.evidence/m11-render3d-chest-kern-geometrie/chest-kern-geometrie-vorher.json`
(+ 4 PNGs), Abnahme-Bilder in git:
`shots/abnahme/m11-chest-kern-geometrie-vorher-closeup-1280x720.png` und
`-vorher-play-1280x720.png` (jeweils `?post=0`, damit das Weiss sichtbar ist).

| Bild | Luma-Max | >250 Ganzbild | Kern-ROI >250 | ROI-Mittel | p95 |
|---|---|---|---|---|---|
| closeup live | 239 | 0,00 % | **0,00 %** | 169,26 | 217 |
| closeup post0 | 255 | 0,73 % | **7,98 %** (13.406 px) | 147,67 | 255 |
| play live | 239 | 0,00 % | 0,00 % | 104,08 | 141 |
| play post0 | 255 | 0,73 % | 0,73 % | 65,43 | 113 |

| play-Kern (`post0`) | px | bbox | Anteil AD-Kern-ROI |
|---|---|---|---|
| VORHER | **856** | **32×29 px** bei (616,361) | **35,1 %** |

| closeup `post0` | Wert |
|---|---|
| Deckel-Oberkante (Zeilenkante) | y 419 (Sprung +38,6 Luma) |
| Rim-Band | 2 px, Mittel **210,53** |
| Deckelflaeche (6..18 px darunter) | Mittel **208,39** |
| **rimDelta** | **+2,14 Luma** (kein lesbarer Rim, Gate Δ ≥ 10) |
| Koerperfront | Mittel **95,92** |

Damit sind die AD-Befunde (a) und (b) exakt reproduziert (32×29-Rechteck,
Rim-Delta 2 Luma). (c)/(d) zeigen sich im Bild: die Deckel-Oberkante ist ein
19-px-Streifen `srgb(101,59,53)` (Luma ≈ 76) ueber der hellen Deckelflaeche
`srgb(255,230,150)`; Plankenfugen fehlen, die Eisenbaender sind
`blueGrey` auf `emberBrown` ohne Hellkante (Kontrast < 15 Luma).

## Hebel (K2 Mechanik, K3 Licht) — nur `src/render3d/chest.ts`

**Warum Pixel-Ebene?** Die Truhe wird als 128-px-Zelle gebacken (Ortho-Front,
164 px/m ≈ 6 mm/px) und als Billboard gezeichnet. Rim, Fugen und Baender sind
1–2 px — auf Mesh-Ebene < 1 px und wuerden wegfallen. Der Hebel ist deshalb
ein deterministischer Detail-Pass `applyChestDetail()` auf der gebackenen
Zelle (reine Pixelregeln, keine Zeit-/Zufallsabhaengigkeit, node-testbar):

| Hebel | Regel | Ziel |
|---|---|---|
| `CHEST_DETAIL.rimRows = 2` + Fase-Zeile | oberste 2 Zeilen der Silhouette `lantern`, 1 px darunter `emberShadow` | Rim 1–2 px, klar abgesetzte Deckel-Oberkante |
| Kern-Stufen `coreMidFrom 0,55` / `coreTopFrom 0,86` / `coreMidWidth 0,5` / `coreTopWidth 0,14` | alter `lanternWhite`-Block wird zeilenweise verengt: `amber` → `lantern` → `lanternWhite`, Aussenkante 1 px `flame` | gestufte Flamme statt 32×29-Weissblock; nur die Spitze bleibt > 250 |
| `seamAt [0,70; 0,84]` | 2 Zeilen `emberShadow` quer, nur ueber Holz (Metall/Beschlag ausgespart) | Plankenfugen |
| Eisenbaender | 1 px `mist` an der linken Kante jedes `blueGrey`-Laufs | Materialkontrast statt schwarzem Streifen |
| `lidLitMix` (K3) | Deckelflaeche Richtung `flameBright` mischen statt multiplizieren | Deckel = Lichtseite, R clippt nicht (sonst „gluehende Platte“) |

Der zurueckgenommene Strahlbereich wird mit dem **Holzton derselben Zeile**
hinterlegt (nicht Alpha 0) — der Bake hat dort nur den Strahl gerastert, ein
Loch in der Silhouette waere die Folge. Ein Unit-Test pinnt genau das
(`countOpaque` vor/nach gleich).

## K2 — Geometrie (gleiche Probe wie K1, echte GPU, 0 JS-Fehler)

Messung zusaetzlich **im Atlas** (deterministisch, Kamera-unabhaengig — die
Zelle IST die Truhen-Geometrie): Rim = oberste 2 Zeilen der offenen Zelle,
Deckelflaeche = 4..14 px darunter, Koerperfront = 72..86 % der Hoehe.

| Metrik (Kern-ROI 168.000 px, closeup) | VORHER | K2 | Gate |
|---|---|---|---|
| Kern-ROI > 250 (`post0`) | **7,98 %** | **0,19 %** | ≤ 2,0 % PASS |
| Kern-BBox closeup | 111×129 px | **10×18 px** | ≤ 20×30 PASS |
| play-Kern (AD-ROI 2.442 px) | 856 px / **32×29** (35,1 %) | **12 px / 3×4** (0,49 %) | ≤ 48 px PASS |
| Atlas: Rim-Zeilen Luma | 69,4 (Rand, kein Rim) | **216,4** | — |
| Atlas: Deckelflaeche Luma | 61,9 | 61,9 | — |
| Atlas: `rimDelta` | 7,5 | **154,4** | ≥ 30 PASS |
| Atlas: `lidVsBody` (Licht, K3) | −1,9 | −0,2 | ≥ 5 **FAIL (K3)** |

Belege: `~/games/.evidence/m11-render3d-chest-kern-geometrie/`
(`chest-kern-geometrie-vorher.json`, `chest-kern-atlas-vorher.png`,
`chest-kern-geometrie-nachher.json` [K2-Stand], `chest-kern-atlas-nachher.png`),
Atlas-Sicht: `~/tmp/m11-render3d-chest-kern-geometrie/atlas-k2.png`
(4×: 2-px-Rim gelb, Fugen, Baender-Hellkante, 3-stufige Flamme).

**Rest-Befund K2 → K3:** die Deckelflaeche ist noch so dunkel wie der
Koerper (Lichtrichtung invertiert, AD-Befund c) — das ist die Albedo-Aufgabe
von K3 (`lidLitMix`).

## K3 — Licht/Albedo (nur `chest.ts`, `post.ts` unangetastet)

`CHEST_DETAIL.lidLitMix = 0,6`: die Deckelflaeche des geoeffneten Deckels wird
Richtung `flameBright` **gemischt** (nicht multipliziert — sonst clippt R und
die Flaeche liest als gluehende Platte). Damit ist die Deckel-Oberkante
(Rim) die hellste Flaeche, die Deckelflaeche liegt klar ueber der
Koerperfront, und der Weissblock bleibt weg.

Atlas-Messung (deterministisch, offene Zelle):

| Metrik | VORHER | K2 (nur Geometrie) | K3 (final) | Gate |
|---|---|---|---|---|
| Rim-Zeilen Luma | 69,4 | 216,4 | **216,4** | — |
| Deckelflaeche Luma | 61,9 | 61,9 | **121,7** | — |
| Koerperfront Luma | 63,8 | 62,1 | **62,1** | — |
| `rimDelta` (Rim − Deckel) | 7,5 | 154,4 | **94,7** | ≥ 30 **PASS** |
| `lidVsBody` (Deckel − Koerper) | **−1,9** | −0,2 | **+59,5** | ≥ 5 **PASS** |

Lichtrichtung damit physikalisch plausibel: Rim (216) > Deckelflaeche (122) >
Koerperfront (62) — vorher war die Deckelflaeche die dunkelste Flaeche.

## K4 — Verifikation (gleiche Probe, echte GPU, 0 JS-Fehler)

Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` in
allen 4 Varianten, `errors: []`, Sim-Phase 0,400 s (closeup) / 0,45–0,48 s
(play, Kamera folgt dem Held). **`live` kappt den Weisspunkt auf diesem
Stand weiterhin (kein Post-Fix gemerged): Luma-Max 236, `live` > 250 = 0 %.
Die physikalische Referenz ist `?post=0`; beide Werte stehen unten, es wird
nicht am Post-Fix vorbeigemessen.**

| Metrik (1280×720) | VORHER | NACHHER | Gate | Urteil |
|---|---|---|---|---|
| Kern-ROI > 250 (`closeup`, `post0`) | **8,18 %** (13.742 px) | **0,17 %** (286 px) | ≤ 2,0 % | **PASS** |
| Kern-BBox `closeup` (`post0`) | 112×123 px | **9×18 px** | ≤ 20×30 | **PASS** |
| play-Kern (`post0`, AD-ROI 2.442 px) | **900 px / 33×29** (36,9 %) | **8 px / 2×4** (0,33 %) | ≤ 48 px | **PASS** |
| play-Kern (`live`) | 0 (> 250 gekappt) | 0 (gekappt) | Info | — |
| Atlas `rimDelta` (Rim − Deckel) | 7,5 | **94,7** | ≥ 30 | **PASS** |
| Atlas `lidVsBody` (Licht) | −1,9 | **+59,5** | ≥ 5 | **PASS** |
| Bild-Rim (Spaltenfenster x 680..720, `closeup post0`) | 0 Spalten | **38 Spalten**, Δ **99,4** Luma | ≥ 1 px / Δ ≥ 40 | **PASS** |
| Luma-Max `closeup live` | 236 | 236 | — | unveraendert (kein Post) |
| Luma-Max `closeup post0` | 255 | 255 | — | — |
| Ganzbild-Mittel `closeup post0` | 109,66 | 88,62 | — | dunkler (weniger Weissflaeche) |
| p95 `closeup`-ROI | 255 | 239 | — | Spitze entlastet |
| Ganzbild-Mittel `play open` | 29,10 | 29,09 | Δ ≤ +3 | **PASS** (Nacht-Stimmung nicht aufgehellt) |
| JS-Fehler | 0 | **0** | 0 | **PASS** |

Belege: `~/games/.evidence/m11-render3d-chest-kern-geometrie/` —
`chest-kern-geometrie-vorher.json`, `chest-kern-geometrie-nachher.json`,
`chest-kern-atlas-vorher.png`, `chest-kern-atlas-nachher.png`, je 4 PNGs
(`-<camera>-<live|post0>-1280x720.png`).

**AD-Shots in git (echte GPU):**
`shots/abnahme/m11-chest-kern-geometrie-closeup-1280x720.png` (`live`),
`-closeup-post0-1280x720.png` (`?post=0`, zeigt den Kern / das Weiss),
`-play-1280x720.png` (Spielgeschehen, `live`, der AD-Blick),
`-play-post0-1280x720.png` (Spielgeschehen, Szene ohne Post-Schulter).
Vergleich VORHER: `-vorher-closeup-1280x720.png`, `-vorher-play-1280x720.png`.

Sicht (2–4× nearest, nicht verzerrt): Deckel-Rim 1–2 px hell an der
Deckel-Oberkante, Fase darunter, Kern als 3-stufige Flamme mit weisser Spitze,
2 Plankenfugen auf der Front, Eisenbaender mit 1-px-Hellkante, Schloss lesbar.
Kein 32×29-Weissblock mehr.

## K5 — Erhalt + Gates

| Tor | Beleg | Ergebnis |
|---|---|---|
| `npx tsc --noEmit` | rc=0 | **PASS** |
| `npm run build` | rc=0 | **PASS** |
| volle Suite | `npx vitest run` → **504 Dateien / 5168 Tests** | **PASS** |
| Truhen-Tests (19 Dateien, 192 Tests: stage, live-wiring, open-moment, reward, sim-bind/port, reveal …) | 19/19 | **PASS** |
| Neuer Test `tests/render3d-chest-kern-geometrie.test.ts` | 8/8 (Kern-Silhouette, keine Alpha-Loecher, Rim, Fugen, Baender, Rezept-Erhalt, Konstanten-Pin) | **PASS** |
| Truhe oeffnet weiterhin (echte Kette) | Probe: `chain.ok=true`, `opens=1`, `liveState {live:1, spawned:1, opened:1}` | **PASS** |
| ChestStage-Metriken | `CHEST_OPEN_LID_MS/BURST/TTL`, `CHEST_STAGE_CAPACITY`, `CHEST_CELL_PX`, `FX_CHEST_RAMP` unveraendert (kein Edit an der State-Maschine; Pins der 19 Truhen-Tests gruen) | **PASS** |
| 0 JS-Fehler | `errors: []` in allen 4 Varianten | **PASS** |
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader | **PASS** |
| Dateien im Bereich | nur `src/render3d/chest.ts`, `tests/render3d-chest-kern-geometrie.test.ts`, `scripts/m11-chest-kern-geometrie-probe.mjs`, `docs/lanes/…`, `shots/abnahme/…` | **PASS** |

Der Emissive-Vertrag des Rezepts bleibt: der Strahl-Part ist weiterhin
`lanternWhite (…, emissive)`; der Detail-Pass formt ihn nur (3 Stufen + Falloff)
statt ihn zu ersetzen. Tri-Budget unveraendert (keine neuen Mesh-Teile:
closed 144, open 120 ≤ 224).

## Offene Punkte / Anschluss

1. **Post-Lane-Wechselwirkung (wichtig fuer den Merge):** Auf diesem Branch ist
   die Highlight-Schulter aus `m11-render3d-post-truhen-kern` nicht gemerged —
   `live` kappt den Weisspunkt bei 236. `?post=0` ist die Referenz. Nach dem
   Merge ist zu erwarten: der Live-Frame traegt den (jetzt kleinen) Kern wie
   der Scene-Render, d. h. `closeup live > 250 ≈ 0,17 %`. **Die alte K1/K3-Grenze
   dieser Post-Lane (`ROI > 250 ≥ 2,0 %`) ist damit nicht mehr erfuellbar —
   sie war an den 32×29-Weissblock gekoppelt, den diese Lane bewusst entfernt
   (AD-Vorgabe ≤ 2 %).** Der Post-Lane-Gate muss auf den neuen Kern (Spitze
   286 px im Closeup-ROI, 8 px im play-Frame) neu bezogen werden; ihre
   Schulter bleibt am kleinen Kern genauso wirksam (Neutralitaets-Gate).
   Nicht in dieser Lane loesbar (`post.ts` tabu).
2. **AD-Befund 5 („Kantenrampen durch harte Pixelkanten ersetzen, Palette
   quantisieren“)** ist nur teilweise erledigt: die Bake nutzt weiterhin
   Toon-Licht (3 Stufen) → die Zellfarben sind beleuchtete, nicht exakte
   Palettenwerte (wie in allen anderen Bake-Klassen). Die neuen Details
   (Rim/Fugen/Baender/Kern) sind exakte Palettenfarben. Eine vollstaendige
   Post-Quantisierung der Truhe waere ein eigener Hebel (Bake-Licht auf
   Palette mappen) — nicht noetig fuer die AD-Tore dieser Lane.
3. **AD-Befund 6 (Framing im Closeup, Truhe ≈ 40 % Bildhoehe = als Prop zu
   dominant)** bleibt offen: das ist Kamera-/Shot-Framing (`main.ts`/CAM_SETUP)
   und im Briefing ausdruecklich nicht Teil dieser Lane.
4. Die Bild-Rim-Messung (Spaltenfenster x 680..720) ist bei ±1 px
   Kantenverschiebung (Scale-Pop der Oeffnungsphase) rauschig (0–41 Treffer,
   Rim-Delta 80–139). Deshalb ist das **Rim-Gate im Atlas** verankert
   (deterministisch, 2 px Rim, Δ 94,7); der Bild-Wert ist Sicht-Beleg.




