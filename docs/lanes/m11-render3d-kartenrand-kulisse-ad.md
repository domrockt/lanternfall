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

## K3 — Gesamturteil (#22467)

**GESAMTURTEIL: FAIL (3,2/5, Latte ≥ 4 nicht erreicht)** — Kern-Errungenschaft der Kulisse-Lane
(Feld 128 m, geschlossene Barriere, kein Void in Übersicht/N/O/W, Sim-Verdrahtung) ist real und
belegt, aber **Kante Süd erfüllt Dom-Latte L2 nicht** und die Wand-Lesbarkeit O/W liegt unter dem
„unüberwindbarer Fels"-Standard.

### Rückgabepunkte (für Fix-Jobs des Lead)

| # | Befund | Datei | Hebel (konkret) |
|---|---|---|---|
| R1 (P0) | **S-Klippe ohne Kulisse/Tiefe** (Latte L2 FAIL): Fläche unter dem Lip = flache graubraune Plane | `src/render3d/worldfield.ts` (S-Face/Klippe) | (a) Face-Shading-Kontrast: Tint-Band 0,42–0,58 auseinanderziehen (Kronennähe ~0,7, Fuß ~0,3) und Lip-Kante dunkel absetzen; (b) Totwald-Silhouette auch hinter der S-Klippe sichtbar machen (heute vom Distanznebel `dist/200` geschluckt — Nebeldichte am S-Außenband senken oder Silhouetten näher/tint-stärker); (c) optional Moorwasser-Glanz am Klippenfuß (Dom-Option „tiefes Moorwasser"). Beleg: `shots/abnahme/m11-kartenrandkulisse-ad-inspektion-kante-sued-aufgehellt.png`. |
| R2 (P1) | **O/W-Wände lesen sich als Slabs/Stufen, nicht Fels** | `src/render3d/worldfield.ts` (Kronen-/Face-Segmente, Wand-UVs) | 2-m-Segmentierung variieren (Breite/Höhe/Versatz je Segment hashen), horizontale Bänderung an Wand-UVs brechen, damit der N-Look (4/5) auf O/W erreicht wird. Beleg: `…-kante-ost.png`, `…-kante-west.png`. |
| R3 (P2) | **Totwald-Silhouette hinter der Krone kaum lesbar** (Overview/Nord/Ost) | `src/render3d/worldfield.ts` (Jenseits-Band) | Silhouetten-Kontrast gegen Distanznebel anheben (Tint 0,38–0,52 dunkler/gesättigter) oder Silhouetten-Band näher an die Krone ziehen; Ziel: geschlossener dunkler Waldrand wie im ZIELBILD-Horizont. Beleg: `…-overview.png`, `…-kante-nord.png`. |

Nebenfund (nicht dieser Lane zuzuordnen, kein FAIL-Treiber): Spielfeld-Grün liest sich in
N/O-Nähe flächig-hell (flatGreenPct 12–27 % im scene-vs-target-Messlauf) und ist heller als der
torfige Dunkelboden des ZIELBILD — Zuständigkeit Boden-/Moor-Palette
(m11-render3d-moor-palette / world-ground-mood).

Ergebnis-JSON: `docs/lanes/m11-render3d-kartenrand-kulisse-ad-result.json`.
Mess-/Zahlenbelege der Side-by-Sides: `~/games/.evidence/m11-render3d-kartenrand-kulisse-ad/`.

## Offene Punkte / Abbruchkriterium

- Kein Shot fehlt, alle 5 lesbar → kein Abbruch.
- AD-Abnahme abgeschlossen: **FAIL mit Rückgabeliste R1–R3 (Datei+Hebel)**. Kulisse-Lane-Karten
  #22459/#22461 bleiben in review; die Rückgabepunkte sind bewusst NICHT in deren Karten
  eingetragen (fremde Karten nicht angefasst) — der Lead zieht Fix-Jobs daraus.
