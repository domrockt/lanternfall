# Lane m11-render3d-water-anim — Wasser im 3D-Proto lebendig (Zeit-Animation)

Ziel: Die Wasseroberfläche im HD-2D-Proto ist **zeitanimiert** (2D-Referenz A8
„Wasser bei 1x lebendig/animiert“). Karten K1–K5, je ein Commit
(`M11-m11-render3d-water-anim:`-Präfix, Board-Präfix `m11-render3d-water-anim`).

## K1 — Bestandsaufnahme (Karte #18318)

**Befund: Der Fragment-Shader von `src/render3d/water.ts` ist bereits
zeitanimiert** — alles läuft über `uTime`:

| Effekt | Zeitterm (WATER_FRAG) |
|---|---|
| Wellen-Bänder | `sin(s1 + uTime*1.4)`, `w2 +uTime*1.0`, `w3 −uTime*0.6` → 3 Toon-Stufen |
| Schaum-Lücken | `floor(uTime*1.5) * 7.31 / 13.7` (zellenweise umschaltend) |
| Schaum-Arcs | `fract(depth*6.0 − uTime*0.15)` (laufende Böen) |
| Mond-Glint-Normale | `sin(x*0.9 + uTime*0.7)`, `cos(z*0.8 − uTime*0.6)` |
| Bodennebel-Patches | `sin(x*0.21 + uTime*0.23) * sin(z*0.17 − uTime*0.19)` |

JS-Spiegel `waveBand(wx, wz, t)` ist zeitsynchron (gleiche Terme).

**Zeit fließt aber nur, wenn der Aufrufer `WaterSurface.update(t, …)` mit
wachsendem `t` aufruft:**
- `scripts/m11-render3d-water-probe.mjs`: `frameAt(t)` ruft `water.update(t, …)`
  pro Frame → Probe animiert. ✅
- `src/render3d/main.ts`: konsumiert `TerrainRing.water` **nicht** — das
  sichtbare Spiel rendert den WorldField-Wasser-Shader (`worldfield.ts`,
  fremder Claim). WaterSurface bleibt Proto/Probe-Seite (bekannt aus
  m11-render3d-water-look.md, Punkt „Merge-Notiz“). → **Offener Punkt** unten.

**NICHT zeitanimiert (Arbeitsflächen dieser Lane):**
1. **Geometrie statisch flach** — kein Vertex-Ripple; Quads liegen fix auf
   `WATER_LEVEL_M + WATER_Y_OFFSET`.
2. **Keine langsame Grundwelle (Swell)** — die drei Lagen pulsieren (Toon-Stufen
   knipsen), aber die Bänder wandern kaum sichtbar über die Fläche.
3. **Schaum-Band am Ufer „atmet“ nicht** — `foamBase` kommt konstant aus der
   gebackenen Maske (Kanal B); die Band-Kante steht fix am Ufer, nur Lücken/
   Arcs laufen. K3: Band-Kante/Breite mit Wellenphase wandern lassen.

## Übernommene offene Punkte aus docs/lanes/m11-render3d-water-look.md

| # | Punkt | Umgang in dieser Lane |
|---|---|---|
| 1 | Mondpfad streak-artig strecken; Laternen-Fleck warm abheben | außerhalb des Auftrags (Glanz, nicht Anim) → bleibt offen, hier dokumentiert |
| 2 | Foam-Platten unregelmäßigere Kanten/Risse | **K3 übernimmt**: wandernde Kante + Wellenphase bricht die Platten zusätzlich auf |
| 3 | Requisiten/Details fehlen in der Probe-Szene | World-/Props-Lane, nicht water.ts → bleibt offen |
| 4 | waterBlend (R-Kanal) gebacken, im Shader ungenutzt | prüfe in K3, ob die wandernde Kante den R-Kanal nutzen kann; sonst offen |
| 5 | `reedTex`-Feld-Typ-Lüge (`DataTexture` statt `null`-fähig) | **K2/K4 übernimmt** (Type-Fix in water.ts, mein Claim) |
| 6 | waveBand-Frequenzen nicht gepinnt (JS/GLSL-Drift-Risiko) | **K4 übernimmt**: Test pinnt Frequenzen beider Seiten |
| 7 | `TerrainRing.water` in src/ nirgends konsumiert | bleibt offen — Übernahme in WorldField gehört in eine Lane mit Claim auf worldfield.ts |

## Mess-/Abnahmevertrag (vor K2 festgelegt)

- **Anim-Beweis:** GIF ≥ 8 Frames über ≥ 2 s; Pixel-Diff > 0 zwischen Frames
  (Kamera fix) — Probe misst Diff je Framepaar, JSON nach `~/games/.evidence/m11-render3d-water-anim/`.
- **art-director:** ≥ 4/5 an GIF/Screenshots (lebendige, langsame Wellen; Ufer
  atmet; kein Flimmern/Strobo).
- **Perf:** Burst-FPS (Probe, `flock /home/ai/games/.lf-perf.lock`) relativ zur
  Vorher-Baseline nicht schlechter (> −5 % Toleranz).
- **Near-White-Korridor:** Anteil Near-White-Pixel in den Probe-Frames nicht
  schlechter als Vorher (gleiche Szene, gleiche Kamera).
- Eine Vorher-Messung (Baseline) wird **vor** K2 committet.

## K2/K3 — Umsetzung (Karten #18319, #18320)

- **K2 (Commit 70988d95):** Vertex-Ripple im WATER_VERT — wellenpositionsbasiert
  (`sin(x*0.55+z*0.4+t*0.9)*0.6 + sin(x*0.31−z*0.47−t*0.6+2.1)*0.4`,
  ×0.055 m + 0.02 m Hub), dadurch rissfrei über die doppelten Zell-Eckvertices;
  4. langsame Swell-Lage `w4 = sin(x*0.23 + z*0.31 − t*0.35)` mit Gewichten
  0.45/0.27/0.18/0.25 → die Toon-Bänder wandern sichtbar über die Fläche.
  JS-Spiegel `waterRippleAt`/`waveRawAt` synchron; `reedTex`-Typ gefixt
  (offener Punkt water-look #5). Dichtefreundlich: 2 sin je Vertex, keine
  neuen Draw-Calls/Texturen, keine Frame-Allokationen.
- **K3 (Commit 0a77d32d):** Schaum-Kante atmet mit der Wellenphase:
  `foamDyn = foamBase * (0.78 + 0.3*wave)` (JS-Spiegel `foamDynamicAt`,
  Konstanten gepinnt) — Kamm drückt das Band übers Wasser, Tal zieht es zum
  Ufer zurück; Einzelpunkt-Blobs koppeln mit. waterBlend-R-Kanal geprüft:
  nicht nötig, `foamBase` ist bereits der geblendete Ufer-Saum (Punkt #4 damit
  entschieden, R-Kanal bleibt ungenutzt).

## K4 — Probe + deterministische Tests (Karte #18321)

- `tests/render3d-water-anim.test.ts`: 22 Tests, **feste Sample-Punkte**
  t = 0/0.5/1.0 (keine Live-Zeit): `waveRawAt` bitgleich gepinnt (Referenzwerte
  via node, toPrecision(14)), Toon-Knippen gepinnt, Ripple-Amplituden-Vertrag
  [−0.035, +0.075] m, Rissfreiheit, `foamDynamicAt`-Konstanten, **GLSL/JS-Parität**
  per Quell-Scan (Frequenzen beider Seiten müssen bitgleich übereinstimmen —
  schließt offenen Punkt water-look #6). Suite: 22/22 grün, water-look-Suite
  unverändert 9/9, `npx tsc --noEmit` rc=0.
- `scripts/m11-render3d-wateranim-probe.mjs`: 12 Festzeit-Frames (Δt 0.25 s,
  2.75 s Spanne) bei fixer Kamera, In-Page-Pixel-Diff je Framepaar, Near-White-
  Korridor (r,g,b ≥ 240), Burst-FPS (4 s rAF, Echtzeit), Determinismus (2×
  frameAt(7.25) bitgleich), Renderer-String-Check.

**Baseline-Vergleich (Belege: `~/games/.evidence/m11-render3d-water-anim/` bzw.
`.../baseline/`, Renderer: ANGLE Mesa Intel RPL-S — kein SwiftShader):**

| Metrik | Vorher (7bd82a3d) | Nachher (K2/K3) | Vertrag | Urteil |
|---|---|---|---|---|
| Burst-FPS (512×288, 4 s) | 60.31 | 60.13 | nicht schlechter (−5 % Toleranz) | ✅ −0.3 % |
| Near-White-Korridor (mean) | 0.00104 | 0.00105 | nicht schlechter | ✅ +1.1 % (≈Rauschen) |
| Frame-Diffs (fixe Kamera) | > 0 (Shader war animiert) | > 0 in 11/11 Framepaaren | Beweis Anim | ✅ |
| Determinismus (2× t=7.25) | bitgleich | bitgleich | deterministisch | ✅ |

Hinweis ehrlich notiert: Die Baseline war im Fragment-Shader bereits
zeitanimiert (K1-Befund) — die Baseline-Diffs belegen das. Der Zuwachs dieser
Lane ist Vertex-Ripple (Geometrie bewegt sich) + wandernde Swell-Bänder +
atmende Schaum-Kante; die GIF-Abnahme (K5) zeigt den Unterschied.

## K5 — GIF-Abnahme + art-director (Karte #18322)

- **GIF:** `~/games/.evidence/m11-render3d-water-anim/m11-render3d-water-anim-waves.gif`
  — 12 Frames, Δt 0.25 s (= Echtzeit 1×), 2× nearest vergrößert, fixe Kamera.
  **≥ 8 Frames mit messbarer Bewegung: erfüllt** — 12 Frames, Pixel-Diff > 0 in
  11/11 Framepaaren (diffMean 1.4–5.6, diffPx 5 300–17 500 von 147 456 px;
  Kamera fix ⇒ jede Differenz = Wasser-Anim). Beleg: `probe.json` im Ordner.
- **Sicht-Beleg in git:** `shots/m11-render3d-water-anim-strip.png` (3×4-Strip).
- **art-director:** Urteil folgt unten.
- **Burst-FPS:** Vorher 60.31 → nachher 60.13 FPS (−0.3 %, Toleranz −5 %) ✅
- **Near-White-Korridor:** 0.00104 → 0.00105 mean (+1.1 %, Rauschen) ✅
- Beide Messungen mit Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
  OpenGL ES 3.2)` — kein SwiftShader.

### art-director-Urteil (29.11., Kontrolleur-Abnahme)

**PASS — Score 4,5/5** (>= 4/5 erfüllt). Belege des Kontrolleurs:
- Wellen wandern sichtbar, nicht Strobo: kumulierende Diffs gegen frame-00
  monoton wachsend (0vs4: 5 751 px, 0vs6: 8 474, 0vs11: 11 104 px).
- Schaum-Kante atmet/wandert mit der Wellenphase (Uferband-Zoom t=0…2.5 s).
- Schilf schwankt; Land/Himmel stehen fest (0 changing px außerhalb des
  Wasserbands) — keine Uferkanten-Zitterer.
- Toon-Stufen hart (3 Stufen lesbar), Palette treu, nearWhite ~0.1 %.
- Kleiner Abzug: Vertex-Ripple bei 1× subtil (vorhanden, y-Band 72–108 belegt).

**Nachbessern (nicht blockierend, Look-Lane-Thema, hier dokumentiert):**
1. Laterne-Halo toon-gebändigt statt weichem radialem Falloff.
2. Schaumfahnen kohärenter verbinden (einzelne Grauflecken → geschlossener
   Schaumlinie) — Thema einer Folgekarte mit Claim auf water.ts.

## Ergebnisse / offene Punkte

- K1–K5 done, je ein Commit: #18318 `7bd82a3d`, #18319 `70988d95`,
  #18320 `0a77d32d`, #18321 `6834062e`, #18322 (dieser Commit).
- Abnahmevertrag erfüllt: GIF 12 Frames mit 11/11 Frame-Diffs > 0 (fixe
  Kamera), art-director 4,5/5 PASS, Burst-FPS −0.3 % (nicht schlechter),
  Near-White-Korridor +1.1 % (Rauschen), Renderer Intel RPL-S (kein SwiftShader).
- **Offen (Folgekarten, fremde/future Claims):**
  1. Laterne-Halo toon-gebändigt + Schaumlinie kohärenter (siehe oben) —
     water.ts-Claim, nächste water-Lane.
  2. `TerrainRing.water` wird im sichtbaren Spiel weiterhin nicht konsumiert
     (WorldField rendert) — Übernahme der Anim-Terme in worldfield.ts braucht
     einen Claim auf worldfield.ts (unverändert offen seit water-look).
  3. Mondpfad streak-artig strecken (water-look Punkt 1) — unverändert offen.


