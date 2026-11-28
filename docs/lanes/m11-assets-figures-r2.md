# Lane m11-assets-figures-r2 — Mira Re-Render nach belegter Rezept-Korrektur (Folge-Karte #14673)

Stand: 2026-11-28. Owner: asset-smith (Nora), Kontrolleur: art-director. Fortsetzung der Lane
`m11-assets-figures` (Endstand 22:28:29, Commit bd2fd930: kael 4/5 PASS, mira 3/5 FAIL).
Root-Cause der Vorher-Lane (K3 dort): das Wort „witch" triggert den Hexenhut-Prior des Generators
und überschreibt Verbots-Klauseln; Kapuzen-Kegel nahm Front ~55–60 % der Körperhöhe ein / ragte
Seite ~1 Körperbreite; Sprenkel-Gesicht kollabierte im 56-px-Fenstertest zu Rauschfläche.

Board: #15285 (K1 Rezept-Diff), #15286 (K2 Submit), #15287 (K3 art-director), #15288 (K4 Doku).

## K1 — Rezept-Diff (Commit 42b27a62)
`assets/recipes/mira.json` umgestellt, exakt nach der Korrektur-Empfehlung des art-directors:
1. „witch" entfernt → „A chibi-like village girl …". Kein Hut-Wort mehr außerhalb der Verbots-Klauseln.
2. Kapuze geometrisch statt adjektivisch, an den Anfang: „close-fitting rounded red cowl hugging the
   skull, the fabric ends at the neck, the tip is a short stub lying flat against the back of the head,
   nothing of the cowl extends more than 20 percent of head width away from the skull, absolutely no
   cone, no pointed tip, no hat" + explizite Verbote „no tall pointed hat, no cone hood beyond head
   height, no hood protruding behind or beside the body".
3. Gesicht: „clean flat warm skin with even tone in warm honey tones, only a few small freckles, no
   dots, no red patches, no blush on cheeks or forehead", auburnes Haar sichtbar, Muster
   „three distinct shading tones, no speckles" (Kael-Beweis aus der Vorher-Lane).
4. Laterne unverändert fester Teil des Kleids (K2a-Korrektur der Vorher-Lane, nicht zurückgedreht).
5. `px: 512` (Dom 21:45Z, ersetzt px: 64; Billboards 128 Texel/m — Leitfaden §6.1-Update).
`assets/recipes/kael.json` NICHT angefasst (4/5 PASS; Kael-Polish = Albedo-Retouch, separater Punkt).

## K2 — Submit + Belege
| Figur | Job-ID | Status | Dauer | Output |
|---|---|---|---|---|
| Mira (Korrektur, 1 Submit) | 20261128-224213-mira-695a | done | 250 s | `~/games/.assetforge/done/20261128-224213-mira-695a/` |

Submit 22:42Z, done 23:07Z. Kein forge_worker-Fail (die „animated"-Krise der Vorher-Lane trat nicht auf,
Laterne-als-Kleid-Detail bleibt der richtige Weg). Die Wartezeit (~25 min) ging auf zwei env-artist-Prop-Jobs
in der Queue zurück (ruinen-torbogen, ruinen-set-steine 3×3-Set) — Schmiede durchlief belegt kontinuierlich
(5 Prop-Dones 22:36–22:55Z).

Sheet-Layout (`mira.json` im Job-Ordner): **px: 273** (Request px: 512 — Schmiede skaliert modellabhängig,
bekannter Drift, INFRA-Punkt). Vergleich: Kael v2 = 280 px → Set intern konsistent (273/280, Δ ~2,5 %).
8 Richtungen × 8 Walk-Frames, Normal-Sheet vorhanden.

Belege: `~/games/.evidence/m11-assets-figures-r2/` (result.json, mira_contact.png, mira_preview.gif,
mira_albedo.png, mira_normal.png, mira.json).

Eigene Vor-Sicht (Nora, vor der Abnahme): Kapuze in Frontansicht kurz/rund mit kleinem Stummel — der
Hexenhut-Kegel der Vorher-Lane ist weg; Gesicht warm, auburnes Haar sichtbar, Laterne als amberfarbene
Gürtelschnalle im Kleid. Zwei Beobachtungen für den Kontrolleur: (1) der Kapuzen-Zipfel hängt in Seiten-/
Rückansichten (Reihen 3/6/7) markant seitlich-abwärts, (2) Dither-/Sprenkel-Textur auf dem gelben Kleid
in mehreren Frames.

## K3 — art-director-Abnahme
**FAIL — Note 2/5** (Urteil des art-directors, geprüft gegen Leitfaden §6.4 Nr. 1–3 + Schmiede-Lehren;
Belege `~/games/.evidence/m11-assets-figures-r2/`, 56-px-Downscale-Test per `convert -filter point`).

| Kriterium | Urteil | Beleg |
|---|---|---|
| Kapuzen-Proportion | **FAIL (1)** — Kegel weiterhin ~55 % der Körperhöhe, über Kopfhöhe, Zipfel hängt in Reihen 1/2/5/6/7 seitlich-abwärts (Reihe 6 col 0 nahezu 1 Körperbreite); nur Rückansicht ok. Fehlform sitzt in der **3D-Geometrie** (auch im Normal-Map sichtbar) | contact Reihen 0/1/2/5/6/7, albedo/normal |
| Gesicht/Lesbarkeit 56-px-Test | **Note 3, grenzwertig** — Front: Augen/Haar/Farbtrennung lesbar, Sprenkel-Gesicht der Vorher-Lane behoben; Seitenansicht kollidiert zu roter Blob-Masse (Ursache Kapuze) | 56-px-Crops Reihe 0 (24×56) + Reihe 6 (45×56) |
| Dichte einheitlich zu Kael | **FAIL (2)** — flächiges Schachbrett-Dither auf roter Kapuze (Reihen 3/6/7), dunkle Sprenkelpixel auf gelbem Kleid (u. a. Reihe 0 col 0, Reihe 7); 3+ Schattierungsstufen vorhanden, Dither/Speckle verhindern Gleichwertigkeit | contact vs kael-v2-contact.png |
| Palette vs v1 | **PASS (4)** — rotes Cape, Gelb-Orange Kleid, auburnes Haar, helle Haut | vs charselect-mira-1280x720.png |
| Sheet-Konsistenz | ok — 273 vs Kael 280 px (Δ 2,5 %), im 56-px-Fenster vernachlässigbar | mira.json / kael-v2 |

Fazit des Kontrolleurs: **Albedo-Retouch/Post reicht nicht** — der Kapuzen-Defekt liegt im Mesh/Normal-Map,
nur ein Re-Render behebt ihn. In dieser Lane ist kein weiterer Render erlaubt (Lane-Regel), also:
Lane hier beendet, Bedarf dokumentiert (K4).

**Neue Schmiede-Lehre (wichtig für die Folge-Lane):** der Trigger „witch" war entfernt, die Verbots-Klauseln
waren im Rezept — der Hexenhut-Prior griff **trotzdem**. Adjektivische/geometrische Kapuzen-Beschreibung
(„close-fitting rounded cowl … absolutely no cone") reichte nicht, um den Prior zu überschreiben. Kausal
dürfte die Kombination „Mädchen + rote Kapuze + Märchen-Silhouette" sein. Ansätze für den nächsten Versuch
(alle ungetestet): (a) rote Kapuze komplett vermeiden — anderes Kopf-Gewand (z. B. Tuch/Stirnband) oder
Cape ohne Kapuze; (b) Concept-Bild als Input (`image:` statt `description:`), bei dem die Kapuze per
Bild-Edit fixiert ist; (c) Lead-Hebel im Renderer/Mesh (Kapuzen-Sweep begrenzen).

## K4 — Fazit
- **Ergebnis:** 1 Submit (`20261128-224213-mira-695a`, 250 s, kein forge_worker-Fail), art-director
  **FAIL Note 2/5**. Mira bleibt damit in Relation: Kael 4/5 PASS, Mira v2 3/5, Mira v3 (diese Lane) 2/5 —
  die Rezept-Korrektur behob Gesicht (Teilerfolg: Front-56-px lesbar, Palette ok), aber nicht die Kapuzen-
  Geometrie. Das Set ist **nicht** neben Kael einsetzbar: Seitenansichten im 56-px-Fenster unlesbar
  (Blob), Größe selbst wäre konsistent (273/280 px).
- **Bedarf:** Mira-Re-Render mit neuem Ansatz (K3 „Neue Schmiede-Lehre"), danach erneute Abnahme; dazu
  Kael-Polish (Albedo-Retouch Gesichtssprenkel/ kettenhemd-Dither) als eigener Punkt.
- **INFRA-Punkt (offen, nicht Teil dieser Lane):** erzwungene Texeldichte beim Zuschnitt
  (`sheet_post.py` / `blender_pixel_sheet.py`, Schmiede-px-Drift 273 vs Request 512 vs Kael 280) bleibt
  Lead-Hebel — nicht selbst umgebaut. Aktuelle Drift: Request 512 → 273 px; Downscale auf 56 px überlebt
  die Silhouette nur bei Mira-Front, nicht seitlich.
- **Belege:** `~/games/.evidence/m11-assets-figures-r2/` (result.json, mira_contact.png, mira_preview.gif,
  mira_albedo.png, mira_normal.png, mira.json). Keine Sheets im Repo (Vorschau, Dom-Freigabe ausstehend).
- Board: #15285–#15288, Commit-Kette `42b27a62` (K1) → `fb3d49e4`/`153109ba` (WIP) → Abschluss-Commit.
