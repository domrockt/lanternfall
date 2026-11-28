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
| Mira (Korrektur, 1 Submit) | 20261128-224213-mira-695a | … | … | `~/games/.assetforge/done/…` |

Belege: `~/games/.evidence/m11-assets-figures-r2/` (result.json, contact.png, preview.gif, albedo/normal).

## K3 — art-director-Abnahme
(steht aus)

## K4 — Fazit
(steht aus)
