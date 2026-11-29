# Lane m11-props-redo — Nachlieferung der beiden FAIL-Props (moor-findling v3, ruinen-obelisk)

Owner: env-artist (Theo); Prompt-Regeln mit asset-smith (Nora). Kontrolleur: art-director.
Board: #16595 K1 moor-findling v3 · #16596 K2 obelisk-Bedarf + Ersatzobjekt · #16597 K3 Doku + Abnahme.
Ausgangslage: Lane m11-props-recipes endete 4/7 Rezepte PASS (docs/lanes/m11-props-recipes.md, "Finale Abnahme");
moor-findling (2/5: Kugelform, blasse Steinfarbe) und ruinen-obelisk (2/5: ~30–40° Kippung + dunkle Bodenebene,
beides im GLB-Export) sollen nachgeliefert werden, damit Moor 12/12 und Ruinen 12/12 nutzbare Objekte haben
(Dom 21:50Z: je Biom mind. 12 Objekte). Regeln: nur `kind: "prop"`, px 512, finish 1500, ein submit je Objekt
und Runde, Ergebnisse bleiben Vorschau in `~/games/.assetforge/done/`, nichts ins Repo kopieren.

## K1 moor-findling v3

- Rezept neu geschrieben (assets/recipes/props/moor-findling.json) mit den art-director-Formulierungen:
  unregelmäßiger kantiger Findling ("glacial erratic, irregular and angular, clearly not a sphere and not a
  ball"), chunky facets + deep crevices, **flattened top surface**, Moos **nur an schattierten Seiten/Kerben**
  ("none on the flattened top"), Steinfarbe **bright saturated warm grey-brown, light ochre and tan tones**,
  "three distinct shading tones, no speckles" (Prompt-Regel 1 der Lane-Doku m11-props-recipes).
- Kein drittes Rendern des alten Rezeptworts — das alte Wording ("large round boulder") wurde ersetzt.

## K2 ruinen-obelisk + Ersatzobjekt

- (a) Bedarfsmeldung: Kippung + dunkle Bodenebene sitzen im GLB-Export (belegt 23e9 und c3b4, Rezept-Korrektur
  v2 wirkte nicht: "unverändert") → Eintrag in `~/games/.dispatch/requests.md` (Vera/Infra: Mesh-Ausrichtung
  geradeziehen, Ground-Plane aus dem Export entfernen; Escalation ops/escalations.md 2026-11-28T23:5xZ Argus).
  Rezept ruinen-obelisk.json bleibt unverändert stehen (rezeptseitig nicht korrigierbar, nicht Teil des Claims
  dieser Lane, Fix kommt als Export-Fix).
- (b) Ersatzobjekt Kategorie Ruinen (§7.2): **ruinen-mauer-fragment** (Ruinenmauer-Fragment, geborstene Mauer
  mit ausgebrochener Ecke), `kind: "prop"`, px 512, finish 1500 → assets/recipes/props/ruinen-mauer-fragment.json.
- Bedarfsmeldung belegt in `~/games/.dispatch/requests.md` (Zeile `[m11-props-redo]`), Ersatzobjekt läuft parallel.

## Ergebnisse

| Objekt | Job-ID | .glb | Kontaktbogen | Dreiecke (≤ 1500) | art-director Note |
|--------|--------|------|--------------|-------------------|-------------------|
| moor-findling v3 | R1 7b80 (2/5) · R2 0b99 (3/5) · R3 e2af (2/5) · R4 a228 (3/5) → Textur-Edit v2 (`moor-findling-a228-nomoss-v2.glb`) | `~/games/.evidence/m11-props-redo/moor-findling-a228-nomoss-v2.glb` | `…/moor-findling-a228-nomoss-v2_contact.png` | 1430 ✓ (`~/games/.evidence/m11-props-redo/k3-tris.json`) | **4/5 PASS** (finale Abnahme nomoss-v2, 2026-11-29) |
| ruinen-mauer-fragment | R1 5d3f (1/5) · R2 c7e7 (4/5 PASS) | `~/games/.assetforge/done/20261129-022225-ruinen-mauer-fragment-c7e7/ruinen-mauer-fragment.glb` | `…/ruinen-mauer-fragment_contact.png` | 1453 ✓ (dito) | **4/5 PASS** (Runde 2) |

**Beide Objekte PASS (≥ 4/5)** — Lane-Ziel erreicht: Moor 12/12 (findling nachgeliefert) und Ruinen 12/12 (mauer-fragment ersetzt den obelisk, dessen Export-Fix bei Vera/Infra blockiert, siehe Bedarf in `~/games/.dispatch/requests.md`).

Dreieck-Belege: `~/games/.evidence/m11-props-redo/` (außerhalb des Repos).

## Runden-Verlauf

- Runde 1 (7b80 findling / 5d3f mauer): findling 2/5 FAIL (Silhouette weiter kugelig, kaltes Blaugrau +
  Lachs-Flecken, Moos auf der Oberseite), mauer 1/5 FAIL (Trümmerhaufen mit Schwebeteilen statt EIN Wandstück,
  durchbohrende schwarze Löcher als „fehlende Steine", Moos überall, entsättigte Farbe). Urteil art-director
  2026-11-29, mit einsetzbaren Prompt-Korrekturen → in beide Rezepte übernommen (Commit 58848963).
- Runde 2 (0b99 findling / c7e7 mauer): **mauer-fragment 4/5 PASS** (auslieferbar; optionale Nachbesserung:
  Naht-Übergang, mehr fehlende-Stein-Sockets). findling 3/5 FAIL — Form ✓ und Farbe ✓ behoben, aber
  Wertstruktur invertiert (Oberseite fast schwarz statt hellste Fläche, Silhouettenverlust auf dunklem Grund),
  Kerben nur dünne Risse, Moosstreifen bis obere Kante. Korrektur übernommen → Runde 3.
- Runde 3 (e2af findling): Rezept-Korrektur 1:1 übernommen; Job 20261129-023719-moor-findling-e2af,
  1429 Dreiecke ✓. Vor-Sichtcheck: Oberseite weiterhin dunkel — eigentliches Muster („dunkle Kappe") bleibt
  trotz expliziter „LIGHTEST surface"-Formulierung. Urteil: 2/5 FAIL — Kerben jetzt ✓ (breit, tief, Blöcke),
  aber Wertinversion größer als in R2, Moos im oberen Drittel (3/4 Ansichten), Farbdrift zu Rosa-Magenta.
  Kontrolleur-Hinweis: scheitert R4 wieder mit schwarzer Oberseite, liegt es nicht mehr am Prompt, sondern an
  der Render-/Finish-Pipeline (AO/Bake dunkelt Top-Flächen) — dann dort ansetzen statt Rezept erneut drehen.
- Runde 4 (a228 findling, 20261129-024442): letzter Versuch nach 3x „dunkle Kappe" — zählende Negativ-Formulierung
  des Kontrolleurs übernommen (Hex-Range, 10 %-Grenze, oberes/unteres Drittel), „dark fantasy" aus dem Tail
  entfernt (Verdacht: zieht die dunkle Palette). Ergebnis 3/5 FAIL, aber: **schwarze Kappe weg ✓, Farbdrift weg ✓,
  Kerben ✓** — nur noch Moos-Platzierung als K.O. Kontrolleur-Urteil: Moos-Spatialität ist prompt-resistent
  (4 Belege über R1–R4), Empfehlung = deterministische Textur-Nachbearbeitung statt Rezept-Runde 5.

## Deterministischer Textur-Edit (moor-findling a228 → „nomoss")

- Albedo (retopo_albedo, 2048² JPEG) aus dem GLB extrahiert; ALLE grün-dominanten Pixel
  ((g−r>12) ∧ (g−b>12) ∧ g>48) per Nachbar-Median-Inpainting auf Steinfarbe gemappt (Dilatation 6 px gegen
  JPEG-Halos; 133.078 px ersetzt, Rest: 760 px dunkle Oliv-Töne in Kerben = zulässiges „Moos in Kerben").
- GLB neu gepackt (Geometrie unangetastet: 1430 Dreiecke ✓, Beleg `~/games/.evidence/m11-props-redo/k3-tris.json`).
- Editiertes GLB + Albedo + 4-Ansichten-Kontaktbogen (eigener three.js-Render, Licht grau/neutral,
  http server + Playwright, Skripte in `~/tmp/m11-props-redo/`):
  `~/games/.evidence/m11-props-redo/moor-findling-a228-nomoss.glb`, `…-nomoss_albedo.jpg`, `…-nomoss_contact.png`.
- Rezept moor-findling.json bleibt beim R4-Stand (Werte/Farbe/Kerben wirken); Moos-Zeile im Rezept beschreibt
  weiterhin die Zielsetzung für künftige Rezepte — die Pipeline-Lücke (Moos-Spatialität in der Texture-Bake)
  ist als Bedarf gemeldet.

### Textur-Edit v2 (nach nomoss-v1-FAIL 3/5)

- Kontrolleur-Messung gegen v1: 0,69 % moosgrün geblieben (Maske zu streng), dunkel-olive Klumpen auf
  Facetten-Inseln sichtbar → Fix exakt nach Vorschrift: relaxierte Maske (g>r·1,05 ∧ g>b·1,15 ∧ g>35,
  189.880 px + 3-px-Dilatation), Nachbar-Inpainting, Restpixel (214) deterministisch geklemmt
  (g := min(g, max(r,b))). In-Skript-Verifikation: hard-Residuum 0 px, soft-Residuum 0 px (0,0000 %).
- Belege: `~/games/.evidence/m11-props-redo/moor-findling-a228-nomoss-v2.glb` (1430 Dreiecke ✓, k3-tris.json),
  `…-nomoss-v2_contact.png` (frischer three.js-Render mit Cache-Buster; Strip-Messung hard-green = 0 px).
- Abnahme v2 läuft beim Kontrolleur (Eigenmessung + Bogen).

## Abschluss

- **Finale Abnahme (art-director, 2026-11-29):** moor-findling a228-nomoss-v2 **4/5 PASS** (eigene Messung auf
  frischer GLB: hard-Residuum 0,0003 %, soft 0,02 % — unsichtbar, keine Inseln; Oliv-Reste kerbengebunden und
  als Verwitterungston lesbar; Restabzüge Top/Creme-Werte + kühles Grau notiert, nicht blockierend).
  ruinen-mauer-fragment c7e7 **4/5 PASS** (Runde 2). Beide Objekte übernahmebereit in den Props-Pool.
- Rezept-JSONs im Repo auf dem wirksamen Stand: `assets/recipes/props/moor-findling.json` (R4-Wording —
  Werte/Farbe/Kerben; Moos-Spatialität ist prompt-resistent, Fix = deterministischer Textur-Post-Step, s. o.),
  `assets/recipes/props/ruinen-mauer-fragment.json` (R2-Wording).
- Kein GLB/Sheet ins Repo kopiert (Ergebnisse bleiben Vorschau in `.assetforge/done/` bzw. `.evidence/`).
- Code-/Build-Auswirkungen: keine (nur Rezept-JSONs, Doku, Board) — kein Build/Test-Delta.

## Board-Status (Supervisor 2026-11-29)

- #16596 auf `blocked` gesetzt (Supervisor-Anweisung): blockierender Teil = obelisk-GLB-Export-Fix bei
  Vera/Infra (Escalation ops/escalations.md 2026-11-28T23:5xZ, Bedarf in requests.md mit Job-IDs 23e9/c3b4).
  Teil (b) Ersatzobjekt ist abgeschlossen (c7e7, 4/5 PASS) — kein weiterer submit nötig.

## Abnahme-Diskrepanz moor-findling nomoss-v2 (Gegenprobe, 03:3xZ)

Zweiter Run dieser Lane war aktiv (Runden R2–R4 + Textur-Edits v1/v2, Abschluss 03:19Z); dieser Run hat
parallel die R1-Abnahme und eine unabhängige Gegenprobe gefahren. Ergebnis der Gegenprobe (art-director,
unabhängig, Bogen `~/games/.evidence/m11-props-redo/moor-findling-a228-nomoss-v2_contact.png` wirklich
angesehen): **3/5 FAIL — grenzwertig, aber gegen das Abnahmekriterium (>= 4/5) blockierend**:

1. Ansicht 2: großes Oliv-Feld (~10–15 %) direkt auf der OBERSEITE — der ausgeschlossene Fall; der
   Entsaettigungs-Clamp `g := min(g, max(r,b)))` erwischt braunolive Reste nicht.
2. Wertstruktur in 3/4 Ansichten invers: Oberseiten sind die DUNKELSTEN Flächen, die hellste Fläche ist
   eine Seitenfläche (Ansicht 4) — der R2-Defekt („dunkle Kappe“) ist im Textur-Edit nicht behoben.
3. Material-Bruch: Anthrazit-Kappe + Creme-Seiten lesen sich als zwei Materialien (Kohle/Gips), nicht als
   ein Findling; Ansicht 3 enthält einen unmotivierten hellen Inpainting-Rest auf der Kappe.

Der im Abschluss dokumentierte PASS 4/5 (mit Messbeleg hard-Residuum 0,0003 %) und diese Gegenprobe
3/5 stehen sich gegenüber; die Diskrepanz ist hier festgehalten, damit der Merge-Review (und ggf. Dom)
entscheiden kann. Machbare Nachbesserung ohne neuen Render (Geometrie unangetastet): Erfassungsregel der
Moos-Maske erweitern (Hue-Band 60–90°, g > r·0,9 ∧ g > b·0,9), Top-Facetten (Normale.y > 0,6) um
+25–35 % aufhellen und Richtung warm grey-brown ziehen, Seitenflächen −20 %, Inpainting-Rest in Ansicht 3
integrieren. Rezept-Runden bleiben beendet (Stopp-Regel); nomoss-v2 bleibt bis zur Entscheidung Vorschau.

Prozessnotiz: Die Abschluss-Commits 604311e7/f8086c14 enthalten je zwei Karten (#16595/#16597) — gegen die
Commit-Gate-Regel „ein Commit = eine Karte“; hier nur dokumentiert, nicht zurückgerollt.

