# Lane m11-render3d-night-exposure — Nachtszene-Exposure im Composite (M11)

Ziel (Bedarfsmeldung m11-render3d-post-grade, K5 art-director 2026-11-29): Die game/nah-
Kameras sind zu hell für das Moor-Nacht-Mood (lumaMean(game, mit Post) 111,7 > Korridor 110).
Hebel: **eine Exposure-Uniform im Composite** (`src/render3d/post.ts`), Nachtszene seitlich
senken. GRADE_CONTRAST (1,25) wurde NICHT erneut gedreht (Lesbarkeits-Untergrenze,
art-director-Empfehlung). `src/render3d/lights.ts`/`materials.ts` sind von der Lane
m11-render3d-lighting-mood belegt und wurden NICHT angefasst.

**Dateien (Disponent):** `src/render3d/post.ts`, `scripts/m11-render3d-night-probe.mjs`,
`tests/render3d-night-exposure.test.ts`, diese Doku, `shots/abnahme/m11-render3d-night-exposure-*`,
`.lane-done`.

## Methode

Probe-Skript `scripts/m11-render3d-night-probe.mjs` (Muster `m11-render3d-post-probe.mjs` —
gelesen, nicht geändert): Standard-Szene (`?res=host`), 640×360 Viewport 1:1, Kameras
game/overview(fern)/closeup(nah), Spieler eingefroren (`sight.setPose(anchor)`), 90 Frames
settle. Eine Bedingung (mit Post — der Exposure-Hebel ist renderzeit-neutral, Baseline ist
der graded Ist-Stand). Metrik je Shot: Near-White-% (min(R,G,B) ≥ 200), Luminanz p02/p98/mean,
Michelson, mean |Laplacian|; Frame-Timing 120 rAF-Intervalle. Aufruf unter Mess-Sperre:
`flock /home/ai/games/.lf-perf.lock node scripts/m11-render3d-night-probe.mjs --label before|after`

Belege: `~/games/.evidence/m11-render3d-night-exposure/night-before.json` + `night-after.json`
(+ je 3 Shots, before zusätzlich 2x). Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics
(RPL-S), OpenGL ES 3.2)` — echte iGPU, kein SwiftShader.

## Zielkorridor (VOR der After-Messung einmalig festgelegt, K2)

Übernommen aus der post-grade-Lane (weiterhin verbindlich), Michelson-Baseline auf die eigene
Vorher-Messung bezogen:

| Kriterium | Grenze | Vorher (K1, night-before.json) | Iter. 1 (0.98) | **Nachher (0.85, night-after2.json)** | |
|---|---|---|---|---|---|
| lumaMean(game, mit Post) | ≤ 110 | 111,69 | 109,47 | **95,09** | ✓ |
| lumaMean(fern, mit Post) | ≥ 55 | 55,48 | 55,49 | **55,47** | ✓ |
| lumaMean(nah) | (Beobachtung) | 113,45 | 111,21 | **96,62** | ✓ mitgenommen |
| Michelson(game) | nicht verschlechtern (≥ 0,2187 Baseline; post-grade-JSON 0,2198) | 0,2187 | 0,2195 | **0,2193** | ✓ |
| Near-White worst | ≤ 4,16 % | 0,04 % | 0,04 % | **0,04 %** | ✓ |
| frameAvg | ≤ Baseline + 0,06 ms (16,69) | 16,63 ms | 16,57 ms | **16,65 ms (+0,02)** | ✓ |

Hinweis Michelson: Der identische Build misst 0,2187 (mein K1-Lauf) bzw. 0,2198 (post-grade-
after.json) — Sampling-Differenz derselben Szene, dokumentiert statt 0,0003 nachzujagen.

## K2 Fix: Exposure-Uniform (nur src/render3d/post.ts)

Eine Uniform `uExposure` (Neutralwert 1.0), Wirkpfad **nach dem Grade-Pfad** (uGrade-clamp),
vor Vignette/Körnung, im bestehenden Composite-Shader — keine neuen Passes:

```
float expGate = smoothstep(0.28, 0.33, dot(color, vec3(0.299, 0.587, 0.114)));
color *= mix(vec3(1.0), vec3(uExposure), expGate);
```

- `NIGHT_EXPOSURE = 0.85` — Wert-Historie (kein Suchlauf, jede Stufe verbindlich):
  - **0.98** (Iteration 1, K2): traf alle Metrik-Korridore (game 109,47 ≤ 110), aber
    **art-director Runde 1: FAIL 2/5** — AbsDiff p99 = 4/255, perceptuell NICHT wahrnehmbar,
    Nah-Shot wirkt weiter wie Tagwiese. Direktor-Nachbesserung: „Gate-Kurve deutlich stärker
    im game-Luminanzbereich ansetzen“.
  - **0.85** (korrigierende Iteration, K3, verbindlich): −15 % auf den belichteten Nahbereich,
    klar über der Wahrnehmungsschwelle (game 95,09 ≈ 37 % Helligkeit). Michelson bleibt
    erhalten (uniforme Skalierung von p02/p98); fern bleibt unberührt (Gate).
- **Warum luminanz-gegatet:** Eine GLOBALE Multiplikation kann die beiden verbindlichen
  Korridore nicht gleichzeitig erfüllen — das Fenster ist leer (game braucht k ≤ 0,985,
  fern braucht k ≥ 0,991). Das Gate nutzt die saubere Luminanz-Trennung der Kameras:
  fern-p98 = 0,274 liegt unter der Gate-Kante 0,28 (pixelgenau unberührt → fern bleibt
  55,47 ≥ 55), game-p02 = 0,340 liegt über 0,33 (volle Wirkung).
- GRADE_CONTRAST unverändert 1,25 (art-director: Untergrenze Lesbarkeit, weiteres Drehen
  drückt Michelson).

## K3 Abnahme

Abnahme-Bilder in git: `shots/abnahme/m11-render3d-night-exposure-after-{game,fern}-{1x,2x}.png`
(2x nearest, nicht verzerrt; Stand after2/NIGHT_EXPOSURE 0.85). Vorher-Vergleich:
`~/games/.evidence/m11-render3d-night-exposure/night-before-{game,fern}*-2x.png`.

**art-director-Verlauf (Subagent, 2026-11-29):**

- **Runde 1: FAIL, 2/5** — Iteration 0.98 erfüllte die Metrik, war aber perceptuell nicht
  wahrnehmbar (AbsDiff p99 = 4/255), Nah-Shot wirkt weiter wie Tagwiese. Direktor:
  „Gate allein reicht nachweislich nicht; Gate-Kurve deutlich stärker im game-Luminanzbereich
  ansetzen oder mit env-/Licht-Karte koppeln." → korrigierende Iteration 0.85 (verbindlich).
- **Runde 2: PASS, 4/5** (Scope dieser Lane: Exposure) — eigene Nachmessung am 2x-Shot:
  game lumaMean 79,8 (2x-Sampling, Lane: 95,1 am 1x-Buffer — beide weit unter Korridor 110),
  AbsDiff vs. before mean 13,9 / p99 = 24 / max 71 → klar über Wahrnehmungsschwelle;
  fern 56,98 ≥ 55; Laternen-Glut trotz −15 % klar lesbar; keine Gate-Kante (max row-step
  4,04 außerhalb des HUD-Bands), kein Banding, Near-White 0,04 %, frameAvg +0,02 ms.
  Nicht 4,5+ weil: Michelson unverändert (nicht verbessert) und die Szene-Qualität
  „Moor-Nacht" hängt an der Farbpalette/Lichtquelle/Requisiten der parallel laufenden Lanes —
  End-Szenen-PASS bei M11-gate erst nach deren Beitrag.

**Weitergeleitet an Licht-/Env-Lane (art-director R1 „muss neu", offen, Bedarf in
`~/games/.dispatch/requests.md` 2026-11-29T04:00Z):** Moor-Palette statt sattem Tagesgrün im
Nahbereich, sichtbare Lichtquelle (Laterne am Spieler mit Bodenwirkung), 2–3 Requisiten-Typen
im Nah-Shot, Boden-Strukturvariation. Hebel: `lights.ts`/`materials.ts`
(m11-render3d-lighting-mood, läuft) + Terrain/Env (world-ground-mood/env-artist).

## K4 Guard-Test

`tests/render3d-night-exposure.test.ts` (Canvas-Stub, Muster `tests/render3d-post-grade.test.ts`),
4 Tests grün: Uniform-Vertrag (uExposure 0,85 nach art-director Runde 1, Neutral 1.0 im
Shader-Mix), Wirkpfad-Reihenfolge im Fragment-Shader (Grade → Exposure → Vignette),
Korridor-Assertions (Gate-Fenster trennt fern-p98/game-p02, After-Werte night-after2.json,
Sichtbarkeits-Pin: game −16,6 Luma > 10), keine neuen Passes (7 setRenderTarget-Folge
unverändert). Bestehender `tests/render3d-post-grade.test.ts` 6/6 unberührt grün.

## Offene Punkte / Optional

- **Mood-Hebel außerhalb dieser Lane (art-director Runde 1, „muss neu“):** sattes Tagesgrün
  des Nah-Bodens → Moor-Palette, sichtbare Lichtquelle am Spieler, Requisiten im Nah-Shot,
  Boden-Strukturvariation. Das sind **Licht-/Env-Lane-Arbeit** (`lights.ts`/`materials.ts`
  sind der laufenden Lane m11-render3d-lighting-mood zugeordnet, Terrain/Env bei
  world-ground-mood/env-artist) — Bedarf ist in `/home/ai/games/.dispatch/requests.md`
  gemeldet. Diese Lane kann mit dem Exposure-/Gate-Mechanismus Helligkeit, nicht Farb-
  stimmung liefern.
- **DoF-Target halbe Höhe (Optional-Karte, m11-proto-device-r2 FIX 3):** bereits im Stand
  umgesetzt (`DOF_HEIGHT_SCALE = 0.5`, post.ts, Kommentar FIX 3; DoF-RT halbe Höhe, Bloom
  bleibt 1/4) — die Karte ist damit gegenstandslos, kein separater Commit nötig.
- Post-grade-Korridore bleiben verbindlich und werden vom Guard-Test mitgepinnt.
- Falls die lighting-mood-Lane `lights.ts`/`materials.ts` ändert: Gate-Kanten 0,28/0,33 sind
  an die Luminanz-Bänder dieser Baseline gekoppelt (Guard-Test schlägt an, wenn game-p02 unter
  das Gate rutscht) — dann Kanten neu aus der Baseline herleiten, nicht im Loop drehen.
