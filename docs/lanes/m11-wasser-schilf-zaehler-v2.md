# Lane m11-wasser-schilf-zaehler-v2 — Differenzbild-Stufen-Zähler (Folgelane schilf-stufen-zaehler)

Offener Punkt 1 der Lane m11-wasser-schilf-stufen-zaehler: 7/40 Gegenprobe-Horste
(sämtlich saturated-kontaminiert) wichen bis zu 3 Stufen ab. Diese Lane implementiert
das vorgeschlagene andere Messprinzip: **Differenzbild gegen den Render OHNE den
jeweiligen Horst** — je Horst 2 Frames (alle Uniforme MIT ri vs. OHNE ri), die
Bild-Differenz isoliert das Horst-Silhouetten-Signal; Terrain-Gradient, dunkles
Ufer-Milieu und Nachbar-Streifen stehen in beiden Frames und heben sich auf.

**Status: Lane abgeschlossen per Lead-Anweisung (argus 456580, 15:22Z) — K2 als Stand VOR fround dokumentiert und geschlossen; strenge Tor-Bewertung definitiv nach m11-render3d-wasser-hash-fround (Kette läuft, K1 16:31Z).** Das strenge
Abnahmetor „0 Abweichungen > 1 Stufe über alle 40 Gegenprobe-Horste“ ist nach
Umsetzung von Option (c) (Leg C, Lauf 5/6) weiterhin nicht erfüllt — aber die
Ursache ist jetzt belegt und liegt NICHT am Zähler: die JS-Truth
(`reedMirrorSilhouetteAt`) ist nicht die Truth des RENDERS, weil der Shader-
`cellHash` (float32, Hash-Argumente ≈ 7 000–16 000, ulp ≈ 0.002 ⇒ `fract(sin(…)·43758)`
vollständig dekorreliert) vom JS-`waterCellHash` (float64) abweicht — dieselbe
Blocker-Klasse, die die Folgelane m11-wasser-reed-js-saum für den Saum-Term
belegt und die deren Lane-Abbruch ausgelöst hat. Der v2-Zähler selbst misst das
Render 48/48 reproduzierbar und korrekt. Bedarf (water.ts = fremd): float32-
konformer JS-Hash oder Tor-Entscheidung (a) — siehe `.dispatch/requests.md`,
Ergebnis-Eintrag 2026-11-30T14:4xZ.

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
| lauf4 (final) | äußerste-Differenz-Regel, EPS 0.002 | **48/48** | 4 | Baseline Leg A (Luminanz) |
| lauf5 | **Leg C: RGB-Distanz** statt Luminanz (Option c), Schwelle 1e-4 | **48/48** | 5 | Amplituden-Hypothese widerlegt — Profile weiter unkorreliert |
| lauf6 | Leg C + **ripple-korrigierte Projektion** (`waterRippleAt` als y beim Projizieren) | **48/48** | 8 (devMax 3) | Projektions-Hypothese widerlegt — lauf5≈lauf6, Profile stabil |

Leg C (K2-Iterationslimit: 2 Skript-Iterationen, beide verbraucht — lauf5, lauf6):
Die RGB-Distanz im linearen Float-RT cancelt außerhalb des Bandes exakt und ist im
Band `0.5·|col − 0.85·uDeepCol|` (Shader-Mix-Term) — amplitudenunabhängig, kein
GPU-Band-Modell in JS nötig (der Blocker der gescheiterten Option b entfällt).

## K2 — Validierung gegen JS-Truth (#25473) — FAIL, Root Cause = SSOT-Hash-Divergenz

`v2-lauf5-legc-probe.json` / `v2-lauf6-legc-ripple-probe.json`, iGPU
`Mesa Intel(R) Graphics (RPL-S)`, rendererValid=true, Determinismus 2× bitgleich,
0 JS-Fehler, 48/48 erkannt in BEIDEN Läufen.

**Systematisch-oder-streuend-Analyse (Supervisor-Steer, aus den Lauf-JSONs, ohne
neuen Render):**
- dev>1-Fälle WANDERN zwischen Läufen/Metriken (lauf4: {1234/15, 5555/8, 5555/15,
  90210/2}; lauf5: {1234/4, 1234/14, 1234/15, 5555/15, 90210/14}; lauf6 zusätzlich
  {5555/11, 5555/14, 90210/12}) — beide Richtungen (under- UND overcount), NICHT
  die saturated-Klasse (sat=False in fast allen Fällen), kein fester Horst-Set.
- Die gemessenen Halbbreiten-Profile sind über ALLE 48 Horste UNKORRELLIERT mit
  der JS-Truth (median Pearson r ≈ −0.02/−0.19/−0.01 je Seed) — nicht „leicht
  verschoben“, sondern ein ANDERES Muster.
- **Visueller Beleg:** `~/games/.evidence/m11-wasser-schilf-zaehler-v2/
  diag-1234-ri15-js-kontur.png` — amplified MIT/OHNE-Differenz des failing Horsts
  1234 ri 15 mit eingezeichneter JS-Truth-Kontur (rot, ripple-korrigiert
  projiziert): das gerenderte Band (weiß) hat ein eigenes organisch-gestuftes
  Muster, die Kontur verfehlt es systematisch.

**Root Cause (numerisch belegt):** Der Shader berechnet die organische Horst-
Form (`rWob`) und die Stufen (`rStepF`) mit `cellHash(vec2(rCi, rSeed))` = GLSL
`fract(sin(dot(cell,(12.9898,78.233)))·43758.5453)` in **float32**: die Hash-
Argumente liegen bei ≈ 7 000–16 000 (rSeed = ri·7.31+91, rCi bis ~55), die
float32-ulp dort ≈ 0.002 ⇒ schon eine ulp Änderung am sin-Argument dreht das
`fract` vollständig (Node-Check: hash 0.5694 → 0.8570 bei Δarg = 0.002; 15/16
gesampelte (ri, cell)-Paare divergieren zwischen float32-Emulation und JS-float64).
Die JS-Truth `reedMirrorSilhouetteAt` nutzt `waterCellHash` in float64 — ihr
Stufenmuster ist ein ANDERES Zufallsmuster als das gerenderte. Zwei Muster mit
ähnlicher Stufen-Statistik ⇒ dev≤1 in ~80–90 % der Fälle „zufällig“, dev 2–3 in
im Schwanz. **Kein Mess-Skript kann dieses Tor erfüllen — die Truth selbst weicht
vom Render ab.** Fix nur in water.ts (fremd, Briefing-Grenze): float32-konformer
JS-Hash oder Tor-Entscheidung (a). Bedarf gemeldet (requests.md, 14:4xZ).

Leg-C-vs-Leg-A-Vergleich (gleiche Frames, Beleg im JSON): Leg C detektiert
zusätzlich die am dunklen Ufer luminanz-untermessenen Horste (48/48 in beiden
Läufen) — als SICHTBARKEITS-Messbein dem Luminanz-Bein überlegen; an der
Geometrie-Divergenz ändert das nichts.

## K3 — Urteil am live-main-Stand (#25474) — Amendment nach Leg C (Lauf 6)

Natürliche uReeds aus der Ring-Maske (Seed 1234, 16 Uniforme), gleiche
MIT/OHNE-Differenz je Uniform (Lauf-4-Stand, Leg A):

- **15/16 erkannt** (ri 15: kein trennbares Differenz-Signal in 4 Posen),
- **14/15 dev ≤ 1**, devMax 2 (ri 2: 3 vs 1, dasselbe Muster wie oben),
- stepCounts [2,1,3,2,0,1,1,1,1,0,1,1,3,2,2] vs. JS [2,2,1,3,1,1,1,2,1,1,2,2,2,1,2,2].

**Urteil (ergänzt nach K2-Root Cause):** Der v2-Zähler misst am live-main-Stand
und in der Gegenprobe das GERENDERTE Silhouetten-Signal überall (48/48, Leg C)
und reproduzierbar — aber die JS-Truth ist wegen der float32/float64-Hash-
Divergenz im water.ts-SSOT nicht die Geometrie-Truth des Renders (siehe K2).
Konsequenz: Das dashPeakContrast-Tor (0.05, bleibt) ist auf dem v2-Zähler **als
Sichtbarkeits-Messbein prüfbar** (Abdeckung überall, kein Sättigungs-Artefakt);
als GEOMETRIE-Truth taugt `reedMirrorSilhouetteAt` erst nach einem float32-
konformen Hash in water.ts (fremd, requests.md). Die Vorgänger-Einschränkung
„verlässlich nur wo pixel-trennbar“ gilt damit als durch „überall messbar“
ersetzt — mit der ehrlichen Einschränkung, dass „Gemessenes“ das Render ist,
nicht die JS-Formel.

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

- #25472 K1 Skript — done (fertig, Commit 7dfe2886/1947f9ad; Leg C in
  e612252a/abschließendem Commit)
- #25473 K2 Validierung — **blocked mit Grund** (Tor-FAIL, Root Cause
  SSOT-Hash-Divergenz water.ts = fremd; Bedarf requests.md 14:4xZ)
- #25474 K3 Urteil — done (Urteil oben, Amendment nach Leg C)
- #25475 K4 Shots — done (3 PNGs, gesehen; lauf6-Regenerierung im Abschluss-Commit)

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
   **Versuch 7 (Fortsetzungs-Job, 14:0x–14:5xZ) — Option (c) umgesetzt, Root
   Cause belegt, K2 blocked mit Grund:** Die Folgelane m11-wasser-reed-js-saum
   hat Option (b) belegt GESCHEITERT beendet (Gate FAIL auf 4 Fällen, GPU-Hash-
   Divergenz des Saum-Terms, water.ts auf main unverändert) — auf deren Merge
   zu warten ist damit sinnlos. Option (c) als **Leg C** in die eigene Probe
   gebaut (RGB-Distanz statt Luminanz im linearen Float-RT, Schwelle 1e-4,
   außerhalb des Bandes exakter Cancel; Skript-Iterationslimit 2 eingehalten:
   lauf5 Leg C, lauf6 + ripple-korrigierte Projektion via `waterRippleAt`).
   Ergebnis: 48/48 erkannt, reproduzierbar, Tor weiter FAIL (devMax 2–3).
   Supervisor-Steer befolgt: WIP-Checkpoint (e612252a), inkrementelle
   Auswertung aus den Lauf-JSONs statt weiterer Full-Läufe, systematisch-vs-
   streuend-Analyse (streuend, beide Richtungen, nicht saturated), EIN
   visueller Diagnose-Lauf (diff-Bild failing Horst 1234 ri 15 mit JS-Kontur,
   `~/games/.evidence/.../diag-1234-ri15-js-kontur.png`). **Befund:** Profile
   über alle 48 Horste unkorreliert mit der JS-Truth (median r ≈ 0); Ursache =
   Shader-`cellHash` float32 vs JS-`waterCellHash` float64 (Hash-Argumente
   7 000–16 000, ulp 0.002 dreht fract, Node-Check 15/16 Paare divergent) —
   die JS-Truth ist nicht die Truth des Renders. Kein Mess-Skript-Hebel;
   Fix nur in water.ts (fremd). Bedarf in requests.md (14:4xZ); K2 → blocked
   mit Grund, Lane endet ohne `.lane-done`.
2. main-Stand ri 15: kein Signal in 4 Posen (vermutlich dunkler Hintergrund) —
   transparent als detected:false berichtet, kein Zähler-Defekt beobachtbar.

**Versuch 2 (Fortsetzungs-Job, 15:0xZ) — Triage ohne Änderung, Antwort an Lead-Entscheidung:**
Kein neuer Render-Lauf, kein Board-Churn, keine Verify-Zyklen (Regel: blocked auf
Lead-Entscheidung ⇒ keine Re-Verify-Schleifen). Stand geprüft:
- K1/K3/K4 (#25472/#25474/#25475) done; K2 #25473 blocked mit Root-Cause-Grund (d6fb2642).
- Keine neue Lead-Entscheidung zum Float32-Hash-Bedarf (requests.md 14:4xZ ist der
  letzte Eintrag; Queue/Disposition-Log: kein float32-hash-Job, wasser-mondpfad-formen
  wartet vergeblich auf merge-reed-js-saum — jene Lane blocked ohne .lane-done).
- Die offene Lead-Entscheidung c5aeb7 (a/b/c, 14:25Z) mit `status: info` beantwortet:
  Option (b) durch reed-js-saum belegt gescheitert (e581a1, 14:34Z), Root Cause im SSOT
  (Shader-cellHash float32 vs JS-waterCellHash float64); Tor „0 dev>1 vs JS-Truth“ ohne
  float32-konformen JS-Hash in water.ts unerreichbar. Bedarf bleibt in requests.md 14:4xZ.
- Lauf-5/6-Bereitschaft unverändert: Probe self-contained, Aufruf
  `node scripts/m11-wasser-schilf-zaehler-v2.mjs --tag=v2-lauf5` nach dem Hash-Fix.
Lane endet erneut OHNE `.lane-done` — Abnahmekriterium (40/40 Horste, 0 >1-Stufen-Abweichungen
vs. JS-Truth) ist ohne den water.ts-Hash-Fix (fremd, Lead-Entscheidung) nicht erfüllbar.

**Versuch 3 (Fortsetzungs-Job, 14:49Z) — Triage ohne Änderung, Regel 66 befolgt
(blocked auf Lead-Entscheidung ⇒ keine Re-Verify-Zyklen, kein Render-Lauf):**
- Keine neue Lead-Entscheidung nach der INFO-Antwort auf c5aeb7 (14:47Z): teamchat-Tail
  zeigt keine Antwort auf 14:47Z; requests.md (14:4xZ) weiterhin letzter Bedarfs-Eintrag;
  kein Float32-Hash-Job in .dispatch/queue.
- water.ts auf origin/main unverändert (`git log -3 origin/main -- src/render3d/water.ts`
  = letzte Änderung 31946ab4 aus m11-wasser-saum-rest, `git diff c2623361 origin/main --
  src/render3d/water.ts` = leer).
- Eskalationsschleife geschlossen: (b)-Scheitern an tech-lead gemeldet (e581a1, 14:34Z,
  Folgelane), Root-Cause-Klassengleichheit an Dora bestätigt (1a6a8a, 14:44Z), INFO an argus
  (14:47Z). Kein weiterer Chat-Druck (Loop-Bremse >6/2 h).
- Entscheidungsbedarf unverändert an den Lead: (1) float32-konformer JS-Hash in water.ts
  (dot per Math.fround + GPU-sin-Genauigkeit) ⇒ reedMirrorSilhouetteAt wird Render-Truth,
  Tor „0 dev>1“ wird erfüllbar, dann Lauf 5 mit UNVERÄNDERTER Probe
  (`node scripts/m11-wasser-schilf-zaehler-v2.mjs --tag=v2-lauf5`); oder (2) Tor-Definition
  ändern (Sichtbarkeits-Messbein v2-Zähler, Geometrie-Assertions auf Hash-Fix verschieben).
Lane endet OHNE `.lane-done` — Grund unverändert: Abnahmekriterium ohne Lead-Entscheidung
zum water.ts-Hash-Fix (fremd geclaimed) nicht erfüllbar.

**Versuch 4 (Fortsetzungs-Job, 16:3x–17:0xZ) — Argus-Anweisung 15:22Z (Post 456580)
umgesetzt: Lauf 5/7 mit UNVERÄNDERTER frozen Probe gegen frisches main; K2 als
Stand VOR fround geschlossen, Lane beendet:**
- **Neue Lage gegenüber Versuch 3:** reed-js-saum ist 15:01Z in main gemergt
  (0e0395bf, water.ts +157 Zeilen Sichtbarkeits-Semantik); argus wies an, die
  unveränderte Probe gegen frisches main zu fahren und K2 zu schließen; die
  definitive Bewertung des strengen Tors wurde an m11-render3d-wasser-hash-fround
  gekettet (fround-Hash-Job, aktiv: K1 16:31Z, water.ts-Claim).
- **Umsetzung:** Working-Tree temporär auf origin/main (`git read-tree -u --reset`,
  kein Branch-Wechsel, kein Merge-Commit — claimcheck blockt Fremd-Dateien), eigene
  Probe/Doku zurückgespielt, Lauf mit neuem Tag `v2-lauf7-freshmain`, danach Tree
  zurück auf den Branch-Stand.
- **Ergebnis Lauf 7 (frisches main inkl. reed-js-saum, iGPU Mesa RPL-S,
  rendererValid PASS, Determinismus 2× bitgleich, 0 JS-Fehler, Beleg
  `~/games/.evidence/m11-wasser-schilf-zaehler-v2/v2-lauf7-freshmain-probe.json`):**

  | Messung | Lauf 4 (main VOR reed-js-saum) | Lauf 7 (frisches main) |
  |---|---|---|
  | Gegenprobe erkannt | 48/48 | 48/48 |
  | Gegenprobe devMax | 2 | **3** |
  | Gegenprobe within1 (Seed 1234/5555/90210) | 0.938/0.875/0.938 | 0.813/0.813/0.875 |
  | main-Stand devMax | 2 | **3** |
  | main-Stand within1 | 0.933 | 0.867 |

- **Urteil:** Das strenge Tor (0 dev>1) bleibt FAIL — der reed-js-saum-Saum-Term
  in der JS-Truth hat die Divergenz NICHT geschlossen (within1 eher leicht
  schlechter), exakt wie es die Root-Cause-Analyse von Versuch 7 (Vorgänger-Run)
  vorhersagt: die Profil-Dekorrelation kommt aus dem float32/float64-Hash im
  SSOT, nicht aus dem Saum. Der v2-Zähler selbst misst weiter 48/48 erkannt,
  reproduzierbar (bitgleicher Determinismus), am echten Render. **Kein
  Zähler-Hebel, keine weitere Messkern-Iteration** (argus: „kein weiteres
  Full-Run-Tuning, dann Lane schließen").
- **K2-Abnahme per Lead-Anweisung:** K2 #25473 als **Stand VOR fround**
  dokumentiert und geschlossen. Offene Bewertung des strengen Tors liegt bei
  **m11-render3d-wasser-hash-fround**: nach deren Merge macht ein fround-konformer
  JS-Hash `reedMirrorSilhouetteAt` zur Render-Truth; dann ist das Tor mit der
  UNVERÄNDERTEN Probe nachmessbar (Folgebedarf unten, tag `v2-lauf8-fround`).
- K3-Empfehlung bleibt unverändert gültig: das dashPeakContrast-Tor (0.05,
  bleibt) ist auf dem v2-Zähler als Sichtbarkeits-Messbein prüfbar (der misst
  das Render korrekt) — die Geometrie-Assertions brauchen den fround-Hash.

**Folgebedarf (requests.md, 16:5xZ):** Nach Merge von m11-render3d-wasser-hash-fround
strenge Tor-Nachbewertung mit der frozen Probe: `node scripts/m11-wasser-schilf-
zaehler-v2.mjs --tag=v2-lauf8-fround` (Mess-Sperre nicht nötig, kein FPS-Skript).

Lane-Abschluss: K1/K3/K4 done, K2 geschlossen per Argus-Anweisung als Stand VOR
fround. `.lane-done` gesetzt.
