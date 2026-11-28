# Lane m11-props-recipes — Prop-Rezepte + Schmiede-Läufe (v2 HD-2D)

Owner: env-artist (Theo); Hilfe Prompt-Regeln: asset-smith (Nora). Kontrolleur: art-director.
Board: #15236 K1 Format+Objektliste · #15237 K2 Rezepte · #15238 K3 Schmiede-Läufe · #15239 K4 Abnahme+Doku.

## Grundlage

- Dom 21:50Z Welt-Qualitätslatte Punkt 2: Props kommen aus der Schmiede (neu `kind: "prop"`/`"set"`); Punkt 1: jedes Objekt auf einen Blick erkennbar (Pilz = Pilz, Grab = Grab), echte modellierte Formen, keine Würfel.
- Dom 21:45Z: **px 512 verbindlich** (Worker erzwingt ≥ 512), 512-px-Look.
- Leitfaden §7.2: Kategorien Steine, Pilze, Bäume, Büsche, Ruinen, Zäune, Gräber, Laternenpfähle; **≤ 1500 Dreiecke je Modell, Bäume ≤ 3000**.
- Leitfaden §6.4 Nr. 1–3: einheitliche Pixelgröße, Licht, Silhouetten — art-director-Prüfkriterien.
- Wissen/Asset-Schmiede.md (Pflichtlektüre): Job ≈ 6–8 min; Lehren: Farben zu dunkel → hell/gesättigt beschreiben; dünne abstehende Teile → "solid, chunky"; hängende/separate Objekte crashen den Worker → alles fest am Körper/Objekt; explizite Farbwörter + "three distinct shading tones, no speckles".

## Format (verifiziert mit `assetforge.py --help` + Test-Job `20261128-214507-test-moor-pilz-3f23`, done in 287 s)

```json
{"name": "moor-<name>", "kind": "prop", "px": 512, "finish": 1500, "description": "<EIN Objekt, ...>"}
{"name": "moor-set-<name>", "kind": "set", "px": 512, "finish": 1500, "description": "<9 zusammenpassende Objekte, ...>"}
```

- `kind: "prop"` = 1 Objekt → `<name>.glb` + `<name>_contact.png` (4 Ansichten).
- `kind: "set"` = 3×3-Sheet mit 9 zusammenpassenden Objekten in EINEM Job (Kosten: 1 Job statt 9).
- `finish` = Dreieckzahl je Modell; hier 1500 (Norm), Bäume 2800 (§7.2: ≤ 3000).
- Ergebnisse nur Vorschau: GLBs/Sheets bleiben in `/home/ai/games/.assetforge/done/<id>/`, **kein Copy ins Repo** (public/v2/ kommt später, Muster m11-assets-figures K4).

## Prompt-Regeln für Prop-Rezepte (aus den Lehren)

1. Farben **hell und gesättigt** mit expliziten Farbwörtern ("bright saturated ..."), `three distinct shading tones, no speckles` — Schmiede-Farben sind sonst zu dunkel/grau.
2. `chunky readable shapes, clear bold silhouette` — keine dünnen abstehenden Teile (werden 1-px-Artefakte).
3. Keine separaten/hängenden Teile (Worker-Crash): Laterne "built firmly into the post, no separate or dangling parts".
4. Ein Objekt je Rezept (prop), Sets als zusammenpassende Familie; `stylised hand-painted 3D game prop, plain light grey background, soft even lighting`.

## Objektliste (24 Objekte: 12 Moor + 12 Ruinen)

### Moor (Hauptbiom) — 12 Objekte

| # | Rezept | kind | Objekt(e) | Kategorie §7.2 | finish |
|---|--------|------|-----------|----------------|--------|
| 1 | moor-set-deko | set | 9 Deko-Objekte: Moos-Kiesel, Schilfbüschel, Torfhügel, knorrige Wurzel, Totholz-Ast, alter Knochen, Mooskissen, kleiner Leuchtpilz, Steinhaufen | Steine/Pilze/Büsche | 1500 |
| 2 | moor-baum-totholz | prop | Verkümmerter toter Moor-Baum, knorrig, kahle dicke Äste | Bäume | 2800 |
| 3 | moor-laternenpfahl | prop | Steinfundament + Holzmast, Laterne fest integriert, warm leuchtend | Laternenpfähle | 1500 |
| 4 | moor-findling | prop | Großer Findling, moosbewachsen, kugelige klare Silhouette | Steine | 1500 |

### Ruinen — 12 Objekte

| # | Rezept | kind | Objekt(e) | Kategorie §7.2 | finish |
|---|--------|------|-----------|----------------|--------|
| 5 | ruinen-set-steine | set | 9 Ruinen-Objekte: geborstener Säulenschaft, Quaderstein, Bogenfragment, verfallenes Wandstück, umgefallener Säulenteil, Steinfuß/Postament, rissige Bodenplatte, Schutthaufen, Moos-Ziegelhaufen | Ruinen | 1500 |
| 6 | ruinen-torbogen | prop | Zerstörter Steinbogen (Tor), massiv, klar lesbar | Ruinen | 1500 |
| 7 | ruinen-grab | prop | Steingrab: Sarkophag/Grabplatte mit gerundetem Deckel, klar als Grab erkennbar | Gräber | 1500 |
| 8 | ruinen-obelisk | prop | Verwitterter Obelisk mit abgesplitterter Spitze, solide Basis | Ruinen | 1500 |

Zählung: 2× `kind:set` (9 Objekte je Job) + 6× `kind:prop` = **24 Objekte in 8 Schmiede-Jobs** (≈ 45–55 min Laufzeit).
Erweiterbar (backlog): Zäune (moor-zaun als set), Büsche/Gras je Biom, Friedhofs-Set.

## Rezept-Pfadliste (K2, wird beim Schreiben ergänzt)

- assets/recipes/props/moor-set-deko.json
- assets/recipes/props/moor-baum-totholz.json
- assets/recipes/props/moor-laternenpfahl.json
- assets/recipes/props/moor-findling.json
- assets/recipes/props/ruinen-set-steine.json
- assets/recipes/props/ruinen-torbogen.json
- assets/recipes/props/ruinen-grab.json
- assets/recipes/props/ruinen-obelisk.json

## Ergebnisse (K3/K4)

| Objekt | Job-ID | .glb | Kontaktbogen | Dreiecke (Soll ≤ 1500/2800) | art-director Note |
|--------|--------|------|--------------|------------------------------|-------------------|
| (offen) | | | | | |

Belege: `~/games/.evidence/m11-props-recipes/` (außerhalb des Repos).

## Offene Punkte

- (leer)
