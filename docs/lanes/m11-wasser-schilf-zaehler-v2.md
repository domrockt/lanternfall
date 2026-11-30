# Lane m11-wasser-schilf-zaehler-v2 — Differenzbild-Stufen-Zähler (Folgelane schilf-stufen-zaehler)

Offener Punkt 1 der Lane m11-wasser-schilf-stufen-zaehler: 7/40 Gegenprobe-Horste
(sämtlich saturated-kontaminiert) wichen bis zu 3 Stufen ab. Diese Lane implementiert
das vorgeschlagene andere Messprinzip: **Differenzbild gegen den Render OHNE den
jeweiligen Horst** — je Horst 2 Frames (alle Uniforme MIT ri vs. OHNE ri), die
Bild-Differenz isoliert das Horst-Silhouetten-Signal; Terrain-Gradient, dunkles
Ufer-Milieu und Nachbar-Streifen stehen in beiden Frames und heben sich auf.

**Status: NICHT lane-done.** Das strenge Abnahmetor „0 Abweichungen > 1 Stufe über
alle 40 Gegenprobe-Horste“ ist mit 4 dev=2-Fällen nicht erfüllt (36/40 auf dem
definierten Set). Der Zähler ist dem Vorgänger in ALLEN Kennzahlen überlegen und
löst das Sättigungs-/Abdeckungsproblem vollständig — die letzten 4 Fälle sind ein
Semantik-Thema (Sichtbarkeit vs. Geometrie, siehe Urteil), kein Sättigungs-Artefakt
mehr. Messkern-Iterationen erschöpft (3, begründet im Commit-Log); Bedarf in
`.dispatch/requests.md` gemeldet.

## K1 — Differenzbild-Probe-Skript (#25472)

`scripts/m11-wasser-schilf-zaehler-v2.mjs` (NEU — frozen
`m11-wasser-schilf-stufen-probe.mjs` unangetastet). Pro Horst:
- Frame A = alle Horste sichtbar, Frame B = Uniform ri auf (−1000,−1000)
  (gleicher Weg wie der Solo-/Override-Weg der Vorgänger-Probe; KEIN water.ts-Edit).
- Differenz D = L_ohne − L_mit (positiv = Horst dunkelt ab), laterales Profil
  d = 0…0.3 m (0.004-m-Raster), je Sample entlang des Spiegelsegments
  (17 Samples, 4 Posen-Kandidaten wie Vorgänger).
- **Float-Render-Target-Readback** (EXT_color_buffer_float, iGPU Mesa RPL-S
  bestätigt) statt 8-bit-PNG-Roundtrip: MIT/OHNE canceln exakt ⇒ Rauschboden ≈ 0.
  Lauf 2 zeigte die Quantisierungs-Grenze des PNG-Pfads (Dips exakt 1/2/5/255).
- Kantenregel (letzte Kern-Iteration, begründet): **äußerste d mit D > 0.002**
  = Silhouetten-Ausdehnung — das ist die SEMANTIK der JS-Truth-Bisektion
  (äußerstes sil==1). Die Vorgänger-Regel „erste Unterschreitung von 0.4×dip“
  schneidet mehrlobige Horst-Kerben (mehrere Halme) zu früh ab (Lauf-3-Vergleich
  mit der frozen Probe belegt: auch der Vorgänger maß an ri 4 saturated-Garbage
  bis 0.164, das nur zufällig dev 0 zählte).
- Stufen-Definition UNVERÄNDERT zur JS-Truth (3er-Glättung, Median-of-3 über das
  Halbbreiten-Profil, Plateaus settled ≥ 2, Stufe = ΔLevel ≥ 0.02 m).

Läufe (je 1 voller Lauf, Seed fix, T=7.25, Belege in `~/games/.evidence/
m11-wasser-schilf-zaehler-v2/`):

| Lauf | Hebel | Gegenprobe | dev>1 | Befund |
|---|---|---|---|---|
| erstlauf | erste Version | 0/48 | — | TypeError (shots-Feld) + MIT/OHNE vertauscht |
| lauf2 | Sign-Fix + Diagnose | 39/48 | 4 | Dips 8-bit-quantisiert (1/2/5/255) |
| lauf3 | Float-RT, CONTRAST 0.006 | 38/48 | 4 | 0.4×dip-Regel schneidet mehrlobige Kerben früh |
| lauf4 (final) | äußerste-Differenz-Regel, EPS 0.002 | **48/48** | 4 | Baseline dieses Berichts |

## K2 — Validierung gegen JS-Truth (#25473) — FAIL auf dem strengen Tor

`v2-lauf4-probe.json`, iGPU `Mesa Intel(R) Graphics (RPL-S)`, rendererValid=true,
Determinismus 2× frameAt(7.25) bitgleich, 0 JS-Fehler.

| Metrik | v2-Zähler | Vorgänger (frozen Probe) |
|---|---|---|
| Gegenprobe-Horste erkannt | **48/48** | 40/48 |
| dev ≤ 1 (alle platzierten) | **44/48 = 0.917** | 33/40 = 0.825 |
| dev ≤ 1 (definierter Set = die 40 Vorgänger-Horste) | **36/40** | 33/40 |
| dev ≤ 1 (saturated-Klasse des Sets, 35) | **31/35** | 28/35 |
| devMax | **2** | 3 |
| saturated-Kontamination (Ufer-Band verfälscht Profil) | **0** (Marker nur noch Info) | 7/40 dev>1 sämtlich dadurch |

Verbleibende dev=2-Fälle: 1234 ri 15 (unterzählt 0 vs 2), 5555 ri 8 (3 vs 1),
5555 ri 15 (2 vs 0), 90210 ri 2 (3 vs 1). Muster in den Profilen: der Shader
dunkelt mit **weichem Saum und background-abhängiger Amplitude** (dunkles Wasser
ohne Mond-Glint ⇒ Differenz < 0.002 ⇒ „0“), während die JS-Truth die binäre
geometrische Silhouette unabhängig von der Sichtbarkeit zählt. Kein Mess-Skript-
Hebel mehr innerhalb des Iterationslimits — Bedarf gemeldet (Entscheidung nötig:
toter eslint-Kontrast / Saum-Referenz / oder Tor an Sichtbarkeits-Semantik koppeln).

## K3 — Urteil am live-main-Stand (#25474)

Natürliche uReeds aus der Ring-Maske (Seed 1234, 16 Uniforme), gleiche
MIT/OHNE-Differenz je Uniform:

- **15/16 erkannt** (ri 15: kein trennbares Differenz-Signal in 4 Posen),
- **14/15 dev ≤ 1**, devMax 2 (ri 2: 3 vs 1, dasselbe Muster wie oben),
- stepCounts [2,1,3,2,0,1,1,1,1,0,1,1,3,2,2] vs. JS [2,2,1,3,1,1,1,2,1,1,2,2,2,1,2,2].

**Urteil:** Der v2-Zähler misst am live-main-Stand weitgehend, aber NICHT exakt
dieselben Stufen wie die JS-Truth (92 % dev ≤ 1). Empfehlung: Das
dashPeakContrast-Tor (0.05, bleibt) ist auf dem v2-Zähler **als Sichtbarkeits-
Messbein prüfbar** (Abdeckung überall, Sättigungs-Artefakt beseitigt, dev-Maximum
±1 Stufe in 92 % der Fälle); als GEOMETRIE-Truth bleibt das formgleiche
JS-Profil nötig. Der v2-Zähler ersetzt damit die Vorgänger-Einschränkung
„verlässlich nur wo pixel-trennbar“ durch „überall messbar, 92 % exakt“.

## K4 — Abnahme-Shots (#25475)

- `shots/abnahme/m11-schilf-zaehler-v2-differenz-worst.png` — Gegenprobe-Horst mit
  größtem jsMaxHalfW: MIT/OHNE/amplified-Differenz (Signal isoliert sichtbar).
- `shots/abnahme/m11-schilf-zaehler-v2-differenz-referenz.png` — Referenz-Horst.
- `shots/abnahme/m11-schilf-zaehler-v2-validierung.png` — Validierungstabelle
  48 Gegenprobe-Horste + 16 main-Stand-Zeilen.

## Erhalt

- KEIN water.ts-/Shader-Edit, KEINE src-Edits (nur scripts/ + docs/ + shots/).
- dashPeakContrast-Tor 0.05 unangetastet (nicht angefasst, nicht gemessen).
- Determinismus 2× frameAt(7.25) bitgleich · iGPU Mesa RPL-S, kein SwiftShader ·
  0 JS-Fehler · KEIN flock (kein FPS-Skript).
- Belege: `~/games/.evidence/m11-wasser-schilf-zaehler-v2/` (Lauf-JSONs + shore-PNGs).
- Folgelane für den K2-Rest: **m11-wasser-reed-js-saum** (Option b, läuft —
  siehe Offener Punkt 1, Versuch 3); K2-Abnahme hier = Lauf 5 mit unveränderter
  Probe nach deren Merge.

## Karten-Mapping (Board)

- #25472 K1 Skript — review (fertig, Commit 7dfe2886/1947f9ad)
- #25473 K2 Validierung — **blocked** (strenge Tor-FAIL, siehe oben; Bedarf gemeldet)
- #25474 K3 Urteil — review (Urteil oben, mit Vorbehalt)
- #25475 K4 Shots — review (3 PNGs, gesehen)

## Offene Punkte

1. **4 dev=2-Fälle** (3 Gegenprobe + 1 main-Stand): Saum-/Sichtbarkeits-Semantik
   vs. binäre JS-Geometrie. Bedarf in `.dispatch/requests.md`; **Eskalation
   2026-11-30 an Argus gepostet (Team-Chat cd3443, Karte #25473)** — keine
   Entscheidung eingegangen, K2 bleibt blocked, Lane endet ohne `.lane-done`.
   **Versuch 2 (13:13–13:38Z):** weiterhin keine Entscheidung; Karten-Moves
   #25472/#25474/#25475 review→done (Reviewer-PASS 13:12Z) als Board-Snapshot
   committed (22914e81). Kein weiterer Verify-Zyklus, keine zweite Eskalation
   (30-min-Regel Vera 30.11.); K2 wird nach Eingang der Entscheidung (a/b/c)
   im nächsten Lauf weiterbehandelt — bei (a) reicht Re-Auswertung der
   vorhandenen Lauf-4-Belege ohne neuen Render-Lauf.
   Optionen:
   (a) Torformulierung an Sichtbarkeits-Semantik koppeln, (b) JS-Truth um
   Shader-Saum erweitern (water.ts — fremd), (c) drittes Messbein (z. B.
   Render-Target-Vergleich mit Silhouetten-Maske statt Luminanz).
   **Versuch 3 (13:39–13:5xZ) — Entscheidungspfad konkret geworden:** Dora hat
   **Option (b)** als Folgelane **m11-wasser-reed-js-saum** eingequeued
   (requests.md 13:3xZ, P7; läuft: K1 Ist-Analyse Commit `1a5dbb1b`, Claims
   `src/render3d/water.ts` + `tests/render3d-wasser-schilf-stufen.test.ts` +
   eigene Lane-Doku — „claim-frei“-Beleg grep reedMirrorSilhouetteAt Z. 890).
   Option (a) bleibt beim Lead, Option (c) bewusst nicht geschnitten.
   **K2 bleibt bis zum Merge dieser Lane blocked** (water.ts ist in diesem
   Briefing ausdrücklich draußen — kein Selbstbau). Danach ist K2 der
   vereinbarte Abnahmeschritt: **Probe UNVERÄNDERT neu laufen lassen (Lauf 5)**
   gegen die erweiterte JS-Truth, Tor weiter 0 Abweichungen > 1 Stufe über die
   40 Gegenprobe-Horste; schlägt (b) am Tor fehl, geht die Frage (a) an den
   Lead zurück. Kein neuer Render-Lauf vor dem Merge (30-min-Regel: keine
   Verify-Zyklen auf eine ausstehende Fremd-Lane).
   **Versuch 4/Resume (13:40–13:5xZ):** Folgelane läuft weiter (K1 `1a5dbb1b`
   review, K2 doing 13:38Z, K3/K4 todo) — Merge steht noch aus. Beleg-Check:
   `git log c2623361..origin/main -- src/render3d/water.ts` = leer (main
   unverändert im Probe-Relevanten), ein Vorab-Lauf wäre Ergebnis-identisch
   zu Lauf 4 → bewusst KEIN Render-Lauf. Ping-Anfrage an Dora gepostet
   (Team-Chat 261aa0, Karte #25819): Meldung bei lane-done + Merge-Buchung.
   Run endet weiter ohne `.lane-done`; K2 zieht beim nächsten Resume nach
   dem Merge mit Lauf 5 nach.
   **Versuch 5 (13:40–14:0xZ) — Blocker-Triage statt Blind-Resume
   (stuck-pipeline-triage):** Die Folgelane ist NICHT stuck, sondern arbeitet
   aktiv am gesuchten Fix: Worktree `m11-wasser-reed-js-saum` hat uncommittete
   Edits an `src/render3d/water.ts` + board.json (Karte #25820 „K2: Fix
   reedMirrorSilhouetteAt um Saum-Semantik" = `doing` seit 13:38Z, #25819 K1
   = `review`, #25821/#25822 todo; K1-Commit `1a5dbb1b` 21 min alt, 14:00Z).
   `git diff main m11-wasser-reed-js-saum -- src/render3d/water.ts --stat`
   = leer ⇒ Commit-Grenzfall: ein Vorab-Lauf 5 wäre weiterhin
   ergebnisidentisch zu Lauf 4 → bewusst kein Render-Lauf, keine zweite
   Eskalation (Fix liegt in konkreter Arbeit, nicht in einer
   ausstehenden Entscheidung). K2 bleibt blocked bis zum Merge; nach dem
   Merge: Lauf 5 mit unveränderter Probe gegen die erweiterte JS-Truth
   (Tor: 0 Abweichungen > 1 Stufe über die 40 Gegenprobe-Horste).
   **Versuch 6 (Fortsetzungs-Job Lauf 3, 14:04–14:1xZ):** Triage ohne Änderung
   gegenüber Versuch 5 (4 min Abstand): Fix weiterhin uncommittet
   (`git diff main m11-wasser-reed-js-saum -- src/render3d/water.ts` = leer),
   main unverändert (`git log c2623361..origin/main -- src/render3d/water.ts`
   = 0), kein Merge-Commit mit „reed-js-saum“ auf origin/main. Ping 261aa0
   offen, Dora-Antwort steht aus; Status-Post 5078db (14:01Z) gesetzt —
   **kein weiterer Chat-Druck** (Loop-Bremse). Lauf-5-Bereitschaft verifiziert:
   Probe ist self-contained (startet eigenen Vite-Server, SSOT-Import der
   JS-Truth aus `/src/render3d/…` in-page) → nach dem Merge GENAU:
   `node scripts/m11-wasser-schilf-zaehler-v2.mjs --tag=v2-lauf5`
   (Belege nach `~/games/.evidence/m11-wasser-schilf-zaehler-v2/`, Tor wie
   oben). Kein Render-Lauf vor dem Merge, kein Board-Churn, Run endet ohne
   `.lane-done`.
2. main-Stand ri 15: kein Signal in 4 Posen (vermutlich dunkler Hintergrund) —
   transparent als detected:false berichtet, kein Zähler-Defekt beobachtbar.
