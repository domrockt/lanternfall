# Lane m11-render3d-details-filter — Detail-Atlas trilinear (Rest-Rauschen Stufe A/fern)

Stand 2026-11-29. Branch `m11-render3d-details-filter`, Worktree
`/home/ai/games/lf-lanes/m11-render3d-details-filter`. Auftrag: Folgelane aus
m11-render3d-terrain-filter (Befund K3 + Folgelane-Notiz Z. 122–125): der
Terrain-Sampler-Fix war toter Code im Entry (`worldfield.ts:366` sampelt live
bereits trilinear); verbleibender Verdächtiger für das Rest-Rauschen im
Stufe-A-/fern-Bereich ist der Detail-Atlas `src/render3d/details.ts` Z. 185/186
(`magFilter = minFilter = NearestFilter`). Import-Graph von Argus geprüft
(2026-11-29T02:17Z): `src/render3d/main.ts:23` importiert `DetailLayer` aus
`"./details"` — `details.ts` ist LIVE im render3d-Entry.

Karten: #16824 (K1 Probe+Vorher), #16825 (K2 Fix), #16826 (K3 Nachher),
#16827 (K4 Test), #16828 (K5 Abnahme/Doku).

## K1 — Probe-Skript + Vorher-Messung (Commit 82a9567a)

`scripts/m11-render3d-details-probe.mjs` (NEU, Muster
`scripts/m11-render3d-terrain-probe.mjs` — gelesen, NICHT geändert): rendert
die Stufe-A-Szene (640×360 @ 32 Texel/m, Viewport 1:1 → Screenshot =
Bufferpixel), gleicher overview-Fern-Crop wie terrain-filter K1 (Metrik
mean |Laplacian|, Graustufe, Schrittweite 2, ferne Bildhälfte = oberes
Halbbild) — damit die Zahlen direkt vergleichbar sind. Zusätzlich
Fern-Shots bei 960×540 und 1280×720 für die art-director-Sicht (ohne Metrik).

Vorher-Lauf:

| mean\|Lap\| | game | overview (fern) | closeup (nah) |
|---|---|---|---|
| ferne Bildhälfte | 12,0119 | **4,5501** | 12,1238 |
| nahe Bildhälfte | 10,7152 | 1,4432 | 11,8329 |

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
echte iGPU, kein SwiftShader. JS-Fehler: 0. Belege:
`~/games/.evidence/m11-render3d-details-filter/details-before{.json,-game.png,-fern.png,-nah.png,-fern-960x540.png,-fern-1280x720.png}`.

Die Vorher-Zahlen liegen im Rauschband der terrain-filter-Baseline (fern
4,5826 vs. 4,5501, Δ ~0,7 % = Sim-Nichtdeterminismus) — Vergleichbarkeit
gegeben. Hinweis: das Worktree-`dist` war veraltet (baute ohne `sight`-Hook)
und musste vor dem Lauf neu gebaut werden (Befehl + Log in
`~/tmp/m11-render3d-details-filter/`).

## K2 — Fix (Commit 330ee0f8)

`src/render3d/details.ts` Z. 185–186: `minFilter → LinearMipmapLinearFilter`
+ `generateMipmaps = true` (trilineare Verkleinerung, Dom-Regel 21:45Z);
`magFilter` bleibt `NearestFilter` (Vergrößerung pixelig). Sonst keine
Änderungen an anderen Dateien. `tsc --noEmit` rc=0. Atlas ist 160×32 (NPOT-
Breite) — WebGL2 generiert Mipmaps für NPOT-Texturen. *(Dieser Stand wird in
K5 überholt: die Auto-Mip-Kette entstand als Regressionsquelle — siehe K5.)*

## K3 — Nachher-Messung + HAUPTBEFUND

Zwischenstand nach dem reinen Trilinear-Fix (Auto-Mips, 330ee0f8):

| mean\|Lap\| | game | overview (fern) | closeup (nah) |
|---|---|---|---|
| ferne Bildhälfte | 11,9626 | **4,3372** (−4,7 %) | 12,2190 |
| nahe Bildhälfte | 10,6578 | 1,1326 (−21,5 %) | 11,8247 |

**Anders als bei terrain-filter ist der Fix hier WIRKSAM** — `details.ts`
war nicht toter Code:

1. **Metrik:** fern im overview sinkt um −4,7 % (4,5501 → 4,3372) — weit
   über dem Rauschband (±0,1 %) der terrain-Lane; die nahe Bildhälfte des
   overview (dort liegen die Detailsprites) sinkt um −21,5 % (1,4432 →
   1,1326). game/closeup im Rauschband (−0,4 %/+0,8 %) — Nahbereich
   unangetastet, wie gewollt.
2. **Sicht (6× nearest Horizont-Crop):** vorher funkeln Dutzende helle
   Einzel-Pixel (rot/grün/gelb — Detailsprites in Distanz, 1-px-Reste des
   Nearest-Samplings) über dem Boden; nachher ist das Feld ruhig, die
   Tuft-Cluster bleiben erhalten. Kein Funkel-/Speckle-Rauschen mehr.

**Aber:** die 1. art-director-Abnahme hob an Spieldistanz (game-Kamera,
dist 14) eine Regression auf (FAIL, Note 3) — siehe K5. Der finale Stand
(manuelle alpha-gewichtete Mip-Kette, Commit 464e8f73) hält die fern-
Entlastung und heilt die Regression:

| mean\|Lap\| (finale Mip-Kette) | game | overview (fern) | closeup (nah) |
|---|---|---|---|
| ferne Bildhälfte | 12,1397 | **4,3546** (−4,3 %) | 12,2492 |
| nahe Bildhälfte | 10,7923 | 1,1280 (−21,8 %) | 11,8337 |

Renderer aller Läufe: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)` — echte iGPU, kein SwiftShader. JS-Fehler: 0. Belege:
`~/games/.evidence/m11-render3d-details-filter/details-before*.{json,png}`
(Zwischenstand: `details-after*`), Final:
`fix2/details-after3*.{json,png}`.

Damit ist der Rest-Rauschen-Verdächtiger aus der terrain-filter-Lane
bestätigt und behoben: der Detail-Atlas war eine echte Quelle des
Minification-Funkelns im fern-Bereich. Ergebnis ist KEIN
„details-Atlas entlastet“, sondern ein wirksamer Fix. Die Verdächtigen-Notiz
in `docs/lanes/m11-render3d-terrain-filter.md` (Z. 77–82) wird beim Merge
damit abgehakt (Fremd-Datei, nur nach Anfrage geändert — siehe Abweichungen).

## K4 — Test (tests/render3d-details-filter.test.ts, Commit 71e4862d + 464e8f73)

Semantischer Pin (Muster `tests/terrain-filter.test.ts`, document-Stub):
`new DetailLayer()` → Atlas-Textur über `group.children[0].material.uniforms.
uAtlas` setzt `minFilter = LinearMipmapLinearFilter` (Fix #16825),
`magFilter = NearestFilter` (unverändert), `wrapS/wrapT =
ClampToEdgeWrapping` und — finaler Stand — `generateMipmaps = false` mit
manueller, vollständiger Mip-Kette (`mipmaps.length > 2`, Basis =
`mipmaps[0]`). Kein Snapshot-Test.
Gezielter Test grün; **Full-Suite 283 Dateien / 3041 Tests grün**;
`tsc --noEmit` rc=0; `npm run build` rc=0.

## K5 — Abnahme + Abschluss (art-director, 2026-11-29)

**1. Abnahme: FAIL — Note 3.** Behebungsversuch (trilineare Auto-Mips)
löste das Speckle in fern (K1: 5) und die Nah-Crispness (K2: 5), aber an
Spieldistanz (game-Kamera dist 14) wurden die Deko-Sprites matschig: rote
Blüten-Akzente verschmolzen zu Dunkel-Blobs (K4: 2 → FAIL). Ursache
(typischer Mipmap-Halo): transparente Texel des Atlas sind RGB-Schwarz;
Auto-Mip-Mittelung blutet das Schwarz in die Sprites und verdünnt zugleich
Alpha → Fragment-Wust vor dem harten `c.a < 0.5`-Cutoff des Shaders.

**Fix 1 (innerhalb details.ts, max. 2 Versuche):** manuelle Mip-Kette
(`buildAtlasMipChain`, DataTexture.mipmaps — three r187 hat kein
minLOD/maxLOD): RGB je 2×2-Block alpha-gewichtet gemittelt (kein
Schwarz-Blut). Ergebnis: fern ruhig, aber die Alpha-Verdünnung löscht die
1-px-Halme an Spieldistanz weiterhin aus (braune Blobs ohne Akzente).

**Fix 2 (Commit 464e8f73):** zusätzlich Alpha in Mip-Stufen 1–2 = Maximum
statt Mittelung (1-px-Halme überleben den Cutoff), tiefe Stufen weiterhin
Mittelung (Distanz-Fade bleibt → fern bleibt ruhig).

**2. Abnahme (Re-Urteil): PASS — Note 4** (Schwelle ≥ 4):
- fern speckle-frei — K1 nicht rückgebaut (Crops + Programm-Gegenprobe:
  isolierte Sättigungs-Pixel fern before = after = 0 abgesehen von
  identischen UI-Font-Pixeln);
- Nah closeup weiterhin crisp (magFilter Nearest wirkt);
- fern nicht überweicht — Deko-Cluster als dunkle Silhouetten lesbar,
  Kontrast gehalten;
- Spiel-Kamera dist 14: rote Blüten-/Akzent-Texels an 5 geprüften
  Cluster-Regionen wieder lesbar; Schwachstelle (nicht blockierend):
  Cluster (416,192) nur knapp (1 Rot-Texel), da die RGB-Mittelung 1-px-
  Halme entsättigt (vivid-rot 256 → 8 px in der Spielsicht; gemäßigte
  Rotmessung r−g ≥ 40 überall positiv).

Kontrolleur-Crops: `/home/ai/tmp/m11-render3d-details-filter/
ad2-fern-{mid,top}-{before,fix2}.png`, `ad2-nah-fix2.png`,
`ad2-cl-…-{before,fix2}.png`, `ad2-full-{game,fern}-fix2.png` (nearest).

Damit Lane abgeschlossen: `.lane-done` gesetzt.

## Abweichungen & offene Punkte

- Lane-Doku `docs/lanes/m11-render3d-terrain-filter.md` (Fremd-Datei im
  Merge): die „Verbleibende Nearest-Sampler“-Notiz Z. 77–82 nennt details.ts
  Z. 185/186 als mutmaßliche Rest-Rauschen-Quelle — durch diese Lane
  bestätigt und behoben; der Abhak-Hinweis wird beim Merge der Lane-Dokus
  in GAME.md übernommen (keine direkte Änderung der Fremd-Datei).
- props-404 in den Probe-Läufen ist messneutral (Schmiede-GLBs fehlen im
  Worktree, identisch vor/nach — im Probe als bekannt klassifiziert). Der
  art-director meldete zusätzlich 4 fehlende Prop-Texturen (HTTP 404,
  u. a. moor-baum-totholz) als Bedarf — außerhalb dieser Lane.
- Nicht blockierender Nachbesserungspunkt des Kontrolleurs: Deko-Cluster
  (416,192) in der Spielsicht nur mit 1 Rot-Texel; falls erneut angefasst
  wird: Alpha-Max ab Stufe 1 prüfen oder Blüten-Texels im Atlas-Quell-Asset
  (`src/worldgen/preview/textures.ts`, fremder Claim) verdichten.
- Mess-Sperre beachtet: alle Probe-Läufe unter
  `flock /home/ai/games/.lf-perf.lock`.
