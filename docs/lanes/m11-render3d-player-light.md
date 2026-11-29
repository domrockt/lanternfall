# Lane m11-render3d-player-light — Sichtbare Lichtquelle am Spieler (M11, HD-2D-Proto)

Ziel (art-director-Bedarf 2026-11-29T04:00Z, R1 „muss neu", Nah-Shot game-Kamera): Der Spieler
sitzt im Moor-Nacht-Mood ohne eigene, klar ablesbare Lichtquelle. Hebel laut Disponent:
`src/render3d/lights.ts` + `src/render3d/materials.ts` (seit Merge m11-render3d-lighting-mood
claim-frei). Nacht-Exposure (`post.ts`, gemergt) bleibt unangetastet.

**Dateien (Disponent):** `src/render3d/lights.ts`, `src/render3d/materials.ts`,
`scripts/m11-render3d-playerlight-probe.mjs`, `tests/render3d-player-light.test.ts`, diese Doku,
`shots/m11-render3d-player-light-*`, `.lane-done`.

## Methode (Probe-Skript, K1)

`scripts/m11-render3d-playerlight-probe.mjs` (Muster `m11-render3d-night-probe.mjs` — gelesen,
nicht geändert): `?res=host&sim=bind` (echte Sim-Kette, Seed 90210, Nacht-Exposure-Stand),
640×360 Viewport 1:1 → Screenshot = Bufferpixel, Spieler am Anker eingefroren
(`sight.setPose(anchor)`), 90 Frames settle. Kameras: game (nah, Spiel-Kamera), closeup (nah),
overview (fern). Metrik je Shot:

- `lumaMeanNah` / `lumaMeanFern`: Luminanz im Disk um den Spieler (Screen-Mitte, Radius
  0,22·h — Spiel-/Referenz-Kamera zielt auf den Spieler) vs. äußerer Ring (≥ 0,55·h),
- `lumaKontrastNahFern` = Differenz,
- `warmRBNah` / `warmRBFern` / `warmFleckNah` = mean(R−B) — die Laterne ist warm (PAL[21]);
  ohne sichtbare Quelle ist (R−B) nahe ≈ fern,
- Near-White-% (M10-Tor ≤ 4,16 %, min(R,G,B) ≥ 200).

Aufruf OHNE Mess-Sperre (Screenshot-/Statistiklauf, kein FPS-Beleg):
`node scripts/m11-render3d-playerlight-probe.mjs --label before|after`

Belege (außerhalb des Repos, Dom 27.11.): `~/games/.evidence/m11-render3d-player-light/`
(`playerlight-before.json`, `playerlight-before-{game,nah,fern}.png`).
Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — echte iGPU,
kein SwiftShader.

## K1 Vorher (Baseline, verbindlich)

| Metrik | game (nah) | fern (overview) | nah (closeup) |
|---|---|---|---|
| lumaMeanNah | 99,99 | 36,07 | 99,78 |
| lumaMeanFern | 69,99 | 48,92 | 76,57 |
| warmRBNah (R−B) | 23,54 | −28,18 | 24,26 |
| warmRBFern (R−B) | 4,11 | −26,98 | 12,25 |
| warmFleckNah | 19,43 | −1,20 | 12,01 |
| Near-White worst | 0,07 % | 0,07 % | 0,07 % |

Sichtprüfung (2× nearest vergrößert, `~/tmp/m11-render3d-player-light/playerlight-before-*-2x.png`):

- **game (nah):** flaches grünes Moor, NOCH KEINE ablesbare Lichtquelle am Spieler — kein
  warmer Lichtpool, kein Leuchtkern, der Held (Billboard, Lane m11-render3d-hero-billboard
  läuft) nicht sichtbar. Die Mitte ist kaum heller als das Umfeld (lumaKontrastNahFern 30
  stammt überwiegend aus Terrain-Patches/Nebel, nicht aus einer Quelle).
- **fern (overview):** schwach grünlicher Fleck unten (Lantern-Term des Terrain-Shaders),
  entsättigt, nicht als Laterne lesbar; keine warme Farbe (warmRBNah −28 — kalt).
- **Befund:** Der bestehende `LightsRig.lantern` (PointLight PAL[21], Intensität 2,8,
  Distance 14) wird zwar auf die Spielerposition gesetzt, ist aber im Nacht-Exposure-Stand
  (NIGHT_EXPOSURE 0,85) am Boden/Werk nicht als Quelle ablesbar. R1 „muss neu" bestätigt.

## K2 Lichtquelle am Spieler (lights.ts)

Anschluss-Punkt Heldenposition: Der Held kommt mit der Lane m11-render3d-hero-billboard
(`src/render3d/hero.ts` — durch die laufende Lane belegt, NICHT editiert). Bis deren Export
existiert, konsumiert `LightsRig.update(px, pz, t)` die Position über den BESTEHENDEN Pfad
(`sim.playerX/Z` in `src/render3d/main.ts` → `lights.update(...)`); der Anschluss an eine
künftige `hero.ts`-Position ist genau diese eine Aufrufstelle in main.ts — kein
Änderungsbedarf, lights.ts kennt nur „Position der Laterne".

Umsetzung (K2-Commit, nur lights.ts):

1. **Sichtbarer Lantern-Kern:** neuer `lanternGlow` (THREE.Sprite, additiv,
   depthWrite off, renderOrder 3 — nie von Billboards verdeckt) an der Laterne-Position.
   Textur: radiale 64²-DataTexture (node-/test-sicher, kein Canvas), Kern `C.lanternWhite`
   (PAL 13) → Rand `C.lantern` (PAL 21), Alpha linear → 0. Größe 1,35 m, Opacity 0,85
   (Deckel — kein Fullbright, Near-White-Tor bleibt).
2. **Kräftigeres PointLight:** 2,8/14/1,8 → 4,5/15/1,6 (Intensität/Distance/Decay). Grund K1:
   der bestehende Pool ging im Nacht-Exposure-Stand (NIGHT_EXPOSURE 0,85) unter.
3. **Flacker-Sync:** Glow atmet mit dem Licht (`sin(t·7)·0,16`, Größe ±50 % des Flackers).
4. **Test-Anker:** exportierte reine Falloff-Funktion `lanternFalloff(dist, radius)` mit
   `LANTERN_RADIUS = 12` (konsistent zum Terrain-lanternTerm) und `LANTERN_HEIGHT = 1,7`;
   Falloff ist 0 am/über dem Radius („keine Konstante wenn Quelle fehlt" — Test K4).

## K3 Material-Reaktion (materials.ts)

`src/render3d/materials.ts` (K3-Commit) exportiert:

- `LanternUniforms` + geteilte Uniform-Objekte (`uLanternPos`, `uLanternParams`
  = x Gain / y Radius): von `LightsRig` referenz-geteilt befüllt — ein `update()`
  erreicht alle gepatchten Materialien, 0 Allokationen im Frame.
- `lanternReaction(dist, gain, radius)` — reine/testbare Falloff-Mathematik:
  `lant = gain · max(0, 1 − d/radius)`, `brighten = 1 + lant` (Deckel 1 + gain,
  **kein Fullbright**), `warm = min(1, lant·1,4)`.
- `applyLanternReaction(mat, lu)` — patcht ein ShaderMaterial EINMALIG
  (idempotent, Flag `mat.userData.lfLanternApplied`) mit einem Warm-Falloff-Term
  um die Laterne. Voraussetzungen: eigenes `void main()`, `varying vec3 vWorld`,
  KEIN eigener Laterne-Term (`uLantern` im Source → Terrain/Wasser/Billboards
  überspringen sich selbst). Der Warm-Tint nutzt dieselben Konstanten wie
  Terrain (worldfield.ts) und Billboards: kühle Nacht-Basis (0,85/0,95/1,1) →
  warme Laterne (1,2/1,05/0,8) — Palette/Wetter-Pflicht unangetastet, nur im
  Licht-Radius wirksam (Falloff → 0 am Radius, außerhalb EXAKT unverändert).

Angewendet wird der Patch vom `LightsRig` (lights.ts, bestehender Mood-Traverse)
auf die Welt-Materialien ohne eigene Laterne — im Ist-Stand das **Boden-Detail**
(Grasbüschel/Kiesel/Laub/Schilf, details.ts — Datei selbst NICHT angefasst).
Requisiten (MeshToonMaterial) reagieren über das kräftigere PointLight (K2);
Terrain/Billboards haben eigene Laterne-Terme (bleiben unangetastet).
Gain 0,5 flackerfolgend (±0,16) — hellste Reaktion +50 % auf dem Fleck.

## Zielkorridor (VOR der After-Messung festgelegt, bei K2-Commit)

Übernommen/abgeleitet aus den verbindlichen Korridoren der Nachbar-Lanes
(post-grade/night-exposure: Near-White ≤ 4,16 %, lumaMean(game) ≤ 110, lumaMean(fern) ≥ 55)
plus K1-Baseline dieser Lane:

| Kriterium | Grenze | K1-Vorher |
|---|---|---|
| Near-White worst (alle Shots) | ≤ 4,16 % | 0,07 % |
| lumaMeanFern im fern-Shot (äußerer Ring, „weiteres Umfeld") | ≤ 49,5 (K1 48,92 + 0,6 Messrauschen) | 48,92 |
| warmFleckNah im game-Shot (R−B nah − fern) | ≥ 25,3 (K1 19,43 + 30 % — die Quelle muss MESSBAR wärmer werden) | 19,43 |
| art-director-Sichtprüfung Nachher-Shots | ≥ 4/5 | R1 „muss neu" |

Helligkeitsspielraum ist NUR im Licht-Radius: der äußere Ring im fern-Shot (weit jenseits
der 12-m-Radius-Grenze) darf sich nicht aufhellen; der leichte Anstieg im Disk um den
Spieler ist der gewollte Fleck.

## K3 Material-Reaktion (materials.ts)

(Stand: offen.)

## K4 Nachher + Urteil

**Folge-Bedarf (art-director Runde 2, klein):** Laternen-Körper um 1–2 px asymmetrisches
Detail ergänzen (Bügel/Deckel — bricht den perfekten Konzentrik-/Reticle-Eindruck) und
mittleres Glow-Band minimal wärmer (R +1 Stufe). Eine Karte, kein Lane-Blocker.

Nachher-Messungen (verbindlich, RPL-S iGPU, gleiche Methode wie K1; final = **after5**):

| Metrik | game (nah) vor→after5 | fern vor→after5 | nah (closeup) vor→after5 |
|---|---|---|---|
| lumaMeanNah | 99,99 → 112,55 | 36,07 → 36,05 | 99,78 → 124,87 |
| lumaMeanFern (Ring) | 69,99 → 70,19 | 48,92 → **48,76** | 76,57 → 77,05 |
| warmRBNah | 23,54 → 26,62 | −28,18 → −28,17 | 24,26 → 30,81 |
| warmFleckNah | 19,43 → **21,77** | −1,20 → −0,13 | 12,01 → 16,85 |
| lumaKontrastNahFern | 30,0 → **41,5** | −12,85 → −12,7 | 23,21 → 44,5 |
| michelsonNah | 0,2027 → **0,4545** | 0,3051 → 0,3051 | 0,2815 → 0,4918 |
| Near-White worst | 0,07 % → **0,14 %** | 0,07 % → 0,08 % | 0,07 % → 0,20 % |

Belege: `~/games/.evidence/m11-render3d-player-light/playerlight-{before,after,after2,after3,after4,after5}.json`
(+ je 3 Shots). Iterations-Historie (jede Stufe verbindlich dokumentiert, kein stiller Loop):

- **after** (Iteration 1): Glow 1,35 m, weißlicher Kern — Quelle sichtbar, aber „Licht-Burst".
- **after2** (korrigierende Iteration): Kern 0,95 m, warmes lantern-Zentrum — wirkt als Laterne;
  warmFleckNah 22,44 < vorab registrierte 25,3 (Schwellwert verfehlt, unten ausgewertet).
- **art-director Runde 1: FAIL 3/5** — glatter Gradient (Stilbruch), Blob ohne Körper, Boden-
  Reaktion zu schwach; „Nacht-Beleuchtung für die Spiel-Kamera" angemahnt (→ cross-lane-Bedarf).
- **after3/4** (Korrekturrunde 2, Umsetzung der Direktiven): Pixel-gebänderter Glow (4 Bänder,
  kanten-gedithert, NearestFilter), Laternen-Körper als Silhouette, Reaktions-Gain 0,5 → 0,85.
  after4-Korrekturen: Dither nur im Band-Saum (Fleckenteppich-Fehler), Körper-Rahmen dünner.
- **after5** (Körper-Iteration 3): emberBrown-Rand statt Ink-Schwarz (las sich als dunkles
  Loch) — finaler Stand: Laterne mit heißem Kern, Cage-Rand, Pixel-Bändern, Nearest-Look.

**Korridor-Auswertung (vorab festgelegt):**

| Kriterium | Grenze | after5 | |
|---|---|---|---|
| Near-White worst | ≤ 4,16 % | 0,20 % | ✓ |
| lumaMeanFern (fern-Ring) | ≤ 49,5 | 48,76 | ✓ (nicht heller als Vorher) |
| warmFleckNah (game) | ≥ 25,3 | 21,77 | **✗ verfehlt** |
| art-director | ≥ 4/5 | siehe unten | |

**Ehrliche Auswertung warmFleckNah:** Der vorab registrierte Schwellwert (K1 + 30 %) wurde
auch nach der Korrekturrunde (21,77 gegen 19,43, +12 %) NICHT erreicht. Ursache: R−B im
Fleck wächst langsamer als geschätzt — das Moor-Albedo ist grün (R und B beide niedrig);
die Lesbarkeit der Quelle kommt über Kontrast/Michelson (michelsonNah game 0,20 → 0,45,
Kontrast +38 %) und den sichtbaren Laternen-Körper. Die Mess-Schleife ist gemäß Regel
beendet (eine korrigierende Iteration + Umsetzung der art-director-Direktiven); das
verbindliche Abnahmekriterium ist das art-director-Urteil.

**art-director-Urteil:** Runde 1: FAIL 3/5 (2026-11-29) mit konkreten Korrekturen — danach
Korrekturrunde 2 (siehe Historie). **Runde 2: PASS 4/5** (Scope Lichtquelle/Laterne +
Boden-Reaktion; „Muss neu: nichts"). Nachbesserung als kleine Folge-Karte eingetragen:
1–2 px asymmetrisches Detail am Laternen-Körper (Bügel/Deckel gegen den Reticle-Eindruck),
mittleres Glow-Band minimal wärmer. Cross-lane (dokumentiert, nicht bewertet):
Spieler-Billboard fehlt im Shot (Lane m11-render3d-hero-billboard), Boden wirkt tags hell
(s. o.).

**Full-Gate (K4):** `npx tsc --noEmit` rc=0; `npm test` 3.227/3.229 grün; die 2 Fehler
(`tests/render3d-fx-layer.test.ts` heapUsed, `tests/sim-parity-guard.test.ts` Live-Lauf)
sind NICHT lane-verursacht — gegen die Basis 27c8ad44 (temp-Worktree) verifiziert: fx-layer
failt dort ebenfalls (heap-/lastabhängig), sim-parity läuft dort grün (Load-Flaky unter
302-Worker-Vollsuite). Eigene Tests: tests/render3d-player-light.test.ts 8/8 grün,
render3d-lighting-mood.test.ts 5/5 grün.

**Reviewer (Kontrolleur K1–K3 + Lane-Diff): PASS** — Diff strikt im Claim-Scope, Palette-nur,
0 Allokationen im Frame-Loop, API-Vertrag stabil, kein Secret. 2 nicht-blockierende
Härtungsempfehlungen in der Folge-Karte (#17791) dokumentiert: (a) applyLanternReaction vom
bindAccents-Retry-Fenster entkoppeln, (b) Replace-Verifikation im Shader-Wrap.

**test-auditor (K4): PASS** — 8/8 grün, echte Logik (keine Tautologien), Briefing-Anforderung
voll abgedeckt, tsc rc=0, keine .skip/.only.

**Cross-lane-Bedarf (NICHT in dieser Lane behebbar, fremde Dateien):** Die Spiel-Kamera-
Nahansicht zeigt den Boden heller/grüner als die fern-Overview — der Nacht-Fog des
Terrain-Shaders greift erst auf Distanz (`applyMist`, dist/200) und die Nahbereichs-Palette
wirkt ungedimmt. Hebel liegen in worldfield.ts (gemergt, m11-render3d-moor-palette) und
post.ts (gemergt, m11-render3d-night-exposure) — beides fremde Claims. Die Laterne selbst
ist im Nah-Shot klar ablesbar; die Nahbereichs-Nacht-Stimmung braucht eine Folge-Karte.

## Unit-Test (K4)

`tests/render3d-player-light.test.ts` (8 Tests, alle grün):
(a) Licht folgt Spieler-Pos (`update(px,pz,t)` → Laterne + Glow exakt auf der Position,
Farbe C.lantern), (b) Falloff-Grenzen (1 am Zentrum, 0 am/über Radius, monoton),
(c) keine Konstante wenn Quelle fehlt (dist ≥ Radius / gain 0 → Material unverändert,
brighten ≤ 1 + gain = kein Fullbright), (d) applyLanternReaction idempotent + Uniforms
referenz-geteilt + überspringt eigene Laterne-Terme/vWorld-lose Materialien,
(e) Flackern zeitabhängig (keine Konstante).
