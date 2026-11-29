# Lane m11-render3d-kartenrand-kulisse-ad (AD-Prüflane K4c)

Stand: 2026-11-29, art-director. Reine Prüf-/Urteils-Lane: Bewertung der Abnahme-Shots
des Kartenrand-Kulisse-Merges gegen ZIELBILD
(`/home/ai/games/coding-brain/Wissen/zielbild/ZIELBILD.png`) und Dom-Latte 21:50Z.
Keine Code-Edits, keine Edits an Shots der Kulisse-Lane. Belegbilder (beschriftete Kopien):
`shots/abnahme/m11-kartenrandkulisse-ad-*.png` (Commits ce81fcb3 ff.).

## K2 — Dom-Latte 21:50Z, Punkt-für-Punkt (#22466)

Dom 21:50Z: „da wo die Karte aufhört muss auch eine Wand sein oder Klippe oder
Unüberwindbares … aktuell läuft der Testheld auch out of bounds."

| # | Latte-Punkt | Urteil | Beleg (Shot) |
|---|---|---|---|
| L1 | **Rand da** — dort, wo die Karte aufhört, Wand/Klippe/Unüberwindbares | **PASS** | Geometrisch alle 4 Seiten: N/E/W Felswand (gezackte Krone, 3,2–5,5 m), S Klippe. `m11-kartenrandkulisse-ad-kante-nord.png` (Wand + Krone klar lesbar), `-kante-ost.png` / `-kante-west.png` (Wand sichtbar, Qualitäts-Abstrich siehe K1), `-overview.png` (geschlossenes Randband). |
| L2 | **Kein Grau dahinter** — hinter dem Rand keine flache Leere/Hintergrundfarbe | **FAIL (S)** / PASS (N,O,W + Übersicht) | N/O/W/Übersicht: außen Nebel + angedeutete Kulisse, kein Void. **S:** `m11-kartenrandkulisse-ad-kante-sued.png` (+ Inspektion `…-inspektion-kante-sued-aufgehellt.png`) — unter dem Klippenlip eine **flache graubraune Plane ohne jede Kulisse** (kein Moorwasser-Glanz, keine Totwald-Silhouette, keine Tiefenstaffelung). Erfüllt Doms Beanstandung in der Substanz, auch wenn es „dunkel" statt „grau" ist. |
| L3 | **Testheld** — Held läuft nicht OOB / Blickwinkel (S-Klippe verdeckt Held nicht) | **PASS** | Kanten-Shots: Held an der Barriere, keine Überlappung (`…-kante-nord/ost/west.png`, Laternenkreis am Rand). Sim-Seite: kartenrand-sim 4/4 grün + OOB-Pin auf Ist-Stand (Merge-Fix #22464, Commit 6a926808). S-Blickwinkel: Held am Lip sichtbar, Klippe verdeckt nicht (`…-kante-sued.png`, Held = heller Punkt im Laternenkreis). |

## K1 — Sichtung der 5 Shots (#22465, Commit ce81fcb3)

Methode: Side-by-Side gegen ZIELBILD (scene-vs-target.mjs, Zahlen in
`~/games/.evidence/m11-render3d-kartenrand-kulisse-ad/`), kritische Shots zusätzlich
2× vergrößert/aufgehellt betrachtet (Inspektionen in `shots/abnahme/`, ausdrücklich
NICHT Spiel-Optik, nur Inspektionshilfe).

| Shot | Note | Sichtbefund (nüchtern) |
|---|---|---|
| Overview | **4/5** | 128-m-Feld voll gerahmt (Wasserfelder, Pfadkorridor, Gegnerpunkte lesbar), geschlossenes Randband N/O/W, außen Nebel — kein Void. Abstrich: Totwald-Silhouette im Distanznebel kaum als Bäume lesbar; Bild insgesamt sehr dunkel. |
| Kante Nord | **4/5** | Felswand mit gezackter Blockkrone unüberwindbar lesbar, Laternenlicht modelliert die Face. Abstrich: Wandfläche sehr dunkel, Felstextur nur als Blockung. |
| Kante Ost | **3/5** | Wand sichtbar, liest sich aber als abstrakte Stufen-/Kegel-Slabs („Backsteintreppe"), kein Fels-Charakter; hinter der Krone keine Totwald-Silhouette erkennbar. |
| Kante Süd | **2/5** | Klippe liest sich als **flache graubraune Nebelplane** unter dem Lip; kein Wasser, keine Totwald-Silhouette, keine Tiefenstaffelung — der schwächste Shot und alleiniger FAIL-Treiber. |
| Kante West | **3/5** | Wand beleuchtet und als Barriere lesbar, aber starke horizontale Slab-Bänderung (Streifen-Look, wirkt wie UV-Band-Artefakt). |

Mittel: **3,2/5 < 4** → Gesamturteil siehe K3.

Gesamturteil + Rückgabepunkte folgen in K3 (#22467).

## Offene Punkte / Abbruchkriterium

- Kein Shot fehlt, alle 5 lesbar → kein Abbruch.

