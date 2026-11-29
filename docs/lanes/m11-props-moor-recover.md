# Lane m11-props-moor-recover — Moor-Deko-Ersatz als Einzel-Props

Owner: env-artist (Theo). Kontrolleur: art-director. Board: #15812 K1 · #15813 K2 Rezepte+Submit · #15814 K3 Belege · #15815 K4 Abnahme · #15816 K5 Gegenprobe 24/24.

## Auftrag (Disponent-Entscheid 2026-11-28T23:1xZ)

Bedarfsmeldung m11-props-recipes: Set-Job `20261128-223354-moor-set-deko-3194` (9 Moor-Deko-Objekte, `kind:"set"`) schlug im Concept/Modell-Schritt mit AssetFurnace-Run-Error fehl — 9 von 24 Pflicht-Objekten unbelegt. Ersatz als **EINZEL-Props** (`kind:"prop"`), NICHT als Set: die Set-Fähigkeit des Workers ist ungeklärt, Lane-Regel „kein zweiter Set-Submit" bleibt stehen.

## K1 — Objektliste (9 fehlende Moor-Deko-Objekte, aus moor-set-deko.json übernommen)

| # | Rezept (neu) | Objekt | Kategorie §7.2 | finish |
|---|--------------|--------|----------------|--------|
| 1 | moor-mooskiesel | Runder Moos-Kiesel | Steine | 1500 |
| 2 | moor-schilf | Schilfbüschel, dicke hellgrüne Halme | Büsche | 1500 |
| 3 | moor-torfhuegel | Kuppelförmiger dunkelbrauner Torfhügel | Steine/Gelände | 1500 |
| 4 | moor-wurzel | Dicker knorriger gedrehter Baumwurzelstock | Bäume/Totholz | 1500 |
| 5 | moor-totholzast | Kurzer Totholz-Stamm mit hellem Moos oben | Totholz | 1500 |
| 6 | moor-knochen | Einzelner blasser Elfenbein-Knochen, flach liegend | Deko | 1500 |
| 7 | moor-mooskissen | Weiches rundes Mooskissen | Büsche | 1500 |
| 8 | moor-leuchtpilz | Kleiner Pilz, dicker heller Stiel, leuchtender Teal-Violett-Hut | Pilze | 1500 |
| 9 | moor-steinhaufen | Kleiner Haufen gerundeter grauer Steine | Steine | 1500 |

### Abgleich gegen die 15 erfolgreichen Objekte (keine Doppel-Produktion)

Erfolgreich (Lane-Doku `docs/lanes/m11-props-recipes.md`, Bilanz 15/24):
- Singles (6): moor-laternenpfahl (55c9, PASS), moor-baum-totholz (v2 1779, PASS), moor-findling (5876/d2b6, FAIL), ruinen-grab (2982, PASS), ruinen-torbogen (v2 dd1a, PASS), ruinen-obelisk (v2 c3b4, FAIL).
- Set ruinen-set-steine v2 (1261, 9 Objekte optisch PASS, Budget-Caveat): Säulenschaft, Quaderstein, Bogenfragment, Wandstück, Säulenteil, Postament, Bodenplatte, Schutthaufen, Ziegelhaufen.

Abgleich: **0 Überschneidungen** — alle 9 Moor-Objekte oben sind Neuproduktion, die 9 Set-Steine sind Ruinen-Kategorie (§7.2), getrennte Namensräume (moor-* vs ruinen-*). Keine Doppel-Produktion. ✅

Ergebnis K1: 9 Rezept-Namen fixiert (Tabelle oben). Die verdächtige „leuchtend"-Beschreibung aus dem Set wird je Objekt mitgeführt (Leuchtpilz als eigenes Prop — der Einzel-Prop-Pfad hat in der Vorgänger-Lane funktioniert).

## K2 — 9 Einzel-Rezepte erzeugt + submitted (23:54Z)

Rezepte in `assets/recipes/props/`: moor-mooskiesel, moor-schilf, moor-torfhuegel, moor-wurzel, moor-totholzast, moor-knochen, moor-mooskissen, moor-leuchtpilz, moor-steinhaufen (je `kind:"prop"`, `px:512`, `finish:1500`; Check: grep aller 9 auf `kind: "prop"` = 9/9, kein `kind:"set"`-Submit).

Prompt-Regeln der Vorgänger-Lane angewandt: helle/gesättigte Farben mit expliziten Farbwörtern, `three distinct shading tones, no speckles`, `chunky readable shapes, clear bold silhouette`, keine separaten/hängenden Teile, für Schilf/Baum-Lehren `blunt rounded tips, width along the whole length`.

Job-IDs (submitted 20261128-235430Z):

| Rezept | Job-ID |
|--------|--------|
| moor-mooskiesel | 20261128-235430-moor-mooskiesel-61c7 |
| moor-schilf | 20261128-235430-moor-schilf-82ca |
| moor-torfhuegel | 20261128-235430-moor-torfhuegel-e481 |
| moor-wurzel | 20261128-235430-moor-wurzel-982d |
| moor-totholzast | 20261128-235430-moor-totholzast-e633 |
| moor-knochen | 20261128-235430-moor-knochen-885e |
| moor-mooskissen | 20261128-235430-moor-mooskissen-da44 |
| moor-leuchtpilz | 20261128-235430-moor-leuchtpilz-360f |
| moor-steinhaufen | 20261128-235431-moor-steinhaufen-6014 |

## K3 — Jobs done + Belege (00:1xZ)

**9/9 Jobs done** (kein Fehler, kein Resubmit nötig; Supervisor-Steer 00:0xZ geprüft — wait-Loop endete regulär mit 9/9 done). Je Job: `concept.png`, `<name>.glb`, `<name>_contact.png`, `result.json` in `/home/ai/games/.assetforge/done/<id>/`.

| Rezept | Job-ID (Suffix) | Sek. | Dreiecke (Soll ≤1500) |
|--------|-----------------|------|------------------------|
| moor-mooskiesel | 61c7 | 245 | 1491/1500 OK |
| moor-schilf | 82ca | 221 | 1496/1500 OK |
| moor-torfhuegel | e481 | 209 | 1496/1500 OK |
| moor-wurzel | 982d | 153 | 1500/1500 OK |
| moor-totholzast | e633 | 151 | 1492/1500 OK |
| moor-knochen | 885e | 108 | 1500/1500 OK |
| moor-mooskissen | da44 | 235 | 1500/1500 OK |
| moor-leuchtpilz | 360f | 165 | 1500/1500 OK |
| moor-steinhaufen | 6014 | 235 | 1495/1500 OK |

- Dreieck-Beleg: `~/games/.evidence/m11-props-moor-recover/k3-tris-moor-recover.json` (GLB-Accessor-Auszählung).
- **§7.2-Budget hält auf dem Einzel-Prop-Pfad exakt** (1491–1500/1500) — der Set-Pfad (967k) ist damit als Ursache klar worker-seitig.
- Kein GLB ins Repo kopiert (Ergebnisse bleiben Vorschau, Muster Vorgänger-Lane).

## K4 — art-director-Abnahme

### Runde 1 (00:3xZ, alle 9 Bögen 3x nearest vergrößert geprüft)

| # | Rezept | Note | Urteil | Befund (Kurzform) |
|---|--------|------|--------|-------------------|
| 1 | moor-mooskiesel | 3 | FAIL | Stein blass grau-lila, kaum Schattierungsstufen; Mooskappe gut |
| 2 | moor-schilf | 3 | FAIL | dünne einzeln abstehende Halme, gelbgrünes Speckle, graue Blätter |
| 3 | moor-torfhuegel | 4 | **PASS** | Kuppel klar, 3 Stufen, etwas dunkel aber materialgetreu |
| 4 | moor-wurzel | 4 | **PASS** | klar lesbar, gute Lichtführung, minimales Rauschen verschmerzbar |
| 5 | moor-totholzast | 3 | FAIL | Moos wie flache Platte mit hängenden Lappen statt massivem Deckel |
| 6 | moor-knochen | 3 | FAIL | 2/4 Ansichten senkrecht statt flach liegend; Fläche fast schattierungslos |
| 7 | moor-mooskissen | 4 | **PASS** | chunky, hell, klare Silhouette, liegt natürlich |
| 8 | moor-leuchtpilz | 3 | FAIL | Stiel/Hutunterseite mit dichtem grauem Speckle |
| 9 | moor-steinhaufen | 2 | FAIL | Steine grau-lila, weiße Glanz-Flecken, dunkles Speckle in Fugen |

**Runde 1: 3/9 PASS, 6/9 FAIL.** Kernprobleme: (a) Stein-/Mineralfarben blass grau-lila (mooskiesel, steinhaufen), (b) Textur-Speckle statt Toon-Schattierung (schilf, leuchtpilz, steinhaufen), (c) naturwidrige Lage/Hänge-Lappen (knochen, totholzast). Korrektur-Formulierungen des art-director in die 6 Rezepte übernommen (v2, gleiche Dateien in `assets/recipes/props/`), Resubmit = je Objekt der 1 vorgesehene Korrekturversuch.

### Runde 2 (v2-Resubmit der 6 FAIL-Objekte, submitted 20261129-010115Z)

| Rezept | Job-ID | Sek. | Dreiecke | Urteil R2 | Befund |
|--------|--------|------|----------|-----------|--------|
| moor-mooskiesel | 20261129-010115-moor-mooskiesel-2269 | 241 | 1500/1500 OK | 2 FAIL | Stein weiter blass grau-lila, Speckle am Moos-Lippenrand |
| moor-schilf | 20261129-010115-moor-schilf-43ed | 177 | 1499/1500 OK | 3 FAIL | Büschel solid (teilweise behoben), aber Speckle-Noise auf Halmen, Klumpen maroon |
| moor-totholzast | 20261129-010115-moor-totholzast-4fb5 | 181 | 1498/1500 OK | 4 **PASS** | Moos-Deckel massiv, saubere Lippe, 3 Stufen |
| moor-knochen | 20261129-010115-moor-knochen-17af | 104 | 1500/1500 OK | 2 FAIL | 2/4 Ansichten senkrecht, Schattierung ~null — obwohl v2-Wording im Job war (Rezept seit 00:36 korrigiert, Submit 01:01) |
| moor-leuchtpilz | 20261129-010116-moor-leuchtpilz-075b | 171 | 1500/1500 OK | 3 FAIL | Hut gut, Stiel-Speckle, Ansichten 3/4 von oben gerendert |
| moor-steinhaufen | 20261129-010116-moor-steinhaufen-43aa | 229 | 1497/1500 OK | 3 FAIL | Steine jetzt warm+matte (2/3 behoben), Speckle in Fugen bleibt |

**R2: 1/6 PASS (totholzast) → gesamt 4/9 bei Note >= 4.** Art-director-Gesamturteil FAIL; Kernbefund: **Speckle-Noise = hartnäckigstes Problem (4 Assets)**, vermutlich Render-/Finish-Pass; Empfehlung, beim Rezept/Renderer anzusetzen statt zu re-prompten. Verdacht „Korrektur nicht in den Job geflossen" geprüft und **widerlegt** (Rezept-Commit a849ea9f 00:36 < Submit 01:01, Beschreibung enthält „fully horizontal in every view") — der Forge setzt das Wording schlicht nicht zuverlässig um.

### Runde 3 (v3, submitted 20261129-012946Z) — dritter und letzter Versuch

Wissen/Asset-Schmiede belegt, dass Rezept-Wording wirken kann („three distinct shading tones, no speckles" → Kael v2 4/5 PASS). 5 FAIL-Objekte v3 mit grundlegend anders formulierten Rezepten: durchgängig „large flat uniform color zones, absolutely no noise/grain/speckles/dithering" als Block, je Objekt gezielt (mooskiesel: warm grey-BROWN + no lilac/cream; schilf: je Blade eine solide Farbe + Klumpen dark brown not maroon; knochen: „like a fallen cigar on a table, axis horizontal in every view"; leuchtpilz: Stiel eine flache Farbe + „side view, not from above"; steinhaufen: Fugen = clean thin shadow lines only, no dotted noise).

| Rezept | Job-ID | Status |
|--------|--------|--------|
| moor-mooskiesel | 20261129-012946-moor-mooskiesel-ff44 (267 s, 1500/1500) | 2 FAIL |
| moor-schilf | 20261129-012946-moor-schilf-8030 (217 s, 1500/1500) | 3 FAIL |
| moor-knochen | 20261129-012946-moor-knochen-62b0 (108 s, 1500/1500) | 2 FAIL |
| moor-leuchtpilz | 20261129-012946-moor-leuchtpilz-c80f (191 s, 1500/1500) | 2 FAIL |
| moor-steinhaufen | 20261129-012946-moor-steinhaufen-282c (301 s, 1499/1500) | 3 FAIL |

**R3: 0/5 PASS → art-director Gesamturteil FAIL.** Teil-Erfolge: schilf (keine grauen Innenhalme, Klumpen braun), steinhaufen (Stapel kompakt, Fugen überwiegend sauber), leuchtpilz (Kappe sauber). Kernfehler blieben: Knochen senkrecht in 2/4 Ansichten + flaches Weiß; Mooskiesel rosa-mauve/creme Palette + Mesh-Zipfel; Speckle/Stipple auf schilf-Halmen, pilz-Stiel, steinhaufen-Schattenseiten; pilz 2/4 Ansichten Draufsicht.

**K4-Ergebnis (final): 4/9 Objekte bei Note >= 4** (torfhuegel 4, wurzel 4, mooskissen 4, totholzast 4) **· 5/9 produziert, optisch FAIL nach 3 Abnahme-Runden.** Argus-Regel „gleicher Fehlversuch 3x = Stopp" greift → K4 `blocked` mit Bedarf an den Asset-Schmied (keine Re-Prompt-Runde 4):

> Bedarf Asset-Schmied (Nora) / Lead-Hebel Renderer: Speckle-/Stipple-Noise im Render-/Finish-Pass unterdrücken (4 von 5 Assets betroffen, Rezept-Wording „no speckles" wirkte nicht zuverlässig); Ansichtswinkel der Kontaktbögen steuern (leuchtpilz 2/4 Draufsichten, knochen senkrecht statt liegend trotz „fully horizontal in every view"); Mooskiesel-Mesh-Zipfel (dangling part). Belege: `~/tmp/m11-props-moor-recover/art-director-r3-belege/` + `.assetforge/done/20261129-012946-*`.

## K5 — Gegenprobe 24/24

Pflichtliste = Objektliste der Vorgänger-Lane (`docs/lanes/m11-props-recipes.md`, 24 Objekte: 12 Moor + 12 Ruinen, §7.2).

### Zählung

**Moor (12/12 belegt):**
| # | Objekt | Quelle | Job-Beleg |
|---|--------|--------|-----------|
| 1 | Moos-Kiesel | diese Lane (v3 ff44) | done/<id>/glb + contact |
| 2 | Schilfbüschel | diese Lane (v3 8030) | done/<id>/glb + contact |
| 3 | Torfhügel | diese Lane (e481) | done/<id>/glb + contact |
| 4 | knorrige Wurzel | diese Lane (982d) | done/<id>/glb + contact |
| 5 | Totholz-Ast | diese Lane (e633/v2 4fb5) | done/<id>/glb + contact |
| 6 | alter Knochen | diese Lane (v3 62b0) | done/<id>/glb + contact |
| 7 | Mooskissen | diese Lane (da44) | done/<id>/glb + contact |
| 8 | Leuchtpilz | diese Lane (v3 c80f) | done/<id>/glb + contact |
| 9 | Steinhaufen | diese Lane (v3 282c) | done/<id>/glb + contact |
| 10 | moor-baum-totholz | Vorgänger (v2 c242) | done/<id>/glb + contact |
| 11 | moor-laternenpfahl | Vorgänger (55c9) | done/<id>/glb + contact |
| 12 | moor-findling | Vorgänger (5876/d2b6) | done/<id>/glb + contact |

**Ruinen (12/12 belegt, alles Vorgänger):** 9× ruinen-set-steine v2 (1261): Säulenschaft, Quaderstein, Bogenfragment, Wandstück, Säulenteil, Postament, Bodenplatte, Schutthaufen, Ziegelhaufen + ruinen-torbogen v2 (dd1a), ruinen-grab (2982), ruinen-obelisk v2 (c3b4).

**Ergebnis: 24/24 Pflicht-Objekte produziert und belegt** (15 aus der Vorgänger-Lane + 9 aus dieser Lane; Abgleich K1: 0 Überschneidungen, kein Doppel-Submit). Belege je Objekt in `/home/ai/games/.assetforge/done/<job-id>/` (`<name>.glb` + `<name>_contact.png` + `result.json`); Job-IDs in K2/K3/K4 dieser Doku und in `docs/lanes/m11-props-recipes.md`. Dreieck-Budget: 1491–1500/1500 je Einzel-Prop (Belege `~/games/.evidence/m11-props-moor-recover/k3-tris-moor-recover.json` + `k4-r2-tris-moor-recover.json`).

### Abgrenzung
- „Belegt" = produziert (GLB + Kontaktbogen), nicht = art-director-PASS — die optische Abnahme ist in K4 dokumentiert.
- Kein `kind:"set"`-Submit in dieser Lane; `moor-set-deko.json` bleibt unsubmitted (Rezept-Ablage).
- Keine src-/tests-Änderungen; `assets/recipes/enemies/**`, `mira.json`, `kael.json` unangetastet (Reviewer-PASS #15813/#15814).

## Bilanz (Lane-Abschluss)

- **9/9 neue Einzel-Rezepte produziert + Belege done/<id>/** — Abnahme-Kriterium des Briefings erfüllt; **24/24 Pflicht-Objekte belegt** (15 Vorgänger + 9 diese Lane, 0 Überschneidungen).
- **Optische Abnahme: 4/9 bei Note >= 4** (torfhuegel, wurzel, mooskissen, totholzast); 5/9 nach 3 art-director-Runden FAIL (R1 3/9 → R2 1/6 → R3 0/5). K4 `blocked` mit Bedarf an Asset-Schmied: Speckle/Stipple im Render-/Finish-Pass, Kontaktbogen-Ansichtswinkel, Mesh-Artefakt mooskiesel — Rezept-Wording allein ist als Hebel ausgeschöpft.
- §7.2-Dreieck-Budget hält exakt (1491–1500/1500) auf dem Einzel-Prop-Pfad; der Set-Pfad (Worker-Run-Error, Vorgänger-Lane) bleibt die offene worker-seitige Frage.
- Kein zweiter Set-Submit, keine fremden Dateien berührt, Reviewer-PASS für #15813/#15814.
