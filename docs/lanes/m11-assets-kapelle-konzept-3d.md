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

## K3 (#21677): Import + Bewertung

`ruinen-kapelle.glb` (2,58 MB ≤ 8 MB Hygiene) nach `public/v2/props/ruinen-kapelle.glb` kopiert.
Kontaktbogen-Beleg: `~/games/.evidence/m11-assets-kapelle-konzept-3d/ruinen-kapelle-79af_contact.png`.
art-director-Urteil: (folgt)

## K4 (#21678): Grafik-Todo 1.9

(folgt)

## K5 (#21679): Bremse

Nicht relevant: Bake in Anlauf 1 erfolgreich (79af), kein Retry, kein Timeout-Hochdrehen.
