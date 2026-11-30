# Lane m11-render3d-wisp-drift-clamp

Anlass: AD-Recheck-Abnahme m11-render3d-wisp-nah-ruinen-recheck (Urteil 4/5),
Nachbessern 1: ruin_fallen_arch — Wisp am Anker im Closeup nicht bildlesbar.
Dortige boundCount/centerDist-Messung lief auf BASIS-Positionen (ohne Drift);
gerendert driftet der Wisp bis ~0,7 m horizontal vom Anker weg.

Karten: #24748 K1 Vorher-Messung · #24749 K2 Fix · #24750 K3 Tests · #24751 K4 Abnahme.

## K1 — Vorher-Messung (#24748)

Probe (NEU, kein Konflikt mit dem m11-kulisse-*.mjs-Claim):
`npx tsx scripts/m11-wisp-drift-clamp-probe.mjs --label vorher --expect drift`

- Source of Truth: importiert die ECHTEN Funktionen aus src/render3d/details.ts
  (makeWisps, wispRuinAnchors, wispDrift) — vor dem K2-Fix Fallback
  (Basis unangepasst, k = 1) = exakt das Shader-Verhalten vor dem Fix.
- Rendernahe Messung: gerenderte Position = Basis + wispDrift(t)·k,
  t = 0…120 s in 0,5-s-Schritten (241 Samples, Drift-Perioden bis ~90 s).
- Messdefinitionen gepinnt: boundCount = Wisps ≤ 1,0 m (gerendert);
  centerDist = Anker → Cluster-Zentrum der gebundenen Wisps (gerendert).

Ergebnis (~/games/.evidence/m11-render3d-wisp-drift-clamp/vorher.json):

| Anker | boundCountMin/Max | centerDistMax | nearestDistMax |
|---|---|---|---|
| ruin_well | **0** / 2 | 0,994 m | 1,184 m |
| ruin_statue | **0** / 2 | 0,993 m | 1,399 m |
| ruin_fallen_arch | **0** / 2 | 0,998 m | 1,341 m |
| ruin_stairs | **0** / 2 | 0,994 m | 1,197 m |

Befund datenbelegt: in drifthohen Phasen ist der Wisp GERENDERT komplett
aus dem 1,0-m-Radius (boundCountMin = 0 an allen 4 Ankern) bzw. bis ~1,0 m
vom Anker-Clusterzentrum entfernt — Basis-Messwerte (0,34–0,48 m) allein
bescheinigen damit zu Unrecht Ankerbindung. Gate "drift-befund-dokumentiert" PASS.

## K2 — Fix: Wisp-Drift nahe Anker clampen (#24749)

Commit 5b0aa4f5, nur src/render3d/details.ts. Zwei Hebel, beide lane-lokal:

1. **Drift-Multiplikator** `wispAnchorClampK(d)` (JS-Spiegel) — in WISP_VERT
   als `drift * iMeta.z` (iMeta.z war der unbenutzte Slot, Stride unverändert):
   k = 0.2 innerhalb 1.0 m Ankerabstand → Rest-Auslenkung ≤ 0.7·0.2 = 0.14 m
   horizontal, weicher Smoothstep auf k = 1 ab 1.4 m (kein Pop), außerhalb
   bitgleich unverändert (k = 1 exakt, keine Float-Arithmetik).
2. **Radiale Basis-Anziehung** in buildWispData (wispAnchorFit): gerenderte
   Basis = Anker + k·(Basis − Anker). Nur so landet die GESAMTE Auslenkung vom
   Anker (Basis 0.34–0.48 m + Drift) im K4-Band centerDist ≤ 0.3 m — reines
   Drift-Clampen würde am Basis-Abstand scheitern (K1: selbst ohne Drift
   centerDistMax ~0.48 m).

Erhalt: makeWisps-Platzierung bitgleich (Pins der ruinen-anker- und
sight-hidehero-Proben messen weiter die unangepasste Basis), Drift-Formel
bitgleich (nahband-Pins), GLOW_VERT (Glühwürmchen) nutzt iMeta.z nicht,
WISP-Farbe/Kern/Halo/Nacht-Tor unberührt. 142 der 150 Wisps sind fern des
Ankers — deren Instanzdaten sind exakt wie vor der Lane (Float32-Speicherung).

## K3 — Tests (#24750)

tests/render3d-wisp-drift-clamp.test.ts (10 Tests, grün):
Clamp-Fenster (0.2 ≤ 1.0 m, 1.0 ab 1.4 m, monoton/stetig), JS-Spiegel =
GLSL-Spiegel (iMeta.z = fround(wispAnchorClampK(d)), Basis = Anker +
k·(Basis − Anker), fern bitgleich), rendernahes Anker-Band in Test-Mathematik
(boundCount ≥ 1 UND centerDist ≤ 0.3 m über 241 Samples je Anker), Erhalt-Pins
(Drift-Formel, makeWisps 150/2-je-Anker deterministisch, WISP_TINT/FLOOR/
CORE/BAND/TOON, Nacht-Tor, Ein-Sprite-UV).
Erhalt-Pflicht grün: render3d-tuerkis-akzente, render3d-wisp-form,
render3d-wisp-nahband, render3d-wisp-ruinen-anker (30 Tests).

## K2-Revision — Pull verworfen, Drift-only (Begründung, datenbelegt)

Zwischenstand 5b0aa4f5 zog die Wisp-Basis radial auf den Anker (k·(Basis−Anker),
k = 0.2 → Rest-Abstand 0,05–0,10 m). Probe-Beleg dieser Variante:
~/games/.evidence/m11-render3d-wisp-drift-clamp/ (shots der Zwischenruns) —
**die Wisps waren an 4/4 Ankern IM Closeup NICHT sichtbar**. Ursache (Projektions-
Diagnostik, Kamera CAM_SETUP.closeup dist 7.5/tilt 36°/fov 25):

1. **Prop-Verdeckung:** der Ruinen-Anker liegt IM Fußabdruck des Props. Ein Wisp
   ≤ 0,3 m am Anker (0,05–0,19 m über Grund — Bodenbindung der wisp-nahband-Lane)
   ist aus der 36°-Kamera hinter dem Prop-Steinwerk. Die Recheck-Lane
   dokumentierte genau das als „Prop-Verdeckung".
2. **Mathematische Unverträglichkeit des K4-Bandes „centerDist ≤ 0,3 m":**
   lesbar ist der Wisp erst ab ~0,3 m NEBEN dem Prop (Recheck-Band 0,34–0,48 m,
   dort als korrekt gepinnt und als Erhalt bestätigt). centerDist ≤ 0,3 m über
   alle Drift-Phasen erfordert Pull auf ≤ 0,15 m → immer verdeckt. Band ODER
   Bildlesbarkeit — beides gleichzeitig ist geometrisch unmöglich.

Entscheidung ( begründet festgehalten, kein Hand-Tuning-Loop): **nur die Drift
clampen** — exakt der Briefing-Hebel („WISP_VERT + JS-Spiegel (wispDrift)",
„Drift-Amplitude fällt auf 0 bis ≤ 0,3 m Rest-Auslenkung innerhalb ≤ ~1,0 m
Ankerabstand, außerhalb unverändert"). Basis bleibt bitgleich (stärkerer Erhalt:
auch die Anker-Wisp-Basen sind unverändert, Recheck-Band 0,355/0,481/0,418/0,338
bitgleich). k = 0.2 innerhalb 1,0 m → Drift-Rest-Auslenkung ≤ 0,7·0.2 = 0,14 m
≤ 0,3 m (AD-Vorgabe „Drift clampen ≤ 0,3 m").

## K4 — Nachher-Probe + AD-Kontaktbogen (#24751)

Probe (gleiche Datei, Gate auf die korrigierte Definition):
`npx tsx scripts/m11-wisp-drift-clamp-probe.mjs --label nachher --expect band --shots shots/abnahme`

Ergebnis (~/games/.evidence/m11-render3d-wisp-drift-clamp/nachher.json):

| Anker | boundCountMin/Max | Basis-Cluster (Recheck-Band) | Drift-Rest-Auslenkung | nearestDistMax |
|---|---|---|---|---|
| ruin_well | **2** / 2 | 0,355 m (bitgleich) | 0,059 m | 0,42 m |
| ruin_statue | **2** / 2 | 0,481 m (bitgleich) | 0,185 m | 0,63 m |
| ruin_fallen_arch | **2** / 2 | 0,418 m (bitgleich) | 0,170 m | 0,56 m |
| ruin_stairs | **2** / 2 | 0,338 m (bitgleich) | 0,177 m | 0,49 m |

- **boundCount ≥ 1 im 1,0-m-Radius: 4/4 über ALLE 241 Zeit-Samples** (vorher:
  zeitweise 0 — der Wisp driftete komplett aus dem Radius). Das ist der Kern-
  Gewinn: der Wisp bleibt DAUERHAFT am Anker statt ihn zeitweise zu verlassen.
- Drift-Rest-Auslenkung ≤ 0,185 m ≤ 0,3 m (AD-Vorgabe) an allen 4 Ankern.
- Gate "anker-band-nachher" PASS, Renderer Mesa Intel (RPL-S) (kein SwiftShader),
  0 JS-Fehler.

### AD-Kontaktbogen (shots/abnahme/m11-wisp-drift-clamp-nah-*.png)

Framing v3 (wesentlicher Befund!): **der sight-Look-at-Resolver greift die ERSTE
Instanz des Rezepts (samples/instances[0]) — die liegt 2,7–4,0 m NEXT zur
details-Layer-Anker-Position, an der die Wisp-Gebindung hängt** (Diagnose:
ruin_well Offset 3,99 m, ruin_statue 2,67 m, ruin_fallen_arch ~2,9 m). Die
Closeups der Recheck-Lane (und der ersten beiden Probe-Läufe dieser Lane)
haben den Wisp-Anker NEVER geframt — die dort sichtbaren „Wisps" waren
Hintergrund-Irrlichter. Korrektur: Look-at AUS, Kamera über die Spieler-Pose
auf den wahren Anker (setPose(Anker − 2 m süd), hideHero an, Laterne 2 m
entfernt). Shot-Zeitpunkt deterministisch: die Probe wartet auf die Drift-Phase
mit maximaler kameraseitiger Auslenkung (post.tSec-Hook, shotAtTSec im JSON).

Ergebnis: **teal Wisp (Kern + Halo) an allen 4 Ankern bildlesbar** — Positionen
pixelgenau mit der Drift-Projektion abgeglichen (diagnostische Gegenprobe:
vorhergesagte px (555–616, 214–243) = sichtbare Wisps im Kontaktbogen).
Kontaktbogen: shots/abnahme/m11-wisp-drift-clamp-nah-kontaktbogen.png
(2×2 nearest) + je Anker Fullframe + 3×-nearest-Zoom.

### Fremd-Befunde (nicht diese Lane, requests.md)

1. **sight-Look-at-Offset:** resolveSightLookAtFromStatus (main.ts) löst das
   ERSTE Rezept-Exemplar; die Ruinen-Landmark-Anker (details.ts, wispRuinAnchors)
   liegen 2,7–4,0 m davon entfernt. Alle look-at-geframten Belege ("Prop + Wisp
   am Anker")framten bislang das falsche Exemplar.
2. **Prop am Anker teils nicht gerendert:** in den Nah-Frames steht am
   details-Anker teilweise KEIN Prop (Statue/Arch/Stairs) — vermutlich
   Prop-Budget/Culling in Prop-Fernbereichen (propsGltf.ts, fremd). Der Wisp
   liest sich trotzdem sauber als Anker-Marker; für den AD-Wunsch „Prop + Wisp"
   müsste das Prop-Layer Anker-Props priorisieren.

## AD-Abnahme (#24751)

Subagent art-director (Skill scene-review-vs-target) auf dem Kontaktbogen +
Zooms. **Urteil: PASS — Note 4** (Muss neu: nichts).

| Anker | bildlesbar | Note |
|---|---|---|
| ruin_well | PASS (Kern teils an Laternenkante, teal/orange komplementär) | 4 |
| ruin_statue | PASS (bester Frame) | 4,5 |
| ruin_fallen_arch | PASS (auch im 1×-Frame sofort erkennbar) | 4,5 |
| ruin_stairs | PASS (zusätzlicher zweiter Wisp sichtbar) | 4 |

Datenbeleg von der AD geprüft (nachher.json: boundCountMin 2 an 4/4 Ankern,
Clamp ≤ 0,186 m, Basis-Band bitgleich). Nicht blockierende Nachbessern:
1. Punktierte Ring-Kontur um den Kern = **absichtliches Dither-Band**
   (WISP_BAND_ALPHA 0.5, Hash-Stipple zwischen Kern und Halo, tuerkis-dichte
   K3, testgepinnt in render3d-tuerkis-akzente) — kein Artefakt, keine Änderung.
2. „Glimmernd" als GIF belegen (2–3 s Core-Puls) — ergänzender Beweis, Puls/
   Halo-Atmung existiert (wispGlow, WISP_FLOOR 0.45); als offener Punkt für eine
   Folge-Karte notiert (die Recheck-Abnahme hatte Muss 2a „glimmernd" bereits
   bestätigt).
