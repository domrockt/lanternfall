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

Job-IDs (alle submitted 22:33Z): moor-set-deko 3194 · ruinen-set-steine 979b · moor-baum-totholz c242 · moor-laternenpfahl 55c9 · moor-findling 5876 · ruinen-torbogen 5ce0 · ruinen-grab 2982 · ruinen-obelisk 23e9 (Präfix `20261128-223354-`).

| Objekt | Job-ID (Suffix) | .glb | Kontaktbogen | Dreiecke (Soll ≤ 1500/2800) | art-director Note |
|--------|--------|------|--------------|------------------------------|-------------------|
| moor-baum-totholz | c242 (done, 129 s) | `/home/ai/games/.assetforge/done/20261128-223354-moor-baum-totholz-c242/moor-baum-totholz.glb` | `.../moor-baum-totholz_contact.png` | 2794/2800 OK | 3/5 FAIL → v2 |
| moor-laternenpfahl | 55c9 (done, 143 s) | `.../done/20261128-223354-moor-laternenpfahl-55c9/moor-laternenpfahl.glb` | `.../moor-laternenpfahl_contact.png` | 1499/1500 OK | 4/5 PASS |
| moor-findling | 5876 (done, 237 s) | `.../done/20261128-223354-moor-findling-5876/moor-findling.glb` | `.../moor-findling_contact.png` | 1500/1500 OK | 3/5 FAIL → v2 |
| ruinen-grab | 2982 (done, 205 s) | `.../done/20261128-223354-ruinen-grab-2982/ruinen-grab.glb` | `.../ruinen-grab_contact.png` | 1500/1500 OK | 4/5 PASS |
| ruinen-obelisk | 23e9 (done, 386 s) | `.../done/20261128-223354-ruinen-obelisk-23e9/ruinen-obelisk.glb` | `.../ruinen-obelisk_contact.png` | 1500/1500 OK | 2/5 FAIL → v2 (c3b4) |
| ruinen-torbogen | 5ce0 (done) | `.../done/20261128-223354-ruinen-torbogen-5ce0/ruinen-torbogen.glb` | `.../ruinen-torbogen_contact.png` | 1499/1500 OK | 2/5 FAIL → v2 (dd1a) |
| ruinen-obelisk v2 | c3b4 (done, 404 s) | `.../done/20261128-231731-ruinen-obelisk-c3b4/ruinen-obelisk.glb` | `.../ruinen-obelisk_contact.png` | 1500/1500 OK | **2/5 FAIL** (Kippung + Bodenebene asset-seitig, unverändert) |
| ruinen-torbogen v2 | dd1a (done, 108 s) | `.../done/20261128-231731-ruinen-torbogen-dd1a/ruinen-torbogen.glb` | `.../ruinen-torbogen_contact.png` | 1500/1500 OK | **4/5 PASS** |
| ruinen-set-steine v2 | 1261 (done, 333 s) | `.../done/20261128-231731-ruinen-set-steine-1261/ruinen-set-steine.glb` | `.../ruinen-set-steine_contact.png` | **967294 gesamt — §7.2 FAIL (worker-seitig)** | **4/5 PASS** optisch (9/9 identifizierbar; Budget separat) |
| moor-baum-totholz v2 | 1779 (done) | `.../done/20261128-225442-moor-baum-totholz-1779/moor-baum-totholz.glb` | `.../moor-baum-totholz_contact.png` | 2799/2800 OK | **4/5 PASS** |
| moor-findling v2 | d2b6 (done) | `.../done/20261128-225442-moor-findling-d2b6/moor-findling.glb` | `.../moor-findling_contact.png` | 1498/1500 OK | 2/5 FAIL (Versuch verbraucht, s. u.) |
| moor-set-deko | 3194 | **FAILED** 22:45Z | — | — | — |

- Dreieck-Belege: `~/games/.evidence/m11-props-recipes/k3-tris-singles-r1.json`, `k3-tris-singles-r2.json`, `k3-tris-set-ruinen.json`.
- Sichtprobe (Theo, 22:50Z): Laternenpfahl und Grab sind auf einen Blick erkennbar und fest modelliert (keine hängenden Teile); Findling klar; Baum-Totholz erkennbar, Äste aber dünner als gewünscht („chunky" nicht durchgehalten) — art-director-Urteil in K4.

### Fehlerfall moor-set-deko (3194, FAILED 22:45Z)

AssetFurnace-Run-Error bereits im Concept/Modell-Schritt bei `kind: "set"` mit 9-Objekt-Beschreibung (Worker-Trace `forge_worker.py` run_af → status error). Gemäß Lane-Regel: **kein zweiter submit-Versuch**; Bedarf in `~/games/.dispatch/requests.md` eingetragen. Wichtig: `kind: "set"` an sich funktioniert — `ruinen-set-steine` (979b) lief done (mit „split"-Schritt, 245 s). Der Fehler ist rezept-spezifisch (verdächtig: leuchtendes Objekt im Set?); ein korrigiertes Moor-Set-Rezept ist vorbereitet, aber NICHT submitted (Vorgabe kein zweiter submit).

### Set-Budget-Abweichung (ruinen-set-steine, 979b)

Das Set-GLB enthält alle 9 Objekte als EIN gemergtes Mesh mit 906.684 Dreiecken (~100k je Objekt) — `finish: 1500` wird bei `kind: "set"` **nicht erzwungen** (Singles halten exakt finish: 1498–1500/1500, 2794–2799/2800). Kontaktbogen zeigt 9 erkennbare Ruinen-Objekte (Säule, Bogen, Quader, Postament, Schutthaufen …), aber gegen §7.2 (≤ 1500/Objekt) ist das Ergebnis als Welt-Prop nicht brauchbar. Bedarf an Lead (Worker-Hebel `forge_worker.py`/split-Pfad: finish je Split-Stück erzwingen) — in `~/games/.dispatch/requests.md` nachgetragen.

### art-director-Befunde Runde 2 (23:1xZ)

- moor-baum-totholz v2 **4/5 PASS** (Runde-1-Mängel behoben; Rest: wenige dünne Zweigspitzen in der Krone, helle Moosflecken — auslieferbar).
- moor-findling v2 **2/5 FAIL**: Moos jetzt flach gemalt, aber Form = nahezu perfekte Kugel (liest sich als Ball), Steinfarbe unverändert blass grau-lila. Der eine Korrektur-Versuch ist verbraucht → dokumentiert, kein dritter Versuch; konkrete Korrekturformulierungen stehen im art-director-Bericht für einen künftigen Folgeauftrag.
- ruinen-obelisk 2/5 FAIL (im Asset gekippt in 3/4 Ansichten, Dither-Ground-Plane unterm Sockel, Spitze nicht abgebrochen) → Korrektur ins Rezept, **v2 = c3b4** submitted.
- ruinen-torbogen 2/5 FAIL (Bogen intakt statt zerstört, Limetten-Moos, Symbol-Punktraster) → Korrektur ins Rezept, **v2 = dd1a** submitted.
- ruinen-set-steine 3/5 FAIL (blauer Disk unterm Postament, Ziegelhaufen/Bodenplatte nicht erkennbar, GLB-Anordnung verstreut) → Korrektur ins Rezept, **v2 = 1261** submitted.

Belege: `~/games/.evidence/m11-props-recipes/` (außerhalb des Repos).

### Finale Abnahme (art-director, Runde 3, 00:0xZ)

| Rezept | finale Note | Urteil |
|--------|-------------|--------|
| moor-laternenpfahl | 4/5 | PASS (55c9) |
| moor-baum-totholz | 4/5 | PASS nach 1 Korrektur (v2 1779) |
| moor-findling | 2/5 | FAIL nach 1 Korrektur (Kugelform + blasse Steinfarbe) — Versuche erschöpft |
| ruinen-grab | 4/5 | PASS (2982) |
| ruinen-torbogen | 4/5 | PASS nach 1 Korrektur (v2 dd1a: Zerstörung klar, Symbole weg, Moos gedeckt) |
| ruinen-obelisk | 2/5 | FAIL nach 1 Korrektur (Kippung ~30-40° + dunkle Bodenebene, beides asset-seitig im GLB) — Versuche erschöpft |
| ruinen-set-steine | 4/5 optisch | PASS (9/9 Objekte identifizierbar, blaue Disk weg) — ABER §7.2-Dreieckbudget FAIL (worker-seitig, s. o.) |
| moor-set-deko | — | FAILED im Worker (kein zweiter submit per Regel) |

**Gesamturteil: NICHT BESTANDEN als Vollabnahme (4/7 bewerteter Rezepte PASS).** Abnahmefähig: Laterne, Baum v2, Grab, Torbogen v2 + Set v2 (optisch, mit Budget-Caveat). Defekte mit ausformulierten Korrektur-Formulierungen im art-director-Bericht: moor-findling, ruinen-obelisk (Fix = Mesh-Ausrichtung geradeziehen + Ground-Plane aus dem GLB-Export entfernen, asset-seitig, geringer Aufwand).

## Bilanz

- 8 schema-valide Rezepte (24 Objekte) in `assets/recipes/props/` — Pfade siehe oben. Schema-Valide belegt (alle 8 durch die Schmiede angenommen; 7 done, 1 worker-Fehler).
- 15/24 Objekte als Schmiede-Ergebnis belegt (.glb + Kontaktbogen + Dreieckzahl): 6 Singles + 9 Set-Objekte. Nicht belegt: die 9 Objekte des moor-set-deko (Worker-Fehler) — Bedarf in `~/games/.dispatch/requests.md`.
- art-director-Noten mit Pfaden: siehe Tabellen oben; Beleg-JSONs in `~/games/.evidence/m11-props-recipes/`.
- Kein GLB/Sheet ins Repo kopiert (Ergebnisse bleiben Vorschau in `.assetforge/done/`).
- GLBs/Sheets NICHT ins Repo kopiert (Muster m11-assets-figures K4 eingehalten).

## Offene Punkte

- `kind: "set"`-Job moor-set-deko (3194) schlug mit AssetFurnace-Run-Error fehl (siehe Fehlerfall). Klarung nötig: Ist `kind: "set"` auf dem Worker für glowing/heikle Beschreibungen robust? (Bedarf in `~/games/.dispatch/requests.md`.)
- Set-Dreieckbudget: `finish` wird bei kind:set nicht erzwungen (906k/967k statt ~13,5k gesamt) + verstreute GLB-Anordnung — Lead-Hebel forge_worker.py/split-Pfad (Bedarf eingetragen).
- moor-findling und ruinen-obelisk: finale Note < 4, Versuche erschöpft; konkrete Korrektur-Formulierungen liegen im art-director-Bericht vor (Finale Abnahme) und im Rezept-Verlauf in git.
- Bäume: „chunky branches" kam in Runde 1 nicht an; die v2-Formulierung („keep their width along the whole length, blunt rounded cut-off tips") wirkt — für künftige Baum-Rezepte übernehmen.
