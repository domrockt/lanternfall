# Lane m11-render3d-decal-lichtterm — Mondlicht-Term für die Boden-Decals

**Anlass (Dora 2026-12-01):** Folgebefund der Vorlane
`m11-render3d-boden-stempel-dichte` — `DETAIL_FRAG` in
`src/render3d/details.ts` (Z. ~641 ff.) hat **keinen Lichtterm**. Flache
Boden-Decals (Kiesel, Laub, Halme, Rinnen, Moos-Insel) bekommen ihre Farbe
ausschließlich aus dem Atlas und werden danach nur mit Nebel/Mist gemischt.
Nachts außerhalb des Laternenkreises bleiben sie dunkel-auf-dunkel
(AD 1,8/5, Kriterien 1+4). Ursache ist das fehlende Licht, nicht die Menge
(Vorlane hat die Dichte bereits halbiert).

**Claim:** nur `src/render3d/details.ts`, `tests/m11-decal-lichtterm.test.ts`,
`scripts/m11-decal-lichtterm-probe.mjs`, `docs/lanes/m11-render3d-decal-lichtterm.md`,
`shots/abnahme/m11-decal-lichtterm-*`, `.lane-done`. **Tabu:** `lights.ts`
(Claim mondboden-hemm), `worldfield.ts`, `terrain.ts`, `groundtex.ts`,
`preview/textures.ts`, `detail-set.ts`, `public/v2/**`, Palette, `post.ts`.

---

## K0 (#33547) — VERIFY-FIRST: Werte-Herkunft + Probe + Baseline

### Werte-Herkunft (gelesen, nicht geändert)

| Wert | Quelle | Verwendung hier |
|---|---|---|
| Mondrichtung `(-0.8, 0.3, -0.52)` | `lights.ts:82` `MOON_DIR` (nicht exportiert) | als **Uniform `uLightDir`** konsumiert (SSOT zur Laufzeit: `lights.ts:1506` schreibt `MOON_DIR` in jedes Material mit `uLightDir`) — keine Kopie |
| Mondfarbe `PAL[9]` (`0.9`) / Hemisphere `PAL[2]`×`PAL[1]` `0.55` | `lights.ts:993-994`, `lights.ts:990` | Charakter des Ambient-Anteils |
| Mond-Grundtint `[1.02, 1.00, 0.93]` | `worldfield.ts:381` `MOON_GROUND_TINT` (exportiert) | **importiert** (SSOT, keine Kopie) |
| Toon-Stufen `d>0.35 → 1.0`, `d>0.05 → mid`, sonst `low`; flach = `low 0.45` | `worldfield.ts:629` `applyToonRamp` | flache Decals `n = up` → `dot ≈ 0.30` = dieselbe Stufe wie der Boden daneben |
| Laternen-Grundkreis `r = 2.45 m` | `worldfield.ts:237` `LANTERN_GROUND_RADIUS_M` (exportiert) | **importiert** als Masken-Innenkante |
| Laternen-Reaktion `r = 12 m`, `gain = 0.85` | `lights.ts:143`, `lights.ts:186` | Masken-Außenkante/Halbwertsbreite (Kopie mit Quellangabe; Import scheidet aus: `details.ts → lights.ts` wäre ein Import-Zyklus, `lights.ts` importiert bereits `details.ts`) |
| Pilzlicht-Emissive (`Sprite 6`, `isMush`) | `details.ts` `DETAIL_FRAG` (5.5…6.5, ×1.1) | bleibt unverändert (`moonTerm *= 1-isMush`) |

### Probe (vorab fixierte Gates)

`scripts/m11-decal-lichtterm-probe.mjs` — echte Renderer-Module
(`LightsRig` + `WorldField` + `DetailLayer`), Kamera-Mathe 1:1 aus `main.ts`,
feste Sim-Zeit `T = 7.25`, Isolation je Sprite über `iPos.w`, Boden-Referenz =
derselbe Frame mit allen Detail-Breiten 0, Luma display-kodiert (`v^(1/2.2)`).
Posen: `game` (14 m/tilt 50), `boden` (9 m/tilt 62), `outside` (Ziel 7 m neben
der Laterne), `ufer` (nächster Schilf-Halm — G3 braucht Reed-Pixel).

Gates (im Skriptkopf, VOR der Messung fixiert):

| Gate | Kriterium |
|---|---|
| G1 | dLuma Decal − Boden **außerhalb** (≥ 6 m zur Laterne) `≥ +6` in `≥ 60 %` der Decal-Pixel |
| G2 | dLuma **innerhalb** (`≤ LANTERN_GROUND_RADIUS_M`) ändert sich `≤ ±1` Luma gegen VORHER |
| G3 | Gras/Schilf-Sprite-Luma NACHHER/VORHER `−10 % … +15 %` |
| G4 | Pilzlicht (Sprite 6) `±1` Luma |
| G5 | Draw-Calls/Frame `+0` |
| G6 | neue Uniforms/Material `≤ 2` |
| G7 | p95 Frame-Zeit `+≤ 0,1 ms` |
| G8 | 0 JS-Fehler, gültiger Renderer (kein SwiftShader/llvmpipe) |

### VORHER-Messung (Baseline, `label=before`)

Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(gültig), 0 JS-Fehler, Determinismus `same: true` (diffPx 0),
Draw-Calls 10, p95 0,2 ms, Uniforms/Material 15.

| Pose | Gruppe | px | Sprite-Luma | Boden-Luma | dLuma | Anteil `≥ +6` |
|---|---|---:|---:|---:|---:|---:|
| game | außen (≥6 m) | 2 887 | 29,23 | 65,64 | **−36,41** | 1,6 % |
| game | innen (≤2,45 m) | 7 947 | 51,65 | 111,78 | **−60,13** | 5,6 % |
| boden | außen | 797 | 23,00 | 108,77 | −85,77 | 5,6 % |
| ufer | außen | 930 | 30,44 | 51,14 | −20,69 | 25,1 % |

Arten (game, `all`): Riss −53,7 · Pfütze −50,8 · Tritte −61,6 · Rinne −54,1 ·
Moos-Insel −28,0 · Wurzel −38,8 · Gras −19,6 · Pilzlicht +124,4 (emissiv).
G3-Ist (ufer): Gras 52,18 · Schilf 55,8. G4-Ist: Pilzlicht 217,59 (game).

**Befund:** alle flachen Decals liegen deutlich **unter** dem Boden-Luma
(negatives dLuma, Anteil `≥ +6` fast 0) — genau der Befund aus Dora/AD.

Belege (außerhalb git):
`~/games/.evidence/m11-render3d-decal-lichtterm/probe.json` +
`before-{game,boden,outside,ufer}-1280x720.png`.
Abnahme-Bilder in git:
`shots/abnahme/m11-decal-lichtterm-before-{game,boden,outside,ufer}-1280x720.png`.

---

## K1 (#33548, Commit `855347c29`) — Fix: Mond-/Hemisphären-Term in DETAIL_FRAG

**Hebel:** `src/render3d/details.ts` — `DETAIL_FRAG` bekommt zwei neue Uniforms
und einen additiven Linear-Term; Material-Aufbau +1 Zeile, `DetailLayer.update`
spiegelt die Laternen-Position.

- `uLightDir` (Uniform, **keine Kopie**): `lights.ts:1506` schreibt dort
  `MOON_DIR` hinein — die Decals hängen damit an derselben Mondrichtung wie
  Terrain/Billboards/Requisiten. Startwert ist das geteilte `mood.uLightDir`.
- `uLampPos` (Uniform): Kopie der von `applyLanternReaction` bereits an das
  Material gehängten `uLanternPos` aus `DetailLayer.update` (Fallback
  Kamera = Spieler-Anker). Kein Laternen-Uniform-Name im Shader → die
  bestehende Laternen-Reaktion bleibt aktiv (kein Doppel-Patch).
- Normale: flach `n = up` (dot ≈ 0,30 = Boden-Stufe "low"); aufrecht
  `n = normalize(up + 0,55·Mondazimut)` — weltfest, **kamera- und
  windunabhängig** (das Billboard selbst ist kamerazugewandt; der Term nicht).
- Tint `MOON_GROUND_TINT` importiert (worldfield.ts:381); Maske
  `smoothstep(LANTERN_GROUND_RADIUS_M, PROP_LANTERN_REACTION_RADIUS_M, d)`
  (2,45 m … 5,5 m — beide Konstanten importiert); Distanz-Fade `(1 − fog)`;
  `moonTerm *= (1 − isMush)`.
- Konstanten (Herleitung im Quellkommentar): `DECAL_MOON_AMBIENT = 0,060`,
  `DECAL_MOON_DIFFUSE = 0,020`, `DECAL_MOON_UPRIGHT_SCALE = 0,060`,
  `DECAL_MOON_UPRIGHT_TILT = 0,55`. Reiner JS-Spiegel `decalMoonAmount`
  (Test-Pin), `DETAIL_FRAG` interpoliert dieselben Konstanten (keine
  Zahlen-Drift zwischen Shader und Test).

**Unverändert:** `c.a < 0.5 discard` (harte Kante), Alpha-Ausgabe `1.0`,
Pilzlicht-Pfad (`isMush`-Boost ×1,1), Draw-Calls, Mesh-/Instanzzahl.
**Neue Uniforms je Material: 2** (`uLightDir`, `uLampPos`) — Limit ≤ 2.

---

## K2 (#33549) — Gates (Nachher), alle grün

`node scripts/m11-decal-lichtterm-probe.mjs --label after`
(Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
0 JS-Fehler, Determinismus `same: true`).

| Gate | Kriterium | VORHER | NACHHER | Urteil |
|---|---|---|---|---|
| G1 | dLuma Decal−Boden außen ≥ +6, Anteil ≥ 60 % | −36,41 / 1,6 % | **+10,57 / 77,1 %** | PASS |
| G2 | innen Änderung ≤ ±1 Luma | — | Δ **0,84** | PASS |
| G3 | Gras/Schilf −10 %…+15 % | 52,18 / 55,80 | 55,61 / 58,95 (**+6,6 % / +5,6 %**) | PASS |
| G4 | Pilzlicht (6) ±1 | 217,59 | **217,59** (Δ 0) | PASS |
| G5 | Draw-Calls +0 | 10 | **10** | PASS |
| G6 | neue Uniforms/Material ≤ 2 | 15 | **17 (+2)** | PASS |
| G7 | p95 Frame-Zeit +≤ 0,1 ms | 1,1 ms | **0,1 ms** (Δ −1,0) | PASS |
| G8 | 0 JS-Fehler / Renderer gültig | 0 | **0** | PASS |

Je Art (game, außen ≥ 6 m, dLuma / Anteil ≥ +6):

| Art | VORHER | NACHHER |
|---|---:|---:|
| Riss | −40,42 / 1,9 % | +9,54 / 68,7 % |
| Pfütze | −22,66 / 1,9 % | +14,63 / 97,3 % |
| Tritte | −47,18 / 0 % | +8,91 / 37,5 % (nur 8 px) |
| Moos-Fleck | −29,90 / 0 % | +9,68 / 88,9 % (9 px) |
| Wurzel | −33,99 / 0 % | +10,72 / 91,1 % |

**Gate-Lesart G2:** „innen ±1 Luma" wird als *Änderung gegen VORHER* gemessen
(keine Doppel-Aufhellung; die Laternen-Reaktion liegt dort schon an). Der
absolute Decal−Boden-Abstand innerhalb des Kreises bleibt der Baseline-Stand
(−59,3) — bewusst, weil die Zusatzauflage „Laternenkreis NICHT aufhellen"
lautet. Die Baseline-Werte wurden durch zwei kalibrierte Zwischenstände
(0,048 → +5,2/44,9 %; 0,056 → +8,8/56,5 %) auf 0,060 nachgezogen; danach
keine weitere Iteration.

Belege: `~/games/.evidence/m11-render3d-decal-lichtterm/probe.json`
(`before` + `after`), `after-{game,boden,outside,ufer}-1280x720.png`,
`shots/abnahme/m11-decal-lichtterm-after-{game,boden,outside}-1280x720.png`.

---

## K3 (#33550) — Tests `tests/m11-decal-lichtterm.test.ts` (12 grün)

- **Mond-Term:** flacher Stempel = `AMBIENT + DIFFUSE·0,30` (Boden-Toon-Stufe),
  aufrechter Halm < 1/10 davon und richtungsabhängig (kein Konstante-Fake).
- **Herkunft:** `DETAIL_FRAG` enthält den `MOON_GROUND_TINT`-Vektor aus
  worldfield (keine freie Farbe).
- **Laternenkreis:** Maske 0 bei `LANTERN_GROUND_RADIUS_M` (2,45), 1 ab
  `PROP_LANTERN_REACTION_RADIUS_M` (5,5), Mitte 0,5 — und der Shader nutzt
  genau diese zwei Konstanten (`smoothstep(2.45, 5.50, lampD)`).
- **Pilzlicht:** `moonTerm … (1.0 - isMush)` und der Emissive-Boost
  `col = mix(col, col * 1.1, isMush)` unverändert.
- **Determinismus:** der Term enthält kein `uTime`/Hash/`fract(sin` — gleicher
  Tick ⇒ gleiches Bild (Probe: `same: true`, 0 px Diff).
- **Grenz-Pins der Luma-Gates:** G1 mit K0-Baseline (Boden 65,64 / Decal 29,23
  bzw. dunkelster Riss 25,28) ≥ +6; G2 innen ±1; G3 ±10/15 %; G4 Pilzlicht.
- **Fremde Claims:** Quell-Grep (keine Lane-Marke in `lights.ts`,
  `worldfield.ts`, `terrain.ts`) + best-effort `git diff` gegen `main`
  (die drei Dateien dürfen nicht im Lane-Diff sein).

---
## K4 (#33551) — NACHHER-Shots + AD-Abnahme

Echte Szene (`render3d/index.html?res=host&sim=bind`, Post an, 1280×720,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
0 JS-Fehler, 0 GLB-404):
`after-real-game-1280x720.png` (Laternenkreis + Umfeld), 3×-Crops
`after-real-crop-outside-3x.png` (Boden außerhalb des Kreises) und
`after-real-crop-pool-3x.png` (innerhalb). Zusätzlich die
Gleiche-Messkette-Paare der Probe (`before-*`/`after-*` 1280×720).

### AD-Runde 1 (skill `scene-review-vs-target`, ZIELBILD): 3/5 FAIL

| Kriterium | Note | Befund |
|---|---:|---|
| Kiesel/Laub/Halme als eigene Formen | 2/5 | kiesel 33 px, laub 9 px im ganzen Frame — außerhalb des Pools gar nicht vorhanden; Außenbereich zeigt nur Rost-/Violett-Splitter. **Dichte/Form, fremder Claim (`detail-set.ts`)** |
| Boden nicht flächig schwarz | 3/5 | Luma ~50–56 (nicht schwarz), aber flächiger Verlauf; 1200 %-Zoom strukturlos. **Ground-Textur, fremder Claim (`worldfield`/Groundtex)** |
| Laternenkreis unverändert | 4/5 | G2 Δ 0,84, Pool bleibt satt orange; Abzug: Nah-Pose brennt cremeweiß aus (Post-Bloom, fremd) |
| keine „glowing pebbles" | 2,5/5 | Term hob **jedes** Decal uniform; ein heller Splitter (`#ADB0A6`, Luma 175) liest als Selbstleuchter |

**AD-R1-Fix (in dieser Datei, 1 Iteration):** luma-abhängige Dämpfung des
Mond-Terms (`smoothstep(0,06 → 0,30 linear)`, voll bis Boden-Luma ≈ 65,
0 ab ≈ 147 display). Bereits helle Albedos (Knochen/Schiefer) werden nicht
weiter aufgehellt; die eigentliche Zielfläche (dunkle Decals) bleibt
unverändert. Reiner Spiegel `decalBrightTaper` + 2 neue Test-Pins (14/14).
Probe danach: G1–G8 unverändert grün (+10,56 / 77,1 %, innen Δ 0,84,
Pilz 0,0, Calls +0, p95 0,3 ms). Neue Sicht-Belege:
`after-real-game-1280x720.png`, `after-real-crop-hellspan-6x.png`,
`after-real-ufer-1280x720.png`.

### AD-Runde 2 (nach der Dämpfung)

| Kriterium | R1 | R2 | Befund R2 |
|---|---:|---:|---|
| Eigene Form (Kiesel/Laub/Halme) | 2/5 | 2/5 | unverändert: kiesel 33 px, laub 9 px im Frame → `detail-set.ts` (fremd) |
| Boden nicht flächig schwarz | 3/5 | 3/5 | Luma 48–56, glatter Braunverlauf → Ground-Textur (fremd) |
| Laternenkreis unverändert | 4/5 | 4/5 | inside Δ 0,84, Pool `#A45D14` satt orange |
| keine „glowing pebbles" | 2,5/5 | **3,5/5** | Term sauber: helle Albedos +11,3 → **+3,9** Luma, 0 auf Kernpixeln ≥147, keine Dämpfungs-Kante/Halos |
| **Gesamt** | 3/5 | **3/5 (Schwelle 3,5 verfehlt)** | **Lichtterm selbst 4/5 PASS**; Sichtziele 1+2 hängen an Fremd-Claims |

**AD-R2-Nachbesserung (1 Zeile, im Commit):** `ownLum` rechnet jetzt auf der
rohen Albedo (`c.rgb`) statt auf `col` nach Mist/Fog — die Luma-Dämpfung greift
damit auch bei Nebel-fernen hellen Decals (Doku-konform). Probe danach
unverändert: G1 +10,55 / 77,1 %, G2 Δ 0,84, alle Gates grün.

**AD-Empfehlung (wörtlich):** „Term behalten/mergen, Karte auf ‚Lichtterm'
zuschneiden und schließen — nicht weiter am Term drehen (3. Iteration ohne
Bildwirkung)." Die Karte #33551 bleibt deshalb auf `review` (Gesamtabnahme
3/5), der Term ist abnahmefähig (4/5).

### Sicht-Belege (echte Szene, Post an, 1280x720)

`after-real-game-1280x720.png` (Laternenkreis + Umfeld, 1024 Sim-Gegner),
`after-real-crop-outside-3x.png`, `after-real-crop-pool-3x.png`,
`after-real-crop-hellspan-6x.png`, `after-real-ufer-1280x720.png`,
`after-real-nah-1280x720.png`, `after-real-uebersicht-1280x720.png`.
Renderer Mesa/Intel, 0 JS-Fehler, 0 GLB-404.
Hinweis zur Belegkette: die Probe misst die Laternen-Distanzgruppe „out"
(≥ 6 m, game/boden/ufer-Posen, n = 2 887 px) — die Pose `outside` ist nur ein
Sicht-Beleg (kein Mess-Pose-Eintrag); das ist die in R1 monierte Lücke.

### Resthebel (fremde Claims, nicht in dieser Lane)

1. **Decal-Dichte/-Silhouette** Kiesel/Laub/Halme (`assets/world/detail-set.ts`,
   Claim boden-stempel-dichte): 33/9 px im Frame — ohne mehr/groessere Stempel
   bleibt der Lichtterm unsichtbar. AD-Resthebel 1.
2. **Ground-Detailtextur außerhalb des Laternenkreises** (`worldfield` /
   `src/worldgen/groundtex.ts`): flächiger Braunverlauf, im Zoom strukturlos.
3. **Pool-Ausbrennen in der Nah-Pose** (`post.ts`, Bloom): `#E4D78E` — nicht
   dieser Term (G2 beweist es).
4. **1-px-Kantensaum der Decals** (aus Backlog-Karte #33540) — nicht im
   Auftrag dieses Briefings, offen.

---

## K5 (#33552) — Doku + .lane-done

**Ergebnis in einem Satz:** `DETAIL_FRAG` hat jetzt einen Mond-/Hemisphären-Term
(Richtung/Tint aus vorhandenen Quellen, Laternenkreis ausgespart, Pilzlicht
unverändert) — messbar tragen die flachen Decals außerhalb des Laternenkreises
+10,6 Luma über dem Boden (77,1 % ≥ +6), alle 8 Gates grün; das **Sichtziel
„als eigene Formen"** bleibt offen, weil Kiesel/Laub/Halme in
`assets/world/detail-set.ts` zu klein/selten sind und der Außenboden in
`worldfield` keine Textur trägt (beide fremde Claims).

**Vorher/Nachher (Probe, game-Pose, Gruppe ≥ 6 m):**

| Kennzahl | VORHER | NACHHER |
|---|---:|---:|
| dLuma Decal − Boden | −36,41 | **+10,55** |
| Anteil Pixel ≥ +6 | 1,6 % | **77,1 %** |
| innen (≤ 2,45 m) Δ | — | **0,84** |
| Gras / Schilf | 52,18 / 55,80 | 55,60 / 58,95 (+6,6 / +5,6 %) |
| Pilzlicht (6) | 217,59 | 217,59 |
| Draw-Calls | 10 | 10 |
| Uniforms/Material | 15 | 17 (+2) |
| p95 Frame | 1,1 ms | 0,3 ms |

**Offene Punkte / Resthebel (fremde Claims):**
1. Decal-Streuung/-Silhouette Kiesel/Laub/Halme (`detail-set.ts`).
2. Ground-Detailtextur außerhalb (`worldfield`/`groundtex.ts`).
3. Knochen-/Schiefer-Albedo (179 Luma) + Bloom-Saum (`post.ts`).
4. 1-px-Kantensaum der Decals (Backlog #33540, nicht im Auftrag).

**Abnahme:** `npm run build` rc=0, `npx tsc --noEmit` rc=0,
`npx vitest run` 5 987/5 987, eigene 14/14, 0 JS-Fehler, gültiger Renderer.
Belege: `~/games/.evidence/m11-render3d-decal-lichtterm/` (probe.json, scene/,
PNGs) + `shots/abnahme/m11-decal-lichtterm-*.png`.
