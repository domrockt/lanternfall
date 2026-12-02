# Lane m11-assets-moor-queen-bruecke — moor_queen: v1-Brücke (×2 nearest) → Forge-Atlas

Stand: 2026-12-02. Branch `m11-assets-moor-queen-bruecke`, Worktree
`/home/ai/games/lf-lanes/m11-assets-moor-queen-bruecke`.
Belege: `~/games/.evidence/m11-assets-moor-queen-bruecke/`. Board: #36298–#36301.

## Auftrag (belegt)

`src/render3d/bosses.ts:11-13` führt moor_queen als **v1-Silhouette, ganzzahlig ×2
nearest** (`V1_UPSCALE = 2`, `V1_SRC_SIZE.moor_queen = 56`) gegen die 3 Forge-Bosse
mit Zelle 128 px. Bei der Geräte-/Native-Stufe 2560×1600 entsteht dadurch ein
nicht-ganzzahliger Anzeige-Faktor (2,55–3,19× laut `bosses.ts:63-67`). Der Austausch
ist ausdrücklich nur über `bridge.json` + Atlas-Datei vorgesehen (kein Code-Edit).

Neuer Hebel seit 2026-12-01: die Schmiede kennt `move: "hop"` (rig-freier Körper +
Hop/Squash-Loop für Bodentiere wie Kröte/Slime — `assetforge.py --help`). Damit ist
die frühere B1-Blockade (Biped-Rig stellt die Kröte auf; Vierbeiner `NOT_ANIMATED`)
umgehbar, ohne neues Asset-System/Shader.

## K0 — Ist-Beleg (Karte #36298) — DONE

Probe: `scripts/m11-moor-queen-bruecke-probe.mjs --label before`
(echter Game-Entry `src/render3d/index.html?sim=bind&probe=1`, Boss-Slot 0 via
`__lf3d.bosses.spawn(0)`, Bildhöhe aus `__lf3d.kamera.figures()`).

| Viewport | Pfad/Flags | quadHpx | Faktor vs. Zelle 112 | Faktor vs. Quelltexel 56 | heightM | dist |
|---|---|---|---|---|---|---|
| 1280×720 | `?sim=bind&res=host&probe=1` (Default-Auslieferung 720p) | 114,3 px | 1,021× | **2,041×** | 2,5 | 25,53 m |
| 2560×1600 | `?sim=bind&res=native&probe=1` (Geräte-Stufe) | 253,8 px | 2,266× | **4,532×** | 2,5 | 25,43 m |

- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — iGPU,
  kein SwiftShader. 0 JS-Fehler (beide Läufe + Visual-Pass).
- **Der Faktor vs. Zelle ist bei der Brücke irreführend** (112 = 2×56): erst der
  Quelltexel (56 px) zeigt die ×2-Brücke — 2,04× bei 720p, 4,53× bei 1600p, beides
  nicht-ganzzahlig. Ziel-Forge (128er-Zelle): Faktor vs. Zelle 0,89× bzw. 1,98×.
- Belege: `before.json`, `before-1280x720.png`, `before-2560x1600.png`,
  `before-visual-moor_queen-1280x720.png`, `before-visual-moor_queen-2560x1600.png`,
  Vergleichsbasis `before-kontakt.png` (Crop 4×/2× nearest).
- Hinweis: `pixelBBox` im JSON ist nur eine grobe Gegenprobe (Scan um den
  Fußpunkt; helle Boden-/Lichtpixel können die Box aufblähen) — Gate ist die
  NDC-Projektion aus `figures()`.

## K1 — Atlas-Bake (Karte #36299) — Atlas + Manifest stehen

**Befund vorweg (belegt):** Die Schmiede (Doms PC) ist offline. `~/.assetforge/queue/`
enthält seit 07:06 nur `20261202-070631-boss-moor-queen-b4cf` (Rezept mit `move: hop`,
`px 512`), `running/` ist leer, `done/` endet am **2026-12-01 16:21Z** (`toad-de5c`).
Ein neuer Forge-Render des Rezepts ist damit in diesem Lauf nicht möglich.

**Ersatzweg (kein neues Asset-System, kein neuer Shader):** Atlas-Bake aus der bereits
art-director-abgenommenen Forge-GLB `20261130-115630-moor-queen-85e3` (Prop der Lane
`m11-assets-moorkoenig-prop-anim`, AD 4,25/5). Werkzeug: neu
`scripts/m11-moor-queen-bruecke-bake.mjs` (headless Chromium, Intel-iGPU
`Mesa Intel(R) Graphics (RPL-S)`, kein SwiftShader):

- 8 Richtungen × 8 Frames, Zelle **128 px**, 1024², **Zeile = Richtung (d0 = zur
  Kamera), Spalte = Frame** — exakt die Konvention, die `bosses.ts:1221-1222`
  (`col = (dir*8+frame)%8`, `row = dir`) erwartet. Der erste Bake schrieb die Zelle
  transponiert (x=dir, y=frame → in-game falsche Richtung/Frame-Paare); Fix in `7b461ba3f`.
- Frames = Hop/Squash-Loop aus dem Rezept (`hop_amp 0,1` → 0,25 m, `squash 0,12`),
  als **cos-Kurve über alle 8 Frames** (8 klar verschiedene Posen, kein 5-Frame-Stillstand
  wie bei `max(0,sin)`) plus ±2,5° Gier-Wackeln; der Moos-Sockel liegt in einem
  **Sockel-Band (11 % der Zellhöhe) unter dem Figuren-Frame**, die Figur füllt 0,90
  der Zelle (Median 102 px, bone_lord 111 px).
- Albedo: Paletten-Snap auf `src/palette.ts` mit **eingeschränkten Familien** (kein
  Knochen/Dunst/Stahl, untere Zellhälfte nur Moos+Nacht) — ohne diese Einschränkung
  entstanden weiße und rote Sprenkel auf Körper und Moos-Sockel (Bake 1/2, verworfen).
  **Glut/Gold (PAL 18–22) ist nur in der Kronen-Zone (obere 34 %)** erlaubt; sonst
  wurde die helle Bruststelle der GLB gelb-orange und glühte als Emissive-Maske
  (Bake 3/4, verworfen).
- Belichtungs-Lift 1,85 vor dem Snap (der Boss-Shader rechnet `pow(c,2.2)·light` und
  gibt ohne Gamma-Encode aus; ohne Lift rendert die Figur fast schwarz).
- Normal-Pass (view-space, 2×2-Box → 512²) + Emissive-Maske (Glut/Gold-Familie → 512²).

**Dateien (committet `018b0b2ed`/`3c18147a0`):** `public/v2/bosses/moor_queen/atlas.png` (1024²,
164 208 B), `atlas_normal.png` (512²), `atlas_emissive.png` (512²), `boss.json`
(`source: "forge"`, cellPx 128, cols/rows 8, framesPerDir 8, job 85e3),
`bridge.json` (v1-Brücke bleibt als Fallback-Datei, nicht mehr Default).
Belege: `~/games/.evidence/m11-assets-moor-queen-bruecke/bake.json`,
`ad-sheet-atlas2x.png`, `ad-vergleich-720p.png`, `ad-ingame-720p-crop4x.png`,
`ad-ingame-1600p-crop2x.png`.

### AD-R1 (Bake v5) und Nachbesserungen (Bake v6)

Zwei unabhängige art-director-Läufe urteilten den v5-Atlas **FAIL**
(3,0/5 bzw. 2,5/5). Kernbefunde, beide belegt:

1. **Animation eingefroren:** `lift = HOP·max(0,sin)` ergab für Frame 4–7 exakt
   Frame 0 (nur 3 Posen von 8; Frame-Diffs d0 `2950,2221,2221,2950,0,0,0,0`).
2. **Moos-Sockel wandert mit:** 66 px breit (2,7× Rumpf), Rauschen im Plateau,
   drückte die Figur auf 67 % Zellhöhe (PASS-Bosse 88–95 %).
3. **Zu dunkel:** meanLuma 93 vs. 131–170; Fläche > Luma 170 nur 9,7 %.

Umgesetzt in `scripts/m11-moor-queen-bruecke-bake.mjs` (alles Bake-Hebel, kein
Forge-Job, keine Shader-/Code-Änderung):

- **Sockel aus dem Frame:** `BASE_BAND 0,11` — Kamera-Unterkante = Sockeloberkante,
  Fit auf die Körperhöhe (`BODY_FILL 0,90`). Inhalt jetzt **114 px** (bone_lord 111).
- **8 echte Posen:** `lift = HOP/2·(1−cos 2πf/8)` + Sway/Tilt mit sin-Phase (bricht
  die Hop-Symmetrie) + Gier-Wackeln ±2,5°. **Frame-Gate im Skript:** jedes
  Nachbarpaar je Richtung ≥ 400 px Differenz — Ist **min 1172 px** (`frameGateOk`).
- **Körper-Rampe zwei Stufen heller** (mossNight/mossDark → marsh/marshLight), nur
  im Körperband (Sockelband erst ab 0,88 Zellhöhe); Glut/Gold bleibt auf die
  Kronen-Zone beschränkt (v5 hatte einen orange glühenden Brustfleck).
  Grund: der Boss-Shader rechnet `pow(c,2.2)·light` ohne Gamma-Encode — Mid-Tone-Moos
  (#3d5a38) rendert dort fast schwarz (Beleg `v7-visual-*.png` vs `v8-*.png`).

Stand v8 (`1987dc2f0`, Atlas-sha256 `627e1a5…`): Inhalt 114 px/128, 8 unterscheidbare
Frames, Körper als marsh/marshLight lesbar. Sockel nur noch schmale Matte.

Offen (AD-Punkt 3, nicht behoben): Kronenzacken lesen bei 0,893× als Goldfleck ohne
1-px-Trennink zum Gesicht. AD-Re-Urteil auf v8 steht noch aus; der Bake ist
reproduzierbar (gleiche Bytes bei Wiederholung).

## K3 — Nachher-Messung (Karte #36301)




Probe unverändert (`scripts/m11-moor-queen-bruecke-probe.mjs --label v8`),
Pfade/Flags wie in K0:

| Viewport | Pfad/Flags | quadHpx | Faktor/Zelle(128) | Faktor/Quelltexel | vorher (Quelltexel 56) |
|---|---|---|---|---|---|
| 1280×720 | `?sim=bind&res=host&probe=1` | 114,3 px | **0,893×** | 0,893× | 2,041× |
| 2560×1600 | `?sim=bind&res=native&probe=1` | 253,8 px | **1,983×** | 1,983× | 4,532× |

Beide Werte liegen im Korridor der PASS-Bosse (0,86–1,08× / 1,91–2,39×).
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, **0 JS-Fehler**,
`npm run build` rc=0.
Belege: `v8.json`, `v8-1280x720.png`, `v8-2560x1600.png`,
`v8-visual-moor_queen-*.png`.

## K2 — Manifest-Swap + Vertrags-Pins (Karte #36300) — BLOCKED an 1 fremden Zeile

Der Swap selbst ist fertig und committet:
- `boss.json`: `source: "forge"`, cellPx 128, cols/rows 8, framesPerDir 8,
  `hasNormal/hasEmissive: true`, job `20261130-115630-moor-queen-85e3`.
- `bridge.json`: bleibt als **Fallback-Datei** (source v1-sprite, B1) — nicht mehr Default;
  `loadBossTextures` liest boss.json, der v1-Pfad bleibt damit als Rückfall dokumentiert.

**Vertragsänderung (begründet, `b7edc8db2`):** Drei Tests pinnten den alten Ist-Stand
(„moor_queen bleibt v1-Brücke B1"). Das Lane-Briefing (K2) löst dieses Soll ab — der
Austausch-Mechanismus selbst bleibt unverändert gepinnt:
- `tests/boss-bridge.test.ts`: `BRIDGED` = `["bell_golem"]` (B3 bleibt Brücke), Budget-Pin
  16 628 736 → **21 721 088 Byte** (+5 092 352 = moor_queen-Albedo 1024² + Normal 512²),
  Gate ≤ 512 MB unverändert.
- `tests/render3d-boss-atlas-cell.test.ts`: „Brücken unangetastet" prüft jetzt bell_golem 160
  (v1-sprite) **und** moor_queen forge/128/8×8×1024².
- `tests/m11-boss-gesichter.test.ts`: sha256-Pin der `moor_queen/atlas.png` auf den neuen
  Atlas gezogen (`c9c50aff7`); die 8 übrigen Hash-Pins unverändert.

**Blocker (einzige Ursache):** `validateManifest` (`src/render3d/bosses.ts:710`) verlangt
`job ∈ FORGE_JOBS`. `src/render3d/bosses.ts` ist fremd-claimed (`m11-render3d-boss-kopf-r2`,
pausiert) → pre-commit blockt. Nötig: **eine additive Zeile**
`moor_queen: "20261130-115630-moor-queen-85e3",`. Steht in `.dispatch/requests.md` (09:07Z)
und im Teamchat an argus/dora (09:12Z).
Ist-Stand der Suite: **6 469–6 474 pass, 4 FAIL — alle 4 genau diese Ursache**
(`npx vitest run`, 598 Dateien; die zusätzlich sporadisch auftretenden FAILs in
hazard-tex-cap / main-bossmirror / nah-fog / pool-wasch / terrain sind Parallel-Flakes
fremder Lanes, in Einzelläufen grün und von diesem Branch nicht berührt).

## Stand / Blocker (Ende dieses Laufs)

- **K1 (#36299, review):** Atlas v8 committet (`1987dc2f0`), Probe grün
  (0,893× / 1,983×, 0 JS-Fehler), Frame-Gate min 1172 px, Inhalt 114/128 px.
- **K2 (#36300, blocked):** Swap + Vertrags-Pins fertig (`b7edc8db2`, `679992ad4`).
  **Einzige** rote Ursache: `FORGE_JOBS` (`src/render3d/bosses.ts`) kennt die
  Job-ID nicht (fremder Claim `m11-render3d-boss-kopf-r2`). Nötig ist **eine
  additive Zeile** `moor_queen: "20261130-115630-moor-queen-85e3",`
  (`.dispatch/requests.md` 09:07Z); Laufzeit (`loadBossTextures`) ist unabhängig.
- **K3 (#36301, blocked):** Skalierungs-Korridor erfüllt, **AD-Tor verfehlt**
  (3,0/5, Urteil unten) → `.lane-done` bewusst nicht als „grün" geschrieben.
- **Schmiede offline:** Job `20261202-070631-boss-moor-queen-b4cf` (`move: hop`,
  `px 512`) hängt in `queue/`; Re-Bake mit echter Hop-GLB ist der nächste Hebel.

### Parallel-Lauf-Hinweis

Zwischen 09:26 und 09:29 haben zwei Läufe gleichzeitig in diesem Worktree
committet (`3c18147a0`, `1d24c2c25` vs. `2c7c30de0`, `1987dc2f0`). Der
Atlas-Bake ist deterministisch (gleiche Bytes bei Wiederholung), aber die
Test-Ausnahme aus `1d24c2c25` war ein Vertragsbruch und ist revertiert
(`c7564df9d`): die Testdatei bleibt der Vertrag. Für die Fortsetzung: **ein**
Lauf pro Worktree.

## AD-Abnahme v8 (art-director, 2026-12-02) — **FAIL 3,0/5** (Tor ≥ 4,0)

Gesehen: `ad-sheet-atlas2x.png`, `ad-vergleich-720p.png` (bone_lord | pale_shepherd |
hollow_king | moor_queen, gleiche Probe-Kamera), `ad-ingame-720p-crop4x.png`,
`ad-ingame-1600p-crop2x.png`, `before-kontakt.png`, `public/v2/bosses/moor_queen/atlas.png`.

| Blick | Urteil | Befund |
|---|---|---|
| Sheet-Korn 2× | **PASS** | 1 Texel Korn über alle 64 Zellen, 20/20 Palettenfarben, keine ×2-Blöcke, Frames alle verschieden — die ×2-Brücke ist weg. |
| 1× 720p | **FAIL** | Körper im Scene-Shot praktisch unsichtbar: Rumpf-Luma 8,8 vs. Grund 3,6, unterer Umhang 1,4; nur der Kopf bei 103. Panel-Luma moor_queen 6,5 / 0,93 % Fläche > Luma 90, PASS-Bosse 29–43 / 8–16 %. |
| 1600p 2× | FAIL (gleicher Grund) | Korn und Skalierung sauber (2×2, keine Doppelpixel), aber derselbe Kontrastmangel; Silhouette unlesbar. |

Zusätzlich am Atlas gemessen: nur **0,5–0,9 % des Konturrands sind `ink`** (keine 1-px-Kontur),
**5,8–7,5 % Einzelpixel-Inseln** auf Umhang/Moossockel, Sockel flache Platte mit gerader Kante.
Die 8 Frames lesen als **Größen-Puls** (Bbox 57×99 → 70×128); in f4 kleben Krone bei y=0 und
Sockel bei y=127, also **beidseitig an der Zellkante abgeschnitten**.

**Offene Korrekturen (als Karten/Notizen festgehalten, nicht mehr in dieser Lane gebaut):**
1. 1-px-`ink`-Kontur um die Figur + Körper im Spiel ≥ 2 Palettenschritte über den Boden heben
   (Messlatte: Panel-Luma ≥ ~25, Fläche > Luma 90 ≥ 8 % wie hollow_king).
2. Frame 4 als echter Hop (Hüft-/Kniebewegung, Bodenkontakt, Figur wird nicht größer), in jedem
   Frame ≥ 4 px Luft über Krone und unter Sockel — sonst Zellkanten-Beschnitt.
3. Einzelpixel-Rauschen raus, Moossockel organisch statt Platte.

## Endstand (Supervisor-Abschluss 2026-12-02)

- **K1 (#36299, review):** Atlas v8 committet (`1987dc2f0`), Frame-Gate min 1172 px,
  Inhalt 114/128 px. Bake reproduzierbar (`scripts/m11-moor-queen-bruecke-bake.mjs`).
- **K2 (#36300, blocked):** Swap + Vertrags-Pins fertig (`b7edc8db2`, `679992ad4`).
  **Einzige** rote Ursache: `FORGE_JOBS` (`src/render3d/bosses.ts`) kennt die Job-ID nicht;
  Datei ist fremd-claimed (`m11-render3d-boss-kopf-r2`). Nötig ist **eine additive Zeile**
  `moor_queen: "20261130-115630-moor-queen-85e3",` (`.dispatch/requests.md` 09:07Z).
  Die zwischenzeitliche „Registry-Ausnahme" in den Tests wurde als Vertragsbruch revertiert
  (`c7564df9d`) — Assertions werden nicht ans Ist-Verhalten angepasst.
- **K3 (#36301, blocked):** Skalierungs-Korridor **erfüllt** (0,893× / 1,983×, 0 JS-Fehler,
  Mesa Intel RPL-S), aber **AD-Tor 3,0/5 < 4,0** → Karte bleibt blocked, **`.lane-done` wurde
  bewusst NICHT geschrieben** (Gate nicht erfüllt; ein `.lane-done` wäre ein Falschbericht).
- **Schmiede offline:** Job `20261202-070631-boss-moor-queen-b4cf` (`move: hop`, px 512) liegt
  in `queue/`; Re-Bake mit echter Hop-GLB ist der nächste Hebel, sobald der Worker läuft.

### Nicht mehr gebaut: Bake-Idee „Clipping-Ebene" (v9, nur Entwurf)

Ein am 09:36 im Worktree liegender Bake-Entwurf (nicht gemessen, nicht gebacken)
wollte AD-Punkt 2 ohne Größen-Pumpen lösen: `SQUASH 0,02`, Sockel per
`THREE.Plane`-Clipping hart abschneiden (Ebene wandert mit dem Hop), Kamera-Fit
auf `(Körper + Hub)`, plus Geometrie-Gate „BBox-Höhe je Richtung ±3 px, minY ≥ 4 px".
Der Entwurf wurde **verworfen** (kein Probe-Lauf, Gate-Schwelle 400 → 300 px wäre
eine Abschwächung gewesen); der ausgelieferte Stand bleibt der gepinnte Bake v8.
Für die Folgelane: Ansatz im Bake-Skript umsetzen, dann **einmal** probe-messen
und dem art-director vorlegen.

### Was für die Folgelane zu tun ist

1. `FORGE_JOBS`-Zeile ergänzen (fremde Lane/Lead): Tests werden damit grün, ohne Vertragsänderung.
2. Bake-Hebel für AD-Punkt 1+2 (Kontur, Frame-4-Hop mit Luft) — Skript ist deterministisch und
   in ≤ 2 Iterationen nachvollziehbar; danach Re-Urteil art-director.
3. `bridge.json` bleibt als dokumentierter Fallback liegen (nicht Default).

## Bake v20 — AD-Hebel 1+2 umgesetzt (Karte #36423, Commit `3f7bc6ec3`)

Ein Parallel-Lauf hatte am 02.12. 09:36 einen Bake-v9-Hebel im Skript
(`SQUASH 0,02` statt 0,12 + harte Clipping-Ebene am Sockelschnitt, Atlas 122 300 B,
`bake.json` medH 102/min 100/max 104 px = kein Größen-Pumpen mehr) gebacken, aber
**nie gemessen und nie AD-urteilt**. Er wurde beim Abschluss verworfen, damit der
committete Stand reproduzierbar bleibt (Skript == gepinnter Atlas v8, sha256
`627e1a5…`). Für die Folgelane: der Hebel ist im Diff dokumentiert; Reihenfolge
Bake v9 → Probe → AD-Urteil, dann Pin ziehen.

Der am Vormittag nur entworfene Kamera/Clipping-Hebel ist jetzt umgesetzt, gemessen
und auf den v20-Atlas gepinnt. Alle Änderungen liegen im Bake-Skript:

1. **Hop = Translation statt Scale:** `SQUASH` 0,12 → 0,02. Vorher pumpte die
   BBox-Höhe 99→128 px (29 %), die Krone wurde bei y0=0 abgeschnitten — genau der
   AD-Befund „Animation = Größen-Pumpen".
2. **Kamera deckt Körper + Hub:** `fit = (bodyH + HOP) / 0,9`, Unterkante 2 % unter
   dem Sockelschnitt. Ergebnis: BBox-Höhe **100–104 px, Spread 4 px je Richtung**,
   **Kopf frei 10–24 px**, Fußlücke wächst mit dem Hop.
3. **Sockel mechanisch weg:** `THREE.Plane`-Clipping am Sockelschnitt, Ebene wandert
   mit dem Lift (auch im Normal-Pass gesetzt); die Schnittkante wird zusätzlich 3 px
   abgeräumt, weil Clipping offene Innenflächen hinterlässt (Beleg `cell-v12.png`).
   Kein Moos-Teller mehr im Frame.
4. **Innere Form:** Die Forge-Textur ist ein UV-Noise-Atlas ohne Binnenform
   (`~/tmp/…/mq-tex-view.png`) — deshalb Zonen-Recolor nach Höhe im Inhalts-BBox:
   Kronenzacken Gold/emissiv (20), Kronenband 18/19, Gesicht Mondlicht 11/10,
   Kragen 2/3, Robe 3 Stufen aus dem eigenen Modell-Shading (30/31/10, Quantile
   35 %/80 %), Füße 28/29. Dazu 1-px-Ink-Kontur innen (Palette 1) und ein
   3×3-Mehrheitsfilter gegen Einzelpixel-Rauschen.
   Grund für die Mondlicht-Stufen: der Boss-Shader rechnet `pow(c,2.2)·light` ohne
   Gamma-Encode — reines Moos landet in-game auf Grundniveau (v18: Körper kaum vom
   Boden trennbar). Atlas-Kennzahl opake Luma jetzt **111–115** (bone_lord 140,6,
   hollow_king 112,9, pale_shepherd 172,7).

Gates im Skript (beide grün, laufen bei jedem Bake mit):
`boxGateOk` (Spread ≤ 6 px, y0 ≥ 4 px) und `frameGateOk` (Nachbar-Frame-Diff ≥ 400 px,
Ist 854 px — jetzt aus Pose/Sway/Tilt, nicht aus Skalierung).

Messung v20 (`v20.json`): **0,892× / 1,983×**, Renderer `Mesa Intel(R) Graphics
(RPL-S)`, **0 JS-Fehler**. Belege: `atlas-v20.png`, `cell-v20.png`,
`v20-visual-moor_queen-*.png`.

### Bake v8/v9-Notizen (überholt)

Der v9-Versuch (09:36) war der erste Lauf dieses Hebels (medH 102, Spread 1 px),
aber ungemessen und ohne AD-Urteil; er ist in v20 vollständig enthalten und
darüber hinaus um Zonen-Recolor, Kontur und Rauschfilter ergänzt.

## Merge in main (2026-12-02T10:19Z, Budget-Close)

- Geshnitten wurde **nur der Close-Stand**: Branch `m11-moor-queen-close` (Pin `7d53bb38c`,
  auf main rebased → Kette `15e1f1246`), Merge-Commit `66f7da54f` (`--no-ff`).
  Der Live-Branch `m11-assets-moor-queen-bruecke` (Bake v9/v20/v21/v25 + Ghost-Run)
  wurde **nicht** bewegt und ist nicht Teil des Merges.
- Merge-Commit benennt ausdrücklich **AD 3,0/5 FAIL — Budget-Close, keine Abnahme**.
- Rote Tests vor dem Merge behoben: `FORGE_JOBS`-Zeile `moor_queen` in `src/render3d/bosses.ts`
  (main `eeee5fee0`, 1 additive Zeile, keine Test-/Assertion-Änderung; 49/49 Boss-Vertragstests).
- `.lane-done` nach dem Merge entfernt (`347ce7fca`) — Fertig-Signal bleibt Lane-Sache.
- Kontroll-Screenshots (Pflicht, `--wait 4000`, 0 JS-Fehler, keine schwarzen Streifen):
  `shots/merge-m11-assets-moor-queen-bruecke-check-960.png` und
  `shots/merge-m11-assets-moor-queen-bruecke-check-1280.png` (+ `.json`-Sidecars).
- Board: Lane-Karten neu angelegt mit `lane #<alt>`-Notiz —
  #36298→#36960, #36299→#36961, #36300→#36962, #36301→#36963, #36423→#36964, #36424→#36965
  (36 960er Block, um kollidierende Reservierungen laufender Jobs zu meiden).
- Ghost-v9-Arbeitsstand vor dem Rebase gesichert: `stash@{0}` („ghost-v9 vor moor-merge“,
  atlas `dbb32f15…`, bake.mjs +48/−8); Snapshot zusätzlich
  `~/games/.evidence/m11-assets-moor-queen-bruecke/snapshot-20261202-0948/`.

## Rest-Merge in main (2026-12-02T10:33Z, Ops-Nachzug Vera 10:22)

Der Close-Merge `66f7da54f` hatte die Lane bei `7d53bb38c` geschnitten; die danach
entstandenen Lane-Commits (`3f7bc6ec3`, `caab4ae01`, `b831d0342`, `47e883780` —
Bake v20/v21/v25 + `LINEAR_ALBEDO_BOSSES`) waren stranded. Nachzug:

- Lane via `rebase --onto main 7d53bb38c` auf main gesetzt (Kette `c9eefa2c9`,
  `a1da5370f`, `200cf89fb`, `402104aed`); Konflikte nur in dieser Doku und in
  `src/render3d/bosses.ts` (FORGE_JOBS-Kommentar) — beide Absichten erhalten.
- `git merge --no-ff` → **`d1aee86f4`**. Abbruchkriterium geprüft: keine schwarzen
  Streifen im Spielfeld. Belege `shots/merge-m11-assets-moor-queen-bruecke-check-960.png`
  und `-check-1280.png` (`--wait 4000`, 0 JS-Fehler) + `.json`-Sidecars.
- **AD 3,0/5 FAIL — Budget-Close, keine Abnahme:** v25 ist ein Bake-Hebel ohne neues
  art-director-Urteil; AD-Punkte (Kontur/Trennink, Frame-4-Hop, Rauschen) bleiben in #36964.
- Ausgelieferter Atlas: v25, sha256 `d209dffe64c797c4…9c4e41fc` (1024², 81 442 B).
  Messung v25 unverändert 0,893×/1,982×, 0 JS-Fehler; `npm run build` rc=0,
  Volllauf 604 Dateien / 6 546 Tests grün (1 skipped).
- `.lane-done` ist nicht in main (Close-Merge `347ce7fca`); nichts zu entfernen.
- Board: alle Lane-Karten existierten bereits aus dem Close-Merge
  (#36960–#36965) — keine Neuanlage nötig, keine `review`/`doing`-Karte offen.

## Bake v31 + AD-Re-Urteil (Job m11-assets-moor-queen-bake-v25-ad, 2026-12-02)

Nachtrag aus dem Folgejob (vollständige Doku: `docs/lanes/m11-assets-moor-queen-bake-v25-ad.md`).
Der Nach-Budget-Stand (v20/v21/v25 + `LINEAR_ALBEDO_BOSSES`) stand nach dem Rest-Merge
`d1aee86f4` bereits auf main; ein Rebase war ein No-op. Das fehlende AD-Urteil wurde
nachgeholt und deckte einen echten Bake-Defekt auf:

- **v31** (eine Iteration, `scripts/m11-moor-queen-bruecke-bake.mjs`): 1-px-Trennink
  Krone/Gesicht (erste Gesichtszeile unter einer Kronenzeile = Ink; bei d0f0 jetzt
  y=38 `#0a0e16` zwischen `#ef9130` und `#d9ddcd`) + Augenreihe `0,165·bh` → `0,135·bh`
  (vorher traf sie den 3-px-Hals). Atlas sha256 `33e18a93…` / md5 `05ca203d`
  (main hat noch v25 `d209dffe…` / `66ecd6bc`).
- **Probe** `pass=true`: 0,893× @720p / 1,983× @1600p, 0 JS-Fehler, Intel RPL-S,
  64/64 distinkte Frames, Kopffreiheit 14 px, Spread 3 px, Hop-Luft 8 px.
- **AD: 4,0/5 PASS** (art-director; alle 4 Gates PASS), zweite unabhängige Sicht **4,1/5**.
  Belege `shots/abnahme/m11-moor-queen-bake-v25-v31-*` (md5 `1be627…`, `84c92f…`, `043809…`).
- **Beleg-Lehre:** `__lf3d.kamera.figures()` liefert für den Boss eine Projektion außerhalb
  des Bilds — Live-Crops für Bosse über `bosses.layer().entries[].mesh.matrixWorld` +
  `projectToScreen` bauen, sonst croppt man den Spieler.
