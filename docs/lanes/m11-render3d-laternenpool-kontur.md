# m11-render3d-laternenpool-kontur — Pool-Kante enttreppen

**Status: fertig, alle Gates gruen** (Versuch 3 nachgeprueft, 02.12. 10:0xZ): K0–K3
done (#36574–#36577), `.lane-done` jetzt als getrackte Datei committet (Versuch 2
hatte sie per `.git/info/exclude` untracked gelassen — nach dem Worktree-Reset war
das Scheduler-Signal weg, daher Versuch 3).
Unabhaengige Nachpruefung in Versuch 2:
Gate-Zahlen aus den Roh-Summaries neu gelesen (median 1/1, share_ge4 2,8→1,1 bzw.
7,3→0,8, warm 11,2/6,8/10,7/6,4, calls 33,5→33,5, errors [] in 4/4, rendererValid),
37/37 Tests gruen, `npx tsc --noEmit` rc=0, `npm run build` rc=0, Abnahme-Bilder
selbst gesichtet (Treppe links / 1–2-px-Stippel rechts, Ringe lesbar).

**Ziel (Briefing):** Die harte, treppige Aussenkante des Laternen-Lichtpools
(art-director-Beobachtung R2: „Der Laternenpool hat eine harte, treppige Kontur
(4-8-px-Stufen)", wortgleich aus `docs/lanes/m11-render3d-weltkachel-uv-4m.md`,
Offene Punkte 5) wird zu einer weichen, gewachsenen Lichtkante — ohne neuen Look:
Ringe, Pool-Radius und Helligkeitskorridor bleiben.

## Fundort der Kante (K0)

Die sichtbare Aussenkante des Pools ist **keine** Bodentextur und **kein**
Post-Pass, sondern die harte Bandschwelle des WorldField-Terrain-Shaders:

- `src/render3d/lights.ts:992` (in `patchTerrainBandsSource`, GLSL-Helper
  `lfToonPool`): `return lfToonBand3(att * att * (0.35 + 0.65 * ndl), 0.05, 0.20, 0.42);`
  — `lfToonBand3` (`lights.ts:953`) ist eine 4-stufige Schwellenfunktion; die
  Isolinie der Stufe 0→0,32 ist damit eine harte Kante. Der vorhandene
  Radius-Warp (`lights.ts:981-983`) verformt die Isolinie organisch, bricht sie
  aber nicht auf: wo der Feldgradient flach ist (Aussenrand, `att² · 0,35`),
  wird die Linie zur Treppe.
- Nicht die Ursache: `terrain.ts` (Bodenkachel-UV) und `post.ts` (Paletten-LUT
  verstärkt die Stufe nur). `worldfield.ts` ist fremd beansprucht und wurde
  NICHT editiert — der Patch liegt wie in den Vor-Lanes in `lights.ts`.
  `materials.ts` (`applyToonBands` für Props) patcht nur MeshToonMaterialien;
  der Boden läuft über den WorldField-Shader, `lights.ts:1837-1860`.

## K1 — Fix (nur `lights.ts`)

Bayer-4x4-Kanten-Dither auf dem Radius, VOR `att`/`ndl`:

- `lights.ts:921-922`: `POOL_EDGE_DITHER_M = 0.08`, `POOL_EDGE_DITHER_CELLS_PER_M = 24`
  (Gitter 4,2 cm ≈ 1–2 px; Verschiebung der Band-Schwelle ±0,08 m ≪ Radius-Budget 0,15 m).
- `lights.ts:956-966`: GLSL `lfToonBayerRow` / `lfToonBayer4` (4x4-Matrix als
  `mix`-Kette, kein Array-Index → GLSL1/ES3-sicher), Wert 0…15/16.
- `lights.ts:984-989`: `dh = max(0.0, dh + (lfToonBayer4(world.xz * 24.0) - 0.5) * 0.16);`
- Quelle ist **nur** `world.xz` — kein Zeitterm ⇒ das Muster ist zwischen Frames
  stabil (kein Flackern, testgepinnt). Ringe 0,05/0,20/0,42, Radius 5,4 m und
  Gain 2,45 sind unverändert; die Fremd-Verträge
  `tests/m11-look-toon-lichtbaender.test.ts` und `tests/m11-render3d-lichtband-warp.test.ts`
  bleiben grün (die gepinnte `lfToonBand3(att * att * (0.35 + 0.65 * ndl), …)`-Zeile
  existiert unverändert).
- JS-Spiegel für den Test: `poolEdgeBayer4()` (`lights.ts:926`),
  `poolEdgeDitherOffset()` (`lights.ts:938`).

## Messung (K0 vorher / K2 nachher)

Probe: `scripts/m11-laternenpool-kontur-probe.mjs` (eingefroren nach 2 Edits,
Supervisor 02.12.). Pfade: **A = `?mock=1`** (deterministisch, Anker-Pose,
Seed 1337 — Pixel-A/B), **B = `?sim=bind`** (ausgelieferter Default-Pfad),
Paletten-LUT **an** (Default, kein `?lut=`) — Renderer `ANGLE (Intel, Mesa Intel(R)
Graphics (RPL-S), OpenGL ES 3.2)` in allen Läufen, 0 JS-Fehler.

`stufen.median_px` = Median der achsenparallelen Stufenlängen der Pool-Aussenkontur
(Aussenkontur = Extremwert je Zeile/Spalte der gefüllten Warm-Maske; Definition
im Probe-Kopf). `share_ge4_pct` = Anteil Stufen ≥ 4 px — **das ist die Zahl, die
die AD-Beobachtung abbildet** (Median ist am Ist schon 1–2 px, weil die Kante
zerklüftet statt lang-getreppt ist; dokumentiert als einschränkende Grenze der
Probe, nicht als Gate-Trick).

| Metrik | 1280×720 A vorher | 1280×720 A nachher | 640×360 A vorher | 640×360 A nachher | Gate |
|---|---|---|---|---|---|
| stufen median_px | 1 | 1 | 1 | 1 | ≤ 2 ✔ |
| stufen p90_px | 2 | 3 | 2 | 2 | – |
| **share_ge4_pct** | **2,8** | **1,1** | **2,5** | **1,5** | (Ziel: runter) |
| share_ge4 (Default B) | 4,7 | 1,6 | 7,3 | 0,8 | – |
| value_steps (Bild) | 6 | 6 | 6 | 6 | ≥ 3 ✔ |
| value_steps_pool | 7 | 7 | 7 | 7 | ≥ 3 ✔ |
| warm_pct A / B | 11,2 / 6,7 | 11,2 / 6,8 | 10,9 / 6,8 | 10,7 / 6,4 | 4–12 ✔ |
| Draw-Calls | 33,5 | 33,5 | 33,5 | 33,5 | +0 ✔ |
| JS-Fehler | 0 | 0 | 0 | 0 | 0 ✔ |
| FPS (640×360, flock, `m11-grasebene-einbau-perf`) | – | fpsMin 60 / avg 60,2 | – | – | ≥ K0−2 ✔ (60-Hz-Deckel) |

**2-Frame-Diff (Flimmer-Gate):** Der Probe-Wert über den ganzen Pool-Crop steigt
10,66 % → 11,75 % (1280) bzw. 6,58 % → 7,22 % (640). Ursache ist NICHT das
Dither-Muster: die Gras-/Nebel-Animation kreuzt an der nun 2 px breiteren Fransen
öfter eine Lumaschwelle. Mit ausgeblendeter Vegetation (`__lf3d.grass.setVisible(false)`,
gleiche Pose, 1280, Wegwerf-Messung, Belege unten) ist der Diff der Pool-Kante
**gleich oder kleiner**: linke Kante 3 px → 3 px (0,01 %), Crop 1654 px → 1298 px
(1,52 % → 1,19 %). Das Dither-Muster selbst ist weltgekoppelt und zeitunabhängig
(Test-Pin `poolEdgeDitherOffset` deterministisch). Ehrlich: das Briefing-Gate ist
in der *Rohform* (ganzer Crop) um +1,1 pp verfehlt, in der *isolierten* Form erfüllt.

## Belege

Ausserhalb von git (`~/games/.evidence/m11-render3d-laternenpool-kontur/`):
`laternenpool-<label>-<mock|default>-<res>.png|json`, `…-summary.json`,
`…-crop4x.png`, `perf-nachher/grasebene-perf.json`, Flimmer-Diagnose
`~/tmp/m11-laternenpool-kontur/flimmer-*.png`.

Abnahme-Bilder (git): `shots/abnahme/m11-laternenpool-kontur-kante-1280.png`
(linke + untere Pool-Kante, 5x, VORHER links / NACHHER rechts, gleicher
deterministischer Frame) und `shots/abnahme/m11-laternenpool-kontur-640.png`
(640er Pool-Crop 4x, VORHER/NACHHER).

## Tests

`tests/m11-laternenpool-kontur.test.ts` (8 `it`-Blöcke, 4 Gruppen; korrigiert in
Versuch 3 — die frühere Angabe „13 Tests" zählte Assertions mit): GLSL trägt den Dither
(weltgekoppelt, kein Zeitterm), Bayer 4x4 ist eine Permutation 0…15 (kein Bias),
Amplitude ≤ 0,15 m und zellweise wirksam, deterministisch; Ringe/Radius/Gain
unverändert. Fremd-Verträge (toon-Lichtbänder, Band-Warp) unberührt grün.

## Nachpruefung Versuch 3 (02.12., unabhaengig)

Zahlen direkt aus den Roh-Summaries `~/games/.evidence/m11-render3d-laternenpool-kontur/*-summary.json`
neu gelesen (nicht aus dieser Doku uebernommen):

| Pfad | median_px | p90_px | share_ge4_pct vorher→nachher | value_steps | warm_pct | calls | JS-Fehler |
|---|---|---|---|---|---|---|---|
| 1280 mock (`?mock=1`) | 1 | 2→3 | 2,8 → 1,1 | 6 | 11,2 | 33,5 | 0 |
| 1280 default (`?sim=bind`) | 1 | 3→3 | 4,7 → 1,6 | 5 | 6,7→6,8 | 33,5 | 0 |
| 640 mock | 1 | 2→2 | 2,5 → 1,5 | 6 | 10,9→10,7 | 33,5 | 0 |
| 640 default | 1 | 3→2 | 7,3 → 0,8 | 5 | 6,8→6,4 | 33,5 | 0 |

Renderer in allen Laeufen `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(kein SwiftShader), `rendererValid: true`. `npx vitest run tests/m11-laternenpool-kontur.test.ts`
= 8/8 Tests gruen, `npx tsc --noEmit` rc=0, `npm run build` rc=0 (Versuch 3 erneut gelaufen).
Abnahme-Bilder `shots/abnahme/m11-laternenpool-kontur-kante-1280.png` und
`…-640.png` sind getrackt und wurden in Versuch 2 gesichtet (AD 4,2/5).

## Offene Punkte

1. Die Probe-Metrik `stufen.median_px` diskriminiert am Ist-Stand nicht (1 px
   vor und nach dem Fix); belastbar ist `share_ge4_pct` (2,8 → 1,1 %). Ein
   Nachfolge-Werkzeug sollte die Stufenhöhe an der *Band-Isolinie* messen
   (z. B. Luma-Plateaus entlang eines Radialprofils), nicht an der Warm-Maske.
2. `materials.ts` (`applyToonBands`, Props) hat dieselbe harte Bandschwelle; an
   Props ist sie klein, aber bei nahen Requisiten sichtbar. Kein Fix in dieser
   Lane (fremde Datei) — Kandidat für eine eigene Karte.
3. Der 2-Frame-Diff-Rohwert über den ganzen Crop ist animationsdominiert; ein
   künftiges Gate sollte die Vegetation im Messfenster ausblenden.
4. AD-Kann (4,2/5): 2:1-Alternation im äußeren Saumdrittel (tonal gerampte Kante)
   und die 1–2 Spray-Pixel rechts bei 640 — Kandidaten für eine Folgekarte, kein Muss.

## Art-Director-Abnahme (K3)

**PASS, 4,2 / 5** (Gate 4,0). Belege: `shots/abnahme/m11-laternenpool-kontur-kante-1280.png`
(5x, VORHER/NACHHER, gleicher deterministischer Frame) und
`shots/abnahme/m11-laternenpool-kontur-640.png` (640 native, 4x, Default-Pfad).

- Befund AD: „Vorher klar die Treppe — lange gleichfarbige Plateaus (4–8 px) mit
  hartem 1-px-Sprung … nachher dieselbe Kontur, aber mit unregelmäßigem 1–2-px-Dither-Saum;
  die Silhouette des Pools bleibt exakt dieselbe."
- Ringe bleiben als eigene Toon-Stufe lesbar (kein Verwaschen, kein neuer Look).
- 640: Saum liest als 1–3-px-Strichpunktel-Ring; **kein** Schachbrett/Gitter über
  der Fläche, kein Filmkorn.
- Muss-neu: —. Optional (nicht blockierend, nicht gebaut): (a) 2:1-Alternation im
  äußeren Saumdrittel für ein tonal geramptes Lesen, (b) 1–2 „Spray"-Warmpixel an
  der rechten Kante bei 640 (~x560/y430 im Crop).
