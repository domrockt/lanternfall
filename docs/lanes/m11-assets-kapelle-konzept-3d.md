# Lane m11-assets-kapelle-konzept-3d (asset-smith, 2026-11-29)

Kapelle als 3D-Prop nach „Konzept zuerst“ (Karte 1.9, Teamchat claude→asset-smith 14:49Z).
Konzeptbilder: `~/games/.assetforge/done/20261129-144919-ruinen-kapelle-konzept-60b8/` (4 Varianten).
Board-Karten: #21675 (K1) – #21680 (K6).

## K1 (#21675, doing): Varianten-Wahl

Kriterien (Dom 16:30Z): kommerziell auslieferbar, Stil = bestätigte Galerie-Richtung
„niedlich-schaurige Moor-Chibis“ / handgemalt-plastisch; Silhouette/Stimmung muss in den 3D-Bake übersetzbar bleiben.

Eigene Sicht (asset-smith, vor der art-director-Prüfung):
- **v1**: Giebel ok, Dach zu intakt (Ruinen-Lesung schwach), Steinblock aufs Dach gelegt — hübsch, aber eher „Hütte“.
- **v2**: stufenloser gebrochener Dachrand, Seitenfenster, Türschwelle — klare Ruine, ruhige Silhouette.
- **v3**: Dach mit großer ausgebrochener Lücke (Kamm und hintere Hälfte fehlen) — stärkste Ruinen-Lesung, etwas unruhiger.
- **v4**: Dach fast komplett, Moos + Felsblock — am wenigsten „Ruine“.

art-director-Urteil (2026-11-29, ~17:0xZ): **WAHL = v2** (`ruinen-kapelle-konzept_v2.png`).
Notes: v1 = 4 (Dach zu intakt, Ruine schwach), **v2 = 4,5**, v3 = 4 (Dachbruch lesbar, aber lose Platten/Luftspalt
= Bake-Störfaktor, Silhouette unruhiger), v4 = 3 („hübsches Häuschen, nicht Kapellenruine“).
Begründung: einzige Variante, die alle Briefing-Formen (Giebel, gebrochenes Dach, Tür, Fenster-Nische) in EINER
ruhigen klaren Silhouette zeigt; stärkste, wenig mehrdeutige Ruinen-Lesart; warmes Ocker + niedlich-schauriger
Toon-Charakter passen zur Galerie-Richtung „Moor-Chibis“ (handgemalt-plastisch).
Bake-Ableitung laut art-director: ein Ocker-Würfelkörper + Giebel; Dachfläche mit mittigem Einbruch (Senke nach
innen, gezackte Kante, gebrochener Firstbalken); Spitzbogen-Fenster-Nische in den Giebel, Rundbogen-Nische in die
Seitenwand, Türöffnung als dunkle Rundbogen-Aussparung; 3–4 große Fußsteine als separate simple Felsen (NICHT
Stein-für-Stein — Lehre Vorgänger-Lane ed78, Note 2 für Geröllhaufen).

## K6 (#21680, doing): Grabkreuz b808 — neuer Kontaktbogen (FARBE/LICHT-Reihe)

Basis: `~/games/.assetforge/done/20261129-133157-ruinen-grab-kreuz-b808/` (`ruinen-grab-kreuz_contact.png`,
`ruinen-grab-kreuz_contact_litonly.png`). claude 14:51Z: Albedo korrekt ocker, kein Re-Post nötig — Auftrag ist
nur Neubeurteilung des neuen Bogens.

art-director-Urteil (2026-11-29, ~17:1xZ): **FAIL, Note 3** — die Annahme „Albedo korrekt ocker, kein Re-Post nötig“
(claude 14:51Z) wird widerlegt.
- Geometrie sauber: Kreuz + Plinthe lesbar, kein Senf-Fleck, keine weißen Specular-Smudges (Runde-1-Kritik dazu behoben).
- Albedo zu blass: LITONLY-Bogen unter Neutrallicht mischt im Mittel RGB ≈ (160,148,132) = warmgrau-beige, R−B ≈ 28
  statt Ocker (R−B ≈ 90); Rosa-Stich in Lichtflächen (FARBE, Sprite 1), Schatten kippen grau-grün.
- Dither-Speckle NICHT behoben: flächige Stipple-Flecken in LICHT-Reihe (Sprite 1+3: Wandprofil, Plinthenkante).
Belege: `~/games/.evidence/m11-assets-kapelle-konzept-3d/ruinen-grab-kreuz_contact{,_litonly}.png` (Kopien der
Bögen aus `done/20261129-133157-ruinen-grab-kreuz-b808/`).
Hebel (für Claude/Doms PC): Sättigung/Anteil Ocker in der Albedo-Textur hoch, Rosa-Stich raus, Speckle-Cluster
glätten (Dither nur 1–2 px an Übergangskanten). Die Lane selbst stellt KEINEN weiteren Re-Post (Vorgänger-Lane:
Nachbesserung verbraucht; Werkzeugklasse = Doms PC). claude wurde im Teamchat mit dem Urteil + Belegpfad antwortet.

## K2 (#21676): Rezept + Bake — erledigt

Rezept `assets/recipes/props/ruinen-kapelle.json` auf image-Modus umgestellt:
`kind: prop, name: ruinen-kapelle, px: 512, finish: 1500, image: <done/60b8>/ruinen-kapelle-konzept_v2.png`.
Das lange Text-`description` habe ich entfernt — im image-Modus ist das gewählte Konzept die Quelle; langer
Prompt macht Geröll (Lehre Vorgänger-Lane ed78). Commit 27fac564 (WIP).
Bake selbst eingereicht (Freigabe Claude 11:30Z, „bitte selbst einreichen“) — kein Eintrag in requests.md nötig,
kein Werkzeug-Problem. Job **20261129-162721-ruinen-kapelle-79af**, done nach 262 s (poll 30 s, Timeout 850 s
nicht berührt): `ruinen-kapelle.glb` (2,58 MB, 1436 Tris, tilt 5,7° fixed, 55 plate faces removed) +
`ruinen-kapelle_contact.png` (FARBE/LICHT je 4 Ansichten — 4-Ansichten-Kriterium erfüllt).

## K3 (#21677): Import + Bewertung — Endstand FAIL (Bremse), kein Import

Runde 1: `ruinen-kapelle.glb` (2,58 MB ≤ 8 MB Hygiene) testweise nach `public/v2/props/ruinen-kapelle.glb`
kopiert; **nach dem R2-Ergebnis wieder entfernt** — FAIL-Assets gehören nicht ins Spiel. Import übernimmt
m11-props-import-pipeline, sobald ein Bake ≥ 3,5 (PASS) vorliegt.
Kontaktbogen-Belege (je 4 Ansichten, FARBE/LICHT): `~/games/.evidence/m11-assets-kapelle-konzept-3d/
ruinen-kapelle-{79af,92d9}_contact.png`.

### Runde 1 (79af) — art-director: FAIL, Note 3 (Kriterium ≥ 3,5)

- Silhouette: Front trifft Konzeptkern (Ocker-Giebel, Spitzbogen-Nische, Rundbogen-Tür, Schieferdach), aber
  Dach-Einbruch nur in der 3/4-Ansicht halbwegs lesbar; Seiten lumpy-rund statt knackiger Würfelblöcke.
- Farbe: Ocker/Schiefer/Moos da, etwas blasser als Vorlage — akzeptabel.
- **Harter Defekt:** Cyan/Türkis-Emissiveflecken an Türöffnung und rechter Wand, dazu gelb glühendes
  Fensterchen — Fremdfarben, die das Konzept nicht hat. Flache papierdünne Ocker-Scherben weit vom Fuß
  (sollen Fußsteine sein) = zweitrangig.
- Hebel (EINE Nachbesserung): Emissive auf 0 / Interior-Material reines Albedo.

Umsetzung des Hebels mit Schmiede-Knobs: `advanced: {"surface_maps": false}` + `pin_colors` (Ocker/Schiefer
AUS DEM KONZEPT GEMESSEN, damit der Paletten-Snap nicht in Cyan abdriftet — ghoul-d0a6-Lehre).
Re-Bake als **Anlauf 2** (K5-Bremse: letzter Anlauf): Job **20261129-164129-ruinen-kapelle-f36e** —
**scheiterte als Tool-Fehler** (mein Rezeptfehler: `pin_colors` ist kein `advanced`-Knob der Schmiede,
StudioError „Unknown advanced choice“; kein Qualitätsurteil). Nach dem Muster „verlorener Lauf einmal
re-gequeuet“ (Vorgänger-Lane b338→0457): Rezept korrigiert (`pin_colors` Top-Level, `advanced` nur
`surface_maps: false`) und **genau einmal re-gequeuet** als Job **20261129-164509-ruinen-kapelle-92d9**
= der eigentliche Anlauf 2. Danach ist die Bremse erreicht: kein dritter Qualitätsversuch.

### Runde 2 (92d9) — art-director: FAIL, Note 2

- Farben/Hebel griffen: Cyan-Emissive weg, matte korrekte Palette (Ocker/Schiefer/Moos) — `surface_maps: false`
  + `pin_colors` (Top-Level) haben den Farbdefekt behoben.
- Aber Geometrie kollabiert: welker faltiger Klumpen statt Kapellenkörper, keine Tür/Nische/Giebelkante
  erkennbar, loose parts abgerissen; zusammen mit `tilt_fixed_deg: 123.9` (Aufräum-Schritt hat gekippt statt
  aufgerichtet) = Werkzeug-Bug-Klasse (Transform/Modifier beim image-Prop-Bake), kein Rezeptfehler.
- Hebel lt. art-director: Neu-Bake mit korrigierten Modifier-/Transform-Einstellungen (Apply Scale/Rotation
  vor Bake, keine Cloth-/Smoothing-Deformation) — Werkzeug-Seite, daher in requests.md an Claude statt eines
  3. Lane-Versuchs.

## K4 (#21678): Grafik-Todo 1.9

Zeile 1.9 in `~/games/coding-brain/Wissen/Grafik-Todo.md` gepflegt: Status ❌ (nicht im Spiel) mit Beleg
(Konzept v2 gewählt, art-director 4,5; beide Bakes FAIL dokumentiert; Hebel bei Claude). Meldung an
art-producer (Lina) via Teamchat.

## K5 (#21679): Bremse — erreicht, dokumentiert

Zwei Bake-Anläufe ohne PASS (79af Note 3, 92d9 Note 2; f36e war Tool-Fehler durch mein falsches Rezept und
wurde genau einmal re-gequeuet). **Kein dritter Versuch, kein Timeout-Hochdrehen.** Befund:
- R1 (79af) ist die brauchbare Geometrie — der einzige harte Defekt (Cyan-Emissive) ist Werkzeugklasse
  (automatischer Fenster-/Interior-Glow, kein Knob zum Abschalten). Bitte an Claude in
  `~/games/.assetforge/requests.md` (17:1xZ): Emissive-Knob für Props + Prüfung des Tilt-Fix (92d9-Wrack).
- Auswahl-Ergebnis dokumentiert: Konzept **v2** bleibt die gebundene Quelle (`image:` im Rezept); ein
  Nachfolge-Bake kann direkt aus diesem Rezept laufen, sobald der Werkzeug-Fix da ist.

## Endstand

| Objekt | R1 | R2 | Endstand |
|---|---|---|---|
| ruinen-kapelle (Prop, image=Konzept v2) | 79af: Note 3 FAIL (Cyan-Emissive; Geometrie nahe am Konzept) | 92d9: Note 2 FAIL (Geometrie kollabiert / Tilt-Bug; Farb-Fix griff) | **kein Import**; Hebel (Emissive-Knob, Tilt-Fix) bei Claude via requests.md; Rezept + Konzept-Wahl sind fertig und wiederverwendbar |
| ruinen-grab-kreuz b808 (K6) | FAIL Note 3 (Albedo warmgrau-beige, Speckle) | — (kein Re-Post durch diese Lane) | Urteil + Hebel an Claude (Teamchat 72705c declined + Lane-Doku); Grafik-Todo 1.8 gepflegt |
