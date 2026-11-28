# Lane m11-assets-figures-r3 — Mira v4: Kapuzen-freies Rezept (Ansatz a)

Stand: 2026-11-28. Owner: asset-smith (Nora), Kontrolleur: art-director. Folge aus
`m11-assets-figures-r2` (Mira v3 FAIL Note 2/5, Merge aaf0e783 in main): der Kapuzen-Defekt sitzt
belegt im 3D-Mesh/Normal-Map, nur ein Re-Render behebt ihn. Neue Schmiede-Lehre aus r2: der
Hexenhut-Prior griff OHNE „witch"-Trigger trotz Verbots-Klauseln — Verdacht: Kombination
„Mädchen + rote Kapuze + Märchen-Silhouette".

Board: #15551 (K1 Rezept v4), #15552 (K2 Submit), #15553 (K3 art-director), #15554 (K4 Doku).

## K1 — Rezept v4, Ansatz (a): rote Kapuze komplett vermeiden (Commit 8bfc753f)

`assets/recipes/mira.json` v4, Diff gegen v3:
1. **Alle Kapuzen-/Hut-Vokabeln entfernt — auch die Verbots-Klauseln.** Kein „cowl", „hood",
   „cone", „tip", kein „no hat/no cone". Begründung: v3 zeigte, dass Verbote den Prior nicht
   überstimmen; negativ genannte Konzepte bleiben im Attention aktiv. Das Wort „witch" war schon
   in v3 draußen und bleibt draußen.
2. **Kopf unbedeckt:** „her head is completely uncovered, bright auburn hair falls freely around
   her face and is tied with a small red ribbon at the back of her head". Haar statt Kapuze füllt
   die Kopf-Silhouette — kein Gewand über Kopfhöhe möglich, Seitenansicht zeigt Gesicht + Haar.
3. **Rotes Cape ohne Kapuze bleibt Palette-Identität:** „a vivid bright red short cape draped over
   her shoulders, open at the front and ending at her waist, lying flat over her back and
   shoulders" — kurz (taille), flach, nichts über Schulterhöhe. Kleid gelb-orange, Laterne als
   Gürtelschnalle unverändert (K2a-Korrektur aus der Vorher-Lane).
4. Gesicht-Details aus v3 unverändert übernommen (war in r2 der behobene Teil: warm honey skin,
   wenige Sommersprossen, auburnes Haar ums Gesicht, „three distinct shading tones, no speckles").
5. `px: 512` beibehalten (Dom 21:45Z; Billboards 128 Texel/m).

Nicht angefasst: `assets/recipes/kael.json` (4/5 PASS; Kael-Polish = separater Punkt).

## K2 — Submit + Belege

| Figur | Job-ID | Status | Dauer | Output |
|---|---|---|---|---|
| Mira v4 (1 Submit) | 20261128-232249-mira-83ec | _(läuft/ausstehend)_ | — | `~/games/.assetforge/done/20261128-232249-mira-83ec/` |

Submit 23:22Z. Schmiede-Queue beim Submit: 1 running (boss-bell-golem) + 5 queued (2 bosses,
3 ruinen-props) — geteilt mit moor-recover/wolf-Pilot, deshalb kein Parallel-Submit.
*(Ergebnis + Sheet-px werden nach Job-Abschluss ergänzt.)*

Belege: `~/games/.evidence/m11-assets-figures-r3/` (result.json, mira_contact.png,
mira_preview.gif, mira_albedo.png, mira_normal.png, mira.json).

## K3 — art-director-Abnahme (Leitfaden §6.4)

*(Urteil folgt nach Submit.)*

Kriterien: Kopf-Gewand-Proportion (kein Kegel, nichts über Kopfhöhe), Gesicht im 56-px-
Downscale-Test auch seitlich lesbar, Dichte/Palette vs kael-v2-contact.png. PASS >= 4 nötig.

## K4 — Fazit

*(folgt)*

## Bekannte INFRA-Punkte (nicht in dieser Lane fixbar, Lead-Hebel)

- **Schmiede-px-Drift:** Request `px: 512` → tatsächliches Sheet **px: 273** bei Mira v3
  (Kael v2 = 280). Ursache liegt in `sheet_post.py` / `blender_pixel_sheet.py` auf Doms PC.
  In dieser Lane nur dokumentiert; v4-Sheet-px hier ergänzt, sobald der Job fertig ist.
