# Lane m11-assets-mira-rerender — Mira Re-Render nach Rezept-Korrektur (v5)

Stand: 2026-11-29. Worktree `/home/ai/games/lf-lanes/m11-assets-mira-rerender` (Branch
`m11-assets-mira-rerender`). Owner: asset-smith-Präzedenz (Lane-Runner), Kontrolleur: art-director.
Briefing: `.briefs/m11-assets-mira-rerender.md`. Karten: #17543 (K1 Rezept), #17544 (K2 Submit),
#17545 (K3 art-director), #17546 (K4 Test/Doku/.lane-done).

Vorgeschichte (Kontext, nicht eigene Karten):
- `m11-assets-figures` K3: Mira FAIL 3/5 — Hexenhut-Prior („witch"-Trigger), Kegel + Sprenkel;
  Korrektur-Liste in `docs/lanes/m11-assets-figures.md` K3 (Bedarf requests.md 2026-11-29T00:1xZ, Karte #14673).
- `m11-assets-figures-r2`: Mira v3, Hexenhut griff auch ohne „witch" (FAIL 2/5) → Kapuzen-Vokabeln sind
  abdrehbar, aber „Mädchen + rote Kapuze"-Prior sitzt tief.
- `m11-assets-figures-r3`: Mira v4 — Kopf unbedeckt (alle Kapuzen-Vokabeln raus), Job
  20261128-232249-mira-83ec, **Kapuzen-/Kegel-Defekt behoben (PASS)**, aber FAIL 3/5 wegen Albedo-Hautfehlern
  (Salmon-Patches, rote Sprenkel am Kiefer, graue Einzelpixel). Kontrolleur-Empfehlung dort: Albedo-Patch statt
  Re-Render (Backlog-Karte #15916).
- Diese Lane: der vom Briefing beauftragte Re-Render-Weg — **v5-Rezept**, das auf v4 (Kapuzen-Fix bleibt)
  aufsetzt und die verbleibenden FAIL-Punkte (Sprenkel/Patches) direkt im Rezept angeht. Karte #15916
  (Albedo-Patch des v4-Sheets) bleibt unangetastet; bei PASS ≥ 4/5 des v5-Renderings ist sie obsolet
  (Hinweis im K4-Fazit, Karte selbst nicht verschoben — nicht meine Karte).

## K1 — Rezept v5, Diff gegen v4 (#17543)

Datei: `assets/recipes/mira.json` (Claim im Briefing als `assets/recipes/figures/mira.json` — dieser
Pfad existiert nicht; reale Rezept-Datei ist `assets/recipes/mira.json`, nicht fremd beansprucht. Als
Pfad-Abweichung hier dokumentiert).

Diff v4 → v5, nur der Haut-Satz:
- v4: „clean flat warm skin with even tone in warm honey tones, **only a few small freckles**, no dots,
  no red patches, no blush on cheeks or forehead"
- v5: „**smooth even warm honey skin in three flat solid shading tones, clean untextured stylised cartoon
  skin of one uniform warm tone**"

Begründung:
1. **`freckles` ist der plausiblen Sprenkel-Trigger:** r3-FAIL zeigte graue Einzelpixel-Sprenkel auf
   Händen/Armen + rote Sprenkel am Kiefer, obwohl „no dots, no red patches" im Rezept stand — das Wort
   „freckles" aktiviert den Sprenkel-Bild-Prior (gleiche Lehre wie Hexenhut: Verbote überstimmen den
   Prior nicht, positiv genannte Konzepte bleiben aktiv).
2. **Verbots-Klauseln durch positive Alternativen ersetzt** (Lehre aus Karte #15916 / r3-K3): statt
   „no dots, no red patches, no blush" jetzt „one uniform warm tone, clean untextured".
3. Unverändert: Kopf unbedeckt + auburnes Haar (v4-PASS für Kapuze/Kegel nicht riskieren), rotes kurzes
   Cape, gelb-oranges Kleid, Laterne als feste Gürtelschnalle „as part of her dress fabric" (wie v4 ohne
   die explizite „no separate or dangling objects"-Klausel — die Root-Cause des Worker-Crashs war das
   „hanging"-Objekt; v4 lief ohne die Klausel durch, der Test pinnt stattdessen „as part of her dress
   fabric" + kein „hanging"), „no speckles, no noise pixels" im Stoff-Satz (Kael-v2-Beweis),
   px: 512, 8 dirs × 8 frames, move walk, elev 35.

Beleg: Rezept-Diff im Commit `#17543`.

## K2 — EIN Submit + Belege (#17544)

| Job | Status | Dauer | Schritte | Output |
|---|---|---|---|---|
| 20261129-050212-mira-cd18 | **done** | 256 s | picture 6,0 s · model 104,8 s · finished 40,5 s · rigged 68,6 s · animated 6,1 s | `~/games/.assetforge/done/20261129-050212-mira-cd18/` |

- Worker-Status vorher EINMAL geprüft (05:00Z): Worker lief, Queue leer, ein Cultist-Job (Restposten
  humanoid-16) in Arbeit → Schmiede kapazitätsfrei für einen Submit hinter diesem Job (EIN-Schmiede-Job-Regel
  erfüllt: coven-Lane done, `.lane-done` + Commit c8e26c44).
- Genau **ein** Submit, kein Doppel, kein forge_worker-Fail („hanging"-freies Rezept + feste Gürtelschnalle).
- Belege: `~/games/.evidence/m11-assets-mira-rerender/` (result.json, mira_albedo.png, mira_normal.png,
  mira_preview.gif, mira_contact.png, concept.png).
- Vor-Sicht (Lane-Runner): siehe K3 — Probe-Shots `shots/m11-assets-mira-*`.

