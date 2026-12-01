# Lane m11-look-toon-lichtbaender (Hebel 2 der Lookdev-Leiter)

**Auftrag:** Die riesige weiche Orange-Scheibe um den Helden wird ein Laternen-LICHTPOOL mit drei
harten Ringen (Toon-Lichtbänder), Mond in 3 Bändern, Ambient ~(0.10,0.12,0.19). Gilt für Boden UND
Props. **Kein** Extra-Glow-Disc unter dem Helden.

**Nach Vorbild:** `coding-brain/Wissen/Vorbilder/Landschaft HD-2D Lookdev-Leiter.md`, Hebel 2 aus
`~/games/.lookdev/lookdev.js` (`LIGHT_GLSL` → `lightAt` + `band3`). Zielbild der Abnahme ist
`~/games/.lookdev/shots/lookdev-stage2.png` (Stufe 2 = Toon-Lichtbänder), NICHT das KI-Zielbild.

**Claims:** `src/render3d/lights.ts`, `src/render3d/materials.ts` (+ Test, Probe, diese Doku).

---

## K0 — Vorher-Messung und Ursache der Scheibe (#33997)

**Probe:** `scripts/m11-look-toon-probe.mjs` (Werkzeug, kein Deliverable). Echter Spiel-Renderpfad
`src/render3d/index.html?mock=1`, Spiel-Kamera `sight.setCamera("game")`, 1280x720, Player-Anker
(seed=1337, Welt-Seed 1234) + 2 Nachbarposen.

> Hinweis Ist-Briefing vs. Messung: der Brief nennt warm_pct 36 %. Am 01.12. (main 762efcf7c) misst
> der Spiel-Pfad **16,9 %** — die 36 % stammen aus dem älteren APK/Lookdev-Stand. Die 3 Posen
> streuen nur ±1,3 pp, der Wert ist stabil.

| Messung | palette | luma_mean | warm_pct | green_pct | value_steps | edge_pct | focal_ratio |
|---|---|---|---|---|---|---|---|
| default p0 (Spiel heute) | 0,7 | 58,4 | **16,9** | 4,6 | 6 | 4,3 | 1,22 |
| default p1 | 0,7 | 58,1 | 18,7 | 4,4 | 6 | 3,9 | 1,26 |
| default p2 | 0,7 | 59,0 | 16,1 | 5,8 | 6 | 3,3 | 1,27 |
| `?post=0` (Post-Kette aus) | 0,7 | 21,4 | 5,5 | 4,4 | 4 | 3,7 | 1,27 |
| `?dbg=albedo` (Welt ohne Licht-Term) | 0,7 | 48,7 | 3,5 | 67,8 | 6 | 6,8 | 0,74 |

Vergleich Lookdev Stufe 2/6: palette 100 %, warm 7 %, green 19 %, edge 6,9 %.
Lookdev **Stufe 2** gemessen (gleiche Metrik): luma_mean 33,6, focal_ratio 1,38, warm 3,3, value_steps 3.

**Woher kommt die Scheibe? (belegt):**
1. **Licht:** Laternen-`PointLight` `lights.ts:1027` — `LANTERN_INTENSITY = 4.5`, `LANTERN_DIST = 15`,
   `LANTERN_DECAY = 1.6` leuchtet die `MeshToonMaterial`-Bodenkacheln (`terrain.ts:216-222`) mit glattem
   Abstand-Falloff über ~15 m. Ohne Licht-Term (albedo) bleiben nur **3,5 %** warm.
2. **Post:** `?post=0` fällt warm auf 5,5 % — Bloom-/Grade-Stufen der Post-Kette verbreitern den warmen
   Kern um **+11,4 pp** auf 16,9 %.
3. **Mesh-Disc:** ausgeschlossen (im albedo-Lauf keine warme Fläche um den Helden).

**KORREKTUR der Quelle (K1, gemessen):** Punkt 1 war unvollständig. Nach Absenken des PointLights
(4,5→1,6, 15→5,6 m) und nach dem Toon-Band-Patch auf allen `MeshToonMaterial` blieb warm_pct bei
**16,7/18,5/16,8** — die Scheibe war unberührt. Der Boden des v2-Pfads ist **kein MeshToonMaterial**,
sondern der WorldField-`TERRAIN_FRAG`-Shader (`worldfield.ts`): `lanternTerm` (R **2,45 m**,
quadratischer Ease-out) × `LANTERN_MULT 2,1` × `warm`-Tint. Genau dieser Term + Bloom ist die Scheibe.
`worldfield.ts` ist fremd beansprucht → der Patch sitzt in `lights.ts` (`patchTerrainBands`), wie im
Briefing als Fix-Stelle genannt („bzw. der Licht-Patch in lights.ts").

Belege: `~/games/.evidence/m11-look-toon-lichtbaender/looktone-vorher.json` + 5 PNGs
(`looktoon-vorher-{default-p0,p1,p2,postoff-p0,albedo-p0}.png`). Renderer: Mesa Intel iGPU (RPL-S),
Draw-Calls 37-39/Frame, 0 JS-Fehler.

**Abnahme-Grenzen (VOR der Messung fixiert):** warm_pct 4-12 (Gate des Hebels), Draw-Calls
≤ Vorher + 2, fpsMin Tablet ≤ 2 unter Vorher, 0 JS-Fehler, AD ≥ 4/5 gegen `lookdev-stage2.png`.

---

## K1 — Band-Licht für die Laterne (#33998)

**Hebel:** `materials.ts` `band3` / `lanternBandTerm` / `applyToonBands` (MeshToonMaterial: Props,
Bosse) **+** `lights.ts` `patchTerrainBands` (WorldField-TERRAIN: Boden — der eigentliche Träger).

- Abfall 1:1 Lookdev: `att = clamp(1 − dh/R)`, `l = att² · (0.35 + 0.65·NdotL)`,
  `band3(l, 0.05, 0.20, 0.42)` → **0 / 0,32 / 0,62 / 1,0**.
- Laternenfarbe (2.5, 1.55, 0.55), Pool-Radius **5,4 m** (Brief: ca. 5,6), Pool-Gain 1,95
  (worldfield `LANTERN_MULT` 2,1), Ringfarb-Gain 1,25 (worldfield 1,4).
- `dh` = horizontaler Abstand zur Laternen-Achse, `NdotL` aus der 3D-Richtung zur Laterne mit
  Wrap 0,2 (`dot·0.8 + 0.2`, Lookdev `wrap`-Term) → **die Ringe brechen am Relief** (flache Flächen
  fallen eine Stufe tiefer).
- Laternen-`PointLight` bleibt nur als Grundfüllung im Pool: 1,6 / 5,6 m / decay 2.
- Kein Extra-Glow-Disc (existierte nicht; albedo-Lauf belegt es).

**Warum 2 Iterationen (Begründung der Abweichung, mit Messung):**

| Stand | warm p0/p1/p2 | luma_mean | Ringe |
|---|---|---|---|
| Iteration 1 (R 5,6, Gain 2,1, Tint 1,4) | 13,0 / 12,3 / 11,5 | 35,5 | ja |
| Iteration 2 (Gain 1,95, Tint 1,25) | 12,4 / 9,7 / 10,9 | 35,2 | ja |
| **Iteration 2b (R 5,4)** — Stand der Abnahme (vor Isophoten-Bruch) | **11,8 / 9,6 / 10,4** | **34,9** | ja |
| nach AD-Korrektur 2 (Weltraum-Noise am Radius, K3) | **11,2 / 8,7 / 10,0** | **34,7** | ja, gebrochen |

Gate warm_pct 4-12 → mit Iteration 2b in **allen drei Posen** erfüllt. Die R-Abweichung (5,4 statt 5,6)
ist die kleinste Stellschraube, die alle Posen unter 12 bringt; Schwellen bleiben die Lookdev-Werte.

**Test-Pin:** `tests/m11-look-toon-lichtbaender.test.ts` (16 Tests): vier Stufen exakt, Profil monoton,
Ring-Grenzen bei ≈ 1,8 / 3,0 / 4,3 m, Relief-Bruch (NdotL 0 < NdotL 1), Shader-Injektion genau EIN
`void main()`, geteilte Uniforms (Referenz), idempotent, Nicht-Toon unangetastet.

Belege: `~/games/.evidence/m11-look-toon-lichtbaender/looktone-nachher.json` + 5 PNGs.

---

## K2 — Mond-Bänder (#33999)

Im selben Shader-Patch (`patchTerrainBands`, ein `main`, keine zweite Störstelle):

- Mond-Rampe vorher: `d > 0.35 ? 1.0 : (d > 0.05 ? mid : low)` (2 Schwellen, smooth-ish).
- Jetzt: `band3(clamp(d·0.5+0.5), 0.25, 0.55, 0.78)` → 4 Stufen, Boden **0,32** = Ambient-Niveau.
  Das ist der Ersatz für `uAmb (0,10/0,12/0,19)`: der Boden-Shader ist multiplikativ
  (`albedo · light · tint`), ein additiver Ambient-Term würde bei `light = 0` nichts tragen —
  der Band-Boden 0,32 × `MOON_GROUND_TINT` entspricht dem Ambient-Anteil (Messung: luma_mean
  34,9 gegen Lookdev Stufe 2 = 33,6, also kein Abdunkeln über das Ziel hinaus).
- MeshToonMaterial-Props behalten ihre `toonGradientMap` (3 Stufen) — sie liegt in `materials.ts`
  und ist damit schon die 3-stufige Toon-Rampe; der Mond-Term des PointLight-freien Materials wird
  vom standard three-Licht (DirectionalLight `moon`, 0,9) bedient.

Messung K2 (gleicher Lauf wie K1, `value_steps` als Band-Struktur): 5 (vorher 6, Lookdev Stufe 2: 3).
focal_ratio 1,27-1,39 (Lookdev 1,38) — der Held bleibt der hellste Fokus.

---

## K3 — Nachher, Kontaktbogen, Perf (#34000)

**Kontaktbogen:** `shots/abnahme/m11-look-toon-lichtbaender-vergleich.png`
(VORHER p0 | NACHHER p0 | Lookdev Stufe 2, je Vollbild 1280x720 → 640x360 + 1,5x-Crop auf den Pool).

**lookmetrics (1280x720, Spiel-Kamera, 3 Posen, Stand der Abnahme):**

| Metrik | Vorher (p0/p1/p2) | Nachher (p0/p1/p2) | Lookdev Stufe 2 | Gate |
|---|---|---|---|---|
| warm_pct | 16,9 / 18,7 / 16,1 | **11,2 / 8,7 / 10,0** | 3,3 | 4-12 ✔ |
| luma_mean | 58,4 / 58,1 / 59,0 | **34,7 / 33,3 / 35,5** | 33,6 | – |
| focal_ratio | 1,22 / 1,26 / 1,27 | **1,24 / 1,38 / 1,20** | 1,38 | ≥ o. Vorher ✔ |
| value_steps | 6 / 6 / 6 | **5 / 5 / 5** | 3 | 5..9 ✔ |
| edge_pct | 4,3 / 3,9 / 3,3 | **6,6 / 5,6 / 5,4** | 2,8 | Detail + ✔ |
| flat_run_pct | 0,0 | **0,0** | 8,6 | 0 ✔ |

**AD-Runde 1 (Note 3/5, Gate 2 FAIL):** Ringe vorhanden, aber „perfekte Kreise, Airbrush-Scheibe"
(Isophoten 268 vs 269 px Radius = kein Relief-Bruch) und Kanten ohne Plateau. Umgesetzt (AD-Korrektur 2,
Commit c799dcdec): Weltraum-Noise verformt den Pool-Radius vor der Quantisierung — große 2,5-m-Loben
plus 0,35-m-Jitter; die Isophoten brechen jetzt organisch, die drei Stufen bleiben. Messwerte danach:
warm 11,2 / 8,7 / 10,0 (Gate gehalten), luma 34,7 / 33,3 / 35,5, focal 1,20-1,38.

**Grenze dieses Hebels (belegt, fremder Claim):** Die Kantenweichheit von 20-40 px stammt NICHT aus
dem Band-Shader (der quantisiert hart: 4 Werte, kein smoothstep), sondern aus der Post-Kette
(`post.ts`: Bloom + DoF, Claim `m11-look-paletten-lut`). AD-Korrektur 1 („Quantisierung nach
Fog/Tonemap") ist deshalb ein Post-Hebel, kein Band-Hebel → offener Punkt für die Post-Lane.

**Technik:**
- Draw-Calls/Frame (Probe, Frame-60-Mittel): 37 / 38 / 39 → **37 / 38 / 39** (+0, Gate +2 ✔).
- fpsMin Tablet-Klasse (`m11-perf-endgame-burst-probe.mjs`, 2560x1600, M25-Phase, flock):
  vorher 19,0 (fpsAvg 29,3) / nachher **27,1** (fpsAvg 39,9) → +8,1 (Gate „höchstens 2 unter Vorher" ✔).
  Renderer beider Läufe: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))`, gültig.
- 0 JS-Fehler in Probe und Perf-Lauf.
- `npm run build` rc=0, `tsc --noEmit` rc=0, `npm test`: 6095/6103 grün; die 8 roten Tests aus dem
  Vollauf sind **lastbedingte Flakes**, nicht dieser Lane geschuldet: dieselben 6 Dateien
  (`m4b-terrain`, `main-bossmirror-live`, `render3d-groundtex-feinschliff`, `render3d-nah-fog`,
  `worldgen-fels-fuss`, `worldgen/terrain`) laufen isoliert auf DIESEM Branch und auf dem Basis-Commit
  740322569 je 60/60 grün. Ein echter Bruch war `render3d-shader-wrap-rest` (Format-Pin auf die
  Import-Zeile) — im Commit b70b41b02 behoben, ohne Assertion zu ändern.
- **player-view-check (ehrlich):** Der APK-Default zeigt den Hebel NOCH NICHT. v2 läuft hinter
  `?r=three`, der APK-Standard ist bis M11-gate der Phaser-v1-Pfad (AGENTS.md „v2 HD-2D-Overhaul").
  Gemessen wurde der echte v2-Renderpfad (`src/render3d/index.html?mock=1`, Spiel-Kamera) — genau die
  Sicht, die nach dem M11-gate der Default ist. Ein APK-Beleg ist in dieser Lane nicht möglich, ohne
  den Default umzustellen (fremde Entscheidung).

---

## K4 — Doku und Abschluss (#34001)

**AD-Abnahme (Skill scene-review-vs-target, Zielbild = Lookdev Stufe 2):**

| Runde | Note | Gate 2 (3 Ringe, gebrochen) | Gate 3 (Held hellster Fokus) | Kernaussage |
|---|---|---|---|---|
| R1 | **3/5** | FAIL | PASS (schwach) | „Ringe da, aber Rampe statt Stufe; Isophoten perfekte Kreise (268/269 px) → kein Relief-Bruch, Airbrush-Scheibe" |
| R2 (nach Isophoten-Bruch) | **3,5/5** | **PASS** | **PASS (schwach)** | „Isophoten-Bruch gelungen — das war der Hauptmangel. Für 4 fehlen (a) harte Bandkanten (20–40 px aus Bloom/DoF) und (b) Farbe: Pool liest ‚Feuer' statt ‚Laterne'. Nächster Hebel: nur post.ts → dann 4." |

**Ergebnis ehrlich:** Der Hebel ist umgesetzt und messbar (warm 16,9 → 11,2 %, drei gebrochene Ringe,
Held bleibt Fokus, 0 Draw-Call-Kosten, fpsMin besser). Das AD-Tor ≥ 4/5 ist mit **3,5/5 NICHT erreicht** —
die beiden genannten Restpunkte liegen ausserhalb der Lane-Claims:
(a) Bandkanten-Breite = Bloom/DoF in `post.ts` (Claim `m11-look-paletten-lut`; der Band-Shader
quantisiert hart), (b) Lampenfarbe (2.5,1.55,0.55) ist im Briefing fixiert. Bedarf als Zeile in
`/home/ai/games/.dispatch/requests.md` eingetragen.

**Offene Punkte / Grenzen:**
- Der Boden-Patch hängt an GLSL-Ankern aus `worldfield.ts` (`lanternTerm`-Signatur, `LANTERN_SHAPE`,
  `LANTERN_MULT`-Mix, Mond-Rampe). Ändert eine worldfield-Lane diese Zeilen, greift der Patch nicht
  mehr (er patcht dann bewusst NICHTS statt halb) → dann muss der Hebel nach `worldfield.ts` wandern.
  Sauberer Ort wäre `worldfield.ts` direkt (fremder Claim, Bedarf notiert).
- Der Ring-Bruch kommt aus Weltraum-Noise, nicht aus Per-Vertex-Relief (AD: „optisch reicht das, Lookdev
  ist feiner granuliert"). Nächster Hebel dort: Detail-Normalmap im Boden oder Band-Schwelle an den
  Höhen-Gradient koppeln.
- `palette_pct` bleibt 0,7 — die 32-Farben-Quantisierung ist die LUT-Lane (`m11-look-paletten-lut`),
  nicht dieser Hebel.
- APK-Default: siehe K3 `player-view-check` (v2 hinter `?r=three`, APK bleibt Phaser-v1 bis M11-gate).
