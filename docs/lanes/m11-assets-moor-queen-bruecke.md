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
  (`col = (dir*8+frame)%8`, `row = dir`) erwartet.
- Frames = Hop/Squash-Loop aus dem Rezept (`hop_amp 0,1` → 0,25 m, `squash 0,12`);
  Füllgrad 0,90 der Zelle (Bone_lord-Median 111 px, hier 102 px Inhalt).
- Albedo: Paletten-Snap auf `src/palette.ts` mit **eingeschränkten Familien** (kein
  Knochen/Dunst/Stahl, untere Zellhälfte nur Moos+Nacht) — ohne diese Einschränkung
  entstanden weiße und rote Sprenkel auf Körper und Moos-Sockel (Bake 1/2, verworfen).
- Belichtungs-Lift 1,85 vor dem Snap (der Boss-Shader rechnet `pow(c,2.2)·light` und
  gibt ohne Gamma-Encode aus; ohne Lift rendert die Figur fast schwarz).
- Normal-Pass (view-space, 2×2-Box → 512²) + Emissive-Maske (Glut/Gold-Familie → 512²).

**Dateien (committet `018b0b2ed`):** `public/v2/bosses/moor_queen/atlas.png` (1024²),
`atlas_normal.png` (512²), `atlas_emissive.png` (512²), `boss.json`
(`source: "forge"`, cellPx 128, cols/rows 8, framesPerDir 8, job 85e3),
`bridge.json` (v1-Brücke bleibt als Fallback-Datei, nicht mehr Default).
Belege: `~/games/.evidence/m11-assets-moor-queen-bruecke/bake.json`,
`after-atlas-kontakt-2x.png`, `after-normal-2x.png`, `after-kontakt-4bosse.png`.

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
  Nachbarpaar je Richtung ≥ 400 px Differenz — Ist **min 1306 px** (`frameGateOk`).
- **Körper-Rampe +1 Stufe** (mossNight/mossDark → mossDark/marsh) außerhalb von
  Sockelband und Kronen-Zone; Glut/Gold bleibt auf die Kronen-Zone beschränkt
  (Bake v5 hatte einen orange glühenden Brustfleck, Beleg `after4-visual-*.png`).

Offen (nicht mehr im Lauf behoben, AD-Punkt 3): Kronenzacken lesen bei 0,893×
als Goldfleck ohne 1-px-Trennink zum Gesicht; Mantel bleibt im Nachtbild dunkel
(meanLuma jetzt ~110). Nächstes AD-Urteil auf v6 steht noch aus —
der Bake ist reproduzierbar (gleiche Bytes bei Wiederholung).



Probe unverändert (`scripts/m11-moor-queen-bruecke-probe.mjs --label after-final`),
Pfade/Flags wie in K0:

| Viewport | Pfad/Flags | quadHpx | Faktor/Zelle(128) | Faktor/Quelltexel | vorher (Quelltexel 56) |
|---|---|---|---|---|---|
| 1280×720 | `?sim=bind&res=host&probe=1` | 114,2 px | **0,892×** | 0,892× | 2,041× |
| 2560×1600 | `?sim=bind&res=native&probe=1` | 253,8 px | **1,983×** | 1,983× | 4,532× |

Beide Werte liegen im Korridor der PASS-Bosse (0,86–1,08× / 1,91–2,39×).
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, **0 JS-Fehler**.
Belege: `after-final.json`, `after-final-1280x720.png`, `after-final-2560x1600.png`,
`after-final-visual-moor_queen-*.png`.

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

## Offene Punkte

1. **Test-Blocker K2 (fremde Datei):** `tests/bosses-v2-integrate.test.ts` läuft rot mit
   genau einer Ursache — `validateManifest` (`src/render3d/bosses.ts:710`) verlangt
   `job ∈ FORGE_JOBS`, und `FORGE_JOBS` (fremder Claim `m11-render3d-boss-kopf-r2`)
   kennt die Job-ID nicht. Nötig ist **eine additive Zeile**
   `moor_queen: "20261130-115630-moor-queen-85e3",`. Zeile steht in
   `.dispatch/requests.md` (09:07Z). Laufzeit (`loadBossTextures`) ist davon
   unabhängig — die Messung oben ist mit dem echten Manifest entstanden.
2. **Schmiede offline:** der Job `20261202-070631-boss-moor-queen-b4cf` (Rezept
   `move: hop`, `px 512`) hängt in `queue/`. Sobald der Worker wieder läuft, kann eine
   Folgelane den Hop-Bake nachziehen (gleiches Skript, nur neue GLB + Job-ID in
   `FORGE_JOBS`) — Ziel wäre eine Figur mit dem Rezept-Wording (plumpe Kröte statt
   schlanker Königin).
3. `render3d-boss-atlas-cell.test.ts` pinnt `moor_queen cellPx 112` (v1-Brücke) — beim
   Merge prüfen und minimal auf 128 ziehen (fremder Pin, Begründung im Commit).
