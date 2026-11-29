# Lane m11-worldgen-matschpfad

Matschpfad durch die Lichtung — **Grafik-Todo 1.2** (war die letzte offene Boden-Zeile neben dem
Import-Schritt 0.1; Boden-Grundfarbe seit boden-licht-zielbild abgenommen ✅, Merge 33a4fe67).
Dom-Wünsche 21:50Z Punkt 3: Boden mit weichen Übergängen + Detail-Streuung; art-director-Note ≥ 4.

## Karten

| Karte | Commit | Inhalt |
|---|---|---|
| #20795 K1 Pfadband-Geometrie | `1620ecdf` | Neues reines Modul `src/worldgen/worldfield.ts` (deterministisch je Seed) + Splat/aPath-Verdrahtung, Vorher-Beleg |
| #20796 K2 Pfad-Material + Probe-Hook | `3e595cae` | TERRAIN_FRAG: dunkler Torf-Schlamm + Nass-Glanz + Kanten-Dither, dbg=path-Maske; Richtung-Fix +z; Probe-Skript (Werkzeug) |
| #20797 K3 Probe + Beleg | (Werkzeug im K2-Commit `3e595cae`; Beleglauf ohne Commit) | Beleglauf `scripts/m11-matschpfad-probe.mjs` — JSON/PNG in `~/games/.evidence/m11-worldgen-matschpfad/` |
| #20798 K4 Tests + Abnahme + Doku | `6ef35e84` (WIP) + (dieser Commit) | `tests/worldgen-matschpfad.test.ts` (14 Tests), Abnahme-Shots, art-director R1–R3, `.lane-done` |

## Pfadband-Geometrie (K1)

- **Datei-Lage:** Der Briefing-Pfad „src/worldgen/worldfield.ts" existierte nicht — die Render-Datei
  liegt unter `src/render3d/worldfield.ts`. Gelöst wie reserviert: reines Geometrie-Modul NEU unter
  `src/worldgen/worldfield.ts` (Claim exakt), Render-Verdrahtung minimal in `src/render3d/worldfield.ts`
  (claim-frei, in K1/K2-Commits begründet).
- **Topologie:** Spawnpunkt = Feld-Anker (≈ Feld-Zentrum, findWalkableAnchor). Feste „Boss-Areale"
  gibt es im Worldgen NICHT (Bosse spawnen im Sim-Ring um den Spieler) — der Pfad läuft daher als
  gewundener Haupt-Streifen vom Zentrum zum Lichtungsrand (Rand-SAUM 5 m frei) plus **2 Seitenarme**,
  die bei t = 0,30/0,62 abzweigen (±55–75°, Seed-Wurf) — Anbindungs-Richtungen zum Feldrand, aus
  denen Wellen/Bosse anlaufen.
- **Determinismus:** alles über 32-Bit-Hash (`pathHash`, eigene Salz-Domäne `PATH_SEED_SALT`) +
  1D-Value-Noise + Cache je `${seed}:${fieldM}` — kein unseeded Rng. Gleicher Seed → bitgleiche
  Polylines/Maske (Test-Pin, 2 Seeds).
- **Konstanten:** `PATH_CORE_M` 1,2 (voll), `PATH_FADE_M` 2,2 (0) → Band ~4,4 m breit, weiche
  smoothstep-Kante; Quer-Wobble 7 m (Haupt) / 4 m (Arme), Envelope sin(π·t) — Endpunkte angesetzt.
- **Splat:** Im Korridor dominiert Schlamm (Kachel 1), Gras/Wurzeln ×(1−pw). **pw = 0 ⇒ bitgleich**
  zum abgenommenen Boden-Grundstand (Torf-Gate-Reste unangetastet). aPath-Attribut (Float je Vertex)
  trägt das Gewicht in den Shader.

## Pfad-Material (K2)

- **NACH dem Moor-Nahband:** Das Nahband komprimiert die Albedo zum Torf-Tonziel (moorW = 1 im
  Nahkern) und LÖSCHT eine frühere Abdunkelung — K2-Befund: erster Versuch (Material vor dem
  Nahband) war im Nah-Shot unsichtbar. Iteration 1 = Block verschoben.
- **Hebel (`PATH_MATERIAL`, 1:1 per Template injiziert, Test-Pin):** Abdunkelung
  kanalweise ×(1 − [0,10/0,12/0,16]·pw) = dunkler Torf-Schlamm (B stärker absorbiert → braun
  statt schwarzgrau); Nass-Glanz: blaugrün-kühle Feucht-Patches (vnoise-Frequenz 1,2/m,
  Schwelle 0,6–0,88, Mix 0,4, Ton 0,34/0,40/0,42), NUR im Kern (smoothstep 0,40–0,85 über pw —
  läuft nicht über die Schlamm-Kante hinaus); Kanten-Dither: 1-Texel-Korn (128 Texel/m)
  ×±0,15 Gewicht, NUR in der Übergangs-Band (0 < pw < 1) — weiche Kante ohne harten Rand.
- **Iterations-Historie Material (begrenzt, dokumentiert):**
  1. Material VOR dem Moor-Nahband → im Nah-Shot unsichtbar (Nahband komprimiert zum Tonziel).
  2. Block NACH das Nahband verschoben + Glanz 0,55/0,58/0,62 Mix 0,5 → art-director-R1-Befund
     „weiße Blobs" → Ton 0,36/0,38/0,42, Mix 0,4, Freq 1,2.
  3. art-director R1 (3,8 → PASS an der Grenze, 3 Nachbesserungspunkte): Kern braun statt Brand-
     streifen (kanalweise 0,10/0,12/0,16), Glanz kern-gekoppelt + blaugrün-kühl, sparse Details
     (Kiesel-Cluster + Wurzel-Striche). Erster Detail-Versuch mit Zell-Hash erzeugte ein
     regelmäßiges Lattice-Raster (eigener Sichtbefund, verworfen) → geglätteter Value-Noise.
  4. art-director R2 (FAIL 3,2, präzise Hebel): Details feuerten nie (Bänder lagen im
     Value-Noise-Ausläufer, Closeup uniform) → Bänder exakt nach Vorgabe gesenkt (pebble
     [0,62–0,78], dark 0,35; root [0,72–0,85], light 0,16). Kern las kühl-bläulich (B>G>R —
     der blane Distanz-Fog überschreibt Abdunkelung) → NEU: Kern-Mischung auf gesättigtes
     Nass-Torf-Braun `brownTone` (0,38/0,25/0,14, Mix 0,9·pw), darkening nur noch
     [0/0,04/0,10]; Glanz-Blau reduziert (Mix 0,35, Ton 0,28/0,34/0,42 — er zog das
     Kernmittel ins Blaue). **Selbstmessung (Kriterium R2): Kern (48,44,50) → R > G,
     R−B = −2 vs. Gras (34,59,56) R−B = −22 — klar wärmer als die Umgebung.** R3 = finales
     Urteil (siehe Kontrolleure). Vorher-Belege der R2-Shots: `~/games/.evidence/
     m11-worldgen-matschpfad/r2-vorher-{verlauf,nah,closeup}.png`.
- **Richtungs-Fix:** Haupt-Richtung in der +z-Halbebene (30°–120°, Seed-Wurf). Befund: bei freiem
  Winkel war er 163,7° (Seed 1234) = seitlich vom Spawn weg — die Game-Kamera blickt +z
  (CAM_SETUP game) und der Pfad war im Nah-Shot unsichtbar. So läuft die Läuft-Strecke VOR den Spieler.
- **dbg=path** (uDbg 3): Terrain-Shader gibt das Pfad-Gewicht im Rot-Kanal aus — exakte Pfadmaske
  für die Probe (Farb-Messung ohne Heuristik).

## Probe + Messwerte (K3)

`node scripts/m11-matschpfad-probe.mjs --gate [--shots shots/abnahme]` (ohne flock — keine
FPS-Messung). Beleg: `~/games/.evidence/m11-worldgen-matschpfad/matschpfad-probe.json`.
Zielbänder VOR der Messung festgelegt; Metrik „rein-Rot" (Rot ≥ 50 %, G/B < 25 %) — Iteration 1
der Metrik (Falsch-Positive heller Props ausgeschlossen).

| Metrik | Wert | Band |
|---|---|---|
| Pfad-Anteil Übersicht (ganzes Feld) | **4,82 %** | 1–12 % ✓ |
| Pfad-Spannweite Übersicht (Bilddiagonale) | **75,6 %** | ≥ 55 % ✓ (Pfad läuft durchs Feld) |
| Pfad-Anteil Nah (Game-Kamera am Spawn) | **22,1 %** | 0,5–30 % ✓ |
| JS-Fehler | 0 | 0 ✓ |
| WebGL-Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | iGPU, kein SwiftShader ✓ |

Vorher-Beleg (Basis ohne Pfad, vor dem ersten Edit): `~/games/.evidence/m11-worldgen-matschpfad/…`
bzw. `~/games/.evidence/m11-render3d-boden-licht-zielbild/boden-licht-matschpfad-vorher.json`
(samt Game-/Nah-PNG) — Renderer ebenfalls RPL-S.

## Torf-Gate (nicht verschlechtert — Drift dokumentiert)

Vier Torf-Gate-Rechtecke (boden-licht-Probe, Game-Kamera am Spawn), Vorher vs. K2d:

| Rect | Vorher | Final (R3) | Delta |
|---|---|---|---|
| unlit links-mittig | #374a30 / 26,7 % | #4d371e / **22,7 %** | Pfad kreuzt das Rect — jetzt IM Band 15–25 %, messbar BRAUN (#4d371e, R>B) |
| unlit rechts-mittig | #374932 / 26,5 % | #374932 / 26,5 % | bitgleich |
| unlit unten-links | #3b4031 / 24,3 % | #3b4031 / 24,3 % | bitgleich |
| unlit unten-rechts | #373f30 / 23,6 % | #373f30 / 23,6 % | bitgleich |
| lit (3 Rechtecke im Lichtkreis) | 55,2 / 50,9 / 48,3 % | 55,2 / 50,9 / 48,3 % | **bitgleich** (Pfad läuft VOR dem Spieler, Rechtecke dahinter) |

**Ehrlicher Befund:** Das alte Torf-Gate (unlit ≤ 25 %, lit ≤ 55 %) ist auf dem Lane-BASIS-Stand
bereits rot (26,5 / 55,2) — Vor-Drift seit dem boden-licht-Merge, belegt im Vorher-JSON
(14:05Z, vor dem ersten Edit). Ursache lt. boden-licht-Doku „Offene Punkte": der Kamera-Merge
(dist 14 → 25, fdca27e7) verschiebt die Gate-Rechtecke auf anderen Boden. NICHT Scope dieser
Lane (post.ts / Kamera fremd); Bedarf ist über die boden-licht-Folgeabnahme (#18480/#18643) abgedeckt.
Die Lane selbst verbessert das linke Rect ins Band und verändert sonst nichts.

## Tests (K4)

`tests/worldgen-matschpfad.test.ts` — 14 gepinnte Tests:
- **Determinismus (2 Seeds):** gleicher Seed → bitgleiche Polylines/Pfadmaske; anderer Seed →
  andere Maske/anderer Haupt-Winkel; pathHash deterministisch.
- **Korridor-Vertrag:** Raster 1 m über das ganze Feld — Gewicht > 0 NUR innerhalb
  PATH_FADE_M + 0,75 m zur Spur (unabhängiger Abstand-Nachbau), sonst 0; Kern = 1 auf der Spur;
  Feld-Ecken ≥ 20 m von jeder Spur; Profil = 1 − smoothstep(core, fade, Spur-Abstand) gegen
  unabhängige Referenz (weiche Kante).
- **Sichtbarkeits-Verträge:** Hauptspur dirZ ≥ 0.5 (+z-Halbebene, K2-Befund); Spur startet am
  Feld-Zentrum (= Anker); alle Spurpunkte im Feld (Rand-SAUM ≥ 2 m); pathMainPoint auf der Spur.
- **Render-Verdrahtung:** TERRAIN_FRAG injiziert PATH_MATERIAL 1:1 (brownTone-Kern, Abdunkelung,
  Glanz-Patches, Detail-Cluster, Dither-Korn, dbg-Maske), pw = 0 ⇒ Block übersprungen
  (bitgleich), Material gedeckt (brownTone R>G>B, R/G ≥ 1,4).

Tore: `npx tsc --noEmit` rc=0 · `npm run build` rc=0 · volle Suite 3897/3898 grün
(1 flaky fremder Test render3d-elite-rim Heap-Toleranz — isoliert 11/11 grün, bekannt aus
boden-licht-Doku; eigene Datei 14/14) · Probe-Gate PASS.

## Abnahme-Belege

- In git (`shots/abnahme/`, nativ 1280×720):
  - `m11-matschpfad-verlauf.png` — Übersicht = Pfad-Verlauf (Hauptspur + 2 Seitenarme, overview-Kamera)
  - `m11-matschpfad-nah.png` — Nah am Spieler (Game-Kamera, Pfad läuft vor den Spieler)
  - `m11-matschpfad-closeup.png` — Nahaufnahme (closeup-Kamera, Material-Detail)
- Mess-JSONs/PNGs (nicht in git): `~/games/.evidence/m11-worldgen-matschpfad/`
  (u. a. `matschpfad-mask-overview.png`, `matschpfad-mask-game.png`, Vorher-Shots).
  Hinweis: Die Far-Shots im evidence-Ordner werden je Probe-Lauf überschrieben — die
  R1-Vergleichsbilder (vor der Nachbesserung) existieren nur noch als art-director-R1-Texturteil;
  Abnahme-Beleg sind die finalen R2-Shots in `shots/abnahme/`.
- art-director: siehe unten.

## Kontrolleure

- **commit-gate K1: PASS** — Determinismus (kein unseeded Rng), Scope/Claims sauber,
  pw=0-bitgleich belegt, tsc/vitest/build grün.
- **commit-gate K2: PASS** — Shader-Injektion 1:1, Torf-Bitgleichheit per JSON belegt,
  Probe-Gate + Renderer gültig, ein Karten-Scope (#20796; Probe als Werkzeug im K2-Commit, kein
  zweiter Karten-Scope).
- **art-director R1: PASS an der Grenze (3,8)** — Kern erfüllt und belegt (Pfad-Rechteck
  [55,74,48]→[40,39,30], weiche Übergänge, Verlauf lesbar, Grundboden bitgleich); 3
  Nachbesserungspunkte (Glanz über Kante hinaus, Kern zu schwarz in Übersicht, Closeup
  Detaildichte).
- **art-director R2: FAIL (3,2)** — Punkt 2/3 nicht im Bild abgestellt: Kern las kühl-bläulich
  (B>G>R, Distanz-Fog überschreibt Abdunkelung), Closeup uniform (Noise-Bänder feuerten nie),
  Glanz-Ton wurde von der Toon-Kette neutralisiert. Konkrete Hebel-Vorgaben → in R3 umgesetzt.
- **art-director R3: PASS (4,07)** — alle 3 Punkte im Bild verifiziert (eigene Pixel-Messung):
  Kiesel Closeup zählbar (137 Cluster dunkler Bereich), Kern klar wärmer als Gras (R−B −2 vs
  −22), Glanz blaugrün-kühl B>G>R ohne Nebelschwaden-Effekt, kein Lattice, Grundboden
  bitidentisch zur Basis. Noten: Verlauf 4,2 / Nah 4,0 / Closeup 4,0. Nicht-blockierende
  Feinheiten für später: (a) Detail-Bänder im Laternenpool lichtunabhängiger mischen, (b) R im
  dunklen Toon-Stufe-Bereich +3–5 % — visuell bereits lesbar wärmer. → **Abnahme-Kriterium
  Note ≥ 4 gegen die Boden-Latte erfüllt.**
- **commit-gate K4: siehe Abschluss-Commit (Urteil vor Push).**

## Offene Punkte / Grenzen

- **Torf-Gate-Vor-Drift** (siehe oben): Basis-Drift nach Kamera-Merge, nicht Lane-Scope —
  Folgeabnahme #18480/#18643 beachten; die boden-licht-Gate-Bänder sollten dort an die
  dist-25-Kamera nachgezogen werden.
- **Prop-Frei-Raum:** Der Pfad korrigiert NICHT die Prop-Platzierung (`src/worldgen/props.ts`,
  fremder Claim) — Requisiten können im Pfad liegen. Sichtprobe im Verlauf-Shot: unauffällig
  (Pfad läuft überwiegend durch freie Fläche); falls auffällig: Bedarf `props.ts`-Karte (Sperr-Zone
  entlang pathWeight > 0) als Bedarfsmeldung.
- **Vignetten/Teiche:** pathWeight ignoriert Wasser/Fels (Splat-Klassen entscheiden) — der Pfad
  liest nur auf begehbarem Boden; auf Wasserzellen bleibt die Wasser-Optik.
- Boss-Areale sind dynamisch (Sim-Ring) — die Seitenarme sind die Worldgen-Interpretation
  (Anbindungs-Richtungen), dokumentiert im Modul-Kopf.

## Bekannte Nicht-Lane-Fails (volle Suite)

- `tests/render3d-elite-rim.test.ts` „Slot-Arrays behalten ihre Identität" (Heap-Toleranz
  4 MB) floh im Parallellauf, **isoliert 11/11 grün** — bekannter flaky Heap-Test, auch in der
  boden-licht-Doku erwähnt. Nicht Lane-Scope.
- Volle Suite im Final-Lauf: 368 Dateien / 3897 Tests grün + eigene `worldgen-matschpfad`
  14/14 (`~/tmp/m11-matschpfad-fulltests-final.log`).
